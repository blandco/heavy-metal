import sprites from '../data/sprites.json';
import type { Boss, BossId } from '../sim/bosses';
import { BlindAuger } from '../sim/bosses/blind-auger';
import { Foreman } from '../sim/bosses/foreman';
import { FoundryHeart } from '../sim/bosses/foundry-heart';
import { settings } from '../settings';
import { flicker, lerp, type ActorSprite, type Frame } from './actor-sprite';
import { actorDepth } from './depth';

const LAMP = 0xffe9b0;
const FLASH_SECONDS = 0.06;
/** A boss is big and hit constantly, so it flashes at most about twice a second. */
const FLASH_GAP = 0.45;

/** @param part more sprites, by number, for a boss in pieces. Those not asked for this frame are hidden. */
type Look = (sprite: ActorSprite, boss: Boss, f: Frame, part: (i: number) => ActorSprite) => void;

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
  foreman(sprite, boss, f, part) {
    if (!(boss instanceof Foreman)) return;
    const { x, y } = lerp(boss, f.alpha);
    const at = x + jitter(boss.state === 'burst' || boss.state === 'defeated' || boss.state === 'lock', f);
    const flash = flashing(boss, f);
    if (boss.stage === 3) {
      const look = sprites.mind;
      const up = look.height + Math.sin(f.time * 9) * 2;
      sprite.use('bottom', look.origin);
      sprite.show(`mind_fly_${Math.floor(boss.anim / look.frameTicks) % look.frames}`, at, Math.round(y - up), actorDepth(y, f.camY) + 1, { glow: 1, flash });
      f.rig.add(x, y - up, boss.state === 'pant' ? 210 : 150, 0xcdbcff, 1.4, 8);
      return;
    }
    const look = sprites.foreman;
    const fast = boss.enraged || /track|lock|charge/.test(boss.state) ? look.fastFrameTicks : look.frameTicks;
    const frame = Math.floor(boss.anim / fast) % look.frames;
    sprite.use('bottom', look.origin);
    if (boss.stage === 1) {
      // The last second of a broken shield flickers back.
      const open = boss.cracked > 0 && (boss.cracked > 60 || Math.floor(boss.cracked / 6) % 2 === 0 || settings.reducedEffects);
      sprite.show(`overseer_${open ? 'open' : 'shield'}_${frame}`, at, y, actorDepth(y + 20, f.camY), { glow: 0.85 + flicker(f.time * 5) * 0.15, flash, shadow: 2 });
      f.rig.add(x, y - 10, 220, open ? 0xffd873 : 0xa78bff, open ? 1.4 : 1.1, 8);
      return;
    }
    sprite.show(`salvage_${boss.enraged ? 'enraged' : 'idle'}_${frame}`, at, y, actorDepth(y + 26, f.camY), { glow: 0.85 + flicker(f.time * 7) * 0.15, flash, shadow: 3 });
    f.rig.add(x, y - 10, 220, boss.enraged ? 0xff7a1a : 0xffa63d, 1.2, 8);
    f.rig.add(x, y + 50, 130, LAMP, 0.8, 6);
    const { drill } = boss;
    if (!drill || drill.warn > 0) return;
    const auger = sprites.auger;
    const dir = drill.way > 0 ? 0 : auger.dirs / 2;
    drill.segments.forEach((s, i) => {
      const spot = lerp(s, f.alpha);
      const body = part(i);
      body.use('seam', auger.origin);
      body.show(i === 0 ? `auger_head_cracked_${dir}_${Math.floor(boss.anim / auger.fastSpinTicks) % auger.spinFrames}` : `auger_body_cracked_${dir % (auger.dirs / 2)}`, spot.x, spot.y, actorDepth(spot.y, f.camY), { glow: 1, flash, shadow: 1.1 });
      if (i % 3 === 0) f.rig.add(spot.x, spot.y - 12, 130, 0xffa63d, 1, 7);
    });
  },
  blindAuger(sprite, boss, f, part) {
    if (!(boss instanceof BlindAuger)) return;
    sprite.hide();
    const look = sprites.auger;
    const open = boss.split || boss.cracked > 0;
    const shown = open && (boss.split || boss.cracked > 60 || Math.floor(boss.cracked / 6) % 2 === 0 || settings.reducedEffects) ? 'cracked' : 'plated';
    const flash = flashing(boss, f);
    let used = 0;
    boss.worms.forEach((w, n) => {
      const shaking = w.state === 'warn' || boss.state === 'defeated';
      const fast = w.state === 'charge' || w.state === 'warn' ? look.fastSpinTicks : look.spinTicks;
      w.segments.forEach((s, i) => {
        const { x, y } = lerp(s, f.alpha);
        const ahead = w.segments[i - 1];
        const angle = ahead ? Math.atan2(ahead.y - s.y, ahead.x - s.x) : w.heading;
        const dir = ((Math.round(angle / (Math.PI / 8)) % look.dirs) + look.dirs) % look.dirs;
        const body = part(used++);
        body.use('seam', look.origin);
        body.show(i === 0 ? `auger_head_${shown}_${dir}_${Math.floor(boss.anim / fast) % look.spinFrames}` : `auger_body_${shown}_${dir % (look.dirs / 2)}`,
          x + jitter(shaking, f), y, actorDepth(y, f.camY) + (i === 0 ? 0.01 : 0), { glow: 1, flash, shadow: 1.1 });
        // A few lights along the body keep all of it readable in the dark.
        if (i === 0) f.rig.add(x, y - 14, w.state === 'warn' ? 170 : 130, open ? 0xffd873 : 0xffa63d, w.state === 'warn' ? 1.4 : 1, 7);
        else if ((i + n) % 3 === 0) f.rig.add(x, y - 10, 90, open ? 0xff8a2a : 0xb8a078, 0.8, 5);
      });
    });
  },
};
