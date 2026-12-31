import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { PNG } from 'pngjs';

export const DIRS = ['e', 'se', 's', 'sw', 'w', 'nw', 'n', 'ne'];

export function hex(color) {
  const n = parseInt(color.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255];
}

export class Sprite {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.data = new Uint8Array(w * h * 4);
  }

  set(x, y, rgba) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.data.set(rgba, (y * this.w + x) * 4);
  }

  alpha(x, y) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return 0;
    return this.data[(y * this.w + x) * 4 + 3];
  }

  /** Paint every pixel whose center, rotated into local space, is inside the shape. */
  paint(shape, color, angle = 0) {
    const rgba = hex(color);
    const c = Math.cos(-angle);
    const s = Math.sin(-angle);
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const dx = x + 0.5 - this.w / 2;
        const dy = y + 0.5 - this.h / 2;
        if (shape(dx * c - dy * s, dx * s + dy * c)) this.set(x, y, rgba);
      }
    }
    return this;
  }

  /** One-pixel outline around everything opaque. */
  outline(color) {
    const rgba = hex(color);
    const edge = [];
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        if (this.alpha(x, y)) continue;
        if (this.alpha(x - 1, y) || this.alpha(x + 1, y) || this.alpha(x, y - 1) || this.alpha(x, y + 1)) {
          edge.push([x, y]);
        }
      }
    }
    for (const [x, y] of edge) this.set(x, y, rgba);
    return this;
  }
}

export const circle = (cx, cy, r) => (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
export const ellipse = (cx, cy, rx, ry) => (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
export const rect = (x0, y0, x1, y1) => (x, y) => x >= x0 && x < x1 && y >= y0 && y < y1;

/** Shelf-pack named sprites and write <name>.png and <name>.json (Phaser JSON hash). */
export function writeAtlas(outDir, name, sprites, width = 512) {
  const PAD = 2;
  let x = PAD;
  let y = PAD;
  let shelf = 0;
  const frames = {};
  const placed = [];
  const entries = Object.entries(sprites).sort((a, b) => b[1].h - a[1].h);
  for (const [frame, s] of entries) {
    if (x + s.w + PAD > width) {
      x = PAD;
      y += shelf + PAD;
      shelf = 0;
    }
    placed.push([s, x, y]);
    frames[frame] = {
      frame: { x, y, w: s.w, h: s.h },
      rotated: false,
      trimmed: false,
      spriteSourceSize: { x: 0, y: 0, w: s.w, h: s.h },
      sourceSize: { w: s.w, h: s.h },
    };
    x += s.w + PAD;
    shelf = Math.max(shelf, s.h);
  }
  const height = y + shelf + PAD;
  const png = new PNG({ width, height });
  png.data.fill(0);
  for (const [s, px, py] of placed) {
    for (let row = 0; row < s.h; row++) {
      png.data.set(s.data.subarray(row * s.w * 4, (row + 1) * s.w * 4), ((py + row) * width + px) * 4);
    }
  }
  const file = `${outDir}/${name}`;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.png`, PNG.sync.write(png));
  const meta = { image: `${name}.png`, format: 'RGBA8888', size: { w: width, h: height }, scale: '1' };
  writeFileSync(`${file}.json`, `${JSON.stringify({ frames, meta }, null, 1)}\n`);
  console.log(`${name}: ${entries.length} frames, ${width}x${height}`);
}
