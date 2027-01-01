import type Phaser from 'phaser';
import { loadPart, type Part } from './avatar-parts';
import { combineFrame, type Combined } from './combine';

const STANDARD = 'heroes';
const WIDTH = 2048;
const PAD = 2;

/** One trophy drawing serves every gun, because depth decides what it is in front of. */
const wornFrame = (frame: string) => frame.replace(/^torso_[A-Za-z]+_/, 'torso_');

/** Every frame of the finished look. The first part is the avatar, which has them all. */
export const combineParts = ([avatar, ...worn]: readonly Part[]): [string, Combined][] =>
  avatar!.frames.map((name) => [name, combineFrame([avatar!.frame(name)!, ...worn.flatMap((p) => p.frame(wornFrame(name)) ?? [])])]);

/** Player 1's look: the chosen avatar and trophies, joined into one atlas with the frame names of `hero1`. */
class Outfit {
  /** The atlas to draw player 1 from. The standard diver for guests, and until a look is ready. */
  atlas = STANDARD;
  /** Called when `atlas` changes. */
  onChange = (): void => {};
  /** The look asked for last. Undefined after a failure, so asking again tries again. */
  private wanted: string | null | undefined = null;
  private pending: Promise<void> = Promise.resolve();
  private built = 0;

  /** Starts making a look, or goes back to the standard diver when given null. */
  prepare(textures: Phaser.Textures.TextureManager, parts: string[] | null): Promise<void> {
    const key = parts?.join() ?? null;
    if (key === this.wanted) return this.pending;
    this.wanted = key;
    this.pending = parts ? this.make(textures, parts, key!) : Promise.resolve();
    if (!parts) this.use(STANDARD);
    return this.pending;
  }

  /** Waits for the look, but never for long. */
  ready(ms = 1000): Promise<unknown> {
    return Promise.race([this.pending, new Promise((done) => setTimeout(done, ms))]);
  }

  /** Frees looks no longer worn. Only safe while nothing on screen was drawn from them. */
  sweep(textures: Phaser.Textures.TextureManager): void {
    for (const key of textures.getTextureKeys()) if (key.startsWith('outfit-') && key !== this.atlas) textures.remove(key);
  }

  private async make(textures: Phaser.Textures.TextureManager, parts: string[], key: string): Promise<void> {
    try {
      const loaded = await Promise.all(parts.map(loadPart));
      // Something else was chosen meanwhile.
      if (this.wanted !== key) return;
      const atlas = `outfit-${++this.built}`;
      addAtlas(textures, atlas, combineParts(loaded));
      this.use(atlas);
    } catch (error) {
      if (this.wanted !== key) return;
      // Whatever is on already stays on: the standard diver, or the look from before.
      console.warn('The avatar could not be loaded.', error);
      this.wanted = undefined;
    }
  }

  private use(atlas: string): void {
    if (atlas === this.atlas) return;
    this.atlas = atlas;
    this.onChange();
  }
}

export const outfit = new Outfit();

/** Every frame is the same size, so they sit in a plain grid. */
function addAtlas(textures: Phaser.Textures.TextureManager, key: string, looks: [string, Combined][]): void {
  const sheets = looks.flatMap(([name, c]) => [
    { name: `hero1_${name}`, w: c.w, h: c.h, color: c.color, normal: c.normal },
    ...(c.glow ? [{ name: `hero1_${name}_glow`, w: c.w, h: c.h, color: c.glow, normal: null }] : []),
  ]);
  const { w, h } = sheets[0]!;
  const columns = Math.floor(WIDTH / (w + PAD));
  const height = Math.ceil(sheets.length / columns) * (h + PAD);
  const [color, normal] = [canvas(WIDTH, height), canvas(WIDTH, height)];
  const frames: Record<string, { frame: { x: number; y: number; w: number; h: number } }> = {};
  sheets.forEach((s, i) => {
    const [x, y] = [(i % columns) * (w + PAD), Math.floor(i / columns) * (h + PAD)];
    color.putImageData(new ImageData(s.color, w, h), x, y);
    if (s.normal) normal.putImageData(new ImageData(s.normal, w, h), x, y);
    frames[s.name] = { frame: { x, y, w, h } };
  });
  // Phaser takes a canvas here as readily as an image, though its types only mention images.
  textures.addAtlasJSONHash(key, color.canvas as unknown as HTMLImageElement, { frames }, normal.canvas as unknown as HTMLImageElement);
}

function canvas(width: number, height: number): CanvasRenderingContext2D {
  return Object.assign(document.createElement('canvas'), { width, height }).getContext('2d')!;
}
