import type { Mode } from './sim/world';
import { progressChanged, readSaved, writeSaved } from './storage';

export interface ScoreEntry {
  name: string;
  score: number;
  players: number;
}

export const MAX_SCORES = 10;
/** The most firestore.rules accepts. */
const MAX_SCORE = 9_999_999_999;
const KEY = { normal: 'scores', metal: 'scores.metal' } as const;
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
    return cleanScores(JSON.parse(text)) ?? STARTERS;
  } catch {
    return STARTERS;
  }
}

/** The valid entries of a table, best first, or null if it isn't a table at all. */
export function cleanScores(saved: unknown): ScoreEntry[] | null {
  if (!Array.isArray(saved)) return null;
  return saved
    .filter((e): e is ScoreEntry =>
      typeof e === 'object' && e !== null && typeof e.name === 'string' && /^[A-Z0-9 ]{1,3}$/.test(e.name)
      && Number.isFinite(e.score) && (e.players === 1 || e.players === 2))
    // Whole numbers, as the account stores them, or a run would stop matching its own saved copy.
    .map(({ name, score, players }) => ({ name, score: Math.max(0, Math.min(MAX_SCORE, Math.round(score))), players }))
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_SCORES);
}

/** Metal runs score on their own table. */
export const loadScores = (mode: Mode): ScoreEntry[] => parseScores(readSaved(KEY[mode]));
export function saveScores(table: ScoreEntry[], mode: Mode): void {
  writeSaved(KEY[mode], JSON.stringify(table));
  progressChanged();
}
