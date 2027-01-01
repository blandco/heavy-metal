import data from '../../data/enemies.json';
import type { Enemy, EnemyKind } from '../types';
import type { World } from '../world';
import type { Behavior } from './behavior';
import { beacon, mender, mirror, prism, tether, wreck } from './bottom';
import { bearer, husk, lobber, mite } from './foundry';
import { cart, drill, target, turret, walker } from './mine';
import { powder } from './powder';
import { flitter, gas, hive, lurker, snuffer } from './seam';

export const BEHAVIORS: Record<EnemyKind, Behavior> = {
  walker, turret, drill, target, cart, powder, bearer, lobber, mite, husk, gas, lurker, flitter, snuffer, hive,
  beacon, mirror, mender, tether, prism, wreck,
};

export const enemyRadius = (kind: EnemyKind): number => data[kind].radius;

export const createEnemy = (): Enemy => ({
  id: 0, kind: 'walker', state: 'walk', timer: 0, hp: 0, maxHp: 0, dir: 2, x: 0, y: 0, prevX: 0, prevY: 0,
  vx: 0, vy: 0, shots: 0, anim: 0, flash: 0, link: 0, challenge: false,
});

export function resetEnemy(e: Enemy, id: number, kind: EnemyKind, x: number, y: number, world: World): void {
  const hp = data[kind].hp;
  Object.assign(e, {
    id, kind, x, y, prevX: x, prevY: y, hp, maxHp: hp, dir: 2, vx: 0, vy: 0, shots: 0, anim: 0, flash: 0,
    link: 0, challenge: false,
  } satisfies Partial<Enemy>);
  BEHAVIORS[kind].start(e, world);
}

export const isUnderground = (e: Enemy) => BEHAVIORS[e.kind].underground?.(e) ?? false;
export const touchHurts = (e: Enemy) => BEHAVIORS[e.kind].touchHurts?.(e) ?? data[e.kind].contactDamage;

export function stepEnemy(e: Enemy, world: World): void {
  e.prevX = e.x;
  e.prevY = e.y;
  if (e.flash > 0) e.flash--;
  BEHAVIORS[e.kind].step(e, world);
}
