import data from '../../data/challenges.json';
import { DIR_ANGLES, DIR_VECTORS } from '../directions';
import type { Enemy } from '../types';
import { VIEW_H, VIEW_W, type World } from '../world';
import type { Challenges } from './index';
import { trail, type ChallengeRules } from './rules';

/** Challenges first met at the Bottom. */
const LIGHT = { width: 8, warning: false, hurtsPlayers: false, hurtsMachines: true, turned: true };

const ofKind = (world: World, kind: string) => world.enemies.items.filter((e, i) => i < world.enemies.count && e.kind === kind && e.challenge);

/** Three crystals stand between a light and where it has to go. Shots turn them. */
export const prisms: ChallengeRules = {
  start(c, _pad, world) {
    // Light comes in at one side, runs down, across and up again. Half the time it is mirrored.
    const flip = world.random() < 0.5;
    const at = (x: number) => (flip ? VIEW_W - x : x);
    const [high, low] = [world.camY + 112, world.camY + 268];
    const along = flip ? 4 : 0;
    for (const [x, y, dir] of [[208, high, 2], [208, low, along], [448, low, 6]] as const) {
      const e = world.spawnEnemy('prism', at(x), y, true);
      if (!e) continue;
      e.shots = dir;
      e.dir = (dir + 2 + 2 * Math.floor(world.random() * 3)) % 8;
    }
    c.direction = flip ? -1 : 1;
    c.target = { x: at(448), y: world.camY + 76, lit: 0 };
    c.remaining = 3;
  },
  step(c, _pad, world) {
    const cfg = data.prisms;
    const target = c.target!;
    const crystals = ofKind(world, 'prism');
    const reached = trace(c, crystals, world);
    target.lit = reached ? target.lit + 1 : 0;
    c.remaining = crystals.filter((e) => e.dir !== e.shots).length;
    if (target.lit >= cfg.holdTicks) return 'won';
    if (c.elapsed % cfg.walkerGapTicks === 120) world.spawnEnemy('walker', world.freeColumnNear(c.elapsed % 200 < 100 ? 120 : 520, world.camY - 16), world.camY - 16, true);
    return c.ticksLeft <= 0 ? 'lost' : null;
  },
  status: (c) => ({ text: c.target?.lit ? 'HOLD IT THERE' : 'SHOOT THE CRYSTALS TO TURN THEM' }),
};

/** Follows the light from crystal to crystal. Returns whether it ends on the target. */
function trace(c: Challenges, crystals: Enemy[], world: World): boolean {
  let at = { x: c.direction > 0 ? 44 : VIEW_W - 44, y: world.camY + 112 };
  let dir = c.direction > 0 ? 0 : 4;
  const target = c.target!;
  // Three crystals can't bend it more often than this without going round in a circle.
  for (let hop = 0; hop < 5; hop++) {
    const v = DIR_VECTORS[dir]!;
    const ahead = [...crystals, target].map((o) => ({ o, along: (o.x - at.x) * v.x + (o.y - at.y) * v.y, off: Math.abs((o.x - at.x) * v.y - (o.y - at.y) * v.x) }))
      .filter((s) => s.along > 20 && s.off < 12).sort((a, b) => a.along - b.along)[0];
    if (!ahead) {
      world.shine(at.x, at.y, DIR_ANGLES[dir]!, LIGHT);
      return false;
    }
    // Carried over anything in between, so what is drawn is what counts.
    world.beams.push({ ...LIGHT, x: at.x, y: at.y, x2: ahead.o.x, y2: ahead.o.y });
    if (ahead.o === target) return true;
    at = { x: ahead.o.x, y: ahead.o.y };
    dir = (ahead.o as Enemy).dir;
  }
  return false;
}

/** Run from side to side through gates of light that open and shut in turn. */
export const pulse: ChallengeRules = {
  start(c, _pad, world) {
    const cfg = data.pulse;
    for (let i = 0; i < cfg.crossings; i++) {
      const y = world.camY + 110 + world.random() * 150;
      // Players start in the middle, so the first run is a short one.
      c.switches.push({ x: i % 2 ? 84 : VIEW_W - 84, y, hit: false });
    }
    c.remaining = c.switches.length;
  },
  step(c, _pad, world) {
    const cfg = data.pulse;
    cfg.lanes.forEach((x, i) => {
      // Neighbors take turns, so there is always somewhere safe to wait.
      const at = (c.elapsed + (i % 2) * (cfg.cycleTicks / 2)) % cfg.cycleTicks;
      const open = cfg.cycleTicks - cfg.onTicks - cfg.warnTicks;
      if (at < open) return;
      const warning = at < open + cfg.warnTicks;
      if (at === open + cfg.warnTicks) world.events.push({ type: 'beamOn', x, y: world.camY + 60 });
      world.beams.push({ x, y: world.camY, x2: x, y2: world.camY + VIEW_H, width: cfg.width, warning, hurtsPlayers: true, hurtsMachines: true, turned: false });
    });
    const next = c.switches.find((s) => !s.hit);
    if (next && world.players.some((p) => p.state === 'active' && Math.hypot(p.x - next.x, p.y - next.y) < cfg.radius)) {
      next.hit = true;
      c.remaining--;
      world.events.push({ type: 'switchHit', x: next.x, y: next.y, left: c.remaining });
    }
    if (c.remaining === 0) return 'won';
    return c.ticksLeft <= 0 ? 'lost' : null;
  },
  status: (c) => ({ text: `${c.remaining} CROSSINGS LEFT` }),
};

