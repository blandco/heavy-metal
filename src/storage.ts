/** Who the saved progress on this browser belongs to: a signed-in player's id, or null for guests. */
const OWNER_KEY = 'hb.user';
let owner: string | null = readStorage(OWNER_KEY);
const listeners = new Set<() => void>();

export type SavedName = 'scores' | 'scores.metal' | 'deepest' | 'beaten' | 'settings' | 'settingsChanged' | 'synced' | 'pending';

const keyOf = (name: SavedName, who: string | null) => (who === null ? `hb.${name}` : `hb.u.${who}.${name}`);

export const currentOwner = (): string | null => owner;

export function setOwner(next: string | null): void {
  owner = next;
  if (next === null) removeStorage(OWNER_KEY);
  else writeStorage(OWNER_KEY, next);
}

/** Each player's progress is kept apart, so sharing a computer never mixes accounts. */
export const readSaved = (name: SavedName, who = owner): string | null => readStorage(keyOf(name, who));
export const writeSaved = (name: SavedName, value: string, who = owner): boolean => writeStorage(keyOf(name, who), value);
export const removeSaved = (name: SavedName, who = owner): void => removeStorage(keyOf(name, who));

/** Called after the game saves something, but not when a sync writes. */
export const onProgress = (listener: () => void): void => void listeners.add(listener);
export const progressChanged = (): void => listeners.forEach((l) => l());

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** False if storage is blocked or full; the game still works for this session. */
function writeStorage(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function removeStorage(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Nothing to remove.
  }
}
