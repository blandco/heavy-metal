import themes from '../data/themes.json';
import type { LevelData } from '../sim/level';

const number = (css: string) => parseInt(css.slice(1), 16);

/** Colors and tileset for a level's surroundings. */
export function themeOf(level: LevelData) {
  const name = level.theme ?? 'mine';
  if (!(name in themes)) throw new Error(`${level.name}: no theme called "${name}"`);
  const t = themes[name as keyof typeof themes];
  return {
    tileset: t.tileset, propLight: number(t.propLight), propDebris: number(t.propDebris), pillarDebris: number(t.pillarDebris),
    background: number(t.background), dust: number(t.dust), shaft: number(t.shaft),
  };
}
