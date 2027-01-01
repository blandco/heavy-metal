import { describe, expect, it } from 'vitest';
import { SONG_NAMES } from '../src/audio/music';
import { LEVELS } from '../src/levels';
import { themeOf } from '../src/render/theme';
import { planLevel } from '../src/sim/plan';
import { Level, TILE, type LevelData } from '../src/sim/level';
import { DIR_VECTORS, snapDir } from '../src/sim/directions';
import { IDLE_INPUT, type PlayerInput } from '../src/sim/types';
import { World, isModule } from '../src/sim/world';

/** Steps from a goal to every open tile, so the bot can walk downhill to it. */
function distances(level: Level, goalCol: number, goalRow: number): Int32Array {
  const out = new Int32Array(level.cols * level.rows).fill(-1);
  const queue = [[goalCol, goalRow]];
  out[goalRow * level.cols + goalCol] = 0;
  for (let head = 0; head < queue.length; head++) {
    const [c, r] = queue[head] as [number, number];
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const [nc, nr] = [c + dc, r + dr];
      if (!level.safeAt(nc, nr) || out[nr * level.cols + nc] !== -1) continue;
      out[nr * level.cols + nc] = out[r * level.cols + c]! + 1;
      queue.push([nc, nr]);
    }
  }
  return out;
}

const ATLASES = import.meta.glob<{ frames: Record<string, unknown> }>('../public/atlases/*.json', { eager: true, import: 'default' });

// Every shaft in the game has to pass these, so a new one is checked as soon as it is listed.
describe.each(LEVELS)('$name', (data) => {
  it('every pad and the boss arena can be reached without breaking or burning anything', () => {
    const level = new Level(data);
    const reach = distances(level, 10, level.rows - 3);
    const at = (x: number, y: number) => reach[Math.floor(y / TILE) * level.cols + Math.floor(x / TILE)]!;
    expect(at(320, 100)).toBeGreaterThan(0);
    const pads = level.placements.filter((p) => '1234'.includes(p.char));
    expect(pads.map((p) => p.char).sort().join('')).toBe('11223344');
    for (const p of pads) expect(at(p.x, p.y)).toBeGreaterThan(0);
  });

  it('names only floors, songs, challenges and bosses that exist', () => {
    expect(() => planLevel(data)).not.toThrow();
    const { frames } = ATLASES[`../public/atlases/${themeOf(data).tileset}.json`]!;
    for (const z of data.zones) expect(frames).toHaveProperty([`floor_${z.floor}_0`]);
    const drawn: Record<string, string> = { '^': 'belt_n_3', v: 'belt_s_3', '<': 'belt_w_3', '>': 'belt_e_3', '=': 'rail_h', X: 'rail_h', '|': 'rail_v', V: 'rail_v', '#': 'wall_top_0', '%': 'wall_cracked_0' };
    for (const tile of new Set(data.rows.join(''))) if (drawn[tile]) expect(frames).toHaveProperty([drawn[tile]]);
    for (const song of Object.values(data.music!)) expect(SONG_NAMES).toContain(song);
    expect(data.outro).toBeTruthy();
  });

  it('a bot can win HEAVY METAL and finish it', () => {
    const run = finish(data);
    expect(run.status).toBe('cleared');
    expect(run.firstSuperWeapon).toBeGreaterThan(0);
    expect(run.firstSuperWeapon).toBeLessThan(90);
    // It never misses or hesitates, so people take roughly half as long again.
    expect(run.seconds).toBeGreaterThan(90);
    expect(run.seconds).toBeLessThan(240);
  });
});

