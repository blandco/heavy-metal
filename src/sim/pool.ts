/** Fixed-capacity object pool. Never allocates after construction. */
export class Pool<T> {
  /** Items [0, count) are live. */
  readonly items: T[];
  count = 0;

  constructor(readonly capacity: number, create: () => T) {
    this.items = Array.from({ length: capacity }, create);
  }

  /** Returns a stale item for the caller to reset, or null when full. */
  spawn(): T | null {
    return this.count < this.capacity ? this.items[this.count++]! : null;
  }

  /** Swap-removes by index. Iterate backwards when removing in a loop. */
  release(index: number): void {
    if (index < 0 || index >= this.count) return;
    this.count--;
    const last = this.items[this.count]!;
    this.items[this.count] = this.items[index]!;
    this.items[index] = last;
  }
}
