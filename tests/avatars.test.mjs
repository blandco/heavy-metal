import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { Part } from '../src/render/avatar-parts';
import { combineParts } from '../src/render/outfit';
import { heroFeet } from '../tools/art/characters.mjs';
import { wornFrames } from '../tools/art/avatars.mjs';
import { ball } from '../tools/art/sdf.mjs';

const read = (name) => readFileSync(`public/atlases/${name}`);
const json = (name) => JSON.parse(read(name));
const part = (name) => new Part(json(`avatars/${name}.json`), new Uint8Array(inflateSync(read(`avatars/${name}.bin`))));
const { trophies, plain } = JSON.parse(readFileSync('src/data/trophies.json', 'utf8'));
const DIRS = ['e', 'se', 's', 'sw', 'w', 'nw', 'n', 'ne'];
const AVATARS = ['diver', 'welder', 'prospector'];
const heroes = json('heroes.json').frames;
const heroFrames = Object.keys(heroes).filter((n) => n.startsWith('hero1_') && !n.endsWith('_glow')).map((n) => n.slice(6));
const drawn = (piece) => {
  let n = 0;
  for (let i = 0; i < piece.w * piece.h; i++) if (piece.data[piece.size * 6 + piece.offset + i]) n++;
  return n;
};

describe('avatar pieces', () => {
  it.each(AVATARS)('%s has every frame the game draws', (name) => {
    expect(part(name).frames.sort()).toEqual([...heroFrames].sort());
  });

  it.each(trophies.map((t) => t.boss))('%s can be worn, shown and announced', (boss) => {
    const p = part(boss);
    const torso = DIRS.map((dir) => `torso_${dir}`);
    const legs = heroFrames.filter((f) => f.startsWith('legs_'));
    // Worn on the body, the legs or both, but never in only some directions or steps.
    const worn = [torso, legs].filter((names) => names.some((n) => p.frame(n)));
    expect(worn.length).toBeGreaterThan(0);
    for (const name of worn.flat()) expect(drawn(p.frame(name))).toBeGreaterThan(20);
    expect(drawn(p.frame('down_0'))).toBeGreaterThan(20);
    expect(json('trophies.json').frames[boss]).toBeDefined();
  });

  it('boots can be drawn so they follow the feet', () => {
    const boots = (phase, moving) => heroFeet(phase, moving).map((f) => ball('hot', f.swing + 1.5, f.y, 3 + f.lift, 7));
    const frames = wornFrames({ legs: boots, fallen: [ball('hot', -26, -9, 4, 6)] });
    expect(Object.keys(frames).sort()).toEqual(heroFrames.filter((f) => !f.startsWith('torso_')).sort());
    expect(frames.legs_walk_e_2.color.data).not.toEqual(frames.legs_walk_e_6.color.data);
  });

  it('all have a portrait', () => {
    const portraits = part('portraits');
    for (const name of [...AVATARS, ...Object.values(plain), ...trophies.map((t) => t.boss)]) expect(drawn(portraits.frame(name))).toBeGreaterThan(100);
  });
});

it('the plain Diver, put together from pieces, looks like the standard diver', () => {
  const sheets = { color: PNG.sync.read(read('heroes.png')), normal: PNG.sync.read(read('heroes_n.png')) };
  let [pixels, different, glows] = [0, 0, 0];
  for (const [name, look] of combineParts([part('diver'), part('lamp')])) {
    const { frame } = heroes[`hero1_${name}`];
    expect(Boolean(look.glow)).toBe(`hero1_${name}_glow` in heroes);
    if (look.glow) glows++;
    for (let i = 0; i < look.w * look.h; i++) {
      const at = ((frame.y + Math.floor(i / look.w)) * sheets.color.width + frame.x + (i % look.w)) * 4;
      if (!look.color[i * 4 + 3] && !sheets.color.data[at + 3]) continue;
      pixels++;
      const off = (mine, sheet) => [0, 1, 2, 3].some((c) => Math.abs(mine[i * 4 + c] - sheet.data[at + c]) > 90);
      if (off(look.color, sheets.color) || off(look.normal, sheets.normal)) different++;
    }
  }
  expect(glows).toBe(24);
  expect(pixels).toBeGreaterThan(50000);
  expect(different / pixels).toBeLessThan(0.005);
});
