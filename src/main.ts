import Phaser from 'phaser';
import { GAME_CONFIG, VIEW_HEIGHT, VIEW_WIDTH } from './config/game.config';
import { pixelPerfectZoom } from './render/scaling';
import { BootScene } from './scenes/boot-scene';
import { RoomScene } from './scenes/room-scene';

document.title = GAME_CONFIG.title;

const zoom = () => pixelPerfectZoom(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);

const game = new Phaser.Game({
  type: Phaser.WEBGL,
  parent: 'game',
  width: VIEW_WIDTH,
  height: VIEW_HEIGHT,
  backgroundColor: '#0b1a24',
  pixelArt: true,
  banner: false,
  // Our own stepper handles timing, so it needs the raw frame delta.
  fps: { smoothStep: false },
  // Sound goes through our own Web Audio code.
  audio: { noAudio: true },
  scale: { mode: Phaser.Scale.NONE, zoom: zoom() },
  scene: [BootScene, RoomScene],
});

window.addEventListener('resize', () => game.scale.setZoom(zoom()));
