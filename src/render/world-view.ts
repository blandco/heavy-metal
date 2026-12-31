import type Phaser from 'phaser';
import enemyData from '../data/enemies.json';
import { DIR_ANGLES, DIR_VECTORS } from '../sim/directions';
import type { SimEvent } from '../sim/types';
import { VIEW_H, type World } from '../sim/world';
import { QUALITY, settings } from '../settings';
import { ActorsView } from './actors-view';
import { Atmosphere } from './atmosphere';
import { BloomPipeline } from './bloom';
import { DEPTH, LIFT } from './depth';
import { Effects } from './effects';
import { LevelView } from './level-view';
import { LightRig } from './lights';
import { WaterView } from './water';

/** Radius of the ring drawn in the "blast" frame. */
const BLAST_FRAME_RADIUS = 90;
const TILE_TINT: Record<string, number> = { c: 0x86eadb, k: 0xa27a52, p: 0xb7c7c7, '%': 0x8f4b26 };

/** Everything that draws one World. Used by the game, the title screen and the art test room. */
export class WorldView {
  readonly rig: LightRig;
  readonly effects: Effects;
  readonly actors: ActorsView;
  readonly level: LevelView;
  readonly water: WaterView;
  /** Added to every zone's ambient light, for the art test room. */
  ambientOverride: number | null = null;
  /** Furnace light for the hidden mode. */
  hot = false;
  /** Top of the view, interpolated and shaken. */
  scrollX = 0;
  scrollY = 0;
  private readonly atmosphere: Atmosphere;
  private readonly warnings: Phaser.GameObjects.Image[];
  private readonly flood: Phaser.GameObjects.Image;
  private time = 0;
  private bloomOn = false;

  constructor(private readonly scene: Phaser.Scene, private readonly world: World) {
    this.rig = new LightRig(scene);
    this.level = new LevelView(scene, world.level);
    this.water = new WaterView(scene, world.level);
    this.actors = new ActorsView(scene, world);
    this.effects = new Effects(scene);
    this.atmosphere = new Atmosphere(scene);
    this.warnings = Array.from({ length: 20 }, () =>
      scene.add.image(0, 0, 'fx', 'warn').setDepth(DEPTH.groundFx).setTint(0xff8f33).setVisible(false));
    this.hot = world.metal;
    this.flood = scene.add.image(0, 0, 'fx', 'ring').setDepth(DEPTH.groundFx).setTint(0xffd873).setVisible(false);
    scene.cameras.main.setBackgroundColor(0x0b1a24);
  }

  update(alpha: number, dt: number): void {
    const { world, rig, scene } = this;
    if (!world.sequence) this.time += dt;
    const camY = world.prevCamY + (world.camY - world.prevCamY) * alpha;
    const zone = this.level.zoneAt(camY + VIEW_H / 2);
    // Dim slightly for the flood room, so the glow of the ring stands out.
    const dim = 1 - world.challenges.flood * 0.25;
    const o = this.ambientOverride;
    rig.ambient.r = o ?? zone.ambient.r * dim;
    rig.ambient.g = o ?? zone.ambient.g * dim;
    rig.ambient.b = o ?? zone.ambient.b * dim;

    if (this.hot) {
      rig.ambient.r = rig.ambient.r * 1.2 + 0.12;
      rig.ambient.g *= 0.72;
      rig.ambient.b *= 0.62;
    }

    rig.begin();
    this.level.update(camY, rig, this.time);
    this.actors.update({ world, alpha, dt, time: this.time, camY, lamps: zone.lamps, rig });
    this.drawWarnings();
    this.effects.update(dt, camY, rig);
    rig.commit(camY, VIEW_H);

    this.scrollX = this.effects.shakeX;
    this.scrollY = Math.round(camY) + this.effects.shakeY;
    scene.cameras.main.setScroll(this.scrollX, this.scrollY);
    const q = QUALITY[settings.quality];
    this.water.update(dt, this.scrollY, world.challenges.flood, rig, q.reflections);
    this.atmosphere.update(dt, camY, this.time, 1);
    this.setBloom(q.bloom);
  }

