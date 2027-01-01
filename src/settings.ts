import { joinNames, readNames } from './names';
import { progressChanged, readSaved, writeSaved } from './storage';

export type Quality = 'low' | 'medium' | 'high';

export const AVATARS = ['diver', 'welder', 'prospector'] as const;
export type AvatarId = (typeof AVATARS)[number];

export interface Settings {
  quality: Quality;
  crt: boolean;
  /** Softer flashes and almost no screen shake. */
  reducedEffects: boolean;
  mouseAim: boolean;
  music: number;
  sfx: number;
  /** Null until chosen, so a browser that never chose can't undo a choice made elsewhere. */
  avatar: AvatarId | null;
  /** Trophies taken off, as a line of boss names. Null until one has been. */
  unworn: string | null;
}

const DEFAULTS: Settings = {
  quality: 'high', crt: false,
  reducedEffects: typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches,
  mouseAim: false, music: 0.7, sfx: 0.8, avatar: null, unworn: null,
};

export const QUALITY = {
  low: { lights: 6, bloom: false, particles: 140, dust: 0, shafts: false, foreground: false, reflections: false, actorGlow: true },
  medium: { lights: 10, bloom: true, particles: 280, dust: 24, shafts: true, foreground: true, reflections: true, actorGlow: true },
  high: { lights: 16, bloom: true, particles: 480, dust: 48, shafts: true, foreground: true, reflections: true, actorGlow: true },
} as const;
/** Compiled into the light shader once, at boot. */
export const MAX_LIGHTS = QUALITY.high.lights;

/** Reads saved settings, ignoring anything missing or malformed. */
export function parseSettings(text: string | null): Settings {
  const out = { ...DEFAULTS };
  try {
    const saved: unknown = JSON.parse(text ?? '{}');
    if (typeof saved !== 'object' || saved === null) return out;
    const s = saved as Record<string, unknown>;
    if (s.quality === 'low' || s.quality === 'medium' || s.quality === 'high') out.quality = s.quality;
    out.avatar = AVATARS.find((a) => a === s.avatar) ?? null;
    if (typeof s.unworn === 'string') out.unworn = joinNames(readNames(s.unworn));
    for (const k of ['crt', 'reducedEffects', 'mouseAim'] as const) if (typeof s[k] === 'boolean') out[k] = s[k];
    for (const k of ['music', 'sfx'] as const) {
      if (typeof s[k] === 'number' && Number.isFinite(s[k])) out[k] = Math.max(0, Math.min(1, s[k]));
    }
  } catch {
    // Fall back to defaults.
  }
  return out;
}

export const settings: Settings = parseSettings(readSaved('settings'));

/** The settings that follow a player between devices. Graphics quality and reduced effects suit the device, so they stay on it. */
export type SyncedSettings = Pick<Settings, 'crt' | 'mouseAim' | 'music' | 'sfx' | 'avatar' | 'unworn'>;
export const syncedPart = ({ crt, mouseAim, music, sfx, avatar, unworn }: SyncedSettings): SyncedSettings =>
  ({ crt, mouseAim, music, sfx, avatar, unworn });
export const sameSettings = (a: SyncedSettings, b: SyncedSettings): boolean =>
  a.crt === b.crt && a.mouseAim === b.mouseAim && a.music === b.music && a.sfx === b.sfx
  && a.avatar === b.avatar && a.unworn === b.unworn;

export function saveSettings(): void {
  // Marked until it reaches the account. Comparing times instead would trust every device's clock.
  if (!sameSettings(settings, parseSettings(readSaved('settings')))) writeSaved('settingsChanged', '1');
  writeSaved('settings', JSON.stringify(settings));
  progressChanged();
}

/** Takes on the settings of whoever is playing now. Those that suit the device stay as they are. */
export function reloadSettings(): void {
  const { quality, reducedEffects } = settings;
  Object.assign(settings, parseSettings(readSaved('settings')), { quality, reducedEffects });
}
