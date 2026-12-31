import { readStorage, writeStorage } from './settings';
import type { Mode } from './sim/world';

export interface ScoreEntry {
  name: string;
  score: number;
  players: number;
}

export const MAX_SCORES = 10;
const KEY = { normal: 'hb.scores', metal: 'hb.scores.metal' };
const STARTERS: ScoreEntry[] = [60000, 45000, 32000, 22000, 14000].map((score, i) => ({
  name: ['HVY', 'BRK', 'SLT', 'DRP', 'ORE'][i]!, score, players: 1,
}));

/** Position a score would take, or -1 if it does not make the table. */
export function rankOf(table: readonly ScoreEntry[], score: number): number {
  if (score <= 0) return -1;
  const at = table.findIndex((e) => score > e.score);
  if (at >= 0) return at;
  return table.length < MAX_SCORES ? table.length : -1;
}

export function insertScore(table: readonly ScoreEntry[], entry: ScoreEntry): ScoreEntry[] {
  const rank = rankOf(table, entry.score);
  if (rank < 0) return [...table];
  return [...table.slice(0, rank), entry, ...table.slice(rank)].slice(0, MAX_SCORES);
}

/** Reads a saved table, dropping anything malformed. */
export function parseScores(text: string | null): ScoreEntry[] {
  if (text === null) return STARTERS;
  try {
    const saved: unknown = JSON.parse(text);
    if (!Array.isArray(saved)) return STARTERS;
    return saved
      .filter((e): e is ScoreEntry =>
        typeof e === 'object' && e !== null && typeof e.name === 'string' && /^[A-Z0-9 ]{1,3}$/.test(e.name)
        && Number.isFinite(e.score) && (e.players === 1 || e.players === 2))
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_SCORES);
  } catch {
    return STARTERS;
  }
}

/** Metal runs score on their own table. */
export const loadScores = (mode: Mode): ScoreEntry[] => parseScores(readStorage(KEY[mode]));
export const saveScores = (table: ScoreEntry[], mode: Mode): void => writeStorage(KEY[mode], JSON.stringify(table));
