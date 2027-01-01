import type Phaser from 'phaser';
import sprites from '../data/sprites.json';
import { TILE, type Level } from '../sim/level';
import { VIEW_H } from '../sim/world';
import { QUALITY, settings } from '../settings';
import { DEPTH, actorDepth } from './depth';
import type { LightRig } from './lights';
import { themeOf } from './theme';

const ROWS = Math.ceil(VIEW_H / TILE) + 3;
const SLAG_LIGHT = 0xff7a1a;
const BELTS: Record<string, string> = { '^': 'n', v: 's', '<': 'w', '>': 'e' };
const PROPS: Record<string, string> = { c: 'crystal', k: 'crate', p: 'pillar', o: 'boulder' };

interface Cell {
  floor: Phaser.GameObjects.Image;
  over: Phaser.GameObjects.Image;
  edge: Phaser.GameObjects.Image;
  prop: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Image;
  mirror: Phaser.GameObjects.Image;
}

/** Steady pseudo-random pick, so a tile always looks the same. */
const pick = (c: number, r: number, n: number) => Math.abs(Math.imul(c * 73856093, 19349663) ^ Math.imul(r, 83492791)) % n;

/** Draws the tile grid with a recycled band of images that follows the camera. */
export class LevelView {
  private readonly cells: Cell[][];
  private readonly shownRow: number[] = new Array<number>(ROWS).fill(-1);
  private version = -1;
  private quality = settings.quality;
  private readonly theme;
  /** Props the tileset draws its own way; the rest come from the props atlas. */
  private readonly ownProps: Set<string>;

  constructor(scene: Phaser.Scene, private readonly level: Level) {
    this.theme = themeOf(level.data);
    const { tileset } = this.theme;
    // A boulder only ever falls in a theme that draws one.
    this.ownProps = new Set(Object.values(PROPS).filter((name) => scene.textures.get(tileset).has(`${name}_0`)));
    const firstFloor = `floor_${level.data.zones[0]!.floor}_0`;
    const image = (atlas: string, frame: string, depth: number) =>
      scene.add.image(0, 0, atlas, frame).setDepth(depth).setVisible(false);
    this.cells = Array.from({ length: ROWS }, () =>
      Array.from({ length: level.cols }, () => ({
        floor: image(tileset, firstFloor, DEPTH.floor).setPipeline('Light2D'),
        over: image(tileset, 'wall_top_0', DEPTH.wall).setPipeline('Light2D'),
        edge: image(tileset, 'wall_edge_1', DEPTH.wall + 0.1).setPipeline('Light2D'),
        prop: image('props', 'crate_0', DEPTH.actors).setPipeline('Light2D').setOrigin(...pair(sprites.tileProp.origin)),
        glow: image('props', 'crystal_0_glow', DEPTH.actors).setOrigin(...pair(sprites.tileProp.origin)).setAlpha(0.55),
        mirror: image('props', 'crystal_0', DEPTH.reflection).setFlipY(true).setAlpha(0.22)
          .setOrigin(0.5, 1 - sprites.tileProp.origin[1]!),
      })));
  }

  /** The mix of floor and light between two zones at a height in the level. */
  zoneAt(y: number): { ambient: { r: number; g: number; b: number }; lamps: number } {
    const zones = this.level.data.zones;
    const row = this.level.rows - y / TILE;
    let i = 0;
    while (i < zones.length - 1 && zones[i + 1]!.fromRow <= row) i++;
    const a = zones[i]!;
    const b = zones[i + 1] ?? a;
    // Blend over the last few rows before the next zone.
    const k = b === a ? 0 : Math.max(0, Math.min(1, 1 - (b.fromRow - row) / 9));
    const [ca, cb] = [parseColor(a.ambient), parseColor(b.ambient)];
    return {
      ambient: { r: ca.r + (cb.r - ca.r) * k, g: ca.g + (cb.g - ca.g) * k, b: ca.b + (cb.b - ca.b) * k },
      lamps: a.lamps + (b.lamps - a.lamps) * k,
    };
  }

