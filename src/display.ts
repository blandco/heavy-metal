import Phaser from 'phaser';
import { VIEW_HEIGHT, VIEW_WIDTH } from './config/game.config';
import { pixelPerfectZoom } from './render/scaling';
import { MAX_LIGHTS, settings } from './settings';
import { services } from './services';

const zoom = (el: HTMLElement) => pixelPerfectZoom(el.clientWidth, el.clientHeight, window.devicePixelRatio || 1);

/** Creates the Phaser game inside #game and keeps it at whole-pixel scale. */
export function createGame(scenes: Phaser.Scene[]): Phaser.Game {
  const parent = document.getElementById('game')!;
  const game = new Phaser.Game({
    type: Phaser.WEBGL,
    parent,
    width: VIEW_WIDTH,
    height: VIEW_HEIGHT,
    backgroundColor: '#0b1a24',
    pixelArt: true,
    banner: false,
    // Our own stepper handles timing, so it needs the raw frame delta.
    fps: { smoothStep: false },
    // Sound and gamepads go through our own code.
    audio: { noAudio: true },
    input: { gamepad: false, keyboard: false },
    render: { maxLights: MAX_LIGHTS, powerPreference: 'high-performance' },
    scale: { mode: Phaser.Scale.NONE, zoom: zoom(parent) },
    scene: scenes,
  });
  window.addEventListener('resize', () => game.scale.setZoom(zoom(parent)));
  return game;
}

/** Applies the settings that live outside a scene. */
export function applyDisplaySettings(): void {
  document.getElementById('game')?.classList.toggle('crt', settings.crt);
  services.audio?.setVolumes(settings.music, settings.sfx);
}
