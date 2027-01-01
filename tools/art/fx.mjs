import { DIRS, Sprite, circle, ellipse, hex, rect } from './lib.mjs';
import { INK } from './palette.mjs';

function rand(i, s) {
  const h = Math.sin(i * 127.1 + s * 311.7) * 43758.5453;
  return h - Math.floor(h);
}

/** White pixels with a computed alpha; tinted in game. */
function mask(w, h, alpha) {
  const s = new Sprite(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = Math.max(0, Math.min(1, alpha(x + 0.5 - w / 2, y + 0.5 - h / 2)));
      if (a > 0) s.set(x, y, [255, 255, 255, Math.round(a * 255)]);
    }
  }
  return s;
}

/** A comic-book impact star: jagged, offset ink shadow, bright rim, dotted center. */
function comicBurst(w, h, spikes, seed, [edge, rim, center, dot] = ['#ee6a14', '#fff6d0', '#125260', '#1f7f88']) {
  // Spikes vary in length and spacing so it looks cut by hand.
  const points = Array.from({ length: spikes * 2 }, (_, i) => {
    const a = ((i + (rand(i, seed) - 0.5) * 0.5) / (spikes * 2)) * Math.PI * 2;
    const r = i % 2 ? 0.66 + rand(i, seed + 1) * 0.06 : 0.84 + rand(i, seed + 2) * 0.16;
    return [Math.cos(a) * r * (w / 2 - 8), Math.sin(a) * r * (h / 2 - 8)];
  });
  const star = (inset, dx = 0, dy = 0) => {
    const [kx, ky] = [1 - inset / (w / 2), 1 - inset / (h / 2)];
    const p = points.map(([x, y]) => [x * kx + dx, y * ky + dy]);
    return (x, y) => {
      let inside = false;
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
        const [[xi, yi], [xj, yj]] = [p[i], p[j]];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
      return inside;
    };
  };
  const core = star(13);
  // Halftone dots shrink toward the middle, where the word sits.
  const dots = (x, y) => {
    if (!core(x, y)) return false;
    const row = Math.floor(y / 5);
    const [cx, cy] = [((x + (row & 1) * 5) % 10 + 10) % 10 - 5, ((y % 5) + 5) % 5 - 2.5];
    return Math.hypot(cx, cy) < Math.hypot(x / (w / 2), y / (h / 2)) * 3.4 - 0.4;
  };
  return new Sprite(w, h).paint(star(0, 4, 5), INK).paint(star(0), edge).paint(star(6), rim)
    .paint(core, center).paint(dots, dot).outline(INK);
}

