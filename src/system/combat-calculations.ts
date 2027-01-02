import type { AttackDamages, CombatOutcome } from "./combat-calculations.types.ts";
import { AbilitySuccessLevelEnum } from "../rolls/ability-roll/ability-roll.defs";
import {
  assertDocumentSubType,
  isDocumentSubType,
  localize as realLocalize,
  requireValue,
  RqgError,
} from "./util";
import { attackParryMap } from "./attack-parry-table";
import { AbilityRoll } from "../rolls/ability-roll/ability-roll";
import type { RqgItem } from "../items/rqg-item";
import { ItemTypeEnum } from "@item-model/item-types.ts";
import type { UsageType, WeaponItem } from "@item-model/weapon-data-model.ts";
import type { DamageType } from "@item-model/weapon-enums.ts";
import {
  DamageDegree,
  dodgeDamageDegreeTable,
  dodgeIgnoreApTable,
  parryDamageDegreeTable,
  parryDamagedWeaponTable,
  parryIgnoreApTable,
  WeaponDesignation,
  weaponForDamageTable,
} from "./combat-calculations.defs";
import { attackDodgeMap } from "./attack-dodge-table";
import { DamageRoll } from "../rolls/damage-roll/damage-roll";
import type { DefenceType } from "../applications/attack-flow/defence-dialog-data.types.ts";

export const exportedForTesting = {
  calculateDamages,
  getDamagedWeapon,
  applyDamageBonusToFormula,
};

let localize = (key: string): string => realLocalize(key); // Default implementation

/**
 * Make it possible to mock localize to make this testable
 */
export function __setLocalizeFunction(mockLocalize: (key: string) => string) {
  localize = mockLocalize;
}

/**
 * Provide a collected result of the outcome of a combat attack.
 */
