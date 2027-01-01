import scenery from '../data/scenery.json';
import type { BossId } from './bosses';
import type { ChallengeKind } from './challenges';
import type { EnemyKind, PickupKind } from './types';

export const TILE = 32;

export interface LevelData {
  name: string;
  /** Look: tiles, light and liquid. A key of themes.json. */
  theme?: string;
  boss?: string;
  music?: { level: string; boss: string };
  /** Which challenge each pad digit starts. */
  pads?: Record<string, string>;
  /** Shown once the shaft is cleared: on the ride down, or as the ending of the last one. */
  outro?: string;
  parSeconds?: number;
  /** Rows are counted from the bottom, where the players start. */
  zones: { fromRow: number; floor: string; ambient: string; lamps: number }[];
  waves: { row: number; kind: string; cols: number[]; pack?: number; behind?: boolean }[];
  /** Top row first, 20 characters each. */
  rows: string[];
}

/** A level's text fields, checked against what the game actually has. */
export interface LevelPlan {
  boss: BossId;
  pads: Record<string, ChallengeKind>;
}

export interface Placement {
  char: string;
  x: number;
  y: number;
}

interface TileRule {
  solid: boolean;
  /** null means indestructible. */
  hp: number | null;
  /** Ignores primary weapons. */
  heavy?: boolean;
  /** Hurts players who step in it. */
  burns?: boolean;
  /** Direction a conveyor carries players. */
  push?: readonly [number, number];
}

const TILES: Record<string, TileRule> = {
  '.': { solid: false, hp: null },
  '~': { solid: false, hp: null },
  ',': { solid: false, hp: null },
  's': { solid: false, hp: null, burns: true },
  '^': { solid: false, hp: null, push: [0, -1] },
  'v': { solid: false, hp: null, push: [0, 1] },
  '<': { solid: false, hp: null, push: [-1, 0] },
  '>': { solid: false, hp: null, push: [1, 0] },
  '=': { solid: false, hp: null },
  '|': { solid: false, hp: null },
  '#': { solid: true, hp: null },
  ...Object.fromEntries(Object.entries(scenery.tiles).map(([char, t]) => [char, { solid: true, ...t }])),
};

type Entity = { enemy: EnemyKind; tile?: string } | { pickup: PickupKind; tile?: string } | { pad: true; tile?: string };

/** Letters that place something, and the tile left under it (plain floor unless given). */
export const ENTITIES: Record<string, Entity> = {
  B: { enemy: 'bearer' }, L: { enemy: 'lobber' }, M: { enemy: 'mite' },
  W: { enemy: 'walker' }, T: { enemy: 'turret' }, D: { enemy: 'drill' },
  G: { enemy: 'gas' }, U: { enemy: 'lurker' }, F: { enemy: 'flitter' }, S: { enemy: 'snuffer' },
  x: { enemy: 'powder' }, X: { enemy: 'powder', tile: '=' }, V: { enemy: 'powder', tile: '|' },
  r: { pickup: 'rivetGun' }, b: { pickup: 'brineCutter' }, d: { pickup: 'charges' }, h: { pickup: 'armor' },
  1: { pad: true }, 2: { pad: true }, 3: { pad: true }, 4: { pad: true },
};

/** Tile grid plus the things placed on it. "," is rubble left by destroyed scenery. */
export class Level {
  readonly cols: number;
  readonly rows: number;
  readonly width: number;
  readonly height: number;
  readonly placements: Placement[] = [];
  /** Bumped whenever a tile changes, so views know to redraw. */
  version = 0;
  private readonly tiles: string[];
  private readonly hp: Float32Array;