/** A wreck on the bench is coming back to life, faster with every mender still at work. */
export const menders: ChallengeRules = {
  start(c, pad, world) {
    const cfg = data.menders;
    const wreck = world.spawnEnemy('wreck', 320, Math.max(world.camY + 110, pad.y - 90), true);
    if (wreck) wreck.hp = cfg.startHp;
    for (const s of trail(pad, world, cfg.menders, [110, 320], 90)) world.spawnEnemy('mender', s.x, s.y, true);
    for (const x of [200, 440]) world.spawnEnemy('mirror', world.freeColumnNear(x, world.camY - 16), world.camY - 16, true);
    c.remaining = ofKind(world, 'mender').length;
  },
  step(c, _pad, world) {
    const [wreck] = ofKind(world, 'wreck');
    const working = ofKind(world, 'mender');
    c.remaining = working.length;
    if (c.remaining === 0) return 'won';
    if (wreck) {
      for (const e of working) if (e.link === wreck.id) wreck.hp = Math.min(wreck.maxHp, wreck.hp + data.menders.heal);
      c.rebuilt = wreck.hp / wreck.maxHp;
      if (wreck.hp >= wreck.maxHp) return 'lost';
    }
    return c.ticksLeft <= 0 ? 'lost' : null;
  },
  status: (c) => ({ text: `${c.remaining} LEFT   REBUILT ${Math.round(c.rebuilt * 100)}%`, urgent: c.rebuilt > 0.7 }),
};

/** Four walls of light close in, and shoot. */
export const walls: ChallengeRules = {
  start(c) {
    c.room = { left: 0, top: 0, right: 0, bottom: 0 };
  },
  step(c, pad, world) {
    const cfg = data.walls;
    const k = Math.min(1, c.elapsed / cfg.closeTicks);
    const middle = { x: 320, y: Math.max(world.camY + cfg.halfHeight + 40, Math.min(world.camY + VIEW_H - cfg.halfHeight - 30, pad.y - 10)) };
    const mix = (from: number, to: number) => from + (to - from) * k;
    const room = c.room!;
    room.left = mix(40, middle.x - cfg.halfWidth);
    room.right = mix(VIEW_W - 40, middle.x + cfg.halfWidth);
    room.top = mix(world.camY + 24, middle.y - cfg.halfHeight);
    room.bottom = mix(world.camY + VIEW_H - 12, middle.y + cfg.halfHeight);
    c.goal = middle;
    const warning = c.elapsed < cfg.graceTicks;
    const wall = (x: number, y: number, x2: number, y2: number) =>
      world.beams.push({ x, y, x2, y2, width: cfg.width, warning, hurtsPlayers: false, hurtsMachines: true, turned: false });
    wall(room.left, room.top, room.right, room.top);
    wall(room.left, room.bottom, room.right, room.bottom);
    wall(room.left, room.top, room.left, room.bottom);
    wall(room.right, room.top, room.right, room.bottom);
    if (c.burnPause > 0) c.burnPause--;
    if (!warning) {
      for (const p of world.players) {
        const inside = p.x > room.left + 3 && p.x < room.right - 3 && p.y > room.top + 3 && p.y < room.bottom - 3;
        if (p.state === 'active' && !inside && world.hurtPlayer(p) && c.burnPause === 0) {
          // Two people caught by the same wall is one mistake.
          c.burns++;
          c.burnPause = cfg.burnGapTicks;
        }
      }
      if (c.elapsed % cfg.shotGapTicks === 0) fireFromWall(c, world);
    }
    c.remaining = Math.max(0, cfg.maxBurns - c.burns);
    if (c.remaining === 0) return 'lost';
    return c.ticksLeft <= 0 ? 'won' : null;
  },
  status: (c) => ({ text: `${c.remaining} BURNS LEFT`, urgent: c.remaining === 1 }),
};

/** A short row of shots from one wall, with the others quiet. */
function fireFromWall(c: Challenges, world: World): void {
  const cfg = data.walls;
  const room = c.room!;
  const side = Math.floor(c.elapsed / cfg.shotGapTicks) % 4;
  const along = world.random();
  for (const offset of [-0.22, 0, 0.22]) {
    const t = Math.max(0.1, Math.min(0.9, 0.3 + along * 0.4 + offset));
    const x = side === 0 ? room.left : side === 2 ? room.right : room.left + (room.right - room.left) * t;
    const y = side === 1 ? room.top : side === 3 ? room.bottom : room.top + (room.bottom - room.top) * t;
    world.shootEnemyBullet(x, y, [0, Math.PI / 2, Math.PI, -Math.PI / 2][side]!, cfg.bulletSpeed);
  }
  world.events.push({ type: 'enemyShot', x: (room.left + room.right) / 2, y: room.top });
}

