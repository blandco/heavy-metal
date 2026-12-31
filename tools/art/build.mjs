// Prototype art. Final art replaces these atlases and keeps the frame names.
import { fileURLToPath } from 'node:url';
import { DIRS, Sprite, circle, ellipse, hex, rect, writeAtlas } from './lib.mjs';

const OUT = fileURLToPath(new URL('../../public/atlases', import.meta.url));
const C = {
  ink: '#0b1a24', saltLight: '#eef3ee', salt: '#d5dfdc', saltShade: '#b7c7c7', saltDark: '#90a6ab',
  tealDeep: '#0c3a46', teal: '#17606c', tealLight: '#2f8f95',
  orange: '#ff7a1a', orangeDark: '#b84a0c', orangeLight: '#ffb057',
  steel: '#6c7f88', steelDark: '#3d4e58', steelLight: '#a9bac0',
  lamp: '#fff3b8', white: '#ffffff', brass: '#d9a441',
};
const WALK_FRAMES = 6;

const heroes = {};
DIRS.forEach((dir, d) => {
  const a = (d * Math.PI) / 4;

  const legs = (swing) =>
    new Sprite(48, 48)
      .paint(ellipse(swing, -7, 8, 5), C.steelDark, a)
      .paint(ellipse(-swing, 7, 8, 5), C.steelDark, a)
      .paint(ellipse(swing + 4, -7, 3, 4), C.steel, a)
      .paint(ellipse(-swing + 4, 7, 3, 4), C.steel, a)
      .outline(C.ink);
  heroes[`hero1_legs_idle_${dir}_0`] = legs(0);
  for (let f = 0; f < WALK_FRAMES; f++) {
    heroes[`hero1_legs_walk_${dir}_${f}`] = legs(Math.sin((f / WALK_FRAMES) * Math.PI * 2) * 8);
  }

  heroes[`hero1_torso_${dir}`] = new Sprite(48, 48)
    // Air tanks on the back.
    .paint(rect(-18, -8, -9, -1), C.tealLight, a)
    .paint(rect(-18, 1, -9, 8), C.teal, a)
    // Shoulders, then arms reaching to the gun.
    .paint(ellipse(-2, 0, 11, 17), C.orangeDark, a)
    .paint(ellipse(-1, 0, 9, 15), C.orange, a)
    .paint(ellipse(6, 11, 8, 4), C.orange, a)
    .paint(ellipse(8, -7, 8, 3.5), C.orange, a)
    // Gun, on the right-hand side.
    .paint(rect(3, 3, 22, 9), C.steelDark, a)
    .paint(rect(5, 4, 21, 6), C.steelLight, a)
    .paint(rect(19, 2, 22, 10), C.steel, a)
    // Helmet with visor and lamp.
    .paint(circle(-1, 0, 9), C.saltDark, a)
    .paint(circle(-1, 0, 7.5), C.salt, a)
    .paint(ellipse(4, 0, 3, 6), C.tealDeep, a)
    .paint(circle(7, 0, 2.2), C.lamp, a)
    .outline(C.ink);
});
heroes.hero1_shadow = new Sprite(40, 40).paint(ellipse(0, 0, 18, 16), C.ink);

const fx = {};
DIRS.forEach((dir, d) => {
  const a = (d * Math.PI) / 4;
  fx[`bullet_rivet_${dir}`] = new Sprite(16, 16)
    .paint(ellipse(0, 0, 6, 2.6), C.orange, a)
    .paint(ellipse(1, 0, 4, 1.4), C.lamp, a)
    .outline(C.ink);
  for (let f = 0; f < 2; f++) {
    const k = f === 0 ? 1 : 0.65;
    fx[`muzzle_${dir}_${f}`] = new Sprite(32, 32)
      .paint(ellipse(5 * k, 0, 9 * k, 4 * k), C.orange, a)
      .paint(ellipse(2, 0, 3 * k, 8 * k), C.orange, a)
      .paint(ellipse(4 * k, 0, 6 * k, 2.4 * k), C.lamp, a);
  }
});
fx.spark = new Sprite(2, 2).paint(() => true, C.orange);
fx.salt = new Sprite(2, 2).paint(() => true, C.saltDark);
fx.casing_0 = new Sprite(5, 5).paint(rect(-2, -1, 2, 1), C.brass);
fx.casing_1 = new Sprite(5, 5).paint(rect(-1, -2, 1, 2), C.brass);
fx.reticle = new Sprite(13, 13)
  .paint((x, y) => (Math.abs(x) < 1 || Math.abs(y) < 1) && Math.hypot(x, y) > 2.5 && Math.hypot(x, y) < 6, C.orange)
  .outline(C.ink);

const world = {};
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (let v = 0; v < 4; v++) {
  const s = new Sprite(32, 32).paint(() => true, C.salt);
  for (let i = 0; i < 9; i++) {
    const x = Math.floor(rnd() * 30);
    const y = Math.floor(rnd() * 31);
    s.set(x, y, hex(C.saltShade));
    s.set(x + 1, y, hex(C.saltShade));
    s.set(x, y + 1, hex(C.saltLight));
  }
  // A faint seam along two edges marks out the grid, so movement reads clearly.
  for (let i = 0; i < 32; i++) {
    s.set(i, 31, hex(C.saltShade));
    s.set(31, i, hex(C.saltShade));
  }
  world[`floor_salt_${v}`] = s;
}
world.wall_rock = new Sprite(16, 16)
  .paint(() => true, C.teal)
  .paint(rect(-8, -8, 8, -6), C.tealLight)
  .paint(rect(-8, 5, 8, 8), C.tealDeep)
  .paint(rect(6, -8, 8, 8), C.tealDeep);

writeAtlas(OUT, 'heroes', heroes);
writeAtlas(OUT, 'fx', fx, 256);
writeAtlas(OUT, 'world', world, 256);
