import Phaser from 'phaser';
import { GameAudio } from '../audio/game-audio';
import playerData from '../data/player.json';
import { DebugPanel } from '../debug/debug-panel';
import type { Device } from '../input/input-hub';
import { LEVELS, recordReached, recordWin } from '../levels';
import { LIFT } from '../render/depth';
import { loadPart } from '../render/avatar-parts';
import { outfit } from '../render/outfit';
import { WorldView } from '../render/world-view';
import { services } from '../services';
import { TICK_RATE } from '../sim/constants';
import { FixedStepper } from '../sim/stepper';
import type { PlayerInput } from '../sim/types';
import { World, type Carry, type Mode } from '../sim/world';
import { outfitNow, trophyOf, type Trophy } from '../trophies';
import type { HudScene } from './hud-scene';
import type { LiftRide } from './lift-scene';

const END_DELAY_SECONDS = 3;
/** Stops a fire button held at the moment of death from skipping the countdown. */
const CONTINUE_GUARD_TICKS = 45;

export interface GameResult {
  cleared: boolean;
  score: number;
  mode: Mode;
  players: number;
  bonus: World['bonus'];
  /** What clearing the last shaft led to. */
  ending: string;
  /** False once debug commands were used, which keeps the run off the score table. */
  ranked: boolean;
  /** Won for the first time on this shaft. */
  trophy: Trophy | null;
}

export interface GameStart {
  /** One per player. */
  devices: Device[];
  mode?: Mode;
  /** Index into LEVELS. */
  level?: number;
  /** Given when riding down from the shaft above. */
  carry?: Carry;
  ranked?: boolean;
}

/** Runs the rules at 60Hz and passes what happened to the view, HUD and audio. */
export class GameScene extends Phaser.Scene {
  private world!: World;
  private view!: WorldView;
  private hud!: HudScene;
  private stepper!: FixedStepper;
  private sound_!: GameAudio;
  private debug!: DebugPanel;
  private devices!: Device[];
  private endLeft = 0;
  private levelIndex = 0;
  private ranked = true;
  private trophy: Trophy | null = null;
  private won = false;
  /** Players whose controller has gone. */
  private lost = new Set<number>();
  /** Those we have already paused for, so it happens once and not on every frame. */
  private warned = new Set<number>();
  private inputs: (PlayerInput | null)[] = [];

  constructor() {
    super('game');
  }

