import type { AudioEngine } from './audio/engine';
import type { InputHub } from './input/input-hub';
import type { Mode } from './sim/world';

/** Set once by the page entry before any scene runs. */
export const services = { mode: 'normal' } as {
  audio: AudioEngine;
  input: InputHub;
  /** Stays set between runs, until the title screen gesture is repeated. */
  mode: Mode;
};
