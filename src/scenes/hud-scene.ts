import Phaser from 'phaser';
import { GAME_CONFIG } from '../config/game.config';
import modulesData from '../data/modules.json';
import playerData from '../data/player.json';
import sprites from '../data/sprites.json';
import scoring from '../data/scoring.json';
import { LIFT } from '../render/depth';
import type { WorldView } from '../render/world-view';
import { settings } from '../settings';
import { DIR_VECTORS } from '../sim/directions';
import { MODULE_IDS, type ModuleId } from '../sim/modules';
import type { SimEvent } from '../sim/types';
import { VIEW_H, VIEW_W, isModule, type World } from '../sim/world';
import type { Trophy } from '../trophies';
import { SequenceView } from './sequence-view';
import { COLOR, text, trophyCard } from './ui';

const RETICLE_DISTANCE = 56;
const SLOT_GAP = 26;
/** Part of the room. They don't have to be dealt with before moving on. */
const FIXTURES = new Set(['powder', 'gas', 'beacon']);
/** Bottom left, over the rock, where they never cover a player or the boss bar. */
const SLOT_X = 20;
const SLOT_Y = VIEW_H - 18;
const IDLE_SECONDS = 3;

/** Everything drawn above the world: enemy bullets, reticles, readouts and the HEAVY METAL sequence. */
export class HudScene extends Phaser.Scene {
  private world!: World;
  private view!: WorldView;
  private bullets!: Phaser.GameObjects.Image[];
  private reticles!: Phaser.GameObjects.Image[];
  private bars!: Phaser.GameObjects.Graphics;
  private slots!: Map<ModuleId, Phaser.GameObjects.Image>;
  private playerText!: Phaser.GameObjects.BitmapText[];
  private score!: Phaser.GameObjects.BitmapText;
  private chain!: Phaser.GameObjects.BitmapText;
  private countdown!: Phaser.GameObjects.BitmapText;
  private banner!: Phaser.GameObjects.BitmapText;
  private bannerSub!: Phaser.GameObjects.BitmapText;
  private toast!: Phaser.GameObjects.BitmapText;
  private bossName!: Phaser.GameObjects.BitmapText;
  private big!: Phaser.GameObjects.BitmapText;
  private bigSub!: Phaser.GameObjects.BitmapText;
  private timers!: Phaser.GameObjects.BitmapText[];
  private arrow!: Phaser.GameObjects.Image;
  private sequence!: SequenceView;
  private toastBack!: Phaser.GameObjects.Rectangle;
  private toastLeft = 0;
  private time_ = 0;
  private idle = 0;
  private lastCamY = 0;

  constructor() {
    super('hud');
  }