/** A simple player: walk to the next pad, shoot the nearest thing, stand in the ring. */
function bot(w: World, cache: Map<string, Int32Array>): PlayerInput {
  const p = w.players[0]!;
  let goal = { x: 320, y: Math.max(200, p.y - 400) };
  const pads = w.challenges.pads.filter((q) => q.state !== 'done' && q.y > w.camY - 400 && q.y < w.camY + 350);
  const pad = pads.sort((a, b) => b.y - a.y)[0];
  if (pad) goal = pad;
  const lit = w.challenges.switches.find((s) => !s.hit);
  if (w.challenges.ring) goal = w.challenges.ring;
  if (lit) goal = lit;
  // Rooms with one place to be say where it is.
  const step = w.challenges.goal;
  if (step) goal = step;
  if (w.challenges.showing > 0) goal = p;
  for (let i = 0; i < w.pickups.count; i++) if (isModule(w.pickups.items[i]!.kind)) goal = w.pickups.items[i]!;
  if (w.boss) goal = { x: w.boss.state === 'lock' || w.boss.state === 'charge' ? (w.boss.x > 320 ? 120 : 520) : w.boss.x, y: 240 };
  if (w.challenges.active && !w.challenges.ring && !lit && !step && w.challenges.showing === 0) goal = { x: 320, y: w.camY + 260 };

  // The Foreman's shield only opens to its own beacons.
  let target: { x: number; y: number } | null = w.boss?.armored && w.plan.boss === 'foreman' ? null : w.boss;
  let best = 260;
  for (let i = 0; i < w.enemies.count; i++) {
    const e = w.enemies.items[i]!;
    if (e.kind === 'wreck' || e.state === 'turned' || (e.kind === 'prism' && (e.dir === e.shots || e.timer > 0))) continue;
    if (e.kind === 'husk' || e.kind === 'hive' || (e.kind === 'gas' && !(w.challenges.active && nearHive(w, e))) || (e.kind === 'powder' && !w.challenges.active) || e.state === 'burrow' || e.state === 'warn' || !w.inView(e.x, e.y, 0)) continue;
    const d = Math.hypot(e.x - p.x, e.y - p.y) - (e.challenge ? 400 : e.kind === 'beacon' && w.boss ? 600 : 0);
    if (d < best) [best, target] = [d, e];
  }
  const input = { ...IDLE_INPUT, fire: true };
  if (target) {
    const [dx, dy] = [target.x - p.x, target.y - p.y];
    input.aim = snapDir(dx, dy);
    // Line the target up with the aim direction.
    const v = DIR_VECTORS[input.aim]!;
    const off = dx * -v.y + dy * v.x - 6;
    if (w.challenges.active && !w.challenges.ring && !lit && !step && w.challenges.showing === 0 && Math.abs(off) > 5) {
      return { ...input, moveX: -v.y * Math.sign(off), moveY: v.x * Math.sign(off) };
    }
  }
  const col = Math.floor(goal.x / TILE);
  const row = Math.floor(goal.y / TILE);
  const key = `${col},${row},${w.level.version}`;
  if (!cache.has(key)) cache.set(key, distances(w.level, col, row));
  const map = cache.get(key)!;
  const [pc, pr] = [Math.floor(p.x / TILE), Math.floor(p.y / TILE)];
  let next = { x: goal.x, y: goal.y };
  let nearest = map[pr * w.level.cols + pc]!;
  if (nearest > 0) {
    for (const [dc, dr] of [[0, -1], [1, 0], [-1, 0], [0, 1]] as const) {
      const d = map[(pr + dr) * w.level.cols + pc + dc]!;
      if (d >= 0 && d < nearest) [nearest, next] = [d, { x: (pc + dc + 0.5) * TILE, y: (pr + dr + 0.5) * TILE }];
    }
  }
  const [mx, my] = [next.x - p.x, next.y - p.y];
  const m = Math.hypot(mx, my);
  return m > 3 ? { ...input, moveX: mx / m, moveY: my / m } : input;
}

/** Whether setting off this pocket would burn a nest. */
const nearHive = (w: World, gas: { x: number; y: number }) =>
  w.enemies.items.some((e, i) => i < w.enemies.count && e.kind === 'hive' && Math.hypot(e.x - gas.x, e.y - gas.y) < 70);

/** Damage is off: this checks pacing and that nothing can get stuck, not difficulty. */
function finish(data: LevelData) {
  const w = new World(data);
  w.godMode = true;
  const cache = new Map<string, Int32Array>();
  let firstSuperWeapon = 0;
  let realTicks = 0;
  while (w.status === 'playing' && realTicks < 60 * 420) {
    w.events.length = 0;
    w.step([bot(w, cache)]);
    realTicks++;
    if (!firstSuperWeapon && w.events.some((e) => e.type === 'sequenceStarted')) firstSuperWeapon = realTicks / 60;
  }
  return { status: w.status, firstSuperWeapon, seconds: realTicks / 60 };
}
