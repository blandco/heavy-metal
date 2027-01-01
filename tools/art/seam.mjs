import { DIRS } from './lib.mjs';
import { addModel, ball, box, newSet, ring, rod, tube } from './sdf.mjs';
import { addBelts, addRails, addWalls, cracks, noise, slice, surface } from './terrain.mjs';

// Everything first met in Shaft Three: its tileset, machines, challenge props and boss.
const yawOf = (i) => (i * Math.PI) / 4;
const TILE_PROP = { w: 40, h: 56, ox: 20, oy: 34 };

function floors(set) {
  const S = 256;
  // Broken coal with a greasy shine on the edges.
  slice(set, 'floor_coal', surface(S, S, 'coal', (x, y) => Math.min(1, cracks(x, y, 32, S, 81) / 5) * 6 + noise(x, y, 8, S, 82) * 3 + noise(x, y, 2, S, 83) * 0.8,
    (x, y) => 0.42 + noise(x, y, 32, S, 84) * 0.34 + noise(x, y, 4, S, 85) * 0.16 - (cracks(x, y, 32, S, 81) < 1.5 ? 0.3 : 0), 0.55), 8);
  // Old haulage boards laid over the seam.
  const plank = (x, y) => ({ gap: Math.min(y % 16, 15 - (y % 16)), end: (x + Math.floor(y / 16) * 37) % 64 });
  slice(set, 'floor_boards', surface(S, S, 'wood', (x, y) => Math.min(2, plank(x, y).gap) * 1.8 + Math.sin(y * 1.9 + noise(x, y, 32, S, 86) * 9) * 0.5,
    (x, y) => 0.14 + noise(x, y, 64, S, 87) * 0.2 + noise(x, y, 4, S, 88) * 0.12 - (plank(x, y).gap < 1 || plank(x, y).end < 1 ? 0.3 : 0), 0.45), 8);
  // Smooth blue shale in the deepest part.
  slice(set, 'floor_shale', surface(S, S, 'shale', (x, y) => Math.min(1, cracks(x, y, 64, S, 89) / 4) * 4 + Math.sin(y * 0.35 + noise(x, y, 32, S, 90) * 6) * 1.1,
    (x, y) => 0.34 + noise(x, y, 64, S, 91) * 0.26 + noise(x, y, 8, S, 92) * 0.14 - (cracks(x, y, 64, S, 89) < 1.4 ? 0.28 : 0), 0.5), 8);
}

/** Long folded legs under a low shell: built to wait. */
function lurker(phase) {
  const shapes = [
    ball('coal', -3, 0, 12, 12, 8.5, 6), ball('shale', -7, 0, 15, 8, 6.5, 4.4), box('steel', 7, 0, 12, 4, 5, 3.2, 1.4),
    ball('lamp', 11, -3, 13.4, 1.7), ball('lamp', 11, 3, 13.4, 1.7), ball('lamp', 9.4, 0, 16, 1.2),
    // Jaws.
    rod('steel', [10, 4, 9], [18, 2, 7], 1.8, 0.8), rod('steel', [10, -4, 9], [18, -2, 7], 1.8, 0.8),
  ];
  for (const s of [-1, 1]) [-9, -1, 6].forEach((x, i) => {
    const a = phase + i * 2.1 + (s > 0 ? Math.PI : 0);
    const [swing, lift] = [Math.sin(a) * 4, Math.max(0, Math.cos(a)) * 4];
    const knee = [x + swing * 0.5, s * 15, 19 + lift * 0.5];
    shapes.push(rod('steel', [x, s * 6, 12], knee, 1.9), rod('coal', knee, [x + swing + (i - 1) * 4, s * 20, 1.6 + lift], 1.9, 0.9));
  });
  return shapes;
}

/** A hand-sized drone: two blurred rotors and a stinger. */
function flitter(f) {
  const a = (f / 4) * Math.PI;
  return [
    ball('rust', 0, 0, 10, 6, 4.4, 4), box('dark', -5, 0, 11, 3, 3, 2.4, 1), ball('eye', 5.4, 0, 10.6, 1.9, 2.8, 1.8), rod('brass', [4, 0, 7], [12, 0, 5], 1.5, 0.5),
    ...[-1, 1].flatMap((s) => [rod('steel', [0, s * 3, 12], [-1, s * 9, 14], 1.3), ball('dark', -1, s * 9, 14.6, 1.9),
      rod('steel', [-1 + Math.cos(a) * 7, s * 9 + Math.sin(a) * 7, 16], [-1 - Math.cos(a) * 7, s * 9 - Math.sin(a) * 7, 16], 1)]),
  ];
}

