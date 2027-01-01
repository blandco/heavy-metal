import Phaser from 'phaser';
import { AudioEngine } from '../audio/engine';
import { GameAudio } from '../audio/game-audio';
import artRoom from '../data/levels/art-room.json';
import { applyDisplaySettings, createGame } from '../display';
import { InputHub } from '../input/input-hub';
import { LIFT } from '../render/depth';
import { LightRig } from '../render/lights';
import { outfit } from '../render/outfit';
import { WorldView } from '../render/world-view';
import { BootScene } from '../scenes/boot-scene';
import { HudScene } from '../scenes/hud-scene';
import { text } from '../scenes/ui';
import { services } from '../services';
import { AVATARS, settings, type AvatarId, type Quality } from '../settings';
import { FixedStepper } from '../sim/stepper';
import { BEHAVIORS } from '../sim/enemies';
import type { LevelData } from '../sim/level';
import type { EnemyKind, SimEvent } from '../sim/types';
import { VIEW_H, VIEW_W, World } from '../sim/world';
import { TROPHIES, outfitParts, wornTrophies } from '../trophies';
import { DebugPanel } from './debug-panel';

const ATLASES = ['heroes', 'enemies', 'props', 'terrain', 'foundry', 'seam', 'bottom', 'fx', 'trophies'];
/** The same room, dressed for each shaft. */
const ROOMS: Record<string, LevelData> = {
  stage: artRoom,
  'foundry room': {
    ...artRoom, theme: 'foundry', boss: 'foundryHeart', pads: { 1: 'chain', 2: 'lift', 3: 'switches', 4: 'overheat' },
    zones: [{ fromRow: 0, floor: 'iron', ambient: '#5a5866', lamps: 1 }],
    rows: artRoom.rows.map((row, r) => (r === 6 ? '#.>>>..r.b.d.h.==X=#' : r === 11 ? '##....^^^..vvv....##' : row.replaceAll('~', 's'))),
  },
  'seam room': {
    ...artRoom, theme: 'seam', boss: 'blindAuger', pads: { 1: 'lamps', 2: 'plates', 3: 'lantern', 4: 'brood' },
    zones: [{ fromRow: 0, floor: 'coal', ambient: '#333850', lamps: 1.2 }],
    rows: artRoom.rows.map((row) => row.replaceAll('~', '.')),
  },
  'bottom room': {
    ...artRoom, theme: 'bottom', boss: 'foreman', pads: { 1: 'prisms', 2: 'pulse', 3: 'menders', 4: 'walls' },
    zones: [{ fromRow: 0, floor: 'inlay', ambient: '#565a86', lamps: 1 }],
    rows: artRoom.rows.map((row) => row.replaceAll('~', '.')),
  },
};
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
let ambient = 0.3;

/** A playable room with every light and effect on a button. */
class StageScene extends Phaser.Scene {
  world!: World;
  flooded = false;
  private view!: WorldView;
  private hud!: HudScene;
  private stepper = new FixedStepper();
  private sound_!: GameAudio;
  private debug!: DebugPanel;

  constructor() {
    super('stage');
  }

  create(data: { room?: string }): void {
    this.world = new World(ROOMS[data.room ?? 'stage']!, 2);
    this.world.godMode = true;
    // Keep the camera still so the whole set stays in view.
    this.world.cameraLocked = true;
    this.world.camY = this.world.prevCamY = 16;
    this.world.players.forEach((p, i) => Object.assign(p, { x: 260 + i * 120, prevX: 260 + i * 120, y: 330, prevY: 330 }));
    this.view = new WorldView(this, this.world);
    this.sound_ = new GameAudio(services.audio);
    this.scene.launch('hud', { world: this.world, view: this.view });
    this.hud = this.scene.get<HudScene>('hud');
    this.scene.bringToTop('hud');
    this.debug = new DebugPanel(this, this.world, this.view, this.hud);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.debug.destroy();
      this.scene.stop('hud');
    });
    $('info').textContent = 'Move and shoot with the normal controls. Player 2 stands still for comparison. Backtick opens the debug panel.';
  }

  dress(): void {
    this.view.actors.player(0).dress();
  }

  spawn(kind: EnemyKind): void {
    this.world.spawnEnemy(kind, 160 + Math.random() * 320, this.world.camY + 110, false);
  }

  fire(make: (x: number, y: number) => SimEvent): void {
    this.world.events.push(make(VIEW_W / 2, this.world.camY + 170));
  }

  override update(_time: number, delta: number): void {
    services.input.takeMenu();
    const { world, view } = this;
    world.secondBeatTicks = Math.round(services.audio.announcerSecondBeat * 60);
    const alpha = this.stepper.advance(delta, () => {
      const p = world.players[0]!;
      world.step([services.input.sample('keyboard', p.x - view.scrollX, p.y - LIFT - view.scrollY, p.aim), null]);
      if (this.flooded) world.challenges.flood = 1;
    });
    for (const e of world.events) {
      view.handle(e);
      this.hud.handle(e);
      this.sound_.handle(e, world);
    }
    world.events.length = 0;
    view.ambientOverride = ambient;
    view.update(alpha, Math.min(delta, 100) / 1000);
    this.debug.update(delta, alpha);
    if (this.scene.isActive('hud')) this.hud.refresh(alpha, Math.min(delta, 100) / 1000);
  }
}

