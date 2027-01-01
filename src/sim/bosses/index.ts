import type { Boss } from './boss';
import { BlindAuger } from './blind-auger';
import { Dredger } from './dredger';
import { Foreman } from './foreman';
import { FoundryHeart } from './foundry-heart';

/** Every boss a level can name in its "boss" field. */
export const BOSSES = {
  dredger: (hpScale: number): Boss => new Dredger(hpScale),
  foundryHeart: (hpScale: number): Boss => new FoundryHeart(hpScale),
  blindAuger: (hpScale: number): Boss => new BlindAuger(hpScale),
  foreman: (hpScale: number): Boss => new Foreman(hpScale),
};
export type BossId = keyof typeof BOSSES;
export type { Boss };
