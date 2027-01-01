import enemyData from '../data/enemies.json';
import metalData from '../data/metal.json';
import modulesData from '../data/modules.json';
import playerData from '../data/player.json';
import scenery from '../data/scenery.json';
import scoring from '../data/scoring.json';
import weapons from '../data/weapons.json';
import type { Boss } from './bosses';
import { Challenges } from './challenges';
import { TICK_RATE, TICK_SECONDS } from './constants';
import { applyDamage, blastDamage, hitPlayer } from './damage';
import { DIR_ANGLES, DIR_VECTORS, wrapDir } from './directions';
import { BEHAVIORS, createEnemy, enemyRadius, isUnderground, resetEnemy, stepEnemy, touchHurts } from './enemies';
import type { DamageSource } from './enemies/behavior';
import { ENTITIES, Level, TILE, type LevelData, type LevelPlan } from './level';
import { planLevel } from './plan';
import { distanceToBeam } from './beams';
import beamData from '../data/beams.json';
import { BOSSES } from './bosses';
import { MODULE_IDS, ModuleSet, type ModuleId } from './modules';
import { Pool } from './pool';
import { createRng } from './rng';
import { Score, clearBonus, type ClearBonus } from './scoring';
import { SuperWeaponSequence } from './sequence';
import {
  IDLE_INPUT, type Beam, type Bullet, type Charge, type Enemy, type EnemyBullet, type EnemyKind, type Lob, type Moving,
  type Pickup, type PickupKind, type Player, type PlayerInput, type SimEvent,
} from './types';

export const VIEW_W = 640;
export const VIEW_H = 360;
export const PLAYER_RADIUS = playerData.radius;
export const PLAYER_HURT_RADIUS = playerData.hurtRadius;
const LEAD_OFFSET = 205;
const REAR_MARGIN = 22;
const CAMERA_MAX_STEP = 3.5;
const PICKUP_RADIUS = 22;
const ENEMY_BULLET_RADIUS = 4;

/** Metal: unlimited HEAVY METAL without its shield, one life, and a much angrier mine. */
export type Mode = 'normal' | 'metal';
export type WorldStatus = 'playing' | 'continue' | 'gameover' | 'cleared';

export interface SuperWeapon {
  owner: number;
  ticksLeft: number;
  bossDamage: number;
}

/** What a team takes down to the next shaft. */
export interface Carry {
  score: number;
  continuesLeft: number;
  modules: ModuleId[];
  players: { lives: number; charges: number; weapon: Player['weapon']; out: boolean }[];
}

const point = () => ({ x: 0, y: 0, prevX: 0, prevY: 0 });

/** All game rules. Knows nothing about Phaser, sound or the clock. */
export class World {
  tick = 0;
  status: WorldStatus = 'playing';
  readonly level: Level;
  readonly players: Player[] = [];
  readonly bullets = new Pool<Bullet>(160, () => ({
    ...point(), kind: 'rivetGun', owner: 0, vx: 0, vy: 0, dir: 0, ticksLeft: 0, radius: 0, damage: 0,
    pierce: false, hitIds: [],
  }));
  readonly enemyBullets = new Pool<EnemyBullet>(320, () => ({ ...point(), vx: 0, vy: 0, radius: ENEMY_BULLET_RADIUS, age: 0 }));
  readonly enemies = new Pool<Enemy>(64, createEnemy);
  readonly charges = new Pool<Charge>(12, () => ({ ...point(), vx: 0, vy: 0, fuse: 0 }));
  readonly lobs = new Pool<Lob>(24, () => ({ ...point(), fromX: 0, fromY: 0, toX: 0, toY: 0, age: 0, ticks: 1, radius: 0, rock: false }));
  /** Every beam shining this tick. */
  readonly beams: Beam[] = [];
  readonly pickups = new Pool<Pickup & { homing: boolean }>(48, () => ({
    x: 0, y: 0, kind: 'charges', ticksLeft: 0, age: 0, homing: false,
  }));
  readonly modules = new ModuleSet();
  readonly score = new Score();
  readonly challenges = new Challenges();
  readonly challengePoints = scoring.challengePoints;
  sequence: SuperWeaponSequence | null = null;
  superWeapon: SuperWeapon | null = null;
  boss: Boss | null = null;
  bonus: ClearBonus | null = null;
  camY: number;
  prevCamY: number;
  readonly metal: boolean;
  continuesLeft: number;
  continueTicksLeft = 0;
  /** How well the lamps burn, 0..1. A snuffer in reach turns them down. */
  lamp = 1;
  /** Raised each tick by every snuffer that is smothering the lamps. */
  snuffed = false;
  /** The last gunshot: what things that hunt by sound go for. */
  noise: { x: number; y: number; player: number; tick: number } | null = null;
  /** Set from the announcer clip, so METAL lands on its word. */
  secondBeatTicks = 44;
  /** Debug only. */
  godMode = false;
  /** Art test room: hold the view where it is. */
  cameraLocked = false;
  /** Read by the renderer and audio, which then empty it. */
  readonly events: SimEvent[] = [];

  readonly plan: LevelPlan;
  private readonly rng: () => number;
  private nextEnemyId = 1;
  private blockedTicks = 0;
  private readonly secondaryHeld: boolean[] = [];
  private readonly spawns: { kind: EnemyKind; x: number; y: number }[] = [];
  private readonly waves: LevelData['waves'];

  constructor(data: LevelData, playerCount = 1, seed = 1, mode: Mode = 'normal', carry?: Carry) {
    this.metal = mode === 'metal';
    this.continuesLeft = this.metal ? metalData.continues : playerData.continues;
    this.rng = createRng(seed);
    this.level = new Level(data);
    this.plan = planLevel(data);
    this.camY = this.prevCamY = this.level.height - VIEW_H;
    // Every wave comes back a few rows later, first from the other side.
    const echoes = this.metal ? metalData.echoRows.flatMap((after, i) =>
      data.waves.map((w) => ({ ...w, row: w.row + after, cols: i % 2 ? w.cols : w.cols.map((c) => this.level.cols - 1 - c) }))) : [];
    this.waves = [...data.waves, ...echoes].sort((a, b) => a.row - b.row);
    for (const p of this.level.placements) {
      const entity = ENTITIES[p.char]!;
      if ('enemy' in entity) this.spawns.push({ kind: entity.enemy, x: p.x, y: p.y });
      else if ('pad' in entity) this.challenges.addPad(this.plan.pads[p.char]!, p.x, p.y);
      // Nobody needs a smaller gun in metal mode.
      else if (!this.metal || !(entity.pickup in weapons)) this.dropPickup(entity.pickup, p.x, p.y);
    }
    this.spawns.sort((a, b) => b.y - a.y);
    for (let i = 0; i < (carry?.players.length ?? playerCount); i++) this.addPlayer();
    if (carry) this.unpack(carry);
  }

