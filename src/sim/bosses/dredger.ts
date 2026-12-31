import data from '../../data/bosses.json';
import { TICK_SECONDS } from '../constants';
import type { World } from '../world';
import { Boss } from './boss';

const cfg = data.dredger;
const MIN_X = 80;
const MAX_X = 560;

/** Attack 1 sweeps rotating bullet arms; attack 2 lines up and charges down the arena. */
export class Dredger extends Boss {
  private sweepPhase = 0;
  private chargesLeft = 0;
  private side: -1 | 1 = 1;
  private nextAttack: 'sweep' | 'charge' = 'sweep';

  constructor(hpScale = 1) {
    super(cfg, hpScale);
  }

  protected act(world: World): void {
    switch (this.state) {
      case 'intro':
        this.y += (cfg.homeY - this.y) * 0.035;
        if (this.timer <= 0) this.startAttack();
        break;
      case 'sweep':
        this.sweep(world);
        break;
      case 'rest':
        if (this.timer <= 0) this.startAttack();
        break;
      case 'track': {
        const target = world.nearestPlayer(this.x, this.y);
        const reach = target ? Math.max(MIN_X, Math.min(MAX_X, target.x)) - this.x : 0;
        this.x += Math.max(-cfg.charge.trackSpeed, Math.min(cfg.charge.trackSpeed, reach * 0.1));
        // Keep lining up until it is over someone, so no corner is out of reach.
        const aligned = Math.abs(reach) < 14 || this.timer <= cfg.charge.trackTicks - cfg.charge.trackMaxTicks;
        if (this.timer <= 0 && aligned) {
          this.setState('lock', cfg.charge.lockTicks);
          world.events.push({ type: 'bossCharge', x: this.x, y: this.y });
        }
        break;
      }
      case 'lock':
        if (this.timer <= 0) this.setState('charge', 0);
        break;
      case 'charge':
        this.y += cfg.charge.speed * TICK_SECONDS;
        if (this.y >= cfg.charge.stopY) {
          this.y = cfg.charge.stopY;
          // The ring turns by half a gap when enraged, so standing still is never safe twice.
          const offset = this.chargesLeft % 2 ? Math.PI / cfg.charge.ringBullets : 0;
          world.ring(this.x, this.y, cfg.charge.ringBullets, cfg.charge.bulletSpeed, offset, 44);
          world.events.push({ type: 'bossSlam', x: this.x, y: this.y + 30 });
          this.setState('stuck', cfg.charge.stuckTicks);
        }
        break;
      case 'stuck':
        if (this.timer <= 0) this.setState('return', cfg.charge.returnTicks);
        break;
      case 'return':
        this.y += (cfg.homeY - this.y) * 0.07;
        if (this.timer <= 0) {
          this.y = cfg.homeY;
          if (--this.chargesLeft > 0) this.setState('track', cfg.charge.trackTicks);
          else this.setState('rest', cfg.restTicks);
        }
        break;
      default: break;
    }
  }

  private startAttack(): void {
    if (this.nextAttack === 'sweep') {
      this.nextAttack = 'charge';
      this.sweepPhase = 0;
      this.side = this.side === 1 ? -1 : 1;
      this.setState('sweep', cfg.sweep.ticks);
    } else {
      this.nextAttack = 'sweep';
      this.chargesLeft = this.enraged ? cfg.charge.enragedRepeats : 1;
      this.setState('track', cfg.charge.trackTicks);
    }
  }

  private sweep(world: World): void {
    const s = cfg.sweep;
    this.sweepPhase++;
    // Drift side to side, always starting from wherever the boss is.
    const goal = 320 + this.side * Math.sin(this.sweepPhase / 48) * s.driftRange;
    this.x += (goal - this.x) * 0.05;
    this.x = Math.max(MIN_X, Math.min(MAX_X, this.x));
    const interval = this.enraged ? s.enragedIntervalTicks : s.intervalTicks;
    if (this.sweepPhase > 20 && this.sweepPhase % interval === 0) {
      const speed = this.enraged ? s.enragedBulletSpeed : s.bulletSpeed;
      const swing = Math.sin(this.sweepPhase / 34) * s.swing;
      for (let arm = 0; arm < s.arms; arm++) {
        const angle = Math.PI / 2 + swing + (arm - (s.arms - 1) / 2) * s.armSpread;
        world.shootEnemyBullet(this.x + Math.cos(angle) * 40, this.y + 26 + Math.sin(angle) * 12, angle, speed);
      }
      world.events.push({ type: 'enemyShot', x: this.x, y: this.y + 30 });
    }
    // The arms only cover the floor below; one aimed shot reaches anyone hiding beside it.
    const target = world.nearestPlayer(this.x, this.y);
    if (target && this.sweepPhase % s.aimedShotTicks === 0) {
      const angle = Math.atan2(target.y - this.y, target.x - this.x);
      world.shootEnemyBullet(this.x + Math.cos(angle) * 48, this.y + Math.sin(angle) * 36, angle, s.bulletSpeed);
    }
    if (this.timer <= 0) this.setState('rest', cfg.restTicks);
  }
}
