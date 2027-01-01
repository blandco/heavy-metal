import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import rules from '../../firestore.rules?raw';
import { toAccount } from '../../src/account/player-data';

let env: RulesTestEnvironment;
beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-heavy-metal-rules', firestore: { rules } });
});
beforeEach(() => env.clearFirestore());
afterAll(() => env.cleanup());

const as = (uid: string, verified = true) => env.authenticatedContext(uid, { email_verified: verified }).firestore();
const FULL = Array.from({ length: 10 }, (_, i) => ({ name: 'ANN', score: 9_999_999_990 + i, players: 2 }));
/** As many names as a list holds, each as long as they get. */
const NAMES = Array.from({ length: 40 }, (_, i) => `b${'X'.repeat(21)}${String(i).padStart(2, '0')}`);
const settings = { crt: false, mouseAim: true, music: 1, sfx: 0.35, avatar: 'prospector', unworn: NAMES.join(',') } as const;
const player = (over: object = {}) => ({
  // Written by the game's own code, with both tables as full as they get.
  ...toAccount({ scores: FULL, metalScores: FULL, deepest: 1, beaten: NAMES, settings, settingsChanged: false }), updatedAt: serverTimestamp(), ...over,
});
const save = (data: object, uid = 'ann', db = as('ann')) => setDoc(doc(db, 'players', uid), data);

describe('a player', () => {
  it('can save, change, read and delete their own data', async () => {
    await assertSucceeds(save(player()));
    await assertSucceeds(save(player({ deepest: 2 })));
    await assertSucceeds(getDoc(doc(as('ann'), 'players', 'ann')));
    await assertSucceeds(deleteDoc(doc(as('ann'), 'players', 'ann')));
  });

  it('can save tables of every size', async () => {
    for (let n = 0; n <= 10; n++) await assertSucceeds(save({ ...player(), ...toAccount({ scores: FULL.slice(0, n), metalScores: FULL.slice(n), deepest: 0, beaten: [], settings: { ...settings, unworn: '' }, settingsChanged: false }) }));
  });

  it('can check for data that does not exist yet', () => assertSucceeds(getDoc(doc(as('ann'), 'players', 'ann'))));
});

describe('everyone else', () => {
  beforeEach(() => save(player()));

  it('cannot read, change or delete it', async () => {
    for (const db of [as('bob'), env.unauthenticatedContext().firestore()]) {
      await assertFails(getDoc(doc(db, 'players', 'ann')));
      await assertFails(save(player(), 'ann', db));
      await assertFails(deleteDoc(doc(db, 'players', 'ann')));
      await assertFails(getDocs(collection(db, 'players')));
    }
  });

  it('an unconfirmed address cannot save', () => assertFails(save(player(), 'eve', as('eve', false))));
  it('nobody can list players, or use any other collection', async () => {
    await assertFails(getDocs(collection(as('ann'), 'players')));
    await assertFails(setDoc(doc(as('ann'), 'other/x'), { a: 1 }));
    await assertFails(setDoc(doc(as('ann'), 'players/ann/more/x'), { a: 1 }));
  });
});

describe('bad data is refused', () => {
  const bad: Record<string, object> = {
    'an extra field': { admin: true },
    'the version before trophies': { version: 1 },
    'a newer version': { version: 3 },
    'an unknown avatar': { settings: { ...settings, avatar: 'robot' } },
    'markup in a boss name': { beaten: 'dredger,<b>' },
    'too many bosses': { beaten: [...NAMES, 'foreman'].join(',') },
    'bosses that are not text': { beaten: ['dredger'] },
    'a damaged list of trophies taken off': { settings: { ...settings, unworn: 'dredger,' } },
    'eleven scores': { scores: Array.from({ length: 11 }, () => 'ANN|5|1').join(',') },
    'a bad last score': { metalScores: 'ANN|5|1,ANN|x|1' },
    'a long name': { scores: 'ANNE|5|1' },
    'markup in a name': { scores: '<b>|5|1' },
    'text after a score': { scores: 'ANN|5|1 hello' },
    'a second line': { scores: 'ANN|5|1\nhello' },
    'a trailing comma': { scores: 'ANN|5|1,' },
    'a negative score': { scores: 'ANN|-5|1' },
    'an absurd score': { scores: 'ANN|99999999999|1' },
    'three players': { scores: 'ANN|5|3' },
    'scores that are not text': { scores: ['ANN|5|1'] },
    'an impossible shaft': { deepest: 100 },
    'volume over the top': { settings: { ...settings, music: 1.5 } },
    'an extra setting': { settings: { ...settings, quality: 'low' } },
    'a made-up time': { updatedAt: new Date(0) },
  };
  for (const [what, over] of Object.entries(bad)) it(what, () => assertFails(save(player(over))));
  it('a missing field', () => {
    const { deepest: _, ...rest } = player();
    return assertFails(save(rest));
  });
});
