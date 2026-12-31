import { DIRS } from './lib.mjs';
import { addModel, ball, box, newSet, ring, rod, tube } from './sdf.mjs';
import { addRails, addWalls, cracks, noise, slice, surface } from './terrain.mjs';

// Everything first met in Shaft Two: its tileset, machines, challenge props and boss.
const yawOf = (i) => (i * Math.PI) / 4;
const TILE_PROP = { w: 40, h: 56, ox: 20, oy: 34 };

function floors(set) {
  const S = 256;
  // Riveted deck plates, 64 pixels square, with worn seams.
  const seam = (x, y, size) => Math.min(((x % size) + size) % size, ((y % size) + size) % size, size - 1 - (((x % size) + size) % size), size - 1 - (((y % size) + size) % size));
  const rivet = (x, y) => {
    const [u, v] = [((x % 64) + 64) % 64, ((y % 64) + 64) % 64];
    return Math.min(...[7, 32, 57].flatMap((a) => [Math.hypot(u - a, v - 7), Math.hypot(u - a, v - 57), Math.hypot(u - 7, v - a), Math.hypot(u - 57, v - a)]));
  };
  slice(set, 'floor_iron', surface(S, S, 'iron', (x, y) => Math.min(3, seam(x, y, 64)) * 1.6 + (rivet(x, y) < 2.4 ? 1.8 : 0) + noise(x, y, 16, S, 61) * 1.6 + noise(x, y, 2, S, 62) * 0.4,
    (x, y) => 0.42 + noise(x, y, 64, S, 63) * 0.22 + noise(x, y, 8, S, 64) * 0.12 - (seam(x, y, 64) < 1 ? 0.3 : 0) + (rivet(x, y) < 1.6 ? 0.16 : 0), 0.5), 8);
  // Open grating over the dark.
  slice(set, 'floor_grate', surface(S, S, 'iron', (x, y) => (x % 8 < 2 || y % 16 < 3 ? 4 : 0) + Math.min(2, seam(x, y, 128)) * 1.2,
    (x, y) => (x % 8 < 2 || y % 16 < 3 ? 0.46 + noise(x, y, 32, S, 65) * 0.2 : 0.02), 0.45), 8);
  // Firebrick, for the hottest rooms.
  const brick = (x, y) => {
    const row = Math.floor(y / 16);
    const u = (((x + (row % 2) * 16) % 32) + 32) % 32;
    return { edge: Math.min(u, 31 - u, y % 16, 15 - (y % 16)), id: Math.floor((x + (row % 2) * 16) / 32) % 8 + row * 11 };
  };
  slice(set, 'floor_brick', surface(S, S, 'brick', (x, y) => Math.min(2, brick(x, y).edge) * 2 + noise(x, y, 4, S, 66) * 1.4,
    (x, y) => 0.4 + ((brick(x, y).id * 37) % 10) * 0.02 + noise(x, y, 32, S, 67) * 0.16 - (brick(x, y).edge < 1 ? 0.3 : 0), 0.5), 8);
}

/** Conveyors: chevrons that travel one 16 pixel pitch over four frames. */
function belts(set) {
  for (const [name, dx, dy] of [['n', 0, -1], ['s', 0, 1], ['w', -1, 0], ['e', 1, 0]]) {
    for (let f = 0; f < 4; f++) {
      const at = (x, y) => {
        const [along, across] = dx ? [x * dx, y - 15.5] : [y * dy, x - 15.5];
        return { v: (((along + Math.abs(across) * 0.8 - f * 4) % 16) + 16) % 16, side: 15.5 - Math.abs(across) };
      };
      const s = surface(32, 32, 'dark', (x, y) => (at(x, y).side < 3 ? 5 : at(x, y).v < 5 ? 2.4 : 0), (x, y) => (at(x, y).side < 3 ? 0.7 : at(x, y).v < 5 ? 0.62 : 0.24), 0.45);
      for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) if (at(x, y).side >= 5 && at(x, y).v < 3) s.color.set(x, y, [184, 118, 40, 255]);
      set.color[`belt_${name}_${f}`] = s.color;
      set.normal[`belt_${name}_${f}`] = s.normal;
    }
  }
}