export async function combatOutcome(
  defence: DefenceType | undefined,
  attackRoll: AbilityRoll,
  defenceRoll: AbilityRoll | undefined,
  attackingWeapon: RqgItem,
  attackWeaponUsageType: UsageType,
  attackDamageBonus: string,
  attackExtraDamage: string,
  attackProjectileDamage: string,
  defenceDamageBonus: string,
  parryingWeapon: RqgItem | undefined | null,
  parryWeaponUsageType: UsageType | undefined,
  attackingWeaponDamageType: DamageType,
  parryingWeaponDamageType: DamageType,
  isMagicMissile = false,
  attackDamageOverride = "",
): Promise<CombatOutcome> {
  const attackSuccessLevel = attackRoll.successLevel;
  requireValue(
    attackSuccessLevel,
    "Tried to calculate combat outcome without an evaluated attack roll",
  );

  assertDocumentSubType<WeaponItem>(attackingWeapon, ItemTypeEnum.Weapon);
  if (parryingWeapon != null) {
    assertDocumentSubType<WeaponItem>(parryingWeapon, ItemTypeEnum.Weapon);
  }

  const defenceSuccessLevel = defenceRoll?.successLevel ?? AbilitySuccessLevelEnum.Failure;
  const defenceUsed = defence ?? "ignore";

  const rolledDamageDegree = getDamageDegree(defenceUsed, attackSuccessLevel, defenceSuccessLevel);
  if (rolledDamageDegree === DamageDegree.None) {
    return createEmptyCombatOutcome();
  }

  const damagedWeaponDesignation = getDamagedWeapon(
    defence,
    attackSuccessLevel,
    defenceSuccessLevel,
  );
  if (
    damagedWeaponDesignation === WeaponDesignation.AttackingWeapon &&
    !canParryDamageAttackingWeapon(attackingWeapon, attackWeaponUsageType, isMagicMissile)
  ) {
    return { ...createEmptyCombatOutcome(), attackingWeaponSpared: true };
  }

  const weaponDoingDamageDesignation: WeaponDesignation =
    getWeaponDoingDamage(defence, attackSuccessLevel, defenceSuccessLevel) ??
    WeaponDesignation.None;

  const weaponDoingDamage = getWeaponItemDoingDamage(
    weaponDoingDamageDesignation,
    attackingWeapon,
    parryingWeapon ?? undefined,
  );
  const usage = getWeaponDoingDamageUsage(
    weaponDoingDamageDesignation,
    attackWeaponUsageType,
    parryWeaponUsageType,
  );
  const damagedWeapon = getDamagedWeaponItem(
    damagedWeaponDesignation,
    attackingWeapon,
    parryingWeapon,
  );

  if (weaponDoingDamageDesignation === WeaponDesignation.None) {
    return createEmptyCombatOutcome();
  }
  requireValue(usage, "No weapon usage for combatOutcome calculations");
  assertDocumentSubType<WeaponItem>(weaponDoingDamage, ItemTypeEnum.Weapon);

  const weaponDoingDamageDamageType =
    weaponDoingDamageDesignation === "attackingWeapon"
      ? attackingWeaponDamageType
      : parryingWeaponDamageType;

  const isAttackingWeapon = weaponDoingDamageDesignation === WeaponDesignation.AttackingWeapon;
  const damageDegree = isAttackingWeapon
    ? missileDamageDegree(rolledDamageDegree, isMagicMissile, !!attackDamageOverride)
    : rolledDamageDegree;
  const attackingDamageBonus = isMagicMissile
    ? "" // Magic missiles get no damage bonus (Red Book of Magic Q&A, Multimissile)
    : attackDamageBonus;
  const damageBonus = isAttackingWeapon ? attackingDamageBonus : defenceDamageBonus;
  const damageFormula = weaponDoingDamage?.getDamageFormula(
    usage,
    damageDegree,
    weaponDoingDamageDamageType,
    isAttackingWeapon ? attackDamageOverride : "",
    // A missile's spells may be spent by now, so its magical damage was set when it was fired
    isAttackingWeapon && usage === "missile" ? attackProjectileDamage : undefined,
    damageBonus,
  );
  if (damageFormula == null) {
    requireValue(damageFormula, "Tried to calculate combat outcome without a damage formula");
  }
  const extraDamageFormula = isAttackingWeapon
    ? formatDamagePart(attackExtraDamage, "RQG.Roll.DamageRoll.ExtraDamage", "+")
    : "";
  const damageFormulaWithExtraDamage = `${damageFormula}${extraDamageFormula}`;
  const damageFormulaWithDb = applyDamageBonusToFormula(damageFormulaWithExtraDamage, damageBonus);

  const damageRoll = await evaluateDamageRoll(damageFormulaWithDb);

  const damages = calculateDamages(
    defence,
    damageRoll.total,
    attackSuccessLevel,
    defenceSuccessLevel,
    parryingWeapon?.system.hitPoints.value ?? undefined,
    attackingWeapon?.system.hitPoints.value ?? undefined,
  );
  const { weaponDamage, defenderHitLocationDamage, affectParryingHitLocation } =
    isDocumentSubType<WeaponItem>(damagedWeapon, ItemTypeEnum.Weapon) &&
    damagedWeapon.system.isNatural
      ? naturalWeaponDamages(damages, damageRoll.total ?? 0)
      : damages;

  return {
    attackingWeaponSpared: false,
    damageDegree,
    damageRoll,
    weaponDamage,
    damagedWeapon,
    defenderHitLocationDamage,
    useParryHitLocation: affectParryingHitLocation,
    ignoreDefenderAp: getIgnoreArmor(defence, attackSuccessLevel, defenceSuccessLevel),
    weaponDoingDamage: weaponDoingDamageDesignation,
  };
}

/**
 * A natural weapon has no hit points of its own. All the damage done to it goes to its hit
 * location, less the armor there, whether it attacks or parries (Q&A on Core p.197).
 */
export function naturalWeaponDamages(damages: AttackDamages, damageRolled: number): AttackDamages {
  return damages.affectParryingHitLocation
    ? { ...damages, weaponDamage: undefined, defenderHitLocationDamage: damageRolled }
    : { ...damages, weaponDamage: damageRolled };
}

/** A parry can damage a melee or thrown weapon, but not what shot the missile (Core p.199). */
function canParryDamageAttackingWeapon(
  attackingWeapon: WeaponItem,
  usage: UsageType,
  isMagicMissile: boolean,
): boolean {
  return usage !== "missile" || (attackingWeapon.system.isThrownWeapon && !isMagicMissile);
}

/**
 * Only the original missile of Multimissile can impale or crush; the magic ones still do critical
 * damage, read as the maximum normal damage (RBM p.117). Firearrow gets no extra special or
 * critical damage (Red Book of Magic Q&A).
 */
export function missileDamageDegree(
  degree: DamageDegree,
  isMagicMissile: boolean,
  isFirearrow: boolean,
): DamageDegree {
  if (degree === DamageDegree.None || (!isMagicMissile && !isFirearrow)) {
    return degree;
  }
  return degree === DamageDegree.MaxSpecial && !isFirearrow
    ? DamageDegree.MaxNormal
    : DamageDegree.Normal;
}

