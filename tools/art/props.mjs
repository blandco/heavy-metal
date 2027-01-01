import { addModel, ball, box, newSet, ring, rod, tube } from './sdf.mjs';

/** Pointed crystal: a tapered rod leaning out from a base point. */
const spike = (mat, x, y, dx, dy, h, r) => rod(mat, [x, y, 0], [x + dx, y + dy, h], r, 0.4);
const TILE_PROP = { w: 40, h: 56, ox: 20, oy: 34 };

export const MODULES = {
  coil: [
    tube('dark', [-9, 0, 10], [9, 0, 10], 4), ...[-7, -3.5, 0, 3.5, 7].map((x) => ring('brass', x, 0, 10, 6.4, 1.7, 'x')),
    ball('hot', -10.5, 0, 10, 3), ball('hot', 10.5, 0, 10, 3),
  ],
  lens: [
    ring('steel', 0, 0, 10, 10.5, 2.6), ball('crystal', 0, 0, 10, 8.4, 8.4, 4), box('orange', 0, -12.5, 10, 3, 2, 3), box('orange', 0, 12.5, 10, 3, 2, 3),
    box('orange', -12.5, 0, 10, 2, 3, 3), box('orange', 12.5, 0, 10, 2, 3, 3),
  ],
  piston: [
    tube('steel', [-13, 0, 10], [2, 0, 10], 7), tube('orange', [-9, 0, 10], [-6, 0, 10], 7.8), tube('suit', [2, 0, 10], [11, 0, 10], 3),
    tube('steel', [10, 0, 10], [14, 0, 10], 6), ball('hot', -13.4, 0, 10, 2, 4, 4),
  ],
  core: [
    ball('hot', 0, 0, 11, 7), ring('steel', 0, 0, 11, 9.6, 2), ring('steel', 0, 0, 11, 9.6, 1.8, 'x'), ring('steel', 0, 0, 11, 9.6, 1.8, 'y'),
    ball('brass', 0, 0, 21, 3), ball('brass', -9.8, 0, 11, 2.6), ball('brass', 9.8, 0, 11, 2.6),
  ],
};

const cannon = [
  box('steel', -26, 0, 22, 20, 13, 14, 3), box('orange', -26, 0, 34, 14, 9, 2, 1), ball('hot', -26, 13, 24, 8, 4, 8), ring('brass', -26, 14, 24, 8.6, 1.8, 'y'),
  tube('dark', [-8, 0, 22], [46, 0, 22], 10), ...[-2, 6, 14, 22].map((x) => ring('brass', x, 0, 22, 11.6, 2.8, 'x')),
  tube('steel', [30, 0, 22], [38, 0, 22], 14), tube('steel', [42, 0, 22], [50, 0, 22], 15), tube('crystal', [49, 0, 22], [51.4, 0, 22], 11),
  tube('steel', [-44, 16, 14], [20, 16, 14], 3.4), tube('suit', [18, 16, 14], [30, 16, 14], 2), box('dark', -50, 0, 20, 5, 9, 9, 2),
  rod('dark', [-30, 8, 8], [-34, 10, -4], 4),
];

