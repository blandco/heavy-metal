import blackSeam from './data/levels/black-seam.json';
import bottom from './data/levels/bottom.json';
import foundry from './data/levels/foundry.json';
import saltMine from './data/levels/salt-mine.json';
import { joinNames, readNames } from './names';
import { progressChanged, readSaved, writeSaved } from './storage';
import type { LevelData } from './sim/level';

/** The shafts, in the order they are played. See LEVELS.md for how to add one. */
export const LEVELS: readonly LevelData[] = [saltMine, foundry, blackSeam, bottom];

export function parseDeepest(text: string | null, max = LEVELS.length - 1): number {
  const saved = Number(text);
  return Number.isInteger(saved) ? Math.max(0, Math.min(max, saved)) : 0;
}

/** The bosses above a shaft. Nobody reaches it without beating them. */
const bossesAbove = (deepest: number): string[] => LEVELS.slice(0, deepest).flatMap((l) => l.boss ?? []);

/** Wins were not saved at first, so progress without a list is credited with the bosses it must have beaten. */
export const creditBeaten = (saved: unknown, deepest: number): string[] => (typeof saved === 'string' ? readNames(saved) : bossesAbove(deepest));

export const beatenBosses = (): string[] => creditBeaten(readSaved('beaten'), savedDeepest());

const savedDeepest = (): number => parseDeepest(readSaved('deepest'));

/** The deepest shaft this player can start from, as an index into LEVELS. Beating a boss opens the one below, even if it was added later. */
export function deepestReached(): number {
  const beaten = beatenBosses();
  const below = LEVELS.map((l, i) => (l.boss && beaten.includes(l.boss) ? i + 1 : 0));
  return Math.min(LEVELS.length - 1, Math.max(savedDeepest(), ...below));
}

export function recordReached(index: number): void {
  if (index <= savedDeepest()) return;
  writeSaved('deepest', String(index));
  progressChanged();
}

/** Saves that a shaft's boss was beaten. Returns the boss the first time, and null after that. */
export function recordWin(index: number): string | null {
  const boss = LEVELS[index]?.boss;
  const beaten = beatenBosses();
  if (!boss || beaten.includes(boss)) return null;
  writeSaved('beaten', joinNames([...beaten, boss]));
  progressChanged();
  return boss;
}
