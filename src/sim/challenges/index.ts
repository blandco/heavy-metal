import data from '../../data/challenges.json';
import type { ModuleId } from '../modules';
import type { Player } from '../types';
import type { World } from '../world';
import { cart, flood, nest, shatter } from './mine';
import type { ChallengeRules } from './rules';

const RULES = { shatter, nest, flood, cart } satisfies Record<string, ChallengeRules>;
export type ChallengeKind = keyof typeof RULES;
export const isChallenge = (kind: string): kind is ChallengeKind => kind in RULES;

export interface Pad {
  kind: ChallengeKind;
  x: number;
  y: number;
  state: 'ready' | 'active' | 'cooldown' | 'done';
  timer: number;
}

interface Geyser {
  x: number;
  y: number;
  timer: number;
}

const PAD_RADIUS = 20;

/** Optional mini-challenges. Stepping on a pad starts one; the camera waits until it ends. */
export class Challenges {
  readonly pads: Pad[] = [];
  active: Pad | null = null;
  ticksLeft = 0;
  elapsed = 0;
  /** Things still to do, for the HUD. */
  remaining = 0;
  /** Water level of the flood room, 0..1. */
  flood = 0;
  ring: { x: number; y: number; radius: number } | null = null;
  /** Ticks left outside the ring before failing. */
  grace = 0;
  readonly geysers: Geyser[] = [];
  // Scratch space for the rules of the running challenge.
  toSpawn = 0;
  trackedId = 0;
  direction = 1;
  private hitsAtStart = 0;

  addPad(kind: ChallengeKind, x: number, y: number): void {
    this.pads.push({ kind, x, y, state: 'ready', timer: 0 });
  }

  private rules(): ChallengeRules | null {
    return this.active && RULES[this.active.kind];
  }

  get title(): string {
    return this.active ? data[this.active.kind].title : '';
  }

  get status(): { text: string; urgent?: boolean } {
    return this.rules()?.status?.(this) ?? { text: '' };
  }

  /** Share of the time left, 0..1. */
  get timeLeft(): number {
    return this.active ? this.ticksLeft / data[this.active.kind].ticks : 0;
  }

  hitsTaken(world: World): number {
    return totalHits(world.players) - this.hitsAtStart;
  }

  step(world: World): void {
    const goal = this.active?.kind === 'flood' ? 1 : 0;
    this.flood += Math.max(-0.012, Math.min(0.02, goal - this.flood));

    for (const pad of this.pads) {
      if (pad.state === 'cooldown' && --pad.timer <= 0) pad.state = 'ready';
      if (pad.state === 'ready' && !this.active && !world.boss) {
        const starter = world.players.find(
          (p) => p.state === 'active' && Math.hypot(p.x - pad.x, p.y - pad.y) < PAD_RADIUS);
        if (starter) this.start(pad, world);
      }
    }
    if (!this.active) return;
    this.elapsed++;
    this.ticksLeft--;
    const outcome = this.rules()!.step(this, this.active, world);
    if (outcome) this.finish(this.active, outcome === 'won', world);
  }

  private start(pad: Pad, world: World): void {
    this.active = pad;
    pad.state = 'active';
    this.elapsed = this.remaining = this.toSpawn = 0;
    this.ticksLeft = data[pad.kind].ticks;
    this.hitsAtStart = totalHits(world.players);
    this.rules()!.start(this, pad, world);
    world.events.push({ type: 'challengeStarted', kind: pad.kind });
  }

  private finish(pad: Pad, won: boolean, world: World): void {
    this.active = null;
    this.ring = null;
    this.geysers.length = 0;
    pad.state = won ? 'done' : 'cooldown';
    pad.timer = data.retryTicks;
    world.removeChallengeEnemies();
    if (won) {
      world.score.add(world.challengePoints);
      world.events.push({ type: 'challengeWon', x: pad.x, y: pad.y, kind: pad.kind });
      world.awardModule(data[pad.kind].module as ModuleId, pad.x, pad.y);
    } else {
      world.events.push({ type: 'challengeFailed', kind: pad.kind });
    }
  }
}

const totalHits = (players: readonly Player[]) => players.reduce((n, p) => n + p.hits, 0);
