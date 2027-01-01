import { describe, expect, it } from 'vitest';
import bossData from '../src/data/bosses.json';
import challenges from '../src/data/challenges.json';
import enemyData from '../src/data/enemies.json';
import playerData from '../src/data/player.json';
import { Foreman } from '../src/sim/bosses/foreman';
import { LEVELS } from '../src/levels';
import { TILE } from '../src/sim/level';
import type { Enemy } from '../src/sim/types';
import { World } from '../src/sim/world';
import { eventsOf, expose, roomData, run } from './helpers';

const PADS = { 1: 'prisms', 2: 'pulse', 3: 'menders', 4: 'walls' };
const bottom = (paint: Record<string, string> = {}, players = 1, mode: 'normal' | 'metal' = 'normal') =>
  new World({ ...roomData(40, paint), boss: 'foreman', pads: PADS }, players, 1, mode);
const place = (w: World, x: number, y: number) => {
  const p = w.players[0]!;
  p.x = p.prevX = x;
  p.y = p.prevY = y;
  return p;
};
const at = (w: World, col: number, row: number) => place(w, (col + 0.5) * TILE, (row + 0.5) * TILE);
const all = (w: World) => w.enemies.items.slice(0, w.enemies.count);
const of = (w: World, kind: string) => all(w).filter((e) => e.kind === kind);
/** Lands a shot strong enough for anything. */
const shoot = (w: World, e: Enemy) =>
  (w as unknown as { hurtEnemy(i: number, damage: number, source: string): void }).hurtEnemy(w.enemies.items.indexOf(e), 999, 'shot');
const ray = { width: 12, warning: false, hurtsPlayers: true, hurtsMachines: true, turned: false };

describe('beams', () => {
  it('stop at walls', () => {
    const w = bottom({ '10,34': '#' });
    const b = w.shine(10.5 * TILE, 37.5 * TILE, -Math.PI / 2, ray);
    expect(b.y2).toBeGreaterThan(34 * TILE);
  });

  it('a beacon warns before it burns, and once turned burns only machines', () => {
    const w = bottom();
    const e = w.spawnEnemy('beacon', 60, w.camY + 180, false)!;
    const p = place(w, 300, w.camY + 180);
    expose(w);
    const { offTicks, warnTicks, onTicks, turnedTicks } = enemyData.beacon;
    run(w, offTicks + warnTicks - 2);
    expect(p.armor).toBe(playerData.armor);
    expect(w.beams[0]?.warning).toBe(true);
    run(w, onTicks);
    expect(p.armor).toBeLessThan(playerData.armor);

    shoot(w, e);
    expect(e.state).toBe('turned');
    const armor = p.armor;
    expose(w);
    const walker = w.spawnEnemy('walker', 420, w.camY + 180, false)!;
    run(w, 90);
    expect(all(w)).not.toContain(walker);
    expect(p.armor).toBe(armor);
    run(w, turnedTicks);
    expect(e.state).not.toBe('turned');
  });
});

describe('machines', () => {
  it('a mirror sends shots back from the front, and can be hurt from behind', () => {
    const w = bottom();
    const p = at(w, 10, 36);
    const e = w.spawnEnemy('mirror', p.x + 6, p.y - 110, false)!;
    e.dir = 2;
    run(w, 30, { fire: true, aim: 6 });
    expect(eventsOf(w, 'shotReflected').length).toBeGreaterThan(0);
    expect(w.enemyBullets.count).toBeGreaterThan(0);
    expect(e.hp).toBe(e.maxHp);
    expect(w.enemies.count).toBe(1);
  });

  it('HEAVY METAL goes straight through a mirror', () => {
    const w = bottom({}, 1, 'metal');
    const p = at(w, 10, 36);
    w.spawnEnemy('mirror', p.x + 6, p.y - 110, false)!.dir = 2;
    run(w, 40, { fire: true, aim: 6 });
    expect(of(w, 'mirror')).toEqual([]);
  });

  it('a mender heals the most damaged machine, never past full', () => {
    const w = bottom();
    at(w, 10, 37);
    const hurt = w.spawnEnemy('turret', 320, w.camY + 80, false)!;
    hurt.hp = 5;
    w.spawnEnemy('mender', 380, w.camY + 80, false);
    run(w, 60);
    expect(hurt.hp).toBeGreaterThan(10);
    run(w, 900);
    expect(hurt.hp).toBeLessThanOrEqual(hurt.maxHp);
  });

  it('a tethered pair shares a beam that dies with either one', () => {
    const w = bottom();
    place(w, 320, w.camY + 320);
    const a = w.spawnEnemy('tether', 240, w.camY + 80, false)!;
    const b = w.spawnEnemy('tether', 400, w.camY + 80, false)!;
    expect([a.link, b.link]).toEqual([b.id, a.id]);
    run(w, enemyData.tether.warnTicks + 2);
    expect(w.beams).toHaveLength(1);
    expect(w.beams[0]!.warning).toBe(false);
    shoot(w, a);
    run(w, 2);
    expect(w.beams).toHaveLength(0);
    // A late arrival never pairs up with a widow.
    expect(w.spawnEnemy('tether', 240, w.camY + 80, false)!.link).toBe(0);
  });
});

