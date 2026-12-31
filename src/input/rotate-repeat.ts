const REPEAT_DELAY_TICKS = 13;
const REPEAT_INTERVAL_TICKS = 6;

/** Tap turns one step; holding keeps turning after a short delay. */
export class RotateRepeat {
  private heldDir = 0;
  private timer = 0;

  /**
   * @param taps net presses since the last tick (E minus Q), so quick taps are never lost
   * @param held direction currently held: -1, 0 or 1
   */
  tick(taps: number, held: number): number {
    if (taps !== 0 || held !== this.heldDir) {
      this.heldDir = held;
      this.timer = REPEAT_DELAY_TICKS;
      return taps;
    }
    if (held === 0) return 0;
    if (--this.timer > 0) return 0;
    this.timer = REPEAT_INTERVAL_TICKS;
    return held;
  }
}
