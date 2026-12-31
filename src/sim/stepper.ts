import { TICK_MS } from './constants';

/** Turns variable frame times into fixed 60Hz logic steps. */
export class FixedStepper {
  private accumulator = 0;

  constructor(private readonly maxSteps = 5) {}

  /** Runs due steps and returns how far we are into the next one (0..1). */
  advance(deltaMs: number, step: () => void): number {
    this.accumulator += Math.max(0, deltaMs);
    let steps = 0;
    // The epsilon stops float error from dropping a step at exactly 60fps.
    while (this.accumulator >= TICK_MS - 1e-6) {
      if (steps === this.maxSteps) {
        // After a long stall, drop the backlog instead of fast-forwarding.
        this.accumulator = 0;
        break;
      }
      this.accumulator = Math.max(0, this.accumulator - TICK_MS);
      step();
      steps++;
    }
    return Math.min(1, this.accumulator / TICK_MS);
  }
}
