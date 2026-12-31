import { describe, expect, it } from 'vitest';
import { MAX_SCORES, insertScore, parseScores, rankOf } from '../src/scores';
import { parseSettings } from '../src/settings';

const table = [500, 300, 100].map((score) => ({ name: 'AAA', score, players: 1 }));

describe('high scores', () => {
  it('ranks new scores below ties', () => {
    expect(rankOf(table, 600)).toBe(0);
    expect(rankOf(table, 300)).toBe(2);
    expect(rankOf(table, 50)).toBe(3);
    expect(rankOf(table, 0)).toBe(-1);
  });

  it('keeps at most ten', () => {
    let t = table;
    for (let i = 0; i < 20; i++) t = insertScore(t, { name: 'BBB', score: 1000 + i, players: 1 });
    expect(t).toHaveLength(MAX_SCORES);
    expect(t[0]!.score).toBe(1019);
    expect(rankOf(t, 5)).toBe(-1);
  });

  it('survives corrupt storage', () => {
    expect(parseScores('{nope').length).toBeGreaterThan(0);
    expect(parseScores('[{"name":"ABC","score":"x","players":1},{"name":"OK","score":5,"players":2}]')).toEqual([{ name: 'OK', score: 5, players: 2 }]);
  });
});

it('settings ignore bad values', () => {
  const s = parseSettings('{"quality":"ultra","crt":"yes","music":9,"sfx":0.3}');
  expect(s.quality).toBe('high');
  expect(s.crt).toBe(false);
  expect(s.music).toBe(1);
  expect(s.sfx).toBe(0.3);
  expect(parseSettings('null').quality).toBe('high');
});
