import type Phaser from 'phaser';
import { services } from '../services';
import { currentOwner } from '../storage';
import type { Trophy } from '../trophies';
import type { MenuEvent } from '../input/input-hub';

export const COLOR = { white: 0xffffff, dim: 0x8fa2a9, orange: 0xff8f33, teal: 0x86eadb, red: 0xff5a4d, ink: 0x0b1a24 } as const;
export type Font = 'small' | 'medium' | 'big' | 'chrome';

/** Fonts are capitals only. */
export function text(scene: Phaser.Scene, x: number, y: number, font: Font, value: string, tint: number = COLOR.white): Phaser.GameObjects.BitmapText {
  return scene.add.bitmapText(x, y, font, value.toUpperCase()).setTint(tint);
}

/** Announces a trophy just won. `y` is the top. */
export function trophyCard(scene: Phaser.Scene, x: number, y: number, trophy: Trophy): void {
  const hint = currentOwner() === null ? 'Sign in to wear it' : '';
  scene.add.rectangle(x, y - 6, 136, hint ? 114 : 100, COLOR.ink, 0.8).setOrigin(0.5, 0);
  text(scene, x, y, 'small', 'New trophy', COLOR.teal).setOrigin(0.5, 0);
  scene.add.image(x, y + 44, 'trophies', trophy.boss);
  text(scene, x, y + 78, 'small', trophy.name, COLOR.orange).setOrigin(0.5, 0);
  text(scene, x, y + 92, 'small', hint).setOrigin(0.5, 0);
}

export interface MenuItem {
  label: () => string;
  /** Confirm or click. */
  choose?: (event: MenuEvent) => void;
  /** Left and right. */
  change?: (direction: -1 | 1) => void;
}

/** A vertical menu driven by keyboard, gamepad or mouse. */
export class MenuList {
  private readonly rows: Phaser.GameObjects.BitmapText[];
  private index = 0;
  private pressed = -1;

  constructor(scene: Phaser.Scene, x: number, y: number, private readonly items: MenuItem[], gap = 22) {
    this.rows = items.map((item, i) => {
      const row = text(scene, x, y + i * gap, 'medium', item.label()).setOrigin(0.5, 0);
      row.setInteractive({ useHandCursor: true });
      row.on('pointerover', () => this.select(i));
      row.on('pointerout', () => (this.pressed = -1));
      // On release, so the press that closes a menu can't also fire the gun. It must have started
      // here too, or letting go of the fire button after pausing would pick whatever is under it.
      row.on('pointerdown', () => (this.pressed = i));
      row.on('pointerup', () => {
        if (this.pressed !== i) return;
        this.pressed = -1;
        this.select(i);
        this.activate({ action: 'confirm', device: 'keyboard' });
      });
      return row;
    });
    this.refresh();
  }

  /** Returns true if the event was used. */
  handle(event: MenuEvent): boolean {
    const { action } = event;
    if (action === 'up' || action === 'down') {
      this.select((this.index + (action === 'up' ? -1 : 1) + this.items.length) % this.items.length);
    } else if (action === 'left' || action === 'right') {
      const item = this.items[this.index]!;
      if (!item.change) return false;
      item.change(action === 'left' ? -1 : 1);
      services.audio.play('menuMove');
      this.refresh();
    } else if (action === 'confirm' || action === 'start') {
      this.activate(event);
    } else return false;
    return true;
  }

  refresh(): void {
    this.rows.forEach((row, i) => {
      row.setText(this.items[i]!.label().toUpperCase()).setTint(i === this.index ? COLOR.orange : COLOR.white);
      // Labels change length, and Phaser keeps the first click area otherwise.
      (row.input?.hitArea as Phaser.Geom.Rectangle | undefined)?.setSize(row.width, row.height);
    });
  }

  private select(i: number): void {
    if (i === this.index) return;
    this.index = i;
    services.audio.play('menuMove');
    this.refresh();
  }

  private activate(event: MenuEvent): void {
    services.audio.unlock();
    services.audio.play('menuSelect');
    const item = this.items[this.index]!;
    if (item.choose) item.choose(event);
    else item.change?.(1);
    this.refresh();
  }
}
