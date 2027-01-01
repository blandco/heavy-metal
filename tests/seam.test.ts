import { describe, expect, it } from 'vitest';
import bossData from '../src/data/bosses.json';
import challenges from '../src/data/challenges.json';
import enemyData from '../src/data/enemies.json';
import playerData from '../src/data/player.json';
import { BlindAuger } from '../src/sim/bosses/blind-auger';
import { TILE } from '../src/sim/level';
import { World } from '../src/sim/world';
import { eventsOf, expose, roomData, run } from './helpers';

const PADS = { 1: 'lamps', 2: 'plates', 3: 'lantern', 4: 'brood' };
const seam = (paint: Record<string, string> = {}, players = 1, mode: 'normal' | 'metal' = 'normal') =>
  new World({ ...roomData(40, paint), boss: 'blindAuger', pads: PADS }, players, 1, mode);
const at = (w: World, col: number, row: number) => place(w, (col + 0.5) * TILE, (row + 0.5) * TILE);
const place = (w: World, x: number, y: number) => {
  const p = w.players[0]!;
  p.x = p.prevX = x;
  p.y = p.prevY = y;
  return p;
};
const all = (w: World) => w.enemies.items.slice(0, w.enemies.count);
const of = (w: World, kind: string) => all(w).filter((e) => e.kind === kind);

describe('gas', () => {
  const { fuseTicks, burnTicks, burnRadius } = enemyData.gas;

  it('a shot sets it off, and the cloud burns machines and players inside it', () => {
    const w = seam();
    const p = at(w, 10, 34);
    w.spawnEnemy('gas', p.x + 40, p.y, false);
    w.spawnEnemy('walker', p.x + 90, p.y, false);
    expose(w);
    w.ignite(p.x + 40, p.y, 5);
    run(w, fuseTicks + burnTicks + 2);
    expect(all(w)).toEqual([]);
    expect(p.armor).toBe(playerData.armor - 1);
  });

  it('leaves anyone outside the cloud alone, and sets off its neighbors', () => {
    const w = seam();
    const p = at(w, 10, 34);
    w.spawnEnemy('gas', p.x + burnRadius + 30, p.y, false);
    w.spawnEnemy('gas', p.x + burnRadius * 2 + 30, p.y, false);
    expose(w);
    w.ignite(p.x + burnRadius + 30, p.y, 5);
    run(w, (fuseTicks + burnTicks) * 2);
    expect(eventsOf(w, 'gasBurn')).toHaveLength(2);
    expect(p.armor).toBe(playerData.armor);
  });

  it('lets shots through once it is burning', () => {
    const w = seam();
    const p = at(w, 10, 36);
    w.spawnEnemy('gas', p.x, p.y - 120, false);
    w.ignite(p.x, p.y - 120, 5);
    const target = w.spawnEnemy('turret', p.x + 6, p.y - 220, false)!;
    run(w, 45, { fire: true, aim: 6 });
    expect(target.hp).toBeLessThan(enemyData.turret.hp);
  });
});

describe('lurker', () => {
  it('holds still in lamplight and comes on in the dark', () => {
    const w = seam();
    const p = at(w, 10, 36);
    const e = w.spawnEnemy('lurker', p.x, p.y - 150, false)!;
    run(w, 30, { aim: 6 });
    expect(p.y - e.y).toBe(150);
    run(w, 60, { aim: 2 });
    expect(p.y - e.y).toBeLessThan(110);
  });

  it('a snuffer shortens the lamp, and killing it brings the light back', () => {
    const w = seam();
    const p = at(w, 10, 36);
    const s = w.spawnEnemy('snuffer', p.x + 150, p.y - 60, false)!;
    expect(w.inLamplight(p.x, p.y - 180)).toBe(true);
    run(w, 40, { aim: 6 });
    expect(w.lamp).toBeCloseTo(playerData.lamp.snuffed);
    expect(w.inLamplight(p.x, p.y - 180)).toBe(false);
    w.dismiss(s);
    run(w, 40, { aim: 6 });
    expect(w.lamp).toBe(1);
  });
});