export function buildFx() {
  const fx = {};
  DIRS.forEach((dir, d) => {
    const a = (d * Math.PI) / 4;
    fx[`bullet_rivetGun_${dir}`] = new Sprite(18, 18)
      .paint(ellipse(0, 0, 6.4, 2.8), '#ff7a1a', a).paint(ellipse(1, 0, 4.4, 1.6), '#fff3c4', a).outline(INK);
    fx[`bullet_brineCutter_${dir}`] = new Sprite(28, 28)
      .paint((x, y) => Math.hypot(x + 6, y) < 13 && Math.hypot(x + 10, y) > 12.5, '#39a9aa', a)
      .paint((x, y) => Math.hypot(x + 6, y) < 12 && Math.hypot(x + 9, y) > 12.2 && Math.abs(y) < 8, '#d9f6ee', a);
    fx[`bullet_heavyMetal_${dir}`] = new Sprite(64, 64)
      .paint(ellipse(-8, 0, 21, 13), '#d94a0a', a).paint(ellipse(-3, 0, 19, 15), '#ff7a1a', a)
      .paint(ellipse(2, 0, 15, 12), '#ffd873', a).paint(ellipse(5, 0, 10, 8), '#ffffff', a);
    for (let f = 0; f < 3; f++) {
      const k = [1, 0.8, 0.5][f];
      fx[`muzzle_${dir}_${f}`] = new Sprite(40, 40)
        .paint(ellipse(6 * k, 0, 12 * k, 5 * k), '#ff7a1a', a).paint(ellipse(1, 0, 3.4 * k, 10 * k), '#ff7a1a', a)
        .paint(ellipse(5 * k, 0, 8 * k, 3 * k), '#ffe79c', a).paint(ellipse(2 * k, 0, 4 * k, 2.4 * k), '#ffffff', a);
    }
  });
  // Enemy shots: hot pink-red with a white core and a dark rim. Nothing else uses this color.
  for (let f = 0; f < 2; f++) {
    fx[`enemy_bullet_${f}`] = new Sprite(16, 16)
      .paint(circle(0, 0, 5.6), f ? '#ff5a86' : '#ff2a5f').paint(circle(0, 0, f ? 3.6 : 3), '#ffffff').outline(INK);
  }
  for (let f = 0; f < 8; f++) {
    const t = f / 7;
    const s = new Sprite(64, 64);
    const blobs = Array.from({ length: 11 }, (_, i) => {
      const a = rand(i, 1) * Math.PI * 2;
      const r = rand(i, 2) * 17 * (0.5 + t * 0.9);
      return [Math.cos(a) * r, Math.sin(a) * r - t * 5, (7 + rand(i, 3) * 9) * Math.sin((t * 0.62 + 0.28) * Math.PI) ** 0.7];
    });
    const layer = (scale, color, dy = 0) => blobs.forEach(([x, y, r]) => r * scale > 0.8 && s.paint(circle(x, y + dy, r * scale), color));
    layer(1.12, t > 0.5 ? '#3a1a10' : '#b84a0c');
    layer(0.95, t > 0.6 ? '#62301a' : '#ee6a14');
    if (t < 0.75) layer(0.68, t > 0.45 ? '#b84a0c' : '#ffa63d', -1);
    if (t < 0.5) layer(0.45, '#fff3c4', -2);
    fx[`explosion_${f}`] = s;
  }
  for (let f = 0; f < 5; f++) {
    fx[`smoke_${f}`] = mask(32, 32, (x, y) => {
      let a = 0;
      for (let i = 0; i < 6; i++) a = Math.max(a, 1 - Math.hypot(x - (rand(i, 7) - 0.5) * 12, y - (rand(i, 8) - 0.5) * 12) / (5 + f * 1.3));
      return a > 0.15 + f * 0.1 ? 0.75 - f * 0.12 : 0;
    });
    fx[`splash_${f}`] = mask(32, 24, (x, y) => {
      const d = Math.abs(Math.hypot(x, y * 1.6) - (3 + f * 2.8));
      return d < 1 ? 0.9 - f * 0.17 : 0;
    });
  }
  fx.spark = new Sprite(3, 3).paint(circle(0, 0, 1.6), '#ffffff');
  fx.pixel = new Sprite(2, 2).paint(() => true, '#ffffff');
  for (let f = 0; f < 4; f++) {
    fx[`shard_${f}`] = new Sprite(9, 9).paint((x, y) => Math.abs(x * Math.cos(f * 0.8) + y * Math.sin(f * 0.8)) < 1.3 + (f % 2) && Math.hypot(x, y) < 3.6, '#ffffff').outline(INK);
    fx[`casing_${f}`] = new Sprite(8, 8).paint((x, y) => rect(-2.5, -1, 2.5, 1)(x, y), '#e6bd62', (f * Math.PI) / 4);
  }
  fx.reticle = new Sprite(15, 15).paint((x, y) => (Math.abs(x) < 1 || Math.abs(y) < 1) && Math.hypot(x, y) > 2.6 && Math.hypot(x, y) < 6.6, '#ff8f33').outline(INK);
  fx.arrow = new Sprite(24, 16).paint((x, y) => Math.abs(x) < y + 7 && Math.abs(x) > y - 2 && y < 6, '#ff8f33').outline(INK);
  // Banded falloff keeps glows chunky instead of smooth.
  const banded = (v, n) => Math.floor(v * n) / n;
  fx.glow = mask(128, 128, (x, y) => banded(Math.max(0, 1 - Math.hypot(x, y) / 64) ** 2, 14));
  fx.ring = mask(128, 128, (x, y) => { const d = Math.hypot(x, y); return d < 62 && d > 56 ? 1 : d <= 56 && d > 46 ? (d - 46) / 30 : 0; });
  fx.shaft = mask(96, 192, (x, y) => {
    const half = 14 + ((y + 96) / 192) * 30;
    return (1 - Math.abs(x) / half) * (1 - (y + 96) / 192) * 0.9;
  });
  fx.shadow = mask(48, 28, (x, y) => (Math.hypot(x / 21, y / 12) < 1 ? 1 : 0));
  fx.scorch_0 = mask(72, 56, (x, y) => {
    const a = Math.atan2(y * 1.3, x);
    const edge = 21 + Math.sin(a * 5) * 4 + Math.sin(a * 11 + 1) * 3;
    const d = Math.hypot(x, y * 1.3);
    return d < edge * 0.55 ? 0.62 : d < edge ? 0.36 : 0;
  });
  fx.scorch_1 = mask(40, 32, (x, y) => (Math.hypot(x, y * 1.3) < 12 + Math.sin(Math.atan2(y, x) * 7) * 3 ? 0.45 : 0));
  fx.warn = mask(48, 32, (x, y) => { const d = Math.hypot(x / 22, y / 14); return d < 1 && d > 0.84 ? 1 : d < 1 ? 0.25 : 0; });
  // A true circle on the floor, dashed: everything inside is about to be hit.
  fx.blast = mask(192, 192, (x, y) => {
    const d = Math.hypot(x, y);
    if (d > 90) return 0;
    return d > 87 ? (Math.floor(((Math.atan2(y, x) + Math.PI) / (Math.PI * 2)) * 32) % 2 ? 1 : 0.35) : 0.1;
  });
  // A bank of gas: soft lumps with a clear edge, because the edge is where it burns.
  for (let f = 0; f < 3; f++) {
    fx[`cloud_${f}`] = mask(148, 148, (x, y) => {
      let a = 0;
      for (let i = 0; i < 16; i++) {
        const t = (i / 16) * Math.PI * 2 + f * 0.13;
        const r = i % 2 ? 46 : 26;
        a = Math.max(a, 1 - Math.hypot(x - Math.cos(t) * r, y - Math.sin(t) * r) / (21 + rand(i, f + 90) * 7));
      }
      const d = Math.hypot(x, y);
      const body = a > 0.02 ? 0.34 + banded(a, 4) * 0.5 : d < 30 ? 0.4 : 0;
      return d > 67 ? 0 : Math.max(body, d > 65 ? 0.75 : 0);
    });
  }
  // Falling slag, tiled down a lane. Columns run at their own speeds.
  for (let f = 0; f < 4; f++) {
    fx[`pour_${f}`] = new Sprite(62, 64);
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 62; x++) {
        const edge = Math.min(x, 61 - x) - 1.5 - Math.sin((y / 64) * Math.PI * 4 + f * 1.57 + (x < 31 ? 0 : 2)) * 1.6;
        if (edge < 0) continue;
        const band = Math.floor(x / 4);
        const streak = (((y - f * 16 * (1 + (band % 3 === 0 ? 1 : 0)) + rand(band, 71) * 64) % 64) + 64) % 64;
        const v = edge < 3 ? 1 : streak < 14 ? 3 : streak < 30 ? 2 : rand(band, 72) > 0.7 ? 1 : 2;
        fx[`pour_${f}`].set(x, y, hex(['#b84a0c', '#d94a0a', '#ff7a1a', '#ffd873'][v]));
      }
    }
  }
  fx.burst_0 = comicBurst(372, 128, 17, 3);
  fx.burst_1 = comicBurst(492, 172, 21, 8);
  const hot = ['#8a1408', '#ffa63d', '#1a0b0a', '#6e1a0c'];
  fx.burst_metal_0 = comicBurst(372, 128, 17, 3, hot);
  fx.burst_metal_1 = comicBurst(432, 164, 21, 8, hot);
  // A figure eight: distance to a lemniscate, near enough at this size.
  fx.infinity = new Sprite(44, 22).paint((x, y) => {
    for (let i = 0; i < 90; i++) {
      const a = (i / 90) * Math.PI * 2;
      const k = 1 + Math.sin(a) ** 2;
      if (Math.hypot(x - (19 * Math.cos(a)) / k, y - (24 * Math.sin(a) * Math.cos(a)) / k) < 2.2) return true;
    }
    return false;
  }, '#ffa63d').outline(INK);
  fx.white = new Sprite(8, 8).paint(() => true, '#ffffff');
  return fx;
}