  create(data: GameStart): void {
    const { audio, input } = services;
    this.devices = [...data.devices];
    this.levelIndex = data.level ?? 0;
    this.ranked = data.ranked ?? true;
    if (this.ranked) recordReached(this.levelIndex);
    this.world = new World(LEVELS[this.levelIndex]!, 1, (Math.random() * 2 ** 31) | 0, data.mode, data.carry);
    this.trophy = null;
    this.won = false;
    outfit.sweep(this.textures);
    // Fetched early, so a trophy won here can be put on at once.
    const prize = trophyOf(LEVELS[this.levelIndex]!.boss);
    if (prize && outfitNow()) loadPart(prize.boss).catch(() => {});
    this.view = new WorldView(this, this.world);
    this.stepper = new FixedStepper();
    this.sound_ = new GameAudio(audio);
    this.endLeft = END_DELAY_SECONDS;
    this.inputs = [];
    this.lost = new Set();
    this.warned = new Set();
    this.scene.launch('hud', { world: this.world, view: this.view });
    this.hud = this.scene.get<HudScene>('hud');
    this.scene.bringToTop('hud');
    this.debug = new DebugPanel(this, this.world, this.view, this.hud);
    input.settle();
    this.sound_.music(this.world);

    const pauseWhenHidden = () => {
      if (document.hidden) this.pause();
    };
    document.addEventListener('visibilitychange', pauseWhenHidden);
    window.addEventListener('blur', this.onBlur);
    this.events.on(Phaser.Scenes.Events.RESUME, this.onResume);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      document.removeEventListener('visibilitychange', pauseWhenHidden);
      window.removeEventListener('blur', this.onBlur);
      this.events.off(Phaser.Scenes.Events.RESUME, this.onResume);
      this.debug.destroy();
      this.scene.stop('hud');
    });
    if (import.meta.env.DEV) Object.assign(window, { __hb: { world: this.world, view: this.view, game: this } });
  }

  private readonly onBlur = (): void => this.pause();

  private readonly onResume = (_systems: unknown, data?: { device?: Device }): void => {
    if (data?.device !== undefined) this.takeOver(data.device);
    for (const i of this.lost) this.hud.showToast(`P${i + 1}: press start on any device`, 5);
  };

  /** A spare device steps in for a missing controller. */
  private takeOver(device: Device): boolean {
    this.checkPads();
    const [player] = this.lost;
    if (player === undefined || this.devices.includes(device)) return false;
    this.devices[player] = device;
    this.lost.delete(player);
    this.warned.delete(player);
    return true;
  }

  private checkPads(): void {
    this.devices.forEach((device, i) => {
      if (services.input.isConnected(device)) {
        this.lost.delete(i);
        this.warned.delete(i);
      } else this.lost.add(i);
    });
  }

  private pause(lostPad = false): void {
    if (!this.scene.isActive() || this.world.status === 'gameover' || this.world.status === 'cleared') return;
    services.audio.duck(true);
    this.scene.pause('hud');
    this.scene.pause();
    this.scene.launch('pause', { lostPad });
    this.scene.bringToTop('pause');
  }

  override update(_time: number, delta: number): void {
    this.readMenu();
    if (!this.scene.isActive()) return;
    const { world, view } = this;
    this.world.secondBeatTicks = Math.round(services.audio.announcerSecondBeat * TICK_RATE);

    const alpha = this.stepper.advance(delta, () => {
      this.devices.forEach((device, i) => {
        const p = world.players[i]!;
        this.inputs[i] = services.input.sample(device, p.x - view.scrollX, p.y - LIFT - view.scrollY, p.aim);
      });
      world.step(this.inputs);
    });
    for (const e of world.events) {
      view.handle(e);
      this.hud.handle(e);
      this.sound_.handle(e, world);
    }
    world.events.length = 0;

    const dt = Math.min(delta, 100) / 1000;
    view.bossDeathThroes(dt);
    view.update(alpha, dt);
    this.sound_.update(world);
    this.debug.update(delta, alpha);
    // The HUD is a separate scene that may still be starting on the first frame.
    if (this.scene.isActive('hud')) this.hud.refresh(alpha, dt);

    if (world.status === 'cleared' && !this.won) this.win();
    if (world.status === 'gameover' || world.status === 'cleared') {
      this.endLeft -= dt;
      if (this.endLeft <= 0) this.finish();
    }
  }

  /** Saved as soon as the shaft is clear, in case the page is closed before the results. Debug commands win nothing. */
  private win(): void {
    this.won = true;
    if (!this.ranked || this.debug.used) return;
    this.trophy = trophyOf(recordWin(this.levelIndex) ?? undefined) ?? null;
    if (!this.trophy) return;
    this.hud.showTrophy(this.trophy);
    // Ready to wear by the time the ride down begins.
    void outfit.prepare(this.textures, outfitNow());
  }

  private readMenu(): void {
    const { world, devices } = this;
    for (const e of services.input.takeMenu()) {
      const player = devices.indexOf(e.device);
      const go = e.action === 'start' || (e.action === 'confirm' && world.status === 'continue');
      if (player < 0 && go && this.takeOver(e.device) && world.status !== 'continue') continue;
      if (world.status === 'continue' && go) {
        if (world.continueTicksLeft < playerData.continueTicks - CONTINUE_GUARD_TICKS) world.continueGame();
      } else if (e.action === 'start' && player < 0 && devices.length < 2) {
        if (world.status === 'playing' && world.addPlayer()) devices.push(e.device);
      } else if (e.action === 'start' && player >= 0 && world.players[player]!.state === 'out') {
        world.rejoin(player);
      } else if ((e.action === 'back' && e.device === 'keyboard') || (e.action === 'start' && player >= 0)) {
        this.pause();
        return;
      }
    }
    // A pad that drops out mid-fight should not cost a life. Players who are out only matter once revived.
    this.checkPads();
    const fresh = [...this.lost].filter((i) => world.players[i]!.state !== 'out' && !this.warned.has(i));
    if (fresh.length === 0) return;
    fresh.forEach((i) => this.warned.add(i));
    this.pause(true);
  }

  private finish(): void {
    const { world } = this;
    const cleared = world.status === 'cleared';
    const mode = world.metal ? 'metal' : 'normal';
    const ranked = this.ranked && !this.debug.used;
    const below = this.levelIndex + 1;
    if (cleared && below < LEVELS.length) {
      // Reached, even if they stop here. Debug commands don't open anything.
      if (ranked) recordReached(below);
      this.scene.start('lift', { level: below, carry: world.pack(), devices: this.devices, mode, bonus: world.bonus, ranked, trophy: this.trophy } satisfies LiftRide);
      return;
    }
    const result: GameResult = {
      cleared, score: world.score.value, mode, players: world.players.length, bonus: world.bonus, ending: world.level.data.outro ?? '', ranked, trophy: this.trophy,
    };
    this.scene.start('result', result);
  }
}
