// Draws every sprite and writes public/atlases and public/fonts. See ART_GUIDE.md.
import { fileURLToPath } from 'node:url';
import { buildEnemies, buildHeroes } from './characters.mjs';
import { buildFoundry } from './foundry.mjs';
import { buildFont, buildFx } from './fx.mjs';
import { writeAtlas, writeFont } from './lib.mjs';
import { buildProps } from './props.mjs';
import { buildTerrain } from './terrain.mjs';

const atlases = fileURLToPath(new URL('../../public/atlases', import.meta.url));
const fonts = fileURLToPath(new URL('../../public/fonts', import.meta.url));

const lit = (name, set) => writeAtlas(atlases, name, set.color, { width: 2048, normals: set.normal });
lit('heroes', buildHeroes());
lit('enemies', buildEnemies());
lit('props', buildProps());
lit('terrain', buildTerrain());
lit('foundry', buildFoundry());
writeAtlas(atlases, 'fx', buildFx());
writeFont(fonts, 'small', buildFont(1, '#ffffff', '#ffffff', false), { width: 128, advance: 6, lineHeight: 10 });
writeFont(fonts, 'medium', buildFont(2, '#ffffff', '#cfdadc', false), { width: 256, advance: 12, lineHeight: 18 });
writeFont(fonts, 'big', buildFont(6, '#ffe79c', '#ee6a14', true), { width: 512, advance: 34, lineHeight: 50 });
writeFont(fonts, 'chrome', buildFont(6, '#ffffff', '#5f727b', true, '#8a1408'), { width: 512, advance: 34, lineHeight: 50 });