  /** What the team keeps when it rides down to the next shaft. */
  pack(): Carry {
    return {
      score: this.score.value, continuesLeft: this.continuesLeft, modules: MODULE_IDS.filter((id) => this.modules.has(id)),
      players: this.players.map((p) => ({ lives: p.lives, charges: p.charges, weapon: p.weapon, out: p.state === 'out' })),
    };
  }

  private unpack(carry: Carry): void {
    this.score.value = carry.score;
    this.continuesLeft = carry.continuesLeft;
    for (const id of carry.modules) this.modules.add(id);
    carry.players.forEach((saved, i) => {
      const p = this.players[i]!;
      p.charges = Math.max(saved.charges, playerData.chargeStock);
      p.weapon = saved.weapon;
      p.lives = saved.lives;
      if (!saved.out) return;
      // The lift brings a fallen partner back with one life, except where one life is the point.
      if (this.metal) p.state = 'out';
      else p.lives = 1;
    });
  }

  random(): number {
    return this.rng();
  }

  // ---- Players -------------------------------------------------------------

  addPlayer(): Player | null {
    if (this.players.length >= 2 || this.status !== 'playing' || this.boss?.beaten) return null;
    const id = this.players.length;
    const p: Player = {
      ...point(), id, state: 'active', vx: 0, vy: 0, aim: 6, cooldown: 0, weapon: 'rivetGun',
      lives: this.metal ? metalData.lives : playerData.lives, armor: playerData.armor, invulnerable: 0, respawnTimer: 0,
      charges: playerData.chargeStock, chargeCooldown: 0, chargeRestock: 0, hits: 0, inWater: false,
    };
    this.players.push(p);
    this.placePlayer(p);
    return p;
  }

  nearestPlayer(x: number, y: number): Player | null {
    let best: Player | null = null;
    let bestDistance = Infinity;
    for (const p of this.players) {
      const d = Math.hypot(p.x - x, p.y - y);
      if (p.state === 'active' && d < bestDistance) [best, bestDistance] = [p, d];
    }
    return best;
  }

  /** Who a machine goes for. */
  targetFor(e: Enemy): { x: number; y: number; radius?: number } | null {
    const { decoy } = this.challenges;
    if (decoy && e.challenge) return decoy;
    return this.nearestPlayer(e.x, e.y);
  }

  /** Uses one continue to bring back every player who is out. */
  continueGame(): boolean {
    if (this.status !== 'continue') return false;
    this.continuesLeft--;
    this.score.payForContinue();
    this.status = 'playing';
    for (const p of this.players) this.revive(p);
    this.events.push({ type: 'continued' });
    return true;
  }

  /** Co-op: an out player spends a shared continue while their partner fights on. */
  rejoin(id: number): boolean {
    const p = this.players[id];
    if (this.status !== 'playing' || this.boss?.beaten || p?.state !== 'out' || this.continuesLeft <= 0) return false;
    this.continuesLeft--;
    this.score.payForContinue();
    this.revive(p);
    this.events.push({ type: 'continued' });
    return true;
  }

  private revive(p: Player): void {
    p.lives = this.metal ? metalData.lives : playerData.lives;
    this.placePlayer(p);
  }

  private placePlayer(p: Player): void {
    const partner = this.players.find((o) => o !== p && o.state === 'active');
    const wantX = partner ? partner.x + (partner.x > VIEW_W / 2 ? -48 : 48) : VIEW_W / 2;
    const wantY = partner ? partner.y : this.camY + 285;
    const spot = this.freeSpotNear(wantX, wantY);
    p.x = p.prevX = spot.x;
    p.y = p.prevY = spot.y;
    p.vx = p.vy = 0;
    p.state = 'active';
    p.armor = playerData.armor;
    p.weapon = 'rivetGun';
    p.charges = Math.max(p.charges, playerData.chargeStock);
    p.invulnerable = playerData.respawnInvulnerableTicks;
    p.cooldown = 0;
    this.events.push({ type: 'playerSpawned', x: p.x, y: p.y, player: p.id });
  }

  /** Nearest on-screen tile center that is open floor, and not sealed in. */
  private freeSpotNear(x: number, y: number): { x: number; y: number } {
    let best = { x, y: Math.min(this.camY + VIEW_H - 24, Math.max(this.camY + 24, y)) };
    let bestDistance = Infinity;
    const firstRow = Math.ceil(this.camY / TILE);
    for (let r = firstRow; r < firstRow + 11; r++) {
      for (let c = 0; c < this.level.cols; c++) {
        const cx = (c + 0.5) * TILE;
        const cy = (r + 0.5) * TILE;
        if (!this.level.safeAt(c, r) || !this.level.connected(c, r) || cy > this.camY + VIEW_H - 16) continue;
        const d = Math.hypot(cx - x, cy - y);
        if (d < bestDistance) [best, bestDistance] = [{ x: cx, y: cy }, d];
      }
    }
    return best;
  }

