import Phaser from 'phaser';
import { QUALITY, settings } from '../settings';
import { VIEW_H, VIEW_W } from '../sim/world';
import { DEPTH } from './depth';

interface Mote {
  image: Phaser.GameObjects.Image;
  x: number;
  y: number;
  depth: number;
  phase: number;
}

/** Layers in front of the action: light shafts, drifting salt and overhead pipes. */
export class Atmosphere {
  private readonly motes: Mote[];
  private readonly shafts: Phaser.GameObjects.Image[];
  private readonly pipes: Phaser.GameObjects.Image[];

  constructor(scene: Phaser.Scene, theme: { dust: number; shaft: number }) {
    this.motes = Array.from({ length: QUALITY.high.dust }, (_, i) => ({
      image: scene.add.image(0, 0, 'fx', i % 4 ? 'pixel' : 'spark').setScrollFactor(0).setDepth(DEPTH.dust).setTint(theme.dust).setVisible(false),
      x: Math.random() * VIEW_W, y: Math.random() * VIEW_H, depth: 0.8 + Math.random() * 0.8, phase: Math.random() * 6,
    }));
    this.shafts = [90, 300, 520].map((x) =>
      scene.add.image(x, 0, 'fx', 'shaft').setScrollFactor(0).setDepth(DEPTH.shafts).setBlendMode(Phaser.BlendModes.ADD).setAngle(14).setScale(1.5, 1.9).setTint(theme.shaft));
    // Pipes stay at the edges and faint, so they never hide a threat.
    this.pipes = [0, 1, 2, 3].map((i) =>
      scene.add.image(i % 2 ? VIEW_W - 2 : 2, 0, 'props', 'pipe_v_0').setScrollFactor(0).setDepth(DEPTH.foreground).setTint(0x24363f).setAlpha(0.85));
  }

  update(dt: number, camY: number, time: number, brightness: number): void {
    const q = QUALITY[settings.quality];
    this.motes.forEach((m, i) => {
      m.image.setVisible(i < q.dust);
      if (i >= q.dust) return;
      m.x += (6 + Math.sin(time * 0.7 + m.phase) * 8) * dt * m.depth;
      m.y += 7 * dt * m.depth;
      const x = Phaser.Math.Wrap(m.x, 0, VIEW_W);
      const y = Phaser.Math.Wrap(m.y - camY * m.depth, 0, VIEW_H);
      m.image.setPosition(Math.round(x), Math.round(y)).setAlpha(0.16 + 0.16 * Math.sin(time + m.phase) ** 2);
    });
    this.shafts.forEach((s, i) => {
      const span = 900;
      const y = Phaser.Math.Wrap(-camY * 0.92 + i * 330, -300, span - 300);
      s.setVisible(q.shafts).setPosition(s.x, Math.round(y)).setAlpha((0.08 + 0.03 * Math.sin(time * 0.6 + i * 2)) * brightness);
    });
    this.pipes.forEach((p, i) => {
      const y = Phaser.Math.Wrap(-camY * 1.35 + i * 390, -100, 1460);
      p.setVisible(q.foreground).setY(Math.round(y));
    });
  }
}
