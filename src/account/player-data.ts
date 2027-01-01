import { LEVELS, parseDeepest } from '../levels';
import { MAX_SCORES, cleanScores, parseScores, type ScoreEntry } from '../scores';
import { parseSettings, reloadSettings, settings } from '../settings';
import { readSaved, writeSaved } from '../storage';

/** What follows a player between devices. Graphics quality and reduced effects suit the device, so they stay on it. */
export interface SyncedSettings {
  crt: boolean;
  mouseAim: boolean;
  music: number;
  sfx: number;
}

export interface PlayerData {
  scores: ScoreEntry[];
  metalScores: ScoreEntry[];
  /** Index of the deepest shaft reached. Not capped to this build's shafts, so an old page can't undo progress. */
  deepest: number;
  settings: SyncedSettings;
  /** When the settings were last changed, in ms. 0 means by a guest, which any account's settings beat. */
  settingsAt: number;
}

/** The saved format's version. Raise it when the shape changes. */
export const DATA_VERSION = 1;
export const MAX_DEEPEST = 99;

const same = (a: ScoreEntry, b: ScoreEntry) => a.name === b.name && a.score === b.score && a.players === b.players;

/** Keeps every distinct run from both tables. A run found in both counts once, however often tables are merged. */
export function mergeScores(a: readonly ScoreEntry[], b: readonly ScoreEntry[]): ScoreEntry[] {
  const out = [...a];
  const unmatched = [...a];
  for (const entry of b) {
    const at = unmatched.findIndex((e) => same(e, entry));
    if (at >= 0) unmatched.splice(at, 1);
    else out.push(entry);
  }
  // Ordered by content, so every device settles on the same table.
  return out
    .sort((x, y) => y.score - x.score || x.name.localeCompare(y.name) || x.players - y.players)
    .slice(0, MAX_SCORES);
}

/** Combines both sides without losing a score or an unlock. The newer settings win, and the account wins a tie. */
export function mergePlayer(local: PlayerData, account: PlayerData): PlayerData {
  const newer = local.settingsAt > account.settingsAt ? local : account;
  return {
    scores: mergeScores(local.scores, account.scores),
    metalScores: mergeScores(local.metalScores, account.metalScores),
    deepest: Math.max(local.deepest, account.deepest),
    settings: newer.settings,
    settingsAt: newer.settingsAt,
  };
}

export const samePlayer = (a: PlayerData, b: PlayerData): boolean => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

function canonical(d: PlayerData): unknown {
  const table = (t: ScoreEntry[]) => mergeScores(t, []).map((e) => [e.name, e.score, e.players]);
  const s = d.settings;
  return [table(d.scores), table(d.metalScores), d.deepest, [s.crt, s.mouseAim, s.music, s.sfx], d.settingsAt];
}

/** Each table is one line of text, because the database rules can only afford to check a full one that way. */
const writeTable = (t: readonly ScoreEntry[]) => t.map((e) => `${e.name}|${Math.min(9_999_999_999, Math.max(0, Math.round(e.score)))}|${e.players}`).join(',');
function readTable(saved: unknown): ScoreEntry[] {
  if (typeof saved !== 'string' || !saved) return [];
  return cleanScores(saved.split(',').map((run) => {
    const [name, score, players] = run.split('|');
    return { name, score: Number(score), players: Number(players) };
  })) ?? [];
}

/** The shape stored in the account, as firestore.rules checks it. */
export const toAccount = (d: PlayerData) => ({
  version: DATA_VERSION,
  scores: writeTable(d.scores),
  metalScores: writeTable(d.metalScores),
  deepest: d.deepest,
  settings: d.settings,
  settingsAt: d.settingsAt,
});

/** Turns an account document into player data, ignoring anything malformed. */
export function fromAccount(doc: Record<string, unknown>): PlayerData {
  return {
    scores: readTable(doc.scores),
    metalScores: readTable(doc.metalScores),
    deepest: wholeNumber(doc.deepest, MAX_DEEPEST),
    settings: pick(parseSettings(JSON.stringify(doc.settings ?? {}))),
    // A device whose clock runs ahead must not make its settings stick.
    settingsAt: wholeNumber(doc.settingsAt, Date.now()),
  };
}

const wholeNumber = (v: unknown, max: number) => (typeof v === 'number' && Number.isInteger(v) ? Math.max(0, Math.min(max, v)) : 0);
const pick = ({ crt, mouseAim, music, sfx }: SyncedSettings): SyncedSettings => ({ crt, mouseAim, music, sfx });

/** Progress saved on this browser for a player, or for guests when `who` is null. */
export function readLocal(who: string | null): PlayerData {
  return {
    scores: parseScores(readSaved('scores', who)),
    metalScores: parseScores(readSaved('scores.metal', who)),
    deepest: parseDeepest(readSaved('deepest', who), MAX_DEEPEST),
    settings: pick(parseSettings(readSaved('settings', who))),
    settingsAt: who === null ? 0 : wholeNumber(Number(readSaved('settingsAt', who)), Number.MAX_SAFE_INTEGER),
  };
}

/** False if any of it could not be stored. */
export function writeLocal(who: string, d: PlayerData): boolean {
  const { quality, reducedEffects } = settings;
  const ok = [
    writeSaved('scores', JSON.stringify(d.scores), who),
    writeSaved('scores.metal', JSON.stringify(d.metalScores), who),
    writeSaved('deepest', String(d.deepest), who),
    writeSaved('settings', JSON.stringify({ ...d.settings, quality, reducedEffects }), who),
    writeSaved('settingsAt', String(d.settingsAt), who),
  ].every(Boolean);
  reloadSettings();
  return ok;
}

export const shaftName = (deepest: number): string => LEVELS[Math.min(deepest, LEVELS.length - 1)]!.name;