/** A tall hood like a candle snuffer, trailing soot. */
function snuffer(f, aiming) {
  const sway = Math.sin((f / 4) * Math.PI * 2);
  return [
    ...Array.from({ length: 7 }, (_, i) => tube(i % 2 ? 'dark' : 'coal', [sway * (6 - i) * 0.18, 0, 8 + i * 4], [sway * (6 - i) * 0.18, 0, 12.4 + i * 4], 13 - i * 1.55)),
    ring('brass', sway, 0, 9, 13, 1.6), ring('brass', 0, 0, 34, 4, 1.2), rod('steel', [0, 0, 36], [-5, 0, 42], 1.5), ring('steel', -7, 0, 43, 3, 1, 'y'),
    ball(aiming ? 'lamp' : 'violet', 10.5, -4, 20, 2, 2.2, 3), ball(aiming ? 'lamp' : 'violet', 10.5, 4, 20, 2, 2.2, 3),
    ...[0, 1, 2, 3, 4].map((i) => ball('coal', Math.cos(i * 1.26 + f) * 8, Math.sin(i * 1.26 + f) * 8, 5 - (i % 2) * 2, 3.4)),
  ];
}

const hive = (f) => [
  ball('shale', 0, 0, 10, 15, 13, 12), ball('coal', -8, 5, 7, 8, 8, 7), ball('coal', 9, 4, 6, 8, 7, 6), ball('shale', 2, -3, 20, 8, 7, 7),
  ...[[-5, 11.5, 12, 3], [6, 11, 9, 2.6], [1, 8, 21, 2.4], [-11, 9, 5, 2]].map(([x, y, z, r], i) => ball('fungus', x, y, z, r + Math.sin(f * 1.57 + i) * 0.5, 1.8, r)),
];

const lampPost = (lit) => [
  tube('dark', [0, 0, 0], [0, 0, 3], 9), tube('brass', [0, 0, 3], [0, 0, 16], 2.6), ring('brass', 0, 0, 17, 5, 1.5),
  ball(lit ? 'lamp' : 'glass', 0, 0, 23, 6, 6, 7), tube('dark', [0, 0, 29], [0, 0, 32], 5), ring('brass', 0, 0, 35, 2.6, 1, 'y'),
];

/** The mouth: three counter-turning rings of teeth. */
function augerHead(spin, cracked) {
  const shapes = [
    ball('rust', -6, 0, 20, 18, 19, 17), tube('dark', [6, 0, 20], [14, 0, 20], 17), ring('brass', 13, 0, 20, 16, 2.6, 'x'), rod('steel', [14, 0, 20], [32, 0, 20], 12, 1.6),
    // Ear trumpets where eyes should be.
    ...[-1, 1].flatMap((s) => [rod('brass', [-4, s * 9, 33], [3, s * 15, 42], 2, 4.4), ball('dark', 4, s * 15.8, 43, 3.2)]),
  ];
  for (let i = 0; i < 18; i++) {
    const t = i / 18;
    const a = t * Math.PI * 5 + spin * Math.PI;
    const r = 12.4 * (1 - t) + 1.4;
    shapes.push(ball(i % 2 ? 'steel' : 'brass', 14 + t * 17, Math.cos(a) * r, 20 + Math.sin(a) * r, 2.7 - t * 1.2));
  }
  if (cracked) for (const s of [-1, 1]) shapes.push(rod('lamp', [-18, s * 6, 35], [0, s * 12, 34], 1.9), rod('hot', [0, s * 12, 34], [8, s * 17, 27], 1.9));
  else shapes.push(box('steel', -8, 0, 36, 11, 11, 2.6, 1.6), box('orange', -8, 0, 38.4, 3, 9, 1, 0.4), ...[-1, 1].map((s) => box('steel', -6, s * 18, 23, 11, 2.4, 9, 1.4)));
  return shapes;
}

function augerSegment(cracked) {
  const shapes = [
    ball('rust', 0, 0, 16, 14, 16, 14), tube('dark', [-13, 0, 15], [13, 0, 15], 11),
    ...[-1, 1].flatMap((s) => [-7, 7].map((x) => rod('steel', [x, s * 12, 12], [x, s * 20, 2], 2.4, 1.4))),
  ];
  if (cracked) shapes.push(rod('lamp', [-10, -7, 28], [2, -2, 31], 1.8), rod('hot', [2, -2, 31], [9, 8, 27], 1.8), ball('hot', 0, 0, 24, 7, 7, 6));
  else shapes.push(box('steel', 0, 0, 28, 9.5, 11, 3, 1.8), box('orange', 0, 0, 30.6, 2, 9, 1, 0.4), ball('brass', -6, 7, 30.6, 1.5), ball('brass', 6, -7, 30.6, 1.5));
  return shapes;
}

