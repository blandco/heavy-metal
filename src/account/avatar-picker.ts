import { beatenBosses } from '../levels';
import { loadPart } from '../render/avatar-parts';
import { combineFrame } from '../render/combine';
import { AVATARS, saveSettings, settings, type AvatarId } from '../settings';
import { AVATAR_NAMES, TROPHIES, avatarNow, outfitParts, saveUnworn, toggleTrophy, unwornNow, wornNow } from '../trophies';

/** Icons come from the atlas the game uses. Its layout is fetched with it, so redrawing the art can't put them out of step. */
interface Icons {
  image: HTMLImageElement;
  frames: Record<string, { frame: { x: number; y: number; w: number; h: number } }>;
}
let loadingIcons: Promise<Icons> | null = null;
function loadIcons(): Promise<Icons> {
  loadingIcons ??= (async () => {
    const image = new Image();
    image.src = 'atlases/trophies.png';
    const [response] = await Promise.all([fetch('atlases/trophies.json'), image.decode()]);
    return { image, frames: ((await response.json()) as Icons).frames };
  })();
  loadingIcons.catch(() => (loadingIcons = null));
  return loadingIcons;
}

/** The avatar, its three presets and the trophy rack. Names and buttons work even if the pictures never arrive. */
export class AvatarPicker {
  readonly element = document.createElement('div');
  private readonly portrait = canvas(128, 128);
  private readonly missing = Object.assign(document.createElement('p'), { className: 'missing', textContent: 'The avatar pictures could not be shown. Your choices still count.', hidden: true });
  private readonly presets = AVATARS.map((id) => this.presetButton(id));
  private readonly count = Object.assign(document.createElement('h3'), { id: 'trophy-count' });
  private readonly rack = TROPHIES.map((t) => this.trophyButton(t.boss));

  constructor(private readonly onChoose: () => void) {
    this.element.className = 'avatar';
    this.portrait.className = 'portrait';
    this.portrait.setAttribute('role', 'img');
    const presets = group('Avatar', 'presets', this.presets.map((p) => p.button));
    const rack = group('', 'rack', this.rack.map((t) => t.button));
    rack.removeAttribute('aria-label');
    rack.setAttribute('aria-labelledby', 'trophy-count');
    this.element.append(this.portrait, this.missing, presets, this.count, rack);
    this.refresh();
  }

  /** Shows the saved choices. Changes things in place, so the keyboard keeps its spot. */
  refresh(): void {
    const beaten = beatenBosses();
    const [avatar, worn] = [avatarNow(), wornNow()];
    const names = worn.map((t) => t.name);
    this.portrait.setAttribute('aria-label', `${AVATAR_NAMES[avatar]}${names.length ? `, wearing ${names.join(', ')}` : ''}`);
    void drawPortrait(this.portrait, outfitParts(avatar, worn)).then((ok) => (this.portrait.hidden = !(this.missing.hidden = ok)));
    for (const { id, button, picture } of this.presets) {
      button.setAttribute('aria-pressed', String(id === avatar));
      void drawPortrait(picture, outfitParts(id, worn));
    }
    const won = TROPHIES.filter((t) => beaten.includes(t.boss));
    const next = TROPHIES.find((t) => !beaten.includes(t.boss));
    this.count.textContent = `Trophies ${won.length} of ${TROPHIES.length}`;
    TROPHIES.forEach((trophy, i) => {
      const { button, picture, name, state } = this.rack[i]!;
      const isWon = won.includes(trophy);
      const isWorn = worn.includes(trophy);
      button.disabled = !isWon;
      button.className = isWon ? 'won' : trophy === next ? 'next' : 'locked';
      if (isWon) button.setAttribute('aria-pressed', String(isWorn));
      else button.removeAttribute('aria-pressed');
      name.textContent = isWon ? trophy.name : trophy === next ? `Beat ${trophy.from}` : '???';
      state.textContent = !isWon ? '' : isWorn ? 'Wearing' : 'Not wearing';
      picture.hidden = !isWon && trophy !== next;
      if (!picture.hidden) void drawIcon(picture, trophy.boss, !isWon);
    });
  }

  private presetButton(id: AvatarId) {
    const picture = canvas(128, 128);
    const button = pictureButton(picture, AVATAR_NAMES[id]);
    button.onclick = () => this.choose(() => (settings.avatar = id));
    return { id, button, picture };
  }

  private trophyButton(boss: string) {
    const picture = canvas(112, 64);
    const [name, state] = [document.createElement('span'), document.createElement('span')];
    const button = pictureButton(picture);
    state.className = 'state';
    button.append(name, state);
    button.onclick = () => this.choose(() => saveUnworn(toggleTrophy(boss, beatenBosses(), unwornNow())));
    return { button, picture, name, state };
  }

  private choose(change: () => void): void {
    change();
    saveSettings();
    this.refresh();
    this.onChoose();
  }
}

function canvas(width: number, height: number): HTMLCanvasElement {
  const c = Object.assign(document.createElement('canvas'), { width, height });
  c.setAttribute('aria-hidden', 'true');
  return c;
}

function pictureButton(picture: HTMLCanvasElement, label = ''): HTMLButtonElement {
  const button = Object.assign(document.createElement('button'), { type: 'button' as const });
  button.append(picture, label);
  return button;
}

function group(label: string, className: string, buttons: HTMLButtonElement[]): HTMLDivElement {
  const div = Object.assign(document.createElement('div'), { className });
  div.setAttribute('role', 'group');
  div.setAttribute('aria-label', label);
  div.append(...buttons);
  return div;
}

/** What each canvas was last asked to show, so a slow load can't draw over a newer choice. */
const asked = new WeakMap<HTMLCanvasElement, string>();

/** False if the pictures could not be loaded. */
async function drawPortrait(target: HTMLCanvasElement, parts: string[]): Promise<boolean> {
  const key = parts.join();
  if (asked.get(target) === key) return true;
  asked.set(target, key);
  try {
    const portraits = await loadPart('portraits');
    if (asked.get(target) !== key) return true;
    const { w, h, color } = combineFrame(parts.map((p) => portraits.frame(p)).filter((f) => f !== null));
    target.getContext('2d')!.putImageData(new ImageData(color, w, h), 0, 0);
    return true;
  } catch (error) {
    asked.delete(target);
    console.warn('The avatar picture could not be loaded.', error);
    return false;
  }
}

async function drawIcon(target: HTMLCanvasElement, boss: string, silhouette: boolean): Promise<void> {
  const key = `${boss} ${silhouette}`;
  if (asked.get(target) === key) return;
  asked.set(target, key);
  try {
    const { image, frames } = await loadIcons();
    if (asked.get(target) !== key) return;
    const { x, y, w, h } = frames[boss]!.frame;
    const c = target.getContext('2d')!;
    c.globalCompositeOperation = 'copy';
    c.drawImage(image, x, y, w, h, 0, 0, w, h);
    if (!silhouette) return;
    c.globalCompositeOperation = 'source-in';
    c.fillStyle = '#5f727b';
    c.fillRect(0, 0, w, h);
  } catch (error) {
    asked.delete(target);
    console.warn('A trophy picture could not be loaded.', error);
  }
}
