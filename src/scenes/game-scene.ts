import Phaser from 'phaser';
import { GameAudio } from '../audio/game-audio';
import saltMine from '../data/levels/salt-mine.json';
import { DebugPanel } from '../debug/debug-panel';
import type { Device } from '../input/input-hub';
import { LIFT } from '../render/depth';
import { WorldView } from '../render/world-view';
import { services } from '../services';
import { TICK_RATE } from '../sim/constants';
import { FixedStepper } from '../sim/stepper';
import type { PlayerInput } from '../sim/types';
import { World } from '../sim/world';
import type { HudScene } from './hud-scene';

const END_DELAY_SECONDS = 3;
/** Stops a fire button held at the moment of death from skipping the countdown. */
const CONTINUE_GUARD_TICKS = 45;

export interface GameResult {
  cleared: boolean;
  score: number;
  players: number;
  bonus: World['bonus'];
  /** Menu control stays with whoever started. */
  seconds: number;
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
  private inputs: (PlayerInput | null)[] = [];

  constructor() {
    super('game');
  }

  create(data: { device: Device }): void {
    const { audio, input } = services;
    this.devices = [data.device ?? 'keyboard'];
    this.world = new World(saltMine, 1, (Math.random() * 2 ** 31) | 0);
    this.view = new WorldView(this, this.world);
    this.stepper = new FixedStepper();
    this.sound_ = new GameAudio(audio);
    this.endLeft = END_DELAY_SECONDS;
    this.inputs = [];
    this.scene.launch('hud', { world: this.world, view: this.view });
    this.hud = this.scene.get<HudScene>('hud');
    this.scene.bringToTop('hud');
    this.debug = new DebugPanel(this, this.world, this.view, this.hud);
    input.releaseAll();
    this.sound_.music(this.world);

    const pauseWhenHidden = () => {
      if (document.hidden) this.pause();
    };
    document.addEventListener('visibilitychange', pauseWhenHidden);
    window.addEventListener('blur', this.onBlur);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      document.removeEventListener('visibilitychange', pauseWhenHidden);
      window.removeEventListener('blur', this.onBlur);
      this.debug.destroy();
      this.scene.stop('hud');
    });
    if (import.meta.env.DEV) Object.assign(window, { __hb: { world: this.world, view: this.view, game: this } });
  }

  private readonly onBlur = (): void => this.pause();

  private pause(): void {
    if (!this.scene.isActive() || this.world.status === 'gameover' || this.world.status === 'cleared') return;
    services.audio.duck(true);
    this.scene.pause('hud');
    this.scene.pause();
    this.scene.launch('pause');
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
    view.bossDeathThroes();
    view.update(alpha, dt);
    this.sound_.update(world);
    this.debug.update(delta, alpha);
    // The HUD is a separate scene that may still be starting on the first frame.
    if (this.scene.isActive('hud')) this.hud.refresh(alpha, dt);

    if (world.status === 'gameover' || world.status === 'cleared') {
      this.endLeft -= dt;
      if (this.endLeft <= 0) this.finish();
    }
  }

  private readMenu(): void {
    const { world, devices } = this;
    for (const e of services.input.takeMenu()) {
      const player = devices.indexOf(e.device);
      const go = e.action === 'start' || (e.action === 'confirm' && world.status === 'continue');
      if (world.status === 'continue' && go) {
        if (world.continueTicksLeft < 600 - CONTINUE_GUARD_TICKS) world.continueGame();
      } else if (e.action === 'start' && player < 0 && devices.length < 2) {
        if (world.status === 'playing' && world.addPlayer()) devices.push(e.device);
      } else if (e.action === 'start' && player >= 0 && world.players[player]!.state === 'out') {
        world.rejoin(player);
      } else if ((e.action === 'back' && e.device === 'keyboard') || (e.action === 'start' && player >= 0)) {
        this.pause();
        return;
      }
    }
    // A pad that drops out mid-fight should not cost a life.
    if (devices.some((d) => !services.input.isConnected(d))) this.pause();
  }

  private finish(): void {
    const { world } = this;
    const result: GameResult = {
      cleared: world.status === 'cleared', score: world.score.value, players: world.players.length,
      bonus: world.bonus, seconds: world.tick / TICK_RATE,
    };
    this.scene.start('result', result);
  }
}
