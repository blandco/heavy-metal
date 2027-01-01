import enemyData from '../data/enemies.json';
import sprites from '../data/sprites.json';
import { DIR_NAMES, DIR_VECTORS } from '../sim/directions';
import { isUnderground } from '../sim/enemies';
import type { Enemy, EnemyKind } from '../sim/types';
import { settings } from '../settings';
import { flicker, type ActorSprite, type Frame } from './actor-sprite';
import { DEPTH, actorDepth } from './depth';

const LURKER_EYES = 0xffe79c;

/** Draws one machine at an interpolated position, and asks for its lights. */
type Look = (sprite: ActorSprite, e: Enemy, f: Frame, at: { x: number; y: number }) => void;

/** One entry per enemy kind. */
export const ENEMY_LOOKS: Record<EnemyKind, Look> = {
  walker(sprite, e, f, { x, y }) {
    sprite.use('enemies', sprites.walker.origin);
    const { walkFrames, pixelsPerFrame } = sprites.walker;
    const aiming = e.state === 'aim';
    const pulse = aiming ? 0.6 + flicker(f.time * 32) * 0.4 : 0.55;
    const wet = f.world.level.tileAtPoint(x, y + 8) === '~';
    sprite.show(`walker_walk_${DIR_NAMES[e.dir]}_${Math.floor(e.anim / pixelsPerFrame) % walkFrames}`, x, y, actorDepth(y, f.camY), { glow: pulse, wet, flash: e.flash > 0, time: f.time });
    f.rig.add(x, y - 8, aiming ? 80 : 46, 0xff3b3b, aiming ? 0.9 : 0.45, aiming ? 2 : 0.4);
  },
  turret(sprite, e, f, { x, y }) {
    sprite.use('enemies', sprites.turret.origin);
    const hot = e.state === 'charge' || e.state === 'burst';
    sprite.show(`turret_idle_${DIR_NAMES[e.dir]}_0`, x, y, actorDepth(y, f.camY), { glow: hot ? 0.6 + flicker(f.time * 36) * 0.4 : 0.35, flash: e.flash > 0, shadow: 0 });
    f.rig.add(x, y - 10, hot ? 105 : 50, 0xff3b3b, hot ? 1.1 : 0.4, hot ? 2 : 0.4);
  },
  drill(sprite, e, f, { x, y }) {
    sprite.use('enemies', sprites.drill.origin);
    const { frames: n, spinTicks, idleTicks, riseTicks } = sprites.drill;
    const spin = Math.floor(e.anim / spinTicks) % n;
    const surfaced = enemyData.drill.surfaceTicks - e.timer;
    if (isUnderground(e)) {
      const warn = e.state === 'warn';
      sprite.show(`drill_mound_${Math.floor(e.anim / (warn ? spinTicks : idleTicks)) % n}`, x + (warn && !settings.reducedEffects ? (e.anim % 4 < 2 ? 1 : -1) : 0), y, DEPTH.groundFx + 0.5, { shadow: 0 });
      if (warn) f.rig.add(x, y, 70, 0xff7a1a, 0.9, 2);
      return;
    }
    // The last quarter second above ground plays the rise in reverse.
    const rise = e.state === 'dig' ? Math.min(n - 1, Math.floor(e.timer / 6)) : surfaced < n * riseTicks ? Math.floor(surfaced / riseTicks) : -1;
    sprite.show(rise >= 0 ? `drill_erupt_${rise}` : `drill_surface_${spin}`, x, y, actorDepth(y, f.camY), { glow: 0.8, flash: e.flash > 0, shadow: 0 });
    f.rig.add(x, y - 10, 70, 0xff5a2a, 0.6, 1);
  },
  cart(sprite, e, f, { x, y }) {
    sprite.use('enemies', sprites.cart.origin);
    sprite.show(`cart_roll_${DIR_VECTORS[e.dir]!.x < 0 ? 'w' : 'e'}_${rolling(e)}`, x, y, actorDepth(y, f.camY), { glow: 0.9, flash: e.flash > 0 });
    f.rig.add(x, y - 8, 110, 0x86eadb, 0.9, 3);
  },
  powder(sprite, e, f, { x, y }) {
    sprite.use('enemies', sprites.cart.origin);
    const lit = e.state === 'fuse';
    // The fuse blinks. With reduced effects it only glows, and the ring on the floor does the warning.
    const blink = lit && Math.floor(e.timer / 4) % 2 === 0;
    sprite.show(`powder_roll_${DIR_VECTORS[e.dir]!.x === 0 ? 's' : 'e'}_${rolling(e)}`, x, y, actorDepth(y, f.camY), { glow: lit ? 1 : 0.65 + Math.sin(f.time * 3 + e.id) * 0.2, flash: blink || e.flash > 0 });
    f.rig.add(x, y - 8, lit ? 170 : 62, 0xff7a1a, lit ? 1.2 + flicker(f.time * 40) * 0.4 : 0.55, lit ? 4 : 0.7);
  },
  // Crystal targets live with the other scenery.
  target(sprite, e, f, { x, y }) {
    sprite.use('props', sprites.tileProp.origin);
    sprite.show('target_0', x, y, actorDepth(y, f.camY), { glow: 0.7 + Math.sin(f.time * 9 + e.id) * 0.3, flash: e.flash > 0 });
    f.rig.add(x, y - 6, 80, 0x86eadb, 0.9, 2);
  },
  bearer(sprite, e, f, { x, y }) {
    sprite.use('foundry', sprites.machine.origin);
    const aiming = e.state === 'aim';
    const step = Math.floor(e.anim / sprites.bearer.pixelsPerFrame) % sprites.bearer.walkFrames;
    sprite.show(`bearer_walk_${DIR_NAMES[e.dir]}_${step}`, x, y, actorDepth(y, f.camY), { glow: aiming ? 0.7 + flicker(f.time * 32) * 0.3 : 0.6, flash: e.flash > 0 });
    f.rig.add(x, y - 10, aiming ? 90 : 50, 0xff5a2a, aiming ? 1 : 0.45, aiming ? 2 : 0.4);
  },
  lobber(sprite, e, f, { x, y }) {
    sprite.use('foundry', sprites.machine.origin);
    const aiming = e.state === 'aim';
    sprite.show(`lobber_${aiming ? 'aim' : 'idle'}_${DIR_NAMES[e.dir]}_0`, x, y, actorDepth(y, f.camY), { glow: aiming ? 0.75 + flicker(f.time * 32) * 0.25 : 0.7, flash: e.flash > 0 });
    f.rig.add(x, y - 18, aiming ? 110 : 62, 0xff8a2a, aiming ? 1.1 : 0.6, aiming ? 2 : 0.6);
  },
  mite(sprite, e, f, { x, y }) {
    sprite.use('foundry', sprites.mite.origin);
    const lit = e.state === 'fuse';
    sprite.show(`mite_run_${DIR_NAMES[e.dir]}_${Math.floor(e.anim / sprites.mite.pixelsPerFrame) % sprites.mite.frames}`, x, y, actorDepth(y, f.camY),
      { glow: 0.9, flash: e.flash > 0 || (lit && e.timer % 6 < 3), shadow: 0.5 });
    f.rig.add(x, y - 4, lit ? 90 : 40, 0xffa63d, lit ? 1.2 : 0.5, lit ? 2.5 : 0.3);
  },
  /** Only the crack in the floor. The cloud over it is drawn with the other hazards. */
  gas(sprite, _e, _f, { x, y }) {
    sprite.use('seam', sprites.switch.origin);
    sprite.show('vent_0', x, y, DEPTH.pad, { glow: 0.9, shadow: 0 });
  },
  lurker(sprite, e, f, { x, y }) {
    sprite.use('seam', sprites.machine.origin);
    const { frames: n, pixelsPerFrame } = sprites.lurker;
    // Its eyes stay bright in the dark, so it can always be seen coming.
    sprite.show(`lurker_walk_${DIR_NAMES[e.dir]}_${Math.floor(e.anim / pixelsPerFrame) % n}`, x, y, actorDepth(y, f.camY), { glow: 1, flash: e.flash > 0 });
    f.rig.add(x, y - 10, 42, LURKER_EYES, e.state === 'walk' ? 0.9 : 0.5, 0.8);
  },
  flitter(sprite, e, f, { x, y }) {
    sprite.use('seam', sprites.flitter.origin);
    const { frames: n, frameTicks, height } = sprites.flitter;
    const up = height + Math.sin(f.time * 6 + e.id) * 2 - (e.state === 'dive' ? 8 : 0);
    const aiming = e.state === 'aim';
    sprite.show(`flitter_fly_${DIR_NAMES[e.dir]}_${Math.floor(e.anim / frameTicks) % n}`, x, Math.round(y - up), actorDepth(y, f.camY) + 1, { glow: aiming ? 0.8 + flicker(f.time * 40) * 0.2 : 0.8, flash: e.flash > 0, shadow: 0 });
    f.rig.add(x, y - up, aiming ? 70 : 36, 0xff3b3b, aiming ? 1 : 0.5, aiming ? 2 : 0.3);
  },
  snuffer(sprite, e, f, { x, y }) {
    sprite.use('seam', sprites.snufferBody.origin);
    const { frames: n, frameTicks } = sprites.snuffer;
    const aiming = e.state === 'aim';
    sprite.show(aiming ? `snuffer_aim_${DIR_NAMES[e.dir]}_0` : `snuffer_idle_${DIR_NAMES[e.dir]}_${Math.floor(e.anim / frameTicks) % n}`, x, Math.round(y + Math.sin(f.time * 2 + e.id) * 2), actorDepth(y, f.camY), { glow: 1, flash: e.flash > 0, shadow: 1.1 });
    f.rig.add(x, y - 14, aiming ? 100 : 78, 0x8d62f0, aiming ? 1.3 : 0.9, 2.5);
  },
  hive(sprite, e, f, { x, y }) {
    sprite.use('seam', sprites.machine.origin);
    sprite.show(`hive_${Math.floor(e.anim / 9) % 4}`, x, y, actorDepth(y, f.camY), { glow: 0.9, flash: e.flash > 0 });
    f.rig.add(x, y - 8, 96, 0x37c47a, 1, 2.5);
  },
  husk(sprite, e, f, { x, y }) {
    sprite.use('foundry', sprites.machine.origin);
    sprite.show('husk_0', x, y, actorDepth(y, f.camY), { glow: 0.6 + Math.sin(f.time * 5 + e.id) * 0.3, flash: e.flash > 0 });
    f.rig.add(x, y - 6, 74, 0xff8f33, 0.8, 1.5);
  },
};

const rolling = (e: Enemy) => Math.floor(e.anim / sprites.cart.frameTicks) % sprites.cart.frames;
