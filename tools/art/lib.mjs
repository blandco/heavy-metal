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

const PAD = 2;

/** Shelf-packs same-named sprites, so color and normal sheets line up exactly. */
function pack(sprites, width) {
  let [x, y, shelf] = [PAD, PAD, 0];
  const placed = [];
  const entries = Object.entries(sprites).sort((a, b) => b[1].h - a[1].h || (a[0] < b[0] ? -1 : 1));
  for (const [name, s] of entries) {
    if (x + s.w + PAD > width) [x, y, shelf] = [PAD, y + shelf + PAD, 0];
    placed.push({ name, s, x, y });
    x += s.w + PAD;
    shelf = Math.max(shelf, s.h);
  }
  return { placed, height: y + shelf + PAD };
}

function writeSheet(file, placed, width, height, pick, fill) {
  const png = new PNG({ width, height });
  for (let i = 0; i < png.data.length; i += 4) png.data.set(fill, i);
  for (const { name, s, x, y } of placed) {
    const { data } = pick(name);
    for (let row = 0; row < s.h; row++) {
      png.data.set(data.subarray(row * s.w * 4, (row + 1) * s.w * 4), ((y + row) * width + x) * 4);
    }
  }
  writeFileSync(file, PNG.sync.write(png));
}

/** Writes one sprite as a PNG of its own. */
export function writeImage(file, sprite) {
  const png = new PNG({ width: sprite.w, height: sprite.h });
  png.data.set(sprite.data);
  writeFileSync(file, PNG.sync.write(png));
  console.log(`${file.split('/').at(-1)}: ${sprite.w}x${sprite.h}`);
}

/** Writes <name>.png and <name>.json (Phaser JSON hash), plus <name>_n.png when given normals. */
export function writeAtlas(outDir, name, sprites, { width = 1024, normals = null } = {}) {
  mkdirSync(outDir, { recursive: true });
  const { placed, height } = pack(sprites, width);
  const frames = {};
  for (const { name: frame, s, x, y } of placed) {
    const size = { w: s.w, h: s.h };
    frames[frame] = { frame: { x, y, ...size }, rotated: false, trimmed: false, spriteSourceSize: { x: 0, y: 0, ...size }, sourceSize: size };
  }
  writeSheet(`${outDir}/${name}.png`, placed, width, height, (n) => sprites[n], [0, 0, 0, 0]);
  if (normals) writeSheet(`${outDir}/${name}_n.png`, placed, width, height, (n) => normals[n], [128, 128, 255, 255]);
  const meta = { image: `${name}.png`, format: 'RGBA8888', size: { w: width, h: height }, scale: '1' };
  writeFileSync(`${outDir}/${name}.json`, `${JSON.stringify({ frames, meta })}\n`);
  console.log(`${name}: ${placed.length} frames, ${width}x${height}${normals ? ', with normals' : ''}`);
}

/** Writes a font sheet and its BMFont XML description. */
export function writeFont(outDir, name, glyphs, { width = 512, advance, lineHeight }) {
  mkdirSync(outDir, { recursive: true });
  const { placed, height } = pack(glyphs, width);
  writeSheet(`${outDir}/${name}.png`, placed, width, height, (n) => glyphs[n], [0, 0, 0, 0]);
  const chars = placed.map(({ name: c, s, x, y }) =>
    `<char id="${c.charCodeAt(0)}" x="${x}" y="${y}" width="${s.w}" height="${s.h}" xoffset="0" yoffset="0" xadvance="${advance}" page="0" chnl="15"/>`);
  chars.push(`<char id="32" x="0" y="0" width="0" height="0" xoffset="0" yoffset="0" xadvance="${advance}" page="0" chnl="15"/>`);
  writeFileSync(`${outDir}/${name}.xml`,
    `<?xml version="1.0"?>\n<font><info face="${name}" size="${lineHeight}"/><common lineHeight="${lineHeight}" base="${lineHeight}" scaleW="${width}" scaleH="${height}" pages="1"/>`
    + `<pages><page id="0" file="${name}.png"/></pages><chars count="${chars.length}">\n${chars.join('\n')}\n</chars></font>\n`);
  console.log(`font ${name}: ${placed.length} glyphs`);
}
