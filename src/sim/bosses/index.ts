import type { Boss } from './boss';
import { Dredger } from './dredger';

/** Every boss a level can name in its "boss" field. */
export const BOSSES = {
  dredger: (hpScale: number): Boss => new Dredger(hpScale),
};
export type BossId = keyof typeof BOSSES;
export type { Boss };
