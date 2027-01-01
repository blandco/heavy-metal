import { DIRS } from './lib.mjs';
import { addModel, ball, box, newSet, ring, rod, tube } from './sdf.mjs';
import { addBelts, addRails, addWalls, cracks, noise, slice, surface } from './terrain.mjs';

// Everything first met in Shaft Four: its tileset, machines, challenge props and the last boss.
const yawOf = (i) => (i * Math.PI) / 4;
const TILE_PROP = { w: 40, h: 56, ox: 20, oy: 34 };
const spike = (mat, x, y, dx, dy, h, r) => rod(mat, [x, y, 0], [x + dx, y + dy, h], r, 0.4);

function floors(set) {
  const S = 256;
  // Ice-clear facets.
  slice(set, 'floor_crystal', surface(S, S, 'ice', (x, y) => Math.min(1, cracks(x, y, 64, S, 101) / 7) * 7 + noise(x, y, 64, S, 102) * 9,
    (x, y) => 0.3 + noise(x, y, 32, S, 103) * 0.3 + (cracks(x, y, 64, S, 101) < 2 ? 0.28 : 0), 0.5), 8);
  // Machined tiles with inlaid lines: somebody tidy lives here.
  const edge = (x, y) => Math.min(x % 64, 63 - (x % 64), y % 64, 63 - (y % 64));
  const inlay = (x, y) => Math.abs(Math.hypot((x % 64) - 31.5, (y % 64) - 31.5) - 20);
  slice(set, 'floor_inlay', surface(S, S, 'night', (x, y) => Math.min(3, edge(x, y)) * 1.5 - (inlay(x, y) < 1.3 ? 1.6 : 0) + noise(x, y, 4, S, 104) * 0.5,
    (x, y) => 0.36 + noise(x, y, 64, S, 105) * 0.22 - (edge(x, y) < 1 ? 0.3 : 0) + (inlay(x, y) < 1.3 ? 0.34 : 0), 0.5), 8);
  // Raw dark rock with veins of light stone.
  slice(set, 'floor_vein', surface(S, S, 'night', (x, y) => noise(x, y, 16, S, 106) * 6 + Math.min(1, cracks(x, y, 32, S, 107) / 4) * 3,
    (x, y) => 0.28 + noise(x, y, 32, S, 108) * 0.26 + (Math.abs(noise(x, y, 64, S, 109) - 0.5) < 0.025 ? 0.5 : 0), 0.5), 8);
}

const beacon = (turned) => [
  ...[0, 1, 2].map((i) => rod('steel', [Math.cos(i * 2.1 + 0.5) * 4, Math.sin(i * 2.1 + 0.5) * 4, 14], [Math.cos(i * 2.1 + 0.5) * 13, Math.sin(i * 2.1 + 0.5) * 13, 1], 2.2, 1.6)),
  tube('dark', [0, 0, 10], [0, 0, 17], 7), ball(turned ? 'lamp' : 'glare', 0, 0, 25, 7.6), ring('steel', 0, 0, 25, 9.4, 1.5), ring('brass', 0, 0, 25, 9.4, 1.4, 'x'), box('dark', 0, 0, 35, 4, 4, 1.8, 0.8),
  box(turned ? 'teal' : 'orange', 0, 7, 13, 4, 1, 1.8, 0.3),
];

/** A slab of polished glass with something small hiding behind it. */
function mirror(f) {
  const bob = Math.sin((f / 4) * Math.PI * 2);
  return [
    ball('steel', -6, 0, 16 + bob, 7.5, 8, 7), ball('eye', -3, 0, 24 + bob, 1.8, 3, 1.6), rod('dark', [-4, 7, 15 + bob], [8, 9, 16 + bob], 2), rod('dark', [-4, -7, 15 + bob], [8, -9, 16 + bob], 2),
    box('suit', 10, 0, 17 + bob, 1.6, 14.5, 14, 1), box('crystal', 11.6, 0, 17 + bob, 0.6, 11.5, 11, 0.4), box('night', 12, -3, 18 + bob, 0.4, 1, 8, 0.2), box('night', 12, 0, 18 + bob, 0.4, 0.6, 8, 0.2),
    ...[[-10, 4], [-10, -4], [-4, 0]].map(([x, y], i) => ball('glare', x, y, 6 + bob * (i % 2 ? 1 : -1), 2, 2, 3)),
  ];
}