  create(data: { world: World; view: WorldView }): void {
    this.world = data.world;
    this.view = data.view;
    this.toastLeft = this.idle = this.time_ = 0;
    this.lastCamY = this.world.camY;
    this.reticles = [0, 1].map((i) => this.add.image(0, 0, 'fx', 'reticle').setAlpha(0.9).setTint(i ? 0x9ff5e8 : 0xffffff).setVisible(false));
    this.bars = this.add.graphics();
    this.slots = new Map(MODULE_IDS.map((id, i) => [
      id, this.add.image(SLOT_X + i * SLOT_GAP, SLOT_Y, 'props', `module_${id}`).setScale(0.75).setOrigin(0.5, 0.55)]));
    if (this.world.metal) {
      for (const slot of this.slots.values()) slot.setVisible(false);
      this.add.image(32, SLOT_Y, 'fx', 'infinity');
      text(this, 60, SLOT_Y - 4, 'small', GAME_CONFIG.metalModeName, COLOR.orange);
    }
    this.playerText = [text(this, 8, 7, 'small', ''), text(this, VIEW_W - 8, 7, 'small', '').setOrigin(1, 0)];
    this.score = text(this, VIEW_W / 2, 6, 'medium', '0').setOrigin(0.5, 0);
    this.chain = text(this, VIEW_W / 2, 24, 'small', '', COLOR.orange).setOrigin(0.5, 0);
    this.countdown = text(this, VIEW_W / 2, 34, 'big', '').setOrigin(0.5, 0);
    this.banner = text(this, VIEW_W / 2, 44, 'medium', '', COLOR.teal).setOrigin(0.5, 0);
    this.bannerSub = text(this, VIEW_W / 2, 72, 'small', '').setOrigin(0.5, 0);
    this.toastBack = this.add.rectangle(VIEW_W / 2, VIEW_H - 53, 10, 17, COLOR.ink, 0.75);
    this.toast = text(this, VIEW_W / 2, VIEW_H - 58, 'small', '', COLOR.orange).setOrigin(0.5, 0);
    this.bossName = text(this, VIEW_W / 2, VIEW_H - 52, 'small', '', COLOR.white).setOrigin(0.5, 0).setVisible(false);
    this.big = text(this, VIEW_W / 2, 128, 'big', '').setOrigin(0.5, 0);
    this.bigSub = text(this, VIEW_W / 2, 184, 'medium', '').setOrigin(0.5, 0);
    this.timers = MODULE_IDS.map(() => text(this, 0, 0, 'small', '', COLOR.orange).setOrigin(0.5));
    this.arrow = this.add.image(VIEW_W / 2, 60, 'fx', 'arrow').setScale(1.5).setVisible(false);
    this.bullets = this.world.enemyBullets.items.map(() => this.add.image(0, 0, 'fx', 'enemy_bullet_0').setVisible(false));
    this.sequence = new SequenceView(this);
    this.showToast(this.world.level.data.name, 3);
  }

  showToast(message: string, seconds = 2.2): void {
    this.toast.setText(message.toUpperCase());
    this.toastBack.setSize(this.toast.width + 14, 17).setOrigin(0.5);
    this.toastLeft = seconds;
  }

  /** Sits under SHAFT CLEAR. */
  showTrophy(trophy: Trophy): void {
    trophyCard(this, VIEW_W / 2, 184, trophy);
  }

  handle(e: SimEvent): void {
    this.sequence.handle(e);
    if (e.type === 'moduleCollected') this.showToast(`${e.module} module: ${modulesData.perks[e.module].label}`);
    else if (e.type === 'moduleDropped') this.showToast(`${e.module} dropped: grab it`);
    else if (e.type === 'bossDroppedModule') this.showToast(`${e.module} knocked loose: grab it`);
    else if (e.type === 'bossArrived' || e.type === 'bossReady') {
      const { hint, short } = this.world.boss!.stats;
      if (hint && !this.world.metal) this.showToast(hint, 5);
      else if (this.world.bossHasModules) this.showToast(`Hit ${short} to knock loose the missing modules`, 5);
    } else if (e.type === 'bossCracked') this.showToast('Armor cracked: open fire', 1.6);
    else if (e.type === 'bossSplit') this.showToast('It broke in two: no more armor', 2.4);
    else if (e.type === 'moduleExpired') this.showToast(`${e.module} lost`);
    else if (e.type === 'partnerPulled') this.showToast(`P${e.player + 1} pulled along: stay together`);
    else if (e.type === 'challengeFailed') this.showToast('Challenge failed: the pad will reset');
    else if (e.type === 'challengeWon') this.showToast(`Challenge won +${scoring.challengePoints}${this.world.metal ? '  armor up' : ''}`);
  }

  /** Called by the game scene each frame, after the world view has moved. */
  refresh(alpha: number, dt: number): void {
    const { world } = this;
    this.time_ += dt;
    this.drawBullets(alpha);
    this.drawReticles(alpha);
    this.bars.clear();
    this.drawPlayers();
    this.drawScore();
    this.drawSlots();
    this.drawSuperWeapon();
    this.drawChallenge();
    this.drawBoss();
    this.drawTimers();
    this.drawArrow(dt);
    this.drawCenter();
    this.toastLeft = Math.max(0, this.toastLeft - dt);
    this.toast.setAlpha(Math.min(1, this.toastLeft * 3));
    this.toastBack.setAlpha(Math.min(1, this.toastLeft * 3));
    this.sequence.update(world.sequence, alpha, dt);
  }

