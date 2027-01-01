import { describe, expect, it } from 'vitest';
import bossData from '../src/data/bosses.json';
import challenges from '../src/data/challenges.json';
import enemyData from '../src/data/enemies.json';
import playerData from '../src/data/player.json';
import { FoundryHeart } from '../src/sim/bosses/foundry-heart';
import { TILE } from '../src/sim/level';
import { World } from '../src/sim/world';
import { eventsOf, expose, roomData, run } from './helpers';

const PADS = { 1: 'chain', 2: 'lift', 3: 'switches', 4: 'overheat' };
const foundry = (paint: Record<string, string> = {}, players = 1, mode: 'normal' | 'metal' = 'normal') =>
  new World({ ...roomData(40, paint), boss: 'foundryHeart', pads: PADS }, players, 1, mode);
const at = (w: World, col: number, row: number) => {
  const p = w.players[0]!;
  p.x = p.prevX = (col + 0.5) * TILE;
  p.y = p.prevY = (row + 0.5) * TILE;
  return p;
};
const kinds = (w: World) => w.enemies.items.slice(0, w.enemies.count).map((e) => e.kind);

describe('floors', () => {
  it('slag burns, with the usual grace between burns', () => {
    const w = foundry({ '10,33': 's' });
    const p = at(w, 10, 33);
    expose(w);
    run(w, 5);
    expect(p.armor).toBe(playerData.armor - 1);
    run(w, playerData.hurtInvulnerableTicks + 2);
    expect(p.armor).toBe(playerData.armor - 2);
  });

  it('nobody respawns in slag, and a module lost there lands on safe floor', () => {
    const paint = Object.fromEntries(Array.from({ length: 5 }, (_, i) => [`${8 + i},37`, 's']));
    const w = foundry(paint);
    const p = at(w, 10, 37);
    w.modules.add('coil');
    p.armor = 1;
    expose(w);
    run(w, 1);
    const [drop] = eventsOf(w, 'moduleDropped');
    expect(w.level.ruleAtPoint(drop!.x, drop!.y).burns).toBeFalsy();
    run(w, playerData.respawnTicks + 1);
    expect(p.state).toBe('active');
    expect(w.level.ruleAtPoint(p.x, p.y).burns).toBeFalsy();
  });

  it.each([['^', 0, -1], ['v', 0, 1], ['<', -1, 0], ['>', 1, 0]] as const)('belt %s carries a standing player', (tile, dx, dy) => {
    const w = foundry({ '10,33': tile });
    const p = at(w, 10, 33);
    const [x, y] = [p.x, p.y];
    run(w, 10);
    expect(Math.sign(Math.round(p.x - x))).toBe(dx);
    expect(Math.sign(Math.round(p.y - y))).toBe(dy);
  });

  it('a player can always outrun a belt', () => {
    expect(playerData.beltSpeed).toBeLessThan(playerData.speed * 0.6);
  });
});

describe('shieldbearer', () => {
  const setup = () => {
    const w = foundry();
    const p = at(w, 10, 36);
    const e = w.spawnEnemy('bearer', p.x, p.y - 100, false)!;
    e.dir = 2;
    return { w, p, e };
  };

  it('stops shots from the front', () => {
    const { w, e } = setup();
    run(w, 24, { fire: true, aim: 6 });
    expect(e.hp).toBe(enemyData.bearer.hp);
    expect(eventsOf(w, 'shotBlocked').length).toBeGreaterThan(0);
  });

  it('is open from the side, and to a charge from any side', () => {
    const { w, e } = setup();
    e.dir = 0;
    run(w, 20, { fire: true, aim: 6 });
    expect(e.hp).toBeLessThan(enemyData.bearer.hp);
    const other = setup();
    other.w.detonate(other.w.spawnEnemy('powder', other.e.x, other.e.y + 40, false)!, 88, 170, 'cart');
    expect(kinds(other.w)).toEqual([]);
  });
});

