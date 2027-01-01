import type { RqidLink } from "../shared/rqid-link";
import type { SpiritMagicItem } from "@item-model/spirit-magic-data-model.ts";
import type { RuneMagicItem } from "@item-model/rune-magic-data-model.ts";

/** For now a spell is either Spirit Magic or Rune Magic. Sorcery can be added here later. */
export type SpellItem = SpiritMagicItem | RuneMagicItem;
export const spellItemTypes = ["spiritMagic", "runeMagic"] as const; // Can't use ItemTypeEnum here because it is not initialized yet

export const SpellRangeEnum = {
  None: "",
  Self: "self",
  Touch: "touch",
  Ranged: "ranged", // Rune: 160m, Spirit: 50m, Sorcery: 10m
  Special: "special",
} as const;
export type SpellRangeEnum = (typeof SpellRangeEnum)[keyof typeof SpellRangeEnum];

export const SpellDurationEnum = {
  None: "",
  Instant: "instant",
  Temporal: "temporal", // Rune: 15 min, Spirit: 2 min (10 MR), sorcery: 5 min
  Focused: "focused", // Active for as long as the caster focuses
  Permanent: "permanent", // Ritual (Enchantment)
  Special: "special", // Length of pregnancy / 12 hours / variable etc
} as const;
export type SpellDurationEnum = (typeof SpellDurationEnum)[keyof typeof SpellDurationEnum];

export const SpellConcentrationEnum = {
  Passive: "passive",
  Active: "active",
} as const;
export type SpellConcentrationEnum =
  (typeof SpellConcentrationEnum)[keyof typeof SpellConcentrationEnum];

// How an unwilling target can stop a spell taking effect. The spirit-combat gates are GM-ruled until
// #958.
export const SpellResistedByEnum = {
  None: "none",
  // one resistance roll, single target
  ResistanceRoll: "resistanceRoll",
  // caster rolls one d100; every target in the radius is checked against that one roll
  ResistanceRollArea: "resistanceRollArea",
  // a separate resistance roll per target in the area
  ResistanceRollPerTarget: "resistanceRollPerTarget",
  // gated on winning one round of spirit combat (target typically willing/weak - e.g. Bind Ghost)
  SpiritCombatRound: "spiritCombatRound",
  // gated on driving the target to 0 magic points in spirit combat (e.g. Spirit Binding, Control X)
  SpiritCombatDefeat: "spiritCombatDefeat",
} as const;
export type SpellResistedByEnum = (typeof SpellResistedByEnum)[keyof typeof SpellResistedByEnum];

/** Whether a spell is resisted by a roll on the resistance table. */
export function isResistanceRoll(resistedBy: SpellResistedByEnum | undefined): boolean {
  return (
    resistedBy === SpellResistedByEnum.ResistanceRoll ||
    resistedBy === SpellResistedByEnum.ResistanceRollArea ||
    resistedBy === SpellResistedByEnum.ResistanceRollPerTarget
  );
}

/** Spirit combat is one on one, so these gates are against a single opponent. */
export function isSpiritCombatGate(resistedBy: SpellResistedByEnum | undefined): boolean {
  return (
    resistedBy === SpellResistedByEnum.SpiritCombatRound ||
    resistedBy === SpellResistedByEnum.SpiritCombatDefeat
  );
}

/** Whether a spell is resolved against one target only, so it can't be cast at several. */
export function isSingleTargetGate(resistedBy: SpellResistedByEnum | undefined): boolean {
  return resistedBy === SpellResistedByEnum.ResistanceRoll || isSpiritCombatGate(resistedBy);
}

