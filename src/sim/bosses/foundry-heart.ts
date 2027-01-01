import data from '../../data/bosses.json';
import { TICK_SECONDS } from '../constants';
import type { DamageSource } from '../enemies/behavior';
import { roll } from '../enemies/powder';
import type { World } from '../world';
import { Boss } from './boss';

const { crucible, core, burstTicks } = data.foundryHeart;

/** A strip of floor that slag is about to run down, or is running down. */
export interface PourLane {
  x: number;
  width: number;
  pouring: boolean;
}

/**
 * Stage 1, the Crucible: an armored furnace on rails. Shots barely scratch it
 * until a powder cart goes off beside it and cracks the armor.
 * Stage 2, the Core: the reactor climbs out and hunts on foot.
 */
export class FoundryHeart extends Boss {
  stage: 1 | 2 = 1;
  /** Ticks the armor stays open. */
  cracked = 0;
  readonly lanes: PourLane[] = [];
  /** Where the Core will land, while it is in the air. */
  landing: { x: number; y: number } | null = null;
  /** Height above the floor, 0..1, for drawing the leap. */
  height = 0;
  private phase = 0;
  private next = 0;
  private leaps = 0;
  private spin = 0;
  private from = { x: 0, y: 0 };

  constructor(hpScale = 1) {
    super(crucible, hpScale);
  }

  protected override soften(amount: number, source: DamageSource, world: World): number {
    if (this.stage === 2) return amount;
    if (source === 'cart') {
      this.cracked = crucible.crackTicks;
      world.events.push({ type: 'bossCracked', x: this.x, y: this.y });
      return amount;
    }
    return this.cracked > 0 || source === 'superWeapon' ? amount : amount * crucible.armor;
  }

  override get armored(): boolean {
    return this.stage === 1 && this.cracked === 0;
  }

  /** In the air it is out of reach, and does no harm until it lands. */
  override overlaps(x: number, y: number, radius: number): boolean {
    return this.height < 0.25 && super.overlaps(x, y, radius);
  }

  protected override nextStage(world: World): boolean {
    if (this.stage === 2) return false;
    this.stage = 2;
    this.stats = core;
    this.hp = this.maxHp = core.hp * this.hpScale;
    this.lanes.length = 0;
    this.cracked = 0;
    // The weapon's cap is per stage, or it would be spent on the shell.
    if (world.superWeapon) world.superWeapon.bossDamage = 0;
    this.setState('burst', burstTicks);
    world.score.kill(crucible.points);
    world.clearArena();
    world.events.push({ type: 'bossStage', x: this.x, y: this.y });
    return true;
  }

  override get fighting(): boolean {
    return super.fighting && this.state !== 'burst';
  }

  protected act(world: World): void {
    if (this.stage === 1) this.actCrucible(world);
    else this.actCore(world);
  }

  // ---- Stage 1 ---------------------------------------------------------------

  private actCrucible(world: World): void {
    if (this.cracked > 0) this.cracked--;
    if (this.state === 'intro') {
      this.y += (crucible.homeY - this.y) * 0.035;
      if (this.timer <= 0) this.setState('spray', crucible.spray.ticks);
      return;
    }
    // Rolls along its rail except while pouring, when it must hold still.
    if (this.state !== 'warnPour' && this.state !== 'pour') {
      this.phase++;
      const goal = 320 + Math.sin(this.phase * crucible.driftSpeed) * crucible.driftRange;
      this.x += (goal - this.x) * 0.06;
    }
    switch (this.state) {
      case 'spray': this.spray(world); break;
      case 'carts': this.sendCarts(world); break;
      case 'warnPour':
        if (this.timer <= 0) {
          for (const lane of this.lanes) lane.pouring = true;
          world.events.push({ type: 'bossPour' });
          this.setState('pour', crucible.pour.pourTicks);
        }
        break;
      case 'pour':
        for (const p of world.players) {
          if (this.lanes.some((l) => Math.abs(p.x - l.x) < l.width / 2 - 4) && p.y > this.y + 30) world.hurtPlayer(p);
        }
        if (this.timer <= 0) {
          this.lanes.length = 0;
          this.setState('rest', crucible.restTicks);
        }
        break;
      default:
        if (this.timer <= 0) this.nextCrucibleAttack(world);
    }
  }

