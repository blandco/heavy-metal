import {
  ANNOUNCER_DEFAULTS, loadAnnouncerClip, renderAnnouncer, secondBeatSeconds, type AnnouncerSettings,
} from '../audio/announcer';

interface Slider {
  key: keyof AnnouncerSettings;
  label: string;
  min: number;
  max: number;
  step: number;
  unit: string;
}

const SLIDERS: Slider[] = [
  { key: 'pitchSemitones', label: 'Pitch', min: -12, max: 0, step: 0.5, unit: ' st' },
  { key: 'distortion', label: 'Distortion', min: 0, max: 1, step: 0.01, unit: '' },
  { key: 'reverbMix', label: 'Reverb amount', min: 0, max: 1, step: 0.01, unit: '' },
  { key: 'reverbSeconds', label: 'Reverb length', min: 0.1, max: 2, step: 0.05, unit: ' s' },
  { key: 'compression', label: 'Compression', min: 0, max: 1, step: 0.01, unit: '' },
  { key: 'sampleRateHz', label: 'Sample rate', min: 4000, max: 44100, step: 25, unit: ' Hz' },
  { key: 'bits', label: 'Bit depth', min: 3, max: 16, step: 1, unit: ' bit' },
  { key: 'gain', label: 'Volume', min: 0, max: 1.5, step: 0.05, unit: '' },
  { key: 'secondBeatSeconds', label: 'Second word at', min: 0, max: 2, step: 0.01, unit: ' s' },
];

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const settings: AnnouncerSettings = { ...ANNOUNCER_DEFAULTS };
const context = new AudioContext();
const inputs = new Map<keyof AnnouncerSettings, { input: HTMLInputElement; output: HTMLOutputElement; unit: string }>();
let playing: AudioBufferSourceNode | null = null;
let processed: AudioBuffer | null = null;
let renderId = 0;

const clip = await loadAnnouncerClip(context);
$('source').textContent = clip.recorded
  ? `Using your recording, ${clip.buffer.duration.toFixed(2)} s. The orange line should sit where the second word starts.`
  : 'No recording found at public/audio/heavy-metal.wav, so this is the synthesized placeholder.';

for (const s of SLIDERS) {
  const label = document.createElement('label');
  const input = Object.assign(document.createElement('input'), { type: 'range', min: s.min, max: s.max, step: s.step });
  const output = document.createElement('output');
  label.append(s.label, input, output);
  $('sliders').append(label);
  inputs.set(s.key, { input, output, unit: s.unit });
  input.disabled = s.key === 'secondBeatSeconds' && !clip.recorded;
  input.addEventListener('input', () => {
    settings[s.key] = Number(input.value);
    refresh();
  });
  // Play on release so changes are easy to compare.
  input.addEventListener('change', () => void playProcessed());
}

$('play').addEventListener('click', () => void playProcessed());
$('raw').addEventListener('click', () => void play(clip.buffer));
$('reset').addEventListener('click', () => {
  Object.assign(settings, ANNOUNCER_DEFAULTS);
  refresh();
});
$('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(toJson());
    $('note').textContent = 'Copied. Save it as src/data/announcer.json.';
  } catch {
    $<HTMLTextAreaElement>('json').select();
    $('note').textContent = 'Copying was blocked. The text is selected, so copy it by hand.';
  }
});
$('download').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([toJson()], { type: 'application/json' }));
  Object.assign(document.createElement('a'), { href: url, download: 'announcer.json' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
refresh();

function toJson(): string {
  return `${JSON.stringify(settings, null, 2)}\n`;
}

function refresh(): void {
  for (const [key, { input, output, unit }] of inputs) {
    input.value = String(settings[key]);
    output.textContent = `${settings[key]}${unit}`;
  }
  $<HTMLTextAreaElement>('json').value = toJson();
  void render();
}

/** Renders the current settings; a newer call makes older results stale. */
async function render(): Promise<void> {
  const id = ++renderId;
  const result = await renderAnnouncer(clip.buffer, settings);
  if (id !== renderId) return;
  processed = result;
  drawWave(result);
}

async function playProcessed(): Promise<void> {
  await render();
  if (processed) await play(processed);
}

async function play(buffer: AudioBuffer): Promise<void> {
  await context.resume();
  playing?.stop();
  playing = new AudioBufferSourceNode(context, { buffer });
  playing.connect(context.destination);
  playing.start();
}

function drawWave(buffer: AudioBuffer): void {
  const canvas = $<HTMLCanvasElement>('wave');
  const g = canvas.getContext('2d')!;
  const data = buffer.getChannelData(0);
  const { width, height } = canvas;
  g.clearRect(0, 0, width, height);
  g.fillStyle = '#2f8f95';
  const step = data.length / width;
  for (let x = 0; x < width; x++) {
    let peak = 0;
    for (let i = Math.floor(x * step); i < (x + 1) * step; i++) peak = Math.max(peak, Math.abs(data[i] ?? 0));
    g.fillRect(x, (height * (1 - peak)) / 2, 1, Math.max(1, peak * height));
  }
  g.fillStyle = '#ff7a1a';
  g.fillRect((secondBeatSeconds(settings, clip.recorded) / buffer.duration) * width - 1, 0, 3, height);
}
