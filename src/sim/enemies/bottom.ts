import data from '../../data/enemies.json';
import { DIR_ANGLES, dirDelta, snapDir, wrapDir } from '../directions';
import type { Enemy } from '../types';
import type { World } from '../world';
import { advance, pick, separate, setState, shootFrom, type Behavior } from './behavior';

/** What guards the Bottom, where everything runs on light. */
const turnToward = (from: number, to: number, most: number) => {
  const off = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + Math.max(-most, Math.min(most, off));
};

/**
 * A lighthouse on a steady rhythm: dark, then thin lines that mark out the floor
 * it is about to cross and run the way it will go, then the beam, one pass from
 * edge to edge. Enough shots turn it round, and for a while it burns only
 * machines. vx holds the angle of the beam, vy the middle of its sweep, and shots
 * counts the passes, which alternate.
 */
export const beacon: Behavior = {
  start(e, world) {
    e.vy = e.x < 200 ? 0 : e.x > world.level.width - 200 ? Math.PI : Math.PI / 2;
    setState(e, 'idle', data.beacon.offTicks);
  },
  step(e, world) {
    const cfg = data.beacon;
    e.anim++;
    if (!world.inView(e.x, e.y, 0)) return;
    if (e.state === 'turned') {
      const at = prey(e, world);
      if (at) e.vx = turnToward(e.vx, Math.atan2(at.y - e.y, at.x - e.x), cfg.aim);
      world.shine(e.x, e.y, e.vx, { width: cfg.width, warning: false, hurtsPlayers: false, hurtsMachines: true, turned: true });
      if (--e.timer <= 0) setState(e, 'idle', cfg.offTicks);
      return;
    }
    // A challenge is enough to deal with.
    if (world.challenges.active) {
      if (e.state !== 'idle') setState(e, 'idle', cfg.offTicks);
      return;
    }
    e.timer--;
    const ray = { width: cfg.width, warning: e.state === 'warn', hurtsPlayers: true, hurtsMachines: true, turned: false };
    const way = e.shots % 2 ? -1 : 1;
    if (e.state === 'warn') {
      for (const edge of [-1, 1]) world.shine(e.x, e.y, e.vy + edge * cfg.arc, ray);
      e.vx = e.vy + way * cfg.arc * (1 - (2 * e.timer) / cfg.warnTicks);
      world.shine(e.x, e.y, e.vx, ray);
    } else if (e.state === 'charge') {
      e.vx = e.vy + way * cfg.arc * (1 - (2 * e.timer) / cfg.onTicks);
      world.shine(e.x, e.y, e.vx, ray);
    }
    if (e.timer > 0) return;
    if (e.state === 'idle') setState(e, 'warn', cfg.warnTicks);
    else if (e.state === 'warn') {
      setState(e, 'charge', cfg.onTicks);
      world.events.push({ type: 'beamOn', x: e.x, y: e.y });
    } else {
      e.shots++;
      setState(e, 'idle', cfg.offTicks);
    }
  },
  beamProof: true,
  // Already on your side: shots fly past it.
  underground: (e) => e.state === 'turned',
  onDeath(e, world) {
    e.hp = e.maxHp;
    setState(e, 'turned', data.beacon.turnedTicks);
    world.events.push({ type: 'beaconTurned', x: e.x, y: e.y });
    return true;
  },
};

/** What a turned beam goes for. */
function prey(e: Enemy, world: World): { x: number; y: number } | null {
  if (world.boss?.fighting) return world.boss;
  let best: Enemy | null = null;
  for (let i = 0; i < world.enemies.count; i++) {
    const o = world.enemies.items[i]!;
    if (o.kind === 'beacon' || o.kind === 'prism' || o.kind === 'wreck' || !world.inView(o.x, o.y, 0)) continue;
    if (!best || Math.hypot(o.x - e.x, o.y - e.y) < Math.hypot(best.x - e.x, best.y - e.y)) best = o;
  }
  return best;
}