/** Every frame in one atlas, animations playing, lit by the pointer. */
class GalleryScene extends Phaser.Scene {
  private rig!: LightRig;
  private items: { image: Phaser.GameObjects.Image; frames: string[] }[] = [];
  private height = 0;
  private clock = 0;

  constructor() {
    super('gallery');
  }

  create(data: { atlas: string }): void {
    this.rig = new LightRig(this);
    this.items = [];
    this.clock = 0;
    this.cameras.main.setBackgroundColor(0x26363f).setScroll(0, 0);
    const groups = new Map<string, string[]>();
    for (const name of this.textures.get(data.atlas).getFrameNames().sort()) {
      if (name.endsWith('_glow')) continue;
      const base = name.replace(/_\d+$/, '');
      // Floor and wall slices are pieces of one picture, not animations.
      const key = data.atlas === 'terrain' ? name : base;
      groups.set(key, [...(groups.get(key) ?? []), name]);
    }
    let [x, y, row] = [8, 8, 0];
    for (const [key, frames] of groups) {
      frames.sort((a, b) => Number(a.match(/\d+$/)?.[0] ?? 0) - Number(b.match(/\d+$/)?.[0] ?? 0));
      const frame = this.textures.getFrame(data.atlas, frames[0]);
      const label = text(this, 0, 0, 'small', key.replace(/_/g, ' '), 0xcfdadc);
      const w = Math.max(frame.width, label.width) + 10;
      if (x + w > VIEW_W) [x, y, row] = [8, y + row + 20, 0];
      const image = this.add.image(x, y, data.atlas, frames[0]).setOrigin(0);
      if (data.atlas !== 'fx') image.setPipeline('Light2D');
      const hasGlow = this.textures.get(data.atlas).has(`${frames[0]}_glow`);
      if (hasGlow) this.add.image(x, y, data.atlas, `${frames[0]}_glow`).setOrigin(0).setName('glow');
      this.items.push({ image, frames });
      if (hasGlow) this.items.push({ image: this.children.list.at(-1) as Phaser.GameObjects.Image, frames: frames.map((f) => `${f}_glow`) });
      label.setPosition(x, y + frame.height + 2);
      x += w;
      row = Math.max(row, frame.height);
    }
    this.height = y + row + 30;
    this.input.on('wheel', (_p: unknown, _o: unknown, _dx: number, dy: number) => {
      const camera = this.cameras.main;
      camera.scrollY = Math.round(Math.max(0, Math.min(Math.max(0, this.height - VIEW_H), camera.scrollY + dy * 0.5)));
    });
    $('info').textContent = `${data.atlas}: ${groups.size} items. Move the pointer to light them and scroll for more.`;
  }

  override update(_time: number, delta: number): void {
    services.input.takeMenu();
    this.clock += delta / 1000;
    for (const { image, frames } of this.items) if (frames.length > 1) image.setFrame(frames[Math.floor(this.clock * 9) % frames.length]!);
    const { scrollY } = this.cameras.main;
    const pointer = this.input.activePointer;
    Object.assign(this.rig.ambient, { r: ambient + 0.2, g: ambient + 0.2, b: ambient + 0.2 });
    this.rig.begin();
    this.rig.add(pointer.x, pointer.y + scrollY, 200, 0xffe9b0, 1.3, 1);
    this.rig.commit(scrollY, VIEW_H);
  }
}

services.audio = new AudioEngine();
const stage = new StageScene();
const game = createGame([new BootScene('stage'), stage, new GalleryScene(), new HudScene()]);
services.input = new InputHub(game.canvas);
applyDisplaySettings();

function button(parent: string, label: string, onClick: (b: HTMLButtonElement) => void): HTMLButtonElement {
  const b = Object.assign(document.createElement('button'), { textContent: label });
  b.addEventListener('click', () => {
    onClick(b);
    // Give the keyboard back to the game.
    b.blur();
  });
  $(parent).append(b);
  return b;
}

