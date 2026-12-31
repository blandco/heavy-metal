import type Phaser from 'phaser';
import { GAME_CONFIG } from '../config/game.config';
import { settings } from '../settings';
import { MODULE_IDS } from '../sim/modules';
import type { BreakerSequence } from '../sim/sequence';
import type { SimEvent } from '../sim/types';
import { VIEW_H, VIEW_W } from '../sim/world';
import { COLOR, text } from './ui';

const CX = VIEW_W / 2;
const CY = 128;
const DARK = 0.78;
const FLY_TICKS = 14;
const FADE_TICKS = 14;
/** Where each module comes from, and where it locks into the cannon. */
const PATHS = [
  { fromX: -60, fromY: 40, x: -30, y: 0 },
  { fromX: VIEW_W + 60, fromY: 40, x: 36, y: 0 },
  { fromX: -60, fromY: VIEW_H, x: -8, y: 20 },
  { fromX: VIEW_W + 60, fromY: VIEW_H, x: 4, y: -18 },
];

/** Draws the frozen HEAVY BREAKER moment from the sequence's own ticks. */
export class SequenceView {
  private readonly shade: Phaser.GameObjects.Rectangle;
  private readonly modules: Phaser.GameObjects.Image[];
  private readonly cannon: Phaser.GameObjects.Image;
  private readonly glow: Phaser.GameObjects.Image;
  private readonly words: Phaser.GameObjects.BitmapText[];
  private readonly flashRect: Phaser.GameObjects.Rectangle;
  private readonly sparks: Phaser.GameObjects.Particles.ParticleEmitter;
  private flash = 0;
  private shake = 0;

  constructor(private readonly scene: Phaser.Scene) {
    const { add } = scene;
    this.shade = add.rectangle(CX, VIEW_H / 2, VIEW_W + 40, VIEW_H + 40, 0x050c11).setVisible(false);
    this.glow = add.image(CX, CY, 'fx', 'glow').setBlendMode('ADD').setTint(0xff7a1a).setVisible(false);
    this.modules = MODULE_IDS.map((id) => add.image(0, 0, 'props', `module_${id}`).setScale(2).setVisible(false));
    this.cannon = add.image(CX, CY, 'props', 'cannon_0').setScale(2).setVisible(false);
    this.sparks = add.particles(0, 0, 'fx', {
      frame: 'spark', emitting: false, speed: { min: 90, max: 330 }, lifespan: { min: 200, max: 520 }, gravityY: 420,
      scale: { start: 1.4, end: 0.4 }, tint: [0xffe79c, 0xff8f33, 0xffffff], blendMode: 'ADD',
    });
    const [first = '', ...rest] = GAME_CONFIG.superWeaponName.split(' ');
    this.words = [first, rest.join(' ')].map((w, i) => text(scene, CX, 214 + i * 56, 'big', w).setOrigin(0.5).setVisible(false));
    this.flashRect = add.rectangle(CX, VIEW_H / 2, VIEW_W + 40, VIEW_H + 40, 0xfff3c4).setAlpha(0);
  }

  handle(e: SimEvent): void {
    if (e.type === 'sequenceSlam') {
      const last = e.index === this.modules.length - 1;
      const to = PATHS[e.index]!;
      this.hit(CX + to.x, CY + to.y, last ? 40 : 18, last ? 9 : 5, last ? 1 : 0.45);
    } else if (e.type === 'sequenceName') {
      this.hit(CX, 214 + e.word * 56, 26, e.word ? 10 : 7, e.word ? 0.9 : 0.6);
    }
  }

  private hit(x: number, y: number, sparks: number, shake: number, flash: number): void {
    this.sparks.explode(sparks, x, y);
    this.shake = shake * (settings.reducedEffects ? 0.12 : 1);
    // Mild on purpose: a warm tint, never a full white screen.
    this.flash = flash * (settings.reducedEffects ? 0.05 : 0.2);
  }

  update(sequence: BreakerSequence | null, alpha: number, dt: number): void {
    this.flash = Math.max(0, this.flash - dt * 1.4);
    this.flashRect.setAlpha(this.flash);
    this.shake = Math.max(0, this.shake - this.shake * 9 * dt - dt * 2);
    const camera = this.scene.cameras.main;
    camera.setScroll(Math.round((Math.random() * 2 - 1) * this.shake), Math.round((Math.random() * 2 - 1) * this.shake));

    const on = sequence !== null;
    this.shade.setVisible(on);
    if (!sequence) {
      for (const o of [this.glow, this.cannon, ...this.modules, ...this.words]) o.setVisible(false);
      return;
    }
    const t = sequence.tick + alpha;
    const out = Math.max(0, Math.min(1, (sequence.endTick - t) / FADE_TICKS));
    this.shade.setAlpha(DARK * Math.min(1, t / 20) * out);

    const built = t >= sequence.slamTicks[3]!;
    this.modules.forEach((image, i) => {
      const slam = sequence.slamTicks[i]!;
      const k = Math.max(0, Math.min(1, 1 - (slam - t) / FLY_TICKS));
      const path = PATHS[i]!;
      const ease = k ** 3;
      image.setVisible(k > 0 && !built)
        .setPosition(Math.round(path.fromX + (CX + path.x - path.fromX) * ease), Math.round(path.fromY + (CY + path.y - path.fromY) * ease))
        .setAngle((1 - ease) * (i % 2 ? -200 : 200));
    });
    const since = t - sequence.slamTicks[3]!;
    const pop = built ? 1 + Math.max(0, 0.35 - since * 0.05) : 1;
    this.cannon.setVisible(built).setScale(2 * pop).setAlpha(out);
    this.glow.setVisible(built).setScale(2.6 + Math.sin(t * 0.2) * 0.2).setAlpha((settings.reducedEffects ? 0.3 : 0.5) * out);

    this.words.forEach((word, i) => {
      const age = t - sequence.nameTicks[i]!;
      // Each word drops in from large to full size over a few ticks.
      word.setVisible(age >= 0).setScale(1.25 + Math.max(0, 1 - age / 6) * 1.6).setAlpha(Math.min(1, 0.3 + age / 6) * out).setTint(COLOR.white);
    });
  }
}
