import data from './data/trophies.json';
import { beatenBosses } from './levels';
import { joinNames, readNames } from './names';
import { settings, type AvatarId } from './settings';
import { currentOwner } from './storage';

/** What beating a boss earns. Looks only: it never changes how the game plays. */
export interface Trophy {
  boss: string;
  /** The boss as it reads in a sentence. */
  from: string;
  name: string;
  /** Where it is worn. One trophy shows in each spot. */
  spot: string;
}

/** In the order the shafts are played. See LEVELS.md for how to add one. */
export const TROPHIES: readonly Trophy[] = data.trophies;
export const AVATAR_NAMES: Record<AvatarId, string> = { diver: 'Diver', welder: 'Welder', prospector: 'Prospector' };
/** What a spot shows when no trophy is worn there. */
const PLAIN: Readonly<Record<string, string>> = data.plain;

export const trophyOf = (boss: string | undefined): Trophy | undefined => TROPHIES.find((t) => t.boss === boss);

/** Trophies go on by themselves when won, so only the ones taken off are saved. In a shared spot, the latest shows. */
export function wornTrophies(beaten: readonly string[], unworn: readonly string[], all = TROPHIES): Trophy[] {
  const on = all.filter((t) => beaten.includes(t.boss) && !unworn.includes(t.boss));
  return on.filter((t, i) => !on.slice(i + 1).some((later) => later.spot === t.spot));
}

/** Puts a trophy on in place of whatever shares its spot, or takes it off and leaves the spot empty. Returns what is now off. */
export function toggleTrophy(boss: string, beaten: readonly string[], unworn: readonly string[], all = TROPHIES): string[] {
  const worn = wornTrophies(beaten, unworn, all).some((t) => t.boss === boss);
  const spot = all.find((t) => t.boss === boss)?.spot;
  const rivals = all.filter((t) => t.spot === spot && beaten.includes(t.boss)).map((t) => t.boss);
  const off = new Set([...unworn, ...rivals]);
  if (!worn) off.delete(boss);
  return [...off];
}

/** The pieces in public/atlases/avatars that make up a look. */
export function outfitParts(avatar: AvatarId, worn: readonly Trophy[]): string[] {
  const plain = Object.entries(PLAIN).filter(([spot]) => !worn.some((t) => t.spot === spot)).map(([, part]) => part);
  return [avatar, ...plain, ...worn.map((t) => t.boss)];
}

export const unwornNow = (): string[] => readNames(settings.unworn);
export const saveUnworn = (names: string[]): void => void (settings.unworn = joinNames(names));
export const avatarNow = (): AvatarId => settings.avatar ?? 'diver';
export const wornNow = (): Trophy[] => wornTrophies(beatenBosses(), unwornNow());

/** What player 1 should look like, or null for a guest, who plays as the standard diver. */
export const outfitNow = (): string[] | null => (currentOwner() === null ? null : outfitParts(avatarNow(), wornNow()));