const padBase = [tube('steel', [0, 0, 0], [0, 0, 2.6], 21), tube('dark', [0, 0, 2], [0, 0, 3.4], 17), ring('hot', 0, 0, 3, 18.8, 1)];
const PAD_ICONS = {
  shatter: [spike('crystal', -4, 2, -3, -2, 14, 4), spike('crystal', 4, 3, 4, -1, 12, 3.6), spike('crystal', 0, -2, 0, 0, 17, 4.4)],
  nest: [box('rust', 0, 0, 9, 7, 7, 4, 2), ball('eye', 0, 7, 10, 3.4, 2, 2), ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, y]) => rod('steel', [x * 6, y * 5, 9], [x * 11, y * 9, 3], 1.8))],
  flood: [ring('crystal', 0, 0, 5, 9, 1.8), ball('teal', 0, 0, 7, 5, 5, 6), ball('crystal', 0, 1, 12, 2.6)],
  cart: [box('rust', 0, 0, 10, 10, 6, 4, 1.4), ball('crystal', 0, 0, 14, 5, 4, 4), tube('steel', [-6, 5, 5], [-6, 8, 5], 3), tube('steel', [6, 5, 5], [6, 8, 5], 3)],
  chain: [box('dark', 0, 0, 8, 10, 6.5, 4, 1.4), rod('orange', [-5, 0, 10], [-5, 0, 17], 3), rod('orange', [3, 0, 10], [3, 0, 17], 3), ball('hot', -1, 0, 20, 2.4)],
  lift: [tube('teal', [-7, 0, 10], [6, 0, 10], 6), ring('brass', -3, 0, 10, 6.4, 1.4, 'x'), ring('brass', 2, 0, 10, 6.4, 1.4, 'x'), ball('crystal', 8, 0, 10, 2, 4, 4)],
  switches: [tube('steel', [0, 0, 3], [0, 0, 6], 9), tube('hot', [0, 0, 6], [0, 0, 9], 6)],
  prisms: [spike('crystal', 0, 0, 0, 0, 18, 7), box('glare', -9, 0, 5, 5, 1.4, 1.4, 0.4), box('glare', 9, 0, 5, 5, 1.4, 1.4, 0.4)],
  pulse: [-7, 0, 7].map((x) => box('glare', x, 0, 8, 1.6, 9, 4, 0.6)),
  menders: [ball('steel', 0, 0, 9, 6), ring('teal', 0, 0, 9, 8.6, 1.6), box('crystal', 0, 5.4, 10, 4, 1, 1.3, 0.3), box('crystal', 0, 5.4, 10, 1.3, 1, 4, 0.3)],
  walls: [...[-1, 1].flatMap((s) => [box('glare', s * 10, 0, 6, 1.6, 9, 3, 0.6), box('glare', 0, s * 10, 6, 9, 1.6, 3, 0.6)]), ball('ember', 0, 0, 7, 3.4)],
  lamps: [tube('brass', [0, 0, 3], [0, 0, 6], 7), ball('lamp', 0, 0, 12, 5, 5, 6), ring('brass', 0, 0, 18, 3, 1.2)],
  plates: [[-5, -5, 'ember'], [5, -5, 'aqua'], [-5, 5, 'violet'], [5, 5, 'fungus']].map(([x, y, mat]) => box(mat, x, y, 5, 4, 4, 2, 0.8)),
  lantern: [ball('lamp', 0, 0, 9, 4.6), ring('steel', 0, 0, 9, 7, 1.3, 'x'), ring('steel', 0, 0, 9, 7, 1.3, 'y'), box('dark', 0, 0, 17, 4, 4, 1.4)],
  brood: [ball('shale', 0, 0, 7, 8, 7, 7), ball('fungus', 3, 5, 9, 2.4), ball('fungus', -4, 5, 6, 1.9), ball('hot', 0, 1, 16, 2.6, 2.6, 4)],
  overheat: [ball('hot', 0, 2, 7, 6, 6, 5), ball('hot', -1, 0, 13, 4, 4, 5), ball('lamp', 0, 3, 8, 3, 3, 4)],
};

