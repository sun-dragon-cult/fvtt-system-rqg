import type { AbilityRollOptions } from "../../rolls/ability-roll/ability-roll.types";

/**
 * What each of `count` halvings takes from `chance`. Each halves what the one before it left,
 * rounded up, so 70% becomes 35, 18 and 9 (Core p.214).
 */
export function getHalvings(chance: number, count: number): number[] {
  let left = Math.max(0, chance);
  return Array.from({ length: count }, () => {
    const lost = Math.floor(left / 2);
    left -= lost;
    return lost ? -lost : 0;
  });
}

export type AttackHalvings = { halved: number; aimedBlow: number; proneAttacker: number };

/** The halvings the attack dialog has on, from the chance after all its other modifiers. */
export function getAttackHalvings(
  chance: number,
  active: { halved?: unknown; aimedBlow?: unknown; proneAttacker?: unknown },
): AttackHalvings {
  const keys = (["halved", "aimedBlow", "proneAttacker"] as const).filter(
    (key) => Number(active[key] ?? 0) > 0,
  );
  const values = getHalvings(chance, keys.length);
  const valueOf = (key: (typeof keys)[number]) => values[keys.indexOf(key)] ?? 0;
  return {
    halved: valueOf("halved"),
    aimedBlow: valueOf("aimedBlow"),
    proneAttacker: valueOf("proneAttacker"),
  };
}

/**
 * Set the value of the modifiers that halve the chance, after all others (Q&A on Core p.197). Run
 * again when hooks may have changed the modifiers. `appliedLast` is the description of a modifier
 * that isn't halved.
 */
export function settleHalvings(rollOptions: AbilityRollOptions, appliedLast?: string): void {
  const modifiers = rollOptions.modifiers ?? [];
  const halving = modifiers.filter((modifier) => modifier.halves);
  const chance = modifiers
    .filter((modifier) => !modifier.halves && modifier.description !== appliedLast)
    .reduce((sum, modifier) => sum + (Number(modifier.value) || 0), rollOptions.naturalSkill);
  const values = getHalvings(chance, halving.length);
  halving.forEach((modifier, index) => (modifier.value = values[index] ?? 0));
}
