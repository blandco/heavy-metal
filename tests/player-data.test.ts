import { describe, expect, it } from 'vitest';
import { fromAccount, joinAccount, mergePlayer, mergeScores, samePlayer, toAccount, type PlayerData } from '../src/account/player-data';
import { parseScores } from '../src/scores';

const LOOK = { avatar: 'diver', unworn: '' } as const;
const run = (score: number, name = 'AAA', players = 1) => ({ name, score, players });
const data = (over: Partial<PlayerData> = {}): PlayerData => ({
  scores: [], metalScores: [], deepest: 0, beaten: [], settings: { ...LOOK, crt: false, mouseAim: false, music: 0.5, sfx: 0.5 }, settingsChanged: false, ...over,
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

  it('takes the account settings unless they were changed here', () => {
    const loud = { ...LOOK, crt: true, mouseAim: true, music: 1, sfx: 1 };
    expect(mergePlayer(data(), data({ settings: loud })).settings).toEqual(loud);
    expect(mergePlayer(data({ settings: loud, settingsChanged: true }), data()).settings).toEqual(loud);
  });

  it('settles: merging the result again changes nothing', () => {
    const a = data({ scores: [run(5), run(50, 'B')], deepest: 1 });
    const b = data({ scores: [run(9)] });
    const merged = mergePlayer(a, b);
    expect(samePlayer(mergePlayer(merged, b), merged)).toBe(true);
    expect(samePlayer(mergePlayer(a, merged), merged)).toBe(true);
    expect(samePlayer(a, b)).toBe(false);
  });
});

describe('trophies in the account', () => {
  it('keeps every boss beaten on either side, even ones this build does not know', () => {
    const merged = mergePlayer(data({ beaten: ['foreman', 'bossNine'] }), data({ beaten: ['dredger', 'foreman'] }));
    expect(merged.beaten).toEqual(['bossNine', 'dredger', 'foreman']);
    expect(samePlayer(merged, data({ beaten: ['dredger', 'foreman'] }))).toBe(false);
  });

  it('settings from before avatars do not undo the look chosen elsewhere', () => {
    const old = data({ settings: { ...data().settings, music: 1, avatar: null, unworn: null }, settingsChanged: true });
    const account = data({ settings: { ...data().settings, avatar: 'welder', unworn: 'dredger' } });
    expect(mergePlayer(old, account).settings).toMatchObject({ music: 1, avatar: 'welder', unworn: 'dredger' });
  });

  it('credits a version 1 account with the bosses above its deepest shaft, and rewrites it', () => {
    const { beaten: _, ...v1 } = toAccount(data({ deepest: 2 }));
    const { merged, write } = joinAccount(data(), { ...v1, version: 1, settings: { crt: false, mouseAim: false, music: 0.5, sfx: 0.5 } });
    expect(merged.beaten).toEqual(['dredger', 'foundryHeart']);
    expect(write).toMatchObject({ version: 2, beaten: 'dredger,foundryHeart', settings: { avatar: 'diver', unworn: '' } });
    expect(joinAccount(merged, write!).write).toBeNull();
  });

  it('does not credit a version 2 account, and refuses a newer one', () => {
    expect(joinAccount(data(), toAccount(data({ deepest: 2 }))).merged.beaten).toEqual([]);
    expect(() => joinAccount(data(), { ...toAccount(data()), version: 3 })).toThrow('Reload');
  });

  it('drops damaged names', () => {
    expect(fromAccount({ ...toAccount(data()), beaten: 'dredger,<b>,,foreman,9x' }).beaten).toEqual(['dredger', 'foreman']);
  });
});

describe('the account document', () => {
  it('comes back the same', () => {
    const d = data({ scores: [run(300, 'A B', 2), run(5, ' ')], metalScores: [run(1)], deepest: 1 });
    expect(fromAccount(toAccount(d))).toEqual(d);
    expect(fromAccount(toAccount(data()))).toEqual(data());
  });

  it('becomes safe data when damaged', () => {
    const d = fromAccount({ scores: '<b>|1|1,AAA|8|1,AAA|x|1,,AAA|3|9', metalScores: 7, deepest: -4, settings: { music: 7 } });
    expect(d).toEqual({ scores: [run(8)], metalScores: [], deepest: 0, beaten: [], settings: { avatar: null, unworn: null, crt: false, mouseAim: false, music: 1, sfx: 0.8 }, settingsChanged: false });
  });
});
