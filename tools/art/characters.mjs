import { DIRS } from './lib.mjs';
import { addModel, ball, box, newSet, ring, rod, tube } from './sdf.mjs';

export const WALK_FRAMES = 8;
export const GUNS = ['rivet', 'cutter', 'heavyMetal'];
export const HERO = { w: 64, h: 64, ox: 32, oy: 42 };
export const yawOf = (i) => (i * Math.PI) / 4;

/** Where each foot is in a stride, so anything worn on one can follow it. */
export const heroFeet = (phase, moving) => [-1, 1].map((side) => {
  const a = phase + (side > 0 ? Math.PI : 0);
  return { side, y: side * 6, swing: moving ? Math.sin(a) * 8 : side * 1.5, lift: moving ? Math.max(0, Math.cos(a)) * 5 : 0 };
});

export function heroLegs(suit, phase, moving) {
  const shapes = [ball('dark', 0, 0, 13, 6, 8, 5)];
  for (const { side, y, swing, lift } of heroFeet(phase, moving)) {
    shapes.push(
      rod(suit, [0, side * 5, 13], [swing * 0.6 + 1.5, y, 7 + lift * 0.6], 4.4, 4.2),
      rod(suit, [swing * 0.6 + 1.5, y, 7 + lift * 0.6], [swing, y, 4 + lift], 4.2, 4.4),
      ball('steel', swing + 1.5, y, 3 + lift, 6.2, 4.8, 3.2),
      ring('brass', swing, y, 7 + lift, 3.7, 1.2),
    );
  }
  return shapes;
}

/** The parts of a diver above the legs. They are kept apart so avatars can swap them. */
export const heroBody = (suit, trim) => [
  ball(suit, 0, 0, 20, 8.5, 12, 9.5),
  box(trim, 1, 0, 14, 7.5, 10, 1.8, 1.4),
  // Shoulders and collar.
  ball(trim, 0, -12, 24, 5.8), ball(trim, 0, 12, 24, 5.8),
  ring('brass', 1, 0, 27, 6.8, 2),
  // Arms.
  rod(suit, [1, 12, 23], [6, 12, 17], 4.1), rod(suit, [6, 12, 17], [12, 9, 18], 3.7), ball('dark', 12.5, 8.5, 18, 3.6),
  rod(suit, [1, -12, 23], [8, -9, 17], 4.1), rod(suit, [8, -9, 17], [15, 3, 17], 3.6), ball('dark', 15.5, 4, 17, 3.4),
];
/** Air tanks and hose. */
export const heroTanks = (mat) => [
  rod(mat, [-10, -5, 13], [-10, -5, 27], 4.3), rod(mat, [-10, 5, 13], [-10, 5, 27], 4.3),
  ball('brass', -10, -5, 31.5, 2), ball('brass', -10, 5, 31.5, 2),
  rod('dark', [-9, 0, 28], [-4, 5, 34], 1.5),
];
export const heroHelmet = (mat) => [
  ball(mat, 1, 0, 33, 8.6, 8.6, 8.2),
  ball('glass', 5, 0, 33, 6, 6.6, 5.4),
  ring('brass', 7.6, 0, 33, 5.6, 1.1, 'x'),
];
export const heroLamp = () => [box('dark', 3, 0, 41, 3.4, 3.4, 1.8), ball('lamp', 7, 0, 41, 3.5)];
export function heroGun(gun) {
  const shapes = [];
  if (gun === 'rivet') {
    shapes.push(
      box('steel', 12, 7, 19, 8, 2.8, 3), tube('dark', [18, 7, 19.5], [27, 7, 19.5], 2),
      tube('steel', [24.5, 7, 19.5], [28, 7, 19.5], 2.9), box('orange', 9, 7, 23, 3.4, 2, 1.8), ring('brass', 14, 7, 19, 3.4, 1, 'x'));
  } else if (gun === 'cutter') {
    shapes.push(
      box('teal', 11, 7, 19, 7, 3.2, 3.4), rod('teal', [8, 7, 24], [14, 7, 24], 2.7),
      tube('steel', [18, 7, 19.5], [23, 7, 19.5], 2.8), box('brass', 25, 7, 19.5, 1.8, 5.4, 2), tube('crystal', [26, 3, 19.5], [27.4, 3, 19.5], 1.3),
      tube('crystal', [26, 11, 19.5], [27.4, 11, 19.5], 1.3));
  } else {
    // The rebuilt mining cannon: coil, lens, piston and core along one barrel.
    shapes.push(
      box('steel', 9, 7, 20, 9, 5.4, 5.6), tube('dark', [16, 7, 20], [31, 7, 20], 5),
      ring('brass', 19, 7, 20, 5.4, 1.6, 'x'), ring('orange', 23, 7, 20, 5.4, 1.6, 'x'), ring('brass', 27, 7, 20, 5.4, 1.6, 'x'),
      tube('hot', [30.4, 7, 20], [31.6, 7, 20], 3.9), ball('hot', 7, 7, 26, 3.4), rod('steel', [0, 11.5, 22], [14, 11.5, 22], 1.7));
  }
  return shapes;
}
const heroTorso = (suit, trim, helmet, gun) => [...heroBody(suit, trim), ...heroTanks('teal'), ...heroHelmet(helmet), ...heroLamp(), ...heroGun(gun)];

