import { describe, expect, it } from 'vitest';
import playerData from '../src/data/player.json';
import weapons from '../src/data/weapons.json';
import { TICK_MS } from '../src/sim/constants';
import { Pool } from '../src/sim/pool';
import { FixedStepper } from '../src/sim/stepper';
import { World, type PlayerInput } from '../src/sim/world';

const ROOM = { left: 0, top: 0, right: 600, bottom: 300 };
const idle: PlayerInput = { moveX: 0, moveY: 0, rotate: 0, aim: null, fire: false, secondary: false };
const run = (w: World, input: Partial<PlayerInput>, ticks: number) => {
  for (let i = 0; i < ticks; i++) w.step({ ...idle, ...input });
};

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

describe('Pool', () => {
  it('reuses objects and refuses to grow', () => {
    const pool = new Pool(2, () => ({ id: 0 }));
    const a = pool.spawn();
    pool.spawn();
    expect(pool.spawn()).toBeNull();
    pool.release(0);
    expect(pool.count).toBe(1);
    expect(pool.spawn()).toBe(a);
  });
});

describe('player', () => {
  it('moves no faster on diagonals', () => {
    const w = new World(ROOM);
    run(w, { moveX: 1, moveY: 1 }, 30);
    expect(Math.hypot(w.player.vx, w.player.vy)).toBeCloseTo(playerData.speed);
  });

  it('stays inside the walls', () => {
    const w = new World(ROOM);
    run(w, { moveX: -1, moveY: -1 }, 600);
    expect(w.player.x).toBe(playerData.radius);
    expect(w.player.y).toBe(playerData.radius);
  });

  it('keeps its aim while moving the other way', () => {
    const w = new World(ROOM);
    run(w, { aim: 0 }, 1);
    run(w, { moveX: -1 }, 20);
    expect(w.player.aim).toBe(0);
    expect(w.player.vx).toBeLessThan(0);
  });
});

describe('rivet gun', () => {
  it('fires at the interval in the data file', () => {
    const w = new World(ROOM);
    run(w, { fire: true }, weapons.rivetGun.fireIntervalTicks * 4);
    expect(w.events.filter((e) => e.type === 'shot')).toHaveLength(4);
  });

  it('sends bullets along the aim and frees them at the wall', () => {
    const w = new World(ROOM);
    run(w, { aim: 0, fire: true }, 1);
    run(w, {}, 5);
    const b = w.bullets.items[0]!;
    expect(b.vx).toBeGreaterThan(Math.abs(b.vy) * 10);
    run(w, {}, 120);
    expect(w.bullets.count).toBe(0);
    expect(w.events.some((e) => e.type === 'bulletHitWall')).toBe(true);
  });

  it('never fires from inside a wall', () => {
    const w = new World(ROOM);
    run(w, { moveX: 1 }, 600);
    run(w, { aim: 0, fire: true }, 1);
    const shot = w.events.find((e) => e.type === 'shot')!;
    expect(shot.x).toBeLessThanOrEqual(ROOM.right);
  });
});
