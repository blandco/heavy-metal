import type Phaser from 'phaser';
import enemyData from '../data/enemies.json';
import sprites from '../data/sprites.json';
import { BlindAuger } from '../sim/bosses/blind-auger';
import type { Boss } from '../sim/bosses';
import { Foreman } from '../sim/bosses/foreman';
import { VIEW_H, type World } from '../sim/world';
import { settings } from '../settings';
import { BeamsView } from './beams-view';
import { ActorSprite, flicker, lerp, type Frame } from './actor-sprite';
import { DEPTH, actorDepth } from './depth';

/** Radius of the ring drawn in the "blast" frame. */
const BLAST_FRAME_RADIUS = 90;
const LANE_SEGMENTS = 5;
const CLOUDS = 14;
const GAS = 0xb9d84a;
/** Lights for the four floor plates, in order. */
const PLATE_LIGHTS = [0xff8f33, 0x4fd0c6, 0x8d62f0, 0x37c47a];

/** Floor markings, molten shells, pour lanes, switches and the lift motor. */
export class HazardsView {
  private readonly marks: Phaser.GameObjects.Image[];
  private readonly ring: Phaser.GameObjects.Image;
  private readonly shells: Phaser.GameObjects.Image[];
  private readonly lanes: Phaser.GameObjects.Rectangle[];
  private readonly pours: Phaser.GameObjects.Image[];
  private readonly switches: ActorSprite[];
  private readonly generator: ActorSprite;
  private readonly clouds: Phaser.GameObjects.Image[];
  private readonly lamps: ActorSprite[];
  private readonly plates: ActorSprite[];
  private readonly beams: BeamsView;
  private readonly emitter: ActorSprite;
  private readonly receiver: ActorSprite;
  private readonly path: Phaser.GameObjects.Rectangle;
  private used = 0;

  constructor(scene: Phaser.Scene, private readonly world: World) {
    this.marks = Array.from({ length: 28 }, () =>
      scene.add.image(0, 0, 'fx', 'warn').setDepth(DEPTH.groundFx).setTint(0xff8f33).setVisible(false));
    this.ring = scene.add.image(0, 0, 'fx', 'ring').setDepth(DEPTH.groundFx).setTint(0xffd873).setVisible(false);
    this.shells = world.lobs.items.map(() => scene.add.image(0, 0, 'foundry', 'shell_0').setOrigin(0.5, sprites.shell.origin[1]).setVisible(false));
    this.lanes = Array.from({ length: 5 }, () => scene.add.rectangle(0, 0, 10, 10, 0xff8f33).setOrigin(0.5, 0).setDepth(DEPTH.groundFx - 0.2).setVisible(false));
    this.pours = Array.from({ length: 5 * LANE_SEGMENTS }, () => scene.add.image(0, 0, 'fx', 'pour_0').setOrigin(0.5, 0).setDepth(DEPTH.groundFx + 0.2).setVisible(false));
    this.switches = Array.from({ length: 4 }, () => new ActorSprite(scene, 'foundry', sprites.switch.origin, false));
    this.generator = new ActorSprite(scene, 'foundry', sprites.generator.origin);
    this.beams = new BeamsView(scene);
    this.emitter = new ActorSprite(scene, 'bottom', sprites.machine.origin);
    this.receiver = new ActorSprite(scene, 'bottom', sprites.beacon.origin);
    this.path = scene.add.rectangle(0, 0, 640, 40, 0xff8f33).setOrigin(0, 0.5).setDepth(DEPTH.groundFx - 0.2).setVisible(false);
    // Unlit, so a cloud and its edge can be seen in the darkest room.
    this.clouds = Array.from({ length: CLOUDS }, () => scene.add.image(0, 0, 'fx', 'cloud_0').setVisible(false));
    this.lamps = Array.from({ length: 4 }, () => new ActorSprite(scene, 'seam', sprites.lantern.origin));
    this.plates = Array.from({ length: 4 }, () => new ActorSprite(scene, 'seam', sprites.switch.origin, false));
  }

  update(f: Frame): void {
    this.used = 0;
    const { challenges, enemies, lobs, boss } = this.world;
    // First, so a crowded floor can never leave it unmarked.
    this.drawBoss(f, boss);
    this.beams.update(f);
    this.drawGas(f);
    if (boss instanceof BlindAuger) for (const w of boss.worms) if (w.state === 'warn') this.mark(f, w.heard.x, w.heard.y, 0.34, w.timer, 'blast');
    for (const g of challenges.geysers) this.mark(f, g.x, g.y, 0.6 + g.timer / 70, g.timer);
    const drill = boss instanceof Foreman ? boss.drill : null;
    this.path.setVisible(Boolean(drill && drill.warn > 0));
    if (drill && drill.warn > 0) {
      this.path.setPosition(0, drill.y).setAlpha(0.3 + flicker(f.time * 24) * 0.12);
      for (const x of [110, 320, 530]) this.mark(f, x, drill.y, 0.8, drill.warn);
    }
    for (let i = 0; i < enemies.count; i++) {
      const e = enemies.items[i]!;
      if (e.state !== 'fuse' || (e.kind !== 'powder' && e.kind !== 'mite')) continue;
      this.mark(f, e.x, e.y, enemyData[e.kind].blastRadius / BLAST_FRAME_RADIUS, e.timer, 'blast');
    }
    this.drawShells(f);
    for (let i = 0; i < lobs.count; i++) {
      const l = lobs.items[i]!;
      this.mark(f, l.toX, l.toY, l.radius / BLAST_FRAME_RADIUS, l.ticks - l.age, 'blast');
    }
    this.drawChallenge(f);
    for (; this.used < this.marks.length; this.used++) this.marks[this.used]!.setVisible(false);
  }

