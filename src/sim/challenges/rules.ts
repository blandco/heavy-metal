import type { World } from '../world';
import type { Challenges, Pad } from './index';

export type Outcome = 'won' | 'lost' | null;

/**
 * One kind of challenge. Add a kind with a title, module and time in
 * challenges.json, rules in this folder and a pad icon in the art tools.
 */
export interface ChallengeRules {
  start(c: Challenges, pad: Pad, world: World): void;
  /** Runs each tick. c.ticksLeft has already counted down. */
  step(c: Challenges, pad: Pad, world: World): Outcome;
  /** The line under the title. Urgent lines are drawn in red. */
  status?(c: Challenges): { text: string; urgent?: boolean };
}

export function countLeft(world: World): number {
  let n = 0;
  for (let i = 0; i < world.enemies.count; i++) if (world.enemies.items[i]!.challenge) n++;
  return n;
}

export const left = (c: Challenges) => ({ text: `${c.remaining} LEFT` });
