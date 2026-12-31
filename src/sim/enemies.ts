import data from '../data/enemies.json';
import { TICK_SECONDS } from './constants';
import { DIR_ANGLES, dirDelta, snapDir, wrapDir } from './directions';
import type { Enemy, EnemyKind } from './types';
import type { World } from './world';

export const enemyRadius = (kind: EnemyKind): number => data[kind].radius;

export const createEnemy = (): Enemy => ({
  id: 0, kind: 'walker', state: 'walk', timer: 0, hp: 0, maxHp: 0, dir: 2, x: 0, y: 0, prevX: 0, prevY: 0,
  vx: 0, vy: 0, shots: 0, anim: 0, flash: 0, challenge: false,
});

export function resetEnemy(e: Enemy, id: number, kind: EnemyKind, x: number, y: number, world: World): void {
  const hp = data[kind].hp;
  Object.assign(e, {
    id, kind, x, y, prevX: x, prevY: y, hp, maxHp: hp, dir: 2, vx: 0, vy: 0, shots: 0, anim: 0, flash: 0,
    challenge: false,
  } satisfies Partial<Enemy>);
  if (kind === 'walker') setState(e, 'walk', pick(data.walker.walkTicks, world));
  else if (kind === 'turret') setState(e, 'idle', data.turret.idleTicks);
  else if (kind === 'drill') setState(e, 'burrow', pick(data.drill.burrowTicks, world));
  else setState(e, 'idle', 0);
}

/** Bullets pass over a burrowed drill; explosions still reach it. */
export const isUnderground = (e: Enemy) => e.kind === 'drill' && (e.state === 'burrow' || e.state === 'warn');

export function touchHurts(e: Enemy): boolean {
  return data[e.kind].contactDamage && !isUnderground(e) && e.state !== 'dig';
}

export function stepEnemy(e: Enemy, world: World): void {
  e.prevX = e.x;
  e.prevY = e.y;
  if (e.flash > 0) e.flash--;
  if (e.kind === 'walker') stepWalker(e, world);
  else if (e.kind === 'turret') stepTurret(e, world);
  else if (e.kind === 'drill') stepDrill(e, world);
  else if (e.kind === 'target') e.anim++;
  // Carts are driven by their challenge.
}

function setState(e: Enemy, state: Enemy['state'], timer: number): void {
  e.state = state;
  e.timer = timer;
}

const pick = ([min, max]: number[], world: World) => Math.round(min! + (max! - min!) * world.random());

function stepWalker(e: Enemy, world: World): void {
  const target = world.nearestPlayer(e.x, e.y);
  if (!target) return;
  const dx = target.x - e.x;
  const dy = target.y - e.y;
  if (e.state === 'walk') {
    // Each walker drifts a little to one side, so groups spread out.
    const side = data.walker.sideDrift * (e.id % 2 ? 1 : -1);
    const angle = Math.atan2(dy, dx) + side * Math.min(1, Math.hypot(dx, dy) / 160);
    const speed = data.walker.speed * TICK_SECONDS;
    e.x += Math.cos(angle) * speed;
    e.y += Math.sin(angle) * speed;
    e.dir = snapDir(Math.cos(angle), Math.sin(angle), e.dir);
    separate(e, world);
    world.level.resolveCircle(e, data.walker.radius);
    e.anim += Math.hypot(e.x - e.prevX, e.y - e.prevY);
    if (--e.timer <= 0 && world.inView(e.x, e.y, -10)) {
      setState(e, 'aim', data.walker.aimTicks);
      world.events.push({ type: 'enemyCharge', x: e.x, y: e.y });
    }
  } else {
    e.dir = snapDir(dx, dy, e.dir);
    if (--e.timer <= 0) {
      shootFrom(e, Math.atan2(dy, dx), 16, data.walker.bulletSpeed, world);
      setState(e, 'walk', pick(data.walker.walkTicks, world));
    }
  }
}

function separate(e: Enemy, world: World): void {
  for (let i = 0; i < world.enemies.count; i++) {
    const o = world.enemies.items[i]!;
    if (o === e || o.kind !== 'walker') continue;
    const dx = e.x - o.x;
    const dy = e.y - o.y;
    const d = Math.hypot(dx, dy);
    if (d > 0 && d < data.walker.spacing) {
      e.x += (dx / d) * 0.6;
      e.y += (dy / d) * 0.6;
    }
  }
}

function stepTurret(e: Enemy, world: World): void {
  const cfg = data.turret;
  const target = world.nearestPlayer(e.x, e.y);
  if (!target || !world.inView(e.x, e.y, 0)) return;
  const dx = target.x - e.x;
  const dy = target.y - e.y;
  e.anim++;
  if (e.state !== 'burst' && e.anim % cfg.turnTicks === 0) {
    e.dir = wrapDir(e.dir + Math.sign(dirDelta(e.dir, snapDir(dx, dy, e.dir))));
  }
  if (--e.timer > 0) return;
  if (e.state === 'idle') {
    setState(e, 'charge', cfg.chargeTicks);
    world.events.push({ type: 'enemyCharge', x: e.x, y: e.y });
  } else if (e.state === 'charge') {
    e.shots = cfg.burst;
    setState(e, 'burst', 1);
  } else {
    // The barrel only covers its own sector, so flanking a turret works.
    const barrel = DIR_ANGLES[e.dir]!;
    let offset = Math.atan2(dy, dx) - barrel;
    offset = Math.atan2(Math.sin(offset), Math.cos(offset));
    const limited = Math.max(-Math.PI / 8, Math.min(Math.PI / 8, offset));
    shootFrom(e, barrel + limited, 20, cfg.bulletSpeed, world);
    e.shots--;
    if (e.shots > 0) e.timer = cfg.burstGapTicks;
    else setState(e, 'idle', cfg.idleTicks);
  }
}

function stepDrill(e: Enemy, world: World): void {
  const cfg = data.drill;
  e.anim++;
  e.timer--;
  if (e.state === 'burrow') {
    const target = world.nearestPlayer(e.x, e.y);
    if (!target) return;
    const dx = target.x - e.x;
    const dy = target.y - e.y;
    const d = Math.hypot(dx, dy);
    if (d > 4) {
      e.x += (dx / d) * cfg.speed * TICK_SECONDS;
      e.y += (dy / d) * cfg.speed * TICK_SECONDS;
    }
    if ((e.timer <= 0 || d < 18) && !world.level.solidAtPoint(e.x, e.y) && world.inView(e.x, e.y, -16)) {
      setState(e, 'warn', cfg.warnTicks);
      world.events.push({ type: 'drillWarn', x: e.x, y: e.y });
    }
  } else if (e.timer > 0) {
    return;
  } else if (e.state === 'warn') {
    setState(e, 'surface', cfg.surfaceTicks);
    world.level.resolveCircle(e, cfg.radius);
    world.ring(e.x, e.y, cfg.ringBullets, cfg.bulletSpeed, world.random() * Math.PI, 14);
    world.events.push({ type: 'drillErupt', x: e.x, y: e.y });
  } else if (e.state === 'surface') {
    setState(e, 'dig', cfg.digTicks);
  } else {
    setState(e, 'burrow', pick(cfg.burrowTicks, world));
  }
}

function shootFrom(e: Enemy, angle: number, reach: number, speed: number, world: World): void {
  const x = e.x + Math.cos(angle) * reach;
  const y = e.y + Math.sin(angle) * reach;
  world.shootEnemyBullet(x, y, angle, speed);
  world.events.push({ type: 'enemyShot', x, y });
}
