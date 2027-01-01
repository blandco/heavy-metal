import type Phaser from 'phaser';
import { DIR_ANGLES, DIR_VECTORS } from '../sim/directions';
import type { SimEvent } from '../sim/types';
import { VIEW_H, type World } from '../sim/world';
import { QUALITY, settings } from '../settings';
import { ActorsView } from './actors-view';
import { Atmosphere } from './atmosphere';
import { BloomPipeline } from './bloom';
import { LIFT } from './depth';
import { Effects } from './effects';
import { LevelView } from './level-view';
import { LightRig } from './lights';
import { HazardsView } from './hazards-view';
import { LIQUIDS, LiquidView, type Liquid } from './liquid';
import { themeOf } from './theme';

/** Everything that draws one World. Used by the game, the title screen and the art test room. */
export class WorldView {
  readonly rig: LightRig;
  readonly effects: Effects;
  readonly actors: ActorsView;
  readonly level: LevelView;
  /** Only the liquids this level can show. */
  private readonly liquids: Partial<Record<Liquid, LiquidView>> = {};
  private readonly hazards: HazardsView;
  private readonly theme;
  private readonly debris: Record<string, number>;
  /** Added to every zone's ambient light, for the art test room. */
  ambientOverride: number | null = null;
  /** Furnace light for the hidden mode. */
  hot = false;
  /** Top of the view, interpolated and shaken. */
  scrollX = 0;
  scrollY = 0;
  private readonly atmosphere: Atmosphere;
  private time = 0;
  /** Kept after the challenge ends, so the slag drains away from the same shape. */
  private island: { x: number; y: number; radius: number } | null = null;
  private bloomOn = false;

