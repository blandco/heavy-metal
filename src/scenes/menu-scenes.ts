import Phaser from 'phaser';
import { GAME_CONFIG } from '../config/game.config';
import titleLevel from '../data/levels/title.json';
import { WorldView } from '../render/world-view';
import { applyDisplaySettings } from '../display';
import { MAX_SCORES, insertScore, loadScores, rankOf, saveScores } from '../scores';
import { services } from '../services';
import { saveSettings, settings, type Quality } from '../settings';
import { FixedStepper } from '../sim/stepper';
import { IDLE_INPUT } from '../sim/types';
import { World } from '../sim/world';
import type { Device } from '../input/input-hub';
import type { GameResult } from './game-scene';
import { COLOR, MenuList, text, type MenuItem } from './ui';

const QUALITIES: Quality[] = ['low', 'medium', 'high'];
const onOff = (v: boolean) => (v ? 'on' : 'off');

function settingsItems(done: () => void): MenuItem[] {
  const toggle = (label: string, key: 'crt' | 'reducedEffects' | 'mouseAim'): MenuItem => ({
    label: () => `${label}: ${onOff(settings[key])}`,
    change: () => {
      settings[key] = !settings[key];
      commit();
    },
  });
  const volume = (label: string, key: 'music' | 'sfx'): MenuItem => ({
    label: () => `${label}: ${Math.round(settings[key] * 10)}`,
    change: (d) => {
      settings[key] = Math.max(0, Math.min(1, Math.round(settings[key] * 10 + d) / 10));
      commit();
    },
  });
  return [
    {
      label: () => `Graphics: ${settings.quality}`,
      change: (d) => {
        settings.quality = QUALITIES[(QUALITIES.indexOf(settings.quality) + d + 3) % 3]!;
        commit();
      },
    },
    toggle('CRT filter', 'crt'),
    toggle('Reduced flash and shake', 'reducedEffects'),
    toggle('Mouse aim', 'mouseAim'),
    volume('Music', 'music'),
    volume('Effects', 'sfx'),
    { label: () => 'Back', choose: done },
  ];
}

function commit(): void {
  saveSettings();
  applyDisplaySettings();
}

export class TitleScene extends Phaser.Scene {
  private world!: World;
  private view!: WorldView;
  private menu: MenuList | null = null;
  private layer!: Phaser.GameObjects.Container;
  private stepper!: FixedStepper;

  constructor() {
    super('title');
  }

  create(): void {
    // The backdrop is a real level with an idle diver sweeping their lamp.
    this.world = new World(titleLevel, 1, 3);
    this.world.camY = this.world.prevCamY = 8;
    const p = this.world.players[0]!;
    p.x = p.prevX = 170;
    p.y = p.prevY = 236;
    this.view = new WorldView(this, this.world);
    this.layer = this.add.container(0, 0).setDepth(2000).setScrollFactor(0);
    this.stepper = new FixedStepper();
    services.audio.playMusic('title');
    services.input.settle();
    this.showMain();
  }

  private clear(): void {
    this.layer.removeAll(true);
    this.menu = null;
  }

  /** Text joins the layer, so it stays put above the backdrop. */
  private put(x: number, y: number, font: 'small' | 'medium' | 'big', value: string, tint?: number): Phaser.GameObjects.BitmapText {
    const t = text(this, x, y, font, value, tint).setOrigin(0.5, 0).setScrollFactor(0);
    this.layer.add(t);
    return t;
  }

  private list(y: number, items: MenuItem[], gap?: number): void {
    const before = new Set(this.children.list);
    this.menu = new MenuList(this, 320, y, items, gap);
    for (const o of [...this.children.list]) if (!before.has(o)) this.layer.add((o as Phaser.GameObjects.BitmapText).setScrollFactor(0));
  }