  /**
   * Well-spaced floor in view that can be walked to from a point. Relaxes the
   * spacing if the room is cramped, so it nearly always returns every spot.
   */
  openSpots(from: { x: number; y: number }, count: number, spacing: number, away = 60): { x: number; y: number }[] {
    const top = Math.ceil((this.camY + 24) / TILE);
    const bottom = Math.floor((this.camY + VIEW_H - 24) / TILE) - 1;
    const { cols } = this.level;
    // Clamped, because a pad can be stepped on at the very edge of the view.
    const start = Math.max(top, Math.min(bottom, Math.floor(from.y / TILE))) * cols + Math.floor(from.x / TILE);
    const queue = [start];
    const seen = new Set(queue);
    for (const at of queue) {
      const [c, r] = [at % cols, Math.floor(at / cols)];
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const next = (r + dr) * cols + c + dc;
        if (r + dr < top || r + dr > bottom || seen.has(next) || !this.level.safeAt(c + dc, r + dr)) continue;
        seen.add(next);
        queue.push(next);
      }
    }
    const open = queue.map((at) => ({ x: ((at % cols) + 0.5) * TILE, y: (Math.floor(at / cols) + 0.5) * TILE }))
      .filter((s) => Math.hypot(s.x - from.x, s.y - from.y) > away && !this.cartNear(s.x, s.y));
    const spots: { x: number; y: number }[] = [];
    for (let gap = spacing; spots.length < count && gap > 20; gap -= 20) {
      for (let tries = 0; spots.length < count && tries < 200 && open.length > 0; tries++) {
        const s = open[Math.floor(this.rng() * open.length)]!;
        if (spots.every((o) => Math.hypot(o.x - s.x, o.y - s.y) > gap)) spots.push(s);
      }
    }
    return spots;
  }

  /** Carts are solid, so nothing a player has to stand on may go under one. */
  private cartNear(x: number, y: number): boolean {
    return this.enemies.items.some((e, i) => i < this.enemies.count && e.kind === 'powder' && Math.hypot(e.x - x, e.y - y) < 44);
  }

  /** X position of the open column nearest to x, at height y. */
  freeColumnNear(x: number, y: number): number {
    const row = Math.floor(y / TILE);
    const start = Math.max(0, Math.min(this.level.cols - 1, Math.floor(x / TILE)));
    for (let d = 0; d < this.level.cols; d++) {
      for (const c of [start - d, start + d]) {
        if (!this.level.solidAt(c, row) && !this.level.solidAt(c, row + 1)) return (c + 0.5) * TILE;
      }
    }
    return x;
  }

  // ---- Main loop -----------------------------------------------------------

  step(inputs: readonly (PlayerInput | null)[]): void {
    if (this.sequence) {
      this.settle();
      if (this.sequence.step(this.events)) this.endSequence();
      return;
    }
    if (this.status === 'continue') {
      this.settle();
      if (--this.continueTicksLeft <= 0) this.endGame();
      return;
    }
    if (this.status !== 'playing') {
      this.settle();
      return;
    }

    this.tick++;
    this.score.tick();
    if (this.superWeapon && --this.superWeapon.ticksLeft <= 0) {
      this.endSuperWeapon(this.superWeapon);
    }
    this.players.forEach((p, i) => this.stepPlayer(p, inputs[i] ?? IDLE_INPUT));
    this.stepCamera();
    this.stepSpawns();
    this.stepBullets();
    this.stepCharges();
    this.snuffed = false;
    this.beams.length = 0;
    // A blast can remove several machines at once, so the index may run past the end.
    for (let i = this.enemies.count - 1; i >= 0; i--) if (i < this.enemies.count) this.stepEnemyAt(i);
    const lamp = this.snuffed ? playerData.lamp.snuffed : 1;
    this.lamp += Math.max(-playerData.lamp.fade, Math.min(playerData.lamp.fade, lamp - this.lamp));
    this.boss?.step(this);
    // Clearing the level ends the tick, so nothing can overturn the win.
    if (this.status !== 'playing') return;
    this.stepEnemyBullets();
    this.stepLobs();
    this.touchPlayers();
    this.challenges.step(this);
    this.stepBeams();
    this.stepPickups();
  }

  /** While frozen, previous and current positions must match or sprites jitter. */
  private settle(): void {
    const still = (m: Moving) => {
      m.prevX = m.x;
      m.prevY = m.y;
    };
    this.players.forEach(still);
    for (const pool of [this.bullets, this.enemyBullets, this.enemies, this.charges, this.lobs]) {
      for (let i = 0; i < pool.count; i++) still(pool.items[i]!);
    }
    this.boss?.settle();
    this.prevCamY = this.camY;
  }

  inView(x: number, y: number, margin: number): boolean {
    return x > -margin && x < VIEW_W + margin && y > this.camY - margin && y < this.camY + VIEW_H + margin;
  }

  /** Whether a player's lamp falls on a point. */
  inLamplight(x: number, y: number): boolean {
    const { near, reach, halfAngle } = playerData.lamp;
    return this.players.some((p) => {
      if (p.state !== 'active') return false;
      const d = Math.hypot(x - p.x, y - p.y);
      if (d < near) return true;
      const off = Math.atan2(y - p.y, x - p.x) - DIR_ANGLES[p.aim]!;
      return d < reach * this.lamp && Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < halfAngle && this.level.clearLine(p.x, p.y, x, y);
    });
  }

  /** Rows scrolled since the start. */
  get progressRows(): number {
    return (this.level.height - VIEW_H - this.camY) / TILE;
  }

  private stepCamera(): void {
    this.prevCamY = this.camY;
    if (this.cameraLocked || this.challenges.active || this.boss) return;
    const active = this.players.filter((p) => p.state === 'active');
    if (active.length === 0) return;
    const lead = Math.min(...active.map((p) => p.y));
    const rear = Math.max(...active.map((p) => p.y));
    // The leader pulls the view up, but never far enough to push a partner off it.
    const target = Math.max(0, lead - LEAD_OFFSET, rear - (VIEW_H - REAR_MARGIN));
    this.pullStragglers(active, lead, rear);
    if (target < this.camY) this.camY = Math.max(target, this.camY - CAMERA_MAX_STEP);
    // A few pixels short is close enough to open the arena.
    if (this.camY < 8) this.summonBoss();
  }

  /** Co-op: if one player holds the view back for too long, bring them to their partner. */
  private pullStragglers(active: Player[], lead: number, rear: number): void {
    const blocked = active.length > 1 && lead - this.camY < 60 && rear - this.camY > VIEW_H - 60;
    this.blockedTicks = blocked ? this.blockedTicks + 1 : 0;
    if (this.blockedTicks < playerData.partnerPullTicks) return;
    this.blockedTicks = 0;
    const straggler = active.find((p) => p.y === rear)!;
    const leader = active.find((p) => p !== straggler)!;
    const spot = this.freeSpotNear(leader.x + (leader.x > VIEW_W / 2 ? -48 : 48), leader.y + 24);
    straggler.x = straggler.prevX = spot.x;
    straggler.y = straggler.prevY = spot.y;
    straggler.invulnerable = Math.max(straggler.invulnerable, playerData.hurtInvulnerableTicks);
    this.events.push({ type: 'partnerPulled', player: straggler.id }, { type: 'playerSpawned', x: spot.x, y: spot.y, player: straggler.id });
  }

  private summonBoss(): void {
    if (this.boss) return;
    this.boss = BOSSES[this.plan.boss](this.metal ? metalData.bossHpScale : 1);
    this.events.push({ type: 'bossArrived' });
  }

  private stepSpawns(): void {
    while (this.spawns[0] && this.spawns[0].y > this.camY - 24) {
      const s = this.spawns.shift()!;
      this.spawnEnemy(s.kind, s.x, s.y, false);
    }
    // Hold waves during a challenge so its rules stay fair.
    while (!this.challenges.active && this.waves[0] && this.waves[0].row <= this.progressRows) {
      const wave = this.waves.shift()!;
      for (const col of wave.cols) {
        // Some things wait until you have gone past.
        const y = wave.behind ? this.camY + VIEW_H + 18 : wave.kind === 'drill' ? this.camY + 60 : this.camY - 18;
        const x = this.freeColumnNear((col + 0.5) * TILE, y);
        for (let i = 0; i < (wave.pack ?? 1); i++) this.spawnEnemy(wave.kind as EnemyKind, x + (i % 2 ? 9 : -9) * Math.min(1, i), y - i * 7, false);
        if (wave.behind) this.events.push({ type: 'lurkerStir', x, y: this.camY + VIEW_H });
      }
    }
  }

  /** The machine with this id, if it is still in play. */
  enemyById(id: number): Enemy | null {
    for (let i = 0; i < this.enemies.count; i++) if (this.enemies.items[i]!.id === id) return this.enemies.items[i]!;
    return null;
  }

  spawnEnemy(kind: EnemyKind, x: number, y: number, challenge: boolean): Enemy | null {
    const e = this.enemies.spawn();
    if (!e) return null;
    resetEnemy(e, this.nextEnemyId++, kind, x, y, this);
    e.challenge = challenge;
    return e;
  }

  removeChallengeEnemies(): void {
    for (let i = this.enemies.count - 1; i >= 0; i--) {
      if (this.enemies.items[i]!.challenge) this.enemies.release(i);
    }
  }

  // ---- Player actions ------------------------------------------------------

  /** Whether this player's gun is the HEAVY METAL right now. */
  wields(p: Player): boolean {
    return this.metal || this.superWeapon?.owner === p.id;
  }

  isShielded(p: Player): boolean {
    return this.godMode || this.superWeapon?.owner === p.id || Boolean(this.boss?.beaten);
  }

  private stepPlayer(p: Player, input: PlayerInput): void {
    p.prevX = p.x;
    p.prevY = p.y;
    if (p.state === 'dead' && --p.respawnTimer <= 0) this.placePlayer(p);
    if (p.state !== 'active') return;
    if (p.invulnerable > 0) p.invulnerable--;
    this.movePlayer(p, input);
    // Slag can kill mid-step.
    if (p.state !== 'active') return;

    if (input.aim !== null) p.aim = input.aim;
    p.aim = wrapDir(p.aim + input.rotate);
    if (p.cooldown > 0) p.cooldown--;
    if (input.fire && p.cooldown === 0) this.fire(p);

    if (p.chargeCooldown > 0) p.chargeCooldown--;
    if (input.secondary && !this.secondaryHeld[p.id] && p.chargeCooldown === 0 && p.charges > 0) this.throwCharge(p);
    this.secondaryHeld[p.id] = input.secondary;
    const restock = this.modules.chargeRestockTicks;
    if (restock > 0 && p.charges < playerData.chargeMax && ++p.chargeRestock >= restock) {
      p.chargeRestock = 0;
      p.charges++;
    }
  }

  private movePlayer(p: Player, input: PlayerInput): void {
    const wet = this.level.tileAtPoint(p.x, p.y + 6) === '~';
    if (wet !== p.inWater) {
      p.inWater = wet;
      this.events.push({ type: 'splash', x: p.x, y: p.y + 8, big: true });
    }
    const speed = playerData.speed * this.modules.speedScale * (wet ? playerData.waterSpeedScale : 1);
    const scale = speed / Math.max(1, Math.hypot(input.moveX, input.moveY));
    const maxChange = playerData.acceleration * TICK_SECONDS;
    const dvx = input.moveX * scale - p.vx;
    const dvy = input.moveY * scale - p.vy;
    const change = Math.hypot(dvx, dvy);
    const k = change > maxChange ? maxChange / change : 1;
    p.vx += dvx * k;
    p.vy += dvy * k;

    const r = playerData.radius;
    p.x += p.vx * TICK_SECONDS;
    p.y += p.vy * TICK_SECONDS;
    const push = this.level.ruleAtPoint(p.x, p.y + 6).push;
    if (push) {
      p.x += push[0] * playerData.beltSpeed * TICK_SECONDS;
      p.y += push[1] * playerData.beltSpeed * TICK_SECONDS;
    }
    this.pushFromCarts(p);
    this.level.resolveCircle(p, r);
    this.boss?.fighting && this.pushFromBoss(p);
    p.x = Math.min(VIEW_W - r, Math.max(r, p.x));
    p.y = Math.min(this.camY + VIEW_H - r, Math.max(this.camY + r, p.y));

    if (this.level.ruleAtPoint(p.x, p.y + 6).burns) this.hurtPlayer(p);

    if (wet && Math.hypot(p.vx, p.vy) > 30 && (this.tick + p.id * 7) % 14 === 0) {
      this.events.push({ type: 'splash', x: p.x, y: p.y + 10, big: false });
    }
  }

  /** Powder carts are solid: they shove a player aside but don't hurt until they blow. */
  private pushFromCarts(p: Player): void {
    for (let i = 0; i < this.enemies.count; i++) {
      const e = this.enemies.items[i]!;
      if (e.kind !== 'powder') continue;
      const reach = playerData.radius + enemyRadius('powder') - 4;
      const d = Math.hypot(p.x - e.x, p.y - e.y);
      if (d >= reach) continue;
      p.x += (d > 0 ? (p.x - e.x) / d : 0) * (reach - d);
      p.y += (d > 0 ? (p.y - e.y) / d : 1) * (reach - d);
    }
  }

  private pushFromBoss(p: Player): void {
    const boss = this.boss!;
    if (!boss.overlaps(p.x, p.y, playerData.hurtRadius)) return;
    const from = boss.centerNear(p.x, p.y);
    // Contact damage lands in touchPlayers; this only stops walking through it.
    p.x += p.x < from.x ? -4 : 4;
  }

  private fire(p: Player): void {
    const kind = this.wields(p) ? 'heavyMetal' : p.weapon;
    const weapon = weapons[kind];
    p.cooldown = Math.max(1, Math.round(weapon.fireIntervalTicks * this.modules.fireIntervalScale));
    const dir = DIR_VECTORS[p.aim]!;
    let x = p.x + dir.x * playerData.muzzleForward - dir.y * playerData.muzzleSide;
    let y = p.y + dir.y * playerData.muzzleForward + dir.x * playerData.muzzleSide;
    // With the muzzle inside a wall, fire from the body so the wall takes the hit.
    if (this.level.solidAtPoint(x, y)) {
      x = p.x + dir.x * 8;
      y = p.y + dir.y * 8;
    }
    this.events.push({ type: 'shot', x, y, dir: p.aim, kind, player: p.id });
    this.noise = { x: p.x, y: p.y, player: p.id, tick: this.tick };
    for (const offset of weapon.angles) {
      const b = this.bullets.spawn();
      if (!b) return;
      const spread = (this.rng() * 2 - 1) * weapon.spreadDegrees;
      const angle = DIR_ANGLES[p.aim]! + ((offset + spread) * Math.PI) / 180;
      b.kind = kind;
      b.owner = p.id;
      b.x = b.prevX = x;
      b.y = b.prevY = y;
      b.vx = Math.cos(angle) * weapon.bulletSpeed;
      b.vy = Math.sin(angle) * weapon.bulletSpeed;
      b.dir = p.aim;
      b.ticksLeft = Math.round((weapon.range * this.modules.rangeScale) / weapon.bulletSpeed / TICK_SECONDS);
      b.radius = weapon.bulletRadius;
      b.damage = weapon.damage;
      b.pierce = weapon.pierce;
      b.hitIds.length = 0;
    }
  }

  private throwCharge(p: Player): void {
    const c = this.charges.spawn();
    if (!c) return;
    const cfg = weapons.depthCharge;
    const dir = DIR_VECTORS[p.aim]!;
    p.charges--;
    p.chargeRestock = 0;
    p.chargeCooldown = cfg.cooldownTicks;
    c.x = c.prevX = p.x + dir.x * 10;
    c.y = c.prevY = p.y + dir.y * 10;
    c.vx = dir.x * cfg.throwSpeed;
    c.vy = dir.y * cfg.throwSpeed;
    c.fuse = cfg.fuseTicks;
    this.events.push({ type: 'chargeThrown', x: c.x, y: c.y });
  }

  // ---- Projectiles ---------------------------------------------------------

  private stepBullets(): void {
    for (let i = this.bullets.count - 1; i >= 0; i--) {
      const b = this.bullets.items[i]!;
      b.prevX = b.x;
      b.prevY = b.y;
      b.x += b.vx * TICK_SECONDS;
      b.y += b.vy * TICK_SECONDS;
      const spent = this.bulletHitsScenery(b) || this.bulletHitsEnemies(b);
      if (b.kind === 'heavyMetal') this.cancelBulletsNear(b.x, b.y, b.radius + 6);
      if (spent || --b.ticksLeft <= 0 || !this.inView(b.x, b.y, 24)) this.bullets.release(i);
    }
  }

  private bulletHitsScenery(b: Bullet): boolean {
    const superWeapon = b.kind === 'heavyMetal';
    if (superWeapon) this.damageTilesNear(b.x, b.y, b.radius + 8, b.damage);
    const col = Math.floor(b.x / TILE);
    const row = Math.floor(b.y / TILE);
    if (!this.level.solidAt(col, row)) return false;
    if (!superWeapon) this.damageTile(col, row, b.damage, false);
    this.events.push({ type: 'bulletHitWall', x: b.prevX, y: b.prevY, dir: b.dir, kind: b.kind });
    return true;
  }

  private bulletHitsEnemies(b: Bullet): boolean {
    for (let i = this.enemies.count - 1; i >= 0; i--) {
      const e = this.enemies.items[i]!;
      if (isUnderground(e) || !this.inView(e.x, e.y, 4) || b.hitIds.includes(e.id)) continue;
      if (Math.hypot(e.x - b.x, e.y - b.y) > enemyRadius(e.kind) + b.radius) continue;
      if (b.kind !== 'heavyMetal' && BEHAVIORS[e.kind].blocks?.(e, b.prevX, b.prevY)) {
        if (BEHAVIORS[e.kind].reflects?.(e)) {
          // Back the way it came, slower, and in the color of every other enemy shot.
          this.shootEnemyBullet(b.prevX, b.prevY, Math.atan2(-b.vy, -b.vx), enemyData.mirror.bulletSpeed);
          this.events.push({ type: 'shotReflected', x: b.x, y: b.y });
        } else this.events.push({ type: 'shotBlocked', x: b.x, y: b.y, dir: b.dir });
        return true;
      }
      this.hurtEnemy(i, b.damage, b.kind === 'heavyMetal' ? 'superWeapon' : 'shot');
      if (!b.pierce || BEHAVIORS[e.kind].solid) return true;
      b.hitIds.push(e.id);
    }
    const boss = this.boss;
    if (boss?.fighting && !b.hitIds.includes(0) && boss.overlaps(b.x, b.y, b.radius)) {
      const glanced = b.kind !== 'heavyMetal' && boss.armored;
      boss.hit(b.damage, b.kind === 'heavyMetal' ? 'superWeapon' : 'shot', this);
      this.events.push(glanced ? { type: 'shotBlocked', x: b.x, y: b.y, dir: b.dir } : { type: 'enemyHit', x: b.x, y: b.y });
      if (!b.pierce) return true;
      b.hitIds.push(0);
    }
    return false;
  }

  private hurtEnemy(index: number, damage: number, source: DamageSource): void {
    const e = this.enemies.items[index]!;
    const rules = BEHAVIORS[e.kind];
    if (rules.immune) return;
    if (rules.onlyHurtBy && rules.onlyHurtBy !== source) {
      this.events.push({ type: 'shotBlocked', x: e.x, y: e.y, dir: 6 });
      return;
    }
    const { killed } = applyDamage(e, damage);
    e.flash = 3;
    if (!killed || rules.onDeath?.(e, this, source)) {
      this.events.push({ type: 'enemyHit', x: e.x, y: e.y });
      return;
    }
    this.removeEnemy(e, this.killPoints(e));
  }

  /** Retrying a challenge pays nothing for its machines, so failing one can't be farmed. */
  private killPoints(e: Enemy): number {
    return e.challenge && this.challenges.retrying ? 0 : this.score.kill(enemyData[e.kind].points);
  }

  private removeEnemy(e: Enemy, points: number): void {
    this.events.push({ type: 'enemyKilled', x: e.x, y: e.y, kind: e.kind, points });
    this.enemies.release(this.enemies.items.indexOf(e));
  }

  /** A machine blows itself up, hurting everyone near it. */
  detonate(e: Enemy, radius: number, damage: number, source: DamageSource): void {
    const { x, y } = e;
    // A mite that got this far beat the player, so it scores nothing.
    this.removeEnemy(e, source === 'mite' ? 0 : this.killPoints(e));
    this.explode(x, y, radius, damage, source);
    this.burnPlayers(x, y, radius);
  }

  /** Takes a machine out of play with no bang and no points. */
  dismiss(e: Enemy): void {
    this.enemies.release(this.enemies.items.indexOf(e));
  }

  /** Sets off anything that burns or blows within a radius, without hurting other machines. */
  ignite(x: number, y: number, radius: number): void {
    for (let i = 0; i < this.enemies.count; i++) {
      const e = this.enemies.items[i]!;
      if (e.kind === 'gas' && e.hp > 0 && Math.hypot(e.x - x, e.y - y) < radius + enemyRadius('gas')) this.hurtEnemy(i, e.hp, 'gas');
    }
  }

  /** Fire: hurts everyone inside it, a little at a time. */
  scorch(source: Enemy, radius: number, damage: number): void {
    const { x, y } = source;
    for (let i = this.enemies.count - 1; i >= 0; i--) {
      const e = this.enemies.items[i]!;
      if (e !== source && e.hp > 0 && Math.hypot(e.x - x, e.y - y) < radius + enemyRadius(e.kind)) this.hurtEnemy(i, damage, 'gas');
    }
    if (this.boss?.overlaps(x, y, radius)) this.boss.hit(damage, 'gas', this);
    this.burnPlayers(x, y, radius);
  }

  /** Hurts every player within a radius, and the lift if it is being held. */
  burnPlayers(x: number, y: number, radius: number): void {
    this.challenges.hurtDecoy(x, y, radius, this);
    for (const p of this.players) {
      if (p.state === 'active' && Math.hypot(p.x - x, p.y - y) < radius + playerData.hurtRadius) this.hurtPlayer(p);
    }
  }

  private stepCharges(): void {
    const cfg = weapons.depthCharge;
    for (let i = this.charges.count - 1; i >= 0; i--) {
      const c = this.charges.items[i]!;
      c.prevX = c.x;
      c.prevY = c.y;
      const nx = c.x + c.vx * TICK_SECONDS;
      const ny = c.y + c.vy * TICK_SECONDS;
      if (this.level.solidAtPoint(nx, ny)) c.vx = c.vy = 0;
      else [c.x, c.y] = [nx, ny];
      if (--c.fuse > 0) continue;
      this.charges.release(i);
      this.explode(c.x, c.y, cfg.blastRadius, cfg.damage, 'charge');
    }
  }

  private explode(x: number, y: number, radius: number, damage: number, source: DamageSource): void {
    this.events.push({ type: 'explosion', x, y, radius });
    for (let i = this.enemies.count - 1; i >= 0; i--) {
      const e = this.enemies.items[i]!;
      const d = Math.max(0, Math.hypot(e.x - x, e.y - y) - enemyRadius(e.kind));
      const amount = blastDamage(d, radius, damage);
      if (amount > 0) this.hurtEnemy(i, amount, source);
    }
    if (this.boss?.overlaps(x, y, radius)) this.boss.hit(damage, source, this);
    this.damageTilesNear(x, y, radius, damage);
    this.cancelBulletsNear(x, y, radius);
  }

  private damageTilesNear(x: number, y: number, radius: number, damage: number): void {
    for (let r = Math.floor((y - radius) / TILE); r <= Math.floor((y + radius) / TILE); r++) {
      for (let c = Math.floor((x - radius) / TILE); c <= Math.floor((x + radius) / TILE); c++) {
        const nx = Math.max(c * TILE, Math.min((c + 1) * TILE, x));
        const ny = Math.max(r * TILE, Math.min((r + 1) * TILE, y));
        if (Math.hypot(nx - x, ny - y) <= radius) this.damageTile(c, r, damage, true);
      }
    }
  }

  private damageTile(col: number, row: number, damage: number, heavy: boolean): void {
    const result = this.level.damageTile(col, row, damage, heavy);
    if (result === null) return;
    const x = (col + 0.5) * TILE;
    const y = (row + 0.5) * TILE;
    if (result === '') {
      this.events.push({ type: 'tileHit', x, y });
      return;
    }
    this.score.add(scoring.tilePoints);
    this.events.push({ type: 'tileBroken', x, y, tile: result });
    if (result === 'k') {
      const { charges, armor } = scenery.crateDrops;
      const roll = this.rng();
      if (roll < charges) this.dropPickup('charges', x, y);
      else if (roll < charges + armor) this.dropPickup('armor', x, y);
    }
  }

  shootEnemyBullet(x: number, y: number, angle: number, speed: number): void {
    const b = this.enemyBullets.spawn();
    if (!b) return;
    b.x = b.prevX = x;
    b.y = b.prevY = y;
    const v = speed * (this.metal ? metalData.enemyBulletSpeedScale : 1);
    b.vx = Math.cos(angle) * v;
    b.vy = Math.sin(angle) * v;
    b.age = 0;
  }

  /** Throws a molten shell at a spot. Harmless until it lands. */
  lob(x: number, y: number, toX: number, toY: number, ticks: number, radius: number, rock = false): void {
    const l = this.lobs.spawn();
    if (!l) return;
    const tx = Math.max(24, Math.min(VIEW_W - 24, toX));
    const ty = Math.max(this.camY + 16, Math.min(this.camY + VIEW_H - 16, toY));
    Object.assign(l, { x, y, prevX: x, prevY: y, fromX: x, fromY: y, toX: tx, toY: ty, age: 0, ticks, radius, rock } satisfies Lob);
    if (!rock) this.events.push({ type: 'lobLaunched', x, y });
  }

  private stepLobs(): void {
    for (let i = this.lobs.count - 1; i >= 0; i--) {
      const l = this.lobs.items[i]!;
      const k = ++l.age / l.ticks;
      l.prevX = l.x;
      l.prevY = l.y;
      l.x = l.fromX + (l.toX - l.fromX) * k;
      l.y = l.fromY + (l.toY - l.fromY) * k;
      if (k < 1) continue;
      this.lobs.release(i);
      this.events.push(l.rock ? { type: 'rockFell', x: l.x, y: l.y } : { type: 'lobLanded', x: l.x, y: l.y, radius: l.radius });
      this.burnPlayers(l.x, l.y, l.radius);
      if (l.rock) this.boss?.rockLanded(l.x, l.y, this);
    }
  }

  // ---- Beams ---------------------------------------------------------------

  /** Shines a beam from a point until it meets a wall, or the edge of the view. */
  shine(x: number, y: number, angle: number, beam: Pick<Beam, 'width' | 'warning' | 'hurtsPlayers' | 'hurtsMachines' | 'turned'>, length = 900): Beam {
    const [dx, dy] = [Math.cos(angle) * 8, Math.sin(angle) * 8];
    let [x2, y2] = [x, y];
    for (let gone = 0; gone < length && this.inView(x2, y2, 8) && (gone < 16 || !this.level.solidAtPoint(x2, y2)); gone += 8) [x2, y2] = [x2 + dx, y2 + dy];
    const made: Beam = { x, y, x2, y2, ...beam };
    this.beams.push(made);
    return made;
  }

  private stepBeams(): void {
    const { damage, damageGapTicks } = beamData;
    for (const b of this.beams) {
      if (b.warning) continue;
      if (b.hurtsPlayers) {
        for (const p of this.players) {
          // A few pixels kinder than it looks.
          if (p.state === 'active' && distanceToBeam(b, p.x, p.y) < b.width / 2 + playerData.hurtRadius - 3) this.hurtPlayer(p);
        }
      }
      if (!b.hurtsMachines || this.tick % damageGapTicks !== 0) continue;
      for (let i = this.enemies.count - 1; i >= 0; i--) {
        const e = this.enemies.items[i]!;
        if (e.hp > 0 && !isUnderground(e) && distanceToBeam(b, e.x, e.y) < b.width / 2 + enemyRadius(e.kind) - 2 && !BEHAVIORS[e.kind].beamProof) this.hurtEnemy(i, damage, 'beam');
      }
      if (this.boss?.fighting && this.beamReachesBoss(b)) this.boss.hit(damage, 'beam', this);
    }
  }

  private beamReachesBoss(b: Beam): boolean {
    const steps = Math.ceil(Math.hypot(b.x2 - b.x, b.y2 - b.y) / 14);
    for (let i = 0; i <= steps; i++) if (this.boss!.overlaps(b.x + ((b.x2 - b.x) * i) / steps, b.y + ((b.y2 - b.y) * i) / steps, b.width / 2)) return true;
    return false;
  }

  ring(x: number, y: number, count: number, speed: number, offset: number, distance: number): void {
    for (let i = 0; i < count; i++) {
      const a = offset + (i / count) * Math.PI * 2;
      this.shootEnemyBullet(x + Math.cos(a) * distance, y + Math.sin(a) * distance, a, speed);
    }
  }

  /** The boss is down: every other machine goes with it. */
  clearArena(): void {
    this.clearEnemyBullets(true);
    for (let i = this.enemies.count - 1; i >= 0; i--) {
      const e = this.enemies.items[i]!;
      this.events.push({ type: 'enemyKilled', x: e.x, y: e.y, kind: e.kind, points: 0 });
      this.enemies.release(i);
    }
  }

  clearEnemyBullets(effects: boolean): void {
    this.lobs.count = 0;
    for (let i = this.enemyBullets.count - 1; i >= 0; i--) {
      const b = this.enemyBullets.items[i]!;
      if (effects) this.events.push({ type: 'bulletCancelled', x: b.x, y: b.y });
      this.enemyBullets.release(i);
    }
  }

  private cancelBulletsNear(x: number, y: number, radius: number): void {
    for (let i = this.enemyBullets.count - 1; i >= 0; i--) {
      const b = this.enemyBullets.items[i]!;
      if (Math.hypot(b.x - x, b.y - y) > radius + b.radius) continue;
      this.events.push({ type: 'bulletCancelled', x: b.x, y: b.y });
      this.score.add(scoring.bulletPoints);
      this.enemyBullets.release(i);
    }
  }

  private stepEnemyBullets(): void {
    for (let i = this.enemyBullets.count - 1; i >= 0; i--) {
      const b = this.enemyBullets.items[i]!;
      b.prevX = b.x;
      b.prevY = b.y;
      b.x += b.vx * TICK_SECONDS;
      b.y += b.vy * TICK_SECONDS;
      b.age++;
      if (this.level.solidAtPoint(b.x, b.y) || !this.inView(b.x, b.y, 12) || this.challenges.hurtDecoy(b.x, b.y, b.radius, this)) {
        this.enemyBullets.release(i);
        continue;
      }
      for (const p of this.players) {
        if (p.state !== 'active' || Math.hypot(p.x - b.x, p.y - b.y) > playerData.hurtRadius + b.radius) continue;
        // Bullets pass through a blinking player instead of vanishing.
        if (this.hurtPlayer(p) || this.isShielded(p)) {
          this.enemyBullets.release(i);
          break;
        }
      }
    }
  }

  // ---- Harm ----------------------------------------------------------------

  private stepEnemyAt(index: number): void {
    const e = this.enemies.items[index]!;
    stepEnemy(e, this);
    if (this.enemies.items[index] === e && index < this.enemies.count && e.y > this.camY + VIEW_H + (BEHAVIORS[e.kind].leash ?? 48) && !e.challenge) this.enemies.release(index);
  }

  private touchPlayers(): void {
    for (const p of this.players) {
      if (p.state !== 'active') continue;
      const r = playerData.hurtRadius;
      let touched = Boolean(this.boss?.fighting && this.boss.overlaps(p.x, p.y, r - 2));
      for (let i = this.enemies.count - 1; i >= 0; i--) {
        const e = this.enemies.items[i]!;
        if (!touchHurts(e) || Math.hypot(e.x - p.x, e.y - p.y) > enemyRadius(e.kind) + r - 4) continue;
        // The super weapon's wielder simply runs machines over.
        if (this.superWeapon?.owner === p.id) this.hurtEnemy(i, modulesData.blastDamage, 'superWeapon');
        else touched = true;
      }
      if (touched) this.hurtPlayer(p);
    }
  }

  hurtPlayer(p: Player): boolean {
    if (p.state !== 'active') return false;
    const result = hitPlayer(p, this.isShielded(p), playerData.hurtInvulnerableTicks);
    if (result === 'ignored') return false;
    p.hits++;
    if (result === 'hurt') {
      this.events.push({ type: 'playerHurt', x: p.x, y: p.y, player: p.id });
      return true;
    }
    this.score.breakChain();
    this.events.push({ type: 'playerDied', x: p.x, y: p.y, player: p.id });
    const lost = this.modules.dropOne(this.rng());
    if (lost) {
      // Never leave it lying in slag.
      const at = this.level.ruleAtPoint(p.x, p.y).burns ? this.freeSpotNear(p.x, p.y) : { x: p.x, y: p.y };
      this.dropPickup(lost, at.x, at.y, modulesData.dropTicks);
      this.events.push({ type: 'moduleDropped', ...at, module: lost });
    }
    p.state = p.lives > 0 ? 'dead' : 'out';
    p.respawnTimer = playerData.respawnTicks;
    if (this.players.every((o) => o.state === 'out')) this.everyoneOut();
    return true;
  }

  private everyoneOut(): void {
    if (this.continuesLeft <= 0) {
      this.endGame();
      return;
    }
    this.status = 'continue';
    this.continueTicksLeft = playerData.continueTicks;
    this.events.push({ type: 'continueStarted' });
  }

  private endGame(): void {
    this.status = 'gameover';
    this.events.push({ type: 'gameOver' });
  }

  finishLevel(): void {
    this.status = 'cleared';
    // The best survivor counts, so a late second player adds no free points.
    const lives = Math.max(0, ...this.players.map((p) => p.lives));
    this.bonus = clearBonus(lives, this.tick / TICK_RATE, this.level.data.parSeconds);
    this.score.add(this.bonus.total);
    this.events.push({ type: 'levelCleared' });
  }

  // ---- Pickups and modules -------------------------------------------------

  dropPickup(kind: PickupKind, x: number, y: number, ticks = Infinity, homing = false): void {
    const p = this.pickups.spawn();
    if (p) Object.assign(p, { kind, x, y, ticksLeft: ticks, age: 0, homing });
  }

  /** A won module flies to the nearest player, so whoever is closest finishes the set. */
  awardModule(preferred: ModuleId, x: number, y: number): void {
    if (this.metal) {
      this.metalReward(x, y);
      return;
    }
    const id = this.modules.nextReward(preferred, this.groundedModules());
    if (id) this.dropPickup(id, x, y, Infinity, true);
  }

  private groundedModules(): ModuleId[] {
    const grounded: ModuleId[] = [];
    for (let i = 0; i < this.pickups.count; i++) {
      const kind = this.pickups.items[i]!.kind;
      if (isModule(kind)) grounded.push(kind);
    }
    return grounded;
  }

  /** Whether the boss is holding modules this team can still win. */
  get bossHasModules(): boolean {
    return !this.metal && !this.superWeapon && !this.sequence && !this.modules.complete && this.modules.count >= modulesData.bossDrops.minHeld;
  }

  /** The pads are behind the team by now, so a part-built set can still be finished here. */
  dropMissingModule(x: number, y: number): void {
    const grounded = this.groundedModules();
    const id = MODULE_IDS.find((m) => !this.modules.has(m) && !grounded.includes(m));
    if (!id || !this.bossHasModules) return;
    const spot = this.freeSpotNear(x, y);
    this.dropPickup(id, spot.x, spot.y, modulesData.dropTicks);
    this.events.push({ type: 'bossDroppedModule', ...spot, module: id });
  }

  /** Modules mean nothing in metal mode, so a challenge pays out as a blast and some armor. */
  private metalReward(x: number, y: number): void {
    for (const p of this.players) {
      if (p.state === 'active') p.armor = Math.min(playerData.armor, p.armor + metalData.challengeArmor);
    }
    this.blast(x, y);
  }

  private stepPickups(): void {
    for (let i = this.pickups.count - 1; i >= 0; i--) {
      const item = this.pickups.items[i]!;
      item.age++;
      // Modules stay reachable: the view carries them along instead of leaving them behind.
      if (isModule(item.kind) && !item.homing && item.y > this.camY + VIEW_H - 24) {
        item.y = this.camY + VIEW_H - 24;
        if (!this.level.safeAt(Math.floor(item.x / TILE), Math.floor(item.y / TILE))) Object.assign(item, this.freeSpotNear(item.x, this.camY + VIEW_H - 40));
      }
      const player = this.nearestPlayer(item.x, item.y);
      if (item.homing && player && item.age > 30) {
        const d = Math.hypot(player.x - item.x, player.y - item.y);
        const step = Math.min(d, 5);
        if (d > 0) {
          item.x += ((player.x - item.x) / d) * step;
          item.y += ((player.y - item.y) / d) * step;
        }
      }
      if (player && item.age > 12 && Math.hypot(player.x - item.x, player.y - item.y) < PICKUP_RADIUS && this.collect(item, player)) {
        this.pickups.release(i);
        if (this.sequence) return;
      } else if (--item.ticksLeft <= 0) {
        if (isModule(item.kind)) this.events.push({ type: 'moduleExpired', module: item.kind });
        this.pickups.release(i);
      } else if (item.y > this.camY + VIEW_H + 40) {
        this.pickups.release(i);
      }
    }
  }

  private collect(item: Pickup, p: Player): boolean {
    const { kind, x, y } = item;
    if (isModule(kind)) {
      this.collectModule(kind, p.id, x, y);
      return true;
    }
    if (kind === 'charges') {
      if (p.charges >= playerData.chargeMax) return false;
      p.charges = Math.min(playerData.chargeMax, p.charges + playerData.chargesPerPickup);
    } else if (kind === 'armor') {
      if (p.armor >= playerData.armor) return false;
      p.armor++;
    } else {
      if (p.weapon === kind) return false;
      p.weapon = kind;
    }
    this.score.add(scoring.pickupPoints);
    this.events.push({ type: 'pickup', x, y, kind });
    return true;
  }

  /** Adds a module to the shared set; the player who completes it wields the weapon. */
  collectModule(id: ModuleId, playerId: number, x: number, y: number): void {
    if (this.metal) return;
    if (this.modules.add(id)) this.events.push({ type: 'moduleCollected', x, y, module: id });
    if (this.modules.complete && !this.sequence) this.sequence = new SuperWeaponSequence(playerId, this.secondBeatTicks);
  }

  /** Debug and tests: fill the set for a player. */
  grantAllModules(playerId = 0): void {
    const p = this.players[playerId];
    if (p) for (const id of MODULE_IDS) this.collectModule(id, playerId, p.x, p.y);
  }

  private endSuperWeapon(superWeapon: SuperWeapon): void {
    this.superWeapon = null;
    // Shots still in the air would otherwise escape the boss damage cap.
    for (let i = this.bullets.count - 1; i >= 0; i--) {
      if (this.bullets.items[i]!.kind === 'heavyMetal') this.bullets.release(i);
    }
    // The wielder is often among machines when it runs out.
    const owner = this.players[superWeapon.owner]!;
    owner.invulnerable = Math.max(owner.invulnerable, modulesData.expiryGraceTicks);
    this.events.push({ type: 'superWeaponEnded' });
  }

  private endSequence(): void {
    const owner = this.players[this.sequence!.owner]!;
    this.sequence = null;
    this.modules.clear();
    for (let i = this.pickups.count - 1; i >= 0; i--) {
      if (isModule(this.pickups.items[i]!.kind)) this.pickups.release(i);
    }
    this.superWeapon = { owner: owner.id, ticksLeft: modulesData.superWeaponTicks, bossDamage: this.superWeapon?.bossDamage ?? 0 };
    this.blast(owner.x, owner.y);
  }

  /** Wipes the screen of shots and small machines. */
  private blast(x: number, y: number): void {
    this.clearEnemyBullets(true);
    this.damageTilesNear(x, y, modulesData.blastTileRadius, modulesData.blastDamage);
    for (let i = this.enemies.count - 1; i >= 0; i--) {
      const e = this.enemies.items[i]!;
      if (this.inView(e.x, e.y, 0)) this.hurtEnemy(i, modulesData.blastDamage, 'superWeapon');
    }
    this.boss?.hit(modulesData.blastDamage, 'superWeapon', this);
    this.events.push({ type: 'superWeaponBlast', x, y });
  }

  /** Debug: jump the camera and players to the boss arena. */
  skipToBoss(): void {
    this.enemies.count = 0;
    this.spawns.length = 0;
    this.waves.length = 0;
    if (!this.cameraLocked) this.camY = this.prevCamY = 0;
    for (const p of this.players) if (p.state === 'active') this.placePlayer(p);
    this.summonBoss();
  }
}

export const isModule = (kind: PickupKind): kind is ModuleId => (MODULE_IDS as string[]).includes(kind);
