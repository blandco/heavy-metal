import foundry from './data/levels/foundry.json';
import saltMine from './data/levels/salt-mine.json';
import { readStorage, writeStorage } from './settings';
import type { LevelData } from './sim/level';

/** The shafts, in the order they are played. See LEVELS.md for how to add one. */
export const LEVELS: readonly LevelData[] = [saltMine, foundry];

const KEY = 'hb.deepest';

/** The deepest shaft anyone has reached here, as an index into LEVELS. */
export function deepestReached(): number {
  const saved = Number(readStorage(KEY));
  return Number.isInteger(saved) ? Math.max(0, Math.min(LEVELS.length - 1, saved)) : 0;
}

export function recordReached(index: number): void {
  if (index > deepestReached()) writeStorage(KEY, String(index));
}