/** Collapsed diver, shown between death and respawn. */
export const heroDown = (suit, head) => [
  rod(suit, [-10, 0, 7], [6, 0, 7], 9), ...head, ring('brass', 7, 0, 7, 7, 1.8, 'x'),
  rod(suit, [-14, -5, 5], [-25, -9, 4], 4.4), rod(suit, [-14, 5, 5], [-24, 11, 4], 4.4), ball('steel', -26, -9, 4, 4.8), ball('steel', -25, 11, 4, 4.8),
  rod(suit, [2, 9, 6], [9, 18, 4], 3.8), rod(suit, [2, -9, 6], [-5, -17, 4], 3.8), box('steel', 14, 15, 3, 8, 2.4, 2.4, 0.8, 24),
];
export const DOWN_YAW = 0.35;

export function buildHeroes() {
  const set = newSet();
  for (const [hero, suit, trim, helmet] of [['hero1', 'orange', 'dark', 'brass'], ['hero2', 'suit', 'teal', 'steel']]) {
    DIRS.forEach((dir, d) => {
      const opts = { ...HERO, yaw: yawOf(d) };
      addModel(set, `${hero}_legs_idle_${dir}_0`, heroLegs(suit, 0, false), opts);
      for (let f = 0; f < WALK_FRAMES; f++) {
        addModel(set, `${hero}_legs_walk_${dir}_${f}`, heroLegs(suit, (f / WALK_FRAMES) * Math.PI * 2, true), opts);
      }
      for (const gun of GUNS) addModel(set, `${hero}_torso_${gun}_${dir}`, heroTorso(suit, trim, helmet, gun), opts);
    });
    addModel(set, `${hero}_down_0`, heroDown(suit, [ball(helmet, 14, 1, 8, 8), ball('glass', 15, 2, 12, 5.5)]), { ...HERO, yaw: DOWN_YAW });
  }
  return set;
}

function walker(phase) {
  const shapes = [
    box('rust', 0, 0, 17, 10, 9, 5.5, 2.4), box('steel', -1, 0, 23, 7, 6.5, 1.8, 1),
    box('dark', 9, 0, 17, 2.4, 6.6, 3.8, 1), ball('eye', 11, 0, 17.5, 1.8, 3.6, 2),
    tube('dark', [6, 0, 11], [17, 0, 11], 2.1), tube('steel', [14, 0, 11], [18, 0, 11], 2.9),
    rod('steel', [-6, 5, 24], [-8, 5, 32], 0.9), ball('hot', -8, 5, 33, 1.5),
    box('orange', -10, 0, 17, 1.6, 6, 3), rod('dark', [-7, -5, 22], [-10, -5, 27], 1.9),
  ];
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      // Diagonal pairs step together, like a trotting animal.
      const a = phase + (sx * sy > 0 ? 0 : Math.PI);
      const swing = Math.sin(a) * 4;
      const lift = Math.max(0, Math.cos(a)) * 4.5;
      const knee = [sx * 12 + swing * 0.5, sy * 14, 18 + lift * 0.5];
      const foot = [sx * 14 + swing, sy * 17, 2 + lift];
      shapes.push(rod('steel', [sx * 7, sy * 8, 16], knee, 2.3), rod('rust', knee, foot, 2.5, 1.7), ball('dark', foot[0], foot[1], foot[2], 3.1, 3.1, 2.1));
    }
  }
  return shapes;
}

