import Phaser from 'phaser';
import atlases from '../data/atlases.json';

/** Loads every atlas and font, then opens the page's first scene. */
export class BootScene extends Phaser.Scene {
  constructor(private readonly next: string) {
    super('boot');
  }

  preload(): void {
    this.load.on('loaderror', (file: Phaser.Loader.File) => console.error(`Could not load ${file.url}`));
    for (const name of atlases.lit) {
      this.load.atlas(name, [`atlases/${name}.png`, `atlases/${name}_n.png`], `atlases/${name}.json`);
    }
    for (const name of atlases.unlit) this.load.atlas(name, `atlases/${name}.png`, `atlases/${name}.json`);
    for (const name of atlases.fonts) this.load.bitmapFont(name, `fonts/${name}.png`, `fonts/${name}.xml`);
  }

  create(): void {
    this.scene.start(this.next);
  }
}
