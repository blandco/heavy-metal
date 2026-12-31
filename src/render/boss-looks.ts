import sprites from '../data/sprites.json';
import type { Boss, BossId } from '../sim/bosses';
import { settings } from '../settings';
import { lerp, type ActorSprite, type Frame } from './actor-sprite';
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
};
