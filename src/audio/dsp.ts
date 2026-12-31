/** Plain sample-level helpers. No Web Audio here, so all of it runs in workers and tests. */
export const SYNTH_RATE = 22050;

export function createNoise(seed: number): () => number {
  let s = seed | 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 2147483648 - 1;
  };
}

export type Wave = 'sine' | 'square' | 'saw' | 'triangle' | 'noise';

export function oscillator(wave: Wave, phase: number, noise: () => number): number {
  const p = phase - Math.floor(phase);
  switch (wave) {
    case 'sine': return Math.sin(p * Math.PI * 2);
    case 'square': return p < 0.5 ? 1 : -1;
    case 'saw': return p * 2 - 1;
    case 'triangle': return 1 - 4 * Math.abs(p - 0.5);
    case 'noise': return noise();
  }
}

export function normalize(data: Float32Array, peak: number): Float32Array {
  let max = 0;
  for (const v of data) max = Math.max(max, Math.abs(v));
  if (max > 0) for (let i = 0; i < data.length; i++) data[i]! *= peak / max;
  return data;
}

/**
 * Old-hardware sample rate and bit depth: hold each sample for a whole output
 * period and round it to the nearest level.
 */
export function crush(input: Float32Array, inputRate: number, targetRate: number, bits: number): Float32Array {
  const out = new Float32Array(input.length);
  const step = Math.max(1, inputRate / targetRate);
  const levels = 2 ** (bits - 1);
  let next = 0;
  let held = 0;
  for (let i = 0; i < input.length; i++) {
    if (i >= next) {
      const clamped = Math.max(-1, Math.min(1, input[i]!));
      held = Math.max(-1, Math.min(1 - 1 / levels, Math.round(clamped * levels) / levels));
      next += step;
    }
    out[i] = held;
  }
  return out;
}

/** Playback rate for a pitch shift. Pitch and length move together, as on old samplers. */
export const pitchToRate = (semitones: number) => 2 ** (semitones / 12);
