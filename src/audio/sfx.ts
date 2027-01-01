import { SYNTH_RATE, createNoise, normalize, oscillator, type Wave } from './dsp';

interface Layer {
  wave: Wave;
  /** Start and end frequency; for noise this is the low-pass cutoff. */
  from: number;
  to: number;
  seconds: number;
  level: number;
  delay?: number;
  attack?: number;
  /** Higher values fall away faster. */
  curve?: number;
}

const l = (
  wave: Wave, from: number, to: number, seconds: number, level: number, extra: Partial<Layer> = {},
): Layer => ({ wave, from, to, seconds, level, ...extra });

/** Struck metal: partials that do not line up into a chord. */
const clang = (base: number, seconds: number, level: number, delay = 0): Layer[] =>
  [1, 1.51, 2.27, 3.13, 4.36, 5.9].map((ratio, i) =>
    l('sine', base * ratio, base * ratio * 0.99, seconds / (1 + i * 0.35), level / (1 + i * 0.5), { delay, curve: 3 }));

const arpeggio = (wave: Wave, notes: number[], step: number, length: number, level: number): Layer[] =>
  notes.map((f, i) => l(wave, f, f, length, level, { delay: i * step, curve: 2 }));

const RECIPES = {
  rivet: [l('noise', 7000, 900, 0.07, 0.8, { curve: 4 }), l('square', 340, 90, 0.07, 0.5), ...clang(1400, 0.05, 0.25)],
  cutter: [l('noise', 9000, 3000, 0.09, 0.8, { curve: 2 }), l('saw', 900, 260, 0.08, 0.3)],
  superWeaponShot: [l('sine', 170, 38, 0.24, 1.2), l('noise', 5000, 300, 0.18, 0.8, { curve: 3 }), l('saw', 420, 60, 0.16, 0.5)],
  throwCharge: [l('noise', 1500, 3500, 0.1, 0.4), l('triangle', 240, 420, 0.1, 0.5)],
  explosion: [l('noise', 3800, 90, 0.55, 1.2, { curve: 2.5 }), l('sine', 120, 28, 0.4, 1)],
  bigExplosion: [l('noise', 4500, 60, 1.1, 1.3, { curve: 2 }), l('sine', 95, 22, 0.9, 1.2), ...clang(210, 0.8, 0.3, 0.04)],
  hit: [l('noise', 6000, 2500, 0.035, 0.6), ...clang(1900, 0.06, 0.35)],
  hurt: [l('saw', 420, 110, 0.22, 0.8), l('noise', 2500, 500, 0.15, 0.6)],
  death: [l('saw', 520, 50, 0.7, 0.8, { curve: 1.4 }), l('noise', 3000, 120, 0.7, 0.8, { delay: 0.05 })],
  pickup: arpeggio('square', [660, 990], 0.06, 0.12, 0.4),
  module: [...arpeggio('square', [392, 523, 659, 1047], 0.07, 0.3, 0.35), ...clang(784, 0.5, 0.2, 0.2)],
  moduleLost: arpeggio('saw', [440, 330, 220], 0.09, 0.18, 0.4),
  slam1: [l('sine', 110, 40, 0.3, 1.1), l('noise', 5000, 400, 0.12, 0.8), ...clang(310, 0.5, 0.6)],
  slam2: [l('sine', 116, 40, 0.3, 1.1), l('noise', 5200, 400, 0.12, 0.8), ...clang(347, 0.5, 0.6)],
  slam3: [l('sine', 122, 40, 0.3, 1.1), l('noise', 5400, 400, 0.12, 0.8), ...clang(390, 0.5, 0.6)],
  slam4: [l('sine', 130, 30, 0.7, 1.3), l('noise', 6000, 200, 0.4, 0.9), ...clang(233, 1.1, 0.8), ...clang(466, 0.7, 0.3)],
  nameHit: [l('sine', 90, 26, 0.6, 1.4), l('noise', 2400, 80, 0.4, 0.7, { curve: 3 })],
  menuMove: [l('square', 520, 520, 0.04, 0.4)],
  menuSelect: arpeggio('square', [520, 780], 0.05, 0.1, 0.4),
  challengeStart: arpeggio('square', [330, 440, 587], 0.08, 0.14, 0.4),
  challengeWin: arpeggio('square', [523, 659, 784, 1047], 0.08, 0.2, 0.4),
  challengeFail: arpeggio('saw', [294, 262, 208], 0.13, 0.22, 0.4),
  tick: [l('square', 1100, 1100, 0.03, 0.4)],
  warn: [l('square', 740, 740, 0.09, 0.4), l('square', 740, 740, 0.09, 0.4, { delay: 0.14 })],
  clank: [l('noise', 4200, 2600, 0.03, 0.5), ...clang(880, 0.12, 0.5), ...clang(1310, 0.08, 0.25)],
  fuse: [l('noise', 5200, 9000, 0.5, 0.7, { attack: 0.03, curve: 0.8 }), l('square', 980, 1500, 0.4, 0.18, { curve: 1 })],
  lob: [l('sine', 150, 60, 0.18, 1), l('noise', 900, 2600, 0.16, 0.7, { curve: 3 })],
  skitter: [0, 0.05, 0.1, 0.15].map((delay) => l('square', 1500 + delay * 3000, 1900 + delay * 3000, 0.03, 0.4, { delay })),
  switchOn: [...clang(660, 0.18, 0.5), ...arpeggio('square', [440, 880], 0.06, 0.12, 0.35)],
  charge: [l('saw', 180, 620, 0.42, 0.4, { attack: 0.3, curve: 0.6 })],
  enemyShot: [l('square', 620, 190, 0.09, 0.5), l('noise', 3000, 900, 0.05, 0.35)],
  rumble: [l('noise', 260, 160, 0.6, 1.2, { attack: 0.15, curve: 1 }), l('saw', 46, 60, 0.6, 0.5, { attack: 0.15, curve: 1 })],
  erupt: [l('noise', 5000, 260, 0.4, 1.1, { curve: 2.5 }), l('saw', 90, 260, 0.25, 0.6)],
  shatter: [l('noise', 9500, 5000, 0.16, 0.5), ...clang(2300, 0.35, 0.45), ...clang(3100, 0.22, 0.3, 0.04)],
  crumble: [l('noise', 1900, 250, 0.3, 1.1, { curve: 1.8 })],
  splash: [l('noise', 1600, 3800, 0.16, 0.5, { attack: 0.02 })],
  bossRoar: [l('saw', 70, 44, 1, 0.9, { attack: 0.08, curve: 1 }), l('square', 104, 63, 1, 0.45, { attack: 0.08, curve: 1 }), l('noise', 800, 300, 0.9, 0.6)],
  hiss: [l('noise', 7000, 3500, 0.34, 0.8, { attack: 0.02, curve: 0.9 })],
  gasBurn: [l('noise', 900, 2600, 0.5, 1.2, { attack: 0.05, curve: 1.6 }), l('sine', 85, 36, 0.45, 1)],
  dive: [l('saw', 900, 260, 0.34, 0.4, { attack: 0.03, curve: 1 }), l('square', 1260, 380, 0.34, 0.16, { attack: 0.03, curve: 1 })],
  lampOn: [l('noise', 3000, 7000, 0.12, 0.4, { attack: 0.02 }), ...arpeggio('triangle', [587, 880], 0.07, 0.22, 0.5)],
  lampOut: [l('noise', 2400, 500, 0.3, 0.6), l('triangle', 440, 200, 0.26, 0.5)],
  plate: [l('triangle', 440, 440, 0.34, 0.8, { curve: 1.6 }), l('sine', 880, 880, 0.24, 0.3)],
  plateWrong: [l('saw', 130, 92, 0.34, 0.7, { curve: 1.2 }), l('square', 139, 98, 0.34, 0.4, { curve: 1.2 })],
  beam: [l('saw', 110, 240, 0.4, 0.5, { attack: 0.03, curve: 1.2 }), l('sine', 880, 1320, 0.34, 0.35, { attack: 0.03, curve: 1.2 }), l('noise', 9000, 5000, 0.2, 0.25)],
  turned: [...arpeggio('triangle', [523, 784, 1175], 0.05, 0.3, 0.5), ...clang(1046, 0.35, 0.25)],
  ping: [...clang(1720, 0.2, 0.6), l('sine', 2600, 1900, 0.1, 0.4)],
  extraLife: arpeggio('square', [523, 784, 659, 1047], 0.09, 0.18, 0.4),
} satisfies Record<string, Layer[]>;

