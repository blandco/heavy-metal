import { currentOwner, onProgress, readSaved, removeSaved, setOwner, writeSaved, type SavedName } from '../storage';
import { reloadSettings } from '../settings';
import { afterSync, mergePlayer, readLocal, writeLocal } from './player-data';
import type { Member } from './firebase';

type Cloud = typeof import('./firebase');
export type SaveState = 'saved' | 'saving' | 'waiting';

const PROGRESS: SavedName[] = ['scores', 'scores.metal', 'deepest', 'beaten'];
const ALL: SavedName[] = [...PROGRESS, 'settings', 'settingsChanged', 'synced', 'pending'];
/** Settings change in bursts, so wait for a pause before saving. */
const SAVE_DELAY_MS = 1500;

/** Who is playing, and keeping their progress in step with their account. Guests never touch the network. */
class Account {
  member: Member | null = null;
  saveState: SaveState = 'saved';

  private readonly listeners = new Set<() => void>();
  private cloud: Promise<Cloud> | null = null;
  private timer = 0;
  private running: Promise<void> | null = null;
  private dirty = false;
  private deleting = false;

  /** True as soon as the page opens for a returning player, before the network has answered. */
  get signedIn(): boolean {
    return currentOwner() !== null;
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  /** Call once at startup. */
  start(): void {
    onProgress(() => this.saveSoon());
    window.addEventListener('online', () => this.retry());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && this.timer) void this.sync();
    });
    if (this.signedIn) this.load().catch(() => this.setState('waiting'));
  }

  /** Fetches the sign-in code the first time it is needed. */
  load(): Promise<Cloud> {
    this.cloud ??= import('./firebase').then(
      (cloud) => {
        cloud.watchMember((member) => this.changeMember(member));
        return cloud;
      },
      (error: unknown) => {
        this.cloud = null;
        throw error;
      },
    );
    return this.cloud;
  }

  async signOut(): Promise<void> {
    const cloud = await this.load();
    await this.sync();
    await cloud.leave();
  }

  /** Removes the account and everything saved in it. */
  async delete(password: string): Promise<void> {
    const cloud = await this.load();
    await cloud.confirmIdentity(password);
    this.deleting = true;
    try {
      await this.running;
      const { uid } = this.member!;
      await cloud.deleteMember();
      this.forget(uid);
      this.changeMember(null);
    } finally {
      this.deleting = false;
    }
  }

  retry(): void {
    if (!this.signedIn) return;
    if (this.member) void this.sync();
    else this.load().catch(() => this.setState('waiting'));
  }

  private changeMember(member: Member | null): void {
    const before = currentOwner();
    if (before !== null && before !== member?.uid) {
      // Anything not yet in the account stays here for the next sign-in.
      if (readSaved('synced', before) === '1' && readSaved('pending', before) === null) this.forget(before);
      setOwner(null);
      reloadSettings();
      clearTimeout(this.timer);
      this.timer = 0;
      this.saveState = 'saved';
    }
    if (member && before !== member.uid) this.adoptGuest(member.uid);
    this.member = member;
    this.emit();
    if (member) void this.sync();
  }

  /** Moves what was earned as a guest into the player's own progress on this browser. */
  private adoptGuest(uid: string): void {
    const guest = readLocal(null);
    const moved = writeLocal(uid, mergePlayer(guest, readSaved('scores', uid) === null ? guest : readLocal(uid)));
    writeSaved('pending', '1', uid);
    setOwner(uid);
    reloadSettings();
    // Cleared only once safely moved, so the next person to sign in here doesn't inherit it.
    if (moved) for (const name of PROGRESS) removeSaved(name, null);
  }

  private forget(uid: string): void {
    for (const name of ALL) removeSaved(name, uid);
  }

  private saveSoon(): void {
    if (!this.signedIn) return;
    writeSaved('pending', '1');
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.sync(), SAVE_DELAY_MS);
    // Without a member yet, nothing can be sent.
    this.setState(this.member ? 'saving' : 'waiting');
  }

  /** One at a time. A change during a sync starts another. */
  private sync(): Promise<void> {
    clearTimeout(this.timer);
    this.timer = 0;
    if (!this.member || this.deleting) return this.running ?? Promise.resolve();
    this.dirty = true;
    this.running ??= this.syncUntilClean().finally(() => (this.running = null));
    return this.running;
  }

  private async syncUntilClean(): Promise<void> {
    while (this.dirty && this.member && !this.deleting) {
      this.dirty = false;
      const { uid } = this.member;
      this.setState('saving');
      try {
        const cloud = await this.load();
        const sent = readLocal(uid);
        const merged = await cloud.syncPlayer(uid, sent, readSaved('synced', uid) === '1');
        if (!merged) {
          // Firebase may have signed them out already, on finding the account gone.
          if (this.member?.uid === uid) await cloud.leave();
          this.forget(uid);
          continue;
        }
        // Someone else took over meanwhile. Their own sync is already asked for.
        if (this.member?.uid !== uid) continue;
        // The game may have saved more while we waited.
        writeLocal(uid, afterSync(readLocal(uid), sent, merged));
        writeSaved('synced', '1', uid);
        if (!this.timer && !this.dirty) removeSaved('pending', uid);
        this.setState(this.timer ? 'saving' : 'saved');
      } catch (error) {
        if (this.member?.uid !== uid) continue;
        console.warn('Progress is saved on this device but not in the account yet.', error);
        this.setState('waiting');
      }
    }
  }

  private setState(state: SaveState): void {
    if (this.saveState === state) return;
    this.saveState = state;
    this.emit();
  }

  private emit(): void {
    for (const l of [...this.listeners]) l();
  }
}

export const account = new Account();
