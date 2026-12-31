import data from '../../data/enemies.json';
import { TICK_SECONDS } from '../constants';
import { DIR_ANGLES, dirDelta, snapDir, wrapDir } from '../directions';
import type { Enemy } from '../types';
import type { World } from '../world';
import { pick, separate, setState, shootFrom, type Behavior } from './behavior';

/** Marches behind a steel plate and turns slowly, so getting round it works. */
export const bearer: Behavior = {
  start: (e, world) => setState(e, 'walk', pick(data.bearer.walkTicks, world)),
  step(e, world) {
    const cfg = data.bearer;
    const target = world.targetFor(e);
    if (!target) return;
    const angle = Math.atan2(target.y - e.y, target.x - e.x);
    e.shots++;
    if (e.shots % cfg.turnTicks === 0) {
      e.dir = wrapDir(e.dir + Math.sign(dirDelta(e.dir, snapDir(Math.cos(angle), Math.sin(angle), e.dir))));
    }
    if (e.state === 'walk') {
      advance(e, angle, cfg.speed, world);
      separate(e, cfg.spacing, world);
      world.level.resolveCircle(e, cfg.radius);
      if (--e.timer <= 0 && world.inView(e.x, e.y, -10)) {
        setState(e, 'aim', cfg.aimTicks);
        world.events.push({ type: 'enemyCharge', x: e.x, y: e.y });
      }
    } else if (--e.timer <= 0) {
      for (const offset of cfg.spread) shootFrom(e, DIR_ANGLES[e.dir]! + offset, 20, cfg.bulletSpeed, world);
      setState(e, 'walk', pick(cfg.walkTicks, world));
    }
  },
  blocks(e, x, y) {
    const off = Math.atan2(y - e.y, x - e.x) - DIR_ANGLES[e.dir]!;
    return Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < data.bearer.shieldHalfAngle;
  },
};

/** Lobs molten shells over cover onto marked spots. Helpless up close. */
export const lobber: Behavior = {
  start: (e) => setState(e, 'idle', data.lobber.idleTicks * 0.6),
  step(e, world) {
    const cfg = data.lobber;
    const target = world.targetFor(e);
    if (!target || !world.inView(e.x, e.y, 0)) return;
    const [dx, dy] = [target.x - e.x, target.y - e.y];
    e.dir = snapDir(dx, dy, e.dir);
    const near = Math.hypot(dx, dy) < cfg.minRange;
    if (near && e.state === 'idle') {
      advance(e, Math.atan2(-dy, -dx), cfg.speed, world);
      world.level.resolveCircle(e, cfg.radius);
    }
    if (--e.timer > 0) return;
    if (e.state === 'idle') {
      if (near) return;
      setState(e, 'aim', cfg.aimTicks);
      world.events.push({ type: 'enemyCharge', x: e.x, y: e.y });
      return;
    }
    const lead = 'vx' in target ? cfg.leadSeconds : 0;
    const { vx = 0, vy = 0 } = target as { vx?: number; vy?: number };
    world.lob(e.x, e.y - 14, target.x + vx * lead, target.y + vy * lead, cfg.flightTicks, cfg.blastRadius);
    const turn = world.random() * Math.PI * 2;
    world.lob(e.x, e.y - 14, target.x + Math.cos(turn) * cfg.scatter, target.y + Math.sin(turn) * cfg.scatter, cfg.flightTicks + 12, cfg.blastRadius);
    setState(e, 'idle', cfg.idleTicks);
  },
};

/** Swarms in and bursts. Shot in time, it only fizzles. */
export const mite: Behavior = {
  start: (e) => setState(e, 'walk', 0),
  step(e, world) {
    const cfg = data.mite;
    if (e.state === 'fuse') {
      if (--e.timer <= 0) world.detonate(e, cfg.blastRadius, cfg.blastDamage, 'mite');
      return;
    }
    const target = world.targetFor(e);
    if (!target) return;
    const [dx, dy] = [target.x - e.x, target.y - e.y];
    const d = Math.hypot(dx, dy);
    // Each one weaves to its own beat, and runs straight at the end.
    e.shots++;
    const angle = Math.atan2(dy, dx) + Math.sin(e.shots / 13 + e.id * 1.9) * cfg.weave * Math.min(1, d / 120);
    advance(e, angle, cfg.speed, world);
    separate(e, cfg.spacing, world);
    world.level.resolveCircle(e, cfg.radius);
    if (d < cfg.triggerRange + (target.radius ?? 0)) {
      setState(e, 'fuse', cfg.fuseTicks);
      world.events.push({ type: 'miteLit', x: e.x, y: e.y });
    }
  },
};

/** A dead machine that only a cart can break. Used by Chain Reaction. */
export const husk: Behavior = {
  start: (e) => setState(e, 'idle', 0),
  step: (e) => void e.anim++,
  onlyHurtBy: 'cart',
};

function advance(e: Enemy, angle: number, speed: number, world: World): void {
  const step = speed * TICK_SECONDS;
  e.x += Math.cos(angle) * step;
  e.y += Math.sin(angle) * step;
  if (e.kind !== 'bearer') e.dir = snapDir(Math.cos(angle), Math.sin(angle), e.dir);
  e.anim += step;
  // Never leave by the sides.
  e.x = Math.max(20, Math.min(world.level.width - 20, e.x));
}