/** Stands the player on a pad and lets the challenge begin. */
function begin(n: 1 | 2 | 3 | 4, mode: 'normal' | 'metal' = 'normal') {
  const w = bottom({ '10,30': String(n) }, 1, mode);
  w.camY = w.prevCamY = 30.5 * TILE - 205;
  at(w, 10, 30);
  run(w, 2);
  expect(w.challenges.active?.kind).toBe(PADS[n]);
  return w;
}

describe('challenges', () => {
  it('guiding the light: never starts solved, and the right way round wins', () => {
    for (let i = 0; i < 6; i++) {
      const w = begin(1);
      expect(of(w, 'prism')).toHaveLength(3);
      expect(of(w, 'prism').every((e) => e.dir !== e.shots)).toBe(true);
      for (const e of of(w, 'prism')) {
        for (let k = 0; k < 4 && e.dir !== e.shots; k++) {
          shoot(w, e);
          run(w, enemyData.prism.turnTicks + 1);
        }
      }
      run(w, challenges.prisms.holdTicks + 2);
      expect(eventsOf(w, 'challengeWon')).toHaveLength(1);
      expect(of(w, 'prism')).toEqual([]);
    }
  });

  it('crossing: gates next to each other are never shut together', () => {
    const w = begin(2);
    for (let i = 0; i < 300; i++) {
      run(w, 1);
      const shut = w.beams.filter((b) => !b.warning).map((b) => challenges.pulse.lanes.indexOf(b.x));
      for (const lane of shut) expect(shut).not.toContain(lane + 1);
    }
  });

  it('crossing: touching every marker wins', () => {
    const w = begin(2);
    w.godMode = true;
    for (const s of [...w.challenges.switches]) {
      place(w, s.x, s.y);
      run(w, 2);
    }
    expect(eventsOf(w, 'challengeWon')).toHaveLength(1);
  });

  it('menders: lost if they are left to it, won when all are gone', () => {
    const lost = begin(3);
    lost.godMode = true;
    run(lost, challenges.menders.ticks + 5);
    expect(eventsOf(lost, 'challengeFailed')).toHaveLength(1);
    const won = begin(3);
    for (const e of of(won, 'mender')) shoot(won, e);
    run(won, 2);
    expect(eventsOf(won, 'challengeWon')).toHaveLength(1);
    expect(of(won, 'wreck')).toEqual([]);
  });

  it('walls: standing in the middle is safe from them, standing outside is not', () => {
    const w = begin(4);
    w.enemyBullets.count = 0;
    place(w, 60, w.camY + 60);
    run(w, challenges.walls.ticks);
    expect(eventsOf(w, 'challengeFailed').length + eventsOf(w, 'playerDied').length).toBeGreaterThan(0);
    const safe = begin(4);
    for (let i = 0; i < challenges.walls.ticks + 2; i++) {
      safe.enemyBullets.count = 0;
      run(safe, 1);
    }
    expect(safe.players[0]!.armor).toBe(playerData.armor);
    expect(eventsOf(safe, 'challengeWon')).toHaveLength(1);
  });
});

describe('the Foreman', () => {
  const arena = (mode: 'normal' | 'metal' = 'normal') => {
    const w = bottom({}, 1, mode);
    w.skipToBoss();
    w.godMode = true;
    run(w, bossData.foreman.overseer.introTicks + 5);
    return { w, boss: w.boss as Foreman };
  };
  const nextStage = (w: World, boss: Foreman) => {
    boss.cracked = 100;
    boss.hit(1e6, 'shot', w);
    run(w, bossData.foreman.burstTicks + 5);
  };

  it('its own turned beacons break the shield', () => {
    const { w, boss } = arena();
    expect(boss.armored).toBe(true);
    expect(of(w, 'beacon')).toHaveLength(3);
    for (const e of of(w, 'beacon')) shoot(w, e);
    run(w, 150);
    expect(boss.armored).toBe(false);
    expect(boss.hp).toBeLessThan(boss.maxHp);
  });

  it('has three stages and then the level ends', () => {
    const { w, boss } = arena();
    nextStage(w, boss);
    expect([boss.stage, boss.stats.name]).toEqual([2, 'The Foreman, Rebuilt']);
    expect(of(w, 'beacon')).toEqual([]);
    nextStage(w, boss);
    expect(boss.stage).toBe(3);
    boss.hit(1e6, 'shot', w);
    expect(eventsOf(w, 'bossDefeated')).toHaveLength(1);
    run(w, bossData.foreman.mind.defeatTicks + 400);
    expect(w.status).toBe('cleared');
  });

  it('uses the wheel, the slag and the drill, and stays in the arena', () => {
    const { w, boss } = arena();
    nextStage(w, boss);
    const seen = new Set<string>();
    for (let i = 0; i < 2400; i++) {
      run(w, 1);
      seen.add(boss.state);
      expect(boss.x).toBeGreaterThan(40);
      expect(boss.x).toBeLessThan(600);
      expect(boss.y).toBeLessThan(310);
    }
    for (const move of ['fan', 'charge', 'pour', 'drill']) expect(seen).toContain(move);
  });

  it('the bare mind keeps moving and boulders never stack up without limit', () => {
    const { w, boss } = arena();
    nextStage(w, boss);
    nextStage(w, boss);
    const spots = new Set<string>();
    for (let i = 0; i < 3000; i++) {
      run(w, 1);
      if (boss.state === 'pant') spots.add(`${Math.round(boss.x)},${Math.round(boss.y)}`);
    }
    expect(spots.size).toBeGreaterThan(2);
    const rocks = w.level.rows * w.level.cols;
    let boulders = 0;
    for (let i = 0; i < rocks; i++) if (w.level.tileAt(i % w.level.cols, Math.floor(i / w.level.cols)) === 'o') boulders++;
    expect(boulders).toBeGreaterThan(0);
    expect(boulders).toBeLessThanOrEqual(bossData.foreman.mind.rocks.maxBoulders);
  });
});

