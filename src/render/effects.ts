import Phaser from 'phaser';
import sprites from '../data/sprites.json';
import { DIR_ANGLES, DIR_NAMES } from '../sim/directions';
import { Pool } from '../sim/pool';
import { QUALITY, settings } from '../settings';
import { DEPTH, LIFT } from './depth';
import type { LightRig } from './lights';

const ADD = Phaser.BlendModes.ADD;
const NORMAL = Phaser.BlendModes.NORMAL;

interface Particle {
  image: Phaser.GameObjects.Image;
  x: number;
  y: number;
  /** Height above the ground, so debris arcs and bounces. */
  z: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  drag: number;
  age: number;
  life: number;
  scale: number;
  grow: number;
  alpha: number;
  /** Animated frames "<name>_<i>", or 0 for a still image. */
  frames: number;
  name: string;
  spin: boolean;
}

interface Flash {
  x: number;
  y: number;
  radius: number;
  color: number;
  intensity: number;
  age: number;
  life: number;
}

type Look = Partial<Omit<Particle, 'image' | 'x' | 'y' | 'age'>> & { depth?: number; tint?: number; add?: boolean };

const MAX_DECALS = 40;
const rnd = (min: number, max: number) => min + Math.random() * (max - min);

/** Cosmetic effects, all pooled. Runs on render time and never affects the rules. */
export class Effects {
  private readonly particles: Pool<Particle>;
  private readonly flashes = new Pool<Flash>(32, () => ({ x: 0, y: 0, radius: 0, color: 0, intensity: 0, age: 0, life: 1 }));
  private readonly decals: Phaser.GameObjects.Image[];
  private nextDecal = 0;
  private shakePower = 0;
  shakeX = 0;
  shakeY = 0;

  constructor(scene: Phaser.Scene) {
    this.particles = new Pool<Particle>(QUALITY.high.particles, () => ({
      image: scene.add.image(0, 0, 'fx', 'spark').setVisible(false),
      x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, gravity: 0, drag: 0, age: 0, life: 1, scale: 1, grow: 0, alpha: 1,
      frames: 0, name: '', spin: false,
    }));
    this.decals = Array.from({ length: MAX_DECALS }, () =>
      scene.add.image(0, 0, 'fx', 'scorch_0').setDepth(DEPTH.decal + 0.5).setTint(0x0b1a24).setVisible(false));
  }

  get count(): number {
    return this.particles.count;
  }

  shake(power: number): void {
    this.shakePower = Math.max(this.shakePower, power * (settings.reducedEffects ? 0.12 : 1));
  }

  flash(x: number, y: number, radius: number, color: number, intensity: number, life: number): void {
    const f = this.flashes.spawn();
    if (f) Object.assign(f, { x, y, radius, color, intensity: intensity * (settings.reducedEffects ? 0.5 : 1), life, age: 0 });
  }

  scorch(x: number, y: number, big: boolean): void {
    this.decals[this.nextDecal]!.setFrame(big ? 'scorch_0' : 'scorch_1').setPosition(Math.round(x), Math.round(y)).setVisible(true);
    this.nextDecal = (this.nextDecal + 1) % MAX_DECALS;
  }

  casing(x: number, y: number, dir: number): void {
    const angle = DIR_ANGLES[dir]! + Math.PI / 2 + rnd(-0.4, 0.4);
    this.burst(1, x, y, angle, 0, 35, 65, {
      name: 'casing', frames: sprites.fx.casing, spin: true, z: LIFT, vz: rnd(50, 80), gravity: 260, life: 1.6, depth: DEPTH.debris,
    });
  }

  sparks(x: number, y: number, angle: number, spread: number, count: number, tint = 0xffa63d): void {
    this.burst(count, x, y - LIFT, angle, spread, 60, 210, { name: 'spark', life: 0.28, drag: 4, tint, add: true, depth: DEPTH.effects });
  }

  saltSpray(x: number, y: number, count: number, tint = 0xe8eeea): void {
    this.burst(count, x, y, 0, Math.PI, 20, 90, {
      name: 'pixel', z: 4, vz: rnd(40, 90), gravity: 240, life: 0.7, tint, depth: DEPTH.effects,
    });
  }

  shards(x: number, y: number, count: number, tint: number, power = 1): void {
    this.burst(count, x, y, 0, Math.PI, 30 * power, 130 * power, {
      name: 'shard', frames: sprites.fx.shard, spin: true, z: 8, vz: 100 * power, gravity: 300, life: 1.1, tint, depth: DEPTH.debris,
    });
  }

  smoke(x: number, y: number, count: number, tint = 0x526973, size = 1): void {
    this.burst(count, x, y - LIFT, -Math.PI / 2, 1.6, 6, 34, {
      name: 'smoke', frames: sprites.fx.smoke, life: 0.95, drag: 1.5, scale: size, grow: 0.5, alpha: 0.6, tint, depth: DEPTH.effects - 1,
    });
  }

  splash(x: number, y: number, big: boolean): void {
    this.burst(1, x, y, 0, 0, 0, 0, { name: 'splash', frames: sprites.fx.splash, life: 0.4, tint: 0xbfe8e4, depth: DEPTH.groundFx, scale: big ? 1.3 : 0.8 });
    this.burst(big ? 9 : 3, x, y, 0, Math.PI, 12, 50, { name: 'pixel', z: 1, vz: big ? 85 : 50, gravity: 260, life: 0.5, tint: 0x9fdcd8, depth: DEPTH.effects });
  }

