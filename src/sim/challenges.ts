import data from '../data/challenges.json';
import enemyData from '../data/enemies.json';
import { TICK_SECONDS } from './constants';
import { TILE, type ChallengeKind } from './level';
import type { ModuleId } from './modules';
import type { Player } from './types';
import { VIEW_H, VIEW_W, type World } from './world';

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
const KIND_BY_CHAR: Record<string, ChallengeKind> = { '1': 'shatter', '2': 'nest', '3': 'flood', '4': 'cart' };

/** Optional mini-challenges. Stepping on a pad starts one; the camera waits until it ends. */
export class Challenges {
  readonly pads: Pad[] = [];
  active: Pad | null = null;
  ticksLeft = 0;
  /** Kills or shatters still needed, for the HUD. */
  remaining = 0;
  /** Water level of the flood room, 0..1. */
  flood = 0;
  ring: { x: number; y: number; radius: number } | null = null;
  /** Ticks left outside the ring before failing. */
  grace = 0;
  readonly geysers: Geyser[] = [];
  private toSpawn = 0;
  private hitsAtStart = 0;
  private elapsed = 0;
  private cartId = 0;
  private cartDirection = 1;

  addPad(char: string, x: number, y: number): void {
    this.pads.push({ kind: KIND_BY_CHAR[char]!, x, y, state: 'ready', timer: 0 });
  }

  get title(): string {
    return this.active ? data[this.active.kind].title : '';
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
    if (this.active) this.run(this.active, world);
  }

  private start(pad: Pad, world: World): void {
    this.active = pad;
    pad.state = 'active';
    this.elapsed = 0;
    this.ticksLeft = data[pad.kind].ticks;
    this.hitsAtStart = totalHits(world.players);
    this.remaining = 0;
    if (pad.kind === 'shatter') {
      this.remaining = data.shatter.targets;
      this.placeTargets(pad, world);
    } else if (pad.kind === 'nest') {
      this.remaining = this.toSpawn = data.nest.walkers;
    } else if (pad.kind === 'flood') {
      this.ring = { x: pad.x, y: pad.y, radius: data.flood.radius };
      this.grace = data.flood.graceTicks;
    } else {
      this.cartDirection = 1;
      this.cartId = world.spawnEnemy('cart', 50, world.camY + 120, true)?.id ?? 0;
      this.remaining = 1;
    }
    world.events.push({ type: 'challengeStarted', kind: pad.kind });
  }

  private run(pad: Pad, world: World): void {
    this.elapsed++;
    this.ticksLeft--;
    let won = false;
    let lost = this.ticksLeft <= 0;

    if (pad.kind === 'shatter') {
      this.remaining = countChallengeEnemies(world);
      won = this.remaining === 0;
    } else if (pad.kind === 'nest') {
      if (this.toSpawn > 0 && this.elapsed % data.nest.spawnGapTicks === 1) {
        const side = this.toSpawn % 2 ? -1 : 1;
        const x = world.freeColumnNear(pad.x + side * (90 + 20 * this.toSpawn), world.camY - 16);
        if (world.spawnEnemy('walker', x, world.camY - 16, true)) this.toSpawn--;
      }
      this.remaining = countChallengeEnemies(world) + this.toSpawn;
      won = this.remaining === 0;
      if (totalHits(world.players) > this.hitsAtStart) lost = true;
    } else if (pad.kind === 'flood') {
      this.stepFlood(pad, world);
      if (this.grace <= 0) lost = true;
      else if (this.ticksLeft <= 0) [won, lost] = [true, false];
    } else {
      won = !this.stepCart(world);
    }

    // A hit on the same tick as the last kill still breaks "unhurt".
    if (won && !(pad.kind === 'nest' && lost)) this.finish(pad, true, world);
    else if (lost) this.finish(pad, false, world);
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

  private placeTargets(pad: Pad, world: World): void {
    const spots: { x: number; y: number }[] = [];
    // Prefer well-spaced spots; relax the spacing if the room is cramped.
    for (let tries = 0; spots.length < data.shatter.targets && tries < 600; tries++) {
      const spacing = tries < 300 ? 70 : 30;
      const x = (Math.floor(world.random() * (VIEW_W / TILE)) + 0.5) * TILE;
      const y = (Math.floor((world.camY + 40 + world.random() * (VIEW_H - 90)) / TILE) + 0.5) * TILE;
      const free = !world.level.solidAtPoint(x, y) && Math.hypot(x - pad.x, y - pad.y) > 60
        && y > world.camY + 24 && y < world.camY + VIEW_H - 24;
      if (free && spots.every((s) => Math.hypot(s.x - x, s.y - y) > spacing)) spots.push({ x, y });
    }
    for (const s of spots) world.spawnEnemy('target', s.x, s.y, true);
  }

  private stepFlood(pad: Pad, world: World): void {
    const cfg = data.flood;
    const ring = this.ring!;
    ring.x = pad.x + Math.sin(this.elapsed / 70) * cfg.drift[0]!;
    ring.y = pad.y + Math.sin(this.elapsed / 50) * cfg.drift[1]!;
    const inside = world.players.some(
      (p) => p.state === 'active' && Math.hypot(p.x - ring.x, p.y - ring.y) < ring.radius);
    this.grace = inside ? Math.min(cfg.graceTicks, this.grace + 0.5) : this.grace - 1;

    if (this.elapsed % cfg.geyserGapTicks === 0 && this.ticksLeft > cfg.geyserWarnTicks) {
      const angle = world.random() * Math.PI * 2;
      const distance = 30 + world.random() * 100;
      this.geysers.push({
        x: Math.max(40, Math.min(VIEW_W - 40, ring.x + Math.cos(angle) * distance)),
        y: Math.max(world.camY + 30, Math.min(world.camY + VIEW_H - 30, ring.y + Math.sin(angle) * distance)),
        timer: cfg.geyserWarnTicks,
      });
    }
    for (let i = this.geysers.length - 1; i >= 0; i--) {
      const g = this.geysers[i]!;
      if (--g.timer > 0) continue;
      world.ring(g.x, g.y, cfg.bullets, cfg.bulletSpeed, world.random() * Math.PI, 4);
      world.events.push({ type: 'geyser', x: g.x, y: g.y });
      this.geysers.splice(i, 1);
    }
  }

  /** The cart races back and forth on its rail. Returns false once destroyed. */
  private stepCart(world: World): boolean {
    for (let i = 0; i < world.enemies.count; i++) {
      const cart = world.enemies.items[i]!;
      if (cart.id !== this.cartId) continue;
      cart.x += this.cartDirection * enemyData.cart.speed * TICK_SECONDS;
      if (cart.x > VIEW_W - 50) this.cartDirection = -1;
      else if (cart.x < 50) this.cartDirection = 1;
      cart.y = world.camY + 120 + Math.sin(this.elapsed / 40) * 40;
      cart.dir = this.cartDirection > 0 ? 0 : 4;
      cart.anim += 1;
      return true;
    }
    return false;
  }
}

const totalHits = (players: readonly Player[]) => players.reduce((n, p) => n + p.hits, 0);

function countChallengeEnemies(world: World): number {
  let n = 0;
  for (let i = 0; i < world.enemies.count; i++) if (world.enemies.items[i]!.challenge) n++;
  return n;
}