const tabs = [...Object.keys(ROOMS), ...ATLASES].map((name) => button('tabs', name, () => show(name)));
function show(name: string): void {
  tabs.forEach((t) => t.setAttribute('aria-pressed', String(t.textContent === name)));
  for (const key of ['stage', 'gallery', 'hud']) game.scene.stop(key);
  if (name in ROOMS) game.scene.start('stage', { room: name });
  else game.scene.start('gallery', { atlas: name });
}
tabs[0]!.setAttribute('aria-pressed', 'true');

const effects: Record<string, (x: number, y: number) => SimEvent> = {
  Explosion: (x, y) => ({ type: 'explosion', x, y, radius: 62 }),
  'Machine death': (x, y) => ({ type: 'enemyKilled', x, y, kind: 'turret', points: 0 }),
  'Crystal break': (x, y) => ({ type: 'tileBroken', x, y, tile: 'c' }),
  'Wall break': (x, y) => ({ type: 'tileBroken', x, y, tile: '%' }),
  'Drill erupts': (x, y) => ({ type: 'drillErupt', x, y }),
  Geyser: (x, y) => ({ type: 'geyser', x, y: y + 90 }),
  'Slag shell lands': (x, y) => ({ type: 'lobLanded', x, y: y + 90, radius: 30 }),
  'Boss armor cracks': (x, y) => ({ type: 'bossCracked', x, y }),
  'Boss changes stage': (x, y) => ({ type: 'bossStage', x, y }),
  Splash: (x, y) => ({ type: 'splash', x, y: y + 90, big: true }),
  'Player hurt': (x, y) => ({ type: 'playerHurt', x, y, player: 0 }),
  'Module pickup': (x, y) => ({ type: 'moduleCollected', x, y, module: 'coil' }),
  'Player down': (x, y) => ({ type: 'playerDied', x, y, player: 0 }),
  'Player spawns': (x, y) => ({ type: 'playerSpawned', x, y, player: 0 }),
  'Shot cancelled': (x, y) => ({ type: 'bulletCancelled', x, y }),
  Pickup: (x, y) => ({ type: 'pickup', x, y, kind: 'charges' }),
  'Challenge won': (x, y) => ({ type: 'challengeWon', x, y, kind: 'nest' }),
  'Boss defeated': (x, y) => ({ type: 'bossDefeated', x, y }),
  'Boss slam': (x, y) => ({ type: 'bossSlam', x, y }),
  'Super weapon blast': (x, y) => ({ type: 'superWeaponBlast', x, y }),
};
for (const [label, make] of Object.entries(effects)) button('effects', label, () => stage.world && stage.fire(make));
button('effects', 'Flood water', () => (stage.flooded = !stage.flooded));
button('effects', 'Bullet ring', () => stage.world.ring(VIEW_W / 2, stage.world.camY + 150, 16, 60, 0, 20));
button('effects', 'Full sequence', () => {
  if (!stage.world.sequence) stage.world.grantAllModules();
});
for (const kind of Object.keys(BEHAVIORS) as EnemyKind[]) button('spawns', kind, () => stage.spawn(kind));
button('spawns', 'boss', () => stage.world.skipToBoss());
button('spawns', 'clear', () => {
  stage.world.enemies.count = 0;
  stage.world.boss = null;
  stage.world.clearEnemyBullets(false);
});

// Player 1's outfit. Like the rest of this page, nothing here is saved.
const look = { avatar: AVATARS[0] as AvatarId, off: new Set(TROPHIES.map((t) => t.boss)) };
const bosses = TROPHIES.map((t) => t.boss);
outfit.onChange = () => game.scene.isActive('stage') && stage.dress();
const dress = () => void outfit.prepare(game.textures, outfitParts(look.avatar, wornTrophies(bosses, [...look.off])));
for (const id of AVATARS) button('outfit', id, () => {
  look.avatar = id;
  dress();
});
for (const t of TROPHIES) {
  button('outfit', t.name, (b) => {
    if (!look.off.delete(t.boss)) look.off.add(t.boss);
    b.setAttribute('aria-pressed', String(!look.off.has(t.boss)));
    dress();
  }).setAttribute('aria-pressed', 'false');
}

$<HTMLInputElement>('ambient').addEventListener('input', (e) => (ambient = Number((e.target as HTMLInputElement).value)));
// Changes here apply to this page only and are not saved.
const quality = $<HTMLSelectElement>('quality');
quality.value = settings.quality;
quality.addEventListener('change', () => (settings.quality = quality.value as Quality));
const crt = $<HTMLInputElement>('crt');
crt.checked = settings.crt;
crt.addEventListener('change', () => {
  settings.crt = crt.checked;
  applyDisplaySettings();
});
const reduced = $<HTMLInputElement>('reduced');
reduced.checked = settings.reducedEffects;
reduced.addEventListener('change', () => (settings.reducedEffects = reduced.checked));
if (import.meta.env.DEV) Object.assign(window, { __stage: stage });
