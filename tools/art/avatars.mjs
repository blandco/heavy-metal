import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { DOWN_YAW, GUNS, HERO, WALK_FRAMES, heroBody, heroDown, heroGun, heroHelmet, heroLamp, heroLegs, heroTanks, yawOf } from './characters.mjs';
import { DIRS, Sprite, hex, writeAtlas, writeImage } from './lib.mjs';
import { RAMPS } from './palette.mjs';
import { ball, box, renderModel, ring, rod } from './sdf.mjs';

// The avatars players choose from, and the trophies they wear. Each is drawn alone, with the distance of every
// pixel from the camera, and the game keeps the nearest pixel when it puts them together. See ART_GUIDE.md.

const AVATARS = {
  diver: { suit: 'orange', trim: 'dark', back: heroTanks('teal'), head: heroHelmet('brass'), fallen: [ball('brass', 14, 1, 8, 8), ball('glass', 15, 2, 12, 5.5)] },
  welder: {
    suit: 'cobalt', trim: 'iron', back: heroTanks('steel'),
    head: [
      ball('iron', 0, 0, 33, 8.6, 8.6, 8.4), box('steel', 7, 0, 32, 2.6, 7, 7, 1.6),
      box('dark', 9, 0, 34, 1.6, 5.6, 2.6, 0.6), box('aqua', 10, 0, 34, 1.2, 4.6, 1.3, 0.4),
    ],
  },
  prospector: {
    suit: 'moss', trim: 'wood',
    back: [
      box('wood', -11, 0, 20, 4.4, 8, 8, 2.4), rod('rust', [-11, -8, 30], [-11, 8, 30], 3),
      ring('brass', -11, -4, 30, 3, 0.9, 'y'), ring('brass', -11, 4, 30, 3, 0.9, 'y'),
    ],
    head: [
      ball('skin', 1, 0, 32, 7.2, 7.2, 7.4), ball('suit', 5.5, 0, 27.5, 4.6, 6.4, 5), ball('skin', 8.4, 0, 32, 1.9),
      ball('glass', 7, -3, 34.4, 2.4, 2.8, 2.4), ball('glass', 7, 3, 34.4, 2.4, 2.8, 2.4),
      ball('brass', 0, 0, 37, 8.6, 8.6, 6), ball('brass', 1.5, 0, 36.6, 11.2, 10.4, 1.7),
    ],
  },
};

/**
 * Keyed by boss, as in src/data/trophies.json. `at` is the height its icon is centered on.
 * `shapes` are worn on the body or head. Boots instead give `legs(phase, moving)`, placing their shapes with heroFeet
 * so they walk, and `fallen`, the shapes for the collapsed diver, whose feet are at (-26, -9, 4) and (-25, 11, 4).
 */
const TROPHIES = {
  dredger: {
    at: 40,
    shapes: [
      box('rust', -4, 0, 39.5, 5, 6, 2.2, 1.4), box('steel', -4, 0, 43.5, 5.5, 1.3, 3.6, 0.8),
      ball('salt', -4, -7.5, 36, 3.4), ball('salt', -4, 7.5, 36, 3.4), ball('salt', -9, 0, 39, 3),
    ],
  },
  foundryHeart: {
    at: 23,
    shapes: [
      ring('iron', 9.6, -2, 23.6, 5.8, 1.7, 'x'), ball('hot', 9.2, -2, 23.6, 5),
      // A vent between the tanks, so it shows from behind too.
      box('iron', -14.5, 0, 21, 1.8, 5.6, 6.6, 1), ball('hot', -15.8, 0, 21, 2.2, 4.2, 5.2),
    ],
    // The vent is left off the icon.
    icon: 2,
  },
  blindAuger: {
    at: 30,
    shapes: [-1, 1].flatMap((s) => [
      ball('iron', 0, s * 12.5, 25.5, 6.6), rod('steel', [0, s * 14, 28], [-1, s * 21, 37], 4.2, 0.6),
      ring('brass', 0, s * 14.6, 29, 3.9, 1), rod('steel', [5, s * 14, 27], [9, s * 18, 32], 2.4, 0.5),
    ]),
  },
  foreman: { at: 42, shapes: [box('brass', 5, 0, 41.5, 3.4, 4.6, 2.6, 1), ball('lamp', 8.4, 0, 42, 4.6), ring('brass', 8, 0, 42, 4.9, 1.2, 'x')] },
};

/** Lays standing shapes down, head to the east and face up, to match the collapsed diver. */
const laid = (shapes) => shapes.map((s) => ({ mat: s.mat, d: (x, y, z) => s.d(z - 8, -y, x + 19) }));

// Portraits are scaled up, turned a little and tipped back to face the camera.
const SCALE = 2.3;
const [TIP_C, TIP_S, TURN_C, TURN_S] = [Math.cos(0.72), Math.sin(0.72), Math.cos(0.38), Math.sin(0.38)];
const posed = (shapes, height, scale = SCALE) => shapes.map((s) => ({
  mat: s.mat,
  d: (px, py, pz) => {
    const [x, y, z] = [px / scale, py / scale, pz / scale];
    const [fx, up] = [x * TIP_C + z * TIP_S, -x * TIP_S + z * TIP_C];
    return s.d(fx * TURN_C + y * TURN_S, -fx * TURN_S + y * TURN_C, up + height) * scale;
  },
}));
const PORTRAIT = { w: 128, h: 128, yaw: Math.PI / 2, outline: false };
const portrait = (shapes) => renderModel(posed(shapes, 24), PORTRAIT);
const figure = { ...HERO, outline: false };

