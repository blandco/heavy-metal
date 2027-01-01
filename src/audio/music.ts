import { SYNTH_RATE, createNoise, normalize, oscillator, type Wave } from './dsp';

/**
 * Original tracks written as 16-step bars. In melodic lines each token is a
 * semitone offset from the bar's root, "-" holds the previous note and "." rests.
 * Drum lines use "x" for a hit and "o" for a softer one.
 */
interface Song {
  bpm: number;
  /** MIDI note of offset 0. */
  key: number;
  /** One root offset per bar; its length sets the loop length. */
  roots: number[];
  bass: string[];
  arp?: string[];
  /** Lead bars are written against the key, not the bar root. */
  lead?: string[];
  /** Low power chords: each note sounds with its fifth and octave. */
  power?: string[];
  kick: string[];
  snare: string[];
  hat: string[];
  metal?: string[];
  drive: number;
  /** Peak level, for songs dense enough to sound louder than the rest. */
  peak?: number;
}

const SONGS = {
  title: {
    bpm: 92, key: 38, roots: [0, 0, -4, -2, 0, 3, -4, -5], drive: 1,
    bass: ['0 - - - . . 0 . 7 - - . 0 . 12 .'],
    arp: ['12 . 19 . 24 . 19 . 27 . 24 . 19 . 24 .', '12 . 19 . 26 . 19 . 24 . 19 . 15 . 19 .'],
    lead: [
      '24 - - - - - - - 27 - - - 26 - - -', '19 - - - - - - - - - - - . . . .',
      '20 - - - - - 24 - - - 27 - - - - -', '26 - - - 22 - - - 19 - - - - - - -',
      '24 - - - - - - - 31 - - - 29 - - -', '27 - - - - - 26 - 24 - - - 22 - - -',
      '20 - - - 24 - - - 27 - - - 32 - - -', '31 - - - - - - - 26 - - - - - . .'],
    kick: ['x . . . . . . . x . . . . . . .'], snare: ['. . . . . . . . . . . . . . . .'],
    hat: ['. . . . o . . . . . . . o . o .'], metal: ['. . . . . . . . . . . . x . . .', '. . . . . . . . . . . . . . . .'],
  },
  level: {
    bpm: 126, key: 40, roots: [0, 0, 0, 3, 0, 0, -2, 1], drive: 1.4,
    bass: ['0 . 0 12 . 0 . 10 0 . 0 7 . 10 12 .', '0 . 0 12 . 0 . 10 0 0 . 7 . 5 3 .'],
    arp: ['. . 24 . . . 22 . . . 19 . . . 22 .', '. . 24 . . . 27 . . . 24 . 22 . 19 .'],
    lead: [
      '. . . . . . . . . . . . . . . .', '24 - - 27 - - 24 - 22 - - - 19 - - -',
      '. . . . . . . . . . . . 19 - 22 -', '27 - - 29 - - 27 - 26 - - - 22 - - -',
      '24 - - - - - . . 19 - 22 - 24 - 27 -', '31 - - 29 - - 27 - 24 - - - - - . .',
      '22 - - 26 - - 29 - 34 - - - 31 - - -', '29 - - - 25 - - - 32 - 29 - 25 - . .'],
    kick: ['x . . . x . . . x . . . x . . .', 'x . . . x . . x x . . . x . x .'],
    snare: ['. . . . x . . . . . . . x . . .'], hat: ['o . x . o . x . o . x . o . x o'],
    metal: ['. . . x . . . . . . x . . . . .', '. . . . . . x . . . . . . . . x'],
  },
  boss: {
    bpm: 144, key: 38, roots: [0, 0, 1, 1, 0, 0, 6, 5], drive: 2,
    bass: ['0 0 . 0 0 . 0 0 12 . 0 0 . 0 11 12', '0 0 . 0 0 . 0 0 13 . 12 . 6 . 5 .'],
    arp: ['24 . 25 . 24 . 30 . 29 . 25 . 24 . 23 .'],
    lead: [
      '24 - - - 25 - 24 - - - 18 - - - 19 -', '24 - - - 30 - - - 29 - - - 25 - - -',
      '25 - - - 26 - 25 - - - 19 - - - 20 -', '32 - - - 31 - - - 25 - - - - - . .',
      '36 - - - 37 - 36 - - - 30 - - - 31 -', '36 - 31 - 30 - 25 - 24 - - - - - - -',
      '30 - - - 36 - - - 42 - - - 41 - - -', '41 - 36 - 35 - 29 - 32 - 31 - 29 - 25 -'],
    kick: ['x . x . x . . x x . x . x . . .', 'x . x . x . . x x . x . x x x x'],
    snare: ['. . . . x . . . . . . . x . . o'], hat: ['x o x o x o x o x o x o x o x o'],
    metal: ['x . . . . . x . . . . . . . . .'],
  },
  // Works hammers on the beat, a bass that walks like a belt.
  foundry: {
    bpm: 118, key: 41, roots: [0, 0, 5, 3, 0, 0, 1, -2], drive: 1.3, peak: 0.65,
    bass: ['0 - 0 . 0 . 3 - 0 - 0 . 5 . 6 7', '0 - 0 . 0 . 3 - 10 - 7 . 6 . 5 3'],
    arp: ['. . . . 24 . . 19 . . . . 22 . 18 .', '. . . . 24 . . 19 . . 27 . 24 . 22 .'],
    lead: [
      '. . . . . . . . . . . . . . . .', '. . . . . . . . 12 - 15 - 18 - 17 -',
      '17 - - - - - 15 - 17 - - - 20 - - -', '15 - - - - - - - . . . . . . . .',
      '24 - - - - - 23 - 24 - - - 18 - - -', '17 - - - 15 - - - 12 - - - - - . .',
      '13 - - - - - 17 - 20 - - - 25 - - -', '22 - - - - - 19 - 17 - - - 14 - . .'],
    kick: ['x . . . . . x . x . . . . . . .', 'x . . . . . x . x . . x . . x .'],
    snare: ['. . . . x . . . . . . . x . . .'], hat: ['o . o . x . o . o . o . x . o o'],
    metal: ['x . . . . . . . . . x . . . . .', 'x . . x . . . . . . x . . . x .'],
  },
  heart: {
    bpm: 150, key: 40, roots: [0, 0, 0, 1, 0, 0, 3, 1], drive: 1.7, peak: 0.65,
    bass: ['0 . 0 0 . 0 0 . 0 . 0 0 6 . 5 .', '0 . 0 0 . 0 0 . 12 . 10 . 6 . 7 .'],
    arp: ['24 27 30 27 24 27 30 27 24 27 30 33 30 27 24 27'],
    lead: [
      '. . . . . . . . . . . . . . . .', '24 - - - - - 27 - 30 - - - 29 - - -',
      '24 - - - - - 27 - 33 - - - 30 - - -', '25 - - - 29 - - - 32 - - - 31 - - -',
      '36 - - - - - 35 - 36 - - - 30 - - -', '31 - - - 30 - - - 27 - - - 24 - - -',
      '27 - - - 31 - - - 34 - - - 39 - - -', '37 - - - 32 - - - 29 - - - 25 - - -'],
    kick: ['x . . x . . x . x . . x . . . .', 'x . . x . . x . x . . x . x x x'],
    snare: ['. . . . x . . . . . . . x . . .', '. . . . x . . . . . . . x . x o'],
    hat: ['x . x . x . x . x . x . x . x .'], metal: ['x . . . . . . . . . x . . . . .'],
  },
  // Almost nothing but a pulse and drips, until the lead finds its way in.
  seam: {
    bpm: 104, key: 36, roots: [0, 0, 1, 0, 0, -4, 3, 1], drive: 1.35, peak: 0.65,
    bass: ['0 - - . 0 . . 0 - - . . 7 - 6 .', '0 - - . 0 . . 0 - - 3 - 1 - . .'],
    arp: ['24 . . . . . 31 . . . 30 . . . . .', '. . 24 . . . . . 27 . . . . 25 . .'],
    lead: [
      '. . . . . . . . . . . . . . . .', '. . . . . . . . 19 - - - 18 - - -',
      '20 - - - - - - - - - - - 17 - - -', '19 - - - - - - - . . . . . . . .',
      '24 - - - - - 27 - - - 26 - 24 - - -', '20 - - - - - 24 - - - - - 27 - - -',
      '30 - - - - - 27 - - - - - 22 - - -', '25 - - - 24 - - - 20 - - - - - . .'],
    kick: ['x . . x . . . . x . . . . . . .', 'x . . x . . . . x . . . . x . .'],
    snare: ['. . . . . . . . . . . . x . . .', '. . . . . . . . . . . . x . . o'],
    hat: ['. . o . . . o . . . o . . o . .'], metal: ['. . . . . . . x . . . . . . . .', '. . . . . . . . . . . . . . x .'],
  },
  // Three against four: the drill never quite lines up with the drums.
  auger: {
    bpm: 156, key: 37, roots: [0, 0, 1, 0, 0, 0, 6, 5], drive: 1.7, peak: 0.65,
    bass: ['0 . 0 1 . 0 0 . 1 0 . 0 1 . 0 0', '0 . 0 1 . 0 0 . 1 0 . 0 6 . 5 3'],
    arp: ['24 . . 25 . . 24 . . 30 . . 24 . 25 .', '24 . . 25 . . 24 . . 31 . . 30 . 25 .'],
    lead: [
      '. . . . . . . . . . . . . . . .', '12 - - 13 - - 12 - - 18 - - 17 - - -',
      '13 - - 14 - - 13 - - 19 - - 20 - - -', '24 - - - - - 18 - - - - - 19 - - -',
      '24 - - 25 - - 24 - - 30 - - 29 - - -', '31 - - 30 - - 25 - - 24 - - - - . .',
      '30 - - 36 - - 35 - - 30 - - 29 - - -', '29 - - 28 - - 25 - - 24 - - 23 - - -'],
    kick: ['x . . x . . x . . x . . x . x .'], snare: ['. . . . x . . . . . . . x . . .', '. . . . x . . . . . . . x . x x'],
    hat: ['x . x . x . x . x . x . x . x .'], metal: ['x . . . . . x . . . . . x . . .'],
  },
  // Glass and clockwork: every part keeps perfect time, because something is counting.
  bottom: {
    bpm: 124, key: 39, roots: [0, 0, -4, -4, 3, 3, 1, -1], drive: 1.35, peak: 0.65,
    bass: ['0 - - 0 - - 0 - 0 - - 0 - - 7 -', '0 - - 0 - - 0 - 12 - 7 - 6 - 3 -'],
    arp: ['24 . 31 . 36 . 31 . 27 . 31 . 38 . 31 .', '24 . 31 . 36 . 31 . 39 . 38 . 34 . 31 .'],
    lead: [
      '. . . . . . . . . . . . . . . .', '. . . . . . . . 24 - - - 26 - - -',
      '27 - - - - - - - 24 - - - 20 - - -', '24 - - - - - - - - - - - . . . .',
      '34 - - - - - 31 - 27 - - - 31 - - -', '38 - - - - - 34 - - - - - 31 - - -',
      '37 - - - - - 32 - - - - - 29 - - -', '35 - - - 32 - - - 29 - 26 - 23 - . .'],
    kick: ['x . . . x . . . x . . . x . . .', 'x . . . x . . . x . . . x . x .'],
    snare: ['. . . . x . . . . . . . x . . .', '. . . . x . . . . . . . x . . o'],
    hat: ['. . o . . . x . . . o . . . x .'], metal: ['x . . . . . . . . . . . . . . .', '. . . . . . . . . . x . . . . .'],
  },
  // The last shift: the title's drive with the floor gone from under it.
  foreman: {
    bpm: 164, key: 38, roots: [0, 0, 1, 0, 5, 5, 3, -1], drive: 1.8, peak: 0.65,
    bass: ['0 0 . 0 0 . 0 0 . 0 0 . 12 . 10 .', '0 0 . 0 0 . 0 0 . 0 0 . 6 . 3 1'],
    arp: ['24 31 36 31 24 31 36 31 24 32 36 32 24 32 36 32'],
    lead: [
      '24 - - - - - - - 27 - - - 26 - - -', '24 - - - 19 - - - 24 - 27 - 31 - - -',
      '32 - - - - - 31 - 29 - - - 25 - - -', '24 - - - - - - - . . . . 24 - 27 -',
      '29 - - - - - 32 - 36 - - - 34 - - -', '36 - - - 32 - - - 29 - 32 - 36 - - -',
      '34 - - - - - 31 - 39 - - - 38 - - -', '35 - - - 32 - - - 29 - - - 26 - 23 -'],
    kick: ['x . . x . . x . x . . x . . x .', 'x . . x . . x . x . x . x x x x'],
    snare: ['. . . . x . . . . . . . x . . .', '. . . . x . . o . . . . x . x x'],
    hat: ['x . x . x . x . x . x . x . x .'], metal: ['x . . . . . . . x . . . . . . .'],
  },
  superWeapon: {
    bpm: 168, key: 45, roots: [0, 0, 3, 5, 0, 0, 8, 10], drive: 2.4,
    bass: ['0 12 0 12 0 12 0 12 0 12 0 12 0 12 7 10'],
    arp: ['12 15 19 24 19 15 12 15 19 24 27 24 19 15 19 24', '12 16 19 24 19 16 12 16 19 24 28 24 19 16 19 24'],
    lead: [
      '24 - - 24 - - 27 - 29 - 31 - - - 27 -', '31 - - 34 - - 31 - 29 - 27 - 24 - - -',
      '27 - - 27 - - 31 - 34 - 36 - - - 34 -', '36 - - 33 - - 29 - 33 - 36 - 41 - - -',
      '36 - - 36 - - 34 - 31 - 34 - - - 31 -', '29 - 31 - 34 - 36 - 39 - - - 36 - - -',
      '32 - - 36 - - 39 - 44 - 43 - 39 - 36 -', '34 - - 38 - - 41 - 46 - - - 43 - 41 -'],
    kick: ['x . . . x . . . x . . . x . . .', 'x . . . x . . . x . x . x . x x'],
    snare: ['. . . . x . . o . . . . x . . .', '. . . . x . . o . . o . x . x x'],
    hat: ['. o x o . o x o . o x o . o x o'], metal: ['x . . . . . . . . . . . . . . .'],
  },
  metal: {
    bpm: 112, key: 38, roots: [0, 0, 0, 0, 3, 3, 1, 5], drive: 1.1, peak: 0.6,
    bass: ['0 - . 0 0 . 0 - 0 . 0 0 - . 0 -'],
    power: [
      '0 - . 0 0 . 3 - 0 . 0 5 - . 3 -', '0 - . 0 0 . 3 - 6 - 5 - 3 - - -',
      '0 - . 0 0 . 3 - 0 . 0 5 - . 7 -', '0 - - - - - . . 1 - - - - - . .'],
    lead: [
      '. . . . . . . . . . . . . . . .', '. . . . . . . . 24 - - - 27 - 26 -',
      '24 - - - - - - - 31 - - - 29 - 27 -', '24 - - - - - - - - - - - . . . .',
      '27 - - - - - 31 - 34 - - - 31 - - -', '39 - - - - - 38 - 34 - - - 31 - - -',
      '37 - - - 36 - - - 32 - - - 29 - - -', '29 - - - 33 - - - 36 - - - - - . .'],
    kick: ['x . . x x . . . x . x . . . . .', 'x . . x x . . . x . x . . . x x'],
    snare: ['. . . . x . . . . . . . x . . .'], hat: ['x . . . x . . . x . . . x . . .'],
    metal: ['x . . . . . . . . . . . . . . .', '. . . . . . . . . . . . . . . .'],
  },
} satisfies Record<string, Song>;

