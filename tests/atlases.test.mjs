import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';


const names = readFileSync('src/data/atlases.json', 'utf8').match(/heroes|enemies|props|terrain|foundry|fx/g);

describe.each([...new Set(names)])('atlas %s', (name) => {
  it('has something drawn in every frame', () => {
    const png = PNG.sync.read(readFileSync(`public/atlases/${name}.png`));
    const { frames } = JSON.parse(readFileSync(`public/atlases/${name}.json`, 'utf8'));
    const empty = Object.entries(frames).filter(([frame, { frame: r }]) => {
      if (frame.endsWith('_glow')) return false;
      let drawn = 0;
      for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (png.data[(y * png.width + x) * 4 + 3] > 0) drawn++;
      return drawn < Math.min(4, r.w * r.h);
    });
    expect(empty.map(([frame]) => frame)).toEqual([]);
  });
});
