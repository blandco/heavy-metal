import playerData from '../data/player.json';
import weapons from '../data/weapons.json';
import { TICK_SECONDS } from './constants';
import { DIR_ANGLES, DIR_VECTORS, wrapDir } from './directions';
import { Pool } from './pool';
import { createRng } from './rng';

export interface PlayerInput {
  /** Movement, -1..1 per axis. Length is clamped to 1. */
  moveX: number;
  moveY: number;
  /** Aim steps this tick: negative is counterclockwise. */
  rotate: number;
  /** Absolute aim direction from mouse or stick; null keeps the current aim. */
  aim: number | null;
  fire: boolean;
  secondary: boolean;
}

export interface Room {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface Player {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  aim: number;
  cooldown: number;
}

export interface Bullet {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  dir: number;
  ticksLeft: number;
  damage: number;
}

export type SimEvent =
  | { type: 'shot'; x: number; y: number; dir: number }
  | { type: 'bulletHitWall'; x: number; y: number; dir: number };

export const PLAYER_RADIUS = playerData.radius;
export const BULLET_RADIUS = weapons.rivetGun.bulletRadius;
const MAX_BULLETS = 128;

export class World {
  tick = 0;
  readonly player: Player;
  readonly bullets = new Pool<Bullet>(MAX_BULLETS, () => ({
    x: 0, y: 0, prevX: 0, prevY: 0, vx: 0, vy: 0, dir: 0, ticksLeft: 0, damage: 0,
  }));
  /** Filled by step(); the renderer reads it and then clears it. */
  readonly events: SimEvent[] = [];
  private readonly rng: () => number;

  constructor(readonly room: Room, seed = 1) {
    this.rng = createRng(seed);
    const x = (room.left + room.right) / 2;
    const y = (room.top + room.bottom) / 2;
    this.player = { x, y, prevX: x, prevY: y, vx: 0, vy: 0, aim: 6, cooldown: 0 };
  }

  step(input: PlayerInput): void {
    this.tick++;
    this.stepBullets();
    this.stepPlayer(input);
  }

  private stepPlayer(input: PlayerInput): void {
    const p = this.player;
    p.prevX = p.x;
    p.prevY = p.y;

    const length = Math.hypot(input.moveX, input.moveY);
    const scale = playerData.speed / Math.max(1, length);
    const maxChange = playerData.acceleration * TICK_SECONDS;
    const dvx = input.moveX * scale - p.vx;
    const dvy = input.moveY * scale - p.vy;
    const change = Math.hypot(dvx, dvy);
    const k = change > maxChange ? maxChange / change : 1;
    p.vx += dvx * k;
    p.vy += dvy * k;

    const r = playerData.radius;
    const nx = p.x + p.vx * TICK_SECONDS;
    const ny = p.y + p.vy * TICK_SECONDS;
    p.x = Math.min(this.room.right - r, Math.max(this.room.left + r, nx));
    p.y = Math.min(this.room.bottom - r, Math.max(this.room.top + r, ny));
    if (p.x !== nx) p.vx = 0;
    if (p.y !== ny) p.vy = 0;

    if (input.aim !== null) p.aim = input.aim;
    p.aim = wrapDir(p.aim + input.rotate);

    if (p.cooldown > 0) p.cooldown--;
    if (input.fire && p.cooldown === 0) this.fire(p);
  }

  private fire(p: Player): void {
    const weapon = weapons.rivetGun;
    p.cooldown = weapon.fireIntervalTicks;
    const dir = DIR_VECTORS[p.aim]!;
    // Keep the muzzle inside the room when the gun is pressed to a wall.
    const x = this.clampX(p.x + dir.x * playerData.muzzleForward - dir.y * playerData.muzzleSide);
    const y = this.clampY(p.y + dir.y * playerData.muzzleForward + dir.x * playerData.muzzleSide);
    this.events.push({ type: 'shot', x, y, dir: p.aim });

    const b = this.bullets.spawn();
    if (!b) return;
    const spread = ((this.rng() * 2 - 1) * weapon.spreadDegrees * Math.PI) / 180;
    const angle = DIR_ANGLES[p.aim]! + spread;
    b.x = b.prevX = x;
    b.y = b.prevY = y;
    b.vx = Math.cos(angle) * weapon.bulletSpeed;
    b.vy = Math.sin(angle) * weapon.bulletSpeed;
    b.dir = p.aim;
    b.ticksLeft = Math.round(weapon.range / weapon.bulletSpeed / TICK_SECONDS);
    b.damage = weapon.damage;
  }

  private stepBullets(): void {
    const { left, right, top, bottom } = this.room;
    for (let i = this.bullets.count - 1; i >= 0; i--) {
      const b = this.bullets.items[i]!;
      b.prevX = b.x;
      b.prevY = b.y;
      b.x += b.vx * TICK_SECONDS;
      b.y += b.vy * TICK_SECONDS;
      if (b.x <= left || b.x >= right || b.y <= top || b.y >= bottom) {
        this.events.push({
          type: 'bulletHitWall', x: this.clampX(b.x), y: this.clampY(b.y), dir: b.dir,
        });
        this.bullets.release(i);
      } else if (--b.ticksLeft <= 0) {
        this.bullets.release(i);
      }
    }
  }

  private clampX(x: number): number {
    return Math.min(this.room.right, Math.max(this.room.left, x));
  }

  private clampY(y: number): number {
    return Math.min(this.room.bottom, Math.max(this.room.top, y));
  }
}
