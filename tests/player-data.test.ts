import { describe, expect, it } from 'vitest';
import { fromAccount, mergePlayer, mergeScores, samePlayer, toAccount, type PlayerData } from '../src/account/player-data';
import { parseScores } from '../src/scores';

const run = (score: number, name = 'AAA', players = 1) => ({ name, score, players });
const data = (over: Partial<PlayerData> = {}): PlayerData => ({
  scores: [], metalScores: [], deepest: 0, settings: { crt: false, mouseAim: false, music: 0.5, sfx: 0.5 }, settingsAt: 0, ...over,
});

describe('merging scores', () => {
  it('keeps the best ten of both', () => {
    const a = Array.from({ length: 10 }, (_, i) => run(100 + i * 10, 'AAA'));
    const b = Array.from({ length: 10 }, (_, i) => run(105 + i * 10, 'BBB'));
    expect(mergeScores(a, b).map((e) => e.score)).toEqual([195, 190, 185, 180, 175, 170, 165, 160, 155, 150]);
  });

  it('does not repeat a run both sides know, however often it merges', () => {
    const a = [run(300), run(100)];
    const b = [run(300), run(200)];
    const once = mergeScores(a, b);
    expect(once.map((e) => e.score)).toEqual([300, 200, 100]);
    expect(mergeScores(mergeScores(once, b), a)).toEqual(once);
  });

  it('keeps two identical runs made on one device', () => {
    expect(mergeScores([run(300), run(300)], [run(300)])).toHaveLength(2);
  });

  it('gives the same table whichever side comes first', () => {
    const a = [run(300, 'ZED'), run(100, 'BOB', 2)];
    const b = [run(300, 'ANN'), run(100, 'BOB')];
    expect(mergeScores(a, b)).toEqual(mergeScores(b, a));
  });

  it('does not repeat the starting table', () => {
    expect(mergeScores(parseScores(null), parseScores(null))).toHaveLength(parseScores(null).length);
  });
});

describe('merging players', () => {
  it('keeps the deepest shaft and both score tables', () => {
    const merged = mergePlayer(data({ scores: [run(5)], deepest: 1 }), data({ scores: [run(9)], metalScores: [run(7)] }));
    expect(merged.scores.map((e) => e.score)).toEqual([9, 5]);
    expect(merged.metalScores).toEqual([run(7)]);
    expect(merged.deepest).toBe(1);
  });

  it('takes the newer settings, and the account over a guest', () => {
    const loud = { crt: true, mouseAim: true, music: 1, sfx: 1 };
    expect(mergePlayer(data({ settings: loud, settingsAt: 20 }), data({ settingsAt: 10 })).settings).toEqual(loud);
    expect(mergePlayer(data({ settingsAt: 10 }), data({ settings: loud, settingsAt: 20 })).settings).toEqual(loud);
    expect(mergePlayer(data(), data({ settings: loud })).settings).toEqual(loud);
  });

  it('settles: merging the result again changes nothing', () => {
    const a = data({ scores: [run(5), run(50, 'B')], deepest: 1, settingsAt: 4 });
    const b = data({ scores: [run(9)], settingsAt: 2 });
    const merged = mergePlayer(a, b);
    expect(samePlayer(mergePlayer(merged, b), merged)).toBe(true);
    expect(samePlayer(mergePlayer(a, merged), merged)).toBe(true);
    expect(samePlayer(a, b)).toBe(false);
  });
});

describe('the account document', () => {
  it('comes back the same', () => {
    const d = data({ scores: [run(300, 'A B', 2), run(5, ' ')], metalScores: [run(1)], deepest: 1, settingsAt: 99 });
    expect(fromAccount(toAccount(d))).toEqual(d);
    expect(fromAccount(toAccount(data()))).toEqual(data());
  });

  it('becomes safe data when damaged', () => {
    const d = fromAccount({ scores: '<b>|1|1,AAA|8|1,AAA|x|1,,AAA|3|9', metalScores: 7, deepest: -4, settings: { music: 7 }, settingsAt: 'x' });
    expect(d).toEqual({ scores: [run(8)], metalScores: [], deepest: 0, settings: { crt: false, mouseAim: false, music: 1, sfx: 0.8 }, settingsAt: 0 });
  });

  it('a clock far ahead does not make settings stick', () => {
    expect(fromAccount({ settingsAt: Date.now() + 1e10 }).settingsAt).toBeLessThanOrEqual(Date.now());
  });
});