  /** Marks a spot that is about to be dangerous. */
  private mark(f: Frame, x: number, y: number, scale: number, timer: number, frame = 'warn'): void {
    const image = this.marks[this.used];
    if (!image) return;
    this.used++;
    image.setFrame(frame).setVisible(true).setPosition(Math.round(x), Math.round(y)).setScale(scale)
      .setAlpha(settings.reducedEffects || Math.floor(timer / 5) % 2 ? 1 : 0.55);
    f.rig.add(x, y, 70, 0xff8f33, 0.8, 2);
  }

  private drawGas(f: Frame): void {
    const { enemies } = this.world;
    let used = 0;
    for (let i = 0; i < enemies.count && used < CLOUDS; i++) {
      const e = enemies.items[i]!;
      if (e.kind !== 'gas' || e.y < f.camY - 80) continue;
      const { x, y } = lerp(e, f.alpha);
      const image = this.clouds[used++]!;
      const grown = Math.min(1, e.anim / 30);
      const burning = e.state === 'burn';
      const lit = burning || e.state === 'fuse';
      const fade = burning ? Math.min(1, e.timer / 14) : 1;
      image.setVisible(true).setFrame(`cloud_${Math.floor(f.time * (lit ? 12 : 3) + e.id) % sprites.cloud.frames}`).setPosition(x, y)
        .setTint(burning ? 0xff8a2a : lit ? 0xffe79c : GAS).setBlendMode(burning ? 'ADD' : 'NORMAL').setDepth(DEPTH.projectiles - 1)
        .setScale(grown * (1 + Math.sin(f.time * 2 + e.id) * 0.015)).setAlpha((burning ? 0.85 + flicker(f.time * 30) * 0.15 : lit ? 0.7 : 0.38) * fade);
      f.rig.add(x, y, burning ? 190 : 80, burning ? 0xff8a2a : GAS, burning ? 1.7 * fade : 0.45, burning ? 6 : 1);
    }
    for (; used < CLOUDS; used++) this.clouds[used]!.setVisible(false);
  }

  private drawShells(f: Frame): void {
    const { lobs } = this.world;
    this.shells.forEach((image, i) => {
      image.setVisible(i < lobs.count);
      if (i >= lobs.count) return;
      const l = lobs.items[i]!;
      const { x, y } = lerp(l, f.alpha);
      // Shells arc. Rocks drop straight from the roof.
      const rise = l.rock ? (1 - (l.age / l.ticks) ** 2) * 230 : Math.sin((l.age / l.ticks) * Math.PI) * 76;
      image.setTexture(l.rock ? 'bottom' : 'foundry', l.rock ? 'rock_0' : 'shell_0').setPosition(x, Math.round(y - rise)).setDepth(DEPTH.projectiles + 1).setScale(1 + rise / (l.rock ? 500 : 170));
      if (!l.rock) f.rig.add(x, y - rise * 0.4, 74, 0xff8a2a, 0.9, 1.5);
    });
  }

  private drawBoss(f: Frame, boss: Boss | null): void {
    const lanes = boss?.lanes ?? [];
    this.lanes.forEach((strip, i) => {
      const lane = lanes[i];
      strip.setVisible(Boolean(lane && !lane.pouring));
      const flowing = Boolean(lane?.pouring);
      for (let k = 0; k < LANE_SEGMENTS; k++) {
        const image = this.pours[i * LANE_SEGMENTS + k]!;
        image.setVisible(flowing);
        if (flowing) image.setFrame(`pour_${Math.floor(f.time * 14) % 4}`).setPosition(lane!.x, Math.round(f.camY) + 100 + k * 64);
      }
      if (!lane) return;
      if (flowing) {
        for (const y of [150, 290]) f.rig.add(lane.x, f.camY + y, 150, 0xff8a2a, 1.1, 5);
        return;
      }
      strip.setPosition(lane.x, f.camY + 100).setSize(lane.width, VIEW_H - 100).setAlpha(0.3 + flicker(f.time * 24) * 0.12);
    });
    if (boss?.landing) this.mark(f, boss.landing.x, boss.landing.y, 46 / BLAST_FRAME_RADIUS, boss.timer, 'blast');
  }

