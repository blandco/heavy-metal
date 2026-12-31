import type Phaser from 'phaser';
import { DIR_ANGLES, DIR_NAMES } from '../sim/directions';
import { Pool } from '../sim/pool';
import { DEPTH } from './depth';

interface Particle {
  image: Phaser.GameObjects.Image;
  x: number;
  y: number;
  /** Fake height, so casings arc and bounce on the floor. */
  z: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  age: number;
  life: number;
  spins: boolean;
}

const MAX_PARTICLES = 300;

/** Cosmetic particles. Runs on render time and never affects game logic. */
export class Effects {
  private readonly pool: Pool<Particle>;

  constructor(scene: Phaser.Scene) {
    this.pool = new Pool<Particle>(MAX_PARTICLES, () => ({
      image: scene.add.image(0, 0, 'fx', 'spark').setVisible(false),
      x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, gravity: 0, age: 0, life: 1, spins: false,
    }));
  }

  get count(): number {
    return this.pool.count;
  }

  casing(x: number, y: number, dir: number): void {
    // Eject to the shooter's right.
    const angle = DIR_ANGLES[dir]! + Math.PI / 2 + (Math.random() - 0.5) * 0.7;
    const speed = 35 + Math.random() * 30;
    this.emit('casing_0', DEPTH.debris, x, y, angle, speed, {
      z: 8, vz: 50 + Math.random() * 25, gravity: 260, life: 1.6, spins: true,
    });
  }

  wallHit(x: number, y: number, dir: number): void {
    const back = DIR_ANGLES[dir]! + Math.PI;
    for (let i = 0; i < 7; i++) {
      const angle = back + (Math.random() - 0.5) * 2.4;
      const frame = i < 4 ? 'spark' : 'salt';
      this.emit(frame, DEPTH.sparks, x, y, angle, 50 + Math.random() * 130, {
        z: 0, vz: 0, gravity: 0, life: 0.12 + Math.random() * 0.2, spins: false,
      });
    }
  }

  update(dt: number): void {
    for (let i = this.pool.count - 1; i >= 0; i--) {
      const p = this.pool.items[i]!;
      p.age += dt;
      if (p.age >= p.life) {
        p.image.setVisible(false);
        this.pool.release(i);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.gravity > 0) {
        p.vz -= p.gravity * dt;
        p.z += p.vz * dt;
        if (p.z <= 0) {
          p.z = 0;
          p.vz = p.vz < -30 ? -p.vz * 0.4 : 0;
          p.vx *= 0.5;
          p.vy *= 0.5;
          if (p.vz === 0) p.vx = p.vy = p.gravity = 0;
        }
        if (p.spins) p.image.setFrame(Math.floor(p.age * 16) % 2 ? 'casing_1' : 'casing_0');
      }
      const left = 1 - p.age / p.life;
      p.image.setPosition(Math.round(p.x), Math.round(p.y - p.z)).setAlpha(Math.min(1, left * 3));
    }
  }

  private emit(
    frame: string, depth: number, x: number, y: number, angle: number, speed: number,
    rest: Pick<Particle, 'z' | 'vz' | 'gravity' | 'life' | 'spins'>,
  ): void {
    const p = this.pool.spawn();
    if (!p) return;
    Object.assign(p, rest, { x, y, age: 0, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed });
    p.image.setFrame(frame).setDepth(depth).setPosition(Math.round(x), Math.round(y - p.z))
      .setAlpha(1).setVisible(true);
  }
}

export const muzzleFrame = (dir: number, frame: number) => `muzzle_${DIR_NAMES[dir]}_${frame}`;