  private nextCrucibleAttack(world: World): void {
    this.next = (this.next + 1) % 3;
    if (this.next === 0) this.setState('spray', crucible.spray.ticks);
    else if (this.next === 1) this.setState('carts', crucible.carts.ticks);
    else this.startPour(world);
  }

  private spray(world: World): void {
    const s = crucible.spray;
    const interval = this.enraged ? s.enragedIntervalTicks : s.intervalTicks;
    if (this.timer % interval === 0) this.fan(world, s.bullets, s.spread, s.bulletSpeed, 46);
    if (this.timer <= 0) this.setState('rest', crucible.restTicks);
  }

  private sendCarts(world: World): void {
    const cfg = crucible.carts;
    const count = this.enraged ? cfg.enragedCount : cfg.count;
    const age = cfg.ticks - this.timer;
    const index = Math.floor(age / cfg.gapTicks);
    if (age % cfg.gapTicks === 1 && index < count) {
      let rolling = 0;
      for (let i = 0; i < world.enemies.count; i++) if (world.enemies.items[i]!.kind === 'powder') rolling++;
      const side = index % 2 ? -1 : 1;
      const cart = rolling < cfg.max ? world.spawnEnemy('powder', side > 0 ? 56 : 584, world.camY + cfg.y, false) : null;
      if (cart) roll(cart, side, 0);
      world.events.push({ type: 'bossCharge', x: this.x, y: this.y });
    }
    if (this.timer % 62 === 0) this.fan(world, 3, 0.3, crucible.spray.bulletSpeed, 46);
    if (this.timer <= 0) this.setState('rest', crucible.restTicks);
  }

  private startPour(world: World): void {
    const cfg = crucible.pour;
    const count = this.enraged ? cfg.enragedLanes : cfg.lanes;
    // One lane is always aimed at someone; the rest leave gaps wide enough to stand in.
    const slots = Array.from({ length: 6 }, (_, i) => 90 + i * 92);
    const target = world.nearestPlayer(this.x, this.y);
    slots.sort((a, b) => Math.abs(a - (target?.x ?? 320)) - Math.abs(b - (target?.x ?? 320)));
    const chosen = [slots.shift()!];
    while (chosen.length < count) chosen.push(slots.splice(Math.floor(world.random() * slots.length), 1)[0]!);
    for (const x of chosen) this.lanes.push({ x, width: cfg.laneWidth, pouring: false });
    this.setState('warnPour', cfg.warnTicks);
    world.events.push({ type: 'enemyCharge', x: this.x, y: this.y });
  }

  // ---- Stage 2 ---------------------------------------------------------------

  private actCore(world: World): void {
    switch (this.state) {
      case 'burst':
        this.y += (110 - this.y) * 0.04;
        if (this.timer <= 0) {
          this.next = 0;
          world.events.push({ type: 'bossReady', x: this.x, y: this.y });
          this.setState('stalk', core.stalk.ticks);
        }
        break;
      case 'stalk': this.stalk(world); break;
      case 'warnSpiral':
        if (this.timer <= 0) this.setState('spiral', core.spiral.ticks);
        break;
      case 'spiral': this.spiral(world); break;
      case 'warnLeap': {
        const target = world.nearestPlayer(this.x, this.y);
        // Follows its target, then commits for the last few ticks.
        if (target && this.landing && this.timer > 14) Object.assign(this.landing, clampToArena(target));
        if (this.timer <= 0) {
          this.from = { x: this.x, y: this.y };
          this.setState('leap', core.leap.airTicks);
        }
        break;
      }
      case 'leap': this.leap(world); break;
      case 'stuck':
        if (this.timer <= 0) {
          if (--this.leaps > 0) this.startLeap(world);
          else this.setState('rest', core.restTicks);
        }
        break;
      default:
        if (this.timer <= 0) this.nextCoreAttack(world);
    }
  }

