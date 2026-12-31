import type Phaser from 'phaser';
import { settings } from '../settings';
import { COLOR, text, type Font } from './ui';

export interface ImpactSpot {
  x: number;
  y: number;
  angle: number;
  scale: number;
  burstScale?: number;
}

/** Ticks for a word to slam down, then settle from its overshoot. */
const LAND_TICKS = 5;
const SETTLE_TICKS = 7;

/** Comic-book lettering: each word lands crooked on its own burst. */
export class ImpactWords {
  private readonly words: { burst: Phaser.GameObjects.Image; shadow: Phaser.GameObjects.BitmapText; face: Phaser.GameObjects.BitmapText }[];

  /** @param burst frame name before the index, such as "burst" for burst_0 and burst_1 */
  constructor(scene: Phaser.Scene, words: string[], private readonly spots: readonly ImpactSpot[], font: Font, burst: string, depth = 0) {
    // Both bursts first, so neither covers the other's word.
    const bursts = spots.map((at, i) => scene.add.image(at.x, at.y, 'fx', `${burst}_${i}`));
    this.words = words.map((word, i) => {
      const at = spots[i]!;
      const letters = (offset: number, tint: number) =>
        text(scene, at.x + offset, at.y + offset, font, word, tint).setOrigin(0.5).setAngle(at.angle);
      return { burst: bursts[i]!, shadow: letters(4, COLOR.ink), face: letters(0, COLOR.white) };
    });
    for (const o of this.words.flatMap((w) => Object.values(w))) o.setScrollFactor(0).setDepth(depth).setVisible(false);
  }

  hide(): void {
    for (const o of this.words.flatMap((w) => Object.values(w))) o.setVisible(false);
  }

  /** @param age ticks since word i landed; negative before that */
  draw(i: number, age: number, fade = 1): void {
    const word = this.words[i]!;
    const at = this.spots[i]!;
    const calm = settings.reducedEffects;
    // Slams down from large, squashes past its size, then settles.
    const drop = calm ? 0 : Math.max(0, 1 - age / LAND_TICKS) * 1.8;
    const after = Math.max(0, Math.min(1, (age - LAND_TICKS) / SETTLE_TICKS));
    const punch = calm || age < LAND_TICKS ? 0 : -0.14 * Math.sin(after * Math.PI);
    const alpha = Math.min(1, 0.3 + age / LAND_TICKS) * fade;
    for (const letters of [word.shadow, word.face]) letters.setVisible(age >= 0).setScale(at.scale * (1 + drop + punch)).setAlpha(alpha);
    // The burst jumps out from behind as the word hits, a beat of recoil against it.
    const grow = Math.min(1, Math.max(0, age - LAND_TICKS + 2) / 3);
    const kick = calm ? 0 : 0.22 * (1 - after);
    word.burst.setVisible(grow > 0).setScale((at.burstScale ?? 1) * grow * (1 + kick))
      .setAngle(at.angle * 0.5 + (calm ? 0 : (1 - after) * (i ? 5 : -5))).setAlpha(fade);
  }
}