const turretBase = [
  tube('dark', [0, 0, 0], [0, 0, 5], 16), tube('rust', [0, 0, 4], [0, 0, 10], 12.5), ring('steel', 0, 0, 6, 14.6, 1.6),
  ...[0, 1, 2, 3, 4, 5].map((i) => ball('brass', Math.cos((i * Math.PI) / 3 + 0.3) * 14.6, Math.sin((i * Math.PI) / 3 + 0.3) * 14.6, 7.4, 1.6)),
];
const turretHead = [
  ball('rust', 0, 0, 16, 10.5, 10.5, 8.5), box('steel', -7, 0, 18, 4, 7, 5, 1.6),
  tube('dark', [6, -4, 16], [23, -4, 16], 2.6), tube('dark', [6, 4, 16], [23, 4, 16], 2.6),
  tube('steel', [19, -4, 16], [24, -4, 16], 3.3), tube('steel', [19, 4, 16], [24, 4, 16], 3.3),
  box('orange', 2, 0, 24, 4, 2.2, 1.4), ball('eye', 9.4, 0, 19.5, 2.2, 3, 2.2),
];

/** Drill rising out of the ground; height 0..1, spin in turns. */
function drill(height, spin) {
  const z = -34 + height * 34;
  const shapes = [
    tube('rust', [0, 0, z], [0, 0, z + 14], 13), ring('orange', 0, 0, z + 12, 13, 1.8), ring('steel', 0, 0, z + 4, 13.4, 1.8),
    rod('steel', [0, 0, z + 15], [0, 0, z + 42], 11, 1.2),
    ball('eye', 9.5, 9.5, z + 8, 2.6), ball('eye', -9.5, 9.5, z + 8, 2.6),
  ];
  for (let i = 0; i < 26; i++) {
    const t = i / 26;
    const a = t * Math.PI * 5 + spin * Math.PI * 2;
    const r = 11.4 * (1 - t) + 1;
    shapes.push(ball(i % 2 ? 'brass' : 'dark', Math.cos(a) * r, Math.sin(a) * r, z + 16 + t * 26, 2.1 - t));
  }
  // Broken ground around the hole hides the cut-off body.
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const k = 1 + ((i * 7) % 5) * 0.09;
    shapes.push(box(i % 3 ? 'salt' : 'rock', Math.cos(a) * 17 * k, Math.sin(a) * 17 * k, 1.5, 4.2, 3.4, 3.4, 1, i * 41, 20));
  }
  return shapes;
}

function mound(frame) {
  const shapes = [ball('salt', 0, 0, -4, 15, 15, 9)];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + frame * 0.35;
    const r = 6 + ((i * 5 + frame * 3) % 9);
    shapes.push(box(i % 2 ? 'salt' : 'rock', Math.cos(a) * r, Math.sin(a) * r, 5 - r * 0.25, 2.8, 2.3, 2.3, 0.7, i * 47 + frame * 30, 25));
  }
  return shapes;
}

function cart(spin) {
  const shapes = [
    box('rust', 0, 0, 14, 19, 12, 8, 2.4), box('dark', 0, 0, 21.6, 16, 9.4, 1.4), box('orange', 0, 12, 13, 13, 0.8, 2.4), box('steel', 20, 0, 10, 2, 10, 2),
    ball('crystal', -7, -2, 23, 5.5, 5, 6), ball('crystal', 3, 3, 24, 6.5, 5.4, 6.4), ball('crystal', 10, -3, 22, 4.4), ball('salt', -1, -5, 22, 5),
    ball('lamp', 21, 6, 15, 2.2), ball('lamp', 21, -6, 15, 2.2),
  ];
  for (const x of [-12, 12]) {
    for (const y of [-12, 12]) {
      shapes.push(tube('steel', [x, y - 1.6, 5], [x, y + 1.6, 5], 5));
      const a = spin * Math.PI * 2;
      shapes.push(ball('brass', x + Math.cos(a) * 3, y + Math.sign(y) * 1.8, 5 + Math.sin(a) * 3, 1.2));
    }
  }
  return shapes;
}

/** A low iron tub stacked with blasting charges. */
function powderCart(spin) {
  const shapes = [
    box('dark', 0, 0, 11, 18, 12, 5.5, 2), box('steel', 0, 0, 16, 18.6, 12.6, 1.4, 0.8), box('orange', 0, 12.4, 11, 7, 0.7, 2.6, 0.3), box('orange', 18.4, 0, 11, 0.7, 6, 2.6, 0.3),
    ...[-10, 0, 10].flatMap((x) => [-5, 5].map((y) => rod('orange', [x, y, 15], [x, y, 24], 4))),
    ...[-10, 0, 10].map((x) => ring('steel', x, 5, 20, 4.2, 0.9)),
    ball('hot', 0, 0, 29, 3), rod('brass', [-10, 0, 26], [10, 0, 26], 1.1),
  ];
  for (const x of [-12, 12]) for (const y of [-12, 12]) {
    const a = spin * Math.PI * 2;
    shapes.push(tube('steel', [x, y - 1.6, 5], [x, y + 1.6, 5], 5), ball('brass', x + Math.cos(a) * 3, y + Math.sign(y) * 1.8, 5 + Math.sin(a) * 3, 1.2));
  }
  return shapes;
}

