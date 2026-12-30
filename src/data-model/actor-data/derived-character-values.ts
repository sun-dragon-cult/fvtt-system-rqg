import { RqgCalculations } from "../../system/rqg-calculations";
import type { SkillCategories } from "./skill-categories";

export type CharacteristicDerivedInput = {
  str: number | null | undefined;
  con: number | null | undefined;
  siz: number | null | undefined;
  dex: number | null | undefined;
  int: number | null | undefined;
  pow: number | null | undefined;
  cha: number | null | undefined;
  isCreature: boolean;
  /** Added to STR for the damage bonus only. */
  damageBonusStrength?: number;
  /** Steps up the Damage Bonus table when STR+SIZ is 40 or less. */
  damageBonusSteps?: number;
};

export type CharacteristicDerivedValues = {
  dexStrikeRank: number | null | undefined;
  sizStrikeRank: number | null | undefined;
  damageBonus: string;
  healingRate: number;
  spiritCombatDamage: string;
  skillCategoryModifiers: SkillCategories;
};

export function getCharacteristicDerivedValues(
  input: CharacteristicDerivedInput,
): CharacteristicDerivedValues {
  const skillCategoryModifiers = RqgCalculations.skillCategoryModifiers(
    input.str,
    input.siz,
    input.dex,
    input.int,
    input.pow,
    input.cha,
    input.isCreature,
  ) as SkillCategories;

  return {
    dexStrikeRank: RqgCalculations.dexSR(input.dex),
    sizStrikeRank: RqgCalculations.sizSR(input.siz),
    damageBonus: RqgCalculations.damageBonus(
      input.str == null ? input.str : input.str + (input.damageBonusStrength ?? 0),
      input.siz,
      input.damageBonusSteps,
    ),
    healingRate: RqgCalculations.healingRate(input.con),
    spiritCombatDamage: RqgCalculations.spiritCombatDamage(input.pow, input.cha),
    skillCategoryModifiers,
  };
}

export function applyEquippedEncumbrancePenalty(
  base: SkillCategories,
  equippedMovementEncumbrancePenalty: number,
): SkillCategories {
  const delta = equippedMovementEncumbrancePenalty * 5;
  return {
    ...base,
    agility: base.agility + delta,
    manipulation: base.manipulation + delta,
    stealth: base.stealth + delta,
    meleeWeapons: base.meleeWeapons + delta,
    missileWeapons: base.missileWeapons + delta,
    naturalWeapons: base.naturalWeapons + delta,
    shields: base.shields + delta,
  };
}

/**
 * The DEX that strike rank, skill category modifiers, Dodge and Jump follow. It leaves out DEX from
 * a spell that states those bonuses itself, like Coordination (RBM p.111).
 */
export function dexterityForDerivedValues(system: {
  characteristics: { dexterity: { value?: number | null } };
  effect?: { add?: { derivedDexterity?: number } };
}): number | null | undefined {
  const dex = system.characteristics.dexterity.value;
  return dex == null ? dex : dex + (system.effect?.add?.derivedDexterity ?? 0);
}