/**
 * Format a damage part of a damage formula with a description in brackets.
 * The description is localized.
 * The prefixOperator is added before the damage formula if supplied.
 */
export function formatDamagePart(
  damageFormula: string, // Can also be a db placeholder like "+db"
  description: string,
  prefixOperator: string = "",
): string {
  if (!damageFormula.trim()) {
    return ""; // 0 or empty string does not add the description
  }

  const compoundFormulaRegex = new RegExp("(?<!^)[+-]"); // contains + or - but ignore the first character to not match "+db"
  const isCompoundFormula = compoundFormulaRegex.test(damageFormula);
  const translatedDescription = localize(description);

  if (isCompoundFormula) {
    return `${prefixOperator}(${damageFormula})[${translatedDescription}]`;
  } else {
    return `${prefixOperator}${damageFormula}[${translatedDescription}]`;
  }
}

export function getMasterOpponentModifier(
  modifiedAttackChance: number,
  modifiedDefenceChance: number,
): { attackModifier: number; defenceModifier: number } {
  const attackOverHundred = Math.max(0, modifiedAttackChance - 100);
  const defenceOverHundred = Math.max(0, modifiedDefenceChance - 100);

  if (attackOverHundred > 0 && defenceOverHundred > 0) {
    // Both above 100: reduce both by the highest over-100 amount
    const reduction = -Math.max(attackOverHundred, defenceOverHundred);
    return { attackModifier: reduction, defenceModifier: reduction };
  }

  // Only attack above 100: reduce defender
  if (attackOverHundred > 0) {
    return { attackModifier: 0, defenceModifier: -attackOverHundred };
  }

  // Only defence above 100: reduce attacker
  if (defenceOverHundred > 0) {
    return { attackModifier: -defenceOverHundred, defenceModifier: 0 };
  }

  return { attackModifier: 0, defenceModifier: 0 };
}

// *** Helper functions ***
function getWeaponItemDoingDamage(
  designation: WeaponDesignation,
  attackingWeapon: RqgItem,
  parryingWeapon: RqgItem | undefined,
): RqgItem | undefined {
  const weaponItemMap = new Map<WeaponDesignation, RqgItem | undefined>([
    [WeaponDesignation.None, undefined],
    [WeaponDesignation.AttackingWeapon, attackingWeapon],
    [WeaponDesignation.ParryWeapon, parryingWeapon ?? undefined],
  ]);
  return designation === WeaponDesignation.None ? undefined : weaponItemMap.get(designation);
}

function getWeaponDoingDamageUsage(
  designation: WeaponDesignation,
  attackWeaponUsageType: UsageType,
  parryWeaponUsageType: UsageType | undefined,
): UsageType | undefined {
  return designation === WeaponDesignation.AttackingWeapon
    ? attackWeaponUsageType
    : parryWeaponUsageType;
}

function getDamagedWeaponItem(
  designation: WeaponDesignation,
  attackingWeapon: RqgItem,
  parryingWeapon: RqgItem | undefined | null,
): RqgItem | undefined {
  return designation === WeaponDesignation.None
    ? undefined
    : designation === WeaponDesignation.AttackingWeapon
      ? attackingWeapon
      : (parryingWeapon ?? undefined);
}

function createEmptyCombatOutcome(): CombatOutcome {
  return {
    attackingWeaponSpared: false,
    damageDegree: DamageDegree.None,
    damageRoll: undefined,
    weaponDamage: undefined,
    damagedWeapon: undefined,
    defenderHitLocationDamage: undefined,
    useParryHitLocation: false,
    ignoreDefenderAp: false,
    weaponDoingDamage: WeaponDesignation.None,
  };
}

// A critical's maximised parts are already numbers in the formula; the damage bonus and magic are rolled.
async function evaluateDamageRoll(damageFormula: string): Promise<Roll> {
  const damageRoll = new DamageRoll(damageFormula);
  try {
    await damageRoll.evaluate();
    requireValue(damageRoll.total, "damage roll was not yet evaluated?");
  } catch (e) {
    ui.notifications?.error(`Failed to evaluate damage roll: ${damageFormula}`);
    console.warn("Failed to evaluate damage roll", e);
  }

  return damageRoll;
}

