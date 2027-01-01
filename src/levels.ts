import blackSeam from './data/levels/black-seam.json';
import bottom from './data/levels/bottom.json';
import foundry from './data/levels/foundry.json';
import saltMine from './data/levels/salt-mine.json';
import { progressChanged, readSaved, writeSaved } from './storage';
import type { LevelData } from './sim/level';

/** The shafts, in the order they are played. See LEVELS.md for how to add one. */
export const LEVELS: readonly LevelData[] = [saltMine, foundry, blackSeam, bottom];

export function parseDeepest(text: string | null, max = LEVELS.length - 1): number {
  const saved = Number(text);
  return Number.isInteger(saved) ? Math.max(0, Math.min(max, saved)) : 0;
}

/** The deepest shaft this player has reached, as an index into LEVELS. */
export const deepestReached = (): number => parseDeepest(readSaved('deepest'));

export function recordReached(index: number): void {
  if (index <= deepestReached()) return;
  writeSaved('deepest', String(index));
  progressChanged();
}
