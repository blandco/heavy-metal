import challengeData from '../data/challenges.json';
import enemyData from '../data/enemies.json';
import metalData from '../data/metal.json';
import modulesData from '../data/modules.json';
import playerData from '../data/player.json';
import scenery from '../data/scenery.json';
import scoring from '../data/scoring.json';
import weapons from '../data/weapons.json';
import { Boss } from './boss';
import { Challenges } from './challenges';
import { TICK_RATE, TICK_SECONDS } from './constants';
import { applyDamage, blastDamage, hitPlayer } from './damage';
import { DIR_ANGLES, DIR_VECTORS, wrapDir } from './directions';
import { createEnemy, enemyRadius, isUnderground, resetEnemy, stepEnemy, touchHurts } from './enemies';
import { Level, TILE, type LevelData } from './level';
import { MODULE_IDS, ModuleSet, type ModuleId } from './modules';
import { Pool } from './pool';
import { createRng } from './rng';
import { Score, clearBonus, type ClearBonus } from './scoring';
import { BreakerSequence } from './sequence';
import {
  IDLE_INPUT, type Bullet, type Charge, type Enemy, type EnemyBullet, type EnemyKind, type Moving,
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

/** Metal: unlimited HEAVY BREAKER without its shield, one life, and a much angrier mine. */
export type Mode = 'normal' | 'metal';
export type WorldStatus = 'playing' | 'continue' | 'gameover' | 'cleared';

export interface Breaker {
  owner: number;
  ticksLeft: number;
  bossDamage: number;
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
  readonly enemies = new Pool<Enemy>(48, createEnemy);
  readonly charges = new Pool<Charge>(12, () => ({ ...point(), vx: 0, vy: 0, fuse: 0 }));
  readonly pickups = new Pool<Pickup & { homing: boolean }>(48, () => ({
    x: 0, y: 0, kind: 'charges', ticksLeft: 0, age: 0, homing: false,
  }));
  readonly modules = new ModuleSet();
  readonly score = new Score();
  readonly challenges = new Challenges();
  readonly challengePoints = scoring.challengePoints;
  sequence: BreakerSequence | null = null;
  breaker: Breaker | null = null;
  boss: Boss | null = null;
  bonus: ClearBonus | null = null;
  camY: number;
  prevCamY: number;
  readonly metal: boolean;
  continuesLeft: number;
  continueTicksLeft = 0;
  /** Set from the announcer clip, so BREAKER lands on its word. */
  secondBeatTicks = 44;
  /** Debug only. */
  godMode = false;
  /** Art test room: hold the view where it is. */
  cameraLocked = false;
  /** Read by the renderer and audio, which then empty it. */
  readonly events: SimEvent[] = [];

  private readonly rng: () => number;
  private nextEnemyId = 1;
  private blockedTicks = 0;
  private readonly secondaryHeld: boolean[] = [];
  private readonly spawns: { kind: EnemyKind; x: number; y: number }[] = [];
  private readonly waves: LevelData['waves'];

  constructor(data: LevelData, playerCount = 1, seed = 1, mode: Mode = 'normal') {
    this.metal = mode === 'metal';
    this.continuesLeft = this.metal ? metalData.continues : playerData.continues;
    this.rng = createRng(seed);
    this.level = new Level(data);
    this.camY = this.prevCamY = this.level.height - VIEW_H;
    // Every wave comes back a few rows later, first from the other side.
    const echoes = this.metal ? metalData.echoRows.flatMap((after, i) =>
      data.waves.map((w) => ({ ...w, row: w.row + after, cols: i % 2 ? w.cols : w.cols.map((c) => this.level.cols - 1 - c) }))) : [];
    this.waves = [...data.waves, ...echoes].sort((a, b) => a.row - b.row);
    const enemyByChar: Record<string, EnemyKind> = { W: 'walker', T: 'turret', D: 'drill' };
    const pickupByChar: Record<string, PickupKind> = { r: 'rivetGun', b: 'brineCutter', d: 'charges', h: 'armor' };
    for (const p of this.level.placements) {
      const enemy = enemyByChar[p.char];
      const pickup = pickupByChar[p.char];
      if (enemy) this.spawns.push({ kind: enemy, x: p.x, y: p.y });
      else if (pickup) {
        // Nobody needs a smaller gun in metal mode.
        if (!this.metal || pickup === 'charges' || pickup === 'armor') this.dropPickup(pickup, p.x, p.y);
      }
      else this.challenges.addPad(p.char, p.x, p.y);
    }
    this.spawns.sort((a, b) => b.y - a.y);
    for (let i = 0; i < playerCount; i++) this.addPlayer();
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
    p.lives = playerData.lives;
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

  /** Nearest on-screen tile center that is open floor. */
  private freeSpotNear(x: number, y: number): { x: number; y: number } {
    let best = { x, y: Math.min(this.camY + VIEW_H - 24, Math.max(this.camY + 24, y)) };
    let bestDistance = Infinity;
    const firstRow = Math.ceil(this.camY / TILE);
    for (let r = firstRow; r < firstRow + 11; r++) {
      for (let c = 0; c < this.level.cols; c++) {
        const cx = (c + 0.5) * TILE;
        const cy = (r + 0.5) * TILE;
        if (this.level.solidAt(c, r) || cy > this.camY + VIEW_H - 16) continue;
        const d = Math.hypot(cx - x, cy - y);
        if (d < bestDistance) [best, bestDistance] = [{ x: cx, y: cy }, d];
      }
    }
    return best;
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
    if (this.breaker && --this.breaker.ticksLeft <= 0) {
      this.endBreaker(this.breaker);
    }
    this.players.forEach((p, i) => this.stepPlayer(p, inputs[i] ?? IDLE_INPUT));
    this.stepCamera();
    this.stepSpawns();
    this.stepBullets();
    this.stepCharges();
    for (let i = this.enemies.count - 1; i >= 0; i--) this.stepEnemyAt(i);
    this.boss?.step(this);
    // Clearing the level ends the tick, so nothing can overturn the win.
    if (this.status !== 'playing') return;
    this.stepEnemyBullets();
    this.touchPlayers();
    this.challenges.step(this);
    this.stepPickups();
  }

  /** While frozen, previous and current positions must match or sprites jitter. */
  private settle(): void {
    const still = (m: Moving) => {
      m.prevX = m.x;
      m.prevY = m.y;
    };
    this.players.forEach(still);
    for (const pool of [this.bullets, this.enemyBullets, this.enemies, this.charges]) {
      for (let i = 0; i < pool.count; i++) still(pool.items[i]!);
    }
    if (this.boss) still(this.boss);
    this.prevCamY = this.camY;
  }

  inView(x: number, y: number, margin: number): boolean {
    return x > -margin && x < VIEW_W + margin && y > this.camY - margin && y < this.camY + VIEW_H + margin;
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
    this.boss = new Boss(this.metal ? metalData.bossHpScale : 1);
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
        const y = wave.kind === 'drill' ? this.camY + 60 : this.camY - 18;
        this.spawnEnemy(wave.kind as EnemyKind, this.freeColumnNear((col + 0.5) * TILE, y), y, false);
      }
    }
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

  /** Whether this player's gun is the HEAVY BREAKER right now. */
  wields(p: Player): boolean {
    return this.metal || this.breaker?.owner === p.id;
  }

  isShielded(p: Player): boolean {
    return this.godMode || this.breaker?.owner === p.id || Boolean(this.boss?.beaten);
  }

  private stepPlayer(p: Player, input: PlayerInput): void {
    p.prevX = p.x;
    p.prevY = p.y;
    if (p.state === 'dead' && --p.respawnTimer <= 0) this.placePlayer(p);
    if (p.state !== 'active') return;
    if (p.invulnerable > 0) p.invulnerable--;
    this.movePlayer(p, input);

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
    this.level.resolveCircle(p, r);
    this.boss?.fighting && this.pushFromBoss(p);
    p.x = Math.min(VIEW_W - r, Math.max(r, p.x));
    p.y = Math.min(this.camY + VIEW_H - r, Math.max(this.camY + r, p.y));

    if (wet && Math.hypot(p.vx, p.vy) > 30 && (this.tick + p.id * 7) % 14 === 0) {
      this.events.push({ type: 'splash', x: p.x, y: p.y + 10, big: false });
    }
  }

  private pushFromBoss(p: Player): void {
    const boss = this.boss!;
    if (!boss.overlaps(p.x, p.y, playerData.hurtRadius)) return;
    // Contact damage lands in touchPlayers; this only stops walking through it.
    p.x += p.x < boss.x ? -4 : 4;
  }

  private fire(p: Player): void {
    const kind = this.wields(p) ? 'heavyBreaker' : p.weapon;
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
      if (b.kind === 'heavyBreaker') this.cancelBulletsNear(b.x, b.y, b.radius + 6);
      if (spent || --b.ticksLeft <= 0 || !this.inView(b.x, b.y, 24)) this.bullets.release(i);
    }
  }

  private bulletHitsScenery(b: Bullet): boolean {
    const breaker = b.kind === 'heavyBreaker';
    if (breaker) this.damageTilesNear(b.x, b.y, b.radius + 8, b.damage);
    const col = Math.floor(b.x / TILE);
    const row = Math.floor(b.y / TILE);
    if (!this.level.solidAt(col, row)) return false;
    if (!breaker) this.damageTile(col, row, b.damage, false);
    this.events.push({ type: 'bulletHitWall', x: b.prevX, y: b.prevY, dir: b.dir, kind: b.kind });
    return true;
  }

  private bulletHitsEnemies(b: Bullet): boolean {
    for (let i = this.enemies.count - 1; i >= 0; i--) {
      const e = this.enemies.items[i]!;
      if (isUnderground(e) || !this.inView(e.x, e.y, 4) || b.hitIds.includes(e.id)) continue;
      if (Math.hypot(e.x - b.x, e.y - b.y) > enemyRadius(e.kind) + b.radius) continue;
      this.hurtEnemy(i, b.damage);
      if (!b.pierce) return true;
      b.hitIds.push(e.id);
    }
    const boss = this.boss;
    if (boss?.fighting && !b.hitIds.includes(0) && boss.overlaps(b.x, b.y, b.radius)) {
      boss.hit(b.damage, b.kind === 'heavyBreaker', this);
      this.events.push({ type: 'enemyHit', x: b.x, y: b.y });
      if (!b.pierce) return true;
      b.hitIds.push(0);
    }
    return false;
  }

  private hurtEnemy(index: number, damage: number): void {
    const e = this.enemies.items[index]!;
    const { killed } = applyDamage(e, damage);
    e.flash = 3;
    if (!killed) {
      this.events.push({ type: 'enemyHit', x: e.x, y: e.y });
      return;
    }
    const points = this.score.kill(enemyData[e.kind].points);
    this.events.push({ type: 'enemyKilled', x: e.x, y: e.y, kind: e.kind, points });
    this.enemies.release(index);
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
      this.explode(c.x, c.y, cfg.blastRadius, cfg.damage);
    }
  }

  private explode(x: number, y: number, radius: number, damage: number): void {
    this.events.push({ type: 'explosion', x, y, radius });
    for (let i = this.enemies.count - 1; i >= 0; i--) {
      const e = this.enemies.items[i]!;
      const d = Math.max(0, Math.hypot(e.x - x, e.y - y) - enemyRadius(e.kind));
      const amount = blastDamage(d, radius, damage);
      if (amount > 0) this.hurtEnemy(i, amount);
    }
    if (this.boss?.overlaps(x, y, radius)) this.boss.hit(damage, false, this);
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
      if (this.level.solidAtPoint(b.x, b.y) || !this.inView(b.x, b.y, 12)) {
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
    if (e.y > this.camY + VIEW_H + 48 && !e.challenge) this.enemies.release(index);
  }

  private touchPlayers(): void {
    for (const p of this.players) {
      if (p.state !== 'active') continue;
      const r = playerData.hurtRadius;
      let touched = Boolean(this.boss?.fighting && this.boss.overlaps(p.x, p.y, r - 2));
      for (let i = this.enemies.count - 1; i >= 0; i--) {
        const e = this.enemies.items[i]!;
        if (!touchHurts(e) || Math.hypot(e.x - p.x, e.y - p.y) > enemyRadius(e.kind) + r - 4) continue;
        // The breaker's wielder simply runs machines over.
        if (this.breaker?.owner === p.id) this.hurtEnemy(i, modulesData.blastDamage);
        else touched = true;
      }
      if (touched) this.hurtPlayer(p);
    }
  }

  private hurtPlayer(p: Player): boolean {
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
      this.dropPickup(lost, p.x, p.y, modulesData.dropTicks);
      this.events.push({ type: 'moduleDropped', x: p.x, y: p.y, module: lost });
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
    this.bonus = clearBonus(lives, this.tick / TICK_RATE);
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
    return !this.metal && !this.breaker && !this.modules.complete && this.modules.count >= modulesData.bossDrops.minHeld;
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
        if (this.level.solidAtPoint(item.x, item.y)) Object.assign(item, this.freeSpotNear(item.x, this.camY + VIEW_H - 40));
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
    if (this.modules.complete && !this.sequence) this.sequence = new BreakerSequence(playerId, this.secondBeatTicks);
  }

  /** Debug and tests: fill the set for a player. */
  grantAllModules(playerId = 0): void {
    const p = this.players[playerId];
    if (p) for (const id of MODULE_IDS) this.collectModule(id, playerId, p.x, p.y);
  }

  private endBreaker(breaker: Breaker): void {
    this.breaker = null;
    // Shots still in the air would otherwise escape the boss damage cap.
    for (let i = this.bullets.count - 1; i >= 0; i--) {
      if (this.bullets.items[i]!.kind === 'heavyBreaker') this.bullets.release(i);
    }
    // The wielder is often among machines when it runs out.
    const owner = this.players[breaker.owner]!;
    owner.invulnerable = Math.max(owner.invulnerable, modulesData.expiryGraceTicks);
    this.events.push({ type: 'breakerEnded' });
  }

  private endSequence(): void {
    const owner = this.players[this.sequence!.owner]!;
    this.sequence = null;
    this.modules.clear();
    for (let i = this.pickups.count - 1; i >= 0; i--) {
      if (isModule(this.pickups.items[i]!.kind)) this.pickups.release(i);
    }
    this.breaker = { owner: owner.id, ticksLeft: modulesData.breakerTicks, bossDamage: this.breaker?.bossDamage ?? 0 };
    this.blast(owner.x, owner.y);
  }

  /** Wipes the screen of shots and small machines. */
  private blast(x: number, y: number): void {
    this.clearEnemyBullets(true);
    this.damageTilesNear(x, y, modulesData.blastTileRadius, modulesData.blastDamage);
    for (let i = this.enemies.count - 1; i >= 0; i--) {
      const e = this.enemies.items[i]!;
      if (this.inView(e.x, e.y, 0)) this.hurtEnemy(i, modulesData.blastDamage);
    }
    this.boss?.hit(modulesData.blastDamage, true, this);
    this.events.push({ type: 'breakerBlast', x, y });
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
export const CHALLENGE_MODULES = Object.fromEntries(
  (['shatter', 'nest', 'flood', 'cart'] as const).map((k) => [k, challengeData[k].module as ModuleId]));
