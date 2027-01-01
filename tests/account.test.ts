import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Member } from '../src/account/firebase';
import type { PlayerData } from '../src/account/player-data';

const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
});
vi.stubGlobal('window', { addEventListener: () => {}, setTimeout: (f: () => void, ms: number) => setTimeout(f, ms) });
vi.stubGlobal('document', { addEventListener: () => {}, visibilityState: 'visible' });

/** A stand-in for Firebase: one shared database, and whoever is signed in on this browser. */
const cloud = vi.hoisted(() => ({
  saved: new Map<string, Record<string, unknown>>(), deleted: new Set<string>(), online: true, hold: null as Promise<void> | null,
  tell: (_: unknown) => {}, current: null as string | null,
}));
vi.mock('../src/account/firebase', async () => {
  const { joinAccount } = await import('../src/account/player-data');
  const go = (uid: string | null) => {
    cloud.current = uid;
    cloud.tell(uid && { uid, email: `${uid}@example.com`, password: true });
  };
  return {
    watchMember: (l: (m: Member | null) => void) => {
      cloud.tell = l as (m: unknown) => void;
      if (cloud.current) go(cloud.current);
    },
    leave: async () => go(null),
    confirmIdentity: async () => {},
    deleteMember: async () => {
      cloud.saved.delete(cloud.current!);
      cloud.deleted.add(cloud.current!);
      go(null);
    },
    syncPlayer: async (uid: string, local: PlayerData, syncedBefore: boolean) => {
      if (cloud.hold) await cloud.hold;
      if (!cloud.online) throw new Error('offline');
      // The real document format, so its encoding is tested too.
      const saved = cloud.saved.get(uid);
      if (!saved && syncedBefore && cloud.deleted.has(uid)) {
        // As the SDK does when it finds the account gone.
        go(null);
        return null;
      }
      const { merged, write } = joinAccount(local, saved);
      if (write) cloud.saved.set(uid, write);
      return merged;
    },
  };
});

const inAccount = (uid: string) => String(cloud.saved.get(uid)?.scores ?? '').split(',').map((run) => Number(run.split('|')[1]));
const musicOf = (uid: string) => (cloud.saved.get(uid)?.settings as { music: number }).music;
const signIn = async (uid: string) => {
  cloud.current = uid;
  cloud.tell({ uid, email: `${uid}@example.com`, password: true });
  await vi.advanceTimersByTimeAsync(10);
};
const settle = () => vi.advanceTimersByTimeAsync(5000);

/** Opens the page afresh: new modules, same browser storage. */
async function open() {
  vi.resetModules();
  cloud.tell = () => {};
  const scores = await import('../src/scores');
  const levels = await import('../src/levels');
  const { settings, saveSettings } = await import('../src/settings');
  const { account } = await import('../src/account/account');
  account.start();
  await account.load();
  await vi.advanceTimersByTimeAsync(10);
  const play = (score: number) => scores.saveScores(scores.insertScore(scores.loadScores('normal'), { name: 'ME', score, players: 1 }), 'normal');
  const mine = () => scores.loadScores('normal').filter((e) => e.name === 'ME').map((e) => e.score);
  return { ...levels, settings, saveSettings, account, play, mine };
}

beforeEach(() => {
  vi.useFakeTimers();
  store.clear();
  cloud.saved.clear();
  cloud.deleted.clear();
  Object.assign(cloud, { online: true, hold: null, current: null });
});

