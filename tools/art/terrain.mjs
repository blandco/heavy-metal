import { Sprite, hex } from './lib.mjs';
import { RAMPS } from './palette.mjs';
import { addModel, box, encodeNormal, newSet } from './sdf.mjs';

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16 - 0.5);

function rand(x, y, seed) {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695040) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Value noise that repeats every `size` pixels. */
export function noise(x, y, cell, size, seed) {
  const n = size / cell;
  const [gx, gy] = [x / cell, y / cell];
  const [x0, y0] = [Math.floor(gx), Math.floor(gy)];
  const s = (t) => t * t * (3 - 2 * t);
  const [fx, fy] = [s(gx - x0), s(gy - y0)];
  const v = (i, j) => rand(((i % n) + n) % n, ((j % n) + n) % n, seed);
  const top = v(x0, y0) + (v(x0 + 1, y0) - v(x0, y0)) * fx;
  const bottom = v(x0, y0 + 1) + (v(x0 + 1, y0 + 1) - v(x0, y0 + 1)) * fx;
  return top + (bottom - top) * fy;
}

/** Distance to the border between cells, for cracks and slabs. */
export function cracks(x, y, cell, size, seed) {
  const n = size / cell;
  const [cx, cy] = [Math.floor(x / cell), Math.floor(y / cell)];
  let [d1, d2] = [Infinity, Infinity];
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const [wx, wy] = [(((cx + i) % n) + n) % n, (((cy + j) % n) + n) % n];
      const px = (cx + i + 0.15 + rand(wx, wy, seed) * 0.7) * cell;
      const py = (cy + j + 0.15 + rand(wx, wy, seed + 9) * 0.7) * cell;
      const d = Math.hypot(px - x, py - y);
      if (d < d1) [d1, d2] = [d, d1];
      else if (d < d2) d2 = d;
    }
  }
  return d2 - d1;
}

/** Turns a height and shade function into a color and normal sprite. */
export function surface(w, h, ramp, height, shade, strength) {
  const color = new Sprite(w, h);
  const normal = new Sprite(w, h);
  const colors = RAMPS[ramp].map(hex);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (height(x + 1, y) - height(x - 1, y)) * strength;
      const dy = (height(x, y + 1) - height(x, y - 1)) * strength;
      const l = Math.hypot(dx, dy, 1);
      const lit = (-dx * -0.4 + -dy * -0.5) / l;
      const level = Math.round((shade(x, y) + lit * 0.3) * 4 + BAYER[(y % 4) * 4 + (x % 4)] * 0.5);
      color.set(x, y, colors[Math.max(0, Math.min(4, level))]);
      normal.set(x, y, encodeNormal(-dx / l, dy / l, 1 / l));
    }
  }
  return { color, normal };
}

