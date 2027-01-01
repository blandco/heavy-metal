// Draws every sprite and writes public/atlases and public/fonts. See ART_GUIDE.md.
import { fileURLToPath } from 'node:url';
import { buildAvatars, buildIcons } from './avatars.mjs';
import { buildBottom } from './bottom.mjs';
import { buildEnemies, buildHeroes } from './characters.mjs';
import { buildFoundry } from './foundry.mjs';
import { buildFont, buildFx } from './fx.mjs';
import { writeAtlas, writeFont } from './lib.mjs';
import { buildProps } from './props.mjs';
import { buildSeam } from './seam.mjs';
import { buildTerrain } from './terrain.mjs';

const atlases = fileURLToPath(new URL('../../public/atlases', import.meta.url));
const fonts = fileURLToPath(new URL('../../public/fonts', import.meta.url));

const site = fileURLToPath(new URL('../../public', import.meta.url));

const lit = (name, build) => () => {
  const set = build();
  writeAtlas(atlases, name, set.color, { width: 2048, normals: set.normal });
};
const SHEETS = {
  heroes: lit('heroes', buildHeroes),
  avatars: () => buildAvatars(atlases),
  icons: () => buildIcons(site),
  enemies: lit('enemies', buildEnemies),
  props: lit('props', buildProps),
  terrain: lit('terrain', buildTerrain),
  foundry: lit('foundry', buildFoundry),
  seam: lit('seam', buildSeam),
  bottom: lit('bottom', buildBottom),
  fx: () => writeAtlas(atlases, 'fx', buildFx()),
  fonts() {
    writeFont(fonts, 'small', buildFont(1, '#ffffff', '#ffffff', false), { width: 128, advance: 6, lineHeight: 10 });
    writeFont(fonts, 'medium', buildFont(2, '#ffffff', '#cfdadc', false), { width: 256, advance: 12, lineHeight: 18 });
    writeFont(fonts, 'big', buildFont(6, '#ffe79c', '#ee6a14', true), { width: 512, advance: 34, lineHeight: 50 });
    writeFont(fonts, 'chrome', buildFont(6, '#ffffff', '#5f727b', true, '#8a1408'), { width: 512, advance: 34, lineHeight: 50 });
  },
};

// "npm run art" draws everything; "npm run art seam fx" only those.
const wanted = process.argv.slice(2);
for (const name of wanted) if (!(name in SHEETS)) throw new Error(`No sheet called "${name}". Try: ${Object.keys(SHEETS).join(', ')}`);
for (const [name, draw] of Object.entries(SHEETS)) if (wanted.length === 0 || wanted.includes(name)) draw();