// ---- Fonts -------------------------------------------------------------------

const GLYPHS = {
  A: '01110100011000111111100011000110001', B: '11110100011000111110100011000111110', C: '01111100001000010000100001000001111',
  D: '11110100011000110001100011000111110', E: '11111100001000011110100001000011111', F: '11111100001000011110100001000010000',
  G: '01111100001000010011100011000101111', H: '10001100011000111111100011000110001', I: '11111001000010000100001000010011111',
  J: '00111000100001000010000101001001100', K: '10001100101010011000101001001010001', L: '10000100001000010000100001000011111',
  M: '10001110111010110101100011000110001', N: '10001110011010110011100011000110001', O: '01110100011000110001100011000101110',
  P: '11110100011000111110100001000010000', Q: '01110100011000110001101011001001101', R: '11110100011000111110101001001010001',
  S: '01111100001000001110000010000111110', T: '11111001000010000100001000010000100', U: '10001100011000110001100011000101110',
  V: '10001100011000110001100010101000100', W: '10001100011000110101101011101110001', X: '10001100010101000100010101000110001',
  Y: '10001100010101000100001000010000100', Z: '11111000010001000100010001000011111',
  0: '01110100011000110001100011000101110', 1: '00100011000010000100001000010001110', 2: '01110100010000100110010001000011111',
  3: '11110000010000101110000010000111110', 4: '00010001100101010010111110001000010', 5: '11111100001111000001000011000101110',
  6: '01110100001000011110100011000101110', 7: '11111000010001000100010000100001000', 8: '01110100011000101110100011000101110',
  9: '01110100011000101111000010000101110', '!': '00100001000010000100001000000000100', '?': '01110100010000100110001000000000100',
  '.': '00000000000000000000000000110001100', ',': '00000000000000000000001100010001000', ':': '00000011000110000000011000110000000',
  '-': '00000000000000011111000000000000000', '+': '00000001000010011111001000010000000', '/': '00001000010001000100010001000010000',
  '%': '11001110010001000100010001001110011', "'": '00100001000100000000000000000000000', '(': '00010001000100001000010000010000010',
  ')': '01000001000001000010000100010001000', '<': '00010001000100010000010000010000010', '>': '01000001000001000001000100010001000',
  '*': '00000101010111011111011101010100000', '=': '00000000001111100000111110000000000', '&': '01100100101010001000101011001001101',
  _: '00000000000000000000000000000011111',
};

