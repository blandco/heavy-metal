/** Eight directions, clockwise from east (screen y points down). */
export const DIR_NAMES = ['e', 'se', 's', 'sw', 'w', 'nw', 'n', 'ne'] as const;
export const DIR_COUNT = 8;
const SECTOR = Math.PI / 4;

export const DIR_ANGLES = DIR_NAMES.map((_, i) => i * SECTOR);
export const DIR_VECTORS = DIR_ANGLES.map((a) => ({ x: Math.cos(a), y: Math.sin(a) }));

/** How far past a sector edge the aim must go before it leaves the current direction. */
const HYSTERESIS = (6 * Math.PI) / 180;

export function wrapDir(dir: number): number {
  return ((dir % DIR_COUNT) + DIR_COUNT) % DIR_COUNT;
}

/** Signed steps from a to b, in -3..4. */
export function dirDelta(a: number, b: number): number {
  const d = wrapDir(b - a);
  return d > 4 ? d - DIR_COUNT : d;
}

/**
 * Snap a vector to one of 8 directions. Passing the current direction makes it
 * sticky, so a stick or mouse resting on a boundary does not flicker.
 */
export function snapDir(x: number, y: number, current: number | null = null): number {
  const angle = Math.atan2(y, x);
  if (current !== null) {
    let diff = angle - current * SECTOR;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    if (Math.abs(diff) <= SECTOR / 2 + HYSTERESIS) return current;
  }
  return wrapDir(Math.round(angle / SECTOR));
}