describe('slag lobber', () => {
  it('marks a spot, then the shell lands there', () => {
    const w = foundry();
    const p = at(w, 10, 36);
    w.spawnEnemy('lobber', p.x, p.y - 220, false);
    expose(w);
    for (let i = 0; i < 300 && w.lobs.count === 0; i++) run(w, 1);
    expect(w.lobs.count).toBe(2);
    expect(w.lobs.items[0]!.toX).toBeCloseTo(p.x, 0);
    run(w, enemyData.lobber.flightTicks + 1);
    expect(p.armor).toBe(playerData.armor - 1);
  });

  it('moving away in time avoids it, and up close it holds fire', () => {
    const w = foundry();
    const p = at(w, 10, 36);
    w.spawnEnemy('lobber', p.x, p.y - 220, false);
    expose(w);
    for (let i = 0; i < 300 && w.lobs.count === 0; i++) run(w, 1);
    run(w, enemyData.lobber.flightTicks + 15, { moveX: 1 });
    expect(p.armor).toBe(playerData.armor);
    const near = foundry();
    const q = at(near, 10, 36);
    // Cornered, so it cannot back out of range.
    near.spawnEnemy('lobber', q.x, q.y - 40, false);
    const lobbed = () => near.lobs.count;
    for (let i = 0; i < 60; i++) run(near, 1);
    expect(lobbed()).toBe(0);
  });
});

describe('spark mites', () => {
  it('burst beside a player, scoring nothing', () => {
    const w = foundry();
    const p = at(w, 10, 36);
    w.spawnEnemy('mite', p.x, p.y - 90, false);
    expose(w);
    run(w, 120);
    expect(p.armor).toBe(playerData.armor - 1);
    expect(w.enemies.count).toBe(0);
    expect(w.score.value).toBe(0);
  });

  it('one shot stops one', () => {
    const w = foundry();
    const p = at(w, 10, 36);
    w.spawnEnemy('mite', p.x + 6, p.y - 60, false);
    run(w, 14, { fire: true, aim: 6 });
    expect(w.enemies.count).toBe(0);
    expect(p.armor).toBe(playerData.armor);
  });
});

describe('challenges', () => {
  const start = (digit: string) => {
    const w = foundry({ '10,33': digit });
    at(w, 10, 33);
    w.godMode = true;
    run(w, 1);
    expect(w.challenges.active).not.toBeNull();
    return w;
  };
  const won = (w: World) => eventsOf(w, 'challengeWon').length;
  const lost = (w: World) => eventsOf(w, 'challengeFailed').length;

  it('chain: hulks shrug off shots, charges and the superWeapon, and fall to carts', () => {
    const w = start('1');
    const husks = () => w.enemies.items.slice(0, w.enemies.count).filter((e) => e.kind === 'husk');
    expect(husks()).toHaveLength(challenges.chain.husks);
    w.grantAllModules();
    run(w, 400);
    expect(husks()).toHaveLength(challenges.chain.husks);
    while (husks().length > 0) {
      const h = husks()[0]!;
      w.detonate(w.spawnEnemy('powder', h.x + 20, h.y, false)!, 88, 170, 'cart');
    }
    run(w, 1);
    expect(won(w)).toBe(1);
  });

  it('chain: every run with a hulk beside it gets another cart', () => {
    const w = start('1');
    for (let i = 0; i < 6; i++) {
      run(w, challenges.chain.cartGapTicks * 2);
      const carts = w.enemies.items.slice(0, w.enemies.count).filter((e) => e.kind === 'powder');
      expect(carts.length).toBeGreaterThan(0);
      for (const c of carts) w.detonate(c, 1, 0, 'cart');
    }
  });

  it('lift: left alone it is wrecked; kept clear it holds', () => {
    const w = start('2');
    run(w, challenges.lift.ticks);
    expect(lost(w)).toBe(1);
    const held = start('2');
    for (let i = 0; i < challenges.lift.ticks; i++) {
      held.removeChallengeEnemies();
      run(held, 1);
    }
    expect(won(held)).toBe(1);
    expect(held.challenges.decoy).toBeNull();
  });

  it('switches: only the lit one counts, and all in order wins', () => {
    const w = start('3');
    const spots = w.challenges.switches.map((s) => ({ ...s }));
    expect(spots).toHaveLength(challenges.switches.count);
    const go = (i: number) => {
      Object.assign(w.players[0]!, { x: spots[i]!.x, y: spots[i]!.y });
      run(w, 1);
    };
    go(1);
    expect(w.challenges.remaining).toBe(4);
    for (const i of [0, 1, 2, 3]) go(i);
    expect(won(w)).toBe(1);
  });

  it('switches: doing nothing loses', () => {
    const w = start('3');
    run(w, challenges.switches.ticks);
    expect(lost(w)).toBe(1);
  });

  it('overheat: staying on the island wins, standing in the slag loses', () => {
    const w = start('4');
    for (let i = 0; i < challenges.overheat.ticks && w.challenges.ring; i++) {
      Object.assign(w.players[0]!, { x: w.challenges.ring.x, y: w.challenges.ring.y });
      run(w, 1);
    }
    expect(won(w)).toBe(1);
    const burned = start('4');
    burned.godMode = false;
    burned.players[0]!.armor = 9;
    at(burned, 2, 36);
    run(burned, challenges.overheat.ticks);
    expect(lost(burned)).toBe(1);
  });
});