  private showMain(): void {
    this.clear();
    const [first = '', ...rest] = GAME_CONFIG.title.split(' ');
    this.put(320, 34, 'big', first).setScale(1.5);
    this.put(320, 104, 'big', rest.join(' ')).setScale(1.5);
    this.put(320, 176, 'small', 'The machines took the salt mine. Go down and shut off the core.', COLOR.teal);
    this.list(196, [
      {
        label: () => 'Start',
        choose: (e) => {
          services.audio.playAnnouncer();
          this.scene.start('game', { device: e.device });
        },
      },
      { label: () => 'High scores', choose: () => this.showScores() },
      { label: () => 'Settings', choose: () => this.showSettings() },
    ]);
    this.put(320, 292, 'small', 'WASD move  Q/E aim  Space fire  Shift charge  Esc pause', COLOR.white);
    this.put(320, 308, 'small', 'Gamepad: sticks move and aim, triggers fire', COLOR.white);
    this.put(320, 324, 'small', 'Player 2 can join any time: press start', COLOR.teal);
  }

  private showSettings(): void {
    this.clear();
    this.put(320, 34, 'medium', 'Settings', COLOR.teal);
    this.list(76, settingsItems(() => this.showMain()));
  }

  private showScores(): void {
    this.clear();
    this.put(320, 34, 'medium', 'High scores', COLOR.teal);
    loadScores().forEach((e, i) => {
      this.put(320, 70 + i * 20, 'medium', `${String(i + 1).padStart(2)}  ${e.name.padEnd(3)}  ${String(e.score).padStart(7)}`, i === 0 ? COLOR.orange : COLOR.white);
    });
    this.list(300, [{ label: () => 'Back', choose: () => this.showMain() }]);
  }

  override update(_time: number, delta: number): void {
    const e = services.input.nextMenu();
    if (e?.action === 'back') this.showMain();
    else if (e) this.menu?.handle(e);
    const { world } = this;
    const sweep = [6, 7, 0, 7, 6, 5, 4, 5];
    const alpha = this.stepper.advance(delta, () => {
      world.players[0]!.invulnerable = 0;
      world.step([{ ...IDLE_INPUT, aim: sweep[Math.floor(world.tick / 66) % sweep.length]! }]);
    });
    world.events.length = 0;
    this.view.update(alpha, Math.min(delta, 100) / 1000);
  }
}

export class PauseScene extends Phaser.Scene {
  private menu!: MenuList;
  private rows: Phaser.GameObjects.GameObject[] = [];
  private inSettings = false;
  private lostPad = false;

  constructor() {
    super('pause');
  }

  create(data: { lostPad?: boolean }): void {
    this.lostPad = Boolean(data.lostPad);
    services.input.settle();
    this.add.rectangle(320, 180, 640, 360, 0x050c11, 0.78);
    this.showMain();
  }

  private swap(title: string, y: number, items: MenuItem[]): void {
    this.rows.forEach((r) => r.destroy());
    const before = new Set(this.children.list);
    text(this, 320, 60, 'medium', title, COLOR.teal).setOrigin(0.5, 0);
    this.menu = new MenuList(this, 320, y, items);
    this.rows = this.children.list.filter((o) => !before.has(o));
  }

  private showMain(): void {
    this.inSettings = false;
    this.swap(this.lostPad ? 'Controller disconnected' : 'Paused', 120, [
      { label: () => 'Resume', choose: (e) => this.resumeGame(e.device) },
      { label: () => 'Settings', choose: () => this.showSettings() },
      { label: () => 'Quit to title', choose: () => this.quit() },
    ]);
  }

  private showSettings(): void {
    this.inSettings = true;
    this.swap('Settings', 100, settingsItems(() => this.showMain()));
  }

  /** Whoever resumes takes over for a controller that has gone. */
  private resumeGame(device: Device): void {
    services.audio.duck(false);
    services.input.settle();
    this.scene.resume('hud');
    this.scene.resume('game', { device });
    this.scene.stop();
  }

  private quit(): void {
    services.audio.stopAnnouncer();
    services.audio.duck(false);
    services.audio.endSilence();
    this.scene.stop('game');
    this.scene.start('title');
  }

  override update(): void {
    const e = services.input.nextMenu();
    if (e?.action === 'back') {
      if (this.inSettings) this.showMain();
      else this.resumeGame(e.device);
    } else if (e) this.menu.handle(e);
  }
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 ';

/** Bonus tally, initials entry and the score table. */
export class ResultScene extends Phaser.Scene {
  private result!: GameResult;
  private initials = [0, 0, 0];
  private cursor = 0;
  private entering = false;
  private letters: Phaser.GameObjects.BitmapText[] = [];
  private age = 0;