  constructor(readonly data: LevelData) {
    this.rows = data.rows.length;
    this.cols = data.rows[0]!.length;
    this.width = this.cols * TILE;
    this.height = this.rows * TILE;
    this.tiles = [];
    data.rows.forEach((row, r) => {
      if (row.length !== this.cols) throw new Error(`Level row ${r} has ${row.length} tiles, not ${this.cols}`);
      [...row].forEach((char, c) => {
        const entity = ENTITIES[char];
        if (entity) {
          this.placements.push({ char, x: (c + 0.5) * TILE, y: (r + 0.5) * TILE });
          this.tiles.push(entity.tile ?? '.');
        } else {
          if (!TILES[char]) throw new Error(`Unknown tile "${char}" at row ${r}, column ${c}`);
          this.tiles.push(char);
        }
      });
    });
    this.hp = Float32Array.from(this.tiles, (t) => TILES[t]!.hp ?? 0);
  }

  tileAt(col: number, row: number): string {
    if (col < 0 || col >= this.cols || row < 0 || row >= this.rows) return '#';
    return this.tiles[row * this.cols + col]!;
  }

  tileAtPoint(x: number, y: number): string {
    return this.tileAt(Math.floor(x / TILE), Math.floor(y / TILE));
  }

  solidAt(col: number, row: number): boolean {
    return TILES[this.tileAt(col, row)]!.solid;
  }

  /** Open floor that is safe to stand on. */
  safeAt(col: number, row: number): boolean {
    const tile = TILES[this.tileAt(col, row)]!;
    return !tile.solid && !tile.burns;
  }

  /** Whether nothing solid stands between two points. */
  clearLine(x0: number, y0: number, x1: number, y1: number): boolean {
    const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 12);
    for (let i = 1; i < steps; i++) if (this.solidAtPoint(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps)) return false;
    return true;
  }

  ruleAtPoint(x: number, y: number): TileRule {
    return TILES[this.tileAtPoint(x, y)]!;
  }

  solidAtPoint(x: number, y: number): boolean {
    return this.solidAt(Math.floor(x / TILE), Math.floor(y / TILE));
  }

  /**
   * Damages the tile. Returns the destroyed tile's character, "" if it was
   * only hit, or null if nothing here can break.
   */
  damageTile(col: number, row: number, amount: number, heavy: boolean): string | null {
    const tile = this.tileAt(col, row);
    const info = TILES[tile]!;
    if (info.hp === null || (info.heavy && !heavy)) return null;
    const i = row * this.cols + col;
    this.hp[i]! -= amount;
    if (this.hp[i]! > 0) return '';
    this.tiles[i] = ',';
    this.version++;
    return tile;
  }

  /** Pushes a circle out of solid tiles, sliding along walls. */
  resolveCircle(p: { x: number; y: number }, radius: number): boolean {
    let touched = false;
    for (let pass = 0; pass < 2; pass++) {
      const c0 = Math.floor((p.x - radius) / TILE);
      const c1 = Math.floor((p.x + radius) / TILE);
      const r0 = Math.floor((p.y - radius) / TILE);
      const r1 = Math.floor((p.y + radius) / TILE);
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          if (this.solidAt(c, r) && pushOut(p, radius, c * TILE, r * TILE)) touched = true;
        }
      }
    }
    return touched;
  }
}

function pushOut(p: { x: number; y: number }, radius: number, left: number, top: number): boolean {
  const nx = Math.max(left, Math.min(left + TILE, p.x));
  const ny = Math.max(top, Math.min(top + TILE, p.y));
  const dx = p.x - nx;
  const dy = p.y - ny;
  const d2 = dx * dx + dy * dy;
  if (d2 >= radius * radius) return false;
  if (d2 > 0) {
    const d = Math.sqrt(d2);
    p.x += (dx / d) * (radius - d);
    p.y += (dy / d) * (radius - d);
    return true;
  }
  // The center is inside the tile: leave by the nearest side.
  const exits = [p.x - left, left + TILE - p.x, p.y - top, top + TILE - p.y];
  const side = exits.indexOf(Math.min(...exits));
  if (side === 0) p.x = left - radius;
  else if (side === 1) p.x = left + TILE + radius;
  else if (side === 2) p.y = top - radius;
  else p.y = top + TILE + radius;
  return true;
}
