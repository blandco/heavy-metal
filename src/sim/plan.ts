import { BOSSES, type BossId } from './bosses';
import { isChallenge, type ChallengeKind } from './challenges';
import { BEHAVIORS } from './enemies';
import type { LevelData, LevelPlan } from './level';

/** Checks the names a level uses, so a typo fails at once and says what is wrong. */
export function planLevel(data: LevelData): LevelPlan {
  const boss = data.boss ?? 'dredger';
  if (!(boss in BOSSES)) throw new Error(`${data.name}: no boss called "${boss}"`);
  const pads: Record<string, ChallengeKind> = {};
  for (const [digit, kind] of Object.entries(data.pads ?? { 1: 'shatter', 2: 'nest', 3: 'flood', 4: 'cart' })) {
    if (!isChallenge(kind)) throw new Error(`${data.name}: no challenge called "${kind}"`);
    pads[digit] = kind;
  }
  for (const digit of new Set(data.rows.join('').match(/[1-4]/g))) {
    if (!pads[digit]) throw new Error(`${data.name}: pad ${digit} is on the map but not in "pads"`);
  }
  for (const { kind } of data.waves) if (!(kind in BEHAVIORS)) throw new Error(`${data.name}: no enemy called "${kind}"`);
  return { boss: boss as BossId, pads };
}