/** Round and harmless looking, all arms. */
function mender(f) {
  const a = (f / 4) * Math.PI * 2;
  return [
    ball('teal', 0, 0, 16, 7.5, 7.5, 6.5), box('suit', 0, 0, 22, 5, 5, 1.4, 0.8), box('crystal', 0, 0, 23.4, 3.6, 1.1, 0.7, 0.3), box('crystal', 0, 0, 23.4, 1.1, 3.6, 0.7, 0.3), ball('lamp', 7, 0, 17, 1.8, 3, 2),
    ...[-1, 1].flatMap((s) => [rod('steel', [3, s * 6, 14], [9, s * 11, 18 + Math.sin(a) * 2 * s], 1.5), rod('brass', [9, s * 11, 18 + Math.sin(a) * 2 * s], [16, s * 6, 12 + Math.cos(a) * 2], 1.3, 0.7), ball('glare', 16, s * 6, 12 + Math.cos(a) * 2, 1.5)]),
    ring('dark', 0, 0, 9, 5, 1.4), ball('glare', 0, 0, 7, 3, 3, 2),
  ];
}

const tether = (f) => {
  const a = (f / 4) * (Math.PI / 2);
  return [ball('dark', 0, 0, 12, 6.5, 6.5, 6), ball('glare', 0, 0, 12, 4.4, 4.4, 7.6), ring('steel', 0, 0, 12, 9, 1.6), ...[0, 1, 2, 3].map((i) => ball('rust', Math.cos(a + i * 1.571) * 9.4, Math.sin(a + i * 1.571) * 9.4, 12, 2.6))];
};

/** A standing crystal with a bright arrow on the side the light leaves by. */
const prism = [
  tube('steel', [0, 0, 0], [0, 0, 3], 13), ring('brass', 0, 0, 3, 11.5, 1.3), spike('crystal', -2, 0, 0, 0, 27, 7), spike('crystal', -5, 4, -2, 1, 15, 3.6), spike('crystal', -5, -4, -2, -1, 15, 3.6),
  box('ember', 11, 0, 5, 5, 2, 1.6, 0.4), box('ember', 14, 2.6, 5, 3.6, 1.6, 1.6, 0.4, 135), box('ember', 14, -2.6, 5, 3.6, 1.6, 1.6, 0.4, -135),
];

const receiver = (on) => [
  tube('steel', [0, 0, 0], [0, 0, 4], 12), ring('brass', 0, 0, 14, 11, 2.2, 'y'), ball(on ? 'lamp' : 'glass', 0, 0, 14, 8, 4, 8), box('dark', 0, 0, 27, 4, 3, 2, 0.8), ...[-1, 1].map((s) => rod('steel', [s * 10, 0, 3], [s * 11, 0, 14], 2)),
];

const emitter = [box('dark', -4, 0, 12, 9, 10, 11, 2), tube('steel', [4, 0, 12], [12, 0, 12], 7), tube('glare', [11.4, 0, 12], [12.8, 0, 12], 5), box('orange', -4, 10, 12, 6, 0.8, 3, 0.3)];

/** Four stages of being put back together. */
function wreck(stage) {
  const shapes = [box('dark', 0, 0, 4, 27, 19, 3, 1.6), box('rust', 0, 0, 12, 15, 12, 6, 2.4), ...[-1, 1].map((s) => box('steel', s * 23, 0, 9, 2, 15, 4, 1))];
  if (stage > 0) shapes.push(ball('rust', 0, 0, 21, 12, 11, 8), rod('steel', [-12, 8, 16], [-20, 14, 8], 3));
  if (stage > 1) shapes.push(box('steel', 0, 0, 28, 10, 9, 3, 1.6), rod('steel', [12, 8, 16], [20, 14, 8], 3), tube('dark', [0, 10, 20], [0, 20, 18], 4));
  if (stage > 2) shapes.push(ball('hot', 0, 10, 24, 4, 3, 3), ball('eye', -6, 9, 29, 2.4), ball('eye', 6, 9, 29, 2.4));
  else shapes.push(ball('ember', 0, 8, 15, 2.4, 2, 2));
  return shapes;
}

