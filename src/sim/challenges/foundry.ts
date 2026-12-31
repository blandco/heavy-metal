import data from '../../data/challenges.json';
import { TICK_SECONDS } from '../constants';
import { roll } from '../enemies/powder';
import type { World } from '../world';
import type { Challenges, Pad } from './index';
import type { ChallengeRules } from './rules';

/** Distance of the two cart runs below the top of the view. */
const RUNS = [96, 186];
/** How far to the side of its run a hulk sits. */
const BESIDE = 42;

/** Hulks shrug off everything but a cart, and loose carts keep rolling past them. */
export const chain: ChallengeRules = {
  start(c, pad, world) {
    const spots = world.openSpots(pad, 60, 34, 70).filter((s) =>
      s.x > 100 && s.x < 540 && RUNS.some((run) => Math.abs(Math.abs(s.y - world.camY - run) - BESIDE) < 18));
    const chosen: { x: number; y: number }[] = [];
    for (const gap of [120, 80, 40]) {
      for (const s of spots) {
        if (chosen.length < data.chain.husks && chosen.every((o) => Math.hypot(o.x - s.x, o.y - s.y) > gap)) chosen.push(s);
      }
    }
    for (const s of chosen) world.spawnEnemy('husk', s.x, s.y, true);
    c.remaining = chosen.length;
  },
  step(c, _pad, world) {
    const husks: number[] = [];
    const carts: number[] = [];
    for (let i = 0; i < world.enemies.count; i++) {
      const e = world.enemies.items[i]!;
      if (e.kind === 'husk') husks.push(e.y - world.camY);
      else if (e.kind === 'powder' && e.challenge) carts.push(e.y - world.camY);
    }
    c.remaining = husks.length;
    if (c.remaining === 0) return 'won';
    // Every run that still has a hulk beside it keeps a cart rolling.
    if (c.elapsed % data.chain.cartGapTicks === 1) {
      const near = (y: number) => (Math.abs(y - RUNS[0]!) < Math.abs(y - RUNS[1]!) ? 0 : 1);
      const run = [0, 1].find((r) => husks.some((y) => near(y) === r) && !carts.some((y) => near(y) === r));
      if (run !== undefined) sendCart(c, RUNS[run]!, world);
    }
    return c.ticksLeft <= 0 ? 'lost' : null;
  },
  status: (c) => ({ text: `${c.remaining} LEFT` }),
};

/** Carts enter from alternate sides. */
function sendCart(c: Challenges, height: number, world: World): void {
  c.direction *= -1;
  const y = world.camY + height;
  const x = world.freeColumnNear(c.direction > 0 ? 60 : 580, y);
  const cart = world.spawnEnemy('powder', x, y, true);
  if (cart) roll(cart, c.direction * data.chain.cartPace, 0);
}

/** Keep the lift motor alive while machines come for it. */
export const lift: ChallengeRules = {
  start(c, pad, world) {
    const cfg = data.lift;
    const spot = world.openSpots(pad, 1, 60, 70).sort((a, b) => Math.abs(a.x - 320) - Math.abs(b.x - 320))[0] ?? pad;
    const y = Math.max(world.camY + 120, pad.y - 70);
    const at = world.level.solidAtPoint(320, y) ? spot : { x: 320, y };
    c.decoy = { ...at, radius: cfg.radius, hp: cfg.hp, maxHp: cfg.hp, flash: 0 };
  },
  step(c, _pad, world) {
    const cfg = data.lift;
    const decoy = c.decoy!;
    // Stop sending machines with a few seconds left, so the end is earned and not a scramble.
    if (c.elapsed % cfg.waveGapTicks === 20 && c.ticksLeft > 170) sendWave(Math.floor(c.elapsed / cfg.waveGapTicks), world);
    // Walkers gnaw at it when they reach it.
    if (c.elapsed % cfg.biteTicks === 0) {
      for (let i = 0; i < world.enemies.count; i++) {
        const e = world.enemies.items[i]!;
        if (e.challenge && e.kind !== 'mite' && Math.hypot(e.x - decoy.x, e.y - decoy.y) < decoy.radius + 20) c.hurtDecoy(decoy.x, decoy.y, 0, world);
      }
    }
    if (decoy.hp <= 0) return 'lost';
    return c.ticksLeft <= 0 ? 'won' : null;
  },
  status: (c) => ({ text: `LIFT ${Math.round(((c.decoy?.hp ?? 0) / data.lift.hp) * 100)}%`, urgent: (c.decoy?.hp ?? 0) <= data.lift.hp / 3 }),
};

