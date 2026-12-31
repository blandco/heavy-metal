import { SONG_NAMES, renderSong, type SongName } from './music';
import { SFX_NAMES, renderSfx, type SfxName } from './sfx';

export type RenderedAudio =
  | { kind: 'sfx'; name: SfxName; data: Float32Array<ArrayBuffer> }
  | { kind: 'song'; name: SongName; data: Float32Array<ArrayBuffer> };

const send = (message: RenderedAudio) =>
  (self as unknown as Worker).postMessage(message, [message.data.buffer]);

// Effects first: they are needed soonest and are quick to make.
for (const name of SFX_NAMES) send({ kind: 'sfx', name, data: renderSfx(name) as Float32Array<ArrayBuffer> });
for (const name of SONG_NAMES) send({ kind: 'song', name, data: renderSong(name) as Float32Array<ArrayBuffer> });