/** A single great lens in a cage of rings, hung from the roof. */
function overseer(f, shielded) {
  const a = (f / 4) * (Math.PI / 3);
  const shapes = [
    ball('suit', 0, 0, 32, 23, 21, 21), ball('night', 0, 12, 30, 15, 11, 14), ball('glare', 0, 19, 29, 9, 6, 9), ball('violet', 0, 24, 29, 4, 2.4, 4),
    ring('steel', 0, 0, 32, 28, 3.4), ring('brass', 0, 0, 32, 33, 2), tube('dark', [0, -6, 50], [0, -10, 74], 8), ring('steel', 0, -7, 56, 8, 2.4),
    ...[-1, 1].flatMap((s) => [rod('steel', [s * 24, 0, 34], [s * 42, 6, 24], 4, 3), ball('dark', s * 43, 6, 23, 6), tube('steel', [s * 43, 8, 22], [s * 43, 18, 17], 4), ball('eye', s * 43, 19, 16.6, 2.8)]),
    ...Array.from({ length: 6 }, (_, i) => ball('violet', Math.cos(a + i * 1.047) * 33, Math.sin(a + i * 1.047) * 33, 32, 3)),
  ];
  // The shield: a cage of light in front of everything.
  if (shielded) for (const z of [12, 26, 40, 52]) shapes.push(ring('glare', 0, 2, z, 39 - Math.abs(z - 32) * 0.45, 1.5));
  return shapes;
}

/** The same lens, wearing the Dredger's wheel, the Crucible's furnace and the Auger's teeth. */
function salvage(f, enraged) {
  const spin = f / 4;
  const shapes = [
    box('rust', 0, -2, 20, 44, 22, 10, 4), tube('iron', [0, -6, 28], [0, -6, 46], 21), ring('rust', 0, -6, 46, 21, 3), ball('hot', 0, -6, 46, 18, 18, 5),
    ball('suit', 0, 12, 40, 12, 9, 11), ball('glare', 0, 19, 39, 7, 4, 7), ball(enraged ? 'hot' : 'violet', 0, 22.4, 39, 3.4, 2, 3.4),
    // The Dredger's bucket wheel, low in front.
    tube('dark', [-27, 30, 14], [27, 30, 14], 8), box('steel', -30, 22, 16, 3, 11, 4, 1.4), box('steel', 30, 22, 16, 3, 11, 4, 1.4), tube('hot', [-3, 30, 14], [3, 30, 14], 8.6),
    // The Auger on one shoulder, a stack on the other.
    ball('rust', -48, 0, 32, 11, 12, 11), ring('brass', -48, 9, 29, 10, 2, 'y'), rod('steel', [-48, 10, 28], [-48, 27, 22], 8.4, 1.4),
    box('steel', 48, -2, 28, 9, 14, 12, 3), tube('dark', [48, -8, 38], [48, -10, 60], 6), ring('steel', 48, -10, 58, 6, 1.8), ball('ember', 48, 12, 30, 4, 2, 4),
  ];
  for (let i = 0; i < 10; i++) {
    const t = i / 10;
    const a = t * Math.PI * 4 + spin * Math.PI * 2;
    shapes.push(ball(i % 2 ? 'brass' : 'dark', -48 + Math.cos(a) * 8 * (1 - t), 11 + t * 14, 28 - t * 5 + Math.sin(a) * 8 * (1 - t), 2));
  }
  for (const x of [-20, -10, 10, 20]) for (let i = 0; i < 6; i++) {
    const a = ((i + spin + (x % 20 ? 0.5 : 0)) / 6) * Math.PI * 2;
    shapes.push(box(i % 2 ? 'brass' : 'rust', x, 30 + Math.cos(a) * 10, 14 + Math.sin(a) * 10, 3.6, 3, 3, 0.9));
  }
  for (const s of [-1, 1]) shapes.push(box('dark', s * 40, -2, 8, 11, 24, 8, 4), ...[0, 1, 2, 3].map((i) => box('steel', s * 40, -20 + ((i + spin) % 4) * 11, 16, 11.4, 1.7, 1.2, 0.5)));
  return shapes;
}

/** What was inside the lens all along. */
function mind(f) {
  const a = (f / 4) * Math.PI * 2;
  return [
    ball('glare', 0, 0, 16, 9.5, 9, 9), ball('violet', 0, 5, 16, 5, 5, 5), ball('night', 0, 9, 16, 2.4, 1.6, 2.4), ring('steel', 0, 0, 16, 12.4, 1.3, f % 2 ? 'x' : 'y'),
    ...[0, 1, 2, 3, 4].map((i) => {
      const t = i * 1.257 + 0.3;
      return rod('dark', [Math.cos(t) * 6, Math.sin(t) * 6, 9], [Math.cos(t) * (11 + Math.sin(a + i) * 2), Math.sin(t) * (11 + Math.sin(a + i) * 2), 0], 1.6, 0.7);
    }),
  ];
}

