/** Draw order, low to high. Enemy bullets will sit above every effect. */
export const DEPTH = {
  floor: 0,
  wall: 5,
  debris: 10,
  shadow: 18,
  legs: 20,
  torso: 21,
  sparks: 40,
  muzzle: 41,
  playerBullets: 45,
  enemyBullets: 80,
  reticle: 85,
  debug: 100,
} as const;
