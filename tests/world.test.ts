import { describe, expect, it } from 'vitest';
import playerData from '../src/data/player.json';
import weapons from '../src/data/weapons.json';
import { TICK_MS } from '../src/sim/constants';
import { Pool } from '../src/sim/pool';
import { FixedStepper } from '../src/sim/stepper';
import { VIEW_H, World } from '../src/sim/world';
import { eventsOf, expose, room, roomData, run } from './helpers';

describe('FixedStepper', () => {
  it('runs 60 steps a second at any frame rate', () => {
    for (const fps of [30, 60, 144]) {
      const s = new FixedStepper();
      let steps = 0;
      for (let i = 0; i < fps * 2; i++) s.advance(1000 / fps, () => steps++);
      expect(Math.abs(steps - 120)).toBeLessThanOrEqual(1);
    }
  });

  it('drops the backlog after a stall', () => {
    const s = new FixedStepper(5);
    let steps = 0;
    s.advance(5000, () => steps++);
    expect(steps).toBe(5);
    s.advance(TICK_MS, () => steps++);
    expect(steps).toBe(6);
  });
});

it('Pool reuses objects and refuses to grow', () => {
  const pool = new Pool(2, () => ({ id: 0 }));
  const a = pool.spawn();
  pool.spawn();
  expect(pool.spawn()).toBeNull();
  pool.release(0);
  expect(pool.spawn()).toBe(a);
});

describe('player movement', () => {
  it('moves no faster on diagonals', () => {
    const w = room();
    run(w, 30, { moveX: 1, moveY: -1 });
    expect(Math.hypot(w.players[0]!.vx, w.players[0]!.vy)).toBeCloseTo(playerData.speed);
  });

  it('is stopped by walls and never enters a solid tile', () => {
    const w = room();
    run(w, 600, { moveX: -1, moveY: 1 });
    const p = w.players[0]!;
    expect(p.x).toBeCloseTo(32 + playerData.radius);
    expect(p.y).toBeLessThanOrEqual(w.level.height - 32 - playerData.radius + 0.01);
  });

  it('keeps its aim while moving the other way', () => {
    const w = room();
    run(w, 1, { aim: 0 });
    run(w, 20, { moveX: -1 });
    expect(w.players[0]!.aim).toBe(0);
    expect(w.players[0]!.vx).toBeLessThan(0);
  });

  it('pushes the camera up and never back down', () => {
    const w = room();
    const start = w.camY;
    run(w, 200, { moveY: -1 });
    const high = w.camY;
    expect(high).toBeLessThan(start - 100);
    run(w, 200, { moveY: 1 });
    // Braking may carry it a few pixels further up, but it never returns.
    expect(w.camY).toBeLessThanOrEqual(high);
    expect(w.camY).toBeGreaterThan(high - 10);
    expect(w.players[0]!.y).toBeLessThanOrEqual(w.camY + VIEW_H);
  });
});

describe('weapons', () => {
  it('rivet gun fires at the interval in the data file', () => {
    const w = room();
    run(w, weapons.rivetGun.fireIntervalTicks * 4, { fire: true });
    expect(eventsOf(w, 'shot')).toHaveLength(4);
  });

  it('bullets break crates but not cracked walls, which need a depth charge', () => {
    const w = room({ '10,33': 'k', '14,33': '%' });
    const p = w.players[0]!;
    p.x = 10.5 * 32 - 6;
    p.y = 36 * 32;
    run(w, 60, { aim: 6, fire: true });
    expect(w.level.tileAt(10, 33)).toBe(',');
    p.x = 14.5 * 32 - 6;
    run(w, 90, { aim: 6, fire: true });
    expect(w.level.tileAt(14, 33)).toBe('%');
    run(w, 60, { secondary: true });
    expect(w.level.tileAt(14, 33)).toBe(',');
    expect(p.charges).toBe(playerData.chargeStock - 1);
  });

  it('piercing bullets hit each enemy once', () => {
    const w = room();
    const p = w.players[0]!;
    p.weapon = 'brineCutter';
    const e = w.spawnEnemy('turret', p.x + 60, p.y, false)!;
    run(w, 1, { aim: 0, fire: true });
    run(w, 40);
    expect(e.hp).toBeGreaterThanOrEqual(e.maxHp - weapons.brineCutter.damage * 2);
    expect(e.hp).toBeLessThan(e.maxHp);
  });
});

