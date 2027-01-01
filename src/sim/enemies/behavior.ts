import { TICK_SECONDS } from '../constants';
import { snapDir } from '../directions';
import type { Enemy } from '../types';
import type { World } from '../world';

/**
 * What one kind of machine does. Add a kind by giving it stats in enemies.json,
 * a behavior in this folder and a look in render/enemy-looks.ts.
 */
export interface Behavior {
  /** Sets the first state after spawning. */
  start(e: Enemy, world: World): void;
  step(e: Enemy, world: World): void;
  /** Shots pass over it; explosions still reach it. */
  underground?(e: Enemy): boolean;
  /** Running into it hurts. Defaults to contactDamage in enemies.json. */
  touchHurts?(e: Enemy): boolean;
  /** Stops a shot without taking damage. */
  blocks?(e: Enemy, x: number, y: number): boolean;
  /** A blocked shot comes back. Return false to only swallow it. */
  reflects?(e: Enemy): boolean;
  /** Stops shots that go through everything else. */
  solid?: boolean;
  /** How far below the view it may fall behind before it is forgotten. */
  leash?: number;
  /** Beams pass over it. */
  beamProof?: boolean;
  /** Nothing hurts it. */
  immune?: boolean;
  /** Only this kind of damage gets through. */
  onlyHurtBy?: DamageSource;
  /** Called when health runs out. Return true to stay in play. */
  onDeath?(e: Enemy, world: World, source: DamageSource): boolean;
}

export type DamageSource = 'shot' | 'superWeapon' | 'charge' | 'cart' | 'mite' | 'gas' | 'beam';

export function setState(e: Enemy, state: Enemy['state'], timer: number): void {
  e.state = state;
  e.timer = timer;
}

export const pick = ([min, max]: number[], world: World) => Math.round(min! + (max! - min!) * world.random());

export function shootFrom(e: Enemy, angle: number, reach: number, speed: number, world: World): void {
  const x = e.x + Math.cos(angle) * reach;
  const y = e.y + Math.sin(angle) * reach;
  world.shootEnemyBullet(x, y, angle, speed);
  world.events.push({ type: 'enemyShot', x, y });
}

/** Keeps machines of the same kind from stacking up. */
export function separate(e: Enemy, spacing: number, world: World): void {
  for (let i = 0; i < world.enemies.count; i++) {
    const o = world.enemies.items[i]!;
    if (o === e || o.kind !== e.kind) continue;
    const dx = e.x - o.x;
    const dy = e.y - o.y;
    const d = Math.hypot(dx, dy);
    if (d > 0 && d < spacing) {
      e.x += (dx / d) * 0.6;
      e.y += (dy / d) * 0.6;
    }
  }
}

/** One step of walking or flying. Only the shieldbearer turns by its own rules. */
export function advance(e: Enemy, angle: number, speed: number, world: World): void {
  const step = speed * TICK_SECONDS;
  e.x += Math.cos(angle) * step;
  e.y += Math.sin(angle) * step;
  if (e.kind !== 'bearer') e.dir = snapDir(Math.cos(angle), Math.sin(angle), e.dir);
  e.anim += step;
  // Never leave by the sides.
  e.x = Math.max(20, Math.min(world.level.width - 20, e.x));
}
