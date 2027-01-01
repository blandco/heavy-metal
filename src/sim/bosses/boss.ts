import modules from '../../data/modules.json';
import { applyDamage, superWeaponBossDamage } from '../damage';
import type { DamageSource } from '../enemies/behavior';
import type { Moving } from '../types';
import type { World } from '../world';

export interface BossStats {
  name: string;
  /** Used in hints: "Hit <short> to ..." */
  short: string;
  /** Shown as the fight opens. */
  hint?: string;
  hp: number;
  halfWidth: number;
  halfHeight: number;
  points: number;
  introTicks: number;
  defeatTicks: number;
  enrageFraction: number;
}

/** A strip of floor that slag is about to run down, or is running down. */
export interface PourLane {
  x: number;
  width: number;
  pouring: boolean;
}

/**
 * What every boss shares: health, the weapon's damage cap, module drops and the
 * long goodbye. A subclass adds its attacks in act() and may have several stages.
 */
export abstract class Boss implements Moving {
  x = 320;
  y = -70;
  prevX = 320;
  prevY = -70;
  hp: number;
  maxHp: number;
  state = 'intro';
  timer: number;
  anim = 0;
  flash = 0;
  readonly lanes: PourLane[] = [];
  /** A spot it is about to come down on. */
  landing: { x: number; y: number } | null = null;

  constructor(public stats: BossStats, protected readonly hpScale: number) {
    this.hp = this.maxHp = stats.hp * hpScale;
    this.timer = stats.introTicks;
  }

  /** One tick of movement and attacks while alive. */
  protected abstract act(world: World): void;

  /** Called when health runs out. Return true if another stage begins instead. */
  protected nextStage(_world: World): boolean {
    return false;
  }

  /** Scales damage before it lands, for armor. */
  protected soften(amount: number, _source: DamageSource, _world: World): number {
    return amount;
  }

  /** Ordinary shots are glancing off right now. */
  get armored(): boolean {
    return false;
  }

  get enraged(): boolean {
    return this.hp < this.maxHp * this.stats.enrageFraction;
  }

  get fighting(): boolean {
    return this.state !== 'intro' && !this.beaten;
  }

  /** Beaten: nothing in the arena can hurt anyone from here on. */
  get beaten(): boolean {
    return this.state === 'defeated' || this.state === 'gone';
  }

  overlaps(x: number, y: number, radius: number): boolean {
    const dx = Math.max(0, Math.abs(x - this.x) - this.stats.halfWidth);
    const dy = Math.max(0, Math.abs(y - this.y) - this.stats.halfHeight);
    return dx * dx + dy * dy <= radius * radius;
  }

  /** The middle of whichever part is closest to a point. */
  centerNear(_x: number, _y: number): { x: number; y: number } {
    return this;
  }

  /** A rock it shook loose has come down. */
  rockLanded(_x: number, _y: number, _world: World): void {}

  /** Ends the last move, so nothing is drawn sliding while it stands still. */
  settle(): void {
    this.prevX = this.x;
    this.prevY = this.y;
  }

  /** Returns the damage dealt. */
  hit(amount: number, source: DamageSource, world: World): number {
    if (!this.fighting) return 0;
    let landed = this.soften(amount, source, world);
    // Metal mode has no other gun, so there the weapon may finish the job.
    if (source === 'superWeapon' && !world.metal) {
      if (!world.superWeapon) return 0;
      landed = superWeaponBossDamage(this.hp, landed, world.superWeapon.bossDamage, this.maxHp * modules.bossDamageCapFraction);
      world.superWeapon.bossDamage += landed;
    }
    const before = this.hp;
    const { dealt, killed } = applyDamage(this, landed);
    if (dealt > 0 && (source !== 'shot' || !this.armored)) this.flash = 3;
    if (killed) {
      if (this.nextStage(world)) return dealt;
      this.setState('defeated', this.stats.defeatTicks);
      world.score.kill(this.stats.points);
      world.clearArena();
      world.events.push({ type: 'bossDefeated', x: this.x, y: this.y });
      return dealt;
    }
    for (const share of modules.bossDrops.atHealth) {
      const mark = this.maxHp * share;
      if (before > mark && this.hp <= mark) world.dropMissingModule(this.x, this.y + 110);
    }
    return dealt;
  }

  step(world: World): void {
    this.settle();
    this.anim++;
    if (this.flash > 0) this.flash--;
    this.timer--;
    if (this.state === 'gone') return;
    if (this.state !== 'defeated') this.act(world);
    else if (this.timer <= 0) {
      this.state = 'gone';
      world.finishLevel();
    }
  }

  protected setState(state: string, timer: number): void {
    this.state = state;
    this.timer = timer;
  }
}
