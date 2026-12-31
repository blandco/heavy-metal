import { describe, expect, it } from 'vitest';
import challenges from '../src/data/challenges.json';
import bossData from '../src/data/bosses.json';
import enemyData from '../src/data/enemies.json';
import { eventsOf, room, run } from './helpers';
import type { World } from '../src/sim/world';

const onPad = (char: string) => {
  const w = room({ '10,33': char });
  w.players[0]!.x = 10.5 * 32;
  w.players[0]!.y = 33.5 * 32;
  run(w, 1);
  expect(w.challenges.active).not.toBeNull();
  return w;
};
const killChallengeEnemies = (w: World) => {
  for (let i = w.enemies.count - 1; i >= 0; i--) if (w.enemies.items[i]!.challenge) w.enemies.release(i);
};

describe('challenges', () => {
  it('shatter: breaking every crystal wins the coil', () => {
    const w = onPad('1');
    expect(w.challenges.remaining).toBe(challenges.shatter.targets);
    killChallengeEnemies(w);
    run(w, 60);
    expect(w.modules.has('coil')).toBe(true);
  });

  it('shatter: running out of time fails, and the pad comes back', () => {
    const w = onPad('1');
    const p = w.players[0]!;
    p.x = 64;
    run(w, challenges.shatter.ticks);
    expect(eventsOf(w, 'challengeFailed')).toHaveLength(1);
    expect(w.enemies.count).toBe(0);
    run(w, challenges.retryTicks);
    expect(w.challenges.pads[0]!.state).toBe('ready');
  });

  it('nest: any hit fails it', () => {
    const w = onPad('2');
    run(w, 10);
    w.players[0]!.invulnerable = 0;
    w.shootEnemyBullet(w.players[0]!.x, w.players[0]!.y, 0, 1);
    run(w, 1);
    expect(eventsOf(w, 'challengeFailed')).toHaveLength(1);
  });

  it('nest: a hit on the winning tick still fails', () => {
    const w = onPad('2');
    run(w, 150);
    killChallengeEnemies(w);
    w.players[0]!.hits++;
    run(w, 1);
    expect(eventsOf(w, 'challengeFailed')).toHaveLength(1);
    expect(eventsOf(w, 'challengeWon')).toHaveLength(0);
  });

  it('winning pays points', () => {
    const w = onPad('1');
    killChallengeEnemies(w);
    run(w, 1);
    expect(w.score.value).toBe(w.challengePoints);
  });

  it('nest: clearing every walker wins the lens', () => {
    const w = onPad('2');
    w.godMode = true;
    for (let i = 0; i < 300 && w.challenges.active; i++) {
      run(w, 1);
      killChallengeEnemies(w);
    }
    run(w, 60);
    expect(w.modules.has('lens')).toBe(true);
  });

  it('flood: staying in the ring wins, leaving it fails', () => {
    const w = onPad('3');
    w.godMode = true;
    while (w.challenges.active) {
      const ring = w.challenges.ring!;
      w.players[0]!.x = ring.x;
      w.players[0]!.y = ring.y;
      run(w, 1);
    }
    run(w, 60);
    expect(w.modules.has('piston')).toBe(true);

    const lost = onPad('3');
    lost.players[0]!.x = 64;
    run(lost, challenges.flood.graceTicks + 1);
    expect(eventsOf(lost, 'challengeFailed')).toHaveLength(1);
  });

  it('cart: destroying it wins the core', () => {
    const w = onPad('4');
    killChallengeEnemies(w);
    run(w, 60);
    expect(w.modules.has('core')).toBe(true);
  });

  it('holds the camera until it ends', () => {
    const w = onPad('1');
    const cam = w.camY;
    run(w, 100, { moveY: -1 });
    expect(w.camY).toBe(cam);
  });
});

