import data from '../data/modules.json';
import type { SimEvent } from './types';

const cfg = data.sequence;

/** The frozen HEAVY BREAKER moment, as a fixed timeline of ticks. */
export class BreakerSequence {
  tick = 0;
  readonly slamTicks: number[];
  readonly nameTicks: [number, number];
  readonly endTick: number;

  /** @param owner the player who finished the set
   *  @param secondBeatTicks ticks between HEAVY and BREAKER in the announcer clip */
  constructor(readonly owner: number, secondBeatTicks: number) {
    const start = cfg.musicCutTick + cfg.silenceTicks;
    this.slamTicks = cfg.slamOffsets.map((o) => start + o);
    const name = start + cfg.nameOffset;
    this.nameTicks = [name, name + Math.max(1, Math.round(secondBeatTicks))];
    this.endTick = this.nameTicks[1] + cfg.holdTicks;
  }

  static readonly musicCutTick = cfg.musicCutTick;

  /** Advances one tick. Returns true when play should resume. */
  step(events: SimEvent[]): boolean {
    if (this.tick === 0) events.push({ type: 'sequenceStarted' });
    if (this.tick === cfg.musicCutTick) events.push({ type: 'sequenceMusicCut' });
    const slam = this.slamTicks.indexOf(this.tick);
    if (slam >= 0) events.push({ type: 'sequenceSlam', index: slam });
    if (this.tick === this.nameTicks[0]) events.push({ type: 'sequenceName', word: 0 });
    if (this.tick === this.nameTicks[1]) events.push({ type: 'sequenceName', word: 1 });
    if (this.tick === this.endTick) {
      events.push({ type: 'sequenceEnded' });
      return true;
    }
    this.tick++;
    return false;
  }
}
