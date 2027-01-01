import type Phaser from 'phaser';
import playerData from '../data/player.json';
import sprites from '../data/sprites.json';
import weapons from '../data/weapons.json';
import { DIR_NAMES, DIR_VECTORS, dirDelta, snapDir, wrapDir } from '../sim/directions';
import type { BulletKind, Player } from '../sim/types';
import { isModule, type World } from '../sim/world';
import { settings } from '../settings';
import { ActorSprite, lerp, type Frame } from './actor-sprite';
import { BOSS_LOOKS } from './boss-looks';
import { DEPTH, LIFT, actorDepth } from './depth';
import { muzzleFrame } from './effects';
import { ENEMY_LOOKS } from './enemy-looks';
import { outfit } from './outfit';

const LAMP = 0xffe9b0;
const FLASH_SECONDS = 0.06;
const RECOIL_PIXELS = 3;
const TORSO: Record<BulletKind, string> = { rivetGun: 'rivet', brineCutter: 'cutter', heavyMetal: 'heavyMetal' };
const MODULE_LIGHT = 0xffb45a;

/** Legs follow movement and the torso follows aim, so the two stay independent. */
export class PlayerView {
  private readonly legs: ActorSprite;
  private readonly torso: ActorSprite;
  private readonly down: ActorSprite;
  private readonly muzzle: Phaser.GameObjects.Image;
  private legDir = 6;
  private walked = 0;
  private recoil = 0;
  private flash = 0;
  private deathSpot = { x: 0, y: 0 };

  constructor(scene: Phaser.Scene, private readonly id: number) {
    const { origin } = sprites.hero;
    const atlas = this.id === 0 ? outfit.atlas : 'heroes';
    this.legs = new ActorSprite(scene, atlas, origin);
    this.torso = new ActorSprite(scene, atlas, origin, false);
    this.down = new ActorSprite(scene, atlas, origin);
    this.muzzle = scene.add.image(0, 0, 'fx', 'muzzle_n_0').setVisible(false);
  }

  /** Changes into the outfit as it is now. Otherwise a player keeps the one they arrived in. */
  dress(): void {
    if (this.id !== 0) return;
    for (const part of [this.legs, this.torso, this.down]) part.use(outfit.atlas, sprites.hero.origin);
  }

  shot(): void {
    this.recoil = 1;
    this.flash = FLASH_SECONDS;
  }

  died(x: number, y: number): void {
    this.deathSpot = { x, y };
  }

  update(p: Player, f: Frame): void {
    const hero = `hero${this.id + 1}`;
    if (p.state !== 'active') {
      this.legs.hide();
      this.torso.hide();
      this.muzzle.setVisible(false);
      const { x, y } = this.deathSpot;
      if (p.state === 'dead' || p.state === 'out') {
        this.down.show(`${hero}_down_0`, Math.round(x), Math.round(y), actorDepth(y, f.camY), { shadow: 0 });
      }
      return;
    }
    this.down.hide();
    const { x, y } = lerp(p, f.alpha);
    const aim = DIR_VECTORS[p.aim]!;
    const depth = actorDepth(y, f.camY);
    const superWeapon = f.world.wields(p);
    // Metal mode has the gun without the shield, and fires it for minutes, so it glows less.
    const { metal } = f.world;
    const kind: BulletKind = superWeapon ? 'heavyMetal' : p.weapon;

    const walkFrame = this.stepLegs(p, f);
    // Blink during the grace period after a hit.
    const blink = p.invulnerable > 0 && (metal || !superWeapon) && Math.floor(p.invulnerable / 4) % 2 === 0;
    const alpha = !blink ? 1 : settings.reducedEffects ? 0.8 : 0.35;
    const sink = p.inWater ? 4 : 0;
    this.legs.show(`${hero}_legs_${walkFrame}`, x, y + sink, depth, { wet: p.inWater, alpha: p.inWater ? 0.45 * alpha : alpha, time: f.time });

    this.recoil = Math.max(0, this.recoil - f.dt * 11);
    const kick = this.recoil * RECOIL_PIXELS * (superWeapon ? 2 : 1);
    const bob = walkFrame.startsWith('walk') && Number(walkFrame.at(-1)) % 4 >= 2 ? 1 : 0;
    this.torso.show(`${hero}_torso_${TORSO[kind]}_${DIR_NAMES[p.aim]}`,
      Math.round(x - aim.x * kick), Math.round(y - aim.y * kick) + sink - bob, depth + 0.003, { glow: 1, wet: p.inWater, alpha, time: f.time });

    this.flash = Math.max(0, this.flash - f.dt);
    const mx = x + aim.x * playerData.muzzleForward - aim.y * playerData.muzzleSide;
    const my = y + aim.y * playerData.muzzleForward + aim.x * playerData.muzzleSide;
    this.muzzle.setVisible(this.flash > 0);
    if (this.flash > 0) {
      const step = Math.min(sprites.fx.muzzle - 1, Math.floor((1 - this.flash / FLASH_SECONDS) * sprites.fx.muzzle));
      this.muzzle.setFrame(muzzleFrame(p.aim, step)).setPosition(Math.round(mx), Math.round(my) - LIFT)
        .setDepth(aim.y < -0.1 ? depth - 0.001 : depth + 0.01).setScale(superWeapon ? 1.8 : 1);
      f.rig.add(mx, my, superWeapon ? 200 : 125, superWeapon ? 0xff8f33 : 0xffc27a, settings.reducedEffects || metal ? 0.6 : 1.3, 4);
    }
    // A pool of light around the diver and a longer one along the beam. A snuffer shortens both.
    const lamp = f.world.lamp;
    f.rig.add(x, y - 10, 60 + 40 * lamp, LAMP, 0.75 * f.lamps, 10);
    f.rig.add(x + aim.x * 78 * lamp, y + aim.y * 78 * lamp - 10, 150 * lamp, LAMP, 1.05 * f.lamps * lamp, 9);
    if (superWeapon && !metal) f.rig.add(x, y, 190, 0xff7a1a, 0.6 + Math.sin(f.time * 14) * 0.12, 8);
  }

