import { account } from './account/account';
import { AudioEngine } from './audio/engine';
import { GAME_CONFIG } from './config/game.config';
import { applyDisplaySettings, createGame } from './display';
import { InputHub } from './input/input-hub';
import { BootScene } from './scenes/boot-scene';
import { GameScene } from './scenes/game-scene';
import { HudScene } from './scenes/hud-scene';
import { LiftScene } from './scenes/lift-scene';
import { PauseScene, ResultScene, TitleScene } from './scenes/menu-scenes';
import { services } from './services';

document.title = GAME_CONFIG.title;
services.audio = new AudioEngine();
const game = createGame([
  new BootScene('title'), new TitleScene(), new GameScene(), new HudScene(), new LiftScene(), new PauseScene(), new ResultScene(),
]);
services.input = new InputHub(document.getElementById('game')!.querySelector('canvas') ?? game.canvas);
applyDisplaySettings();
account.onChange(applyDisplaySettings);
account.start();
if (import.meta.env.DEV) Object.assign(window, { __game: game });