describe('dying and continuing', () => {
  const kill = (w: World, id = 0) => {
    const p = w.players[id]!;
    while (p.state === 'active') {
      p.invulnerable = 0;
      w.shootEnemyBullet(p.x, p.y, 0, 1);
      w.step([null, null]);
    }
  };

  it('takes three hits, with a grace period after each', () => {
    const w = room();
    expose(w);
    const p = w.players[0]!;
    w.shootEnemyBullet(p.x, p.y, 0, 1);
    w.shootEnemyBullet(p.x, p.y, 0, 1);
    run(w, 5);
    expect(p.armor).toBe(playerData.armor - 1);
  });

  it('drops one module, recoverable for ten seconds', () => {
    const w = room();
    const p = w.players[0]!;
    for (const id of ['coil', 'lens'] as const) w.collectModule(id, 0, 0, 0);
    const at = { x: p.x, y: p.y };
    kill(w);
    expect(w.modules.count).toBe(1);
    run(w, 200);
    p.x = at.x;
    p.y = at.y;
    run(w, 2);
    expect(w.modules.count).toBe(2);

    // Far from the respawn point, so it is not picked up by accident.
    p.x = 80;
    kill(w);
    run(w, 620);
    expect(w.modules.count).toBe(1);
    expect(eventsOf(w, 'moduleExpired')).toHaveLength(1);
  });

  it('offers a continue when lives run out, then ends the game', () => {
    const w = room();
    for (let i = 0; i < playerData.lives; i++) {
      kill(w);
      if (i < playerData.lives - 1) run(w, playerData.respawnTicks + 1);
    }
    expect(w.status).toBe('continue');
    w.score.value = 5000;
    expect(w.continueGame()).toBe(true);
    expect(w.status).toBe('playing');
    expect(w.score.value).toBe(2500);
    expect(w.players[0]!.lives).toBe(playerData.lives);

    w.players[0]!.lives = 1;
    kill(w);
    run(w, playerData.continueTicks);
    expect(w.status).toBe('gameover');
  });

  it('ends at once with no continues left', () => {
    const w = room();
    w.continuesLeft = 0;
    w.players[0]!.lives = 1;
    kill(w);
    expect(w.status).toBe('gameover');
  });

  it('in co-op, plays on while one player is left, who can be rejoined', () => {
    const w = new World(roomData(), 2);
    w.players[1]!.lives = 1;
    kill(w, 1);
    expect(w.players[1]!.state).toBe('out');
    expect(w.status).toBe('playing');
    expect(w.rejoin(1)).toBe(true);
    expect(w.players[1]!.state).toBe('active');
    expect(w.continuesLeft).toBe(playerData.continues - 1);
  });
});

it('co-op: the camera never pushes the rear player off screen', () => {
  const w = new World(roomData(), 2);
  run(w, 500, { moveY: -1 }, { moveY: 0 });
  const rear = w.players[1]!;
  expect(rear.y).toBeLessThanOrEqual(w.camY + VIEW_H - playerData.radius);
  expect(w.players[0]!.y).toBeGreaterThanOrEqual(w.camY + playerData.radius);
});

it('co-op: a partner who blocks the way is pulled along', () => {
  const w = new World(roomData(), 2);
  w.godMode = true;
  run(w, 900, { moveY: -1 }, {});
  expect(eventsOf(w, 'partnerPulled').length).toBeGreaterThan(0);
  expect(w.camY).toBeLessThan(w.level.height - VIEW_H - 200);
});

it('new players start protected', () => {
  const w = room();
  const p = w.players[0]!;
  w.shootEnemyBullet(p.x, p.y, 0, 1);
  run(w, 10);
  expect(p.hits).toBe(0);
});

it('a dropped module stays in view when the camera moves on', () => {
  const w = room();
  const p = w.players[0]!;
  w.dropPickup('coil', 80, w.camY + VIEW_H - 40, 600);
  run(w, 300, { moveY: -1 });
  p.x = 500;
  expect(w.pickups.count).toBe(1);
  expect(w.pickups.items[0]!.y).toBeLessThan(w.camY + VIEW_H);
  run(w, 310);
  expect(eventsOf(w, 'moduleExpired')).toHaveLength(1);
});

it('a won module reaches a player in the bottom corner', () => {
  const w = room();
  const p = w.players[0]!;
  run(w, 60, { moveY: -1 });
  Object.assign(p, { x: 45, y: w.camY + VIEW_H - 12 });
  w.dropPickup('coil', 320, w.camY + 200);
  w.pickups.items[0]!.homing = true;
  run(w, 600);
  expect(w.modules.has('coil')).toBe(true);
});