  private drawBullets(alpha: number): void {
    const { items, count } = this.world.enemyBullets;
    this.bullets.forEach((image, i) => {
      image.setVisible(i < count);
      if (i >= count) return;
      const b = items[i]!;
      const at = this.view.toScreen(b.prevX + (b.x - b.prevX) * alpha, b.prevY + (b.y - b.prevY) * alpha);
      image.setPosition(at.x, at.y).setFrame(`enemy_bullet_${Math.floor(b.age / sprites.enemyBullet.frameTicks) % sprites.enemyBullet.frames}`);
    });
  }

  private drawReticles(alpha: number): void {
    this.reticles.forEach((image, i) => {
      const p = this.world.players[i];
      image.setVisible(p?.state === 'active');
      if (p?.state !== 'active') return;
      const aim = DIR_VECTORS[p.aim]!;
      const reach = playerData.muzzleForward + RETICLE_DISTANCE;
      // Measured from the muzzle, so the reticle sits on the line of fire.
      const at = this.view.toScreen(
        p.prevX + (p.x - p.prevX) * alpha + aim.x * reach - aim.y * playerData.muzzleSide,
        p.prevY + (p.y - p.prevY) * alpha + aim.y * reach + aim.x * playerData.muzzleSide);
      image.setPosition(at.x, at.y);
    });
  }

  private drawPlayers(): void {
    const { world } = this;
    const blink = Math.floor(this.time_ * 2) % 2 === 0;
    this.playerText.forEach((t, i) => {
      const p = world.players[i];
      if (!p) {
        t.setText(blink ? 'P2 PRESS START TO JOIN' : '').setTint(COLOR.dim);
        return;
      }
      t.setTint(COLOR.white);
      if (p.state === 'out') {
        t.setText(world.continuesLeft > 0 ? (blink ? `P${i + 1} PRESS START` : '') : `P${i + 1} OUT`);
        return;
      }
      t.setText(`P${i + 1}  LIVES ${Math.max(0, p.lives)}\nCHARGES ${p.charges}`);
      const right = i === 1;
      for (let a = 0; a < playerData.armor; a++) {
        const x = right ? VIEW_W - 8 - (a + 1) * 14 + 2 : 8 + a * 14;
        this.bars.fillStyle(COLOR.ink, 0.8).fillRect(x - 1, 28, 14, 7);
        this.bars.fillStyle(a < p.armor ? (p.armor === 1 ? COLOR.red : COLOR.teal) : 0x26343d).fillRect(x, 29, 12, 5);
      }
    });
  }

  private drawScore(): void {
    const { score } = this.world;
    this.score.setText(String(score.value).padStart(6, '0'));
    const show = score.multiplier > 1 && !this.world.superWeapon && !this.world.challenges.active;
    this.chain.setText(show ? `X${score.multiplier}  CHAIN ${score.chain}` : '');
    if (show) this.bar(VIEW_W / 2 - 30, 35, 60, score.chainTicksLeft / scoring.chainTicks, COLOR.orange, 2);
  }

  private drawSlots(): void {
    if (this.world.metal) return;
    const { modules } = this.world;
    MODULE_IDS.forEach((id, i) => {
      const x = SLOT_X + i * SLOT_GAP;
      const held = modules.has(id);
      this.bars.fillStyle(COLOR.ink, 0.6).fillRect(x - 12, SLOT_Y - 13, 24, 24);
      this.bars.lineStyle(1, held ? COLOR.orange : 0x3d4e58).strokeRect(x - 11.5, SLOT_Y - 12.5, 23, 23);
      const image = this.slots.get(id)!;
      if (held) image.clearTint().setAlpha(1);
      else image.setTintFill(0x26343d).setAlpha(0.9);
    });
  }

