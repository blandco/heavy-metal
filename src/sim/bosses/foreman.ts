import data from '../../data/bosses.json';
import { TICK_SECONDS } from '../constants';
import type { DamageSource } from '../enemies/behavior';
import { TILE } from '../level';
import type { Moving } from '../types';
import { VIEW_W, type World } from '../world';
import { Boss } from './boss';

const { overseer, salvage, mind, burstTicks } = data.foreman;

/** A stolen length of the Auger, sent straight across the room. */
export interface DrillRun {
  readonly segments: Moving[];
  /** 1 to the right, -1 to the left. */
  way: 1 | -1;
  y: number;
  /** Ticks left of the warning. */
  warn: number;
}

/**
 * The mind that runs the mine.
 * Stage 1, the overseer: hides behind a shield that only its own beams can break.
 * Stage 2, rebuilt: wears pieces of the three machines above and uses all of them.
 * Stage 3, the bare mind: runs for it while the roof comes down.
 */
export class Foreman extends Boss {
  stage: 1 | 2 | 3 = 1;
  /** Ticks the shield stays down. */
  cracked = 0;
  drill: DrillRun | null = null;
  private phase = 0;
  private next = 0;
  private runs = 0;
  private boulders = 0;
  private flight = { x: 320, y: 180 };

  constructor(hpScale = 1) {
    super(overseer, hpScale);
  }

  override get armored(): boolean {
    return this.stage === 1 && this.cracked === 0;
  }

  override get fighting(): boolean {
    return super.fighting && this.state !== 'burst';
  }

  protected override soften(amount: number, source: DamageSource, world: World): number {
    if (this.stage !== 1) return amount;
    if (source === 'beam') {
      if (this.cracked === 0) world.events.push({ type: 'bossCracked', x: this.x, y: this.y });
      this.cracked = overseer.crackTicks;
      // The beams open the way; the guns have to do the rest.
      return amount * overseer.beamShare;
    }
    return this.cracked > 0 || source === 'superWeapon' ? amount : amount * overseer.armor;
  }

  override overlaps(x: number, y: number, radius: number): boolean {
    return super.overlaps(x, y, radius) || this.drillAt(x, y, radius) !== null;
  }

  /** Shots at the drill count too: it is part of the same machine. */
  private drillAt(x: number, y: number, radius: number): Moving | null {
    if (!this.drill || this.drill.warn > 0) return null;
    return this.drill.segments.find((s) => Math.hypot(s.x - x, s.y - y) < salvage.drill.radius + radius) ?? null;
  }

  override centerNear(x: number, y: number): { x: number; y: number } {
    return this.drillAt(x, y, 20) ?? this;
  }

  override settle(): void {
    super.settle();
    for (const s of this.drill?.segments ?? []) {
      s.prevX = s.x;
      s.prevY = s.y;
    }
  }

  protected override nextStage(world: World): boolean {
    if (this.stage === 3) return false;
    world.score.kill(this.stats.points);
    this.stage = this.stage === 1 ? 2 : 3;
    this.stats = this.stage === 2 ? salvage : mind;
    this.hp = this.maxHp = this.stats.hp * this.hpScale;
    this.lanes.length = 0;
    this.drill = null;
    this.cracked = this.next = this.phase = 0;
    // The weapon's cap is per stage.
    if (world.superWeapon) world.superWeapon.bossDamage = 0;
    this.setState('burst', burstTicks);
    world.clearArena();
    world.events.push({ type: 'bossStage', x: this.x, y: this.y });
    return true;
  }

  protected act(world: World): void {
    if (this.state === 'burst') {
      this.y += ((this.stage === 2 ? salvage.homeY : 150) - this.y) * 0.04;
      this.x += (320 - this.x) * 0.04;
      if (this.timer > 0) return;
      world.events.push({ type: 'bossReady', x: this.x, y: this.y });
      if (this.stage === 2) this.setState('fan', salvage.fan.ticks);
      else this.flee(world);
    } else if (this.stage === 1) this.actOverseer(world);
    else if (this.stage === 2) this.actSalvage(world);
    else this.actMind(world);
  }