function calculateDamages(
  defence: DefenceType | undefined,
  damageRolled: number | undefined,
  attackSuccessLevel: AbilitySuccessLevelEnum,
  defenceSuccessLevel: AbilitySuccessLevelEnum | undefined,
  parryingWeaponHp: number | undefined,
  attackingWeaponHp: number | undefined,
): AttackDamages {
  requireValue(damageRolled, "Tried to calculate damages without a rolled damage");

  switch (defence) {
    case "parry":
      return calculateParryDamages(
        attackSuccessLevel,
        defenceSuccessLevel,
        damageRolled,
        parryingWeaponHp ?? 0,
        attackingWeaponHp ?? 0,
      );

    case "dodge":
      return calculateDodgeDamages(attackSuccessLevel, defenceSuccessLevel, damageRolled);

    case "ignore":
    default:
      return calculateDodgeDamages(
        attackSuccessLevel,
        AbilitySuccessLevelEnum.Failure,
        damageRolled,
      );
  }
}

function getIgnoreArmor(
  defence: DefenceType | undefined,
  attackSuccessLevel: AbilitySuccessLevelEnum,
  defenceSuccessLevel: AbilitySuccessLevelEnum,
): boolean {
  const errorMsg = "Tried to get if armor should be ignored for unsupported AbilitySuccessLevel";

  switch (defence) {
    case "parry": {
      const damageDegree = parryIgnoreApTable[attackSuccessLevel]?.[defenceSuccessLevel];
      requireValue(damageDegree, errorMsg);
      return damageDegree;
    }

    case "dodge":
    case "ignore": {
      const damageDegree = dodgeIgnoreApTable[attackSuccessLevel]?.[defenceSuccessLevel];
      requireValue(damageDegree, errorMsg);
      return damageDegree;
    }

    default:
      throw new RqgError("Tried to get damage degree for invalid defence");
  }
}

/**
 * Calculate what weapon should get damage. Attacking Weapon, Defending Weapon or no weapon.
 */
function getDamagedWeapon(
  defence: DefenceType | undefined,
  attackSuccessLevel: AbilitySuccessLevelEnum,
  defenceSuccessLevel: AbilitySuccessLevelEnum,
): WeaponDesignation {
  if (defence === "dodge" || defence === "ignore") {
    return WeaponDesignation.None;
  }

  const damageDegree = parryDamagedWeaponTable[attackSuccessLevel]?.[defenceSuccessLevel];
  requireValue(damageDegree, "Tried to get damaged weapon for unsupported AbilitySuccessLevel");
  return damageDegree;
}

function getWeaponDoingDamage(
  defence: DefenceType | undefined,
  attackSuccessLevel: AbilitySuccessLevelEnum,
  defenceSuccessLevel: AbilitySuccessLevelEnum,
): WeaponDesignation | undefined {
  if ([undefined, "dodge", "ignore"].includes(defence)) {
    return WeaponDesignation.AttackingWeapon;
  }
  return weaponForDamageTable[attackSuccessLevel]?.[defenceSuccessLevel];
}

export function getDamageDegree(
  defence: DefenceType,
  attackSuccessLevel: AbilitySuccessLevelEnum,
  defenceSuccessLevel: AbilitySuccessLevelEnum = AbilitySuccessLevelEnum.Failure,
): DamageDegree {
  const errorMsg = "Tried to get damage degree for unsupported AbilitySuccessLevel";

  switch (defence) {
    case "parry": {
      const damageDegree = parryDamageDegreeTable[attackSuccessLevel]?.[defenceSuccessLevel];
      requireValue(damageDegree, errorMsg);
      return damageDegree;
    }

    case "dodge":
    case "ignore": {
      const damageDegree = dodgeDamageDegreeTable[attackSuccessLevel]?.[defenceSuccessLevel];
      requireValue(damageDegree, errorMsg);
      return damageDegree;
    }

    default:
      throw new RqgError("Tried to get damage degree for invalid defence");
  }
}

/**
 * Evaluate results from the "Attack & Parry Results" table

 * @param attackSuccessLevel
 * @param defenceSuccessLevel
 * @param damageRolled This can be the attacking weapon or the defending weapon damage
 * @param parryingWeaponHp
 * @param attackingWeaponHp
 */