// What a spell's effect attaches to - decides where #1079's Active Effect gets created (or
// whether one can be at all). Frozen from the #1080 survey against RBM + Core's sample sorcery
// list, not derived from Bladesharp alone - see #1080 for the corpus sample that ruled out a
// smaller enum. Three kinds break the "target is a token" assumption on purpose:
// `spellOrEffect` (Dispel Magic, Countermagic - no item/actor binding, always behavior tier),
// `creates` (summonings, Create Fissure - the spell makes a new document, nothing pre-existing is
// bound), and `area` (no Region/MeasuredTemplate binding exists yet, so this is a marker for
// future work, never a #1079 selector target). Only `weapon`, `object`, `hitLocation` (item-bound)
// and `self`/`creature`/`spirit` (actor-bound) have a #1079 selector today.
export const SpellTargetKindEnum = {
  None: "none", // no meaningful target concept at all (rare - most "no target" spells are `self`)
  Self: "self", // always the caster's own actor
  Creature: "creature", // a targeted living actor
  Spirit: "spirit", // a targeted spirit/undead/otherworldly entity actor
  Weapon: "weapon", // an equipped weapon item, filtered by damage class etc
  Object: "object", // a non-weapon physical item (gear/armor)
  HitLocation: "hitLocation", // a specific hit location on the target actor
  Area: "area", // an area of ground, not bound to any actor/item document
  Radius: "radius", // every actor matching a filter within a radius of the caster
  SpellOrEffect: "spellOrEffect", // targets another spell/Active Effect on the target
  Creates: "creates", // the spell creates a document rather than affecting one
  Ritual: "ritual", // a social/ritual state change with no mechanical binding
} as const;
export type SpellTargetKindEnum = (typeof SpellTargetKindEnum)[keyof typeof SpellTargetKindEnum];

const tokenTargetKinds: readonly string[] = [
  SpellTargetKindEnum.Creature,
  SpellTargetKindEnum.Spirit,
  SpellTargetKindEnum.HitLocation,
  SpellTargetKindEnum.SpellOrEffect,
  SpellTargetKindEnum.Weapon, // the weapon of the token picked, or the caster's own
];
const casterKindsWhenUntargeted: readonly string[] = [
  SpellTargetKindEnum.Self,
  SpellTargetKindEnum.Weapon,
];
const casterOnlyKinds: readonly string[] = [SpellTargetKindEnum.Self, SpellTargetKindEnum.Creates];

/** A spell cast at a token, so the cast dialog offers a picker for it. */
export function isTokenTargetKind(targetKind: string): boolean {
  return tokenTargetKinds.includes(targetKind);
}

/** A spell cast at one creature or thing, unless its behavior says more (RBM p.8, Core p.258). */
export function isOneTargetKind(targetKind: string): boolean {
  return isTokenTargetKind(targetKind) || targetKind === SpellTargetKindEnum.Object;
}

/** With nothing targeted, a spell that can only mean its caster or the caster's weapon. */
export function isCasterKindWhenUntargeted(targetKind: string): boolean {
  return casterKindsWhenUntargeted.includes(targetKind);
}

// Not a spirit: its spells are for beings in the Spirit World, which the caster isn't
const casterWhenUnresistedKinds: readonly string[] = [
  SpellTargetKindEnum.Creature,
  SpellTargetKindEnum.HitLocation,
  SpellTargetKindEnum.SpellOrEffect,
];

/**
 * Whether casting with nothing targeted means casting on the caster: a spell that can only go on
 * its caster or the caster's weapon, or an unresisted spell at a creature, a hit location or a
 * spell, whose target is the caster unless another is picked. For an object or a place, no target is a thing
 * of its own, and a resisted spell's GM assigns actors.
 */
export function noTargetMeansCaster(targetKind: string, resistedBy: SpellResistedByEnum): boolean {
  return (
    isCasterKindWhenUntargeted(targetKind) ||
    castsOnCasterOnly(targetKind, resistedBy) ||
    (resistedBy === SpellResistedByEnum.None && casterWhenUnresistedKinds.includes(targetKind))
  );
}

/** An unresisted spell that goes on its caster whatever is targeted, e.g. a summon. */
export function castsOnCasterOnly(targetKind: string, resistedBy: SpellResistedByEnum): boolean {
  return casterOnlyKinds.includes(targetKind) && resistedBy === SpellResistedByEnum.None;
}

