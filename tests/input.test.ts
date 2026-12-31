import { describe, expect, it } from 'vitest';
import { RotateRepeat } from '../src/input/rotate-repeat';
import { applyDeadZone } from '../src/input/stick';
import { dirDelta, snapDir, wrapDir } from '../src/sim/directions';

describe('directions', () => {
  it('snaps vectors to 8 directions', () => {
    expect(snapDir(1, 0)).toBe(0);
    expect(snapDir(1, 1)).toBe(1);
    expect(snapDir(0, 1)).toBe(2);
    expect(snapDir(-1, 0)).toBe(4);
    expect(snapDir(0, -1)).toBe(6);
    expect(snapDir(1, -1)).toBe(7);
  });

  it('holds the current direction just past a boundary, then lets go', () => {
    const at = (deg: number, cur: number) =>
      snapDir(Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180), cur);
    expect(at(25, 0)).toBe(0);
    expect(at(25, 1)).toBe(1);
    expect(at(30, 0)).toBe(1);
    expect(at(-25, 0)).toBe(0);
    expect(at(-30, 0)).toBe(7);
  });

  it('wraps and measures the short way round', () => {
    expect(wrapDir(-1)).toBe(7);
    expect(wrapDir(8)).toBe(0);
    expect(dirDelta(7, 0)).toBe(1);
    expect(dirDelta(0, 7)).toBe(-1);
  });
});

describe('RotateRepeat', () => {
  it('turns once per tap, even when released before the tick', () => {
    const r = new RotateRepeat();
    expect(r.tick(1, 0)).toBe(1);
    expect(r.tick(0, 0)).toBe(0);
    expect(r.tick(-2, 0)).toBe(-2);
  });

  it('repeats only after a delay while held', () => {
    const r = new RotateRepeat();
    const turns = [r.tick(1, 1)];
    for (let i = 0; i < 30; i++) turns.push(r.tick(0, 1));
    expect(turns.slice(1, 13).every((t) => t === 0)).toBe(true);
    expect(turns[13]).toBe(1);
    expect(turns[19]).toBe(1);
    expect(r.tick(0, 0)).toBe(0);
  });
});

describe('dead zone', () => {
  it('ignores drift and reaches full speed', () => {
    expect(applyDeadZone(0.1, 0.1, 0.22)).toEqual({ x: 0, y: 0 });
    expect(applyDeadZone(1, 0, 0.22).x).toBeCloseTo(1);
  });
});
