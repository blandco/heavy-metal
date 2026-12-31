import { describe, expect, it } from 'vitest';
import { pixelPerfectZoom } from '../src/render/scaling';

describe('pixelPerfectZoom', () => {
  it('uses whole device pixels', () => {
    expect(pixelPerfectZoom(1440, 800, 1)).toBe(2);
    expect(pixelPerfectZoom(1440, 820, 2)).toBe(2);
    expect(pixelPerfectZoom(1000, 600, 2)).toBe(1.5);
  });

  it('shrinks to fit tiny windows', () => {
    expect(pixelPerfectZoom(320, 180, 1)).toBe(0.5);
  });
});