const legs = (phase, reach, mat) => [-1, 1].flatMap((side) => {
  const a = phase + (side > 0 ? Math.PI : 0);
  const [swing, lift] = [Math.sin(a) * reach, Math.max(0, Math.cos(a)) * 4];
  return [rod('steel', [0, side * 6, 13], [swing * 0.5 + 1, side * 7, 7 + lift * 0.5], 3.4), rod(mat, [swing * 0.5 + 1, side * 7, 7 + lift * 0.5], [swing, side * 7, 3 + lift], 3.4, 3.8),
    box('dark', swing + 1.5, side * 7, 2.4 + lift, 5.4, 3.6, 2.4, 1)];
});

function bearer(phase) {
  return [
    ...legs(phase, 6, 'rust'), box('rust', -2, 0, 20, 7, 9, 7.5, 2.4), box('steel', -8, 0, 21, 3, 7, 6, 1.4), ball('eye', 5, 0, 29, 2, 4, 1.8), box('dark', -1, 0, 29, 6, 6, 3, 1.4),
    tube('dark', [-11, 0, 22], [-11, 0, 34], 2.4), ball('hot', -11, 0, 34.4, 1.8),
    // The plate: tall, riveted, with a slit to fire through.
    box('steel', 13, 0, 17, 1.9, 15.5, 14.5, 1), box('orange', 14.6, 0, 27, 0.8, 13, 1.7, 0.3), box('dark', 15, 0, 19, 0.7, 7, 1.7, 0.3),
    ...[-12, 12].flatMap((y) => [7, 14, 22].map((z) => ball('brass', 15, y, z, 1.3))), rod('dark', [4, 8, 18], [12, 9, 16], 2.4), rod('dark', [4, -8, 18], [12, -9, 16], 2.4),
  ];
}

const lobber = (hot) => [
  ...[[-10, -11], [-10, 11], [11, -10], [11, 10]].flatMap(([x, y]) => [rod('steel', [x * 0.5, y * 0.5, 12], [x, y, 3], 2.6), ball('dark', x, y, 2.4, 3.6, 3.6, 2.2)]),
  box('rust', 0, 0, 13, 10, 9.5, 5, 2.4), ball('steel', -2, 0, 20, 8, 8.5, 6), tube('dark', [-1, 0, 20], [8, 0, 34], 6.4), tube('steel', [5.4, 0, 30], [8.4, 0, 34.6], 7.4),
  tube(hot ? 'lamp' : 'hot', [8, 0, 34], [8.8, 0, 35.2], 5), ball('eye', 9.4, 0, 15, 1.8, 3.4, 1.8), tube('orange', [-9, -5, 14], [-9, -5, 26], 3), tube('orange', [-9, 5, 14], [-9, 5, 26], 3),
];

const mite = (phase) => [
  ball('dark', 0, 0, 8, 6.4, 5.4, 4.6), ball('hot', -2.4, 0, 11, 4, 3.6, 3), ball('eye', 5.6, 0, 8.6, 1.6, 2.6, 1.4), rod('brass', [-3, 0, 12], [-5, 0, 18], 0.8), ball('lamp', -5, 0, 18.6, 1.4),
  ...[-1, 1].flatMap((s) => [-4, 0, 4].map((x, i) => rod('steel', [x, s * 4, 7], [x + Math.sin(phase + i * 2.1 + (s > 0 ? Math.PI : 0)) * 2.6, s * 9, 1.4], 1.3, 0.9))),
];

/** A gutted walker, wired shut. Its orange bands say "charges only". */
const husk = [
  box('dark', 0, 0, 10, 12, 11, 7, 2.4), box('steel', 0, 0, 18, 9, 8, 2, 1), box('orange', 0, 0, 12, 12.6, 3, 7.4, 0.6), box('orange', 0, 0, 12, 3, 11.6, 7.4, 0.6),
  ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, y]) => rod('rust', [x * 8, y * 8, 8], [x * 15, y * 13, 2], 2.4)), ball('hot', 0, 0, 21, 2.6),
];

function generator(spin) {
  const shapes = [
    box('steel', 0, 0, 5, 24, 17, 5, 2), tube('dark', [-17, 0, 18], [15, 0, 18], 12), ...[-12, -4, 4].map((x) => ring('brass', x, 0, 18, 12.4, 2, 'x')),
    tube('steel', [15, 0, 18], [19, 0, 18], 14), box('orange', 0, 15.5, 7, 16, 1.6, 2.6, 0.4), ball('lamp', -20, 12, 14, 2.6), box('teal', -20, 0, 18, 4, 9, 9, 1.6),
  ];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5 + spin / 5) * Math.PI * 2;
    shapes.push(ball('crystal', 19.6, Math.cos(a) * 9, 18 + Math.sin(a) * 9, 1.6, 2.6, 2.6));
  }
  return shapes;
}