  private setBloom(on: boolean): void {
    if (on === this.bloomOn) return;
    this.bloomOn = on;
    const camera = this.scene.cameras.main;
    if (on) camera.setPostPipeline(BloomPipeline);
    else camera.resetPostPipeline();
  }

  private drawWarnings(): void {
    const { geysers, ring } = this.world.challenges;
    let used = 0;
    /** Marks a spot that is about to be dangerous. */
    const mark = (x: number, y: number, scale: number, timer: number, frame = 'warn') => {
      const image = this.warnings[used++];
      if (!image) return;
      image.setFrame(frame).setVisible(true).setPosition(Math.round(x), Math.round(y)).setScale(scale).setAlpha(settings.reducedEffects || Math.floor(timer / 5) % 2 ? 1 : 0.55);
      this.rig.add(x, y, 70, 0xff8f33, 0.8, 2);
    };
    for (const g of geysers) mark(g.x, g.y, 0.6 + g.timer / 70, g.timer);
    const { enemies } = this.world;
    for (let i = 0; i < enemies.count; i++) {
      const e = enemies.items[i]!;
      if (e.kind === 'powder' && e.state === 'fuse') mark(e.x, e.y, enemyData.powder.blastRadius / BLAST_FRAME_RADIUS, e.timer, 'blast');
    }
    for (; used < this.warnings.length; used++) this.warnings[used]!.setVisible(false);
    this.flood.setVisible(Boolean(ring));
    if (ring) {
      this.flood.setPosition(Math.round(ring.x), Math.round(ring.y)).setScale(ring.radius / 60);
      this.rig.add(ring.x, ring.y, ring.radius * 2.4, 0xffd873, 1, 6);
    }
  }

