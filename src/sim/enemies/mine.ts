import data from '../../data/enemies.json';
import { TICK_SECONDS } from '../constants';
import { DIR_ANGLES, dirDelta, snapDir, wrapDir } from '../directions';
import type { Enemy } from '../types';
import type { World } from '../world';
import { pick, separate, setState, shootFrom, type Behavior } from './behavior';

/** Machines first met in the salt mine. */
const underground = (e: Enemy) => e.state === 'burrow' || e.state === 'warn';

export const walker: Behavior = {
  start: (e, world) => setState(e, 'walk', pick(data.walker.walkTicks, world)),
  step: stepWalker,
};
export const turret: Behavior = { start: (e) => setState(e, 'idle', data.turret.idleTicks), step: stepTurret };
export const drill: Behavior = {
  start: (e, world) => setState(e, 'burrow', pick(data.drill.burrowTicks, world)),
  step: stepDrill,
  underground,
  touchHurts: (e) => !underground(e) && e.state !== 'dig',
};
export const target: Behavior = { start: (e) => setState(e, 'idle', 0), step: (e) => void e.anim++ };
/** Driven by its challenge. */
export const cart: Behavior = { start: (e) => setState(e, 'idle', 0), step: () => undefined };

function stepWalker(e: Enemy, world: World): void {
  const target = world.targetFor(e);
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
    separate(e, data.walker.spacing, world);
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

function stepTurret(e: Enemy, world: World): void {
  const cfg = data.turret;
  const target = world.targetFor(e);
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
    const target = world.targetFor(e);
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
