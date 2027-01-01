export interface Damageable {
  hp: number;
}

/** Applies damage and reports what landed. Dead targets take nothing. */
export function applyDamage(target: Damageable, amount: number): { dealt: number; killed: boolean } {
  if (target.hp <= 0 || amount <= 0) return { dealt: 0, killed: false };
  const dealt = Math.min(target.hp, amount);
  target.hp -= dealt;
  return { dealt, killed: target.hp <= 0 };
}

/**
 * HEAVY METAL damage against the boss: limited per activation, and never the
 * finishing blow, so the fight always ends on ordinary weapons.
 */
export function superWeaponBossDamage(hp: number, amount: number, alreadyDealt: number, cap: number): number {
  return Math.max(0, Math.min(amount, cap - alreadyDealt, hp - 1));
}

export interface PlayerVitals {
  armor: number;
  lives: number;
  invulnerable: number;
}

export type HitResult = 'ignored' | 'hurt' | 'died';

export function hitPlayer(p: PlayerVitals, shielded: boolean, invulnerableTicks: number): HitResult {
  if (shielded || p.invulnerable > 0) return 'ignored';
  p.armor--;
  if (p.armor > 0) {
    p.invulnerable = invulnerableTicks;
    return 'hurt';
  }
  p.lives--;
  return 'died';
}

/** Linear falloff to half damage at the edge of a blast. */
export function blastDamage(distance: number, radius: number, damage: number): number {
  return distance > radius ? 0 : damage * (1 - 0.5 * (distance / radius));
}