/** The Crucible: a furnace tub on a rail bogie, belly door glowing. */
function crucible(f, cracked) {
  const heat = cracked ? 'lamp' : 'hot';
  const shapes = [
    box('dark', 0, -2, 7, 58, 26, 5, 2), ...[-44, -16, 16, 44].flatMap((x) => [tube('steel', [x, 24, 7], [x, 28, 7], 7), ball('brass', x + Math.cos(f * 1.57) * 4, 28.6, 7 + Math.sin(f * 1.57) * 4, 1.5)]),
    tube('iron', [0, -2, 12], [0, -2, 44], 33), ring('rust', 0, -2, 20, 33, 3), ring('rust', 0, -2, 42, 33, 3.4), ball('hot', 0, -2, 43, 29, 29, 6),
    // Crust floating on the melt.
    ...[[-12, -10, 8, 4], [9, -14, 6, 3], [15, 2, 7, 4], [-4, 6, 9, 3.4], [-18, 5, 5, 3], [3, -3, 4, 2]].map(([x, y, a, b], i) => ball(i % 2 ? 'rust' : 'brick', x + Math.sin(f * 1.57 + i) * 1.5, y, 48.4 - Math.hypot(x, y) * 0.07, a, b, 1.4)),
    // Side tanks and stacks.
    ...[-1, 1].flatMap((s) => [tube('rust', [s * 48, -6, 12], [s * 48, -6, 40], 11), ball('steel', s * 48, -6, 40, 11, 11, 6), rod('dark', [s * 40, -4, 34], [s * 28, -2, 38], 3.4),
      tube('dark', [s * 26, -26, 30], [s * 26, -26, 62], 5), ring('steel', s * 26, -26, 60, 5, 1.6), ball('eye', s * 13, 29, 37, 3.6, 2, 2.4)]),
    // Belly door.
    box('steel', 0, 31, 22, 17, 3, 11, 2), ...[-9, -3, 3, 9].map((x) => box(heat, x, 34, 21, 1.6, 0.9, 7, 0.4)),
  ];
  if (cracked) {
    for (const [x0, z0, x1, z1] of [[-27, 40, -20, 30], [-20, 30, -26, 20], [25, 41, 19, 32], [19, 32, 26, 24], [26, 24, 21, 15]]) {
      const y = (x) => Math.sqrt(Math.max(0, 33.4 ** 2 - x * x)) - 2;
      shapes.push(rod('lamp', [x0, y(x0), z0], [x1, y(x1), z1], 2));
    }
  } else {
    // Armor plates bolted over the shell.
    for (const [x, yaw] of [[-24, 42], [24, -42]]) shapes.push(box('steel', x, 23, 30, 11, 2.6, 13, 1.4, yaw), ball('brass', x, 27, 40, 1.8), ball('brass', x, 27, 20, 1.8));
  }
  return shapes;
}

/** The Core: a caged sun on four hooked legs. */
function reactor(phase, enraged, tuck) {
  const shapes = [
    ball(enraged ? 'lamp' : 'hot', 0, 0, 27, 13), ring('steel', 0, 0, 27, 16.4, 2.6), ring('steel', 0, 0, 27, 16.4, 2.2, 'x'), ring('rust', 0, 0, 27, 16.4, 2.2, 'y'),
    box('dark', 0, 0, 45, 6, 6, 2.6, 1.4), tube('steel', [0, 0, 45], [0, 0, 50], 3), ball('eye', 0, 0, 51.4, 2.6), ball('eye', 14, 6, 34, 2.4), ball('eye', 14, -6, 34, 2.4),
  ];
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    const step = phase + (i % 2) * Math.PI;
    const lift = tuck ? 12 : Math.max(0, Math.cos(step)) * 7;
    const reach = tuck ? 17 : 27 + Math.sin(step) * 4;
    const at = (r, z) => [Math.cos(a) * r, Math.sin(a) * r, z];
    shapes.push(rod('steel', at(14, 25), at(23, 34 + lift * 0.5), 4), rod('rust', at(23, 34 + lift * 0.5), at(reach, 4 + lift), 4, 2.4), ball('brass', ...at(23, 34 + lift * 0.5), 4.4), ball('dark', ...at(reach, 3 + lift), 4, 4, 3));
  }
  return shapes;
}