  update(camY: number, rig: LightRig, time: number): void {
    const first = Math.floor(camY / TILE) - 1;
    const changed = this.version !== this.level.version || this.quality !== settings.quality;
    this.quality = settings.quality;
    this.version = this.level.version;
    for (let row = first; row < first + ROWS; row++) {
      const slot = ((row % ROWS) + ROWS) % ROWS;
      if (changed || this.shownRow[slot] !== row) {
        this.shownRow[slot] = row;
        for (let c = 0; c < this.level.cols; c++) this.paint(this.cells[slot]![c]!, c, row);
      }
      for (let c = 0; c < this.level.cols; c++) {
        const cell = this.cells[slot]![c]!;
        const tile = this.level.tileAt(c, row);
        const belt = BELTS[tile];
        if (belt) cell.over.setFrame(`belt_${belt}_${Math.floor(time * sprites.belt.framesPerSecond) % sprites.belt.frames}`);
        // A few low lights are enough to make a channel of slag glow on the walls.
        else if (tile === 's' && c % 3 === 1 && row % 2 === 0) rig.add((c + 0.5) * TILE, (row + 0.5) * TILE, 105, SLAG_LIGHT, 0.7 + Math.sin(time * 1.7 + c + row) * 0.1, 0.55);
        if (!cell.prop.visible) continue;
        const y = (row + 0.5) * TILE;
        const depth = actorDepth(y + 6, camY);
        cell.prop.setDepth(depth);
        cell.glow.setDepth(depth + 0.001);
        if (!cell.glow.visible) continue;
        const pulse = 0.85 + Math.sin(time * 2 + c * 1.7 + row) * 0.15;
        cell.glow.setAlpha(0.5 * pulse);
        rig.add((c + 0.5) * TILE, y - 6, 92, this.theme.propLight, 0.75 * pulse, 0.6 + pick(c, row, 10) / 40);
      }
    }
  }

  private floorName(row: number): string {
    const fromBottom = this.level.rows - row;
    let floor = this.level.data.zones[0]!.floor;
    for (const z of this.level.data.zones) if (z.fromRow <= fromBottom) floor = z.floor;
    return floor;
  }

  private paint(cell: Cell, c: number, r: number): void {
    const { level } = this;
    const inside = r >= 0 && r < level.rows;
    const tile = level.tileAt(c, r);
    const x = (c + 0.5) * TILE;
    const y = (r + 0.5) * TILE;
    const wall = tile === '#' || tile === '%';
    const t = sprites.terrain;
    const isWall = (cc: number, rr: number) => level.tileAt(cc, rr) === '#' || level.tileAt(cc, rr) === '%';

    cell.floor.setVisible(inside && !wall).setPosition(x, y);
    if (!wall) {
      const n = t.floorSheet;
      cell.floor.setFrame(`floor_${this.floorName(r)}_${(((r % n) + n) % n) * n + (c % n)}`);
    }

    const rail = tile === '=' ? 'rail_h' : tile === '|' ? 'rail_v' : null;
    cell.over.setPosition(x, y).setVisible(wall || tile === ',' || Boolean(rail) || tile in BELTS);
    cell.edge.setPosition(x, y).setVisible(false);
    if (tile === ',') {
      cell.over.setFrame(`rubble_${pick(c, r, t.variants)}`).setDepth(DEPTH.decal);
    } else if (tile in BELTS) {
      cell.over.setFrame(`belt_${BELTS[tile]}_0`).setDepth(DEPTH.decal);
    } else if (rail) {
      cell.over.setFrame(rail).setDepth(DEPTH.decal);
    } else if (wall) {
      cell.over.setDepth(DEPTH.wall);
      const face = !isWall(c, r + 1);
      if (tile === '%') cell.over.setFrame(`wall_cracked_${pick(c, r, t.variants)}`);
      else if (face) cell.over.setFrame(`wall_face_${pick(c, r, t.variants)}`);
      else cell.over.setFrame(`wall_top_${(((r % t.wallSheet) + t.wallSheet) % t.wallSheet) * t.wallSheet + (c % t.wallSheet)}`);
      const mask = (isWall(c, r - 1) ? 0 : 1) + (isWall(c + 1, r) || c === level.cols - 1 ? 0 : 2) + (isWall(c - 1, r) || c === 0 ? 0 : 4);
      if (mask > 0) cell.edge.setFrame(`wall_edge_${mask}`).setVisible(true);
    }

    const prop = PROPS[tile];
    cell.prop.setVisible(Boolean(prop)).setPosition(x, y);
    const crystal = tile === 'c';
    cell.glow.setVisible(crystal).setPosition(x, y);
    const wetBelow = level.tileAt(c, r + 1) === '~';
    cell.mirror.setVisible(Boolean(prop) && wetBelow && QUALITY[settings.quality].reflections).setPosition(x, y + 18);
    if (prop) {
      const frame = crystal ? `crystal_${pick(c, r, sprites.crystal.variants)}` : `${prop}_0`;
      const atlas = this.ownProps.has(prop) ? this.theme.tileset : 'props';
      cell.prop.setTexture(atlas, frame);
      cell.mirror.setTexture(atlas, frame);
      if (crystal) cell.glow.setTexture(atlas, `${frame}_glow`);
    }
  }

}

const pair = (o: number[]) => [o[0]!, o[1]!] as const;

const colors = new Map<string, { r: number; g: number; b: number }>();
function parseColor(css: string): { r: number; g: number; b: number } {
  let c = colors.get(css);
  if (!c) {
    const n = parseInt(css.slice(1), 16);
    c = { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 };
    colors.set(css, c);
  }
  return c;
}