  private drawChallenge(f: Frame): void {
    const { ring, active, switches, decoy } = this.world.challenges;
    // The slag's own edge marks the island, so only the flood room needs a drawn ring.
    const drawn = active?.kind === 'flood' ? ring : null;
    this.ring.setVisible(Boolean(drawn));
    if (drawn) this.ring.setPosition(Math.round(drawn.x), Math.round(drawn.y)).setScale(drawn.radius / 60);
    if (ring) f.rig.add(ring.x, ring.y, ring.radius * 2.4, 0xffd873, 1, 6);

    const next = switches.findIndex((s) => !s.hit);
    this.switches.forEach((sprite, i) => {
      const s = switches[i];
      if (!s) return sprite.hide();
      const lit = i === next;
      sprite.show(s.hit ? 'switch_done_0' : lit ? 'switch_next_0' : 'switch_off_0', s.x, s.y, DEPTH.pad, { glow: 1 });
      if (!lit) return;
      this.pulse(f, s.x, s.y);
      f.rig.add(s.x, s.y, 150, 0xff9a3d, 1.1, 6);
    });

    this.lamps.forEach((sprite, i) => {
      const lamp = this.world.challenges.lamps[i];
      if (!lamp) return sprite.hide();
      // A lamp about to go out gutters, a steady blink with reduced effects.
      const low = lamp.ticks > 0 && lamp.ticks < 150 && Math.floor(lamp.ticks / (settings.reducedEffects ? 20 : 7)) % 2 === 0;
      const on = lamp.ticks > 0 && !low;
      sprite.show(on ? 'lamp_on_0' : 'lamp_off_0', lamp.x, lamp.y, actorDepth(lamp.y, f.camY), { glow: 1 });
      if (lamp.ticks > 0) f.rig.add(lamp.x, lamp.y - 16, 190, 0xffe79c, low ? 0.5 : 1.4, 7);
      else {
        this.mark(f, lamp.x, lamp.y, 0.26, 0, 'blast');
        f.rig.add(lamp.x, lamp.y - 16, 70, 0x4fd0c6, 0.8, 5);
      }
    });
    const { plates, litPlate, showing } = this.world.challenges;
    this.plates.forEach((sprite, i) => {
      const plate = plates[i];
      if (!plate) return sprite.hide();
      const stood = showing === 0 && this.world.challenges.standing.includes(i);
      const on = i === litPlate || stood;
      sprite.show(`plate_${i}_${on ? 'on' : 'off'}`, plate.x, plate.y, DEPTH.pad, { glow: 1 });
      f.rig.add(plate.x, plate.y, on ? 170 : 64, PLATE_LIGHTS[i]!, on ? 1.8 : 0.7, 6);
    });

    const { target, direction } = this.world.challenges;
    if (target && active?.kind === 'prisms') {
      this.emitter.show(direction > 0 ? 'emitter_e' : 'emitter_w', direction > 0 ? 44 : 596, this.world.camY + 112, actorDepth(this.world.camY + 100, f.camY), { glow: 1 });
      this.receiver.show(target.lit ? 'receiver_on_0' : 'receiver_off_0', target.x, target.y, actorDepth(target.y, f.camY), { glow: 1 });
      f.rig.add(target.x, target.y - 14, 130, target.lit ? 0xffd873 : 0x4fd0c6, target.lit ? 1.7 : 1, 7);
      if (!target.lit) this.pulse(f, target.x, target.y);
    } else {
      this.emitter.hide();
      this.receiver.hide();
    }

    if (!decoy) return this.generator.hide();
    if (active?.kind === 'lantern') {
      this.generator.use('seam', sprites.lantern.origin);
      this.generator.show('lantern_0', Math.round(decoy.x), Math.round(decoy.y + Math.sin(f.time * 3) * 2), actorDepth(decoy.y, f.camY), { glow: 1, flash: decoy.flash > 0 });
      f.rig.add(decoy.x, decoy.y - 20, 210, 0xffe79c, 1.5, 8);
      return;
    }
    this.generator.use('foundry', sprites.generator.origin);
    const frame = Math.floor((f.time * 60) / sprites.generator.frameTicks) % sprites.generator.frames;
    this.generator.show(`generator_${frame}`, decoy.x, decoy.y, actorDepth(decoy.y, f.camY), { glow: 0.9, flash: decoy.flash > 0, shadow: 1.5 });
    f.rig.add(decoy.x, decoy.y - 10, 150, 0x86eadb, 0.9, 6);
  }

  /** A ring that keeps closing on the thing to go for. */
  private pulse(f: Frame, x: number, y: number): void {
    const k = 1 - ((f.time * 1.1) % 1);
    this.ring.setVisible(true).setPosition(x, y).setScale(0.25 + k * 0.5);
  }
}