  handle(e: SimEvent): void {
    const fx = this.effects;
    switch (e.type) {
      case 'shot': {
        this.actors.player(e.player).shot();
        const d = DIR_VECTORS[e.dir]!;
        if (e.kind === 'rivetGun') fx.casing(e.x - d.x * 14, e.y - d.y * 14, e.dir);
        if (e.kind === 'heavyBreaker') fx.shake(this.world.metal ? 0.7 : 2.2);
        break;
      }
      case 'bulletHitWall':
        fx.sparks(e.x, e.y, DIR_ANGLES[e.dir]! + Math.PI, 1.1, e.kind === 'heavyBreaker' ? 12 : 4);
        fx.saltSpray(e.x, e.y, 2);
        break;
      case 'tileHit': fx.sparks(e.x, e.y, 0, Math.PI, 3); break;
      case 'tileBroken':
        fx.shards(e.x, e.y, 9, TILE_TINT[e.tile] ?? 0xb7c7c7);
        fx.saltSpray(e.x, e.y, 8);
        fx.smoke(e.x, e.y, 3, 0x90a6ab);
        if (e.tile === 'c') fx.flash(e.x, e.y, 120, 0x4fd0c6, 1.2, 0.3);
        fx.scorch(e.x, e.y, false);
        fx.shake(1);
        break;
      case 'enemyHit': fx.sparks(e.x, e.y, 0, Math.PI, 4); break;
      case 'enemyKilled':
        if (e.kind === 'target') {
          fx.shards(e.x, e.y, 10, 0x86eadb);
          fx.flash(e.x, e.y, 140, 0x4fd0c6, 1.5, 0.35);
          fx.shockwave(e.x, e.y, 0.5, 0x4fd0c6, 0.3);
        } else if (e.kind !== 'powder') fx.explosion(e.x, e.y, e.kind === 'cart' ? 1.4 : e.kind === 'walker' ? 0.85 : 1);
        break;
      case 'explosion':
        fx.explosion(e.x, e.y, e.radius > 80 ? 1.9 : 1.35);
        fx.shockwave(e.x, e.y, e.radius / 62, 0xffa63d, 0.28);
        this.water.ripple(e.x, e.y, 90);
        break;
      case 'shotBlocked': fx.sparks(e.x, e.y, DIR_ANGLES[e.dir]! + Math.PI, 0.9, 5, 0xcfdadc); break;
      case 'fuseLit': fx.sparks(e.x, e.y, 0, Math.PI, 12, 0xffd873); break;
      case 'enemyShot': fx.puff(e.x, e.y, 0xff5a86); break;
      case 'drillWarn': fx.saltSpray(e.x, e.y, 6); fx.shake(1); break;
      case 'drillErupt':
        fx.saltSpray(e.x, e.y, 18);
        fx.shards(e.x, e.y, 8, 0xd5dfdc);
        fx.smoke(e.x, e.y, 3, 0xb7c7c7);
        fx.shake(2.5);
        break;
      case 'geyser':
        fx.splash(e.x, e.y, true);
        fx.saltSpray(e.x, e.y, 16, 0x9fdcd8);
        this.water.ripple(e.x, e.y, 70);
        break;
      case 'bulletCancelled': fx.puff(e.x, e.y, 0xffd873); break;
      case 'splash':
        fx.splash(e.x, e.y, e.big);
        this.water.ripple(e.x, e.y, e.big ? 46 : 26);
        break;
      case 'playerHurt':
        fx.sparks(e.x, e.y, 0, Math.PI, 12, 0xffffff);
        fx.flash(e.x, e.y, 130, 0xff5a4d, 1.2, 0.2);
        fx.shake(4);
        break;
      case 'playerDied':
        this.actors.player(e.player).died(e.x, e.y);
        fx.explosion(e.x, e.y, 1.2);
        fx.shake(6);
        break;
      case 'playerSpawned': fx.shockwave(e.x, e.y, 0.6, 0xffe9b0, 0.4); break;
      case 'pickup': fx.shockwave(e.x, e.y, 0.35, 0x86eadb, 0.25); break;
      case 'moduleCollected':
        fx.shockwave(e.x, e.y, 0.9, 0xff8f33, 0.4);
        fx.sparks(e.x, e.y, 0, Math.PI, 14);
        break;
      case 'challengeWon': fx.shockwave(e.x, e.y, 1.6, 0xffd873, 0.5); break;
      case 'breakerBlast':
        fx.shockwave(e.x, e.y, 5, 0xff8f33, 0.6);
        fx.shockwave(e.x, e.y, 3, 0xffe79c, 0.45);
        fx.flash(e.x, e.y, 420, 0xffa63d, 1.4, 0.5);
        fx.shake(9);
        break;
      case 'bossCharge': fx.shake(3); break;
      case 'bossSlam':
        fx.shockwave(e.x, e.y, 2.4, 0xffa63d, 0.4);
        fx.saltSpray(e.x, e.y, 30);
        fx.smoke(e.x, e.y, 8, 0x90a6ab, 1.4);
        fx.scorch(e.x, e.y, true);
        fx.shake(9);
        break;
      case 'bossDroppedModule':
        fx.sparks(e.x, e.y - 60, Math.PI / 2, 1, 18);
        fx.shockwave(e.x, e.y, 0.9, 0xff8f33, 0.4);
        fx.shake(3);
        break;
      case 'bossDefeated': fx.explosion(e.x, e.y, 2.4); fx.shake(10); break;
      default: break;
    }
  }

  /** Rolling blasts while the boss breaks apart: about eight a second at any frame rate. */
  bossDeathThroes(dt: number): void {
    const boss = this.world.boss;
    if (boss?.state !== 'defeated' || Math.random() > dt * (settings.reducedEffects ? 3 : 8)) return;
    this.effects.explosion(boss.x + (Math.random() - 0.5) * 110, boss.y + (Math.random() - 0.5) * 70, 0.8 + Math.random() * 0.8);
  }

  /** Where a ground position appears in the view, for the HUD scene. */
  toScreen(x: number, y: number): { x: number; y: number } {
    return { x: Math.round(x) - this.scrollX, y: Math.round(y) - LIFT - this.scrollY };
  }
}

