import type {
  SpellStackingBlockedReason,
  SpellStackingRule,
} from "../../active-effect/data-model/spell-effect.defs";

/** A spell effect already on the document a new one would be parented to. */
export type ExistingSpellEffect = {
  id: string;
  name: string;
  spellRqid: string;
  level: number;
  /** Its strength against other spells: castPoints of the cast that made it. */
  points: number;
  incompatibleSpellRqids: readonly string[];
  cancelsSpellRqids: readonly string[];
  supersedesSpellRqids: readonly string[];
  counteractsSpellRqids: readonly string[];
  expired: boolean;
};

export type SpellEffectStacking =
  | { outcome: "apply"; displaced: ExistingSpellEffect[] }
  | { outcome: "blocked"; reason: SpellStackingBlockedReason; by: ExistingSpellEffect }
  | { outcome: "cancel"; cancelled: ExistingSpellEffect[] };

/** Whether a new cast lands on its target document, and which existing spell effects it removes. */
export function decideSpellEffectStacking(
  cast: {
    spellRqid: string;
    level: number;
    points: number;
    incompatibleSpellRqids: readonly string[];
    cancelsSpellRqids: readonly string[];
    supersedesSpellRqids: readonly string[];
    counteractsSpellRqids: readonly string[];
  },
  existing: readonly ExistingSpellEffect[],
  rule: SpellStackingRule,
): SpellEffectStacking {
  // a spell without an rqid can't be told apart from another, so it always stacks
  const sameSpell = (effect: ExistingSpellEffect) =>
    !!cast.spellRqid && effect.spellRqid === cast.spellRqid;
  const listedBy = (
    effect: ExistingSpellEffect,
    castList: readonly string[],
    effectList: readonly string[],
  ) =>
    !sameSpell(effect) &&
    ((!!effect.spellRqid && castList.includes(effect.spellRqid)) ||
      (!!cast.spellRqid && effectList.includes(cast.spellRqid)));
  const incompatible = (effect: ExistingSpellEffect) =>
    listedBy(effect, cast.incompatibleSpellRqids, effect.incompatibleSpellRqids);

  // RAW cancellation, whatever the stacking rule: neither spell remains (RBM p.112, 114).
  const cancelled = existing.filter(
    (effect) =>
      !effect.expired && listedBy(effect, cast.cancelsSpellRqids, effect.cancelsSpellRqids),
  );
  if (cancelled.length) {
    return { outcome: "cancel", cancelled: cancelled };
  }

  // Precedence, whatever the stacking rule (RBM p.17)
  const supersededBy = existing.find(
    (effect) =>
      !effect.expired &&
      !sameSpell(effect) &&
      !!cast.spellRqid &&
      effect.supersedesSpellRqids.includes(cast.spellRqid),
  );
  if (supersededBy) {
    return { outcome: "blocked", reason: "incompatibleActive", by: supersededBy };
  }
  const superseded = (effect: ExistingSpellEffect) =>
    !sameSpell(effect) &&
    !!effect.spellRqid &&
    cast.supersedesSpellRqids.includes(effect.spellRqid);

  // Counteracting, whatever the stacking rule, only works on weaker spells (RBM p.56). Ruling:
  // equal isn't weaker
  const counteractedBy = existing.find(
    (effect) =>
      !effect.expired &&
      !sameSpell(effect) &&
      !!cast.spellRqid &&
      effect.counteractsSpellRqids.includes(cast.spellRqid) &&
      cast.points < effect.points,
  );
  if (counteractedBy) {
    return { outcome: "blocked", reason: "counteractedActive", by: counteractedBy };
  }
  const counteracted = (effect: ExistingSpellEffect) =>
    !sameSpell(effect) &&
    !!effect.spellRqid &&
    cast.counteractsSpellRqids.includes(effect.spellRqid) &&
    effect.points < cast.points;

  const conflicts = existing.filter((effect) => sameSpell(effect) || incompatible(effect));
  if (rule === "existingStays" || rule === "strongestTakesEffect") {
    const active = conflicts.filter((effect) => !effect.expired);
    const same = rule === "existingStays" ? active.find(sameSpell) : undefined;
    if (same) {
      return {
        outcome: "blocked",
        reason: same.level >= cast.level ? "strongerActive" : "sameActive",
        by: same,
      };
    }
    const stronger = active.find((effect) => sameSpell(effect) && effect.level >= cast.level);
    if (stronger) {
      return { outcome: "blocked", reason: "strongerActive", by: stronger };
    }
    const incompatibleActive = active.find(incompatible);
    if (incompatibleActive) {
      return { outcome: "blocked", reason: "incompatibleActive", by: incompatibleActive };
    }
  }
  return {
    outcome: "apply",
    // An effect can be both incompatible and counteracted, and is deleted once
    displaced: [
      ...new Set([...conflicts, ...existing.filter((e) => superseded(e) || counteracted(e))]),
    ],
  };
}
