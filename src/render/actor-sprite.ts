import type Phaser from 'phaser';
import type { Moving } from '../sim/types';
import type { World } from '../sim/world';
import { QUALITY, settings } from '../settings';
import { DEPTH } from './depth';
import type { LightRig } from './lights';

/** A fast wave from -1 to 1 for warnings. Held steady with reduced effects, so nothing strobes. */
export const flicker = (radians: number) => (settings.reducedEffects ? 0 : Math.sin(radians));

export const lerp = (m: Moving, alpha: number) => ({
  x: Math.round(m.prevX + (m.x - m.prevX) * alpha),
  y: Math.round(m.prevY + (m.y - m.prevY) * alpha),
});

/** One frame of context shared by every view. */
export interface Frame {
  world: World;
  alpha: number;
  dt: number;
  time: number;
  camY: number;
  lamps: number;
  rig: LightRig;
}

/** A lit sprite with a shadow, an unlit glow layer and a water reflection. */
export class ActorSprite {
  private readonly body: Phaser.GameObjects.Image;
  private readonly glow: Phaser.GameObjects.Image;
  private readonly shadow: Phaser.GameObjects.Image | null;
  private readonly mirror: Phaser.GameObjects.Image;

  constructor(scene: Phaser.Scene, private atlas: string, origin: number[], hasShadow = true) {
    const [ox, oy] = origin as [number, number];
    this.body = scene.add.image(0, 0, atlas).setOrigin(ox, oy).setPipeline('Light2D').setVisible(false);
    this.glow = scene.add.image(0, 0, atlas).setOrigin(ox, oy).setVisible(false);
    this.mirror = scene.add.image(0, 0, atlas).setOrigin(ox, 1 - oy).setFlipY(true).setDepth(DEPTH.reflection).setVisible(false);
    this.shadow = hasShadow ? scene.add.image(0, 0, 'fx', 'shadow').setTint(0x0b1a24).setAlpha(0.38).setVisible(false) : null;
  }

  /** Enemy slots are reused by machines with different sheets and frame sizes. */
  use(atlas: string, origin: number[]): void {
    const [ox, oy] = origin as [number, number];
    if (atlas !== this.atlas) {
      this.atlas = atlas;
      for (const o of [this.body, this.glow, this.mirror]) o.setTexture(atlas);
    }
    this.body.setOrigin(ox, oy);
    this.glow.setOrigin(ox, oy);
    this.mirror.setOrigin(ox, 1 - oy);
  }

  hide(): void {
    for (const o of [this.body, this.glow, this.mirror, this.shadow]) o?.setVisible(false);
  }

  show(frame: string, x: number, y: number, depth: number, o: {
    glow?: number; shadow?: number; wet?: boolean; flash?: boolean; alpha?: number; time?: number;
  } = {}): void {
    const alpha = o.alpha ?? 1;
    this.body.setVisible(true).setFrame(frame).setPosition(x, y).setDepth(depth).setAlpha(alpha);
    if (o.flash && !settings.reducedEffects) this.body.setTintFill(0xffffff);
    else this.body.clearTint();
    const hasGlow = (o.glow ?? 0) > 0 && this.body.scene.textures.get(this.atlas).has(`${frame}_glow`);
    this.glow.setVisible(hasGlow);
    if (hasGlow) this.glow.setFrame(`${frame}_glow`).setPosition(x, y).setDepth(depth + 0.002).setAlpha(Math.min(1, o.glow!) * alpha);
    this.shadow?.setVisible(o.shadow !== 0 && !o.wet).setPosition(x, y + 1).setDepth(DEPTH.debris + 5).setScale(o.shadow ?? 1);
    const reflect = Boolean(o.wet) && QUALITY[settings.quality].reflections;
    this.mirror.setVisible(reflect);
    // Reflections sway a pixel or two with the water.
    if (reflect) this.mirror.setFrame(frame).setPosition(x + Math.round(Math.sin((o.time ?? 0) * 3 + y * 0.1)), y + 6).setAlpha(0.24 * alpha);
  }
}
