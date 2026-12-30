import type { RqgItem } from "../items/rqg-item";
import { DamageDegree, WeaponDesignation } from "./combat-calculations.defs";

export type CombatOutcome = {
  /** The parry would damage the attacking weapon, but it was a missile attack that can't be hurt that way. */
  attackingWeaponSpared: boolean;
  /** How damaging the hit is, after a missile that can't do special damage is accounted for. */
  damageDegree: DamageDegree;
  // /** The base amount of damage to start calculations from */
  // attackerWeaponDamage: number | undefined;
  // /** How much damage should be applied to the defenders parry weapon */
  // defenderWeaponDamage: number | undefined;
  /**
   * The evaluated damage roll. If no damage is done, it's undefined.
   */
  damageRoll: Roll | undefined;
  /**
   * How much damage should be applied to either the defenders parry weapon
   * or the attacking weapon, if any. Which weapon it applies to is calculated elsewhere.
   */
  weaponDamage: number | undefined;
  /** The weapon (if any) that should be damaged */
  damagedWeapon: RqgItem | undefined;
  /** How much damage should be applied to the defenders hitlocation, AP not subtracted yet, but parrying weapon HP is */
  defenderHitLocationDamage: number | undefined;
  /**
   * The hit location that should get the damage can be either the parry weapon HL (true)
   * or from the D20 roll (false)
   */
  useParryHitLocation: boolean;
  // /** If true don't use D20 roll, but the hit location of the parrying weapon instead */
  // parryingHitLocation: boolean;
  /** Do not subtract armor when applying damage to a hit location */
  ignoreDefenderAp: boolean;
  /** used in attack-chat-template.hbs */
  weaponDoingDamage: WeaponDesignation;
};

export type AttackDamages = {
  weaponDamage: number | undefined;
  defenderHitLocationDamage: number | undefined;
  affectParryingHitLocation: boolean;
};