/** The Brine Dredger: tracked hull, armored cab and a spinning bucket wheel on its south face. */
function dredger(spin, enraged) {
  const eye = enraged ? 'hot' : 'eye';
  const shapes = [
    box('rust', 0, -4, 24, 46, 24, 11, 4), box('steel', 0, -8, 36, 33, 17, 4, 2), box('rust', 0, -12, 44, 18, 11, 7, 3),
    box('dark', 0, -1.4, 46, 13, 1.6, 3.6), ball(eye, -7, 0.6, 46, 3.4, 1.8, 2.4), ball(eye, 7, 0.6, 46, 3.4, 1.8, 2.4),
    box('orange', -30, -4, 36, 5, 20, 1.6), box('orange', 30, -4, 36, 5, 20, 1.6),
    tube('dark', [-24, -20, 38], [-24, -20, 58], 4.6), tube('dark', [24, -20, 38], [24, -20, 58], 4.6),
    ring('steel', -24, -20, 57, 4.6, 1.5), ring('steel', 24, -20, 57, 4.6, 1.5),
    ball('lamp', -36, 19, 29, 3.4), ball('lamp', 36, 19, 29, 3.4),
    // Wheel arms.
    box('steel', -31, 27, 18, 3, 13, 4, 1.4), box('steel', 31, 27, 18, 3, 13, 4, 1.4),
    tube('dark', [-29, 36, 16], [29, 36, 16], 9), tube('hot', [-3, 36, 16], [3, 36, 16], 9.6),
  ];
  for (const sx of [-1, 1]) {
    shapes.push(box('dark', sx * 54, -2, 11, 9, 32, 11, 5));
    for (let i = 0; i < 10; i++) {
      const y = -32 + ((i + spin) % 10) * 6.6;
      shapes.push(box('steel', sx * 54, y, 21.6, 9.6, 1.9, 1.4, 0.6));
    }
  }
  for (let ringIndex = -2; ringIndex <= 2; ringIndex++) {
    if (ringIndex === 0) continue;
    for (let i = 0; i < 6; i++) {
      const a = ((i + spin + (ringIndex & 1) * 0.5) / 6) * Math.PI * 2;
      shapes.push(box(i % 2 ? 'brass' : 'rust', ringIndex * 12, 36 + Math.cos(a) * 11, 16 + Math.sin(a) * 11, 4.4, 3.6, 3.6, 1));
    }
  }
  return shapes;
}

export function buildEnemies() {
  const set = newSet();
  const small = { w: 56, h: 56, ox: 28, oy: 36, wear: 0.18 };
  DIRS.forEach((dir, d) => {
    const yaw = yawOf(d);
    for (let f = 0; f < 6; f++) addModel(set, `walker_walk_${dir}_${f}`, walker((f / 6) * Math.PI * 2), { ...small, yaw });
    addModel(set, `turret_idle_${dir}_0`, [...turretBase, ...turretHead], { ...small, yaw });
  });
  const tall = { w: 64, h: 80, ox: 32, oy: 54, wear: 0.18 };
  for (let f = 0; f < 4; f++) {
    addModel(set, `drill_surface_${f}`, drill(1, f / 4), tall);
    addModel(set, `drill_erupt_${f}`, drill((f + 1) / 5, f / 4), tall);
    addModel(set, `drill_mound_${f}`, mound(f), tall);
    for (const [dir, yaw] of [['e', 0], ['w', Math.PI]]) addModel(set, `cart_roll_${dir}_${f}`, cart(f / 4), { w: 64, h: 56, ox: 32, oy: 36, yaw, wear: 0.18 });
    for (const [dir, yaw] of [['e', 0], ['s', Math.PI / 2]]) addModel(set, `powder_roll_${dir}_${f}`, powderCart(f / 4), { w: 64, h: 56, ox: 32, oy: 36, yaw, wear: 0.18 });
    addModel(set, `boss_idle_${f}`, dredger(f / 4, false), { w: 144, h: 128, ox: 72, oy: 74, wear: 0.18 });
    addModel(set, `boss_enraged_${f}`, dredger(f / 4, true), { w: 144, h: 128, ox: 72, oy: 74, wear: 0.18 });
  }
  return set;
}
