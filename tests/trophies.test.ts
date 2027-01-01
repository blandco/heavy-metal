import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/levels';
import { TROPHIES, outfitParts, toggleTrophy, wornTrophies, type Trophy } from '../src/trophies';

/** As if a fifth boss gave a second helmet piece. */
const FIVE: Trophy[] = [...TROPHIES, { boss: 'bossFive', from: 'Boss Five', name: 'Crown', spot: 'helmet' }];
const names = (beaten: string[], unworn: string[], all: readonly Trophy[] = TROPHIES) => wornTrophies(beaten, unworn, all).map((t) => t.boss);

describe('trophies', () => {
  it('there is one for every shaft with a boss, in order', () => {
    expect(TROPHIES.map((t) => t.boss)).toEqual(LEVELS.flatMap((l) => l.boss ?? []));
  });

  it('a new one goes on by itself, and one not won never shows', () => {
    expect(names(['dredger', 'foreman', 'mystery'], [])).toEqual(['dredger', 'foreman']);
    expect(names([], [])).toEqual([]);
  });

  it('come off and go back on', () => {
    const off = toggleTrophy('dredger', ['dredger', 'foreman'], []);
    expect(names(['dredger', 'foreman'], off)).toEqual(['foreman']);
    expect(names(['dredger', 'foreman'], toggleTrophy('dredger', ['dredger', 'foreman'], off))).toEqual(['dredger', 'foreman']);
  });

  it('share a spot one at a time, and taking one off leaves the spot empty', () => {
    const won = ['dredger', 'bossFive'];
    expect(names(won, [], FIVE)).toEqual(['bossFive']);
    const older = toggleTrophy('dredger', won, [], FIVE);
    expect(names(won, older, FIVE)).toEqual(['dredger']);
    expect(names(won, toggleTrophy('dredger', won, older, FIVE), FIVE)).toEqual([]);
    expect(names(won, toggleTrophy('bossFive', won, [], FIVE), FIVE)).toEqual([]);
  });

  it('remember choices about trophies this build does not know', () => {
    expect(toggleTrophy('dredger', ['dredger'], ['bossNine'])).toEqual(['bossNine', 'dredger']);
  });

  it('take the place of the plain lamp', () => {
    expect(outfitParts('welder', [])).toEqual(['welder', 'lamp']);
    expect(outfitParts('diver', TROPHIES.filter((t) => t.boss === 'foreman'))).toEqual(['diver', 'foreman']);
  });
});
