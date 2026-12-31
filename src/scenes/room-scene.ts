import Phaser from 'phaser';
import { VIEW_HEIGHT, VIEW_WIDTH } from '../config/game.config';
import playerData from '../data/player.json';
import { PlayerInputSource } from '../input/player-input';
import { DEPTH } from '../render/depth';
import { Effects } from '../render/effects';
import { PlayerView } from '../render/player-view';
import { DIR_NAMES, DIR_VECTORS } from '../sim/directions';
import { FixedStepper } from '../sim/stepper';
import { BULLET_RADIUS, PLAYER_RADIUS, World } from '../sim/world';

const WALL = 16;
const TILE = 32;

/** Step 1: an empty room for judging movement, aim and shooting. */
export class RoomScene extends Phaser.Scene {
  private world!: World;
  private source!: PlayerInputSource;
  private stepper!: FixedStepper;
  private effects!: Effects;
  private playerView!: PlayerView;
  private bulletImages: Phaser.GameObjects.Image[] = [];
  private hitboxes!: Phaser.GameObjects.Graphics;
  private debugOn = false;
  private debugText!: HTMLElement;
  private modeText!: HTMLElement;
  private frameMs = 1000 / 60;

  constructor() {
    super('room');
  }

  create(): void {
    this.world = new World({
      left: WALL, top: WALL, right: VIEW_WIDTH - WALL, bottom: VIEW_HEIGHT - WALL,
    });
    this.stepper = new FixedStepper();
    this.source = new PlayerInputSource(this.game.canvas, VIEW_WIDTH, VIEW_HEIGHT);
    this.buildRoom();
    this.effects = new Effects(this);
    this.playerView = new PlayerView(this);
    this.bulletImages = this.world.bullets.items.map(() =>
      this.add.image(0, 0, 'fx', 'bullet_rivet_e').setDepth(DEPTH.playerBullets).setVisible(false));
    this.hitboxes = this.add.graphics().setDepth(DEPTH.debug);
    this.debugText = document.getElementById('debug')!;
    this.modeText = document.getElementById('mode')!;

    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Backquote' && !e.repeat) this.debugOn = !this.debugOn;
    };
    window.addEventListener('keydown', onKey);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      window.removeEventListener('keydown', onKey);
      this.source.destroy();
    });
    if (import.meta.env.DEV) Object.assign(window, { __hb: this.world });
  }

  override update(_time: number, delta: number): void {
    const { world } = this;
    const alpha = this.stepper.advance(delta, () => {
      const p = world.player;
      world.step(this.source.sample(p.x, p.y, p.aim));
    });

    for (const e of world.events) {
      if (e.type === 'shot') {
        this.playerView.shot();
        const d = DIR_VECTORS[e.dir]!;
        this.effects.casing(e.x - d.x * 14, e.y - d.y * 14, e.dir);
      } else {
        this.effects.wallHit(e.x, e.y, e.dir);
      }
    }
    world.events.length = 0;

    const dt = Math.min(delta, 100) / 1000;
    const aim = DIR_VECTORS[world.player.aim]!;
    const { muzzleForward: f, muzzleSide: s } = playerData;
    this.playerView.update(world.player, alpha, dt, { x: aim.x * f - aim.y * s, y: aim.y * f + aim.x * s });
    this.effects.update(dt);
    this.drawBullets(alpha);
    this.drawDebug(delta, alpha);
    this.modeText.textContent = this.source.mouseAim ? 'mouse aim: on' : 'mouse aim: off';
  }

  private drawBullets(alpha: number): void {
    const { items, count } = this.world.bullets;
    this.bulletImages.forEach((image, i) => {
      image.setVisible(i < count);
      if (i >= count) return;
      const b = items[i]!;
      image.setFrame(`bullet_rivet_${DIR_NAMES[b.dir]}`).setPosition(
        Math.round(b.prevX + (b.x - b.prevX) * alpha), Math.round(b.prevY + (b.y - b.prevY) * alpha));
    });
  }

  private drawDebug(delta: number, alpha: number): void {
    this.frameMs += (delta - this.frameMs) * 0.05;
    this.hitboxes.clear();
    this.debugText.hidden = !this.debugOn;
    if (!this.debugOn) return;
    const { player: p, bullets, tick } = this.world;
    const ring = (o: { x: number; y: number; prevX: number; prevY: number }, radius: number) =>
      this.hitboxes.strokeCircle(
        o.prevX + (o.x - o.prevX) * alpha, o.prevY + (o.y - o.prevY) * alpha, radius);
    this.hitboxes.lineStyle(1, 0xff2a6d);
    ring(p, PLAYER_RADIUS);
    for (let i = 0; i < bullets.count; i++) ring(bullets.items[i]!, BULLET_RADIUS);
    this.debugText.textContent = [
      `fps ${(1000 / this.frameMs).toFixed(0)}  tick ${tick}`,
      `bullets ${bullets.count}/${bullets.capacity}  particles ${this.effects.count}`,
      `pos ${p.x.toFixed(1)}, ${p.y.toFixed(1)}  aim ${DIR_NAMES[p.aim]}`,
      `gamepad ${this.source.gamepadName ?? 'none'}`,
    ].join('\n');
  }

  private buildRoom(): void {
    for (let y = TILE / 2, row = 0; y < VIEW_HEIGHT + TILE; y += TILE, row++) {
      for (let x = TILE / 2, col = 0; x < VIEW_WIDTH; x += TILE, col++) {
        this.add.image(x, y, 'world', `floor_salt_${(col * 7 + row * 13 + col * row) % 4}`).setDepth(DEPTH.floor);
      }
    }
    const wall = (x: number, y: number) =>
      this.add.image(x + WALL / 2, y + WALL / 2, 'world', 'wall_rock').setDepth(DEPTH.wall);
    for (let x = 0; x < VIEW_WIDTH; x += WALL) {
      wall(x, 0);
      wall(x, VIEW_HEIGHT - WALL);
    }
    for (let y = WALL; y < VIEW_HEIGHT - WALL; y += WALL) {
      wall(0, y);
      wall(VIEW_WIDTH - WALL, y);
    }
  }
}
