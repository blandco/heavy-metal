import sprites from '../data/sprites.json';
import type { Boss, BossId } from '../sim/bosses';
import { FoundryHeart } from '../sim/bosses/foundry-heart';
import { settings } from '../settings';
import { flicker, lerp, type ActorSprite, type Frame } from './actor-sprite';
import { actorDepth } from './depth';

const LAMP = 0xffe9b0;
const FLASH_SECONDS = 0.06;
/** A boss is big and hit constantly, so it flashes at most about twice a second. */
const FLASH_GAP = 0.45;

type Look = (sprite: ActorSprite, boss: Boss, f: Frame) => void;

const flashing = (boss: Boss, f: Frame) => boss.flash > 0 && f.time % FLASH_GAP < FLASH_SECONDS;
const jitter = (on: boolean, f: Frame) =>
  on && !f.world.sequence && !settings.reducedEffects ? (Math.floor(f.time * 40) % 2 ? 1 : -1) : 0;

/** One entry per boss. */
export const BOSS_LOOKS: Record<BossId, Look> = {
  dredger(sprite, boss, f) {
    const { x, y } = lerp(boss, f.alpha);
    const look = sprites.boss;
    const fast = boss.state === 'charge' || boss.state === 'lock' ? look.fastFrameTicks : look.frameTicks;
    sprite.use('enemies', look.origin);
    sprite.show(`boss_${boss.enraged ? 'enraged' : 'idle'}_${Math.floor(boss.anim / fast) % look.frames}`,
      x + jitter(boss.state === 'lock' || boss.state === 'defeated', f), y, actorDepth(y + 30, f.camY),
      { glow: boss.state === 'lock' ? 1 : 0.75, flash: flashing(boss, f), shadow: 3 });
    const hot = boss.enraged || boss.state === 'lock';
    f.rig.add(x, y + 34, 210, hot ? 0xff5a1a : 0xff9a4d, hot ? 1.25 : 0.8, 7);
    f.rig.add(x - 36, y + 60, 120, LAMP, 0.7, 5);
    f.rig.add(x + 36, y + 60, 120, LAMP, 0.7, 5);
  },
  foundryHeart(sprite, boss, f) {
    if (!(boss instanceof FoundryHeart)) return;
    const { x, y } = lerp(boss, f.alpha);
    const shaking = boss.state === 'burst' || boss.state === 'defeated' || boss.state.startsWith('warn');
    const at = x + jitter(shaking, f);
    if (boss.stage === 1) {
      const look = sprites.crucible;
      const open = boss.cracked > 0;
      // The last second of an open crack flickers shut.
      const shown = open && (boss.cracked > 60 || Math.floor(boss.cracked / 6) % 2 === 0 || settings.reducedEffects);
      sprite.use('foundry', look.origin);
      sprite.show(`crucible_${shown ? 'cracked' : 'idle'}_${Math.floor(boss.anim / look.frameTicks) % look.frames}`, at, y, actorDepth(y + 20, f.camY),
        { glow: 0.85 + flicker(f.time * 6) * 0.15, flash: flashing(boss, f), shadow: 3 });
      f.rig.add(x, y - 14, 190, 0xff9a3d, 1.1, 7);
      f.rig.add(x, y + 48, open ? 230 : 160, open ? 0xffd873 : 0xff7a1a, open ? 1.4 : 0.9, 7);
      return;
    }
    const look = sprites.core;
    const leaping = boss.state === 'leap';
    const fast = boss.enraged || boss.state === 'spiral' ? look.fastFrameTicks : look.frameTicks;
    const lift = Math.round(boss.height * look.leapHeight);
    sprite.use('foundry', look.origin);
    sprite.show(leaping ? 'core_leap_0' : `core_${boss.enraged ? 'enraged' : 'walk'}_${Math.floor(boss.anim / fast) % look.frames}`, at, y - lift,
      actorDepth(y + 12, f.camY) + (leaping ? 5 : 0), { glow: 0.8 + flicker(f.time * 9) * 0.2, flash: flashing(boss, f), shadow: leaping ? 0 : 1.6 });
    f.rig.add(x, y - 16 - lift, boss.enraged ? 270 : 220, boss.enraged ? 0xffd873 : 0xff8a2a, boss.enraged ? 1.5 : 1.2, 8);
  },
};
