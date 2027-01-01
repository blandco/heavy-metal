import { Sprite, hex } from './lib.mjs';
import { EMISSIVE, INK, RAMPS } from './palette.mjs';

// Model space: x forward (east), y right (south), z up. The camera looks down
// and slightly north, so sprites show their tops and their south faces.
const TILT = (36 * Math.PI) / 180;
const CT = Math.cos(TILT);
const ST = Math.sin(TILT);
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16 - 0.5);

const len = Math.hypot;
export const ball = (mat, x, y, z, rx, ry = rx, rz = rx) => {
  const m = Math.min(rx, ry, rz);
  return { mat, d: (px, py, pz) => (len((px - x) / rx, (py - y) / ry, (pz - z) / rz) - 1) * m };
};
export const rod = (mat, a, b, r, r2 = r) => {
  const [ax, ay, az] = a;
  const [dx, dy, dz] = [b[0] - ax, b[1] - ay, b[2] - az];
  const dd = dx * dx + dy * dy + dz * dz;
  return {
    mat,
    d: (px, py, pz) => {
      const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy + (pz - az) * dz) / dd));
      return (len(px - ax - dx * t, py - ay - dy * t, pz - az - dz * t) - (r + (r2 - r) * t)) * 0.85;
    },
  };
};
/** Box by center and half size, with rounded edges and optional yaw and pitch in degrees. */
export const box = (mat, x, y, z, hx, hy, hz, round = 0.8, yaw = 0, pitch = 0) => {
  const [c, s] = [Math.cos((yaw * Math.PI) / 180), Math.sin((yaw * Math.PI) / 180)];
  const [cp, sp] = [Math.cos((pitch * Math.PI) / 180), Math.sin((pitch * Math.PI) / 180)];
  return {
    mat,
    d: (px, py, pz) => {
      const [ox, oy, oz] = [px - x, py - y, pz - z];
      const ux = ox * c + oy * s;
      const vy = -ox * s + oy * c;
      const qx = Math.abs(ux * cp + oz * sp) - hx + round;
      const qz = Math.abs(-ux * sp + oz * cp) - hz + round;
      const qy = Math.abs(vy) - hy + round;
      return len(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - round;
    },
  };
};
/** Flat-ended cylinder between two points. */
export const tube = (mat, a, b, r) => {
  const l = len(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const n = [(b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l];
  return {
    mat,
    d: (px, py, pz) => {
      const [ox, oy, oz] = [px - a[0], py - a[1], pz - a[2]];
      const h = ox * n[0] + oy * n[1] + oz * n[2];
      const side = Math.sqrt(Math.max(0, ox * ox + oy * oy + oz * oz - h * h)) - r;
      const end = Math.abs(h - l / 2) - l / 2;
      return Math.min(Math.max(side, end), 0) + len(Math.max(side, 0), Math.max(end, 0));
    },
  };
};
export const ring = (mat, x, y, z, R, r, axis = 'z') => ({
  mat,
  d: (px, py, pz) => {
    const [ox, oy, oz] = [px - x, py - y, pz - z];
    const [a, b, h] = axis === 'z' ? [ox, oy, oz] : axis === 'x' ? [oy, oz, ox] : [ox, oz, oy];
    return len(len(a, b) - R, h) - r;
  },
});

function hash(x, y, z) {
  const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return h - Math.floor(h);
}

/**
 * Renders a list of shapes to a pixel sprite.
 * @param yaw facing angle in radians, clockwise on screen from east
 * @returns {{color: Sprite, normal: Sprite, glow: Sprite|null, depth: Float32Array}} depth is the distance from the camera, Infinity where empty
 */
export function renderModel(shapes, { w, h, ox = w / 2, oy = h / 2, yaw = 0, wear = 0.12, outline = true }) {
  const color = new Sprite(w, h);
  const normal = new Sprite(w, h);
  const glow = new Sprite(w, h);
  let glows = false;
  const [cy, sy] = [Math.cos(yaw), Math.sin(yaw)];
  const ramps = Object.fromEntries(Object.entries(RAMPS).map(([k, r]) => [k, r.map(hex)]));
  const depth = new Float32Array(w * h).fill(Infinity);
  let hit = null;
  const map = (x, y, z) => {
    const [lx, ly] = [x * cy + y * sy, -x * sy + y * cy];
    let best = Infinity;
    for (const s of shapes) {
      const d = s.d(lx, ly, z);
      if (d < best) [best, hit] = [d, s];
    }
    return best;
  };
  const FAR = 160;
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const u = i + 0.5 - ox;
      const v = j + 0.5 - oy;
      // Start point on the view plane, pulled back along the view ray.
      const [x0, y0, z0] = [u, v * CT + ST * FAR, -v * ST + CT * FAR];
      let t = 0;
      let d = 0;
      for (let n = 0; n < 90; n++) {
        d = map(x0, y0 - ST * t, z0 - CT * t);
        if (d < 0.04) break;
        t += d;
        if (t > FAR * 2) break;
      }
      if (d >= 0.3 || t > FAR * 2) continue;
      const [x, y, z] = [x0, y0 - ST * t, z0 - CT * t];
      const shape = hit;
      const e = 0.35;
      let nx = map(x + e, y, z) - map(x - e, y, z);
      let ny = map(x, y + e, z) - map(x, y - e, z);
      let nz = map(x, y, z + e) - map(x, y, z - e);
      const l = len(nx, ny, nz) || 1;
      [nx, ny, nz] = [nx / l, ny / l, nz / l];
      const ao = Math.max(0, Math.min(1, map(x + nx * 4, y + ny * 4, z + nz * 4) / 4));
      const index = j * w + i;
      depth[index] = t;

      const light = Math.max(0, nx * -0.4 + ny * 0.25 + nz * 0.88);
      const [lx, ly] = [x * cy + y * sy, -x * sy + y * cy];
      const worn = (hash(Math.round(lx), Math.round(ly), Math.round(z)) - 0.5) * wear;
      const shade = 0.12 + light * 0.62 + ao * 0.24 + worn;
      const ramp = ramps[shape.mat];
      const level = Math.max(0, Math.min(4, Math.round(shade * 4.4 - 0.2 + BAYER[(j % 4) * 4 + (i % 4)] * 0.45)));
      color.set(i, j, ramp[level]);
      if (EMISSIVE.has(shape.mat)) {
        glow.set(i, j, ramp[level]);
        glows = true;
      }
      // Into screen space: right, up, toward the camera.
      const up = -(ny * CT - nz * ST);
      const out = ny * ST + nz * CT;
      normal.set(i, j, encodeNormal(nx, up, out));
    }
  }
  if (outline) {
    // Dark creases where one part passes in front of another.
    const ink = hex(INK);
    for (let j = 1; j < h; j++) {
      for (let i = 1; i < w; i++) {
        const c = depth[j * w + i];
        if (c === Infinity || glow.alpha(i, j)) continue;
        const near = Math.min(depth[j * w + i - 1], depth[(j - 1) * w + i]);
        if (near !== Infinity && c - near > 5) color.set(i, j, ink);
      }
    }
    color.outline(INK);
  }
  fillNormals(color, normal);
  return { color, normal, glow: glows ? glow : null, depth };
}

export function encodeNormal(x, y, z) {
  return [x, y, z].map((v) => Math.max(0, Math.min(255, Math.round(v * 127.5 + 127.5)))).concat(255);
}

/** Outline pixels have no surface, so they face the camera. */
export function fillNormals(color, normal) {
  for (let y = 0; y < color.h; y++) {
    for (let x = 0; x < color.w; x++) {
      if (color.alpha(x, y) && !normal.alpha(x, y)) normal.set(x, y, [128, 128, 255, 255]);
    }
  }
}

/** Adds a render to an atlas set under its name, with its _glow frame if it has one. */
export function addModel(set, name, shapes, options) {
  const r = renderModel(shapes, options);
  set.color[name] = r.color;
  set.normal[name] = r.normal;
  if (r.glow) {
    set.color[`${name}_glow`] = r.glow;
    const flat = new Sprite(r.glow.w, r.glow.h);
    fillNormals(r.glow, flat);
    set.normal[`${name}_glow`] = flat;
  }
}

export const newSet = () => ({ color: {}, normal: {} });
