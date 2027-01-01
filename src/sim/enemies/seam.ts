import data from '../../data/enemies.json';
import { TICK_SECONDS } from '../constants';
import { snapDir } from '../directions';
import type { Enemy } from '../types';
import type { World } from '../world';
import { advance, pick, separate, setState, shootFrom, type Behavior } from './behavior';

/** What lives in the Black Seam, where the power is out. */

const alight = (e: Enemy) => e.state === 'fuse' || e.state === 'burn';

/**
 * A pocket of gas. Any shot or blast sets it off, and for a moment the whole
 * cloud burns everyone inside it, players included. Some pockets drift.
 */
export const gas: Behavior = {
  start: (e) => setState(e, 'idle', 0),
  step(e, world) {
    const cfg = data.gas;
    e.anim++;
    if (e.state === 'idle') return drift(e, world);
    e.timer--;
    if (e.state === 'fuse') {
      if (e.timer > 0) return;
      setState(e, 'burn', cfg.burnTicks);
      world.events.push({ type: 'gasBurn', x: e.x, y: e.y, radius: cfg.burnRadius });
    }
    if (e.timer % cfg.burnGapTicks === 0) world.scorch(e, cfg.burnRadius, cfg.burnDamage);
    if (e.timer <= 0) world.dismiss(e);
  },
  // Once it is lit there is nothing left to shoot.
  underground: alight,
  onDeath(e, world, source) {
    if (alight(e)) return true;
    setState(e, 'fuse', source === 'gas' ? data.gas.chainFuseTicks : data.gas.fuseTicks);
    world.events.push({ type: 'gasHiss', x: e.x, y: e.y });
    return true;
  },
};

function drift(e: Enemy, world: World): void {
  if (e.vx === 0 && e.vy === 0) return;
  if (world.level.solidAtPoint(e.x + Math.sign(e.vx) * 20, e.y)) e.vx *= -1;
  if (world.level.solidAtPoint(e.x, e.y + Math.sign(e.vy) * 20)) e.vy *= -1;
  e.x += e.vx * TICK_SECONDS;
  e.y += e.vy * TICK_SECONDS;
}

/** Stands dead still in lamplight and comes on fast in the dark. */
export const lurker: Behavior = {
  // It can come from behind, and keeps following in the dark.
  leash: 220,
  start: (e) => setState(e, 'walk', 0),
  step(e, world) {
    const cfg = data.lurker;
    if (world.inLamplight(e.x, e.y)) setState(e, 'idle', cfg.thawTicks);
    else if (e.state === 'idle' && --e.timer <= 0) setState(e, 'walk', 0);
    if (e.state === 'idle') return;
    const target = world.targetFor(e);
    if (!target) return;
    advance(e, Math.atan2(target.y - e.y, target.x - e.x), cfg.speed, world);
    separate(e, cfg.spacing, world);
    world.level.resolveCircle(e, cfg.radius);
  },
};

/** Flies over everything, circles, then dives at whoever fired last. */
export const flitter: Behavior = {
  start: (e, world) => setState(e, 'walk', pick(data.flitter.circleTicks, world)),
  step(e, world) {
    const cfg = data.flitter;
    const shooter = world.noise && world.players[world.noise.player];
    const target = e.challenge ? world.targetFor(e) : shooter?.state === 'active' ? shooter : world.targetFor(e);
    e.anim++;
    if (e.state === 'dive') {
      e.x += e.vx * TICK_SECONDS;
      e.y += e.vy * TICK_SECONDS;
      if (--e.timer <= 0 || e.x < 20 || e.x > world.level.width - 20) setState(e, 'walk', pick(cfg.circleTicks, world));
      return;
    }
    if (!target) return;
    const [dx, dy] = [target.x - e.x, target.y - e.y];
    const angle = Math.atan2(dy, dx);
    if (e.state === 'aim') {
      // Aims until the last moment, then commits, so a late sidestep works.
      if (e.timer > 8) {
        e.vx = Math.cos(angle) * cfg.diveSpeed;
        e.vy = Math.sin(angle) * cfg.diveSpeed;
        e.dir = snapDir(dx, dy, e.dir);
      }
      if (--e.timer <= 0) {
        setState(e, 'dive', cfg.diveTicks);
        world.events.push({ type: 'flitterDive', x: e.x, y: e.y });
      }
      return;
    }
    const d = Math.hypot(dx, dy);
    const side = e.id % 2 ? 1 : -1;
    // Closes in, backs off, or slides round at its own distance.
    const turn = side * Math.max(0.5, Math.min(2.4, 1.57 + (cfg.distance - d) / 60));
    advance(e, angle + turn, cfg.speed, world);
    separate(e, cfg.spacing, world);
    if (--e.timer <= 0 && world.inView(e.x, e.y, -12)) {
      setState(e, 'aim', cfg.aimTicks);
      world.events.push({ type: 'enemyCharge', x: e.x, y: e.y });
    }
  },
};

/** Keeps its distance and smothers every lamp in reach until it is destroyed. */
export const snuffer: Behavior = {
  start: (e) => setState(e, 'idle', data.snuffer.idleTicks),
  step(e, world) {
    const cfg = data.snuffer;
    const target = world.targetFor(e);
    e.anim++;
    if (!target) return;
    const [dx, dy] = [target.x - e.x, target.y - e.y];
    const d = Math.hypot(dx, dy);
    const seen = world.inView(e.x, e.y, -6);
    if (seen && d < cfg.reach) world.snuffed = true;
    e.dir = snapDir(dx, dy, e.dir);
    if (e.state === 'idle') {
      const away = d < cfg.distance - 20 ? Math.PI : d > cfg.distance + 20 ? 0 : 1.57 * (e.id % 2 ? 1 : -1);
      const facing = e.dir;
      advance(e, Math.atan2(dy, dx) + away, cfg.speed, world);
      e.dir = facing;
      separate(e, cfg.spacing, world);
      world.level.resolveCircle(e, cfg.radius);
      // Backing away must not take it out of reach of every gun.
      if (seen) e.y = Math.max(world.camY + 26, e.y);
    }
    if (--e.timer > 0 || !seen) return;
    if (e.state === 'idle') {
      setState(e, 'aim', cfg.aimTicks);
      world.events.push({ type: 'enemyCharge', x: e.x, y: e.y });
      return;
    }
    for (const offset of cfg.spread) shootFrom(e, Math.atan2(dy, dx) + offset, 18, cfg.bulletSpeed, world);
    setState(e, 'idle', cfg.idleTicks);
  },
};

/** A flitter nest under a stone crust. Only fire gets in. Used by Burn Out. */
export const hive: Behavior = {
  start: (e) => setState(e, 'idle', 0),
  step: (e) => void e.anim++,
  onlyHurtBy: 'gas',
};