function sendWave(wave: number, world: World): void {
  const side = wave % 2 ? 480 : 160;
  const y = world.camY - 16;
  if (wave % 2 === 0) {
    for (const x of [side, 640 - side]) world.spawnEnemy('walker', world.freeColumnNear(x, y), y, true);
  } else {
    for (let i = 0; i < 4; i++) world.spawnEnemy('mite', world.freeColumnNear(side, y) + (i % 2 ? 9 : -9), y - i * 8, true);
  }
  if (wave === data.lift.bearerWave) world.spawnEnemy('bearer', world.freeColumnNear(320, y), y, true);
}

/** Step on four switches in order. Each one answers with a slow ring of shots. */
export const switches: ChallengeRules = {
  start(c, pad, world) {
    // Each leg is a real run, but never so long that the clock decides it.
    const spots = world.openSpots(pad, 16, 60, 90);
    const [shortest, longest] = data.switches.legs as [number, number];
    let from: { x: number; y: number } = pad;
    for (let i = 0; i < data.switches.count && spots.length > 0; i++) {
      const at = spots.findIndex((s) => {
        const leg = Math.hypot(s.x - from.x, s.y - from.y);
        return leg > shortest && leg < longest;
      });
      from = spots.splice(Math.max(0, at), 1)[0]!;
      c.switches.push({ ...from, hit: false });
    }
    c.remaining = c.switches.length;
  },
  step(c, _pad, world) {
    const cfg = data.switches;
    const next = c.switches.find((s) => !s.hit);
    if (!next) return 'won';
    if (world.players.some((p) => p.state === 'active' && Math.hypot(p.x - next.x, p.y - next.y) < cfg.radius)) {
      next.hit = true;
      c.remaining--;
      world.events.push({ type: 'switchHit', x: next.x, y: next.y, left: c.remaining });
      if (c.remaining === 0) return 'won';
      world.ring(next.x, next.y, cfg.ringBullets, cfg.bulletSpeed, world.random() * Math.PI, 40);
    }
    return c.ticksLeft <= 0 ? 'lost' : null;
  },
  status: (c) => ({ text: `${c.remaining} LEFT` }),
};

/** Slag rises everywhere except a shrinking, wandering island. */
export const overheat: ChallengeRules = {
  start(c, pad) {
    c.ring = { ...islandAt(0, pad), radius: data.overheat.startRadius };
  },
  step(c, pad, world) {
    const cfg = data.overheat;
    const k = Math.min(1, c.elapsed / cfg.closeTicks);
    const ring = c.ring!;
    Object.assign(ring, islandAt(c.elapsed, pad));
    ring.radius = cfg.startRadius + (cfg.endRadius - cfg.startRadius) * k;
    c.heat = Math.min(1, c.heat + 0.02);
    if (c.heat >= 1) {
      for (const p of world.players) {
        // Feet, not shoulders: the edge is forgiving by a few pixels.
        if (p.state === 'active' && Math.hypot(p.x - ring.x, p.y - ring.y) > ring.radius + 8 && world.hurtPlayer(p)) c.burns++;
      }
    }
    c.remaining = Math.max(0, cfg.maxBurns - c.burns);
    if (c.remaining === 0) return 'lost';
    return c.ticksLeft <= 0 ? 'won' : null;
  },
  status: (c) => ({ text: `${c.remaining} BURNS LEFT`, urgent: c.remaining === 1 }),
};

function islandAt(elapsed: number, pad: Pad): { x: number; y: number } {
  const [dx, dy] = data.overheat.drift as [number, number];
  const t = elapsed * TICK_SECONDS;
  return { x: pad.x + Math.sin(t * 0.75) * dx, y: pad.y - 20 + Math.sin(t * 1.15) * dy };
}