/** Slides from side to side behind a polished face that sends shots back. */
export const mirror: Behavior = {
  start: (e, world) => setState(e, 'walk', pick(data.mirror.walkTicks, world)),
  step(e, world) {
    const cfg = data.mirror;
    const target = world.targetFor(e);
    if (!target) return;
    const angle = Math.atan2(target.y - e.y, target.x - e.x);
    e.shots++;
    if (e.vx > 0) e.vx--;
    if (e.shots % cfg.turnTicks === 0) e.dir = wrapDir(e.dir + Math.sign(dirDelta(e.dir, snapDir(Math.cos(angle), Math.sin(angle), e.dir))));
    if (e.state === 'walk') {
      const d = Math.hypot(target.x - e.x, target.y - e.y);
      const turn = (e.id % 2 ? 1 : -1) * Math.max(0.4, Math.min(2.2, 1.57 + (cfg.distance - d) / 70));
      const facing = e.dir;
      advance(e, angle + turn, cfg.speed, world);
      e.dir = facing;
      separate(e, cfg.spacing, world);
      world.level.resolveCircle(e, cfg.radius);
      if (--e.timer <= 0 && world.inView(e.x, e.y, -10)) {
        setState(e, 'aim', cfg.aimTicks);
        world.events.push({ type: 'enemyCharge', x: e.x, y: e.y });
      }
    } else if (--e.timer <= 0) {
      shootFrom(e, DIR_ANGLES[e.dir]!, 20, cfg.bulletSpeed, world);
      setState(e, 'walk', pick(cfg.walkTicks, world));
    }
  },
  blocks(e, x, y) {
    const off = Math.atan2(y - e.y, x - e.x) - DIR_ANGLES[e.dir]!;
    return Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < data.mirror.halfAngle;
  },
  // Not every shot, or holding the trigger would fill the room. vx counts down to the next.
  reflects(e) {
    if (e.vx > 0) return false;
    e.vx = data.mirror.bounceGapTicks;
    return true;
  },
};

const MENDABLE = new Set(['walker', 'turret', 'drill', 'bearer', 'lobber', 'lurker', 'snuffer', 'mirror', 'tether']);

/** Never fights. Finds whatever is most damaged and puts it back together. */
export const mender: Behavior = {
  start: (e) => setState(e, 'idle', 0),
  step(e, world) {
    const cfg = data.mender;
    e.anim++;
    let patient: Enemy | null = null;
    for (let i = 0; i < world.enemies.count; i++) {
      const o = world.enemies.items[i]!;
      const wanted = e.challenge ? o.kind === 'wreck' : MENDABLE.has(o.kind) && o.hp < o.maxHp;
      if (wanted && world.inView(o.x, o.y, 20) && (!patient || o.maxHp - o.hp > patient.maxHp - patient.hp)) patient = o;
    }
    const threat = world.nearestPlayer(e.x, e.y);
    const near = patient ? Math.hypot(patient.x - e.x, patient.y - e.y) : Infinity;
    e.link = 0;
    if (patient && near < cfg.reach) {
      e.link = patient.id;
      if (!e.challenge) patient.hp = Math.min(patient.maxHp, patient.hp + cfg.heal);
      e.dir = snapDir(patient.x - e.x, patient.y - e.y, e.dir);
    }
    const scared = threat && Math.hypot(threat.x - e.x, threat.y - e.y) < cfg.flee;
    if (scared) advance(e, Math.atan2(e.y - threat.y, e.x - threat.x) + (e.id % 2 ? 0.7 : -0.7), cfg.speed, world);
    else if (patient && near > cfg.reach * 0.55) advance(e, Math.atan2(patient.y - e.y, patient.x - e.x), cfg.speed, world);
    else if (!patient && e.y < world.camY + 70) advance(e, Math.PI / 2, cfg.speed * 0.6, world);
    separate(e, cfg.spacing, world);
    world.level.resolveCircle(e, cfg.radius);
    if (world.inView(e.x, e.y, 0)) e.y = Math.max(world.camY + 24, Math.min(world.camY + 330, e.y));
  },
};

