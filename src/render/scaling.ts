import { VIEW_HEIGHT, VIEW_WIDTH } from '../config/game.config';

/**
 * CSS zoom that maps each game pixel to a whole number of device pixels.
 * Windows too small for 1:1 fall back to a fractional fit.
 */
export function pixelPerfectZoom(cssWidth: number, cssHeight: number, dpr: number): number {
  const fit = Math.min((cssWidth * dpr) / VIEW_WIDTH, (cssHeight * dpr) / VIEW_HEIGHT);
  return (fit >= 1 ? Math.floor(fit) : fit) / dpr;
}