export type SfxName = keyof typeof RECIPES;
export const SFX_NAMES = Object.keys(RECIPES) as SfxName[];

export function renderSfx(name: SfxName): Float32Array {
  const layers: Layer[] = RECIPES[name];
  const seconds = Math.max(...layers.map((x) => (x.delay ?? 0) + x.seconds));
  const out = new Float32Array(Math.ceil((seconds + 0.01) * SYNTH_RATE));
  layers.forEach((layer, index) => {
    const noise = createNoise(index * 77 + 13);
    const start = Math.floor((layer.delay ?? 0) * SYNTH_RATE);
    const length = Math.floor(layer.seconds * SYNTH_RATE);
    const attack = Math.max(0.002, layer.attack ?? 0.002);
    let phase = 0;
    let low = 0;
    for (let i = 0; i < length; i++) {
      const k = i / length;
      const freq = layer.from * (layer.to / layer.from) ** k;
      phase += freq / SYNTH_RATE;
      let v = oscillator(layer.wave, phase, noise);
      if (layer.wave === 'noise') {
        low += (v - low) * (1 - Math.exp((-2 * Math.PI * freq) / SYNTH_RATE));
        v = low;
      }
      const envelope = Math.min(1, i / SYNTH_RATE / attack) * (1 - k) ** (layer.curve ?? 2);
      out[start + i]! += v * envelope * layer.level;
    }
  });
  for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i]!);
  return normalize(out, 0.8);
}
