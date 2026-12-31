import { describe, expect, it } from 'vitest';
import { crush, pitchToRate } from '../src/audio/dsp';
import { SONG_NAMES, renderSong } from '../src/audio/music';
import { PLACEHOLDER_SECOND_BEAT, renderPlaceholderVoice } from '../src/audio/placeholder-voice';
import { SFX_NAMES, renderSfx } from '../src/audio/sfx';

const peak = (d: Float32Array) => d.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

describe('crush', () => {
  it('holds samples to the target rate and quantizes to the bit depth', () => {
    const ramp = Float32Array.from({ length: 400 }, (_, i) => i / 200 - 1);
    const out = crush(ramp, 44100, 11025, 8);
    expect(out[0]).toBe(out[3]);
    expect(out[4]).not.toBe(out[3]);
    for (const v of out) expect(Number.isInteger(v * 128)).toBe(true);
  });

  it('uses no more levels than the bit depth allows', () => {
    const ramp = Float32Array.from({ length: 4000 }, (_, i) => i / 2000 - 1);
    expect(new Set(crush(ramp, 100, 100, 4)).size).toBeLessThanOrEqual(16);
  });
});

it('pitch down slows playback', () => {
  expect(pitchToRate(-12)).toBeCloseTo(0.5);
});

it.each(SFX_NAMES)('effect %s is audible and ends quietly', (name) => {
  const d = renderSfx(name);
  expect(d.every(Number.isFinite)).toBe(true);
  expect(peak(d)).toBeCloseTo(0.8, 1);
  expect(Math.abs(d[d.length - 1]!)).toBeLessThan(0.02);
});

it.each(SONG_NAMES)('song %s renders cleanly', (name) => {
  const d = renderSong(name);
  expect(d.every(Number.isFinite)).toBe(true);
  const top = peak(d);
  expect(top).toBeGreaterThan(0.4);
  expect(top).toBeLessThan(0.75);
});

it('the placeholder voice has two words with a gap before the second', () => {
  const d = renderPlaceholderVoice();
  const rms = (from: number, to: number) => {
    const part = d.slice(from * 22050, to * 22050);
    return Math.sqrt(part.reduce((s, v) => s + v * v, 0) / part.length);
  };
  const gap = rms(0.545, 0.565);
  expect(rms(0.1, 0.4)).toBeGreaterThan(gap * 4);
  expect(rms(PLACEHOLDER_SECOND_BEAT + 0.05, 1.2)).toBeGreaterThan(gap * 4);
});

it('songs sit at similar loudness, so switching never jumps', () => {
  const loudness = SONG_NAMES.map((name) => {
    const data = renderSong(name);
    return Math.sqrt(data.reduce((sum, v) => sum + v * v, 0) / data.length);
  });
  expect(Math.max(...loudness)).toBeLessThan(0.4);
});
