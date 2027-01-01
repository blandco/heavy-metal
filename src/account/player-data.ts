import { LEVELS, parseDeepest } from '../levels';
import { MAX_SCORES, cleanScores, parseScores, type ScoreEntry } from '../scores';
import { parseSettings, reloadSettings, sameSettings, settings, syncedPart, type SyncedSettings } from '../settings';
import { readSaved, removeSaved, writeSaved } from '../storage';

/** What follows a player between devices. */
export interface PlayerData {
  scores: ScoreEntry[];
  metalScores: ScoreEntry[];
  /** Index of the deepest shaft reached. Not capped to this build's shafts, so an old page can't undo progress. */
  deepest: number;
  settings: SyncedSettings;
  /** Changed on this browser since it last reached the account. Never true of a guest, or of the account itself. */
  settingsChanged: boolean;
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

/** Combines both sides without losing a score or an unlock. Settings come from the account unless they were changed here. */
export function mergePlayer(local: PlayerData, account: PlayerData): PlayerData {
  return {
    scores: mergeScores(local.scores, account.scores),
    metalScores: mergeScores(local.metalScores, account.metalScores),
    deepest: Math.max(local.deepest, account.deepest),
    settings: local.settingsChanged ? local.settings : account.settings,
    settingsChanged: local.settingsChanged || account.settingsChanged,
  };
}

/** Folds a finished sync into whatever the game has saved since it began. */
export function afterSync(now: PlayerData, sent: PlayerData, merged: PlayerData): PlayerData {
  const settingsChanged = now.settingsChanged && !(sent.settingsChanged && sameSettings(now.settings, sent.settings));
  return { ...mergePlayer({ ...now, settingsChanged }, merged), settingsChanged };
}

/** Whether two sides hold the same progress. */
export function samePlayer(a: PlayerData, b: PlayerData): boolean {
  const table = (t: ScoreEntry[]) => writeTable(mergeScores(t, []));
  return table(a.scores) === table(b.scores) && table(a.metalScores) === table(b.metalScores)
    && a.deepest === b.deepest && sameSettings(a.settings, b.settings);
}

/** Each table is one line of text, because the database rules can only afford to check a full one that way. */
const writeTable = (t: readonly ScoreEntry[]) => t.map((e) => `${e.name}|${e.score}|${e.players}`).join(',');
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
});

/** Turns an account document into player data, ignoring anything malformed. */
export function fromAccount(doc: Record<string, unknown>): PlayerData {
  return {
    scores: readTable(doc.scores),
    metalScores: readTable(doc.metalScores),
    deepest: wholeNumber(doc.deepest, MAX_DEEPEST),
    settings: syncedPart(parseSettings(JSON.stringify(doc.settings ?? {}))),
    settingsChanged: false,
  };
}

const wholeNumber = (v: unknown, max: number) => (typeof v === 'number' && Number.isInteger(v) ? Math.max(0, Math.min(max, v)) : 0);

/** Progress saved on this browser for a player, or for guests when `who` is null. */
export function readLocal(who: string | null): PlayerData {
  return {
    scores: parseScores(readSaved('scores', who)),
    metalScores: parseScores(readSaved('scores.metal', who)),
    deepest: parseDeepest(readSaved('deepest', who), MAX_DEEPEST),
    settings: syncedPart(parseSettings(readSaved('settings', who))),
    settingsChanged: who !== null && readSaved('settingsChanged', who) === '1',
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
  ].every(Boolean);
  if (d.settingsChanged) writeSaved('settingsChanged', '1', who);
  else removeSaved('settingsChanged', who);
  reloadSettings();
  return ok;
}

export const shaftName = (deepest: number): string => LEVELS[Math.min(deepest, LEVELS.length - 1)]!.name;
