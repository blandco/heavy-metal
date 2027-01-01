import data from '../../data/challenges.json';
import type { ModuleId } from '../modules';
import type { Player } from '../types';
import type { World } from '../world';
import { menders, prisms, pulse, walls } from './bottom';
import { chain, lift, overheat, switches } from './foundry';
import { cart, flood, nest, shatter } from './mine';
import type { ChallengeRules } from './rules';
import { brood, lamps, lantern, plates } from './seam';

const RULES = { shatter, nest, flood, cart, chain, lift, switches, overheat, lamps, plates, lantern, brood, prisms, pulse, menders, walls } satisfies Record<string, ChallengeRules>;
export type ChallengeKind = keyof typeof RULES;
export const isChallenge = (kind: string): kind is ChallengeKind => kind in RULES;

export interface Pad {
  kind: ChallengeKind;
  x: number;
  y: number;
  state: 'ready' | 'active' | 'cooldown' | 'done';
  timer: number;
  tries: number;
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
  /** How far the slag has closed in around the ring, 0..1. */
  heat = 0;
  /** Something to defend. Challenge machines go for it instead of the players. */
  decoy: { x: number; y: number; radius: number; hp: number; maxHp: number; flash: number } | null = null;
  /** Floor switches, in the order they must be hit. */
  readonly switches: { x: number; y: number; hit: boolean }[] = [];
  /** Lamps to light, with the ticks each has left to burn. */
  readonly lamps: { x: number; y: number; ticks: number }[] = [];
  /** Floor plates, and the order to step on them. */
  readonly plates: { x: number; y: number }[] = [];
  readonly order: number[] = [];
  /** Ticks left of the pattern being shown, then how much of it has been repeated. */
  showing = 0;
  repeated = 0;
  /** The plate that is lit right now, or -1. */
  litPlate = -1;
  /** What the light has to reach, and how long it has been there. */
  target: { x: number; y: number; lit: number } | null = null;
  /** How close the wreck is to waking, 0..1. */
  rebuilt = 0;
  /** The space left between closing walls. */
  room: { left: number; top: number; right: number; bottom: number } | null = null;
  /** Where the next step is, when there is one place to be. */
  goal: { x: number; y: number } | null = null;
  // Scratch space for the rules of the running challenge.
  toSpawn = 0;
  trackedId = 0;
  direction = 1;
  burns = 0;
  /** Ticks until the next burn counts. */
  burnPause = 0;
  standing: number[] = [];
  private hitsAtStart = 0;

  addPad(kind: ChallengeKind, x: number, y: number): void {
    this.pads.push({ kind, x, y, state: 'ready', timer: 0, tries: 0 });
  }

  private rules(): ChallengeRules | null {
    return this.active && RULES[this.active.kind];
  }

  get retrying(): boolean {
    return (this.active?.tries ?? 0) > 1;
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

  /** Harms the decoy if it is within reach. Returns true if it was hit. */
  hurtDecoy(x: number, y: number, radius: number, world: World): boolean {
    const d = this.decoy;
    if (!d || Math.hypot(d.x - x, d.y - y) > d.radius + radius) return false;
    d.hp--;
    d.flash = 5;
    world.events.push({ type: 'liftHit', x: d.x, y: d.y });
    return true;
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
    if (this.active?.kind !== 'overheat') this.heat = Math.max(0, this.heat - 0.03);
    if (this.decoy && this.decoy.flash > 0) this.decoy.flash--;
    if (!this.active) return;
    this.elapsed++;
    this.ticksLeft--;
    const outcome = this.rules()!.step(this, this.active, world);
    if (outcome) this.finish(this.active, outcome === 'won', world);
  }

  private start(pad: Pad, world: World): void {
    this.active = pad;
    pad.state = 'active';
    pad.tries++;
    this.elapsed = this.remaining = this.toSpawn = this.burns = this.burnPause = this.showing = this.repeated = 0;
    this.litPlate = -1;
    this.rebuilt = 0;
    this.standing = [];
    this.ticksLeft = data[pad.kind].ticks;
    this.hitsAtStart = totalHits(world.players);
    this.rules()!.start(this, pad, world);
    world.events.push({ type: 'challengeStarted', kind: pad.kind });
  }

  private finish(pad: Pad, won: boolean, world: World): void {
    this.active = null;
    this.ring = null;
    this.goal = this.target = this.room = null;
    this.showing = 0;
    this.litPlate = -1;
    this.geysers.length = this.switches.length = this.lamps.length = this.plates.length = this.order.length = 0;
    this.decoy = null;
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