describe('challenge fairness', () => {
  // The camera can hold a pad anywhere between its two edges, above all in co-op.
  it.each([-6, 2, 60, 205, 340, 356, 366])('a pad %i pixels below the top still sets its full task', (offset) => {
    for (const [kind, count] of [['chain', 3], ['switches', 4], ['shatter', 5]] as const) {
      const w = new World({ ...roomData(40, { '10,25': '1' }), pads: { 1: kind } }, 1, 7);
      w.cameraLocked = true;
      w.camY = w.prevCamY = 25.5 * TILE - offset;
      at(w, 10, 25);
      run(w, 1);
      if (!w.challenges.active) at(w, 10, 25);
      run(w, 1);
      expect(eventsOf(w, 'challengeWon')).toHaveLength(0);
      if (w.challenges.active) expect(w.challenges.remaining).toBe(count);
    }
  });

  it('never puts a switch under a parked cart', () => {
    for (let seed = 1; seed < 40; seed++) {
      const w = new World({ ...roomData(40, { '10,33': '1', '5,33': 'x', '14,31': 'x', '8,36': 'x' }), pads: { 1: 'switches' } }, 1, seed);
      run(w, 1);
      at(w, 10, 33);
      run(w, 1);
      for (const s of w.challenges.switches) {
        for (let i = 0; i < w.enemies.count; i++) {
          const e = w.enemies.items[i]!;
          expect(Math.hypot(e.x - s.x, e.y - s.y)).toBeGreaterThan(40);
        }
      }
    }
  });

  it('overheat counts burns, not bullets', () => {
    const w = foundry({ '10,33': '4' });
    const p = at(w, 10, 33);
    run(w, 1);
    p.armor = 9;
    for (let i = 0; i < 4; i++) {
      p.invulnerable = 0;
      w.hurtPlayer(p);
      run(w, 1);
    }
    expect(w.challenges.remaining).toBe(challenges.overheat.maxBurns);
  });

  it('pays for a challenge machine on the first try only', () => {
    const w = foundry({ '10,33': '2' });
    const kill = () => {
      at(w, 10, 33);
      run(w, 1);
      const before = w.score.value;
      const e = w.spawnEnemy('mite', 320, w.camY + 60, true)!;
      w.detonate(e, 1, 0, 'cart');
      return w.score.value - before;
    };
    expect(kill()).toBeGreaterThan(0);
    w.challenges.decoy!.hp = 0;
    run(w, challenges.retryTicks + 2);
    expect(kill()).toBe(0);
  });

  it('a pad with no challenge named fails at load', () => {
    expect(() => new World({ ...roomData(40, { '10,33': '4' }), pads: { 1: 'chain' } })).toThrow(/pad 4/);
  });

  it('a player killed by slag does not fire that tick', () => {
    const w = foundry({ '10,33': 's' });
    const p = at(w, 10, 33);
    p.armor = 1;
    expose(w);
    run(w, 1, { fire: true, secondary: true });
    expect(eventsOf(w, 'playerDied')).toHaveLength(1);
    expect(eventsOf(w, 'shot')).toHaveLength(0);
    expect(eventsOf(w, 'chargeThrown')).toHaveLength(0);
  });
});

