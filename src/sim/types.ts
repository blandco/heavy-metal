import type enemyData from '../data/enemies.json';
import type { ModuleId } from './modules';

export interface PlayerInput {
  /** Movement, -1..1 per axis. Length is clamped to 1. */
  moveX: number;
  moveY: number;
  /** Aim steps this tick: negative is counterclockwise. */
  rotate: number;
  /** Absolute aim direction from mouse or stick; null keeps the current aim. */
  aim: number | null;
  fire: boolean;
  secondary: boolean;
}

export const IDLE_INPUT: PlayerInput = {
  moveX: 0, moveY: 0, rotate: 0, aim: null, fire: false, secondary: false,
};

/** Anything drawn between two logic steps. */
export interface Moving {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
}

export type PrimaryWeapon = 'rivetGun' | 'brineCutter';
export type BulletKind = PrimaryWeapon | 'heavyMetal';

export interface Player extends Moving {
  readonly id: number;
  /** "out" players have no lives left and wait for a continue. */
  state: 'active' | 'dead' | 'out';
  vx: number;
  vy: number;
  aim: number;
  cooldown: number;
  weapon: PrimaryWeapon;
  lives: number;
  armor: number;
  invulnerable: number;
  respawnTimer: number;
  charges: number;
  chargeCooldown: number;
  chargeRestock: number;
  hits: number;
  inWater: boolean;
}

export interface Bullet extends Moving {
  kind: BulletKind;
  owner: number;
  vx: number;
  vy: number;
  dir: number;
  ticksLeft: number;
  radius: number;
  damage: number;
  pierce: boolean;
  hitIds: number[];
}

export interface EnemyBullet extends Moving {
  vx: number;
  vy: number;
  radius: number;
  age: number;
}

export interface Charge extends Moving {
  vx: number;
  vy: number;
  fuse: number;
}

/** Every machine with stats in enemies.json. */
export type EnemyKind = keyof typeof enemyData;
export type EnemyState =
  | 'walk' | 'aim' | 'idle' | 'charge' | 'burst' | 'burrow' | 'warn' | 'surface' | 'dig' | 'roll' | 'fuse' | 'burn' | 'dive' | 'turned';

export interface Enemy extends Moving {
  id: number;
  kind: EnemyKind;
  state: EnemyState;
  timer: number;
  hp: number;
  maxHp: number;
  dir: number;
  vx: number;
  vy: number;
  shots: number;
  /** Total distance or time, for animation. */
  anim: number;
  flash: number;
  /** Id of the machine it works with, or 0. */
  link: number;
  /** Spawned by the running challenge. */
  challenge: boolean;
}

/** A molten shell in the air, falling on a marked spot. */
export interface Lob extends Moving {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  age: number;
  ticks: number;
  radius: number;
  /** Rocks fall out of the roof and may stay where they land. */
  rock: boolean;
}

/** A straight ray of light, drawn and judged for one tick. */
export interface Beam {
  x: number;
  y: number;
  x2: number;
  y2: number;
  width: number;
  /** Only a thin line so far: about to come on. */
  warning: boolean;
  hurtsPlayers: boolean;
  hurtsMachines: boolean;
  /** Working for the players. */
  turned: boolean;
}

export type PickupKind = ModuleId | 'rivetGun' | 'brineCutter' | 'charges' | 'armor';

export interface Pickup {
  x: number;
  y: number;
  kind: PickupKind;
  /** Ticks until it vanishes; Infinity for pickups placed in the level. */
  ticksLeft: number;
  age: number;
}