const { None, ResistanceRoll, ResistanceRollArea, ResistanceRollPerTarget } = SpellResistedByEnum;
const { SpiritCombatRound, SpiritCombatDefeat } = SpellResistedByEnum;

export type SpellTargetProblem =
  /** More targets than it can be cast at, so it is refused before anything is spent. */
  | { kind: "tooMany"; limit: number }
  /** Nothing to resist it, which the caster has to confirm. */
  | { kind: "untargeted" };

/**
 * What is wrong with casting a spell at `targetCount` targets, for the cast dialog and the cast
 * itself. Only one target can resist a resistance roll or meet the caster in spirit combat, whatever
 * `maxTargets` says, and a spell that goes on its caster doesn't care what is targeted.
 */
export function findSpellTargetProblem(
  resistedBy: SpellResistedByEnum,
  targetKind: string,
  targetCount: number,
  maxTargets: number = Infinity,
): SpellTargetProblem | undefined {
  if (castsOnCasterOnly(targetKind, resistedBy)) {
    return undefined;
  }
  const limit = isSingleTargetGate(resistedBy) ? 1 : maxTargets;
  if (targetCount > limit) {
    return { kind: "tooMany", limit };
  }
  return targetCount === 0 &&
    (resistedBy === ResistanceRoll || resistedBy === ResistanceRollPerTarget)
    ? { kind: "untargeted" }
    : undefined;
}

const onlyNone: readonly SpellResistedByEnum[] = [None];
const oneTarget: readonly SpellResistedByEnum[] = [None, ResistanceRoll, ResistanceRollPerTarget];
const oneBeing: readonly SpellResistedByEnum[] = [
  ...oneTarget,
  SpiritCombatRound,
  SpiritCombatDefeat,
];
const resistedByForTargetKind: Partial<Record<string, readonly SpellResistedByEnum[]>> = {
  [SpellTargetKindEnum.Self]: onlyNone,
  [SpellTargetKindEnum.Weapon]: onlyNone,
  [SpellTargetKindEnum.SpellOrEffect]: onlyNone,
  [SpellTargetKindEnum.Ritual]: onlyNone,
  [SpellTargetKindEnum.Radius]: [None, ResistanceRollArea],
  [SpellTargetKindEnum.Area]: [None, ResistanceRoll, ResistanceRollArea],
  [SpellTargetKindEnum.Creates]: [None, SpiritCombatRound, SpiritCombatDefeat],
  [SpellTargetKindEnum.Creature]: oneBeing,
  [SpellTargetKindEnum.Spirit]: oneBeing,
  [SpellTargetKindEnum.HitLocation]: oneTarget,
  [SpellTargetKindEnum.Object]: oneTarget,
};

/**
 * The Resisted By choices that make sense for a target kind; an unset or unknown kind allows all.
 * A stored value outside the list is kept as the last choice, so the sheet doesn't change it.
 */
export function resistedByChoices(
  targetKind: string,
  current: SpellResistedByEnum,
): SpellResistedByEnum[] {
  const choices = [...(resistedByForTargetKind[targetKind] ?? Object.values(SpellResistedByEnum))];
  return choices.includes(current) ? choices : [...choices, current];
}

// Se core book p247
export interface Spell {
  /** Learned strength */
  points: number;
  castingRange: SpellRangeEnum;
  duration: SpellDurationEnum;
  concentration: SpellConcentrationEnum; // All Sorcery is Active
  isRitual: boolean;
  /** Requires POW sacrifice by caster (possibly from others see core book p249) */
  isEnchantment: boolean;
  /** How an unwilling target can resist the spell after a successful cast (p.145-147, 254) */
  resistedBy: SpellResistedByEnum;
  /** What the spell's effect attaches to (#1080) */
  targetKind: SpellTargetKindEnum;
  /** Not stopped by spell barriers such as Countermagic and Shield */
  passesSpellBarriers: boolean;
  descriptionRqidLink: RqidLink | undefined;
}
