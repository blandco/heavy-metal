import { describe, expect, it } from 'vitest';
import scoring from '../src/data/scoring.json';
import { applyDamage, blastDamage, superWeaponBossDamage, hitPlayer } from '../src/sim/damage';
import { Score, clearBonus } from '../src/sim/scoring';

describe('damage', () => {
  it('never overkills and kills once', () => {
    const t = { hp: 15 };
    expect(applyDamage(t, 10)).toEqual({ dealt: 10, killed: false });
    expect(applyDamage(t, 10)).toEqual({ dealt: 5, killed: true });
    expect(applyDamage(t, 10)).toEqual({ dealt: 0, killed: false });
  });

  it('limits super weapon damage to its cap and leaves 1 hp', () => {
    expect(superWeaponBossDamage(1000, 90, 0, 400)).toBe(90);
    expect(superWeaponBossDamage(1000, 90, 350, 400)).toBe(50);
    expect(superWeaponBossDamage(1000, 90, 400, 400)).toBe(0);
    expect(superWeaponBossDamage(30, 90, 0, 400)).toBe(29);
  });

  it('player hits respect shields and grace, then cost a life', () => {
    const p = { armor: 2, lives: 3, invulnerable: 0 };
    expect(hitPlayer(p, true, 60)).toBe('ignored');
    expect(hitPlayer(p, false, 60)).toBe('hurt');
    expect(hitPlayer(p, false, 60)).toBe('ignored');
    p.invulnerable = 0;
    expect(hitPlayer(p, false, 60)).toBe('died');
    expect(p.lives).toBe(2);
  });

  it('blasts fall off to half at the edge', () => {
    expect(blastDamage(0, 60, 80)).toBe(80);
    expect(blastDamage(60, 60, 80)).toBe(40);
    expect(blastDamage(61, 60, 80)).toBe(0);
  });
});

describe('scoring', () => {
  it('raises the multiplier with a chain and caps it', () => {
    const s = new Score();
    for (let i = 0; i < scoring.killsPerMultiplier; i++) expect(s.kill(100)).toBe(100);
    expect(s.kill(100)).toBe(200);
    for (let i = 0; i < 200; i++) s.kill(1);
    expect(s.multiplier).toBe(scoring.maxMultiplier);
  });

  it('drops the chain when time runs out', () => {
    const s = new Score();
    for (let i = 0; i < 8; i++) s.kill(100);
    for (let i = 0; i < scoring.chainTicks - 1; i++) s.tick();
    expect(s.multiplier).toBe(3);
    s.tick();
    expect(s.multiplier).toBe(1);
  });

  it('adds clear, life and time bonuses, never negative', () => {
    expect(clearBonus(2, scoring.parSeconds - 10).total)
      .toBe(scoring.clearPoints + 2 * scoring.lifePoints + 10 * scoring.pointsPerSecondUnderPar);
    expect(clearBonus(0, 9999).total).toBe(scoring.clearPoints);
  });
});
