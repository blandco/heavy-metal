import { ANNOUNCER_DEFAULTS, loadAnnouncerClip, renderAnnouncer, secondBeatSeconds } from './announcer';
import { SYNTH_RATE } from './dsp';
import type { SongName } from './music';
import type { RenderedAudio } from './render-worker';
import type { SfxName } from './sfx';

export interface SfxOptions {
  /** -1 left to 1 right. */
  pan?: number;
  volume?: number;
  rate?: number;
}

const MAX_VOICES = 28;
/** Repeats of one sound closer together than this are dropped, so crowds don't clip. */
const MIN_REPEAT_SECONDS = 0.035;

/** Owns the audio graph: music and effects buses into one limiter. */
export class AudioEngine {
  /** Seconds between the two words of the processed announcer clip. */
  announcerSecondBeat = 0.73;

  private readonly context = new AudioContext({ latencyHint: 'interactive' });
  private readonly master: GainNode;
  private readonly musicBus: GainNode;
  private readonly sfxBus: GainNode;
  private readonly sfx = new Map<SfxName, AudioBuffer>();
  private readonly songs = new Map<SongName, AudioBuffer>();
  private readonly lastPlayed = new Map<SfxName, number>();
  private readonly voices = new Set<AudioBufferSourceNode>();
  private announcer: AudioBuffer | null = null;
  private wanted: SongName | null = null;
  private current: { name: SongName; source: AudioBufferSourceNode; gain: GainNode } | null = null;

  constructor() {
    const limiter = new DynamicsCompressorNode(this.context, {
      threshold: -8, ratio: 12, knee: 4, attack: 0.002, release: 0.1,
    });
    this.master = new GainNode(this.context);
    this.musicBus = new GainNode(this.context);
    this.sfxBus = new GainNode(this.context);
    this.musicBus.connect(this.master);
    this.sfxBus.connect(this.master);
    this.master.connect(limiter).connect(this.context.destination);

    const worker = new Worker(new URL('./render-worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<RenderedAudio>) => this.store(e.data);
    worker.onerror = (e) => console.error('Audio rendering failed; the game will run without some sounds.', e.message);
    void this.loadAnnouncer();

    // Browsers only allow sound after the player has pressed something.
    const unlock = () => void this.context.resume();
    window.addEventListener('keydown', unlock);
    window.addEventListener('pointerdown', unlock);
  }

  /** Gamepad presses are not DOM events, so menus call this on a press. */
  unlock(): void {
    if (this.context.state !== 'running') void this.context.resume();
  }

  setVolumes(music: number, sfx: number): void {
    this.musicVolume = music;
    this.sfxVolume = sfx;
    this.musicBus.gain.setTargetAtTime(music, this.context.currentTime, 0.02);
    this.sfxBus.gain.setTargetAtTime(sfx, this.context.currentTime, 0.02);
  }

  play(name: SfxName, options: SfxOptions = {}): void {
    const buffer = this.sfx.get(name);
    const now = this.context.currentTime;
    if (!buffer || this.context.state !== 'running' || this.voices.size >= MAX_VOICES) return;
    if (now - (this.lastPlayed.get(name) ?? -1) < MIN_REPEAT_SECONDS) return;
    this.lastPlayed.set(name, now);
    this.playBuffer(buffer, options);
  }

  playAnnouncer(): void {
    if (this.announcer) this.playBuffer(this.announcer, { volume: 1.25 });
  }

  playMusic(name: SongName): void {
    this.wanted = name;
    if (this.current?.name === name) return;
    this.fadeOut(0.12);
    this.startWanted();
  }

  stopMusic(fadeSeconds = 0.3): void {
    this.wanted = null;
    this.fadeOut(fadeSeconds);
  }

  /** Music and every ringing effect stop at once, leaving true silence. */
  cutToSilence(): void {
    this.stopMusic(0.01);
    const now = this.context.currentTime;
    this.sfxBus.gain.cancelScheduledValues(now);
    this.sfxBus.gain.setTargetAtTime(0, now, 0.003);
    for (const voice of this.voices) voice.stop(now + 0.02);
  }

  endSilence(): void {
    const now = this.context.currentTime;
    this.sfxBus.gain.cancelScheduledValues(now);
    this.sfxBus.gain.setValueAtTime(this.sfxVolume, now);
  }

  /** Lower the music while a menu is open. */
  duck(on: boolean): void {
    this.musicBus.gain.setTargetAtTime(this.musicVolume * (on ? 0.35 : 1), this.context.currentTime, 0.05);
  }

  private musicVolume = 0.7;
  private sfxVolume = 0.8;

  private playBuffer(buffer: AudioBuffer, { pan = 0, volume = 1, rate = 1 }: SfxOptions): void {
    const source = new AudioBufferSourceNode(this.context, { buffer, playbackRate: rate });
    const gain = new GainNode(this.context, { gain: volume });
    const panner = new StereoPannerNode(this.context, { pan: Math.max(-1, Math.min(1, pan)) });
    source.connect(gain).connect(panner).connect(this.sfxBus);
    this.voices.add(source);
    source.onended = () => {
      this.voices.delete(source);
      panner.disconnect();
    };
    source.start();
  }

  private store(message: RenderedAudio): void {
    const buffer = this.context.createBuffer(1, message.data.length, SYNTH_RATE);
    buffer.copyToChannel(message.data, 0);
    if (message.kind === 'sfx') this.sfx.set(message.name, buffer);
    else {
      this.songs.set(message.name, buffer);
      if (this.wanted === message.name && !this.current) this.startWanted();
    }
  }

  private startWanted(): void {
    const buffer = this.wanted && this.songs.get(this.wanted);
    if (!buffer || !this.wanted) return;
    const gain = new GainNode(this.context);
    const source = new AudioBufferSourceNode(this.context, { buffer, loop: true });
    source.connect(gain).connect(this.musicBus);
    source.start();
    this.current = { name: this.wanted, source, gain };
  }

  private fadeOut(seconds: number): void {
    if (!this.current) return;
    const { source, gain } = this.current;
    const now = this.context.currentTime;
    gain.gain.setValueAtTime(1, now);
    gain.gain.linearRampToValueAtTime(0, now + seconds);
    source.stop(now + seconds + 0.02);
    source.onended = () => gain.disconnect();
    this.current = null;
  }

  private async loadAnnouncer(): Promise<void> {
    try {
      const clip = await loadAnnouncerClip(this.context);
      this.announcer = await renderAnnouncer(clip.buffer, ANNOUNCER_DEFAULTS);
      this.announcerSecondBeat = secondBeatSeconds(ANNOUNCER_DEFAULTS, clip.recorded);
    } catch (error) {
      console.error('Announcer could not be prepared.', error);
    }
  }
}