export function buildBottom() {
  const set = newSet();
  floors(set);
  addWalls(set, { top: 'night', face: 'ice', weak: 'rust', seams: 0.5, rims: ['#070916', '#9fc4dc', '#323a68'] });
  addRails(set);
  addBelts(set);

  addModel(set, 'pillar_0', [box('night', 0, 0, 3, 14, 14, 4, 1.6), tube('ice', [0, 0, 4], [0, 0, 36], 9), ring('brass', 0, 0, 10, 9.6, 1.4), ring('brass', 0, 0, 30, 9.6, 1.4), box('night', 0, 0, 38, 11, 11, 2.4, 1), ball('glare', 0, 8.6, 20, 2.4, 1.4, 5)], { ...TILE_PROP, wear: 0.16 });
  addModel(set, 'boulder_0', [ball('night', 0, 0, 9, 14, 13, 11), ball('ice', -6, 5, 12, 8, 7, 7), ball('night', 7, 4, 7, 8, 8, 7), ball('ice', 4, -4, 16, 6, 6, 5)], { ...TILE_PROP, wear: 0.3 });
  addModel(set, 'rock_0', [ball('night', 0, 0, 8, 8, 7, 7), ball('ice', -3, 2, 11, 4.6, 4, 4)], { w: 28, h: 28, ox: 14, oy: 18, wear: 0.3 });
  [[spike('violet', 0, 0, 0, -1, 34, 7), spike('violet', -7, 3, -7, 1, 19, 5), spike('violet', 7, 4, 6, 1, 23, 5), spike('ice', 2, 9, 3, 3, 9, 4)],
    [spike('violet', -4, 0, -5, -2, 30, 6.4), spike('violet', 5, 2, 5, 0, 26, 6), spike('violet', 10, 6, 5, 3, 13, 4), spike('ice', -8, 8, -3, 2, 9, 4)],
    [spike('violet', 3, -2, 3, -3, 35, 6.6), spike('violet', -6, 1, -5, 0, 25, 5.6), spike('violet', -1, 8, -1, 4, 15, 4.4), spike('ice', 10, 7, 3, 2, 8, 4)],
  ].forEach((s, i) => addModel(set, `crystal_${i}`, s, { ...TILE_PROP, wear: 0.05 }));

  const small = { w: 64, h: 64, ox: 32, oy: 42, wear: 0.12 };
  const tall = { w: 56, h: 72, ox: 28, oy: 50, wear: 0.14 };
  addModel(set, 'beacon_idle_0', beacon(false), tall);
  addModel(set, 'beacon_turned_0', beacon(true), tall);
  DIRS.forEach((dir, d) => {
    for (let f = 0; f < 4; f++) {
      addModel(set, `mirror_idle_${dir}_${f}`, mirror(f), { ...small, yaw: yawOf(d) });
      addModel(set, `mender_fly_${dir}_${f}`, mender(f), { ...small, yaw: yawOf(d) });
    }
    if (d % 2 === 0) addModel(set, `prism_${dir}`, prism, { w: 56, h: 64, ox: 28, oy: 42, yaw: yawOf(d), wear: 0.05 });
  });
  for (let f = 0; f < 4; f++) {
    addModel(set, `tether_fly_${f}`, tether(f), { w: 40, h: 40, ox: 20, oy: 26 });
    addModel(set, `wreck_${f}`, wreck(f), { w: 72, h: 70, ox: 36, oy: 42, wear: 0.2 });
    addModel(set, `mind_fly_${f}`, mind(f), { w: 48, h: 40, ox: 24, oy: 26 });
  }
  addModel(set, 'receiver_off_0', receiver(false), tall);
  addModel(set, 'receiver_on_0', receiver(true), tall);
  for (const [dir, yaw] of [['e', 0], ['w', Math.PI]]) addModel(set, `emitter_${dir}`, emitter, { ...small, yaw });

  const big = { w: 144, h: 128, ox: 72, oy: 80, wear: 0.14 };
  for (let f = 0; f < 4; f++) {
    addModel(set, `overseer_shield_${f}`, overseer(f, true), big);
    addModel(set, `overseer_open_${f}`, overseer(f, false), big);
    addModel(set, `salvage_idle_${f}`, salvage(f, false), big);
    addModel(set, `salvage_enraged_${f}`, salvage(f, true), big);
  }
  return set;
}