function avatarFrames({ suit, trim, back, head, fallen = laid(head) }) {
  const frames = {};
  DIRS.forEach((dir, d) => {
    const o = { ...figure, yaw: yawOf(d) };
    frames[`legs_idle_${dir}_0`] = renderModel(heroLegs(suit, 0, false), o);
    for (let f = 0; f < WALK_FRAMES; f++) frames[`legs_walk_${dir}_${f}`] = renderModel(heroLegs(suit, (f / WALK_FRAMES) * Math.PI * 2, true), o);
    for (const gun of GUNS) frames[`torso_${gun}_${dir}`] = renderModel([...heroBody(suit, trim), ...back, ...head, ...heroGun(gun)], o);
  });
  frames.down_0 = renderModel(heroDown(suit, fallen), { ...figure, yaw: DOWN_YAW });
  return frames;
}

/** Depth decides what a trophy is in front of, so one frame for each direction suits every gun. */
export function wornFrames({ shapes = [], legs, fallen = [] }, down = true) {
  const frames = {};
  DIRS.forEach((dir, d) => {
    const o = { ...figure, yaw: yawOf(d) };
    if (shapes.length) frames[`torso_${dir}`] = renderModel(shapes, o);
    if (!legs) return;
    frames[`legs_idle_${dir}_0`] = renderModel(legs(0, false), o);
    for (let f = 0; f < WALK_FRAMES; f++) frames[`legs_walk_${dir}_${f}`] = renderModel(legs((f / WALK_FRAMES) * Math.PI * 2, true), o);
  });
  if (down) frames.down_0 = renderModel([...laid(shapes), ...fallen], { ...figure, yaw: DOWN_YAW });
  return frames;
}

/**
 * Writes <name>.json, giving each frame's [width, height, offset], and <name>.bin: one deflated plane for each of
 * red, green, blue, normal x, y and z, depth high and low bytes (0 is empty), and glow.
 * Not a PNG, because browsers that resist tracking add noise to pixels read back from an image.
 */
function writePart(dir, name, renders) {
  const frames = {};
  let total = 0;
  for (const [frame, { color }] of Object.entries(renders)) {
    frames[frame] = [color.w, color.h, total];
    total += color.w * color.h;
  }
  const planes = Array.from({ length: 9 }, () => new Uint8Array(total));
  for (const [frame, { color, normal, glow, depth }] of Object.entries(renders)) {
    const [w, h, offset] = frames[frame];
    for (let i = 0; i < w * h; i++) {
      if (!color.data[i * 4 + 3]) continue;
      for (let c = 0; c < 3; c++) {
        planes[c][offset + i] = color.data[i * 4 + c];
        planes[3 + c][offset + i] = normal.data[i * 4 + c];
      }
      const d = Math.max(1, Math.min(65535, Math.round(depth[i] * 128)));
      planes[6][offset + i] = d >> 8;
      planes[7][offset + i] = d & 255;
      planes[8][offset + i] = glow?.data[i * 4 + 3] ? 255 : 0;
    }
  }
  const bin = deflateSync(Buffer.concat(planes), { level: 9 });
  writeFileSync(`${dir}/${name}.bin`, bin);
  writeFileSync(`${dir}/${name}.json`, `${JSON.stringify({ size: total, frames })}\n`);
  console.log(`avatars/${name}: ${Object.keys(frames).length} frames, ${Math.round(bin.length / 1024)} KB`);
}

export function buildAvatars(atlases) {
  const dir = `${atlases}/avatars`;
  mkdirSync(dir, { recursive: true });
  const portraits = {};
  for (const [name, avatar] of Object.entries(AVATARS)) {
    writePart(dir, name, avatarFrames(avatar));
    const { suit, trim, back, head } = avatar;
    portraits[name] = portrait([...heroLegs(suit, 0, false), ...heroBody(suit, trim), ...back, ...head, ...heroGun('rivet')]);
  }
  // Worn until a trophy takes its place. The collapsed diver has never shown it.
  writePart(dir, 'lamp', wornFrames({ shapes: heroLamp() }, false));
  portraits.lamp = portrait(heroLamp());
  const icons = {};
  for (const [boss, trophy] of Object.entries(TROPHIES)) {
    writePart(dir, boss, wornFrames(trophy));
    const shapes = [...(trophy.shapes ?? []), ...(trophy.legs?.(0, false) ?? [])];
    portraits[boss] = portrait(shapes);
    icons[boss] = renderModel(posed(shapes.slice(0, trophy.icon), trophy.at), { w: 112, h: 64, yaw: Math.PI / 2 }).color;
  }
  writePart(dir, 'portraits', portraits);
  writeAtlas(atlases, 'trophies', icons, { width: 256 });
}

/** The standard diver's helmet, for browser tabs and phone home screens. */
export function buildIcons(dir) {
  const small = renderModel(posed([...heroHelmet('brass'), ...heroLamp()], 34.6, 1.5), { w: 32, h: 32, yaw: Math.PI / 2 }).color;
  writeImage(`${dir}/favicon.png`, enlarge(small, 2));
  // Phones show this one on its own tile, so it has a background.
  const tile = new Sprite(36, 36);
  const back = hex(RAMPS.rock[1]);
  for (let y = 0; y < 36; y++) for (let x = 0; x < 36; x++) tile.set(x, y, small.alpha(x - 2, y - 2) ? small.data.slice(((y - 2) * 32 + x - 2) * 4, ((y - 2) * 32 + x - 2) * 4 + 4) : back);
  writeImage(`${dir}/apple-touch-icon.png`, enlarge(tile, 5));
}

function enlarge(s, k) {
  const out = new Sprite(s.w * k, s.h * k);
  for (let y = 0; y < out.h; y++) for (let x = 0; x < out.w; x++) {
    const i = (Math.floor(y / k) * s.w + Math.floor(x / k)) * 4;
    out.set(x, y, s.data.slice(i, i + 4));
  }
  return out;
}