function crop(s, x0, y0, w, h) {
  const out = new Sprite(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out.set(x, y, s.data.slice(((y0 + y) * s.w + x0 + x) * 4, ((y0 + y) * s.w + x0 + x) * 4 + 4));
  return out;
}

export function slice(set, name, big, across) {
  for (let r = 0; r < across; r++) {
    for (let c = 0; c < across; c++) {
      set.color[`${name}_${r * across + c}`] = crop(big.color, c * 32, r * 32, 32, 32);
      set.normal[`${name}_${r * across + c}`] = crop(big.normal, c * 32, r * 32, 32, 32);
    }
  }
}

/** Track pieces, drawn over any floor. Every tileset needs them. */
export function addRails(set) {
  const track = [
    ...[-12, -1, 10].map((x) => box('wood', x, 0, 0.6, 2.6, 13, 0.8, 0.4)),
    ...[-8, 8].flatMap((y) => [box('steel', 0, y, 2, 20, 1.3, 1.3, 0.4)]),
  ];
  for (const [name, yaw] of [['rail_h', 0], ['rail_v', Math.PI / 2]]) addModel(set, name, track, { w: 32, h: 32, yaw, wear: 0.2 });
}

export function buildTerrain() {
  const set = newSet();
  const S = 256;
  const saltHeight = (x, y) =>
    noise(x, y, 32, S, 1) * 5 + noise(x, y, 8, S, 2) * 1.6 + Math.min(1, cracks(x, y, 64, S, 3) / 3) * 2.4 + noise(x, y, 2, S, 4) * 0.5;
  slice(set, 'floor_salt', surface(S, S, 'salt', saltHeight, (x, y) => {
    const crack = cracks(x, y, 64, S, 3);
    return 0.5 + noise(x, y, 64, S, 5) * 0.24 + noise(x, y, 8, S, 2) * 0.1 - (crack < 1.4 ? 0.3 : 0);
  }, 0.5), 8);

  const tunnelHeight = (x, y) =>
    noise(x, y, 16, S, 11) * 5 + Math.min(1, cracks(x, y, 32, S, 13) / 4) * 4 + noise(x, y, 4, S, 12) * 1.4;
  slice(set, 'floor_tunnel', surface(S, S, 'rock', tunnelHeight, (x, y) => {
    const crack = cracks(x, y, 32, S, 13);
    return 0.36 + noise(x, y, 64, S, 15) * 0.22 + noise(x, y, 4, S, 12) * 0.12 - (crack < 1.6 ? 0.24 : 0);
  }, 0.55), 8);

  addWalls(set, { top: 'rock', face: 'rock', weak: 'rust', seams: 0.3, rims: ['#0b1a24', '#5b9096', '#3d6f78'] });
  addRails(set);
  addBelts(set);
  return set;
}

/** Wall tops, faces, cracked walls, rubble and rims in a tileset's own colors. */
export function addWalls(set, { top, face, weak, seams, rims }) {
  const topHeight = (x, y) => Math.min(1, cracks(x, y, 16, 128, 21) / 6) * 7 + noise(x, y, 8, 128, 22) * 3;
  slice(set, 'wall_top', surface(128, 128, top, topHeight, (x, y) =>
    0.16 + noise(x, y, 32, 128, 23) * 0.16 - (cracks(x, y, 16, 128, 21) < 1.6 ? 0.16 : 0), 0.5), 4);

  for (let v = 0; v < 4; v++) {
    // South face of a wall: a bright lip, then strata with salt seams.
    const H = (x, y) => (y < 7 ? 6 : y < 9 ? 4 : 0) + noise(x + v * 32, y, 8, 128, 31) * 4 + noise(x + v * 32, y * 3, 4, 128, 32) * 1.4;
    const front = surface(32, 32, face, H, (x, y) => {
      const seam = Math.sin(y * 0.55 + noise(x + v * 32, y, 16, 128, 33) * 5);
      return (y < 7 ? 0.42 : 0.4 - y * 0.007) + noise(x + v * 32, y, 4, 128, 34) * 0.16 + (seam > 0.93 && y > 9 ? seams : 0) - (y > 28 ? 0.2 : 0);
    }, 0.4);
    set.color[`wall_face_${v}`] = front.color;
    set.normal[`wall_face_${v}`] = front.normal;

    const broken = surface(32, 32, weak, H, (x, y) => {
      const crack = cracks(x + v * 32, y + 40, 16, 128, 35);
      return 0.42 + noise(x + v * 32, y, 4, 128, 36) * 0.24 - (crack < 1.8 ? 0.5 : 0) - (y > 28 ? 0.2 : 0);
    }, 0.5);
    set.color[`wall_cracked_${v}`] = broken.color;
    set.normal[`wall_cracked_${v}`] = broken.normal;

    // Rubble: scattered lumps with soft gaps, drawn over any floor.
    const lumps = Array.from({ length: 12 }, (_, i) => ({ x: 4 + rand(i, v, 41) * 24, y: 5 + rand(i, v, 42) * 22, r: 2 + rand(i, v, 43) * 3.4 }));
    const lump = (x, y) => Math.max(0, ...lumps.map((l) => 1 - Math.hypot(x - l.x, (y - l.y) * 1.25) / l.r));
    const rubble = surface(32, 32, top, (x, y) => Math.sqrt(lump(x, y)) * 7, (x, y) => 0.45 + rand(x, y, 44) * 0.2, 0.5);
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        if (lump(x, y) > 0.05) continue;
        rubble.color.data[(y * 32 + x) * 4 + 3] = 0;
        rubble.normal.data[(y * 32 + x) * 4 + 3] = 0;
      }
    }
    set.color[`rubble_${v}`] = rubble.color.outline('#0b1a24');
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) if (rubble.color.alpha(x, y) && !rubble.normal.alpha(x, y)) rubble.normal.set(x, y, [128, 128, 255, 255]);
    set.normal[`rubble_${v}`] = rubble.normal;
  }
  // Rims where a wall top meets open floor. Bits: 1 north, 2 east, 4 west.
  for (let mask = 1; mask < 8; mask++) {
    const s = new Sprite(32, 32);
    const flat = new Sprite(32, 32);
    const edge = (x, y, depth, facing) => {
      s.set(x, y, hex(rims[depth]));
      flat.set(x, y, facing);
    };
    for (let i = 0; i < 32; i++) {
      for (let k = 2; k >= 0; k--) {
        if (mask & 1) edge(i, k, k, encodeNormal(0, 0.6, 0.8));
        if (mask & 2) edge(31 - k, i, k, encodeNormal(0.6, 0, 0.8));
        if (mask & 4) edge(k, i, k, encodeNormal(-0.6, 0, 0.8));
      }
    }
    set.color[`wall_edge_${mask}`] = s;
    set.normal[`wall_edge_${mask}`] = flat;
  }
}

/** Conveyors: chevrons that travel one 16 pixel pitch over four frames. */
export function addBelts(set) {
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
