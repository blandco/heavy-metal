import type { Boss } from './boss';
import { Dredger } from './dredger';
import { FoundryHeart } from './foundry-heart';

/** Every boss a level can name in its "boss" field. */
export const BOSSES = {
  dredger: (hpScale: number): Boss => new Dredger(hpScale),
  foundryHeart: (hpScale: number): Boss => new FoundryHeart(hpScale),
};
export type BossId = keyof typeof BOSSES;
export type { Boss };
