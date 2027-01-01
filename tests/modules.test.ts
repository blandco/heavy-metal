import { describe, expect, it } from 'vitest';
import modulesData from '../src/data/modules.json';
import bossData from '../src/data/bosses.json';
import { MODULE_IDS, ModuleSet } from '../src/sim/modules';
import { World } from '../src/sim/world';
import { eventsOf, room, roomData, run } from './helpers';

describe('ModuleSet', () => {
  it('completes with four different modules', () => {
    const m = new ModuleSet();
    for (const id of MODULE_IDS) {
      expect(m.complete).toBe(false);
      expect(m.add(id)).toBe(true);
      expect(m.add(id)).toBe(false);
    }
    expect(m.complete).toBe(true);
  });

  it('gives perks only while carried', () => {
    const m = new ModuleSet();
    expect([m.fireIntervalScale, m.rangeScale, m.speedScale, m.chargeRestockTicks]).toEqual([1, 1, 1, 0]);
    MODULE_IDS.forEach((id) => m.add(id));
    expect(m.fireIntervalScale).toBeLessThan(1);
    expect(m.rangeScale).toBeGreaterThan(1);
    expect(m.speedScale).toBeGreaterThan(1);
    expect(m.chargeRestockTicks).toBeGreaterThan(0);
    m.clear();
    expect(m.speedScale).toBe(1);
  });

  it('drops exactly one held module, or none when empty', () => {
    const m = new ModuleSet();
    expect(m.dropOne(0.5)).toBeNull();
    m.add('coil');
    m.add('core');
    expect(m.dropOne(0.99)).toBe('core');
    expect(m.dropOne(1)).toBe('coil');
    expect(m.count).toBe(0);
  });

  it('rewards the preferred module, else one that is truly missing', () => {
    const m = new ModuleSet();
    expect(m.nextReward('lens')).toBe('lens');
    m.add('lens');
    expect(m.nextReward('lens')).toBe('coil');
    expect(m.nextReward('lens', ['coil'])).toBe('piston');
    MODULE_IDS.forEach((id) => m.add(id));
    expect(m.nextReward('lens')).toBeNull();
  });
});

