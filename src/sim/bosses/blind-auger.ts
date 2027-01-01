import data from '../../data/bosses.json';
import { TICK_SECONDS } from '../constants';
import type { DamageSource } from '../enemies/behavior';
import type { Moving } from '../types';
import type { World } from '../world';
import { Boss } from './boss';

const cfg = data.blindAuger;
const EDGE = { left: 46, right: 594, top: 46, bottom: 312 };

/** One digging body: a head that steers and a tail that follows it. */
export interface Worm {
  /** Head first. */
  readonly segments: Moving[];
  heading: number;
  state: 'crawl' | 'warn' | 'charge' | 'stuck';
  timer: number;
  /** Where it heard something. */
  heard: { x: number; y: number };
  charges: number;
  wander: number;
}

const segment = (x: number, y: number): Moving => ({ x, y, prevX: x, prevY: y });

/**
 * It cannot see, so it charges at the last gunshot. Gas caught under it cracks
 * the plating. At half health it breaks in two, and both halves hunt.
 */
export class BlindAuger extends Boss {
  readonly worms: Worm[] = [{
    segments: Array.from({ length: cfg.segments }, (_, i) => segment(320, -40 - i * cfg.spacing)),
    heading: Math.PI / 2, state: 'crawl', timer: 0, heard: { x: 320, y: 180 }, charges: 0, wander: 0,
  }];
  /** Ticks the plating stays open. */
  cracked = 0;
  private rattle = 0;

  constructor(hpScale = 1) {
    super(cfg, hpScale);
  }

  get split(): boolean {
    return this.worms.length > 1;
  }

  /** The halves tear apart along the plating, so shots always bite. */
  override get armored(): boolean {
    return !this.split && this.cracked === 0;
  }

  protected override soften(amount: number, source: DamageSource, world: World): number {
    // Tougher in halves, though never enough to feel like armor.
    if (this.split) return source === 'superWeapon' ? amount : amount * cfg.splitArmor;
    if (source === 'gas') {
      if (this.cracked < cfg.crackTicks - 60) world.events.push({ type: 'bossCracked', x: this.x, y: this.y });
      this.cracked = cfg.crackTicks;
    }
    const landed = this.armored && source !== 'superWeapon' ? amount * cfg.armor : amount;
    // No single hit may skip the split.
    return Math.min(landed, Math.max(0, this.hp - this.maxHp / 2));
  }

  override hit(amount: number, source: DamageSource, world: World): number {
    const dealt = super.hit(amount, source, world);
    if (this.fighting && !this.split && this.hp <= this.maxHp / 2 + 0.01) this.breakInTwo(world);
    return dealt;
  }

  private breakInTwo(world: World): void {
    const [worm] = this.worms as [Worm];
    this.cracked = 0;
    const back = worm.segments.splice(cfg.halfSegments - 1).reverse();
    for (const half of [worm.segments, back]) {
      // Each half grows out to the same length from where it was torn.
      while (half.length < cfg.halfSegments) half.push(segment(half.at(-1)!.x, half.at(-1)!.y));
    }
    const heading = Math.atan2(back[0]!.y - back[1]!.y, back[0]!.x - back[1]!.x);
    this.worms.push({ segments: back, heading, state: 'crawl', timer: cfg.crawl.splitTicks, heard: { ...worm.heard }, charges: 0, wander: Math.PI });
    Object.assign(worm, { state: 'crawl', timer: cfg.crawl.splitTicks / 2, charges: 0 });
    world.clearEnemyBullets(true);
    world.events.push({ type: 'bossSplit', x: back[0]!.x, y: back[0]!.y });
  }

  override overlaps(x: number, y: number, radius: number): boolean {
    return this.worms.some((w) => w.segments.some((s, i) => Math.hypot(s.x - x, s.y - y) < (i === 0 ? cfg.radius : cfg.segmentRadius) + radius));
  }

  override centerNear(x: number, y: number): { x: number; y: number } {
    let best: Moving = this;
    for (const w of this.worms) for (const s of w.segments) if (Math.hypot(s.x - x, s.y - y) < Math.hypot(best.x - x, best.y - y)) best = s;
    return best;
  }

  override settle(): void {
    super.settle();
    for (const w of this.worms) {
      for (const s of w.segments) {
        s.prevX = s.x;
        s.prevY = s.y;
      }
    }
  }

  protected act(world: World): void {
    if (this.cracked > 0) this.cracked--;
    if (this.state === 'intro') {
      const [worm] = this.worms as [Worm];
      crawlTo(worm, { x: 320, y: 120 }, cfg.crawl.speed * 1.5, 1);
      if (this.timer <= 0) {
        this.setState('hunt', 0);
        worm.timer = 60;
      }
    } else {
      this.worms.forEach((w, i) => this.hunt(w, i, world));
      this.rattlePlates(world);
      this.seep(world);
    }
    this.x = this.worms[0]!.segments[0]!.x;
    this.y = this.worms[0]!.segments[0]!.y;
  }

