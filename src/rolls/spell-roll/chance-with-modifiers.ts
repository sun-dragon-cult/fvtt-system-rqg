type ChanceModifier = { value?: number | string | null | undefined };

/** A chance with its modifiers, at least 0. What isn't a number counts as 0. */
export function chanceWithModifiers(
  baseChance: number | undefined,
  modifiers: ChanceModifier[] = [],
): number {
  const base = Number(baseChance);
  const sum = modifiers.reduce((acc, modifier) => acc + (Number(modifier?.value) || 0), 0);
  return Math.max(0, (Number.isFinite(base) ? base : 0) + sum);
}