/** Two drones with a beam strung between them. Break either one and the beam goes. */
export const tether: Behavior = {
  start(e, world) {
    setState(e, 'walk', data.tether.warnTicks);
    for (let i = 0; i < world.enemies.count; i++) {
      const o = world.enemies.items[i]!;
      if (o === e || o.kind !== 'tether' || o.link !== 0 || o.state === 'aim') continue;
      [e.link, o.link] = [o.id, e.id];
      o.timer = e.timer;
      return;
    }
  },
  step(e, world) {
    const cfg = data.tether;
    const target = world.targetFor(e);
    e.anim++;
    if (!target) return;
    const other = e.link ? world.enemyById(e.link) : null;
    if (!other || other.kind !== 'tether') return alone(e, target, world);
    // Both halves work out the same circle, so they never need to talk.
    const leads = e.id < other.id;
    const angle = world.tick * cfg.spin + (leads ? 0 : Math.PI);
    const [mx, my] = [(e.x + other.x) / 2, (e.y + other.y) / 2];
    const d = Math.max(1, Math.hypot(target.x - mx, target.y - my));
    const goal = { x: mx + ((target.x - mx) / d) * 30 + Math.cos(angle) * cfg.span, y: my + ((target.y - my) / d) * 30 + Math.sin(angle) * cfg.span };
    if (Math.hypot(goal.x - e.x, goal.y - e.y) > 3) advance(e, Math.atan2(goal.y - e.y, goal.x - e.x), cfg.speed, world);
    if (!leads) return;
    // Broken by a wall or the edge of the view: it has to warn all over again.
    if (!world.inView(e.x, e.y, -8) || !world.inView(other.x, other.y, -8) || !world.level.clearLine(e.x, e.y, other.x, other.y)) {
      e.timer = cfg.warnTicks;
      return;
    }
    if (e.timer > 0) e.timer--;
    if (e.timer === 1) world.events.push({ type: 'beamOn', x: mx, y: my });
    world.beams.push({ x: e.x, y: e.y, x2: other.x, y2: other.y, width: cfg.width, warning: e.timer > 0, hurtsPlayers: true, hurtsMachines: false, turned: false });
  },
};

/** What is left of a broken pair: it hangs back and takes single shots. */
function alone(e: Enemy, target: { x: number; y: number }, world: World): void {
  const cfg = data.tether;
  if (e.state !== 'aim') setState(e, 'aim', cfg.aimTicks);
  const [dx, dy] = [target.x - e.x, target.y - e.y];
  if (Math.hypot(dx, dy) > 130) advance(e, Math.atan2(dy, dx), cfg.speed * 0.7, world);
  if (--e.timer > 0 || !world.inView(e.x, e.y, -8)) return;
  shootFrom(e, Math.atan2(dy, dx), 14, cfg.bulletSpeed, world);
  e.timer = cfg.aimTicks;
}

/** A standing crystal. Each hit turns it a quarter. shots holds the way it should face. */
export const prism: Behavior = {
  start: (e) => setState(e, 'idle', 0),
  step(e) {
    e.anim++;
    if (e.timer > 0) e.timer--;
  },
  // One shot turns one crystal, even the big gun's.
  solid: true,
  beamProof: true,
  onDeath(e, world) {
    e.hp = e.maxHp;
    if (e.timer > 0) return true;
    e.timer = data.prism.turnTicks;
    e.dir = wrapDir(e.dir + 2);
    world.events.push({ type: 'prismTurned', x: e.x, y: e.y });
    return true;
  },
};

/** A machine on the bench. Used by Break the Menders. */
export const wreck: Behavior = {
  start: (e) => setState(e, 'idle', 0),
  step: (e) => void e.anim++,
  immune: true,
};