  private nextCoreAttack(world: World): void {
    this.next = (this.next + 1) % 3;
    if (this.next === 0) this.setState('stalk', core.stalk.ticks);
    else if (this.next === 1) {
      this.setState('warnSpiral', core.spiral.warnTicks);
      world.events.push({ type: 'enemyCharge', x: this.x, y: this.y });
    } else {
      this.leaps = this.enraged ? core.leap.enragedRepeats : core.leap.repeats;
      this.startLeap(world);
    }
  }

  /** Circles at a distance, firing bursts. */
  private stalk(world: World): void {
    const cfg = core.stalk;
    const target = world.nearestPlayer(this.x, this.y);
    if (target) {
      this.phase++;
      const around = this.phase / 46;
      const goal = clampToArena({ x: target.x + Math.cos(around) * cfg.distance, y: target.y + Math.sin(around) * cfg.distance * 0.8 });
      const [dx, dy] = [goal.x - this.x, goal.y - this.y];
      const d = Math.hypot(dx, dy);
      const step = Math.min(d, (this.enraged ? cfg.enragedSpeed : cfg.speed) * TICK_SECONDS);
      if (d > 0) {
        this.x += (dx / d) * step;
        this.y += (dy / d) * step;
      }
    }
    if (this.timer % cfg.shotGapTicks === 0 && target) {
      const angle = Math.atan2(target.y - this.y, target.x - this.x);
      for (const o of cfg.spread) world.shootEnemyBullet(this.x + Math.cos(angle) * 26, this.y + Math.sin(angle) * 26, angle + o, cfg.bulletSpeed);
      world.events.push({ type: 'enemyShot', x: this.x, y: this.y });
    }
    if (this.timer <= 0) this.setState('rest', core.restTicks);
  }

  private spiral(world: World): void {
    const cfg = core.spiral;
    if (this.timer % cfg.intervalTicks === 0) {
      this.spin += cfg.turn;
      world.ring(this.x, this.y, this.enraged ? cfg.enragedArms : cfg.arms, cfg.bulletSpeed, this.spin, 26);
      world.events.push({ type: 'enemyShot', x: this.x, y: this.y });
    }
    if (this.timer <= 0) this.setState('rest', core.restTicks);
  }

  private startLeap(world: World): void {
    this.landing = clampToArena(world.nearestPlayer(this.x, this.y) ?? { x: 320, y: 180 });
    this.setState('warnLeap', core.leap.warnTicks);
    world.events.push({ type: 'bossCharge', x: this.x, y: this.y });
  }

  private leap(world: World): void {
    const cfg = core.leap;
    const to = this.landing!;
    const k = 1 - Math.max(0, this.timer) / cfg.airTicks;
    this.x = this.from.x + (to.x - this.from.x) * k;
    this.y = this.from.y + (to.y - this.from.y) * k;
    this.height = Math.sin(k * Math.PI);
    if (this.timer > 0) return;
    this.height = 0;
    this.landing = null;
    world.burnPlayers(this.x, this.y, cfg.radius);
    world.ring(this.x, this.y, cfg.ringBullets, cfg.bulletSpeed, (this.leaps % 2) * (Math.PI / cfg.ringBullets), 40);
    world.events.push({ type: 'bossSlam', x: this.x, y: this.y + 10 });
    this.setState('stuck', cfg.stuckTicks);
  }

  // ---- Shared ----------------------------------------------------------------

  private fan(world: World, bullets: number, spread: number, speed: number, reach: number): void {
    const target = world.nearestPlayer(this.x, this.y);
    if (!target) return;
    const angle = Math.atan2(target.y - this.y, target.x - this.x);
    for (let i = 0; i < bullets; i++) {
      const a = angle + (i - (bullets - 1) / 2) * spread;
      world.shootEnemyBullet(this.x + Math.cos(a) * reach, this.y + 20 + Math.sin(a) * 20, a, speed);
    }
    world.events.push({ type: 'enemyShot', x: this.x, y: this.y + 30 });
  }
}

const clampToArena = (p: { x: number; y: number }) => ({
  x: Math.max(80, Math.min(560, p.x)), y: Math.max(76, Math.min(290, p.y)),
});