function calculateParryDamages(
  attackSuccessLevel: AbilitySuccessLevelEnum,
  defenceSuccessLevel: AbilitySuccessLevelEnum | undefined,
  damageRolled: number,
  parryingWeaponHp: number,
  attackingWeaponHp: number,
): AttackDamages {
  if (defenceSuccessLevel == null) {
    const msg = "Tried to calculate parry outcome without parry success level";
    throw new RqgError(msg, attackSuccessLevel);
  }
  const damageOutcomeFn = attackParryMap.get(`${attackSuccessLevel}-${defenceSuccessLevel}`);
  if (!damageOutcomeFn) {
    throw new RqgError("Didn't find a damage calculating function from attack/parry table");
  }

  return damageOutcomeFn(damageRolled, parryingWeaponHp, attackingWeaponHp);
}

/**
 * Evaluate results from the "Dodge Results" table
 **/
function calculateDodgeDamages(
  attackSuccessLevel: AbilitySuccessLevelEnum,
  defenceSuccessLevel: AbilitySuccessLevelEnum | undefined,
  damageRolled: number,
): AttackDamages {
  if (defenceSuccessLevel == null) {
    const msg = "Tried to calculate dodge outcome without dodge success level";
    throw new RqgError(msg, attackSuccessLevel);
  }
  const damageOutcomeFn = attackDodgeMap.get(`${attackSuccessLevel}-${defenceSuccessLevel}`);
  if (!damageOutcomeFn) {
    throw new RqgError("Didn't find a damage calculating function from attack/dodge table");
  }

  return damageOutcomeFn(damageRolled);
}

/** Half a damage bonus, e.g. 1d4 => 1d2 (Core p.212). Warns and returns "" when it isn't XdY. */
export function halveDamageBonus(damageBonus: string): string {
  let oddDie = "";
  let [dice, sides] = damageBonus
    .toLowerCase()
    .trim()
    .split("d")
    .map((n) => Number(n));
  if (!dice || !sides) {
    const msg = `Invalid damage bonus format "${damageBonus}", expected XdY`;
    ui.notifications?.warn(msg);
    console.warn("RQG | ", msg, damageBonus);
    return "";
  }
  if (Math.abs(dice) === 1) {
    sides = sides / 2;
  } else {
    if (Math.abs(dice) % 2 !== 0) {
      const sign = Math.sign(Number(damageBonus.split("d")[0])) === -1 ? "-" : "+";

      // In case the number of die is not even, add another halved die. half 3d6 => 1d6+1d3
      // Assumes sides is an even number, won't work for 1d3, but that is not used as DB in RQG
      oddDie = `${sign}1d${sides / 2}`;
    }
    dice = Math.floor(dice / 2);
  }
  return `${dice}d${sides}${oddDie}`;
}

/**
 * If the damageFormula contains db or db/2 then apply the damageBonus die string instead of that placeholder.
 * If db/2 is specified in damageFormula, reduce the damageBonus formula by half.
 */
export function applyDamageBonusToFormula(
  damageFormula: string,
  damageBonus: string | undefined,
): string {
  // Do not add damage bonus if it's 0
  if (!damageBonus || damageBonus === "0") {
    return damageFormula.replace(/\s*\+\s*db(\/2)?/g, "");
  }

  // Calculate half damage bonus
  if (damageFormula.includes("db/2")) {
    const halfDamageBonus = halveDamageBonus(damageBonus);
    if (!halfDamageBonus) {
      return damageFormula.replace(/\s*\+\s*db(\/2)?/g, "");
    }
    return damageFormula.replaceAll(
      "db/2",
      formatDamagePart(halfDamageBonus, "RQG.Roll.DamageRoll.DamageBonus"),
    );
  } else {
    // Add full damage bonus
    return damageFormula.replaceAll(
      "db",
      formatDamagePart(damageBonus, "RQG.Roll.DamageRoll.DamageBonus"),
    );
  }
}

/**
 * Split the damage formula into a part without damage bonus and a part with damage bonus placeholder.
 * Also remove extra spaces from the formula.
 */
export function getNormalizedDamageFormulaAndDamageBonus(damageFormula: string): {
  damageFormula: string;
  damageBonusPlaceholder: string;
} {
  const normalizedDamageFormula = damageFormula.replaceAll(" ", "");
  const damageFormulaWithoutDb = normalizedDamageFormula.replaceAll(/\+db\/2|\+db/g, "");
  const damageBonusPlaceholder = normalizedDamageFormula.includes("db/2")
    ? "+db/2"
    : normalizedDamageFormula.includes("db")
      ? "+db"
      : "";

  return {
    damageFormula: damageFormulaWithoutDb,
    damageBonusPlaceholder: damageBonusPlaceholder,
  };
}