  /** @param size 1 is a normal machine; the boss uses larger */
  explosion(x: number, y: number, size: number): void {
    this.emit(x, y - LIFT, 0, 0, { name: 'explosion', frames: sprites.fx.explosion, life: 0.42 + size * 0.1, scale: size, depth: DEPTH.effects + 1 });
    this.emit(x, y - LIFT, 0, 0, { name: 'glow', life: 0.24, scale: size * 0.9, grow: 1, alpha: settings.reducedEffects ? 0.2 : 0.5, tint: 0xff8f33, add: true, depth: DEPTH.glow });
    this.sparks(x, y, 0, Math.PI, Math.round(10 * size));
    this.shards(x, y, Math.round(5 * size), 0x8f4b26, size);
    this.smoke(x, y, Math.round(4 * size), 0x374a54, size);
    this.flash(x, y - 6, 110 + 60 * size, 0xff9a3d, 1.7, 0.34);
    this.scorch(x, y, size > 0.8);
    this.shake(1.6 * size);
  }

  shockwave(x: number, y: number, scale: number, tint: number, life = 0.45): void {
    this.emit(x, y - LIFT, 0, 0, { name: 'ring', life, scale: 0.15, grow: scale / life, alpha: settings.reducedEffects ? 0.35 : 0.75, tint, add: true, depth: DEPTH.glow });
  }

  puff(x: number, y: number, tint: number): void {
    this.emit(x, y - LIFT, 0, 0, { name: 'glow', life: 0.18, scale: 0.16, alpha: 0.8, tint, add: true, depth: DEPTH.glow });
  }

  update(dt: number, camY: number, rig: LightRig): void {
    for (let i = this.particles.count - 1; i >= 0; i--) {
      const p = this.particles.items[i]!;
      p.age += dt;
      if (p.age >= p.life || p.y > camY + 460) {
        p.image.setVisible(false);
        this.particles.release(i);
        continue;
      }
      this.move(p, dt);
      const k = p.age / p.life;
      if (p.frames > 0) {
        const f = p.spin ? Math.floor(p.age * (p.z > 0 ? 18 : 0)) % p.frames : Math.min(p.frames - 1, Math.floor(k * p.frames));
        p.image.setFrame(`${p.name}_${f}`);
      }
      p.image.setPosition(Math.round(p.x), Math.round(p.y - p.z))
        .setScale(p.scale + p.grow * p.age).setAlpha(p.alpha * Math.min(1, (1 - k) * 2.5));
    }
    for (let i = this.flashes.count - 1; i >= 0; i--) {
      const f = this.flashes.items[i]!;
      f.age += dt;
      if (f.age >= f.life) this.flashes.release(i);
      else rig.add(f.x, f.y, f.radius, f.color, f.intensity * (1 - f.age / f.life), 3);
    }
    this.shakePower = Math.max(0, this.shakePower - this.shakePower * 7 * dt - dt * 1.5);
    this.shakeX = Math.round(rnd(-1, 1) * this.shakePower);
    this.shakeY = Math.round(rnd(-1, 1) * this.shakePower);
  }

  private move(p: Particle, dt: number): void {
    const keep = Math.max(0, 1 - p.drag * dt);
    p.vx *= keep;
    p.vy *= keep;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.gravity === 0) return;
    p.vz -= p.gravity * dt;
    p.z += p.vz * dt;
    if (p.z > 0) return;
    p.z = 0;
    p.vx *= 0.5;
    p.vy *= 0.5;
    p.vz = p.vz < -40 ? -p.vz * 0.4 : 0;
    if (p.vz === 0) p.vx = p.vy = p.gravity = 0;
  }

  private burst(count: number, x: number, y: number, angle: number, spread: number, min: number, max: number, look: Look): void {
    for (let i = 0; i < count; i++) {
      const a = angle + rnd(-spread, spread);
      const speed = rnd(min, max);
      this.emit(x, y, Math.cos(a) * speed, Math.sin(a) * speed, {
        ...look, life: (look.life ?? 1) * rnd(0.6, 1.1), vz: (look.vz ?? 0) * rnd(0.6, 1.2),
      });
    }
  }

  private emit(x: number, y: number, vx: number, vy: number, look: Look): void {
    if (this.particles.count >= QUALITY[settings.quality].particles) return;
    const p = this.particles.spawn();
    if (!p) return;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.z = look.z ?? 0;
    p.vz = look.vz ?? 0;
    p.gravity = look.gravity ?? 0;
    p.drag = look.drag ?? 0;
    p.age = 0;
    p.life = look.life ?? 1;
    p.scale = look.scale ?? 1;
    p.grow = look.grow ?? 0;
    p.alpha = look.alpha ?? 1;
    p.frames = look.frames ?? 0;
    p.name = look.name ?? 'spark';
    p.spin = look.spin ?? false;
    p.image.setFrame(p.frames > 0 ? `${p.name}_0` : p.name).setDepth(look.depth ?? DEPTH.effects)
      .setTint(look.tint ?? 0xffffff).setBlendMode(look.add ? ADD : NORMAL)
      .setPosition(Math.round(x), Math.round(y - p.z)).setScale(p.scale).setAlpha(p.alpha).setVisible(true);
  }
}

export const muzzleFrame = (dir: number, frame: number) => `muzzle_${DIR_NAMES[dir]}_${frame}`;
