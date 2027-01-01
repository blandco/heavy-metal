import data from '../../data/challenges.json';
import enemyData from '../../data/enemies.json';
import type { World } from '../world';
import type { Challenges } from './index';
import { trail, type ChallengeRules } from './rules';

/** Challenges first met in the Black Seam. */
const touching = (world: World, at: { x: number; y: number }, radius: number) =>
  world.players.some((p) => p.state === 'active' && Math.hypot(p.x - at.x, p.y - at.y) < radius);

const counted = (world: World, kind: string) => {
  let n = 0;
  for (let i = 0; i < world.enemies.count; i++) if (world.enemies.items[i]!.challenge && world.enemies.items[i]!.kind === kind) n++;
  return n;
};

/** Every lamp burns down from the moment it is lit. All of them must be burning at once. */
export const lamps: ChallengeRules = {
  start(c, pad, world) {
    for (const s of trail(pad, world, data.lamps.count, data.lamps.legs as [number, number])) c.lamps.push({ ...s, ticks: 0 });
    c.remaining = c.lamps.length;
    c.goal = c.lamps[0] ?? null;
  },
  step(c, _pad, world) {
    const cfg = data.lamps;
    for (const lamp of c.lamps) {
      if (lamp.ticks > 0) {
        if (--lamp.ticks === 0) world.events.push({ type: 'lampOut', x: lamp.x, y: lamp.y });
      } else if (touching(world, lamp, cfg.radius)) {
        lamp.ticks = cfg.burnTicks;
        world.events.push({ type: 'lampLit', x: lamp.x, y: lamp.y, left: c.lamps.filter((l) => l.ticks === 0).length });
      }
    }
    c.goal = c.lamps.find((l) => l.ticks === 0) ?? null;
    c.remaining = c.lamps.filter((l) => l.ticks === 0).length;
    if (c.remaining === 0) return 'won';
    if (c.elapsed % cfg.flitterGapTicks === 60) world.spawnEnemy('flitter', Math.floor(c.elapsed / cfg.flitterGapTicks) % 2 ? 120 : 520, world.camY - 14, true);
    return c.ticksLeft <= 0 ? 'lost' : null;
  },
  status: (c) => ({ text: `${c.remaining} UNLIT` }),
};

/** Not on the floor at all. Coming back on top of a plate is not a step. */
const AWAY = -2;

/** The floor plays a short pattern. Step on the plates in the same order. */
export const plates: ChallengeRules = {
  start(c, pad, world) {
    const cfg = data.plates;
    c.plates.push(...trail(pad, world, cfg.plates, cfg.legs as [number, number], 90));
    // Never the same plate twice running, which would read as one long flash.
    while (c.order.length < cfg.steps) {
      const next = Math.floor(world.random() * c.plates.length);
      if (next !== c.order.at(-1)) c.order.push(next);
    }
    show(c);
    c.remaining = cfg.steps;
  },
  step(c, _pad, world) {
    const cfg = data.plates;
    const standing = world.players.map((p) => (p.state === 'active' ? c.plates.findIndex((s) => Math.hypot(p.x - s.x, p.y - s.y) < cfg.radius) : AWAY));
    const stepped = standing.filter((plate, i) => plate >= 0 && plate !== c.standing[i] && c.standing[i] !== AWAY);
    // Waiting on the first plate as the pattern ends counts as stepping on it.
    c.standing = c.showing === 1 ? standing.map((plate) => (plate === c.order[0] ? -1 : plate)) : standing;
    if (c.showing > 0) {
      c.showing--;
      const beat = (cfg.steps * cfg.showTicks - c.showing) / cfg.showTicks;
      const index = Math.floor(beat);
      // Dark for the end of each beat, so the plates read as separate notes.
      c.litPlate = beat >= 0 && index < cfg.steps && beat % 1 < 0.75 ? c.order[index]! : -1;
      if (beat >= 0 && beat % 1 === 0 && index < cfg.steps) {
        const { x, y } = c.plates[c.order[index]!]!;
        world.events.push({ type: 'plateShown', x, y, note: c.order[index]! });
      }
      return c.ticksLeft <= 0 ? 'lost' : null;
    }
    c.litPlate = -1;
    for (const plate of stepped) {
      const at = c.plates[plate]!;
      if (plate === c.order[c.repeated]) {
        c.repeated++;
        world.events.push({ type: 'plateHit', ...at, note: plate });
      } else {
        // The floor answers a mistake, then plays the pattern again.
        world.events.push({ type: 'plateWrong', ...at });
        world.ring(at.x, at.y, cfg.ringBullets, cfg.bulletSpeed, world.random() * Math.PI, 40);
        show(c);
        break;
      }
    }
    c.remaining = cfg.steps - c.repeated;
    c.goal = c.showing > 0 ? null : c.plates[c.order[c.repeated]!] ?? null;
    if (c.remaining === 0) return 'won';
    return c.ticksLeft <= 0 ? 'lost' : null;
  },
  status: (c) => (c.showing > 0 ? { text: 'WATCH' } : { text: `${c.remaining} TO GO` }),
};

