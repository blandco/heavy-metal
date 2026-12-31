import type Phaser from 'phaser';
import { DIR_NAMES, DIR_VECTORS, dirDelta, snapDir, wrapDir } from '../sim/directions';
import type { Player } from '../sim/world';
import { DEPTH } from './depth';
import { muzzleFrame } from './effects';

const WALK_FRAMES = 6;
const PIXELS_PER_FRAME = 8;
const RECOIL_PIXELS = 3;
const FLASH_SECONDS = 0.05;
const RETICLE_DISTANCE = 52;

/** Legs follow movement and the torso follows aim, so the two stay independent. */
export class PlayerView {
  private readonly shadow: Phaser.GameObjects.Image;
  private readonly legs: Phaser.GameObjects.Image;
  private readonly torso: Phaser.GameObjects.Image;
  private readonly muzzle: Phaser.GameObjects.Image;
  private readonly reticle: Phaser.GameObjects.Image;
  private legDir = 6;
  private walked = 0;
  private recoil = 0;
  private flash = 0;

  constructor(scene: Phaser.Scene) {
    this.shadow = scene.add.image(0, 0, 'heroes', 'hero1_shadow').setDepth(DEPTH.shadow).setAlpha(0.28);
    this.legs = scene.add.image(0, 0, 'heroes', 'hero1_legs_idle_n_0').setDepth(DEPTH.legs);
    this.torso = scene.add.image(0, 0, 'heroes', 'hero1_torso_n').setDepth(DEPTH.torso);
    this.muzzle = scene.add.image(0, 0, 'fx', 'muzzle_n_0').setDepth(DEPTH.muzzle).setVisible(false);
    this.reticle = scene.add.image(0, 0, 'fx', 'reticle').setDepth(DEPTH.reticle).setAlpha(0.85);
  }

  shot(): void {
    this.recoil = 1;
    this.flash = FLASH_SECONDS;
  }

  update(p: Player, alpha: number, dt: number, muzzle: { x: number; y: number }): void {
    const x = Math.round(p.prevX + (p.x - p.prevX) * alpha);
    const y = Math.round(p.prevY + (p.y - p.prevY) * alpha);
    const aim = DIR_VECTORS[p.aim]!;

    const speed = Math.hypot(p.vx, p.vy);
    if (speed > 8) {
      // Backpedal when moving against the aim, rather than twisting at the waist.
      const moveDir = snapDir(p.vx, p.vy);
      const backwards = Math.abs(dirDelta(p.aim, moveDir)) > 2;
      this.legDir = backwards ? wrapDir(moveDir + 4) : moveDir;
      this.walked += speed * dt * (backwards ? -1 : 1);
      const step = Math.floor(this.walked / PIXELS_PER_FRAME);
      const frame = ((step % WALK_FRAMES) + WALK_FRAMES) % WALK_FRAMES;
      this.legs.setFrame(`hero1_legs_walk_${DIR_NAMES[this.legDir]}_${frame}`);
    } else {
      if (Math.abs(dirDelta(p.aim, this.legDir)) > 1) this.legDir = p.aim;
      this.walked = 0;
      this.legs.setFrame(`hero1_legs_idle_${DIR_NAMES[this.legDir]}_0`);
    }

    this.recoil = Math.max(0, this.recoil - dt * 12);
    const kick = this.recoil * RECOIL_PIXELS;
    this.shadow.setPosition(x + 2, y + 4);
    this.legs.setPosition(x, y);
    this.torso.setFrame(`hero1_torso_${DIR_NAMES[p.aim]}`)
      .setPosition(Math.round(x - aim.x * kick), Math.round(y - aim.y * kick));

    this.flash = Math.max(0, this.flash - dt);
    this.muzzle.setVisible(this.flash > 0);
    if (this.flash > 0) {
      this.muzzle.setFrame(muzzleFrame(p.aim, this.flash > FLASH_SECONDS / 2 ? 0 : 1))
        .setPosition(Math.round(x + muzzle.x), Math.round(y + muzzle.y));
    }
    // Measured from the muzzle, so the reticle sits on the line of fire.
    this.reticle.setPosition(
      Math.round(x + muzzle.x + aim.x * RETICLE_DISTANCE),
      Math.round(y + muzzle.y + aim.y * RETICLE_DISTANCE));
  }
}