/** Builds a font as glyph sprites. Colors fade from top to bottom. */
export function buildFont(scale, top, bottom, bevel, edge = '#6e2a0c') {
  const [w, h] = [5 * scale, 7 * scale];
  const glyphs = {};
  for (const [char, bits] of Object.entries(GLYPHS)) {
    const on = (x, y) => x >= 0 && y >= 0 && x < 5 && y < 7 && bits[y * 5 + x] === '1';
    const s = new Sprite(w + 2, h + 2 + (bevel ? 2 : 0));
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const [gx, gy] = [Math.floor(x / scale), Math.floor(y / scale)];
        if (!on(gx, gy)) {
          // Fill the notch where two strokes meet diagonally, so diagonals read as one line.
          const [fx, fy] = [x % scale, y % scale];
          const [sx, sy] = [fx < scale / 2 ? -1 : 1, fy < scale / 2 ? -1 : 1];
          const reach = (sx < 0 ? fx : scale - 1 - fx) + (sy < 0 ? fy : scale - 1 - fy);
          if (!bevel || reach > scale / 2 - 1 || !on(gx + sx, gy) || !on(gx, gy + sy) || on(gx + sx, gy + sy)) continue;
        } else if (bevel) {
          // Clip outer corners so large letters look cut from plate.
          const [fx, fy] = [x % scale, y % scale];
          const c = Math.floor(scale / 2) - 1;
          const [sx, sy] = [fx < scale / 2 ? -1 : 1, fy < scale / 2 ? -1 : 1];
          const [ex, ey] = [sx < 0 ? fx : scale - 1 - fx, sy < 0 ? fy : scale - 1 - fy];
          if (ex + ey < c && !on(gx + sx, gy) && !on(gx, gy + sy) && !on(gx + sx, gy + sy)) continue;
        }
        const t = y / h;
        let color = hex(top).map((v, i) => Math.round(v + (hex(bottom)[i] - v) * (bevel ? Math.floor(t * 6) / 6 : t)));
        if (bevel && !on(gx, Math.floor((y - 1) / scale)) && y % scale === 0) color = hex('#ffffff');
        s.set(x + 1, y + 1, color);
      }
    }
    if (bevel) {
      // A solid drop edge gives the letters weight.
      const drop = new Sprite(s.w, s.h);
      for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) if (s.alpha(x, y)) for (const d of [1, 2]) drop.set(x, y + d, hex(edge));
      for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) if (!s.alpha(x, y) && drop.alpha(x, y)) s.set(x, y, hex(edge));
    }
    glyphs[char] = s.outline(INK);
  }
  return glyphs;
}