describe('accounts', () => {
  it('a guest saves on this browser only', async () => {
    const g = await open();
    g.play(70000);
    await settle();
    expect(g.mine()).toEqual([70000]);
    expect(cloud.saved.size).toBe(0);
  });

  it('progress saved before accounts existed is still there', async () => {
    store.set('hb.scores', '[{"name":"ME","score":123,"players":1}]');
    store.set('hb.deepest', '1');
    const g = await open();
    expect(g.mine()).toEqual([123]);
    expect(g.deepestReached()).toBe(1);
  });

  it('signing in moves guest progress to the account, and the next player does not get it', async () => {
    const g = await open();
    g.play(70000);
    g.recordReached(1);
    await signIn('ann');
    expect(g.mine()).toEqual([70000]);
    expect(inAccount('ann')).toContain(70000);
    await g.account.signOut();
    expect(g.mine()).toEqual([]);
    expect(g.deepestReached()).toBe(0);
    await signIn('bob');
    expect(g.mine()).toEqual([]);
    expect(inAccount('bob')).not.toContain(70000);
    await g.account.signOut();
    await signIn('ann');
    expect(g.mine()).toEqual([70000]);
    expect(g.deepestReached()).toBe(1);
  });

  it('a second device adds its scores and takes on the account settings', async () => {
    const first = await open();
    await signIn('ann');
    first.play(70000);
    first.settings.music = 0.1;
    first.settings.quality = 'low';
    first.saveSettings();
    await settle();
    store.clear();
    cloud.current = null;
    const second = await open();
    second.play(80000);
    await signIn('ann');
    expect(second.mine()).toEqual([80000, 70000]);
    expect(second.settings.music).toBe(0.1);
    expect(second.settings.quality).toBe('high');
    expect(inAccount('ann')).toEqual(expect.arrayContaining([70000, 80000]));
  });

  it('offline scores survive a reload and reach the account later', async () => {
    const a = await open();
    await signIn('ann');
    cloud.online = false;
    a.play(90000);
    await settle();
    expect(a.account.saveState).toBe('waiting');
    const b = await open();
    expect(b.mine()).toEqual([90000]);
    cloud.online = true;
    b.account.retry();
    await settle();
    expect(inAccount('ann')).toContain(90000);
    expect(b.account.saveState).toBe('saved');
  });

  it('offline scores survive being signed out', async () => {
    const a = await open();
    await signIn('ann');
    cloud.online = false;
    a.play(90000);
    await settle();
    await a.account.signOut();
    expect(a.mine()).toEqual([]);
    cloud.online = true;
    await signIn('ann');
    expect(a.mine()).toEqual([90000]);
    expect(inAccount('ann')).toContain(90000);
  });

  it('a score made during a save is not lost', async () => {
    const a = await open();
    await signIn('ann');
    let release = () => {};
    cloud.hold = new Promise((r) => (release = r));
    a.play(70000);
    await vi.advanceTimersByTimeAsync(2000);
    a.play(80000);
    cloud.hold = null;
    release();
    await settle();
    expect(a.mine()).toEqual([80000, 70000]);
    expect(inAccount('ann')).toEqual(expect.arrayContaining([70000, 80000]));
  });

  it('deleting removes the data everywhere, and another device does not bring it back', async () => {
    const a = await open();
    await signIn('ann');
    a.play(70000);
    await settle();
    // It still has something unsaved, which must not keep the data there either.
    const otherDevice = new Map(store).set('hb.u.ann.pending', '1');
    await a.account.delete('pw');
    expect(cloud.saved.size).toBe(0);
    expect([...store.keys()].filter((k) => k.includes('ann'))).toEqual([]);
    expect(a.account.signedIn).toBe(false);
    store.clear();
    otherDevice.forEach((v, k) => store.set(k, v));
    cloud.current = 'ann';
    const b = await open();
    await settle();
    expect(cloud.saved.size).toBe(0);
    expect(b.account.signedIn).toBe(false);
    expect(b.mine()).toEqual([]);
    expect([...store.keys()].filter((k) => k.includes('ann'))).toEqual([]);
  });

  it('the last settings change wins, whatever the devices think the time is', async () => {
    vi.setSystemTime(new Date('2027-01-08T12:00:00Z'));
    const fast = await open();
    await signIn('ann');
    fast.settings.music = 1;
    fast.saveSettings();
    await settle();
    store.clear();
    vi.setSystemTime(new Date('2027-01-01T12:00:00Z'));
    const b = await open();
    await settle();
    expect(b.settings.music).toBe(1);
    b.settings.music = 0;
    b.saveSettings();
    await settle();
    expect([b.settings.music, musicOf('ann')]).toEqual([0, 0]);
  });

  it('a graphics change does not undo a volume change from another device', async () => {
    const b = await open();
    await signIn('ann');
    const saved = cloud.saved.get('ann')!;
    cloud.saved.set('ann', { ...saved, settings: { ...(saved.settings as object), music: 0 } });
    b.settings.quality = 'low';
    b.saveSettings();
    await settle();
    expect([b.settings.music, musicOf('ann'), b.settings.quality]).toEqual([0, 0, 'low']);
  });

  it('settings changed offline survive a reload, and a change during a save is kept', async () => {
    const a = await open();
    await signIn('ann');
    cloud.online = false;
    a.settings.music = 0.1;
    a.saveSettings();
    await settle();
    cloud.online = true;
    const b = await open();
    await settle();
    expect([b.settings.music, musicOf('ann')]).toEqual([0.1, 0.1]);
    let release = () => {};
    cloud.hold = new Promise((r) => (release = r));
    b.settings.music = 0.2;
    b.saveSettings();
    await vi.advanceTimersByTimeAsync(2000);
    b.settings.music = 0.3;
    b.saveSettings();
    cloud.hold = null;
    release();
    await settle();
    expect([b.settings.music, musicOf('ann')]).toEqual([0.3, 0.3]);
  });

  it('a player who takes over during a save is synced too', async () => {
    const p = await open();
    await signIn('ann');
    let release = () => {};
    cloud.hold = new Promise((r) => (release = r));
    p.play(70000);
    await vi.advanceTimersByTimeAsync(2000);
    cloud.tell(null);
    await signIn('bob');
    cloud.hold = null;
    release();
    await settle();
    expect([cloud.saved.has('bob'), p.account.saveState, p.mine()]).toEqual([true, 'saved', []]);
    expect(inAccount('bob')).not.toContain(70000);
  });

  it('switching straight to another player leaves nothing behind', async () => {
    const p = await open();
    await signIn('ann');
    p.play(70000);
    await settle();
    await signIn('bob');
    await settle();
    expect(p.mine()).toEqual([]);
    expect([...store.keys()].filter((k) => k.includes('ann'))).toEqual([]);
  });

  it('a guest run survives signing in and out again while offline', async () => {
    const p = await open();
    await signIn('ann');
    await signIn('bob');
    await p.account.signOut();
    p.play(80000);
    cloud.online = false;
    await signIn('ann');
    await settle();
    await p.account.signOut();
    cloud.online = true;
    await signIn('ann');
    await settle();
    expect(p.mine()).toEqual([80000]);
    expect(inAccount('ann')).toContain(80000);
  });

  it('a fractional score does not multiply', async () => {
    const p = await open();
    await signIn('ann');
    p.play(70000.5);
    for (let i = 0; i < 4; i++) {
      await settle();
      p.account.retry();
    }
    expect(p.mine()).toHaveLength(1);
  });

  it('data lost by the database is put back from the browser', async () => {
    const p = await open();
    await signIn('ann');
    p.play(70000);
    await settle();
    cloud.saved.clear();
    p.account.retry();
    await settle();
    expect(p.mine()).toEqual([70000]);
    expect(inAccount('ann')).toContain(70000);
  });

  it('a boss a guest beat reaches the account they sign in to, and not the next player', async () => {
    const g = await open();
    expect(g.recordWin(3)).toBe('foreman');
    expect(g.recordWin(3)).toBeNull();
    await signIn('ann');
    await settle();
    expect(cloud.saved.get('ann')!.beaten).toBe('foreman');
    await g.account.signOut();
    expect(g.beatenBosses()).toEqual([]);
    await signIn('bob');
    await settle();
    expect(cloud.saved.get('bob')!.beaten).toBe('');
  });

  it('progress from before wins were saved counts as wins, and a new win adds to it', async () => {
    store.set('hb.deepest', '2');
    const g = await open();
    expect(g.beatenBosses()).toEqual(['dredger', 'foundryHeart']);
    expect(g.recordWin(1)).toBeNull();
    expect(g.recordWin(2)).toBe('blindAuger');
    expect(store.get('hb.beaten')).toBe('blindAuger,dredger,foundryHeart');
    // The boss alone opens the next shaft, and reaching it is still saved.
    expect(g.deepestReached()).toBe(3);
    g.recordReached(3);
    expect(store.get('hb.deepest')).toBe('3');
  });

  it('an avatar chosen on one device reaches another', async () => {
    const a = await open();
    await signIn('ann');
    Object.assign(a.settings, { avatar: 'welder', unworn: 'dredger' });
    a.saveSettings();
    await settle();
    store.clear();
    cloud.current = null;
    const b = await open();
    await signIn('ann');
    await settle();
    expect(b.settings).toMatchObject({ avatar: 'welder', unworn: 'dredger' });
  });
});
