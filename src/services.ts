import type { AudioEngine } from './audio/engine';
import type { InputHub } from './input/input-hub';

/** Set once by the page entry before any scene runs. */
export const services = {} as { audio: AudioEngine; input: InputHub };
