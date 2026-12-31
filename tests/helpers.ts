import level from '../src/data/levels/salt-mine.json';
import type { LevelData } from '../src/sim/level';
import { IDLE_INPUT, type PlayerInput, type SimEvent } from '../src/sim/types';
import { World } from '../src/sim/world';

export const SALT_MINE: LevelData = level;

/** A walled room, tall enough that the camera never reaches the top on its own. */
export function roomData(rows = 40, paint: Record<string, string> = {}): LevelData {
  const grid = Array.from({ length: rows }, (_, r) =>
    r === 0 || r === rows - 1 ? '#'.repeat(20) : `#${'.'.repeat(18)}#`);
  for (const [at, char] of Object.entries(paint)) {
    const [c, r] = at.split(',').map(Number) as [number, number];
    grid[r] = grid[r]!.slice(0, c) + char + grid[r]!.slice(c + 1);
  }
  return { name: 'test', zones: [{ fromRow: 0, floor: 'salt', ambient: '#ffffff', lamps: 1 }], waves: [], rows: grid };
}

export const room = (paint?: Record<string, string>, players = 1) => new World(roomData(40, paint), players);

export function run(w: World, ticks: number, input: Partial<PlayerInput> = {}, second?: Partial<PlayerInput>): void {
  for (let i = 0; i < ticks; i++) w.step([{ ...IDLE_INPUT, ...input }, second ? { ...IDLE_INPUT, ...second } : null]);
}

export const eventsOf = <T extends SimEvent['type']>(w: World, type: T) =>
  w.events.filter((e): e is Extract<SimEvent, { type: T }> => e.type === type);

/** Strips spawn protection. */
export function expose(w: World): void {
  for (const p of w.players) p.invulnerable = 0;
}