  constructor() {
    super('result');
  }

  create(result: GameResult): void {
    this.result = result;
    this.initials = [0, 0, 0];
    this.cursor = this.age = 0;
    services.input.settle();
    this.cameras.main.setBackgroundColor(0x0b1a24);
    if (!result.cleared) services.audio.playMusic('title');
    this.entering = result.ranked && rankOf(loadScores(), result.score) >= 0;
    if (this.entering) this.showEntry();
    else this.showTable(-1);
  }

  private heading(): void {
    const { cleared, bonus, score } = this.result;
    text(this, 320, 24, 'big', cleared ? 'Shaft clear' : 'Game over').setOrigin(0.5, 0);
    text(this, 320, 73, 'small', cleared ? 'The core is dark. The mine is quiet again.' : 'Below, the machines keep digging.').setOrigin(0.5, 0);
    if (bonus) {
      text(this, 320, 87, 'small', `Clear ${bonus.clear}   Lives ${bonus.lives}   Time ${bonus.time}`, COLOR.teal).setOrigin(0.5, 0);
    }
    text(this, 320, 102, 'medium', `Score ${score}`, COLOR.orange).setOrigin(0.5, 0);
  }

  private showEntry(): void {
    this.children.removeAll(true);
    this.heading();
    text(this, 320, 150, 'medium', 'New high score: enter your initials', COLOR.teal).setOrigin(0.5, 0);
    this.letters = [0, 1, 2].map((i) => text(this, 320 + (i - 1) * 52, 196, 'big', 'A').setOrigin(0.5, 0));
    text(this, 320, 290, 'small', 'Up and down change   Left and right move   Space or A for next', COLOR.white).setOrigin(0.5, 0);
    this.drawLetters();
  }

  private drawLetters(): void {
    this.letters.forEach((t, i) => {
      const letter = LETTERS[this.initials[i]!]!;
      t.setText(letter === ' ' ? '_' : letter).setTint(i === this.cursor ? COLOR.white : 0x8a7a6a);
    });
  }

  private showTable(mine: number): void {
    this.entering = false;
    this.children.removeAll(true);
    this.heading();
    loadScores().slice(0, MAX_SCORES).forEach((e, i) => {
      text(this, 320, 128 + i * 19, 'medium', `${String(i + 1).padStart(2)}  ${e.name.padEnd(3)}  ${String(e.score).padStart(7)}`, i === mine ? COLOR.orange : COLOR.white).setOrigin(0.5, 0);
    });
    text(this, 320, 336, 'small', 'Press start', COLOR.teal).setOrigin(0.5, 0);
  }

  override update(_time: number, delta: number): void {
    this.age += delta;
    for (const e of services.input.takeMenu()) {
      // Ignore presses left over from the fight.
      if (this.age < 500) continue;
      if (!this.entering) {
        if (e.action === 'confirm' || e.action === 'start' || e.action === 'back') {
          this.scene.start('title');
          return;
        }
        continue;
      }
      const n = LETTERS.length;
      if (e.action === 'up') this.initials[this.cursor] = (this.initials[this.cursor]! + 1) % n;
      else if (e.action === 'down') this.initials[this.cursor] = (this.initials[this.cursor]! + n - 1) % n;
      else if (e.action === 'left' || e.action === 'back') this.cursor = Math.max(0, this.cursor - 1);
      else if (e.action === 'right') this.cursor = Math.min(2, this.cursor + 1);
      else if (this.cursor < 2) this.cursor++;
      else {
        this.save();
        return;
      }
      services.audio.play('menuMove');
      this.drawLetters();
    }
  }

  private save(): void {
    services.audio.play('extraLife');
    const table = loadScores();
    const name = this.initials.map((i) => LETTERS[i]).join('').trim() || 'AAA';
    const rank = rankOf(table, this.result.score);
    saveScores(insertScore(table, { name, score: this.result.score, players: this.result.players }));
    this.showTable(rank);
  }
}
