import Phaser from 'phaser';
import type { Device } from '../input/input-hub';
import { LEVELS } from '../levels';
import { outfit } from '../render/outfit';
import { themeOf } from '../render/theme';
import { services } from '../services';
import type { ClearBonus } from '../sim/scoring';
import type { Carry, Mode } from '../sim/world';
import { outfitNow, trophyOf, type Trophy } from '../trophies';
import { COLOR, text } from './ui';

export interface LiftRide {
  /** The shaft being entered, as an index into LEVELS. */
  level: number;
  carry: Carry;
  devices: Device[];
  mode: Mode;
  bonus: ClearBonus | null;
  ranked: boolean;
  /** Won for the first time in the shaft above. */
  trophy: Trophy | null;
}

const TILE = 32;
const SPEED = 190;
/** Presses left over from the fight must not skip it. */
const GUARD_SECONDS = 0.8;
const RIDE_SECONDS = 8;
const RIDER_X = [298, 342];

/** The ride between two shafts: what was earned, and what is waiting below. */
export class LiftScene extends Phaser.Scene {
  private ride!: LiftRide;
  private walls: Phaser.GameObjects.Image[] = [];
  private lamps: Phaser.GameObjects.Rectangle[] = [];
  private age = 0;
  private leaving = false;

  constructor() {
    super('lift');
  }

  create(ride: LiftRide): void {
    this.ride = ride;
    this.age = 0;
    this.leaving = false;
    services.input.settle();
    // Usually done already. This is a second chance if the new trophy failed to load.
    void outfit.prepare(this.textures, outfitNow());
    const from = LEVELS[ride.level - 1]!;
    const to = LEVELS[ride.level]!;
    this.cameras.main.setBackgroundColor(0x070b0f);

    // The shaft walls stream past, the old shaft's rock giving way to the next one's.
    this.walls = [];
    for (let row = 0; row < 13; row++) {
      for (const x of [0, 1, 2, 17, 18, 19]) this.walls.push(this.add.image(x * TILE, row * TILE, themeOf(from).tileset, 'wall_face_0').setOrigin(0).setData('row', row));
    }
    this.lamps = [0, 1].flatMap((i) => [104, 532].map((x) => this.add.rectangle(x, i * 210, 5, 16, 0xffd873)));
    this.add.rectangle(320, 283, 118, 8, 0x4a505c);
    this.add.rectangle(320, 288, 118, 3, 0x1b2028);
    for (const x of [264, 376]) this.add.rectangle(x, 211, 2, 146, 0x3a414c);
    ride.carry.players.forEach((_, i) => {
      const x = ride.carry.players.length === 1 ? 320 : RIDER_X[i]!;
      for (const part of ['legs_idle_s_0', 'torso_rivet_s', 'torso_rivet_s_glow']) this.add.image(x, 268, i === 0 ? outfit.atlas : 'heroes', `hero${i + 1}_${part}`);
    });

    text(this, 320, 22, ride.mode === 'metal' ? 'chrome' : 'big', 'Going down').setOrigin(0.5, 0);
    text(this, 320, 78, 'small', from.outro ?? '').setOrigin(0.5, 0);
    const { bonus, carry } = ride;
    if (bonus) text(this, 320, 98, 'small', `Clear ${bonus.clear}   Lives ${bonus.lives}   Time ${bonus.time}`, COLOR.teal).setOrigin(0.5, 0);
    text(this, 320, 114, 'medium', `Score ${carry.score}`, COLOR.orange).setOrigin(0.5, 0);
    text(this, 320, 308, 'medium', to.name, COLOR.white).setOrigin(0.5, 0);
    text(this, 320, 334, 'small', 'Armor refilled   Press start', COLOR.teal).setOrigin(0.5, 0);
    const next = trophyOf(to.boss);
    if (ride.trophy && next) text(this, 320, 347, 'small', `Next trophy: beat ${next.from}`, COLOR.orange).setOrigin(0.5, 0);
  }

  override update(_time: number, delta: number): void {
    const dt = Math.min(delta, 100) / 1000;
    this.age += dt;
    const travelled = this.age * SPEED;
    const next = themeOf(LEVELS[this.ride.level]!).tileset;
    for (const wall of this.walls) {
      const span = 13 * TILE;
      const y = (((wall.getData('row') as number) * TILE - travelled) % span + span) % span - TILE;
      // Swap a tile only as it wraps round to the bottom, out of sight.
      if (y > wall.y && this.age > RIDE_SECONDS * 0.3) wall.setTexture(next, 'wall_face_0');
      wall.y = y;
    }
    for (const lamp of this.lamps) {
      lamp.y -= SPEED * dt;
      if (lamp.y < -20) lamp.y += 420;
    }
    const events = services.input.takeMenu();
    const skip = this.age > GUARD_SECONDS && events.some((e) => e.action === 'confirm' || e.action === 'start');
    // The ride waits for a player who has switched to another window.
    const done = this.age > RIDE_SECONDS && !document.hidden && document.hasFocus();
    if ((skip || done) && !this.leaving) {
      this.leaving = true;
      const { level, carry, devices, mode, ranked } = this.ride;
      this.scene.start('game', { level, carry, devices, mode, ranked });
    }
  }
}