it('flitters dive at whoever fired last', () => {
  const w = seam({}, 2);
  w.godMode = true;
  place(w, 120, 1150);
  Object.assign(w.players[1]!, { x: 520, y: 1150, prevX: 520, prevY: 1150 });
  const e = w.spawnEnemy('flitter', 200, 1060, false)!;
  for (let i = 0; i < 400 && e.state !== 'dive'; i++) run(w, 1, { aim: 2 }, { fire: i % 20 < 2, aim: 2 });
  expect(e.state).toBe('dive');
  expect(e.vx).toBeGreaterThan(0);
});

describe('challenges', () => {
  const open = (digit: string) => {
    const w = seam({ [`10,34`]: digit });
    at(w, 10, 34);
    w.godMode = true;
    run(w, 1);
    expect(w.challenges.active).not.toBeNull();
    return w;
  };
  const walk = (w: World, ticks: number) => {
    for (let i = 0; i < ticks && w.challenges.active; i++) {
      const p = w.players[0]!;
      const goal = w.challenges.goal ?? p;
      const d = Math.hypot(goal.x - p.x, goal.y - p.y);
      run(w, 1, d > 3 ? { moveX: (goal.x - p.x) / d, moveY: (goal.y - p.y) / d } : {});
    }
  };

  it.each([['lamps', '1'], ['plates', '2']])('%s is won by going where it points', (kind, digit) => {
    const w = open(digit);
    walk(w, challenges[kind as 'lamps'].ticks + 5);
    expect(eventsOf(w, 'challengeWon').map((e) => e.kind)).toEqual([kind]);
  });

  it('a lamp left too long goes out again', () => {
    const w = open('1');
    const [first] = w.challenges.lamps;
    place(w, first!.x, first!.y);
    run(w, 1);
    expect(w.challenges.remaining).toBe(3);
    place(w, 40, 1230);
    run(w, challenges.lamps.burnTicks + 1);
    expect(eventsOf(w, 'lampOut')).toHaveLength(1);
    expect(w.challenges.remaining).toBe(4);
  });

  it('a wrong plate plays the pattern again from the start', () => {
    const w = open('2');
    while (w.challenges.showing > 0) run(w, 1);
    const right = w.challenges.order[0]!;
    const wrong = w.challenges.plates[(right + 1) % 4]!;
    place(w, wrong.x, wrong.y);
    run(w, 1);
    expect(eventsOf(w, 'plateWrong')).toHaveLength(1);
    expect(w.challenges.showing).toBeGreaterThan(0);
  });

  it('the lantern goes out if nobody guards it', () => {
    const w = open('3');
    place(w, 40, 1230);
    run(w, challenges.lantern.ticks + 2, { aim: 2 });
    expect(eventsOf(w, 'challengeFailed')).toHaveLength(1);
  });

  it('nests ignore bullets but burn in gas', () => {
    const w = open('4');
    const [hive] = of(w, 'hive');
    expect(of(w, 'hive')).toHaveLength(challenges.brood.hives);
    place(w, hive!.x, hive!.y + 90);
    run(w, 20, { fire: true, aim: 6 });
    expect(hive!.hp).toBe(enemyData.hive.hp);
    w.spawnEnemy('gas', hive!.x + 30, hive!.y, true);
    w.ignite(hive!.x + 30, hive!.y, 5);
    run(w, 70);
    expect(all(w)).not.toContain(hive);
  });
});