describe('enemies', () => {
  it('walkers close in, stop to aim, then shoot', () => {
    const w = room();
    w.godMode = true;
    const e = w.spawnEnemy('walker', 320, w.camY + 40, false)!;
    const y = e.y;
    run(w, 200);
    expect(e.y).toBeGreaterThan(y + 20);
    expect(eventsOf(w, 'enemyShot').length).toBeGreaterThan(0);
  });

  it('turrets never move and fire bursts', () => {
    const w = room();
    w.godMode = true;
    const e = w.spawnEnemy('turret', 200, w.camY + 60, false)!;
    run(w, 200);
    expect([e.x, e.y]).toEqual([200, w.camY + 60]);
    expect(eventsOf(w, 'enemyShot')).toHaveLength(enemyData.turret.burst);
  });

  it('burrowed drills ignore bullets but not depth charges, and warn before erupting', () => {
    const w = room();
    w.godMode = true;
    const e = w.spawnEnemy('drill', 320, w.camY + 100, false)!;
    let warned = -1;
    let erupted = -1;
    for (let i = 0; i < 400 && erupted < 0; i++) {
      run(w, 1, { fire: true, aim: 6 });
      if (e.state === 'burrow') expect(e.hp).toBe(e.maxHp);
      if (warned < 0 && eventsOf(w, 'drillWarn').length) warned = i;
      if (eventsOf(w, 'drillErupt').length) erupted = i;
    }
    expect(erupted - warned).toBe(enemyData.drill.warnTicks);
  });

  it('depth charges reach a burrowed drill', () => {
    const w = room();
    w.godMode = true;
    const p = w.players[0]!;
    const e = w.spawnEnemy('drill', p.x, p.y - 100, false)!;
    e.timer = 9999;
    run(w, 1, { aim: 6, secondary: true });
    for (let i = 0; i < 40; i++) {
      e.x = p.x;
      e.y = p.y - 100;
      run(w, 1);
    }
    expect(e.hp).toBeLessThan(e.maxHp);
  });
});

describe('boss', () => {
  it('uses both attacks and stays in the arena', () => {
    const w = room();
    w.godMode = true;
    w.skipToBoss();
    const seen = new Set<string>();
    for (let i = 0; i < 1600; i++) {
      run(w, 1);
      seen.add(w.boss!.state);
      expect(w.boss!.x).toBeGreaterThanOrEqual(90);
      expect(w.boss!.x).toBeLessThanOrEqual(550);
    }
    for (const s of ['sweep', 'track', 'lock', 'charge', 'stuck', 'return', 'rest']) expect(seen).toContain(s);
  });

  it('clearing it finishes the level with a bonus', () => {
    const w = room();
    w.godMode = true;
    w.skipToBoss();
    run(w, bossData.dredger.introTicks + 2);
    w.boss!.hit(99999, 'shot', w);
    run(w, bossData.dredger.defeatTicks);
    expect(w.status).toBe('cleared');
    expect(w.bonus!.total).toBeGreaterThan(0);
  });

  it('cannot be overturned: machines die with the boss and nobody can be hurt or join', () => {
    const w = room();
    w.skipToBoss();
    w.godMode = true;
    run(w, bossData.dredger.introTicks + 2);
    w.godMode = false;
    const p = w.players[0]!;
    Object.assign(p, { lives: 1, armor: 1, invulnerable: 0 });
    w.continuesLeft = 0;
    w.spawnEnemy('walker', p.x + 20, p.y, false);
    w.boss!.hit(99999, 'shot', w);
    expect(w.enemies.count).toBe(0);
    expect(w.addPlayer()).toBeNull();
    for (let i = 0; i < bossData.dredger.defeatTicks; i++) {
      p.invulnerable = 0;
      w.shootEnemyBullet(p.x, p.y, 0, 1);
      run(w, 1);
    }
    expect(w.status).toBe('cleared');
  });

  it('has no safe corner', () => {
    for (const spot of [{ x: 590, y: 60 }, { x: 50, y: 60 }, { x: 590, y: 330 }, { x: 50, y: 330 }, { x: 320, y: 330 }]) {
      const w = room();
      w.skipToBoss();
      const p = w.players[0]!;
      for (let i = 0; i < 60 * 30 && p.hits === 0; i++) {
        Object.assign(p, spot);
        run(w, 1);
      }
      expect(p.hits, JSON.stringify(spot)).toBeGreaterThan(0);
    }
  });
});
