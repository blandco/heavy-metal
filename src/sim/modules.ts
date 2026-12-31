import data from '../data/modules.json';

export type ModuleId = 'coil' | 'lens' | 'piston' | 'core';
export const MODULE_IDS = data.order as ModuleId[];

/** The team's shared set of HEAVY BREAKER modules. */
export class ModuleSet {
  private readonly held = new Set<ModuleId>();

  has(id: ModuleId): boolean {
    return this.held.has(id);
  }

  get count(): number {
    return this.held.size;
  }

  get complete(): boolean {
    return this.held.size === MODULE_IDS.length;
  }

  /** Returns true if this was new. */
  add(id: ModuleId): boolean {
    if (this.held.has(id)) return false;
    this.held.add(id);
    return true;
  }

  /** Removes one held module, chosen by a 0..1 random number. */
  dropOne(random: number): ModuleId | null {
    const held = MODULE_IDS.filter((id) => this.held.has(id));
    const id = held[Math.min(held.length - 1, Math.floor(random * held.length))];
    if (!id) return null;
    this.held.delete(id);
    return id;
  }

  /** The module a challenge should award: its own, or the first one still missing. */
  nextReward(preferred: ModuleId, onGround: readonly ModuleId[] = []): ModuleId | null {
    const missing = MODULE_IDS.filter((id) => !this.held.has(id));
    const lost = missing.filter((id) => !onGround.includes(id));
    const pool = lost.length > 0 ? lost : missing;
    return pool.includes(preferred) ? preferred : pool[0] ?? null;
  }

  clear(): void {
    this.held.clear();
  }

  get fireIntervalScale(): number {
    return this.has('coil') ? data.perks.coil.fireIntervalScale : 1;
  }

  get rangeScale(): number {
    return this.has('lens') ? data.perks.lens.rangeScale : 1;
  }

  get speedScale(): number {
    return this.has('piston') ? data.perks.piston.speedScale : 1;
  }

  /** Ticks per refilled depth charge, or 0 without the perk. */
  get chargeRestockTicks(): number {
    return this.has('core') ? data.perks.core.chargeRestockTicks : 0;
  }
}