describe('the Blind Auger', () => {
  const fight = (mode: 'normal' | 'metal' = 'normal') => {
    const w = seam({}, 1, mode);
    w.skipToBoss();
    w.godMode = true;
    const boss = w.boss as BlindAuger;
    for (let i = 0; i < 400 && !boss.fighting; i++) run(w, 1);
    return { w, boss };
  };
  const cfg = bossData.blindAuger;

  it('charges where it last heard a shot, not where the player is now', () => {
    const { w, boss } = fight();
    for (let i = 0; i < 600 && boss.worms[0]!.state !== 'warn'; i++) run(w, 1);
    place(w, 100, 300);
    run(w, 2, { fire: true, aim: 2 });
    place(w, 560, 300);
    run(w, 3);
    const { x } = boss.worms[0]!.heard;
    expect(x).toBeLessThan(140);
  });

  it('sheds shots until gas cracks it', () => {
    const { w, boss } = fight();
    expect(boss.armored).toBe(true);
    const before = boss.hp;
    boss.hit(100, 'shot', w);
    expect(before - boss.hp).toBeCloseTo(100 * cfg.armor);
    w.spawnEnemy('gas', boss.x, boss.y, false);
    w.ignite(boss.x, boss.y, 5);
    run(w, 30);
    expect(boss.cracked).toBeGreaterThan(0);
    expect(eventsOf(w, 'bossCracked')).toHaveLength(1);
  });

  it('sets off gas it charges through', () => {
    const { w, boss } = fight();
    for (let i = 0; i < 900 && boss.worms[0]!.state !== 'charge'; i++) {
      w.enemies.count = 0;
      run(w, 1);
    }
    const [head] = boss.worms[0]!.segments;
    w.spawnEnemy('gas', head!.x + Math.cos(boss.worms[0]!.heading) * 40, head!.y + Math.sin(boss.worms[0]!.heading) * 40, false);
    run(w, 40);
    expect(boss.cracked).toBeGreaterThan(0);
  });

  it('breaks in two at exactly half health, whatever hits it, and dies once', () => {
    for (const mode of ['normal', 'metal'] as const) {
      const { w, boss } = fight(mode);
      boss.hit(1e6, 'charge', w);
      if (!boss.split) boss.hit(1e6, 'gas', w);
      expect(boss.split).toBe(true);
      expect(boss.hp).toBeCloseTo(boss.maxHp / 2);
      expect(boss.worms).toHaveLength(2);
      expect(boss.worms.every((o) => o.segments.length === cfg.halfSegments)).toBe(true);
      run(w, 300);
      boss.hit(1e6, 'charge', w);
      expect(eventsOf(w, 'bossDefeated')).toHaveLength(1);
      run(w, cfg.defeatTicks + 2);
      expect(w.status).toBe('cleared');
    }
  });

  it('stays in the arena and keeps the gas coming', () => {
    const { w, boss } = fight();
    for (let i = 0; i < 3000; i++) {
      run(w, 1);
      if (i === 1500) boss.hit(1e6, 'charge', w), boss.hit(1e6, 'gas', w);
      for (const worm of boss.worms) {
        expect(worm.segments[0]!.x).toBeGreaterThan(20);
        expect(worm.segments[0]!.x).toBeLessThan(620);
        expect(worm.segments[0]!.y).toBeGreaterThan(20);
        expect(worm.segments[0]!.y).toBeLessThan(345);
      }
    }
    expect(eventsOf(w, 'gasVent').length).toBeGreaterThan(3);
  });
});

it('a lamp does not shine through walls', () => {
  const w = seam({ '10,33': '#' });
  const p = at(w, 10, 36);
  run(w, 1, { aim: 6 });
  expect(w.inLamplight(p.x, p.y - 64)).toBe(true);
  expect(w.inLamplight(p.x, p.y - 150)).toBe(false);
});

it('a lurker from behind catches up instead of being forgotten', () => {
  const w = seam();
  at(w, 10, 30);
  const e = w.spawnEnemy('lurker', 320, w.camY + 360 + 120, false)!;
  run(w, 5);
  expect(all(w)).toContain(e);
});

it('waiting on the first plate counts as soon as the pattern ends', () => {
  const w = seam({ '10,30': '2' });
  w.camY = w.prevCamY = 30.5 * TILE - 205;
  at(w, 10, 30);
  run(w, 2);
  const first = w.challenges.plates[w.challenges.order[0]!]!;
  place(w, first.x, first.y);
  w.godMode = true;
  while (w.challenges.showing > 0) run(w, 1);
  run(w, 2);
  expect(w.challenges.repeated).toBe(1);
});