it('nobody is ever put down inside a sealed pocket', () => {
  const w = bottom({ '9,33': '#', '9,35': '#', '8,34': '#', '10,34': '%' });
  const p = at(w, 9, 34);
  p.lives = 2;
  p.armor = 1;
  expose(w);
  w.hurtPlayer(p);
  run(w, playerData.respawnTicks + 2);
  expect(p.state).toBe('active');
  expect(Math.hypot(p.x - 9.5 * TILE, p.y - 34.5 * TILE)).toBeGreaterThan(TILE * 0.9);
});

describe('fair warning', () => {
  it('a beacon marks out every bit of floor its beam then crosses', () => {
    const w = bottom();
    place(w, 320, w.camY + 340);
    w.godMode = true;
    w.spawnEnemy('beacon', 60, w.camY + 180, false);
    for (let pass = 0; pass < 2; pass++) {
      const warned: number[] = [];
      const burned: number[] = [];
      for (let i = 0; i < 300; i++) {
        run(w, 1);
        for (const b of w.beams) (b.warning ? warned : burned).push(Math.atan2(b.y2 - b.y, b.x2 - b.x));
      }
      expect(Math.min(...burned)).toBeGreaterThanOrEqual(Math.min(...warned) - 0.03);
      expect(Math.max(...burned)).toBeLessThanOrEqual(Math.max(...warned) + 0.03);
    }
  });

  it('beacons stay dark while a challenge runs', () => {
    const w = begin(3);
    w.spawnEnemy('beacon', 60, w.camY + 180, false);
    for (let i = 0; i < 400; i++) {
      run(w, 1);
      if (w.challenges.active) expect(w.beams).toHaveLength(0);
    }
  });

  it('a tether beam warns again after a wall has broken it', () => {
    const w = bottom();
    place(w, 320, w.camY + 320);
    w.godMode = true;
    const a = w.spawnEnemy('tether', 240, w.camY + 80, false)!;
    w.spawnEnemy('tether', 400, w.camY + 80, false);
    run(w, enemyData.tether.warnTicks + 2);
    expect(w.beams[0]!.warning).toBe(false);
    const clear = w.level.clearLine.bind(w.level);
    w.level.clearLine = () => false;
    run(w, 1);
    expect(w.beams).toHaveLength(0);
    w.level.clearLine = clear;
    run(w, 1);
    expect(w.beams[0]?.warning).toBe(true);
    expect(a.hp).toBeGreaterThan(0);
  });
});

it('the curtain reaches both sides of the real arena', () => {
  const w = new World(LEVELS[3]!, 1, 1);
  w.skipToBoss();
  w.godMode = true;
  let [low, high] = [999, 0];
  for (let i = 0; i < 2400; i++) {
    run(w, 1);
    if ((w.boss as Foreman).state !== 'curtain') continue;
    for (const b of w.enemyBullets.items.slice(0, w.enemyBullets.count)) if (Math.abs(b.vx) < 0.01 && b.y > 200) [low, high] = [Math.min(low, b.x), Math.max(high, b.x)];
  }
  expect(low).toBeLessThan(60);
  expect(high).toBeGreaterThan(580);
});

it('two players caught by the same wall cost one burn', () => {
  const w = bottom({ '10,30': '4' }, 2);
  w.camY = w.prevCamY = 30.5 * TILE - 205;
  for (const p of w.players) Object.assign(p, { x: 320, prevX: 320, y: 30.5 * TILE, prevY: 30.5 * TILE });
  run(w, 2);
  for (const p of w.players) Object.assign(p, { x: 45, y: w.camY + 200, invulnerable: 0 });
  while (w.challenges.burns === 0 && w.challenges.elapsed < 300) run(w, 1);
  run(w, 5);
  expect(w.challenges.burns).toBe(1);
});
