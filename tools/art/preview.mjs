// Contact sheet for checking art: node tools/art/preview.mjs <out.png> <scale> <atlas:regex>...
import { readFileSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';

const [out, scaleArg, ...queries] = process.argv.slice(2);
const scale = Number(scaleArg);
const root = new URL('../../public/atlases/', import.meta.url);
const W = 1400;
const items = [];
let [x, y, shelf] = [4, 4, 0];
for (const q of queries) {
  const [atlas, pattern] = [q.slice(0, q.indexOf(':')), new RegExp(q.slice(q.indexOf(':') + 1))];
  const png = PNG.sync.read(readFileSync(new URL(`${atlas}.png`, root)));
  const { frames } = JSON.parse(readFileSync(new URL(`${atlas.replace(/_n$/, '')}.json`, root)));
  for (const [name, { frame: f }] of Object.entries(frames)) {
    if (!pattern.test(name)) continue;
    if (x + f.w * scale + 4 > W) [x, y, shelf] = [4, y + shelf + 4, 0];
    items.push({ png, f, x, y });
    x += f.w * scale + 4;
    shelf = Math.max(shelf, f.h * scale);
  }
}
const sheet = new PNG({ width: W, height: y + shelf + 4 });
for (let i = 0; i < sheet.data.length; i += 4) sheet.data.set([112, 132, 138, 255], i);
for (const { png, f, x: ox, y: oy } of items) {
  for (let py = 0; py < f.h * scale; py++) {
    for (let px = 0; px < f.w * scale; px++) {
      const s = ((f.y + Math.floor(py / scale)) * png.width + f.x + Math.floor(px / scale)) * 4;
      const d = ((oy + py) * W + ox + px) * 4;
      const a = png.data[s + 3] / 255;
      for (let c = 0; c < 3; c++) sheet.data[d + c] = sheet.data[d + c] * (1 - a) + png.data[s + c] * a;
    }
  }
}
writeFileSync(out, PNG.sync.write(sheet));
