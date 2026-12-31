import { GAME_CONFIG } from '../config/game.config';
import defaults from '../data/announcer.json';
import { SYNTH_RATE, createNoise, crush, normalize, pitchToRate } from './dsp';
import { PLACEHOLDER_SECOND_BEAT, renderPlaceholderVoice } from './placeholder-voice';

export type AnnouncerSettings = typeof defaults;
export const ANNOUNCER_DEFAULTS: AnnouncerSettings = defaults;

export interface AnnouncerClip {
  buffer: AudioBuffer;
  /** False while the synthesized stand-in is in use. */
  recorded: boolean;
}

const RENDER_RATE = 44100;

/** Loads the recording, or the placeholder if it is missing or unreadable. */
export async function loadAnnouncerClip(context: BaseAudioContext, path: string = GAME_CONFIG.announcerPath): Promise<AnnouncerClip> {
  try {
    const response = await fetch(path);
    // Dev servers answer missing files with an HTML page and a 200 status.
    const type = response.headers.get('content-type') ?? '';
    if (response.ok && !type.includes('text/html')) {
      return { buffer: await context.decodeAudioData(await response.arrayBuffer()), recorded: true };
    }
  } catch (error) {
    console.warn('Announcer clip could not be loaded; using the placeholder.', error);
  }
  const voice = renderPlaceholderVoice();
  const buffer = context.createBuffer(1, voice.length, SYNTH_RATE);
  buffer.getChannelData(0).set(voice);
  return { buffer, recorded: false };
}

/** Pitch down, distort, reverb, compress, then reduce to a low sample rate and bit depth. */
export async function renderAnnouncer(clip: AudioBuffer, s: AnnouncerSettings): Promise<AudioBuffer> {
  const rate = pitchToRate(s.pitchSemitones);
  const seconds = clip.duration / rate + s.reverbSeconds + 0.1;
  const context = new OfflineAudioContext(1, Math.ceil(seconds * RENDER_RATE), RENDER_RATE);

  const source = context.createBufferSource();
  source.buffer = clip;
  source.playbackRate.value = rate;

  const shaper = context.createWaveShaper();
  shaper.curve = distortionCurve(s.distortion);
  shaper.oversample = '2x';

  const convolver = context.createConvolver();
  convolver.buffer = roomImpulse(context, s.reverbSeconds);
  const wet = new GainNode(context, { gain: s.reverbMix });
  const dry = new GainNode(context, { gain: 1 - s.reverbMix * 0.5 });

  const compressor = new DynamicsCompressorNode(context, {
    threshold: -6 - 30 * s.compression, ratio: 1 + 11 * s.compression, knee: 8, attack: 0.003, release: 0.12,
  });
  // Remove what the low sample rate cannot carry, so it sounds gritty rather than whistly.
  const lowpass = new BiquadFilterNode(context, { type: 'lowpass', frequency: Math.min(20000, s.sampleRateHz * 0.45) });

  source.connect(shaper);
  shaper.connect(dry).connect(compressor);
  shaper.connect(convolver).connect(wet).connect(compressor);
  compressor.connect(lowpass).connect(context.destination);
  source.start();

  const rendered = await context.startRendering();
  const data = rendered.getChannelData(0);
  // Fill the 8-bit range before quantizing, or quiet clips turn to noise.
  normalize(data, 0.95);
  const crushed = crush(data, RENDER_RATE, s.sampleRateHz, s.bits);
  for (let i = 0; i < crushed.length; i++) data[i] = Math.max(-1, Math.min(1, crushed[i]! * s.gain));
  return rendered;
}

/** Seconds from the start of the processed clip to the second word. */
export function secondBeatSeconds(s: AnnouncerSettings, recorded: boolean): number {
  return (recorded ? s.secondBeatSeconds : PLACEHOLDER_SECOND_BEAT) / pitchToRate(s.pitchSemitones);
}

function distortionCurve(amount: number): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(1025);
  const drive = 1 + amount * 14;
  for (let i = 0; i < curve.length; i++) {
    const x = (i / (curve.length - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * drive) / Math.tanh(drive);
  }
  return curve;
}

function roomImpulse(context: BaseAudioContext, seconds: number): AudioBuffer {
  const length = Math.max(1, Math.ceil(seconds * context.sampleRate));
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  const noise = createNoise(5);
  for (let i = 0; i < length; i++) data[i] = noise() * (1 - i / length) ** 3;
  return buffer;
}
