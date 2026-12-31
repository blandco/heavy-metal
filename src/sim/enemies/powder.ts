import data from '../../data/enemies.json';
import { TICK_SECONDS } from '../constants';
import type { Enemy } from '../types';
import type { World } from '../world';
import { setState, type Behavior } from './behavior';

const cfg = data.powder;

/**
 * A mine cart full of blasting charges. Parked, or rolling back and forth along
 * its rail. Shooting it lights a fuse; the blast hurts everyone, players included.
 */
export const powder: Behavior = {
  start(e, world) {
    const tile = world.level.tileAtPoint(e.x, e.y);
    // Neighbors on the same rail set off opposite ways.
    const way = e.id % 2 ? 1 : -1;
    if (tile === '=') roll(e, way, 0);
    else if (tile === '|') roll(e, 0, way);
    else setState(e, 'idle', 0);
  },
  step(e, world) {
    if (e.state === 'roll') stepRoll(e, world);
    else if (e.state === 'fuse' && --e.timer <= 0) world.detonate(e, cfg.blastRadius, cfg.blastDamage, 'cart');
  },
  onDeath(e, world, source) {
    if (e.state === 'fuse') return true;
    // One cart setting off another ripples along the line.
    setState(e, 'fuse', source === 'cart' ? cfg.chainFuseTicks : cfg.fuseTicks);
    world.events.push({ type: 'fuseLit', x: e.x, y: e.y });
    return true;
  },
};

/** A direction, longer than 1 for a cart that is in a hurry. */
export function roll(e: Enemy, dx: number, dy: number): void {
  setState(e, 'roll', 0);
  e.vx = dx * cfg.speed;
  e.vy = dy * cfg.speed;
  e.dir = dx !== 0 ? (dx > 0 ? 0 : 4) : dy > 0 ? 2 : 6;
}

function stepRoll(e: Enemy, world: World): void {
  const { level } = world;
  const rail = level.tileAtPoint(e.x, e.y);
  const [sx, sy] = [Math.sign(e.vx), Math.sign(e.vy)];
  const ahead = level.tileAtPoint(e.x + sx * 17, e.y + sy * 17);
  // On a rail it turns back where the rail ends; loose carts bounce off anything solid.
  const onRail = rail === '=' || rail === '|';
  const end = onRail ? ahead !== '=' && ahead !== '|' : level.solidAtPoint(e.x + sx * 19, e.y + sy * 19);
  if (end) roll(e, -e.vx / cfg.speed, -e.vy / cfg.speed);
  if (!onRail) level.resolveCircle(e, cfg.radius - 2);
  e.x += e.vx * TICK_SECONDS;
  e.y += e.vy * TICK_SECONDS;
  e.anim++;
}
