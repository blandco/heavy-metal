export type Quality = 'low' | 'medium' | 'high';

export interface Settings {
  quality: Quality;
  crt: boolean;
  /** Softer flashes and almost no screen shake. */
  reducedEffects: boolean;
  mouseAim: boolean;
  music: number;
  sfx: number;
}

const KEY = 'hb.settings';
const DEFAULTS: Settings = {
  quality: 'high', crt: false,
  reducedEffects: typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches,
  mouseAim: false, music: 0.7, sfx: 0.8,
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
    for (const k of ['crt', 'reducedEffects', 'mouseAim'] as const) if (typeof s[k] === 'boolean') out[k] = s[k];
    for (const k of ['music', 'sfx'] as const) {
      if (typeof s[k] === 'number' && Number.isFinite(s[k])) out[k] = Math.max(0, Math.min(1, s[k]));
    }
  } catch {
    // Fall back to defaults.
  }
  return out;
}

export const settings: Settings = parseSettings(readStorage(KEY));

export function saveSettings(): void {
  writeStorage(KEY, JSON.stringify(settings));
}

export function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage can be blocked or full; the game still works for this session.
  }
}