  private drawSuperWeapon(): void {
    const { superWeapon, sequence } = this.world;
    const on = Boolean(superWeapon && !sequence);
    this.countdown.setVisible(on);
    if (!superWeapon || !on) return;
    const seconds = Math.ceil(superWeapon.ticksLeft / 60);
    const urgent = seconds <= 5 && (settings.reducedEffects || Math.floor(this.time_ * 5) % 2 === 0);
    this.countdown.setText(String(seconds)).setTint(urgent ? 0xff8a70 : 0xffffff);
    this.bar(VIEW_W / 2 - 80, 82, 160, superWeapon.ticksLeft / modulesData.superWeaponTicks, COLOR.orange, 5);
  }

  private drawChallenge(): void {
    const c = this.world.challenges;
    const on = Boolean(c.active) && !this.world.superWeapon;
    this.banner.setVisible(on);
    this.bannerSub.setVisible(on);
    if (!c.active || !on) return;
    this.banner.setText(c.title);
    this.bar(VIEW_W / 2 - 60, 63, 120, c.timeLeft, c.ticksLeft < 180 ? COLOR.red : COLOR.teal, 4);
    const { text: line, urgent } = c.status;
    this.bannerSub.setText(line).setTint(urgent ? COLOR.red : COLOR.white);
  }

  private drawBoss(): void {
    const { boss } = this.world;
    const on = Boolean(boss?.fighting);
    this.bossName.setVisible(on);
    if (!boss || !on) return;
    this.bossName.setY(VIEW_H - 24).setText(boss.stats.name.toUpperCase());
    this.bar(VIEW_W / 2 - 130, VIEW_H - 13, 260, boss.hp / boss.maxHp, boss.enraged ? COLOR.red : COLOR.orange, 6);
  }

  /** Seconds left on dropped modules. */
  private drawTimers(): void {
    let used = 0;
    const { items, count } = this.world.pickups;
    for (let i = 0; i < count && used < this.timers.length; i++) {
      const item = items[i]!;
      if (!isModule(item.kind) || !Number.isFinite(item.ticksLeft)) continue;
      const at = this.view.toScreen(item.x, item.y);
      this.timers[used++]!.setVisible(true).setText(String(Math.ceil(item.ticksLeft / 60))).setPosition(at.x, at.y - 24 + LIFT);
    }
    for (; used < this.timers.length; used++) this.timers[used]!.setVisible(false);
  }

  private drawArrow(dt: number): void {
    const { world } = this;
    const waiting = world.camY === this.lastCamY && world.status === 'playing' && !world.challenges.active && !world.boss
      && !world.sequence && !world.enemies.items.some((e, i) => i < world.enemies.count && !FIXTURES.has(e.kind) && e.y < world.camY + VIEW_H + 20);
    this.lastCamY = world.camY;
    this.idle = waiting ? this.idle + dt : 0;
    this.arrow.setVisible(this.idle > IDLE_SECONDS && Math.floor(this.time_ * 3) % 2 === 0);
  }

  private drawCenter(): void {
    const { world } = this;
    let [title, sub] = ['', ''];
    if (world.status === 'continue') {
      title = `CONTINUE ${Math.min(9, Math.floor(world.continueTicksLeft / 60))}`;
      sub = `PRESS START   ${world.continuesLeft} LEFT`;
    } else if (world.status === 'gameover') title = 'GAME OVER';
    else if (world.status === 'cleared') title = 'SHAFT CLEAR';
    this.big.setText(title);
    this.bigSub.setText(sub);
  }

  private bar(x: number, y: number, width: number, fill: number, color: number, height: number): void {
    this.bars.fillStyle(COLOR.ink, 0.85).fillRect(x - 1, y - 1, width + 2, height + 2);
    this.bars.fillStyle(0x26343d).fillRect(x, y, width, height);
    this.bars.fillStyle(color).fillRect(x, y, Math.round(width * Math.max(0, Math.min(1, fill))), height);
  }
}