describe('HEAVY METAL', () => {
  it('freezes play and runs its beats in order, with 150ms of silence', () => {
    const w = room();
    const e = w.spawnEnemy('turret', 100, w.camY + 100, false)!;
    w.shootEnemyBullet(300, w.camY + 60, 0, 100);
    w.grantAllModules();
    const frozenTick = w.tick;
    const bulletX = w.enemyBullets.items[0]!.x;
    const at: Record<string, number> = {};
    for (let i = 0; w.sequence && i < 1000; i++) {
      w.events.length = 0;
      expect(w.enemyBullets.items[0]!.x).toBe(bulletX);
      w.step([null]);
      for (const ev of w.events) {
        if (ev.type.startsWith('sequence')) at[ev.type + ('index' in ev ? ev.index : 'word' in ev ? ev.word : '')] = i;
      }
    }
    expect(w.tick).toBe(frozenTick);
    expect(at.sequenceStarted).toBe(0);
    expect(((at.sequenceSlam0! - at.sequenceMusicCut!) * 1000) / 60).toBeCloseTo(150);
    expect(at.sequenceSlam3!).toBeLessThan(at.sequenceName0!);
    expect(at.sequenceName1! - at.sequenceName0!).toBe(w.secondBeatTicks);
    expect(at.sequenceEnded!).toBeGreaterThan(at.sequenceName1!);
    expect(e.hp).toBe(0);
    expect(w.enemyBullets.count).toBe(0);
    expect(w.modules.count).toBe(0);
  });

  it('lasts 20 seconds and shields only the wielder', () => {
    const w = new World(roomData(), 2);
    w.grantAllModules(1);
    while (w.sequence) w.step([null, null]);
    expect(w.superWeapon!.owner).toBe(1);
    expect(modulesData.superWeaponTicks).toBe(1200);
    expect(w.isShielded(w.players[1]!)).toBe(true);
    expect(w.isShielded(w.players[0]!)).toBe(false);
    run(w, 1199);
    expect(w.superWeapon).not.toBeNull();
    run(w, 1);
    expect(w.superWeapon).toBeNull();
  });

  it('opens with a blast that hurts the boss, and ends with a moment of grace', () => {
    const w = room();
    w.skipToBoss();
    w.godMode = true;
    run(w, bossData.dredger.introTicks + 5);
    w.godMode = false;
    w.grantAllModules();
    while (w.sequence) w.step([null]);
    expect(w.boss!.hp).toBe(w.boss!.maxHp - modulesData.blastDamage);
    w.superWeapon!.ticksLeft = 1;
    w.players[0]!.invulnerable = 0;
    run(w, 1, { fire: true });
    expect(w.superWeapon).toBeNull();
    expect(w.players[0]!.invulnerable).toBeGreaterThan(0);
  });

  it('destroys scenery that rivets cannot', () => {
    const w = room({ '10,30': '%', '9,30': 'p' });
    const p = w.players[0]!;
    p.y = 36 * 32;
    p.x = 10.4 * 32;
    w.grantAllModules();
    while (w.sequence) w.step([null]);
    run(w, 60, { aim: 6, fire: true });
    expect(w.level.tileAt(10, 30)).toBe(',');
    expect(w.level.tileAt(9, 30)).toBe(',');
  });

  it('hurts the boss up to its cap and cannot finish it', () => {
    const w = room();
    w.skipToBoss();
    run(w, bossData.dredger.introTicks + 5);
    const boss = w.boss!;
    w.superWeapon = { owner: 0, ticksLeft: 1200, bossDamage: 0 };
    for (let i = 0; i < 500; i++) boss.hit(90, 'superWeapon', w);
    expect(boss.hp).toBeCloseTo(boss.maxHp * (1 - modulesData.bossDamageCapFraction));
    boss.hp = 50;
    w.superWeapon.bossDamage = 0;
    for (let i = 0; i < 50; i++) boss.hit(90, 'superWeapon', w);
    expect(boss.hp).toBe(1);
    // Shots still flying when the weapon runs out do nothing either.
    w.superWeapon = null;
    boss.hit(90, 'superWeapon', w);
    expect(boss.hp).toBe(1);
    boss.hit(10, 'shot', w);
    expect(boss.state).toBe('defeated');
    expect(eventsOf(w, 'bossDefeated')).toHaveLength(1);
  });
});

describe('finishing the set at the boss', () => {
  const arena = (held: ('coil' | 'lens' | 'piston' | 'core')[]) => {
    const w = room();
    w.skipToBoss();
    w.godMode = true;
    for (const id of held) w.collectModule(id, 0, 0, 0);
    run(w, bossData.dredger.introTicks + 5);
    return w;
  };
  const chip = (w: ReturnType<typeof arena>, toShare: number) => w.boss!.hit(w.boss!.hp - w.boss!.maxHp * toShare, 'shot', w);

  it('with two modules, the boss gives up the other two and the weapon fires', () => {
    const w = arena(['coil', 'piston']);
    for (const share of [0.85, 0.65]) {
      chip(w, share);
      const item = w.pickups.items[w.pickups.count - 1]!;
      Object.assign(w.players[0]!, { x: item.x, y: item.y });
      run(w, 20);
    }
    expect(eventsOf(w, 'bossDroppedModule').map((e) => e.module)).toEqual(['lens', 'core']);
    expect(w.sequence).not.toBeNull();
    expect(w.boss!.hp).toBeGreaterThan(w.boss!.maxHp * 0.6);
  });

  it('offers another chance when a drop is missed', () => {
    const w = arena(['coil', 'lens', 'core']);
    Object.assign(w.players[0]!, { x: 60, y: 330 });
    chip(w, 0.85);
    w.pickups.count = 0;
    chip(w, 0.65);
    expect(eventsOf(w, 'bossDroppedModule').map((e) => e.module)).toEqual(['piston', 'piston']);
  });

  it('gives nothing to a team with fewer than two', () => {
    const w = arena(['coil']);
    chip(w, 0.2);
    expect(eventsOf(w, 'bossDroppedModule')).toHaveLength(0);
  });
});
