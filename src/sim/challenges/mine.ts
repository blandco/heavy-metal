import data from '../../data/challenges.json';
import enemyData from '../../data/enemies.json';
import { TICK_SECONDS } from '../constants';
import { VIEW_H, VIEW_W } from '../world';
import { countLeft, left, type ChallengeRules } from './rules';

/** Challenges first met in the salt mine. */
export const shatter: ChallengeRules = {
  start(c, pad, world) {
    c.remaining = data.shatter.targets;
    for (const s of world.openSpots(pad, data.shatter.targets, 70)) world.spawnEnemy('target', s.x, s.y, true);
  },
  step(c, _pad, world) {
    c.remaining = countLeft(world);
    return c.remaining === 0 ? 'won' : c.ticksLeft <= 0 ? 'lost' : null;
  },
  status: left,
};

export const nest: ChallengeRules = {
  start(c) {
    c.remaining = c.toSpawn = data.nest.walkers;
  },
  step(c, pad, world) {
    if (c.toSpawn > 0 && c.elapsed % data.nest.spawnGapTicks === 1) {
      const side = c.toSpawn % 2 ? -1 : 1;
      const x = world.freeColumnNear(pad.x + side * (90 + 20 * c.toSpawn), world.camY - 16);
      if (world.spawnEnemy('walker', x, world.camY - 16, true)) c.toSpawn--;
    }
    c.remaining = countLeft(world) + c.toSpawn;
    // A hit on the same tick as the last kill still breaks "unhurt".
    if (c.hitsTaken(world) > 0) return 'lost';
    return c.remaining === 0 ? 'won' : c.ticksLeft <= 0 ? 'lost' : null;
  },
  status: left,
};

export const flood: ChallengeRules = {
  start(c, pad) {
    c.ring = { x: pad.x, y: pad.y, radius: data.flood.radius };
    c.grace = data.flood.graceTicks;
  },
  step(c, pad, world) {
    const cfg = data.flood;
    const ring = c.ring!;
    ring.x = pad.x + Math.sin(c.elapsed / 70) * cfg.drift[0]!;
    ring.y = pad.y + Math.sin(c.elapsed / 50) * cfg.drift[1]!;
    const inside = world.players.some(
      (p) => p.state === 'active' && Math.hypot(p.x - ring.x, p.y - ring.y) < ring.radius);
    c.grace = inside ? Math.min(cfg.graceTicks, c.grace + 0.5) : c.grace - 1;

    if (c.elapsed % cfg.geyserGapTicks === 0 && c.ticksLeft > cfg.geyserWarnTicks) {
      const angle = world.random() * Math.PI * 2;
      const distance = 30 + world.random() * 100;
      c.geysers.push({
        x: Math.max(40, Math.min(VIEW_W - 40, ring.x + Math.cos(angle) * distance)),
        y: Math.max(world.camY + 30, Math.min(world.camY + VIEW_H - 30, ring.y + Math.sin(angle) * distance)),
        timer: cfg.geyserWarnTicks,
      });
    }
    for (let i = c.geysers.length - 1; i >= 0; i--) {
      const g = c.geysers[i]!;
      if (--g.timer > 0) continue;
      world.ring(g.x, g.y, cfg.bullets, cfg.bulletSpeed, world.random() * Math.PI, 4);
      world.events.push({ type: 'geyser', x: g.x, y: g.y });
      c.geysers.splice(i, 1);
    }
    if (c.grace <= 0) return 'lost';
    return c.ticksLeft <= 0 ? 'won' : null;
  },
  status: (c) => (c.grace < data.flood.graceTicks - 5 ? { text: 'GET BACK IN THE RING', urgent: true } : { text: '' }),
};

/** The runaway cart races back and forth until it is destroyed. */
export const cart: ChallengeRules = {
  start(c, _pad, world) {
    c.direction = 1;
    c.trackedId = world.spawnEnemy('cart', 50, world.camY + 120, true)?.id ?? 0;
    c.remaining = 1;
  },
  step(c, _pad, world) {
    for (let i = 0; i < world.enemies.count; i++) {
      const e = world.enemies.items[i]!;
      if (e.id !== c.trackedId) continue;
      e.x += c.direction * enemyData.cart.speed * TICK_SECONDS;
      if (e.x > VIEW_W - 50) c.direction = -1;
      else if (e.x < 50) c.direction = 1;
      e.y = world.camY + 120 + Math.sin(c.elapsed / 40) * 40;
      e.dir = c.direction > 0 ? 0 : 4;
      e.anim += 1;
      return c.ticksLeft <= 0 ? 'lost' : null;
    }
    return 'won';
  },
};