export type SimEvent =
  | { type: 'shot'; x: number; y: number; dir: number; kind: BulletKind; player: number }
  | { type: 'bulletHitWall'; x: number; y: number; dir: number; kind: BulletKind }
  | { type: 'tileHit'; x: number; y: number }
  | { type: 'tileBroken'; x: number; y: number; tile: string }
  | { type: 'enemyHit'; x: number; y: number }
  | { type: 'enemyKilled'; x: number; y: number; kind: EnemyKind; points: number }
  | { type: 'enemyShot'; x: number; y: number }
  | { type: 'enemyCharge'; x: number; y: number }
  /** A powder cart is about to blow. */
  | { type: 'fuseLit'; x: number; y: number }
  | { type: 'miteLit'; x: number; y: number }
  /** A gas pocket seeps out of the floor, is set off, and burns. */
  | { type: 'gasVent'; x: number; y: number }
  | { type: 'gasHiss'; x: number; y: number }
  | { type: 'gasBurn'; x: number; y: number; radius: number }
  /** Something has come in behind the team. */
  | { type: 'lurkerStir'; x: number; y: number }
  | { type: 'flitterDive'; x: number; y: number }
  | { type: 'beamOn'; x: number; y: number }
  /** A beacon has been turned against the machines. */
  | { type: 'beaconTurned'; x: number; y: number }
  | { type: 'shotReflected'; x: number; y: number }
  | { type: 'prismTurned'; x: number; y: number }
  | { type: 'rockFell'; x: number; y: number }
  | { type: 'lampLit'; x: number; y: number; left: number }
  | { type: 'lampOut'; x: number; y: number }
  /** The pattern being shown, then repeated. */
  | { type: 'plateShown'; x: number; y: number; note: number }
  | { type: 'plateHit'; x: number; y: number; note: number }
  | { type: 'plateWrong'; x: number; y: number }
  | { type: 'lobLaunched'; x: number; y: number }
  | { type: 'lobLanded'; x: number; y: number; radius: number }
  | { type: 'switchHit'; x: number; y: number; left: number }
  | { type: 'liftHit'; x: number; y: number }
  | { type: 'drillWarn'; x: number; y: number }
  | { type: 'drillErupt'; x: number; y: number }
  /** A shield or armor stopped a player's shot. */
  | { type: 'shotBlocked'; x: number; y: number; dir: number }
  | { type: 'bulletCancelled'; x: number; y: number }
  | { type: 'chargeThrown'; x: number; y: number }
  | { type: 'explosion'; x: number; y: number; radius: number }
  | { type: 'playerHurt'; x: number; y: number; player: number }
  | { type: 'playerDied'; x: number; y: number; player: number }
  | { type: 'playerSpawned'; x: number; y: number; player: number }
  | { type: 'partnerPulled'; player: number }
  | { type: 'splash'; x: number; y: number; big: boolean }
  | { type: 'pickup'; x: number; y: number; kind: PickupKind }
  | { type: 'moduleCollected'; x: number; y: number; module: ModuleId }
  | { type: 'moduleDropped'; x: number; y: number; module: ModuleId }
  | { type: 'moduleExpired'; module: ModuleId }
  | { type: 'challengeStarted'; kind: string }
  | { type: 'challengeWon'; x: number; y: number; kind: string }
  | { type: 'challengeFailed'; kind: string }
  | { type: 'geyser'; x: number; y: number }
  | { type: 'sequenceStarted' }
  | { type: 'sequenceMusicCut' }
  | { type: 'sequenceSlam'; index: number }
  | { type: 'sequenceName'; word: 0 | 1 }
  | { type: 'sequenceEnded' }
  | { type: 'superWeaponBlast'; x: number; y: number }
  | { type: 'superWeaponEnded' }
  | { type: 'bossArrived' }
  | { type: 'bossCharge'; x: number; y: number }
  /** A boss's armor broke open for a while. */
  | { type: 'bossCracked'; x: number; y: number }
  | { type: 'bossPour' }
  /** One machine has become two. */
  | { type: 'bossSplit'; x: number; y: number }
  /** One stage is over and the next is breaking out. */
  | { type: 'bossStage'; x: number; y: number }
  | { type: 'bossReady'; x: number; y: number }
  | { type: 'bossSlam'; x: number; y: number }
  /** The boss carries what the team still needs, and this is one shaken loose. */
  | { type: 'bossDroppedModule'; x: number; y: number; module: ModuleId }
  | { type: 'bossDefeated'; x: number; y: number }
  | { type: 'levelCleared' }
  | { type: 'continueStarted' }
  | { type: 'continued' }
  | { type: 'gameOver' };
