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

/** Spots to visit one after another, each a real run from the last but never an unfair one. */
export function trail(pad: Pad, world: World, count: number, [shortest, longest]: [number, number], spacing = 60): { x: number; y: number }[] {
  const spots = world.openSpots(pad, 16, spacing, 90);
  const route: { x: number; y: number }[] = [];
  let from: { x: number; y: number } = pad;
  for (let i = 0; i < count && spots.length > 0; i++) {
    const at = spots.findIndex((s) => {
      const leg = Math.hypot(s.x - from.x, s.y - from.y);
      return leg > shortest && leg < longest;
    });
    from = spots.splice(Math.max(0, at), 1)[0]!;
    route.push(from);
  }
  return route;
}

export function countLeft(world: World): number {
  let n = 0;
  for (let i = 0; i < world.enemies.count; i++) if (world.enemies.items[i]!.challenge) n++;
  return n;
}

export const left = (c: Challenges) => ({ text: `${c.remaining} LEFT` });