export type SongName = keyof typeof SONGS;
export const SONG_NAMES = Object.keys(SONGS) as SongName[];

const midiToHz = (note: number) => 440 * 2 ** ((note - 69) / 12);

interface Voice {
  wave: Wave;
  level: number;
  decay: number;
  detune: number;
  cutoff: number;
}

export function songSeconds(name: SongName): number {
  const song: Song = SONGS[name];
  return (song.roots.length * 16 * 15) / song.bpm;
}

/** Renders one seamless loop. Tails wrap round to the start. */
export function renderSong(name: SongName): Float32Array {
  const song: Song = SONGS[name];
  const out = new Float32Array(Math.round(songSeconds(name) * SYNTH_RATE));
  const stepLength = out.length / (song.roots.length * 16);

  const line = (bars: string[] | undefined, useRoots: boolean, octave: number, voice: Voice, into = out) => {
    if (!bars) return;
    const tokens = song.roots.flatMap((root, bar) =>
      parseBar(bars[bar % bars.length]!, name).map((token) => ({ token, root: useRoots ? root : 0 })));
    tokens.forEach(({ token, root }, i) => {
      if (token === '.' || token === '-') return;
      let steps = 1;
      while (tokens[i + steps]?.token === '-') steps++;
      const hz = midiToHz(song.key + octave + root + Number(token));
      addNote(into, Math.round(i * stepLength), Math.round(steps * stepLength), hz, voice);
    });
  };
  line(song.bass, true, 0, { wave: 'saw', level: 0.42, decay: 1.6, detune: 0.004, cutoff: 900 });
  line(song.arp, true, 12, { wave: 'square', level: 0.1, decay: 3.2, detune: 0, cutoff: 4200 });
  line(song.lead, false, 12, { wave: 'saw', level: 0.15, decay: 0.7, detune: 0.006, cutoff: 3600 });

  if (song.power) {
    // Overdrive the guitar alone, then dull it like a speaker cabinet. Driving the whole mix turns it to mud.
    const guitar = new Float32Array(out.length);
    for (const interval of [0, 7, 12]) {
      line(song.power, true, interval, { wave: 'saw', level: 0.3, decay: 1.2, detune: 0.005, cutoff: 2400 }, guitar);
    }
    const k = 1 - Math.exp((-2 * Math.PI * 2800) / SYNTH_RATE);
    let low = 0;
    for (let i = 0; i < guitar.length; i++) out[i]! += (low += (Math.tanh(guitar[i]! * 3) - low) * k) * 0.42;
  }

  const drums = (bars: string[] | undefined, hit: (at: number, level: number) => void) => {
    if (!bars) return;
    song.roots.forEach((_, bar) =>
      parseBar(bars[bar % bars.length]!, name).forEach((token, i) => {
        if (token !== '.') hit(Math.round((bar * 16 + i) * stepLength), token === 'x' ? 1 : 0.5);
      }));
  };
  const noise = createNoise(31);
  drums(song.kick, (at, v) => addSweep(out, at, 0.2, 150, 42, v * 0.75));
  drums(song.snare, (at, v) => {
    addSweep(out, at, 0.09, 230, 150, v * 0.3);
    addNoise(out, at, 0.14, 5000, v * 0.5, noise);
  });
  drums(song.hat, (at, v) => addNoise(out, at, 0.035, 10000, v * 0.2, noise, true));
  drums(song.metal, (at, v) => {
    for (const ratio of [1, 1.51, 2.27, 3.13]) addSweep(out, at, 0.22, 620 * ratio, 615 * ratio, (v * 0.09) / ratio);
  });

  for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i]! * song.drive);
  return normalize(out, song.peak ?? 0.7);
}

