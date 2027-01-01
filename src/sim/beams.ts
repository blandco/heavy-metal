import type { Beam } from './types';

/** How far a point is from the nearest part of a beam. */
export function distanceToBeam(b: Pick<Beam, 'x' | 'y' | 'x2' | 'y2'>, x: number, y: number): number {
  const [dx, dy] = [b.x2 - b.x, b.y2 - b.y];
  const length = dx * dx + dy * dy;
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((x - b.x) * dx + (y - b.y) * dy) / length));
  return Math.hypot(x - b.x - dx * t, y - b.y - dy * t);
}