  // ---- Stage 1 ---------------------------------------------------------------

  private actOverseer(world: World): void {
    if (this.cracked > 0) this.cracked--;
    if (this.state === 'intro') {
      this.y += (overseer.homeY - this.y) * 0.035;
      if (this.timer > 0) return;
      // One after another, so there is always a part of the room that is dark.
      overseer.beacons.forEach(([x, y], i) => {
        const e = world.spawnEnemy('beacon', x!, y!, false);
        if (!e) return;
        e.timer += i * overseer.beaconGapTicks;
        if (y! > 250) e.vy = -Math.PI / 2;
      });
      this.setState('fan', overseer.fan.ticks);
      return;
    }
    this.sway(overseer.driftRange, overseer.driftSpeed);
    if (this.state === 'fan') {
      const f = overseer.fan;
      if (this.timer % (this.enraged ? f.enragedGapTicks : f.gapTicks) === 0) this.fan(world, f);
      if (this.timer <= 0) this.setState('rest', overseer.restTicks);
    } else if (this.state === 'curtain') {
      const c = overseer.curtain;
      if (this.timer % (this.enraged ? c.enragedGapTicks : c.gapTicks) === 0) this.dropCurtain(world);
      if (this.timer <= 0) this.setState('rest', overseer.restTicks);
    } else if (this.timer <= 0) {
      this.next = 1 - this.next;
      if (this.next) this.setState('curtain', overseer.curtain.ticks);
      else this.setState('fan', overseer.fan.ticks);
    }
  }

  /** A row of shots right across the room, with one way through. */
  private dropCurtain(world: World): void {
    const c = overseer.curtain;
    const hole = Math.floor(world.random() * (c.bullets - c.hole));
    for (let i = 0; i < c.bullets; i++) {
      if (i >= hole && i < hole + c.hole) continue;
      const x = 48 + (i * (VIEW_W - 96)) / (c.bullets - 1);
      // The corners of the roof are rock, so those start a little lower.
      let y = 42;
      while (y < 140 && world.level.solidAtPoint(x, y - 8)) y += TILE;
      world.shootEnemyBullet(x, y, Math.PI / 2, c.bulletSpeed);
    }
    world.events.push({ type: 'enemyShot', x: this.x, y: this.y });
  }

  // ---- Stage 2 ---------------------------------------------------------------

  private actSalvage(world: World): void {
    const { slam, pour } = salvage;
    this.runDrill(world);
    switch (this.state) {
      case 'fan':
        this.sway(salvage.driftRange, salvage.driftSpeed);
        if (this.timer % salvage.fan.gapTicks === 0) this.fan(world, salvage.fan);
        if (this.timer <= 0) this.setState('rest', salvage.restTicks);
        break;
      case 'track': {
        const target = world.nearestPlayer(this.x, this.y);
        const reach = target ? Math.max(90, Math.min(550, target.x)) - this.x : 0;
        this.x += Math.max(-slam.trackSpeed, Math.min(slam.trackSpeed, reach * 0.1));
        if (this.timer > 0) break;
        this.setState('lock', slam.lockTicks);
        world.events.push({ type: 'bossCharge', x: this.x, y: this.y });
        break;
      }
      case 'lock':
        if (this.timer <= 0) this.setState('charge', 0);
        break;
      case 'charge':
        this.y += slam.speed * TICK_SECONDS;
        if (this.y < slam.stopY) break;
        this.y = slam.stopY;
        world.ring(this.x, this.y, slam.ringBullets, slam.bulletSpeed, world.random(), 44);
        world.events.push({ type: 'bossSlam', x: this.x, y: this.y + 30 });
        this.setState('stuck', slam.stuckTicks);
        break;
      case 'stuck':
        if (this.timer <= 0) this.setState('return', slam.returnTicks);
        break;
      case 'return':
        this.y += (salvage.homeY - this.y) * 0.08;
        if (this.timer <= 0) this.setState('rest', salvage.restTicks);
        break;
      case 'warnPour':
        if (this.timer > 0) break;
        for (const lane of this.lanes) lane.pouring = true;
        world.events.push({ type: 'bossPour' });
        this.setState('pour', pour.pourTicks);
        break;
      case 'pour':
        for (const p of world.players) {
          if (this.lanes.some((l) => Math.abs(p.x - l.x) < l.width / 2 - 4) && p.y > this.y + 30) world.hurtPlayer(p);
        }
        if (this.timer > 0) break;
        this.lanes.length = 0;
        this.setState('rest', salvage.restTicks);
        break;
      case 'drill':
        this.sway(salvage.driftRange, salvage.driftSpeed);
        if (this.drill) break;
        if (--this.runs > 0) this.sendDrill(world);
        else this.setState('rest', salvage.restTicks);
        break;
      default:
        this.y += (salvage.homeY - this.y) * 0.08;
        if (this.timer <= 0) this.nextSalvageAttack(world);
    }
  }