  private stepLegs(p: Player, f: Frame): string {
    const speed = Math.hypot(p.x - p.prevX, p.y - p.prevY) * 60;
    const { walkFrames, pixelsPerFrame } = sprites.hero;
    if (speed < 10 || f.world.sequence) {
      if (Math.abs(dirDelta(p.aim, this.legDir)) > 1) this.legDir = p.aim;
      return `idle_${DIR_NAMES[this.legDir]}_0`;
    }
    // Backpedal when moving against the aim, rather than twisting at the waist.
    const moveDir = snapDir(p.x - p.prevX, p.y - p.prevY);
    const backwards = Math.abs(dirDelta(p.aim, moveDir)) > 2;
    this.legDir = backwards ? wrapDir(moveDir + 4) : moveDir;
    this.walked += speed * f.dt * (backwards ? -1 : 1);
    const step = Math.floor(this.walked / pixelsPerFrame) % walkFrames;
    return `walk_${DIR_NAMES[this.legDir]}_${(step + walkFrames) % walkFrames}`;
  }
}

/** Machines, the boss, projectiles, pickups and pads. Pools of images mirror the pools in the rules. */
export class ActorsView {
  private readonly players: PlayerView[] = [];
  private readonly enemies: ActorSprite[];
  private readonly boss: ActorSprite;
  private readonly bossParts: ActorSprite[] = [];
  private bossPartsUsed = 0;
  private readonly bullets: Phaser.GameObjects.Image[];
  private readonly charges: Phaser.GameObjects.Image[];
  private readonly pickups: ActorSprite[];
  private readonly pads: { sprite: ActorSprite; ring: Phaser.GameObjects.Image }[];
  private readonly shine: Phaser.GameObjects.Image[];

  constructor(private readonly scene: Phaser.Scene, world: World) {
    this.enemies = world.enemies.items.map(() => new ActorSprite(scene, 'enemies', sprites.walker.origin));
    this.boss = new ActorSprite(scene, 'enemies', sprites.boss.origin);
    this.bullets = world.bullets.items.map(() => scene.add.image(0, 0, 'fx').setDepth(DEPTH.projectiles).setVisible(false));
    this.charges = world.charges.items.map(() =>
      scene.add.image(0, 0, 'props', 'charge_0').setOrigin(0.5, sprites.charge.origin[1]).setVisible(false));
    this.pickups = world.pickups.items.map(() => new ActorSprite(scene, 'props', sprites.item.origin));
    this.shine = world.pickups.items.map(() =>
      scene.add.image(0, 0, 'fx', 'glow').setBlendMode('ADD').setDepth(DEPTH.groundFx).setVisible(false));
    this.pads = world.challenges.pads.map(() => ({
      sprite: new ActorSprite(scene, 'props', sprites.pad.origin, false),
      ring: scene.add.image(0, 0, 'fx', 'ring').setBlendMode('ADD').setDepth(DEPTH.groundFx).setVisible(false),
    }));
  }

  player(id: number): PlayerView {
    return (this.players[id] ??= new PlayerView(this.scene, id));
  }

  update(f: Frame): void {
    for (const p of f.world.players) this.player(p.id).update(p, f);
    this.drawPads(f);
    this.drawEnemies(f);
    this.drawBoss(f);
    this.drawProjectiles(f);
    this.drawPickups(f);
  }

