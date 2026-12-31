import type Phaser from 'phaser';
import playerData from '../data/player.json';
import enemyData from '../data/enemies.json';
import sprites from '../data/sprites.json';
import weapons from '../data/weapons.json';
import { DIR_NAMES, DIR_VECTORS, dirDelta, snapDir, wrapDir } from '../sim/directions';
import { isUnderground } from '../sim/enemies';
import type { BulletKind, Enemy, Moving, Player } from '../sim/types';
import { isModule, type World } from '../sim/world';
import { QUALITY, settings } from '../settings';
import { DEPTH, LIFT, actorDepth } from './depth';
import { muzzleFrame } from './effects';
import type { LightRig } from './lights';

const LAMP = 0xffe9b0;
const FLASH_SECONDS = 0.06;
/** The boss is big and hit constantly, so it flashes at most about twice a second. */
const BOSS_FLASH_GAP = 0.45;
const RECOIL_PIXELS = 3;
const TORSO: Record<BulletKind, string> = { rivetGun: 'rivet', brineCutter: 'cutter', heavyBreaker: 'breaker' };
const MODULE_LIGHT = 0xffb45a;

/** A fast wave from -1 to 1 for warnings. Held steady with reduced effects, so nothing strobes. */
const flicker = (radians: number) => (settings.reducedEffects ? 0 : Math.sin(radians));

const lerp = (m: Moving, alpha: number) => ({
  x: Math.round(m.prevX + (m.x - m.prevX) * alpha),
  y: Math.round(m.prevY + (m.y - m.prevY) * alpha),
});

/** One frame of context shared by every view. */
export interface Frame {
  world: World;
  alpha: number;
  dt: number;
  time: number;
  camY: number;
  lamps: number;
  rig: LightRig;
}

/** A lit sprite with a shadow, an unlit glow layer and a water reflection. */
class ActorSprite {
  private readonly body: Phaser.GameObjects.Image;
  private readonly glow: Phaser.GameObjects.Image;
  private readonly shadow: Phaser.GameObjects.Image | null;
  private readonly mirror: Phaser.GameObjects.Image;

  constructor(scene: Phaser.Scene, private atlas: string, origin: number[], hasShadow = true) {
    const [ox, oy] = origin as [number, number];
    this.body = scene.add.image(0, 0, atlas).setOrigin(ox, oy).setPipeline('Light2D').setVisible(false);
    this.glow = scene.add.image(0, 0, atlas).setOrigin(ox, oy).setVisible(false);
    this.mirror = scene.add.image(0, 0, atlas).setOrigin(ox, 1 - oy).setFlipY(true).setDepth(DEPTH.reflection).setVisible(false);
    this.shadow = hasShadow ? scene.add.image(0, 0, 'fx', 'shadow').setTint(0x0b1a24).setAlpha(0.38).setVisible(false) : null;
  }

  /** Enemy slots are reused by machines with different sheets and frame sizes. */
  use(atlas: string, origin: number[]): void {
    const [ox, oy] = origin as [number, number];
    if (atlas !== this.atlas) {
      this.atlas = atlas;
      for (const o of [this.body, this.glow, this.mirror]) o.setTexture(atlas);
    }
    this.body.setOrigin(ox, oy);
    this.glow.setOrigin(ox, oy);
    this.mirror.setOrigin(ox, 1 - oy);
  }

  hide(): void {
    for (const o of [this.body, this.glow, this.mirror, this.shadow]) o?.setVisible(false);
  }

