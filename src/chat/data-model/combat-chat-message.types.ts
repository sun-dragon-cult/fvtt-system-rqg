import type { weaponDesignation } from "./combat-chat-message.defs";
import type { attackState } from "./combat-chat-message.defs";
import type { CombatManeuver, UsageType } from "@item-model/weapon-data-model.ts";

export type AttackState = (typeof attackState)[number];
export type WeaponDesignation = (typeof weaponDesignation)[number];

export type ChatMessageTypes = "combat";

// Narrowed actor type for subtype "combat"
export type CombatChatMessage = ChatMessage & { system: CombatDataPropertiesData };

export interface CombatDataSourceData {
  attackState: AttackState;
  attackingTokenOrActorUuid: string;
  defendingTokenOrActorUuid: string | undefined;
  attackRoll: string | object; // JSONField can be string or parsed object
  attackCombatManeuver: CombatManeuver;
  attackExtraDamage: string | undefined;
  /** Magic damage of the fired projectile, recorded on firing since its spells are spent then. */
  attackProjectileDamage: string;
  /** Replaces the weapon's damage dice, such as 3d6 of a Firearrow fired from a bow. */
  attackDamageOverride: string;
  /** A magical missile of Multimissile: it can't impale or crush, only the original can. */
  attackIsMagicMissile: boolean;
  attackDamageBonus: string | undefined;
  actorDamagedApplied: boolean;
  weaponDamageApplied: boolean;
  attackWeaponUuid: string | undefined;
  attackWeaponUsage: UsageType;
  defenceWeaponUsage: UsageType | undefined;
  outcomeDescription: string | undefined;
  defenceRoll: string | object | undefined; // JSONField can be string or parsed object
  attackerFumbled: boolean;
  defenderFumbled: boolean;
  damageRoll: string | object | undefined; // JSONField can be string or parsed object
  hitLocationRoll: string | object | undefined; // JSONField can be string or parsed object
  ignoreDefenderAp: boolean;
  weaponDamage: number | undefined;
  defenderHitLocationDamage: number | undefined;
  /** The damage got past a parry, so it goes to the hit location of the parrying weapon (Q&A on Core p.218). */
  useParryHitLocation: boolean;
  damagedWeaponUuid: string | undefined;
  attackerFumbleOutcome: string | undefined;
  defenderFumbleOutcome: string | undefined;
  weaponDoingDamage: WeaponDesignation | undefined;
}

export interface CombatDataPropertiesData extends CombatDataSourceData {}

export interface CombatDataSource {
  type: "combat";
  system: CombatDataSourceData;
}

export interface CombatDataProperties {
  type: "combat";
  system: CombatDataPropertiesData;
}

export type RqgChatMessageDataSource = CombatDataSource;
export type RqgChatMessageDataProperties = CombatDataProperties;
