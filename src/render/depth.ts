/** Draw order, low to high. Enemy bullets live in the HUD scene, above every effect. */
export const DEPTH = {
  floor: 0,
  decal: 2,
  water: 4,
  /** Faint, on top of the water. */
  reflection: 5,
  wall: 6,
  pad: 8,
  groundFx: 9,
  debris: 10,
  /** Actors sort by y within this band. */
  actors: 20,
  projectiles: 40,
  effects: 45,
  glow: 50,
  shafts: 55,
  dust: 60,
  foreground: 70,
} as const;

/** Projectiles are drawn this far above their ground position, at chest height. */
export const LIFT = 9;

export const actorDepth = (y: number, camY: number) => DEPTH.actors + (y - camY + 64) / 100;