export function buildFoundry() {
  const set = newSet();
  floors(set);
  addWalls(set, { top: 'iron', face: 'brick', weak: 'rust', seams: 0.12, rims: ['#0b1a24', '#7d8490', '#4a505c'] });
  addRails(set);
  belts(set);

  // Scenery that replaces the mine's: same tiles, new look.
  addModel(set, 'pillar_0', [box('iron', 0, 0, 3, 14, 14, 4, 1.6), tube('rust', [0, 0, 4], [0, 0, 36], 10), ring('steel', 0, 0, 12, 10.4, 1.7), ring('steel', 0, 0, 30, 10.4, 1.7), box('dark', 0, 10, 20, 5, 1.6, 6, 0.6), box('hot', 0, 11.4, 20, 3.6, 0.8, 1, 0.3), box('hot', 0, 11.4, 23, 3.6, 0.8, 1, 0.3), box('hot', 0, 11.4, 17, 3.6, 0.8, 1, 0.3)], { ...TILE_PROP, wear: 0.2 });
  const ingot = (x, y, z, yaw = 0) => box('hot', x, y, z, 11, 4, 3, 1.2, yaw);
  [[ingot(0, -5, 3), ingot(0, 5, 3), ingot(0, 0, 9, 90), ingot(-1, 0, 15, 8)], [ingot(-2, -6, 3, 10), ingot(1, 4, 3, -6), ingot(0, -1, 9, 80)], [ingot(0, -5, 3, -4), ingot(0, 5, 3, 5), ingot(0, 5, 9, 2), ingot(1, -4, 9, -9), ingot(0, 1, 15, 88)]]
    .forEach((s, i) => addModel(set, `crystal_${i}`, [...s, box('dark', 0, 0, 0, 14, 12, 1, 0.4)], { ...TILE_PROP, wear: 0.05 }));

  const small = { w: 64, h: 64, ox: 32, oy: 42, wear: 0.18 };
  DIRS.forEach((dir, d) => {
    const yaw = yawOf(d);
    for (let f = 0; f < 6; f++) addModel(set, `bearer_walk_${dir}_${f}`, bearer((f / 6) * Math.PI * 2), { ...small, yaw });
    addModel(set, `lobber_idle_${dir}_0`, lobber(false), { ...small, yaw });
    addModel(set, `lobber_aim_${dir}_0`, lobber(true), { ...small, yaw });
    for (let f = 0; f < 4; f++) addModel(set, `mite_run_${dir}_${f}`, mite((f / 4) * Math.PI * 2), { w: 32, h: 32, ox: 16, oy: 21, yaw });
  });
  addModel(set, 'husk_0', husk, { ...small, yaw: 0.25 });
  addModel(set, 'shell_0', [ball('hot', 0, 0, 6, 5.6), ball('dark', -1.4, -1, 9.4, 3), ball('dark', 2, 2, 8.6, 2)], { w: 20, h: 24, ox: 10, oy: 15 });
  for (let f = 0; f < 4; f++) addModel(set, `generator_${f}`, generator(f / 4), { w: 72, h: 64, ox: 36, oy: 40, yaw: 0.35, wear: 0.16 });
  const plate = [box('steel', 0, 0, 1.6, 14, 14, 2, 1), box('dark', 0, 0, 3, 11, 11, 1, 0.6)];
  const button = (mat, z) => [...plate, tube(mat, [0, 0, 3], [0, 0, z], 7.4), ring('brass', 0, 0, 4, 8.8, 1.2)];
  const flat = { w: 40, h: 40, ox: 20, oy: 22 };
  addModel(set, 'switch_off_0', button('rust', 7), flat);
  addModel(set, 'switch_next_0', button('hot', 8.4), flat);
  addModel(set, 'switch_done_0', button('teal', 4.4), flat);

  const big = { w: 144, h: 128, ox: 72, oy: 80, wear: 0.18 };
  for (let f = 0; f < 4; f++) {
    addModel(set, `crucible_idle_${f}`, crucible(f, false), big);
    addModel(set, `crucible_cracked_${f}`, crucible(f, true), big);
  }
  const mid = { w: 96, h: 96, ox: 48, oy: 62, wear: 0.16, yaw: Math.PI / 2 };
  for (let f = 0; f < 6; f++) {
    addModel(set, `core_walk_${f}`, reactor((f / 6) * Math.PI * 2, false, false), mid);
    addModel(set, `core_enraged_${f}`, reactor((f / 6) * Math.PI * 2, true, false), mid);
  }
  addModel(set, 'core_leap_0', reactor(0, true, true), mid);
  return set;
}