  constructor(private readonly scene: Phaser.Scene, private readonly world: World) {
    this.rig = new LightRig(scene);
    this.level = new LevelView(scene, world.level);
    this.theme = themeOf(world.level.data);
    this.debris = { c: this.theme.propDebris, k: 0xa27a52, o: 0x565f95, p: this.theme.pillarDebris, '%': 0x8f4b26 };
    const rooms = new Set(world.challenges.pads.map((p) => p.kind));
    for (const liquid of ['water', 'slag'] as const) {
      const rises = rooms.has(liquid === 'water' ? 'flood' : 'overheat');
      if (rises || world.level.data.rows.some((row) => row.includes(LIQUIDS[liquid]))) this.liquids[liquid] = new LiquidView(scene, world.level, liquid);
    }
    this.actors = new ActorsView(scene, world);
    this.effects = new Effects(scene);
    this.atmosphere = new Atmosphere(scene, this.theme);
    this.hazards = new HazardsView(scene, world);
    this.hot = world.metal;
    scene.cameras.main.setBackgroundColor(this.theme.background);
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
    const frame = { world, alpha, dt, time: this.time, camY, lamps: zone.lamps, rig };
    this.actors.update(frame);
    this.hazards.update(frame);
    this.effects.update(dt, camY, rig);
    rig.commit(camY, VIEW_H);

    this.scrollX = this.effects.shakeX;
    this.scrollY = Math.round(camY) + this.effects.shakeY;
    scene.cameras.main.setScroll(this.scrollX, this.scrollY);
    const q = QUALITY[settings.quality];
    const { flood, heat, ring } = world.challenges;
    this.liquids.water?.update(dt, this.scrollY, flood, rig, q.reflections);
    if (ring) this.island = ring;
    this.liquids.slag?.update(dt, this.scrollY, heat, rig, q.reflections, this.island);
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

  private ripple(x: number, y: number, size: number): void {
    this.liquids.water?.ripple(x, y, size);
    this.liquids.slag?.ripple(x, y, size);
  }

  handle(e: SimEvent): void {
    const fx = this.effects;
    switch (e.type) {
      case 'shot': {
        this.actors.player(e.player).shot();
        const d = DIR_VECTORS[e.dir]!;
        if (e.kind === 'rivetGun') fx.casing(e.x - d.x * 14, e.y - d.y * 14, e.dir);
        if (e.kind === 'heavyMetal') fx.shake(this.world.metal ? 0.7 : 2.2);
        break;
      }
      case 'bulletHitWall':
        fx.sparks(e.x, e.y, DIR_ANGLES[e.dir]! + Math.PI, 1.1, e.kind === 'heavyMetal' ? 12 : 4);
        fx.saltSpray(e.x, e.y, 2);
        break;
      case 'tileHit': fx.sparks(e.x, e.y, 0, Math.PI, 3); break;
      case 'tileBroken':
        fx.shards(e.x, e.y, 9, this.debris[e.tile] ?? 0xb7c7c7);
        fx.saltSpray(e.x, e.y, 8);
        fx.smoke(e.x, e.y, 3, 0x90a6ab);
        if (e.tile === 'c') fx.flash(e.x, e.y, 120, this.theme.propLight, 1.2, 0.3);
        fx.scorch(e.x, e.y, false);
        fx.shake(1);
        break;
      case 'enemyHit': fx.sparks(e.x, e.y, 0, Math.PI, 4); break;
      case 'enemyKilled':
        if (e.kind === 'target') {
          fx.shards(e.x, e.y, 10, 0x86eadb);
          fx.flash(e.x, e.y, 140, 0x4fd0c6, 1.5, 0.35);
          fx.shockwave(e.x, e.y, 0.5, 0x4fd0c6, 0.3);
        } else if (e.kind !== 'powder') fx.explosion(e.x, e.y, e.kind === 'cart' ? 1.4 : e.kind === 'mite' || e.kind === 'flitter' ? 0.45 : e.kind === 'walker' ? 0.85 : 1);
        break;
      case 'explosion':
        fx.explosion(e.x, e.y, e.radius > 80 ? 1.9 : e.radius < 40 ? 0.75 : 1.35);
        fx.shockwave(e.x, e.y, e.radius / 62, 0xffa63d, 0.28);
        this.ripple(e.x, e.y, 90);
        break;
      case 'shotBlocked': fx.sparks(e.x, e.y, DIR_ANGLES[e.dir]! + Math.PI, 0.9, 5, 0xcfdadc); break;
      case 'lobLaunched': fx.puff(e.x, e.y, 0xffa63d); fx.smoke(e.x, e.y, 2, 0x374a54); break;
      case 'lobLanded':
        fx.explosion(e.x, e.y, 0.7);
        fx.sparks(e.x, e.y, 0, Math.PI, 12, 0xffd873);
        this.ripple(e.x, e.y, 40);
        break;
      case 'switchHit': fx.shockwave(e.x, e.y, 0.8, 0x86eadb, 0.35); fx.shake(1.5); break;
      case 'liftHit': fx.sparks(e.x, e.y, 0, Math.PI, 8, 0xffffff); fx.shake(1.5); break;
      case 'beaconTurned':
        fx.shockwave(e.x, e.y, 1, 0xffd873, 0.4);
        fx.sparks(e.x, e.y - 20, 0, Math.PI, 14, 0xffe79c);
        break;
      case 'shotReflected': fx.sparks(e.x, e.y, 0, Math.PI, 6, 0xbff8ec); break;
      case 'prismTurned': fx.shockwave(e.x, e.y, 0.45, 0x86eadb, 0.25); break;
      case 'rockFell':
        fx.shards(e.x, e.y, 7, 0x565f95);
        fx.smoke(e.x, e.y, 3, 0x565f95);
        fx.shake(1.5);
        break;
      case 'gasVent': fx.smoke(e.x, e.y, 5, 0xb9d84a); break;
      case 'gasHiss': fx.sparks(e.x, e.y, 0, Math.PI, 8, 0xffe79c); break;
      case 'gasBurn':
        for (let i = 0; i < 6; i++) fx.explosion(e.x + Math.cos(i * 1.05) * e.radius * 0.55, e.y + Math.sin(i * 1.05) * e.radius * 0.55, 0.55);
        fx.shockwave(e.x, e.y, e.radius / 62, 0xffa63d, 0.35);
        break;
      case 'flitterDive': fx.puff(e.x, e.y - 14, 0xff9c70); break;
      case 'lampLit': fx.shockwave(e.x, e.y, 0.8, 0xffe79c, 0.35); fx.sparks(e.x, e.y - 12, 0, Math.PI, 8, 0xffe79c); break;
      case 'lampOut': fx.smoke(e.x, e.y - 14, 5, 0x526973); break;
      case 'plateHit': fx.shockwave(e.x, e.y, 0.6, [0xff8f33, 0x4fd0c6, 0x8d62f0, 0x37c47a][e.note] ?? 0xffffff, 0.35); break;
      case 'plateWrong': fx.sparks(e.x, e.y, 0, Math.PI, 14, 0xff5a4d); fx.shake(2); break;
      case 'miteLit': fx.sparks(e.x, e.y, 0, Math.PI, 5, 0xffd873); break;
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
        this.ripple(e.x, e.y, 70);
        break;
      case 'bulletCancelled': fx.puff(e.x, e.y, 0xffd873); break;
      case 'splash':
        fx.splash(e.x, e.y, e.big);
        this.ripple(e.x, e.y, e.big ? 46 : 26);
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
      case 'superWeaponBlast':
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
      case 'bossCracked':
        fx.shards(e.x, e.y + 20, 16, 0x838b98, 1.5);
        fx.shockwave(e.x, e.y, 2, 0xffd873, 0.45);
        fx.flash(e.x, e.y, 260, 0xffd873, 1.4, 0.4);
        fx.shake(7);
        break;
      case 'bossSplit':
        fx.explosion(e.x, e.y, 1.9);
        fx.shards(e.x, e.y, 22, 0x838b98, 1.8);
        fx.shockwave(e.x, e.y, 3, 0xff8f33, 0.5);
        fx.shake(9);
        break;
      case 'bossPour': fx.shake(5); break;
      case 'bossStage':
        fx.explosion(e.x, e.y, 2.2);
        fx.shards(e.x, e.y, 26, 0x838b98, 2);
        fx.shockwave(e.x, e.y, 4, 0xff8f33, 0.6);
        fx.shake(10);
        break;
      case 'bossReady':
        fx.shockwave(e.x, e.y, 2.6, 0xffd873, 0.45);
        fx.shake(6);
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
    if (!boss || (boss.state !== 'defeated' && boss.state !== 'burst') || Math.random() > dt * (settings.reducedEffects ? 3 : 8)) return;
    this.effects.explosion(boss.x + (Math.random() - 0.5) * 110, boss.y + (Math.random() - 0.5) * 70, 0.8 + Math.random() * 0.8);
  }

  /** Where a ground position appears in the view, for the HUD scene. */
  toScreen(x: number, y: number): { x: number; y: number } {
    return { x: Math.round(x) - this.scrollX, y: Math.round(y) - LIFT - this.scrollY };
  }
}