function parseBar(bar: string, song: string): string[] {
  const tokens = bar.split(' ');
  if (tokens.length !== 16) throw new Error(`${song}: a bar has ${tokens.length} steps, not 16: ${bar}`);
  return tokens;
}

function addNote(out: Float32Array, start: number, length: number, hz: number, v: Voice): void {
  const total = length + Math.round(0.03 * SYNTH_RATE);
  const noise = () => 0;
  let low = 0;
  let low2 = 0;
  for (let i = 0; i < total; i++) {
    const t = i / SYNTH_RATE;
    const a = oscillator(v.wave, t * hz, noise);
    const b = v.detune ? oscillator(v.wave, t * hz * (1 + v.detune) + 0.3, noise) : a;
    const cutoff = v.cutoff * (0.45 + 0.55 * Math.exp(-t * 7));
    const k = 1 - Math.exp((-2 * Math.PI * cutoff) / SYNTH_RATE);
    low += ((a + b) / 2 - low) * k;
    low2 += (low - low2) * k;
    const release = i < length ? 1 : 1 - (i - length) / (total - length);
    out[(start + i) % out.length]! += low2 * v.level * Math.min(1, i / 60) * Math.exp(-t * v.decay) * release;
  }
}

function addSweep(out: Float32Array, start: number, seconds: number, from: number, to: number, level: number): void {
  const length = Math.round(seconds * SYNTH_RATE);
  let phase = 0;
  for (let i = 0; i < length; i++) {
    const k = i / length;
    phase += (to + (from - to) * Math.exp(-k * 7)) / SYNTH_RATE;
    out[(start + i) % out.length]! += Math.sin(phase * Math.PI * 2) * level * (1 - k) ** 1.5;
  }
}

function addNoise(
  out: Float32Array, start: number, seconds: number, cutoff: number, level: number,
  noise: () => number, bright = false,
): void {
  const length = Math.round(seconds * SYNTH_RATE);
  const k = 1 - Math.exp((-2 * Math.PI * cutoff) / SYNTH_RATE);
  let low = 0;
  let previous = 0;
  for (let i = 0; i < length; i++) {
    low += (noise() - low) * k;
    const v = bright ? low - previous : low;
    previous = low;
    out[(start + i) % out.length]! += v * level * (1 - i / length) ** 2;
  }
}