describe('the Foundry Heart', () => {
  const fight = (mode: 'normal' | 'metal' = 'normal') => {
    const w = foundry({}, 1, mode);
    w.godMode = true;
    w.skipToBoss();
    const boss = w.boss as FoundryHeart;
    while (!boss.fighting) run(w, 1);
    return { w, boss };
  };
  const { crucible, core } = bossData.foundryHeart;

  it('shots glance off until a cart cracks the armor, which then closes again', () => {
    const { w, boss } = fight();
    expect(boss.hit(10, 'shot', w)).toBeCloseTo(10 * crucible.armor);
    w.detonate(w.spawnEnemy('powder', boss.x, boss.y + 70, false)!, 88, 170, 'cart');
    expect(boss.armored).toBe(false);
    expect(boss.hit(10, 'shot', w)).toBe(10);
    run(w, crucible.crackTicks);
    expect(boss.armored).toBe(true);
  });

  it('can be beaten without a single cart', () => {
    const { w, boss } = fight();
    while (boss.stage === 1) boss.hit(50, 'shot', w);
    expect(boss.stage).toBe(2);
  });

  it('bursts into the Core with a fresh bar, and only then can be finished', () => {
    const { w, boss } = fight();
    boss.hit(99999, 'cart', w);
    expect(boss.stage).toBe(2);
    expect(boss.fighting).toBe(false);
    expect(boss.hp).toBe(core.hp);
    expect(boss.hit(99999, 'shot', w)).toBe(0);
    run(w, bossData.foundryHeart.burstTicks + 1);
    expect(boss.fighting).toBe(true);
    boss.hit(99999, 'shot', w);
    run(w, core.defeatTicks + 2);
    expect(w.status).toBe('cleared');
  });

  it('one HEAVY METAL cannot carry its damage cap over, nor finish either stage', () => {
    const { w, boss } = fight();
    w.superWeapon = { owner: 0, ticksLeft: 600, bossDamage: 0 };
    for (let i = 0; i < 500; i++) boss.hit(500, 'superWeapon', w);
    expect(boss.stage).toBe(1);
    boss.hit(99999, 'cart', w);
    run(w, bossData.foundryHeart.burstTicks + 1);
    w.superWeapon ??= { owner: 0, ticksLeft: 600, bossDamage: 0 };
    for (let i = 0; i < 500; i++) boss.hit(500, 'superWeapon', w);
    expect(boss.stage).toBe(2);
    expect(boss.beaten).toBe(false);
  });

  it('knocks loose missing modules in both stages', () => {
    const { w, boss } = fight();
    w.modules.add('coil');
    w.modules.add('lens');
    boss.hit(boss.hp * 0.9, 'cart', w);
    expect(eventsOf(w, 'bossDroppedModule').length).toBeGreaterThan(0);
  });

  it('runs its whole attack cycle in both stages without a leak', () => {
    const { w, boss } = fight();
    const seen = new Set<string>();
    const watch = (ticks: number) => {
      for (let i = 0; i < ticks; i++) {
        seen.add(boss.state);
        w.step([]);
        w.events.length = 0;
      }
    };
    watch(1500);
    expect(kinds(w).filter((k) => k === 'powder').length).toBeLessThanOrEqual(crucible.carts.max);
    boss.hit(99999, 'cart', w);
    watch(2500);
    for (const s of ['spray', 'carts', 'warnPour', 'pour', 'rest', 'burst', 'stalk', 'spiral', 'warnLeap', 'leap', 'stuck']) expect(seen).toContain(s);
    expect(boss.x).toBeGreaterThan(60);
    expect(boss.x).toBeLessThan(580);
  });

  it('a pour always leaves room to stand between its lanes', () => {
    const { w, boss } = fight();
    for (let i = 0; i < 3000; i++) {
      w.step([]);
      const edges = boss.lanes.map((l) => l.x).sort((a, b) => a - b);
      edges.slice(1).forEach((x, k) => expect(x - edges[k]! - crucible.pour.laneWidth).toBeGreaterThan(playerData.hurtRadius * 2));
    }
  });
});

describe('going down', () => {
  it('carries score, lives, continues, charges, weapon and modules, with full armor', () => {
    const w = foundry({}, 2);
    w.score.add(1234);
    w.continuesLeft = 1;
    w.modules.add('lens');
    Object.assign(w.players[0]!, { lives: 1, armor: 1, charges: 5, weapon: 'brineCutter' });
    w.players[1]!.state = 'out';
    w.players[1]!.lives = 0;
    const next = new World(roomData(), 1, 2, 'normal', w.pack());
    expect(next.score.value).toBe(1234);
    expect(next.continuesLeft).toBe(1);
    expect(next.modules.has('lens')).toBe(true);
    expect(next.players[0]).toMatchObject({ lives: 1, armor: playerData.armor, charges: 5, weapon: 'brineCutter' });
    expect(next.players[1]).toMatchObject({ state: 'active', lives: 1 });
  });

  it('metal stays on one life, and a fallen partner stays down', () => {
    const w = foundry({}, 2, 'metal');
    const { lives } = w.players[0]!;
    w.players[1]!.state = 'out';
    const next = new World(roomData(), 1, 2, 'metal', w.pack());
    expect(next.players[0]!.lives).toBe(lives);
    expect(next.players[1]!.state).toBe('out');
    expect(next.continuesLeft).toBe(0);
  });
});