  private nextSalvageAttack(world: World): void {
    this.next = (this.next + 1) % 4;
    if (this.next === 0) this.setState('fan', salvage.fan.ticks);
    else if (this.next === 1) this.setState('track', salvage.slam.trackTicks);
    else if (this.next === 2) this.startPour(world);
    else {
      this.runs = this.enraged ? salvage.drill.enragedRuns : salvage.drill.runs;
      this.setState('drill', 0);
      this.sendDrill(world);
    }
  }

  private startPour(world: World): void {
    const cfg = salvage.pour;
    const slots = Array.from({ length: 6 }, (_, i) => 90 + i * 92);
    const target = world.nearestPlayer(this.x, this.y);
    slots.sort((a, b) => Math.abs(a - (target?.x ?? 320)) - Math.abs(b - (target?.x ?? 320)));
    const chosen = [slots.shift()!];
    while (chosen.length < (this.enraged ? cfg.enragedLanes : cfg.lanes)) chosen.push(slots.splice(Math.floor(world.random() * slots.length), 1)[0]!);
    for (const x of chosen) this.lanes.push({ x, width: cfg.laneWidth, pouring: false });
    this.setState('warnPour', cfg.warnTicks);
    world.events.push({ type: 'enemyCharge', x: this.x, y: this.y });
  }

  /** Crosses at the height of whoever is nearest, from alternate sides. */
  private sendDrill(world: World): void {
    const cfg = salvage.drill;
    const way = this.runs % 2 ? 1 : -1;
    const y = Math.max(150, Math.min(318, world.nearestPlayer(this.x, this.y)?.y ?? 240));
    const from = way > 0 ? -30 : VIEW_W + 30;
    this.drill = {
      way, y, warn: cfg.warnTicks,
      segments: Array.from({ length: cfg.segments }, (_, i) => ({ x: from - way * i * cfg.spacing, y, prevX: from - way * i * cfg.spacing, prevY: y })),
    };
    world.events.push({ type: 'bossCharge', x: way > 0 ? 40 : 600, y });
  }

  private runDrill(world: World): void {
    const { drill } = this;
    if (!drill) return;
    if (drill.warn > 0) {
      drill.warn--;
      return;
    }
    const cfg = salvage.drill;
    for (const s of drill.segments) s.x += drill.way * cfg.speed * TICK_SECONDS;
    const head = drill.segments[0]!;
    // Sheds a pair of shots now and then, so hugging its path is not free.
    if (Math.floor(head.x / 130) !== Math.floor(head.prevX / 130) && head.x > 60 && head.x < 580) {
      for (const a of [-1.57, 1.57]) world.shootEnemyBullet(head.x, head.y + Math.sin(a) * 18, a, cfg.bulletSpeed);
    }
    const tail = drill.segments.at(-1)!;
    if (drill.way > 0 ? tail.x > VIEW_W + 30 : tail.x < -30) this.drill = null;
  }

