import { describe, expect, it } from 'vitest';
import enemyData from '../src/data/enemies.json';
import { eventsOf, expose, room, run } from './helpers';

const cfg = enemyData.powder;

describe('powder carts', () => {
  it('light a fuse when shot, then clear nearby machines and crates', () => {
    const w = room({ '10,32': 'k' });
    const p = w.players[0]!;
    const cart = w.spawnEnemy('powder', p.x + 6, p.y - 130, false)!;
    const near = w.spawnEnemy('turret', cart.x + 60, cart.y, false)!;
    const far = w.spawnEnemy('turret', cart.x + 200, cart.y, false)!;
    run(w, 60, { fire: true });
    expect(eventsOf(w, 'fuseLit')).toHaveLength(1);
    run(w, cfg.fuseTicks);
    const dead = eventsOf(w, 'enemyKilled').map((e) => e.kind).sort();
    expect(dead).toEqual(['powder', 'turret']);
    expect(near.hp).toBeLessThanOrEqual(0);
    expect(far.hp).toBe(far.maxHp);
  });

  it('chain to each other', () => {
    const w = room();
    w.godMode = true;
    const [a] = [0, 1, 2].map((i) => w.spawnEnemy('powder', 100 + i * 80, w.camY + 60, false)!);
    w.detonate(a!, cfg.blastRadius, cfg.blastDamage, 'cart');
    run(w, cfg.chainFuseTicks * 2 + 4);
    expect(eventsOf(w, 'explosion')).toHaveLength(3);
  });

  it('hurt players standing too close, once', () => {
    const w = room();
    const p = w.players[0]!;
    expose(w);
    const cart = w.spawnEnemy('powder', p.x, p.y - 50, false)!;
    w.detonate(cart, cfg.blastRadius, cfg.blastDamage, 'cart');
    expect(p.hits).toBe(1);
  });

  it('turn round at the end of the rail and never leave it', () => {
    const w = room({ '5,34': '=', '6,34': 'X', '7,34': '=', '8,34': '=' });
    run(w, 1);
    const cart = w.enemies.items[0]!;
    const xs: number[] = [];
    for (let i = 0; i < 600; i++) {
      run(w, 1);
      xs.push(cart.x);
      expect(cart.y).toBe(34.5 * 32);
    }
    expect(Math.min(...xs)).toBeGreaterThan(5 * 32);
    expect(Math.max(...xs)).toBeLessThan(9 * 32);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(50);
  });

  it('are solid but harmless to touch', () => {
    const w = room();
    const p = w.players[0]!;
    expose(w);
    const cart = w.spawnEnemy('powder', p.x, p.y - 60, false)!;
    run(w, 60, { moveY: -1 });
    expect(p.y).toBeGreaterThan(cart.y);
    expect(p.hits).toBe(0);
  });
});