export function buildSeam() {
  const set = newSet();
  floors(set);
  addWalls(set, { top: 'coal', face: 'shale', weak: 'rust', seams: 0.2, rims: ['#07080b', '#6f7495', '#323640'] });
  addRails(set);
  addBelts(set);

  // A pit prop, and clumps of glowing fungus instead of crystal.
  addModel(set, 'pillar_0', [box('coal', 0, 0, 2, 13, 13, 3, 1.4), box('wood', 0, 0, 20, 6, 6, 18, 1), box('wood', 0, 0, 37, 14, 7, 3, 1), rod('wood', [-4, 4, 20], [-12, 6, 35], 2.4), rod('wood', [4, 4, 20], [12, 6, 35], 2.4), ring('steel', 0, 0, 10, 7.4, 1.3)], { ...TILE_PROP, wear: 0.24 });
  const cap = (x, y, h, r) => [rod('suit', [x, y, 0], [x, y, h], r * 0.36), ball('fungus', x, y, h, r, r, r * 0.6)];
  [[...cap(0, 0, 20, 8), ...cap(-8, 4, 11, 6), ...cap(8, 5, 13, 5.4), ...cap(2, 10, 6, 3.6)], [...cap(-5, 0, 23, 7), ...cap(5, 2, 15, 7.4), ...cap(-2, 9, 8, 4.4), ...cap(11, 7, 7, 3.6)], [...cap(4, -2, 25, 7.6), ...cap(-6, 1, 16, 6.6), ...cap(6, 9, 9, 5), ...cap(-10, 9, 6, 3.4)]]
    .forEach((s, i) => addModel(set, `crystal_${i}`, s, { ...TILE_PROP, wear: 0.05 }));

  const small = { w: 64, h: 64, ox: 32, oy: 42, wear: 0.18 };
  DIRS.forEach((dir, d) => {
    const yaw = yawOf(d);
    for (let f = 0; f < 4; f++) {
      addModel(set, `lurker_walk_${dir}_${f}`, lurker((f / 4) * Math.PI * 2), { ...small, yaw });
      addModel(set, `flitter_fly_${dir}_${f}`, flitter(f), { w: 40, h: 40, ox: 20, oy: 26, yaw });
      addModel(set, `snuffer_idle_${dir}_${f}`, snuffer(f, false), { ...small, h: 72, oy: 50, yaw });
    }
    addModel(set, `snuffer_aim_${dir}_0`, snuffer(0, true), { ...small, h: 72, oy: 50, yaw });
  });
  for (let f = 0; f < 4; f++) addModel(set, `hive_${f}`, hive(f), small);
  addModel(set, 'vent_0', [...Array.from({ length: 9 }, (_, i) => box(i % 3 ? 'coal' : 'shale', Math.cos(i * 0.7) * 9, Math.sin(i * 0.7) * 9, 1, 3.6, 2.8, 2.4, 0.8, i * 41)), ball('dark', 0, 0, 0, 7, 7, 1.4), ball('fungus', 0, 0, 1, 3, 3, 1)], { w: 40, h: 40, ox: 20, oy: 22 });
  addModel(set, 'lamp_off_0', lampPost(false), { ...TILE_PROP, oy: 42 });
  addModel(set, 'lamp_on_0', lampPost(true), { ...TILE_PROP, oy: 42 });
  ['ember', 'aqua', 'violet', 'fungus'].forEach((mat, i) => {
    const base = [box('steel', 0, 0, 1.6, 15, 15, 2, 1), box('dark', 0, 0, 3, 12.4, 12.4, 1, 0.6)];
    const marks = [[[0, 0]], [[-5, 0], [5, 0]], [[-5, 4], [5, 4], [0, -5]], [[-5, -5], [5, -5], [-5, 5], [5, 5]]][i];
    const flat = { w: 44, h: 44, ox: 22, oy: 24 };
    addModel(set, `plate_${i}_off`, [...base, ...marks.map(([x, y]) => box(mat, x, y, 4.4, 2.2, 2.2, 0.8, 0.4))], flat);
    addModel(set, `plate_${i}_on`, [...base, box(mat, 0, 0, 4, 11.4, 11.4, 1.4, 0.8), ...marks.map(([x, y]) => box('dark', x, y, 5.8, 2.2, 2.2, 0.6, 0.4))], flat);
  });
  addModel(set, 'lantern_0', [ball('lamp', 0, 0, 20, 7), box('dark', 0, 0, 32, 7, 7, 2, 1), box('dark', 0, 0, 9, 7, 7, 2, 1), ...[[-6, -6], [6, -6], [-6, 6], [6, 6]].map(([x, y]) => rod('brass', [x, y, 9], [x, y, 32], 1.3)), ring('brass', 0, 0, 38, 4, 1.3, 'y'), tube('steel', [-13, 0, 33], [13, 0, 33], 1.6), ...[-1, 1].map((s) => ball('teal', s * 13, 0, 34, 4, 4, 3))], { w: 48, h: 64, ox: 24, oy: 48 });

  const big = { w: 96, h: 96, ox: 48, oy: 60, wear: 0.18 };
  for (let d = 0; d < 16; d++) {
    const yaw = (d * Math.PI) / 8;
    for (const [look, cracked] of [['plated', false], ['cracked', true]]) {
      for (let f = 0; f < 2; f++) addModel(set, `auger_head_${look}_${d}_${f}`, augerHead(f / 2, cracked), { ...big, yaw });
      // The same seen from either end.
      if (d < 8) addModel(set, `auger_body_${look}_${d}`, augerSegment(cracked), { ...big, yaw });
    }
  }
  return set;
}
