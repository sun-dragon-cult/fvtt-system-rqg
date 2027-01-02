export type AttackHalvings = { halved: number; aimedBlow: number; proneAttacker: number };

/**
 * The modifier of each halving that applies. Each one halves what the one before it left, rounded
 * up, so 70% becomes 35, 18 and 9 (Core p.214).
 */
export function getAttackHalvings(
  chance: number,
  active: { halved?: unknown; aimedBlow?: unknown; proneAttacker?: unknown },
): AttackHalvings {
  let left = Math.max(0, chance);
  const halve = (applies: boolean): number => {
    const lost = applies ? Math.floor(left / 2) : 0;
    left -= lost;
    return lost ? -lost : 0;
  };
  return {
    halved: halve(!!active.halved),
    aimedBlow: halve(Number(active.aimedBlow ?? 0) > 0),
    proneAttacker: halve(!!active.proneAttacker),
  };
}
