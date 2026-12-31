import type Phaser from 'phaser';
import { LIFT } from '../render/depth';
import type { WorldView } from '../render/world-view';
import type { HudScene } from '../scenes/hud-scene';
import { settings } from '../settings';
import { BOSS_HALF_HEIGHT, BOSS_HALF_WIDTH } from '../sim/boss';
import { enemyRadius, isUnderground } from '../sim/enemies';
import { MODULE_IDS } from '../sim/modules';
import type { Moving } from '../sim/types';
import { PLAYER_HURT_RADIUS, PLAYER_RADIUS, type World } from '../sim/world';

/** Backtick opens it; its keys only work while it is open. */
export class DebugPanel {
  /** Set by the first command, so the run is kept off the score table. */
  used = false;
  private open = false;
  private hitboxes = true;
  private frameMs = 1000 / 60;
  private worst = 0;
  private lastText = 0;
  private readonly graphics: Phaser.GameObjects.Graphics;
  private readonly element = document.getElementById('debug')!;

  constructor(private readonly scene: Phaser.Scene, private readonly world: World, private readonly view: WorldView, private readonly hud: HudScene) {
    this.graphics = scene.add.graphics().setDepth(1000);
    window.addEventListener('keydown', this.onKey);
  }

  destroy(): void {
    window.removeEventListener('keydown', this.onKey);
    this.element.hidden = true;
  }

  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === 'Backquote') {
      this.open = !this.open;
      this.element.hidden = !this.open;
      this.graphics.clear();
      return;
    }
    if (!this.open || !this.scene.scene.isActive() || this.world.status !== 'playing' || this.world.sequence) return;
    const { world } = this;
    const p = world.players[0]!;
    const module = MODULE_IDS[Number(e.key) - 1];
    if (module) world.collectModule(module, 0, p.x, p.y);
    else if (e.code === 'KeyB') world.grantAllModules();
    else if (e.code === 'KeyH') this.hitboxes = !this.hitboxes;
    else if (e.code === 'KeyG') world.godMode = !world.godMode;
    else if (e.code === 'KeyN' && !world.challenges.active) world.skipToBoss();
    else if (e.code === 'KeyL') p.lives = 9;
    else return;
    if (e.code !== 'KeyH') this.used = true;
    this.hud.showToast('Debug command sent', 0.8);
  };

  update(delta: number, alpha: number): void {
    this.frameMs += (delta - this.frameMs) * 0.05;
    this.worst = Math.max(delta, this.worst * 0.995);
    if (!this.open) return;
    this.graphics.clear();
    if (this.hitboxes) this.drawHitboxes(alpha);
    const now = performance.now();
    if (now - this.lastText < 200) return;
    this.lastText = now;
    const { world: w, view } = this;
    this.element.textContent = [
      `fps ${(1000 / this.frameMs).toFixed(0)}  worst ${this.worst.toFixed(0)}ms  ${settings.quality}`,
      `time ${(w.tick / 60).toFixed(0)}s  row ${w.progressRows.toFixed(0)}`,
      `enemies ${w.enemies.count}  shots ${w.bullets.count}  enemy shots ${w.enemyBullets.count}`,
      `particles ${view.effects.count}  lights ${view.rig.used}/${view.rig.count}`,
      `god ${w.godMode ? 'on' : 'off'}  boss hp ${w.boss?.hp.toFixed(0) ?? '-'}`,
      '',
      '1-4 grant module   B trigger sequence',
      'H hitboxes  G god mode  L nine lives',
      'N skip to boss     ` close',
    ].join('\n');
  }

  private drawHitboxes(alpha: number): void {
    const { world: w, graphics: g } = this;
    const at = (m: Moving) => [m.prevX + (m.x - m.prevX) * alpha, m.prevY + (m.y - m.prevY) * alpha] as const;
    g.lineStyle(1, 0x86eadb);
    for (const p of w.players) {
      const [x, y] = at(p);
      if (p.state === 'active') g.strokeCircle(x, y, PLAYER_RADIUS).strokeCircle(x, y - LIFT, PLAYER_HURT_RADIUS);
    }
    g.lineStyle(1, 0xffd873);
    for (let i = 0; i < w.enemies.count; i++) {
      const e = w.enemies.items[i]!;
      if (!isUnderground(e)) g.strokeCircle(at(e)[0], at(e)[1] - LIFT, enemyRadius(e.kind));
    }
    for (let i = 0; i < w.bullets.count; i++) {
      const b = w.bullets.items[i]!;
      g.strokeCircle(at(b)[0], at(b)[1] - LIFT, b.radius);
    }
    g.lineStyle(1, 0xff2a6d);
    for (let i = 0; i < w.enemyBullets.count; i++) {
      const b = w.enemyBullets.items[i]!;
      g.strokeCircle(at(b)[0], at(b)[1] - LIFT, b.radius);
    }
    if (w.boss) g.strokeRect(w.boss.x - BOSS_HALF_WIDTH, w.boss.y - BOSS_HALF_HEIGHT - LIFT, BOSS_HALF_WIDTH * 2, BOSS_HALF_HEIGHT * 2);
  }
}