  private hunt(w: Worm, index: number, world: World): void {
    const head = w.segments[0]!;
    w.timer--;
    switch (w.state) {
      case 'crawl': {
        // Circles the room, feeling its way.
        w.wander += 0.011;
        const goal = { x: 320 + Math.cos(w.wander) * 205, y: 178 + Math.sin(w.wander * 1.6) * 92 };
        crawlTo(w, goal, this.split ? cfg.crawl.splitSpeed : cfg.crawl.speed, cfg.crawl.turn);
        clampToArena(head);
        // The halves take turns, so there is always a side to run to.
        if (w.timer <= 0 && !this.worms.some((o) => o !== w && (o.state === 'warn' || o.state === 'charge'))) {
          w.charges = this.split ? cfg.charge.splitRepeats : cfg.charge.repeats;
          this.listen(w, world);
        }
        break;
      }
      case 'warn': {
        if (w.timer > cfg.charge.commitTicks) w.heard = this.sound(w, world);
        const angle = Math.atan2(w.heard.y - head.y, w.heard.x - head.x);
        w.heading += Math.atan2(Math.sin(angle - w.heading), Math.cos(angle - w.heading)) * 0.2;
        if (w.timer > 0) break;
        w.heading = angle;
        w.state = 'charge';
        w.timer = cfg.charge.maxTicks;
        break;
      }
      case 'charge': {
        const step = cfg.charge.speed * TICK_SECONDS;
        head.x += Math.cos(w.heading) * step;
        head.y += Math.sin(w.heading) * step;
        follow(w);
        world.ignite(head.x, head.y, cfg.radius);
        const out = head.x < EDGE.left || head.x > EDGE.right || head.y < EDGE.top || head.y > EDGE.bottom;
        if (!out && w.timer > 0) break;
        clampToArena(head);
        world.ring(head.x, head.y, cfg.charge.ringBullets, cfg.charge.bulletSpeed, w.heading + Math.PI / cfg.charge.ringBullets, 26);
        world.events.push({ type: 'bossSlam', x: head.x, y: head.y });
        w.state = 'stuck';
        w.timer = cfg.charge.stuckTicks;
        break;
      }
      default:
        if (w.timer > 0) break;
        if (--w.charges > 0) this.listen(w, world);
        else {
          w.state = 'crawl';
          w.timer = (this.split ? cfg.crawl.splitTicks : cfg.crawl.ticks) * (this.enraged ? 0.7 : 1) + index * 20;
        }
    }
  }

  private listen(w: Worm, world: World): void {
    w.state = 'warn';
    w.timer = cfg.charge.warnTicks;
    w.heard = this.sound(w, world);
    world.events.push({ type: 'bossCharge', x: w.segments[0]!.x, y: w.segments[0]!.y });
  }

  /** The last gunshot, or footsteps if nobody has fired for a while. */
  private sound(w: Worm, world: World): { x: number; y: number } {
    const { noise } = world;
    if (noise && world.tick - noise.tick < cfg.deafTicks) return { x: noise.x, y: noise.y };
    const near = world.nearestPlayer(w.segments[0]!.x, w.segments[0]!.y);
    return near ? { x: near.x, y: near.y } : { x: 320, y: 180 };
  }

  /** Loose plates shake shots out of both sides while it crawls. */
  private rattlePlates(world: World): void {
    if (++this.rattle % cfg.crawl.rattleGapTicks !== 0) return;
    const odd = (this.rattle / cfg.crawl.rattleGapTicks) % 2;
    for (const w of this.worms) {
      if (w.state !== 'crawl') continue;
      w.segments.forEach((s, i) => {
        const ahead = w.segments[i - 1];
        if (!ahead || i % 2 !== odd) return;
        const along = Math.atan2(ahead.y - s.y, ahead.x - s.x);
        for (const side of [-1, 1]) world.shootEnemyBullet(s.x + Math.cos(along + side * 1.57) * 18, s.y + Math.sin(along + side * 1.57) * 18, along + side * 1.57, cfg.crawl.bulletSpeed);
      });
      world.events.push({ type: 'enemyShot', x: w.segments[0]!.x, y: w.segments[0]!.y });
    }
  }

  /** The seam keeps leaking, so there is always another pocket to lure it into. */
  private seep(world: World): void {
    if (this.anim % cfg.gas.gapTicks !== 0) return;
    let pockets = 0;
    for (let i = 0; i < world.enemies.count; i++) if (world.enemies.items[i]!.kind === 'gas') pockets++;
    if (pockets >= cfg.gas.max) return;
    for (let tries = 0; tries < 12; tries++) {
      const x = 90 + world.random() * 460;
      const y = 80 + world.random() * 210;
      const clear = world.players.every((p) => p.state !== 'active' || Math.hypot(p.x - x, p.y - y) > cfg.gas.away);
      if (!clear || world.level.solidAtPoint(x, y) || this.overlaps(x, y, 40)) continue;
      world.spawnEnemy('gas', x, y, false);
      world.events.push({ type: 'gasVent', x, y });
      return;
    }
  }
}

function crawlTo(w: Worm, goal: { x: number; y: number }, speed: number, turn: number): void {
  const head = w.segments[0]!;
  const angle = Math.atan2(goal.y - head.y, goal.x - head.x);
  const off = Math.atan2(Math.sin(angle - w.heading), Math.cos(angle - w.heading));
  w.heading += Math.max(-turn, Math.min(turn, off));
  head.x += Math.cos(w.heading) * speed * TICK_SECONDS;
  head.y += Math.sin(w.heading) * speed * TICK_SECONDS;
  follow(w);
}

/** Each segment is pulled along behind the one in front. */
function follow(w: Worm): void {
  for (let i = 1; i < w.segments.length; i++) {
    const [a, b] = [w.segments[i - 1]!, w.segments[i]!];
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    if (d <= cfg.spacing) continue;
    b.x = a.x + ((b.x - a.x) / d) * cfg.spacing;
    b.y = a.y + ((b.y - a.y) / d) * cfg.spacing;
  }
}

function clampToArena(p: { x: number; y: number }): void {
  p.x = Math.max(EDGE.left, Math.min(EDGE.right, p.x));
  p.y = Math.max(EDGE.top, Math.min(EDGE.bottom, p.y));
}