export function buildProps() {
  const set = newSet();
  [
    [spike('crystal', 0, 0, 0, -1, 34, 7), spike('crystal', -7, 3, -6, 1, 20, 5), spike('crystal', 7, 4, 6, 1, 23, 5), spike('salt', 2, 9, 3, 3, 9, 4)],
    [spike('crystal', -4, 0, -5, -2, 31, 6.4), spike('crystal', 5, 2, 4, 0, 27, 6), spike('crystal', 10, 6, 5, 3, 13, 4), spike('salt', -8, 8, -3, 2, 9, 4)],
    [spike('crystal', 3, -2, 3, -3, 35, 6.6), spike('crystal', -6, 1, -4, 0, 26, 5.6), spike('crystal', -1, 8, -1, 4, 15, 4.4), spike('salt', 10, 7, 3, 2, 8, 4)],
  ].forEach((s, i) => addModel(set, `crystal_${i}`, s, { ...TILE_PROP, wear: 0.05 }));
  addModel(set, 'crate_0', [
    box('wood', 0, 0, 12, 13, 13, 12, 1), ...[-1, 1].flatMap((s) => [box('steel', s * 12, 13, 12, 1.8, 1, 12, 0.4), box('steel', 0, 13.2, 12 + s * 10.4, 13, 0.8, 1.6, 0.4), box('steel', s * 12, 0, 24, 1.8, 13, 0.8, 0.3)]),
    box('orange', 0, 13.4, 12, 6, 0.6, 3.4, 0.2),
  ], { ...TILE_PROP, wear: 0.18 });
  addModel(set, 'pillar_0', [
    box('rock', 0, 0, 3, 14, 14, 4, 1.6), tube('salt', [0, 0, 4], [0, 0, 32], 9.6), ring('rust', 0, 0, 12, 10, 1.6), ring('rust', 0, 0, 25, 10, 1.6), box('rock', 0, 0, 34, 10.5, 10.5, 2.4, 1.2),
  ], { ...TILE_PROP, wear: 0.24 });
  addModel(set, 'target_0', [ring('orange', 0, 0, 2, 12.5, 1.8), spike('crystal', 0, 0, 0, 0, 28, 7), spike('crystal', -5, 3, -4, 1, 16, 4), spike('crystal', 5, 3, 4, 1, 16, 4)], { ...TILE_PROP, wear: 0.05 });

  const item = { w: 40, h: 40, ox: 20, oy: 27 };
  for (const [id, shapes] of Object.entries(MODULES)) addModel(set, `module_${id}`, shapes, { ...item, yaw: 0.3 });
  addModel(set, 'cannon_0', cannon, { w: 128, h: 80, ox: 64, oy: 52 });
  addModel(set, 'pickup_rivetGun', [box('steel', -2, 0, 9, 10, 3.6, 4), tube('dark', [8, 0, 10], [16, 0, 10], 2.6), box('orange', -5, 0, 14, 4, 2.4, 2), box('dark', -8, 0, 4, 2.4, 2.4, 5)], { ...item, yaw: 0.4 });
  addModel(set, 'pickup_brineCutter', [box('teal', -3, 0, 9, 8, 4, 4), rod('teal', [-7, 0, 15], [2, 0, 15], 3), tube('steel', [5, 0, 10], [11, 0, 10], 3), box('brass', 13, 0, 10, 2, 7, 2.4), box('crystal', 15.4, 0, 10, 0.8, 6, 1.4, 0.3)], { ...item, yaw: 0.4 });
  addModel(set, 'pickup_charges', [rod('orange', [-6, 0, 5], [-6, 0, 15], 5), rod('orange', [6, 0, 5], [6, 0, 15], 5), ring('steel', -6, 0, 10, 5, 1.2), ring('steel', 6, 0, 10, 5, 1.2), ball('hot', -6, 0, 21, 1.8), ball('hot', 6, 0, 21, 1.8)], item);
  addModel(set, 'pickup_armor', [box('suit', 0, 0, 10, 10, 3.4, 10, 3), box('teal', 0, 3.4, 10, 2.4, 0.9, 7, 0.4), box('teal', 0, 3.4, 10, 7, 0.9, 2.4, 0.4)], item);
  addModel(set, 'charge_0', [rod('orange', [0, 0, 5], [0, 0, 12], 5.4), ring('steel', 0, 0, 8.5, 5.4, 1.4), ball('hot', 0, 0, 18, 2.2)], { w: 24, h: 32, ox: 12, oy: 22 });

  const pad = { w: 56, h: 48, ox: 28, oy: 28 };
  for (const [kind, icon] of Object.entries(PAD_ICONS)) addModel(set, `pad_${kind}`, [...padBase, ...icon], pad);
  addModel(set, 'pad_done', [...padBase.slice(0, 2), ring('steel', 0, 0, 3, 18.8, 1)], pad);

  // Foreground pipes hang above the play area, at the screen edges.
  addModel(set, 'pipe_v_0', [rod('rust', [0, -90, 0], [0, 90, 0], 13), ring('steel', 0, -36, 0, 13.4, 3, 'y'), ring('steel', 0, 34, 0, 13.4, 3, 'y'), ring('brass', 0, 0, 13, 7, 1.8)], { w: 40, h: 128, wear: 0.2 });
  return set;
}