  // ---- Stage 3 ---------------------------------------------------------------

  private actMind(world: World): void {
    if (this.state === 'flee') {
      const [dx, dy] = [this.flight.x - this.x, this.flight.y - this.y];
      const d = Math.hypot(dx, dy);
      const step = Math.min(d, mind.speed * TICK_SECONDS);
      if (d > 0) {
        this.x += (dx / d) * step;
        this.y += (dy / d) * step;
      }
      // Out of breath: this is the time to shoot.
      if (d < 3 || this.timer <= 0) this.setState('pant', this.enraged ? mind.enragedPantTicks : mind.pantTicks);
    } else {
      if (this.timer % mind.shotGapTicks === 0) {
        world.ring(this.x, this.y, mind.ringBullets, mind.bulletSpeed, world.random() * Math.PI, 16);
        world.events.push({ type: 'enemyShot', x: this.x, y: this.y });
      }
      if (this.timer <= 0) this.flee(world);
    }
    this.dropRocks(world);
  }

  /** Runs for whichever corner is farthest from everyone, but never the one it is in. */
  private flee(world: World): void {
    const spots = [[92, 84], [548, 84], [92, 284], [548, 284], [320, 74], [320, 290]].map(([x, y]) => ({ x: x!, y: y! }))
      .filter((s) => Math.hypot(s.x - this.x, s.y - this.y) > 90);
    const room = (s: { x: number; y: number }) => Math.min(...world.players.filter((p) => p.state === 'active').map((p) => Math.hypot(p.x - s.x, p.y - s.y)), 999) + world.random() * 110;
    const scored = spots.map((s) => ({ s, room: room(s) })).sort((a, b) => b.room - a.room);
    this.flight = scored[0]!.s;
    this.setState('flee', 240);
  }

  private dropRocks(world: World): void {
    const cfg = mind.rocks;
    if (this.anim % (this.enraged ? cfg.enragedGapTicks : cfg.gapTicks) !== 0) return;
    // Every third one is meant for somebody.
    const target = Math.floor(this.anim / cfg.gapTicks) % 3 === 0 ? world.nearestPlayer(this.x, this.y) : null;
    const x = target?.x ?? 56 + world.random() * 528;
    const y = target?.y ?? 56 + world.random() * 264;
    world.lob(x, y, x, y, cfg.flightTicks, cfg.radius, true);
  }

  /** Some stay as boulders. Any gun breaks them, so they can't wall anyone in. */
  override rockLanded(x: number, y: number, world: World): void {
    if (this.stage !== 3 || this.beaten || this.boulders >= mind.rocks.maxBoulders || world.random() > mind.rocks.stay) return;
    const [col, row] = [Math.floor(x / TILE), Math.floor(y / TILE)];
    const clear = [...world.players, this].every((p) => Math.hypot(p.x - (col + 0.5) * TILE, p.y - (row + 0.5) * TILE) > 44);
    if (clear && world.level.place(col, row, 'o')) this.boulders++;
  }

  // ---- Shared ----------------------------------------------------------------

  private sway(range: number, speed: number): void {
    this.phase++;
    this.x += (320 + Math.sin(this.phase * speed) * range - this.x) * 0.06;
  }

  private fan(world: World, f: { bullets: number; spread: number; bulletSpeed: number }): void {
    const target = world.nearestPlayer(this.x, this.y);
    if (!target) return;
    const angle = Math.atan2(target.y - this.y, target.x - this.x);
    for (let i = 0; i < f.bullets; i++) {
      const a = angle + (i - (f.bullets - 1) / 2) * f.spread;
      world.shootEnemyBullet(this.x + Math.cos(a) * 42, this.y + 14 + Math.sin(a) * 22, a, f.bulletSpeed);
    }
    world.events.push({ type: 'enemyShot', x: this.x, y: this.y + 30 });
  }
}
