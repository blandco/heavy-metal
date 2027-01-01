/** One drawing of a piece, as tools/art/avatars.mjs writes it: planes of color, normal, depth and glow. */
export interface PieceFrame {
  w: number;
  h: number;
  /** Where the frame starts in each plane. */
  offset: number;
  /** Pixels in each plane. */
  size: number;
  data: Uint8Array;
}
export interface Combined {
  w: number;
  h: number;
  color: Uint8ClampedArray<ArrayBuffer>;
  normal: Uint8ClampedArray<ArrayBuffer>;
  /** Only the pixels that light themselves, or null if none do. */
  glow: Uint8ClampedArray<ArrayBuffer> | null;
}

/** As in tools/art: the outline color, and how far back a part must be for a crease to be drawn on it. */
const INK = [0x0b, 0x1a, 0x24, 255] as const;
const CREASE = 5 * 128;
const FLAT = [128, 128, 255, 255] as const;

/** Keeps the nearest pixel of several pieces, then adds the creases and outline that tools/art gives a whole sprite. */
export function combineFrame(pieces: readonly PieceFrame[]): Combined {
  const { w, h } = pieces[0]!;
  const count = w * h;
  const [color, normal, glow] = [new Uint8ClampedArray(count * 4), new Uint8ClampedArray(count * 4), new Uint8ClampedArray(count * 4)];
  const depth = new Float32Array(count).fill(Infinity);
  let glows = false;
  for (let i = 0; i < count; i++) {
    let best: PieceFrame | null = null;
    for (const p of pieces) {
      const at = p.offset + i;
      const d = p.data[p.size * 6 + at]! * 256 + p.data[p.size * 7 + at]!;
      if (d > 0 && d < depth[i]!) [best, depth[i]] = [p, d];
    }
    if (!best) continue;
    const { data, size } = best;
    const at = best.offset + i;
    for (let c = 0; c < 3; c++) {
      color[i * 4 + c] = data[size * c + at]!;
      normal[i * 4 + c] = data[size * (3 + c) + at]!;
    }
    color[i * 4 + 3] = normal[i * 4 + 3] = 255;
    if (data[size * 8 + at]) {
      glow.set(color.subarray(i * 4, i * 4 + 4), i * 4);
      glows = true;
    }
  }
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && depth[y * w + x] !== Infinity;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (depth[i] === Infinity) {
        if (!solid(x - 1, y) && !solid(x + 1, y) && !solid(x, y - 1) && !solid(x, y + 1)) continue;
        color.set(INK, i * 4);
        normal.set(FLAT, i * 4);
      } else if (x > 0 && y > 0 && !glow[i * 4 + 3]) {
        const near = Math.min(depth[i - 1]!, depth[i - w]!);
        if (near !== Infinity && depth[i]! - near > CREASE) color.set(INK, i * 4);
      }
    }
  }
  return { w, h, color, normal, glow: glows ? glow : null };
}
