/** Radial dead zone, rescaled so motion starts from zero at its edge. */
export function applyDeadZone(x: number, y: number, dead: number): { x: number; y: number } {
  const length = Math.hypot(x, y);
  if (length <= dead) return { x: 0, y: 0 };
  const scaled = Math.min(1, (length - dead) / (0.95 - dead)) / length;
  return { x: x * scaled, y: y * scaled };
}
