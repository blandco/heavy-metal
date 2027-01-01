import type Phaser from 'phaser';
import { settings } from '../settings';
import { flicker, lerp, type Frame } from './actor-sprite';
import { DEPTH, LIFT } from './depth';

const HOSTILE = 0xa78bff;
const TURNED = 0xffc23d;
const MENDING = 0x4fd0c6;
const POOL = 28;

/** Draws every ray of light: a wide soft edge, and a bright core exactly as wide as what hurts. */
export class BeamsView {
  private readonly rays: { edge: Phaser.GameObjects.Rectangle; core: Phaser.GameObjects.Rectangle }[];
  private used = 0;

  constructor(scene: Phaser.Scene) {
    const ray = (depth: number) => scene.add.rectangle(0, 0, 10, 10, 0xffffff).setOrigin(0, 0.5).setDepth(depth).setBlendMode('ADD').setVisible(false);
    // Under the shots, so a beam can never hide one.
    this.rays = Array.from({ length: POOL }, () => ({ edge: ray(DEPTH.projectiles - 0.9), core: ray(DEPTH.projectiles - 0.8) }));
  }

  update(f: Frame): void {
    this.used = 0;
    const { beams, enemies } = f.world;
    for (const b of beams) {
      const color = b.turned ? TURNED : HOSTILE;
      if (b.warning) {
        this.ray(b, 2, color, settings.reducedEffects ? 0.6 : 0.4 + flicker(f.time * 26) * 0.4);
        continue;
      }
      this.ray(b, b.width, color, 0.75, 0.9 + flicker(f.time * 18) * 0.1);
      const length = Math.hypot(b.x2 - b.x, b.y2 - b.y);
      const lights = Math.max(1, Math.min(4, Math.round(length / 130)));
      for (let i = 0; i < lights; i++) {
        const t = (i + 0.5) / lights;
        f.rig.add(b.x + (b.x2 - b.x) * t, b.y + (b.y2 - b.y) * t, 130, color, 0.9, 4);
      }
    }
    for (let i = 0; i < enemies.count; i++) {
      const e = enemies.items[i]!;
      const patient = e.kind === 'mender' && e.link ? f.world.enemyById(e.link) : null;
      if (!patient) continue;
      const [from, to] = [lerp(e, f.alpha), lerp(patient, f.alpha)];
      this.ray({ x: from.x, y: from.y, x2: to.x, y2: to.y }, 2, MENDING, 0.5 + flicker(f.time * 14) * 0.3);
    }
    for (; this.used < POOL; this.used++) {
      this.rays[this.used]!.edge.setVisible(false);
      this.rays[this.used]!.core.setVisible(false);
    }
  }

  /** @param core strength of the white middle, or none for a thin line. */
  private ray(b: { x: number; y: number; x2: number; y2: number }, width: number, color: number, alpha: number, core = 0): void {
    const r = this.rays[this.used];
    if (!r) return;
    this.used++;
    const length = Math.hypot(b.x2 - b.x, b.y2 - b.y);
    const angle = Math.atan2(b.y2 - b.y, b.x2 - b.x);
    r.edge.setVisible(true).setPosition(b.x, b.y - LIFT).setSize(length, width).setRotation(angle).setFillStyle(color).setAlpha(alpha);
    r.core.setVisible(core > 0).setPosition(b.x, b.y - LIFT).setSize(length, Math.max(2, width * 0.4)).setRotation(angle).setAlpha(core);
  }
}