  private drawPads(f: Frame): void {
    f.world.challenges.pads.forEach((pad, i) => {
      const { sprite, ring } = this.pads[i]!;
      const near = pad.y > f.camY - 40 && pad.y < f.camY + 400;
      if (!near) {
        sprite.hide();
        ring.setVisible(false);
        return;
      }
      const lit = pad.state === 'ready' || pad.state === 'active';
      sprite.show(pad.state === 'done' ? 'pad_done' : `pad_${pad.kind}`, pad.x, pad.y, DEPTH.pad, { glow: lit ? 0.75 + Math.sin(f.time * 5) * 0.25 : 0.05 });
      const k = (f.time * 0.7) % 1;
      ring.setVisible(pad.state === 'ready').setPosition(pad.x, pad.y).setTint(0xff8f33)
        .setScale(0.3 + k * 0.45, (0.3 + k * 0.45) * 0.8).setAlpha((1 - k) * 0.55);
      if (lit) f.rig.add(pad.x, pad.y - 4, 120, 0xff8f33, 0.8 + Math.sin(f.time * 5) * 0.2, 5);
    });
  }

  private drawEnemies(f: Frame): void {
    const { items, count } = f.world.enemies;
    this.enemies.forEach((sprite, i) => {
      const e = items[i]!;
      if (i >= count || e.y < f.camY - 50) sprite.hide();
      else ENEMY_LOOKS[e.kind](sprite, e, f, lerp(e, f.alpha));
    });
  }

  private drawBoss(f: Frame): void {
    const { boss, plan } = f.world;
    this.bossPartsUsed = 0;
    if (!boss || boss.state === 'gone') this.boss.hide();
    else BOSS_LOOKS[plan.boss](this.boss, boss, f, this.bossPart);
    for (let i = this.bossPartsUsed; i < this.bossParts.length; i++) this.bossParts[i]!.hide();
  }

  private readonly bossPart = (i: number): ActorSprite => {
    this.bossPartsUsed = Math.max(this.bossPartsUsed, i + 1);
    return (this.bossParts[i] ??= new ActorSprite(this.scene, 'enemies', sprites.boss.origin));
  };

  private drawProjectiles(f: Frame): void {
    const { bullets, charges } = f.world;
    this.bullets.forEach((image, i) => {
      image.setVisible(i < bullets.count);
      if (i >= bullets.count) return;
      const b = bullets.items[i]!;
      const { x, y } = lerp(b, f.alpha);
      image.setFrame(`bullet_${b.kind}_${DIR_NAMES[b.dir]}`).setPosition(x, y - LIFT);
      const big = b.kind === 'heavyMetal';
      if (big || i % 3 === 0) f.rig.add(x, y, big ? 130 : 46, b.kind === 'brineCutter' ? 0x86eadb : 0xff9a3d, big ? (f.world.metal ? 0.4 : 0.9) : 0.5, big ? 2.5 : 0.8);
    });
    this.charges.forEach((image, i) => {
      image.setVisible(i < charges.count);
      if (i >= charges.count) return;
      const c = charges.items[i]!;
      const { x, y } = lerp(c, f.alpha);
      const hop = Math.sin((c.fuse / weapons.depthCharge.fuseTicks) * Math.PI) * 18;
      image.setPosition(x, Math.round(y - hop)).setDepth(actorDepth(y, f.camY));
      f.rig.add(x, y - hop, 60, 0xff7a1a, settings.reducedEffects || c.fuse % 8 < 4 ? 0.9 : 0.4, 2);
    });
  }

  private drawPickups(f: Frame): void {
    const { items, count } = f.world.pickups;
    this.pickups.forEach((sprite, i) => {
      const item = items[i]!;
      const shine = this.shine[i]!;
      // Expiring pickups blink faster as time runs out.
      const left = item.ticksLeft;
      const hidden = i >= count || item.y < f.camY - 30 || (left < 180 && Math.floor(left / (settings.reducedEffects ? 20 : left < 80 ? 5 : 10)) % 2 === 0);
      shine.setVisible(!hidden);
      if (hidden) {
        sprite.hide();
        return;
      }
      const module = isModule(item.kind);
      const bob = Math.round(Math.sin(f.time * 4 + i) * 2);
      const x = Math.round(item.x);
      const y = Math.round(item.y);
      sprite.show(module ? `module_${item.kind}` : `pickup_${item.kind}`, x, y - 3 + bob, actorDepth(y, f.camY), { glow: 0.9, shadow: 0.7 });
      shine.setPosition(x, y).setTint(module ? 0xff8f33 : 0x4fd0c6).setScale(module ? 0.62 : 0.4, module ? 0.46 : 0.28).setAlpha(0.35 + Math.sin(f.time * 4) * 0.1);
      f.rig.add(x, y - 6, module ? 110 : 60, module ? MODULE_LIGHT : 0x86eadb, module ? 1 : 0.5, module ? 4 : 0.9);
    });
  }
}
