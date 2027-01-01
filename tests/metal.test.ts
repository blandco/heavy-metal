import { describe, expect, it } from 'vitest';
import bossData from '../src/data/bosses.json';
import metalData from '../src/data/metal.json';
import playerData from '../src/data/player.json';
import { World } from '../src/sim/world';
import { SALT_MINE, eventsOf, roomData, run } from './helpers';

const metalRoom = (players = 1, paint?: Record<string, string>) => new World(roomData(40, paint), players, 1, 'metal');

describe('metal mode', () => {
  it('gives every player the weapon for good', () => {
    const w = metalRoom(2);
    run(w, 1500, { fire: true }, { fire: true });
    const last = eventsOf(w, 'shot').slice(-4);
    expect(last.every((e) => e.kind === 'heavyMetal')).toBe(true);
    expect(new Set(last.map((e) => e.player)).size).toBe(2);
    expect(eventsOf(w, 'superWeaponEnded')).toHaveLength(0);
  });

  it('has no shield, one life and no continue', () => {
    const w = metalRoom();
    const p = w.players[0]!;
    for (let i = 0; i < playerData.armor; i++) {
      p.invulnerable = 0;
      w.shootEnemyBullet(p.x, p.y, 0, 0);
      run(w, 1);
    }
    expect(p.hits).toBe(playerData.armor);
    expect(w.status).toBe('gameover');
  });

  it('lets the weapon finish the boss, which takes far longer to fall', () => {
    const w = metalRoom();
    w.skipToBoss();
    w.godMode = true;
    run(w, bossData.dredger.introTicks + 2);
    expect(w.boss!.maxHp).toBe(bossData.dredger.hp * metalData.bossHpScale);
    w.boss!.hit(w.boss!.maxHp, 'superWeapon', w);
    expect(w.boss!.beaten).toBe(true);
    run(w, bossData.dredger.defeatTicks + 2);
    expect(w.status).toBe('cleared');
  });

  it('pays challenges with a blast and armor instead of a module', () => {
    const w = metalRoom();
    const p = w.players[0]!;
    p.armor = 1;
    w.shootEnemyBullet(p.x, p.y - 100, 0, 0);
    w.awardModule('coil', 320, p.y - 60);
    expect(w.pickups.count).toBe(0);
    expect(w.enemyBullets.count).toBe(0);
    expect(p.armor).toBe(1 + metalData.challengeArmor);
    expect(eventsOf(w, 'superWeaponBlast')).toHaveLength(1);
    w.grantAllModules();
    expect(w.sequence).toBeNull();
  });

  it('leaves normal runs alone', () => {
    const w = new World(SALT_MINE);
    expect([w.metal, w.players[0]!.lives, w.continuesLeft]).toEqual([false, playerData.lives, playerData.continues]);
    expect(w.wields(w.players[0]!)).toBe(false);
  });
});