  show(frame: string, x: number, y: number, depth: number, o: {
    glow?: number; shadow?: number; wet?: boolean; flash?: boolean; alpha?: number; time?: number;
  } = {}): void {
    const alpha = o.alpha ?? 1;
    this.body.setVisible(true).setFrame(frame).setPosition(x, y).setDepth(depth).setAlpha(alpha);
    if (o.flash && !settings.reducedEffects) this.body.setTintFill(0xffffff);
    else this.body.clearTint();
    const hasGlow = (o.glow ?? 0) > 0 && this.body.scene.textures.get(this.atlas).has(`${frame}_glow`);
    this.glow.setVisible(hasGlow);
    if (hasGlow) this.glow.setFrame(`${frame}_glow`).setPosition(x, y).setDepth(depth + 0.002).setAlpha(Math.min(1, o.glow!) * alpha);
    this.shadow?.setVisible(o.shadow !== 0 && !o.wet).setPosition(x, y + 1).setDepth(DEPTH.debris + 5).setScale(o.shadow ?? 1);
    const reflect = Boolean(o.wet) && QUALITY[settings.quality].reflections;
    this.mirror.setVisible(reflect);
    // Reflections sway a pixel or two with the water.
    if (reflect) this.mirror.setFrame(frame).setPosition(x + Math.round(Math.sin((o.time ?? 0) * 3 + y * 0.1)), y + 6).setAlpha(0.24 * alpha);
  }
}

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
    this.legs = new ActorSprite(scene, 'heroes', origin);
    this.torso = new ActorSprite(scene, 'heroes', origin, false);
    this.down = new ActorSprite(scene, 'heroes', origin);
    this.muzzle = scene.add.image(0, 0, 'fx', 'muzzle_n_0').setVisible(false);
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
    const breaker = f.world.wields(p);
    // Metal mode has the gun without the shield, and fires it for minutes, so it glows less.
    const { metal } = f.world;
    const kind: BulletKind = breaker ? 'heavyBreaker' : p.weapon;

    const walkFrame = this.stepLegs(p, f);
    // Blink during the grace period after a hit.
    const blink = p.invulnerable > 0 && (metal || !breaker) && Math.floor(p.invulnerable / 4) % 2 === 0;
    const alpha = !blink ? 1 : settings.reducedEffects ? 0.8 : 0.35;
    const sink = p.inWater ? 4 : 0;
    this.legs.show(`${hero}_legs_${walkFrame}`, x, y + sink, depth, { wet: p.inWater, alpha: p.inWater ? 0.45 * alpha : alpha, time: f.time });

    this.recoil = Math.max(0, this.recoil - f.dt * 11);
    const kick = this.recoil * RECOIL_PIXELS * (breaker ? 2 : 1);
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
        .setDepth(aim.y < -0.1 ? depth - 0.001 : depth + 0.01).setScale(breaker ? 1.8 : 1);
      f.rig.add(mx, my, breaker ? 200 : 125, breaker ? 0xff8f33 : 0xffc27a, settings.reducedEffects || metal ? 0.6 : 1.3, 4);
    }
    // A pool of light around the diver and a longer one along the beam.
    f.rig.add(x, y - 10, 100, LAMP, 0.75 * f.lamps, 10);
    f.rig.add(x + aim.x * 78, y + aim.y * 78 - 10, 150, LAMP, 1.05 * f.lamps, 9);
    if (breaker && !metal) f.rig.add(x, y, 190, 0xff7a1a, 0.6 + Math.sin(f.time * 14) * 0.12, 8);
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
      else this.drawEnemy(sprite, e, f);
    });
  }

  private drawEnemy(sprite: ActorSprite, e: Enemy, f: Frame): void {
    const { x, y } = lerp(e, f.alpha);
    const depth = actorDepth(y, f.camY);
    const wet = f.world.level.tileAtPoint(x, y + 8) === '~';
    const flash = e.flash > 0;
    const dir = DIR_NAMES[e.dir]!;
    if (e.kind === 'walker') {
      sprite.use('enemies', sprites.walker.origin);
      const { walkFrames, pixelsPerFrame } = sprites.walker;
      const aiming = e.state === 'aim';
      const pulse = aiming ? 0.6 + flicker(f.time * 32) * 0.4 : 0.55;
      sprite.show(`walker_walk_${dir}_${Math.floor(e.anim / pixelsPerFrame) % walkFrames}`, x, y, depth, { glow: pulse, wet, flash, time: f.time });
      f.rig.add(x, y - 8, aiming ? 80 : 46, 0xff3b3b, aiming ? 0.9 : 0.45, aiming ? 2 : 0.4);
    } else if (e.kind === 'turret') {
      sprite.use('enemies', sprites.turret.origin);
      const hot = e.state === 'charge' || e.state === 'burst';
      sprite.show(`turret_idle_${dir}_0`, x, y, depth, { glow: hot ? 0.6 + flicker(f.time * 36) * 0.4 : 0.35, flash, shadow: 0 });
      f.rig.add(x, y - 10, hot ? 105 : 50, 0xff3b3b, hot ? 1.1 : 0.4, hot ? 2 : 0.4);
    } else if (e.kind === 'drill') {
      sprite.use('enemies', sprites.drill.origin);
      const { frames: n, spinTicks, idleTicks, riseTicks } = sprites.drill;
      const spin = Math.floor(e.anim / spinTicks) % n;
      const surfaced = enemyData.drill.surfaceTicks - e.timer;
      if (isUnderground(e)) {
        const warn = e.state === 'warn';
        sprite.show(`drill_mound_${Math.floor(e.anim / (warn ? spinTicks : idleTicks)) % n}`, x + (warn && !settings.reducedEffects ? (e.anim % 4 < 2 ? 1 : -1) : 0), y, DEPTH.groundFx + 0.5, { shadow: 0 });
        if (warn) f.rig.add(x, y, 70, 0xff7a1a, 0.9, 2);
      } else {
        // The last quarter second above ground plays the rise in reverse.
        const rise = e.state === 'dig' ? Math.min(n - 1, Math.floor(e.timer / 6)) : surfaced < n * riseTicks ? Math.floor(surfaced / riseTicks) : -1;
        sprite.show(rise >= 0 ? `drill_erupt_${rise}` : `drill_surface_${spin}`, x, y, depth, { glow: 0.8, flash, shadow: 0 });
        f.rig.add(x, y - 10, 70, 0xff5a2a, 0.6, 1);
      }
    } else if (e.kind === 'cart') {
      sprite.use('enemies', sprites.cart.origin);
      sprite.show(`cart_roll_${DIR_VECTORS[e.dir]!.x < 0 ? 'w' : 'e'}_${Math.floor(e.anim / sprites.cart.frameTicks) % sprites.cart.frames}`, x, y, depth, { glow: 0.9, flash });
      f.rig.add(x, y - 8, 110, 0x86eadb, 0.9, 3);
    } else {
      // Crystal targets live with the other scenery.
      sprite.use('props', sprites.tileProp.origin);
      sprite.show('target_0', x, y, depth, { glow: 0.7 + Math.sin(f.time * 9 + e.id) * 0.3, flash });
      f.rig.add(x, y - 6, 80, 0x86eadb, 0.9, 2);
    }
  }

  private drawBoss(f: Frame): void {
    const boss = f.world.boss;
    if (!boss || boss.state === 'gone') {
      this.boss.hide();
      return;
    }
    const { x, y } = lerp(boss, f.alpha);
    const shaking = boss.state === 'lock' || boss.state === 'defeated';
    const jitter = shaking && !f.world.sequence && !settings.reducedEffects ? (Math.floor(f.time * 40) % 2 ? 1 : -1) : 0;
    const fast = boss.state === 'charge' || boss.state === 'lock' ? sprites.boss.fastFrameTicks : sprites.boss.frameTicks;
    const frame = Math.floor(boss.anim / fast) % sprites.boss.frames;
    this.boss.show(`boss_${boss.enraged ? 'enraged' : 'idle'}_${frame}`, x + jitter, y, actorDepth(y + 30, f.camY), {
      glow: boss.state === 'lock' ? 1 : 0.75, flash: boss.flash > 0 && f.time % BOSS_FLASH_GAP < FLASH_SECONDS, shadow: 3,
    });
    const hot = boss.enraged || boss.state === 'lock';
    f.rig.add(x, y + 34, 210, hot ? 0xff5a1a : 0xff9a4d, hot ? 1.25 : 0.8, 7);
    f.rig.add(x - 36, y + 60, 120, LAMP, 0.7, 5);
    f.rig.add(x + 36, y + 60, 120, LAMP, 0.7, 5);
  }

  private drawProjectiles(f: Frame): void {
    const { bullets, charges } = f.world;
    this.bullets.forEach((image, i) => {
      image.setVisible(i < bullets.count);
      if (i >= bullets.count) return;
      const b = bullets.items[i]!;
      const { x, y } = lerp(b, f.alpha);
      image.setFrame(`bullet_${b.kind}_${DIR_NAMES[b.dir]}`).setPosition(x, y - LIFT);
      const big = b.kind === 'heavyBreaker';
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