function show(c: Challenges): void {
  c.repeated = 0;
  c.goal = null;
  c.showing = data.plates.leadTicks + data.plates.steps * data.plates.showTicks;
}

/** A lantern floats across the room. Lurkers want it out. */
export const lantern: ChallengeRules = {
  start(c, pad, world) {
    const cfg = data.lantern;
    c.direction = world.random() < 0.5 ? 1 : -1;
    const y = Math.max(world.camY + 130, pad.y - 50);
    c.decoy = { x: cfg.travel[c.direction > 0 ? 0 : 1]!, y, radius: cfg.radius, hp: cfg.hp, maxHp: cfg.hp, flash: 0 };
  },
  step(c, _pad, world) {
    const cfg = data.lantern;
    const d = c.decoy!;
    d.x += (c.direction * (cfg.travel[1]! - cfg.travel[0]!)) / cfg.ticks;
    c.goal = { x: d.x, y: d.y + 46 };
    if (c.elapsed % cfg.waveGapTicks === 20 && c.ticksLeft > 170) {
      const wave = Math.floor(c.elapsed / cfg.waveGapTicks);
      const top = world.camY - 16;
      const sides = wave % 2 ? [140, 320, 500] : [220, 420];
      for (const x of sides) world.spawnEnemy('lurker', world.freeColumnNear(x, top), top, true);
      if (wave % 2) world.spawnEnemy('walker', world.freeColumnNear(d.x, top), top, true);
    }
    if (c.elapsed % cfg.biteTicks === 0) {
      for (let i = 0; i < world.enemies.count; i++) {
        const e = world.enemies.items[i]!;
        // A lurker held in lamplight can't bite either.
        if (e.challenge && e.state !== 'idle' && Math.hypot(e.x - d.x, e.y - d.y) < d.radius + 22) c.hurtDecoy(d.x, d.y, 0, world);
      }
    }
    if (d.hp <= 0) return 'lost';
    return c.ticksLeft <= 0 ? 'won' : null;
  },
  status: (c) => ({ text: `LANTERN ${Math.round(((c.decoy?.hp ?? 0) / data.lantern.hp) * 100)}%`, urgent: (c.decoy?.hp ?? 0) <= data.lantern.hp / 3 }),
};

/** Nests shrug off bullets, but gas keeps seeping past them. */
export const brood: ChallengeRules = {
  start(c, pad, world) {
    const spots = world.openSpots(pad, 30, 90, 110).filter((s) => s.x > 110 && s.x < 530 && s.y > world.camY + 60);
    for (const s of spots.slice(0, data.brood.hives)) world.spawnEnemy('hive', s.x, s.y, true);
    c.remaining = counted(world, 'hive');
  },
  step(c, _pad, world) {
    const cfg = data.brood;
    c.remaining = counted(world, 'hive');
    if (c.remaining === 0) return 'won';
    if (c.elapsed % cfg.ventGapTicks === 1) vent(world);
    if (c.elapsed % cfg.hatchGapTicks === 100 && counted(world, 'flitter') < cfg.maxFlitters) {
      const hive = world.enemies.items.find((e, i) => i < world.enemies.count && e.kind === 'hive');
      if (hive) world.spawnEnemy('flitter', hive.x, hive.y - 12, true);
    }
    return c.ticksLeft <= 0 ? 'lost' : null;
  },
  status: (c) => ({ text: `${c.remaining} LEFT` }),
};

/** One pocket at a time for each nest: it rises to one side and drifts across. */
function vent(world: World): void {
  const all = world.enemies.items.slice(0, world.enemies.count);
  const pockets = all.filter((e) => e.kind === 'gas');
  const hives = all.filter((e) => e.kind === 'hive' && !pockets.some((g) => Math.hypot(g.x - e.x, g.y - e.y) < 130));
  const sides = world.random() < 0.5 ? [1, -1] : [-1, 1];
  // A nest with no room beside it, or someone standing there, waits its turn.
  for (const { hive, side } of hives.flatMap((hive) => sides.map((side) => ({ hive, side })))) {
    const x = hive.x + side * 92;
    const y = hive.y + (world.random() - 0.5) * 36;
    if (x < 50 || x > 590 || world.level.solidAtPoint(x, y) || touching(world, { x, y }, enemyData.gas.burnRadius + 12)) continue;
    const pocket = world.spawnEnemy('gas', x, y, true);
    if (pocket) pocket.vx = -side * enemyData.gas.speed;
    world.events.push({ type: 'gasVent', x, y });
    return;
  }
}
