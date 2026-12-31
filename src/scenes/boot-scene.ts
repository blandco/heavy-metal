import Phaser from 'phaser';
import atlases from '../data/atlases.json';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }

  preload(): void {
    for (const name of atlases) {
      this.load.atlas(name, `atlases/${name}.png`, `atlases/${name}.json`);
    }
  }

  create(): void {
    this.scene.start('room');
  }
}
