import type { AttackHalvings } from "./attack-halvings";
import type { UsageType } from "@item-model/weapon-data-model.ts";
import type { CombatRollHeaderPartData } from "./combat-roll-header.types.ts";
import type { AttackFooterData } from "./attack-footer.types.ts";

export type AttackDialogContext = CombatRollHeaderPartData &
  AttackFooterData & {
    formData: AttackDialogFormData;

    ammoQuantity: number;
    isOutOfAmmo: boolean;
    /** The launcher's ammo choices, empty for weapons that aren't launchers. */
    projectileOptions: SelectOptionData<string>[];
    selectedProjectileId: string;
    usageTypeOptions: SelectOptionData<UsageType>[];
    augmentOptions: SelectOptionData<number>[];
    targetOptions: SelectOptionData<string>[];
    selectedTarget: string;
    attackerOptions: SelectOptionData<string>[];
    attackingWeaponOptions: SelectOptionData<string>[];
    damageBonusSourceOptions: SelectOptionData<string>[];
    hitLocationFormulaOptions: SelectOptionData<string>[];
    aimedBlowOptions: SelectOptionData<number>[];
    halvings: AttackHalvings;
    weaponIsNatural: boolean;
    selectedWeaponUsageHasDamageBonus: boolean;
    isSelectedWeaponBroken: boolean;
    isHitLocationAutoFromBelow: boolean;
  };

export type AttackDialogFormData = {
  attackingTokenOrActorUuid: string;
  attackingWeaponUuid: string;
  usageType: UsageType;
  attackDamageBonus: string;
  attackExtraDamage: string;
  reduceAmmoQuantity: boolean;
  hitLocationFormula: string;
  hitLocationFormulaBeforeProne: string;
  proneAttackerPrev: boolean;
  aimedBlow: number;
  augmentModifier: string;
  proneAttacker: boolean;
  proneTarget: boolean;
  unawareTarget: boolean;
  darkness: boolean;
  halved: boolean;
  otherModifierDescription: string;
  otherModifier: string;
};
