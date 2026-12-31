import { SYNTH_RATE, createNoise, normalize } from './dsp';

/** Where "BREAKER" starts in the placeholder clip, before any pitch change. */
export const PLACEHOLDER_SECOND_BEAT = 0.58;

interface Phone {
  time: number;
  formants: [number, number, number];
  voice: number;
  breath: number;
}

const p = (time: number, f1: number, f2: number, f3: number, voice: number, breath: number): Phone =>
  ({ time, formants: [f1, f2, f3], voice, breath });

/** "HEAVY BREAKER" as formant targets; values between entries are interpolated. */
const PHONES: Phone[] = [
  p(0, 560, 1750, 2500, 0, 0), p(0.02, 560, 1750, 2500, 0, 0.5), p(0.07, 580, 1800, 2500, 0.3, 0.4),
  p(0.1, 600, 1800, 2500, 1, 0.05), p(0.24, 560, 1700, 2450, 1, 0.04),
  p(0.28, 260, 1100, 2300, 0.4, 0.16), p(0.32, 260, 1200, 2300, 0.4, 0.14),
  p(0.36, 310, 2200, 2900, 0.95, 0.03), p(0.48, 300, 2250, 2950, 0.7, 0.03),
  p(0.52, 300, 2200, 2900, 0, 0), p(0.565, 220, 800, 2200, 0, 0),
  p(0.575, 250, 900, 2200, 0.2, 0.7), p(0.59, 320, 1050, 1500, 0.8, 0.1),
  p(0.66, 360, 1150, 1600, 1, 0.03), p(0.72, 500, 1850, 2500, 1, 0.03),
  p(0.86, 340, 2200, 2700, 0.95, 0.03), p(0.885, 320, 2100, 2500, 0, 0),
  p(0.945, 400, 1800, 2300, 0, 0), p(0.955, 450, 1800, 2300, 0, 0.9),
  p(0.985, 460, 1500, 1900, 0.3, 0.3), p(1.01, 490, 1350, 1700, 1, 0.04),
  p(1.22, 480, 1300, 1650, 0.8, 0.04), p(1.38, 460, 1280, 1650, 0, 0),
];

/** A shouted robot stand-in until public/audio/announcer.wav exists. */
export function renderPlaceholderVoice(): Float32Array {
  const out = new Float32Array(Math.ceil(1.45 * SYNTH_RATE));
  const noise = createNoise(99);
  const state = [0, 0, 0, 0, 0, 0];
  const bandwidths = [90, 120, 170];
  const gains = [1, 0.75, 0.45];
  let phase = 0;
  let index = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / SYNTH_RATE;
    while (index < PHONES.length - 2 && t >= PHONES[index + 1]!.time) index++;
    const a = PHONES[index]!;
    const b = PHONES[index + 1]!;
    const k = Math.min(1, Math.max(0, (t - a.time) / (b.time - a.time)));
    const mix = (x: number, y: number) => x + (y - x) * k;

    // Pitch jumps at the start of each word, then falls away like a shout.
    const word = t < PLACEHOLDER_SECOND_BEAT ? t / 0.5 : (t - PLACEHOLDER_SECOND_BEAT) / 0.8;
    const f0 = 205 - 60 * Math.min(1, word) + Math.sin(t * 34) * 3;
    phase = (phase + f0 / SYNTH_RATE) % 1;
    const glottal = phase < 0.6 ? Math.sin((phase / 0.6) * Math.PI) ** 2 * 2 - 0.6 : -0.6;
    const source = glottal * mix(a.voice, b.voice) + noise() * mix(a.breath, b.breath);

    let sample = 0;
    for (let f = 0; f < 3; f++) {
      const freq = mix(a.formants[f]!, b.formants[f]!);
      const r = Math.exp((-Math.PI * bandwidths[f]!) / SYNTH_RATE);
      const c = 2 * r * Math.cos((2 * Math.PI * freq) / SYNTH_RATE);
      const y = (1 - r) * source + c * state[f * 2]! - r * r * state[f * 2 + 1]!;
      state[f * 2 + 1] = state[f * 2]!;
      state[f * 2] = y;
      sample += y * gains[f]! * (f % 2 ? -1 : 1);
    }
    out[i] = Math.tanh(sample * 3);
  }
  return normalize(out, 0.9);
}
