import type { RqgItem } from "@items/rqg-item.ts";
import type { RqidString } from "../../system/api/rqid-api";
import type { AttackOptions } from "../../rolls/roll-method-options";
import { RqidLink } from "../shared/rqid-link";
import { RqgItemDataModel } from "./rqg-item-data-model";
import { physicalItemSchemaFields } from "../shared/physical-item-schema-fields";
import { rqidLinkSchemaField } from "../shared/rqid-link-field";
import { resourceSchemaField } from "../shared/resource-schema-field";
import { weaponCombatManeuverSchemaField } from "../shared/combat-maneuver-schema-field";
import { enumChoices } from "../shared/enum-choices";
import {
  weaponUsageChoices,
  weaponUsageTypes,
  type WeaponUsageType,
} from "../shared/weapon-usage-choices";
import { encodeLegacyWeaponSkillReferenceInRqid } from "./weapon-skill-link";
import {
  assertDocumentSubType,
  isDocumentSubType,
  localize,
  requireValue,
  RqgError,
} from "../../system/util";
import { RqgLogger } from "../../system/logging/rqg-logger";
import {
  getWeaponUsageChanceInfo,
  type WeaponUsageChanceInfo,
} from "../../items/weapon-item/weapon-skill-links";
import { ActorTypeEnum, type CharacterActor } from "../actor-data/rqg-actor-data";
import { DamageDegree } from "../../system/combat-calculations.defs";
import {
  formatDamagePart,
  getNormalizedDamageFormulaAndDamageBonus,
  halveDamageBonus,
} from "../../system/combat-calculations";
import { combatManeuverNames, combatManeuverPrefix, damageType } from "./weapon-enums";
import type { DamageType } from "./weapon-enums";
import { toKey, toLabel } from "../../system/localized-key";

const logger = new RqgLogger("WeaponDataModel");

/** A stored combat maneuver name as shown in the current language. */
export const combatManeuverLabel = (value: string): string =>
  toLabel(value, combatManeuverPrefix, combatManeuverNames);

/** The combat maneuver name to store for typed or picked text. */
export const combatManeuverKey = (text: string): string =>
  toKey(text, combatManeuverPrefix, combatManeuverNames);
export type WeaponItem = RqgItem & { system: Item.SystemOfType<"weapon"> };

export const damageTypeOptions: SelectOptionData<DamageType>[] = Object.values(damageType).map(
  (damageType) => ({
    value: damageType,
    label: "RQG.Item.Weapon.DamageTypeEnum." + damageType,
  }),
);

export type UsageType = WeaponUsageType;

export type CombatManeuver = {
  //** name used to identify this maneuver */
  name: string;
  damageType: DamageType | string;
  description?: string | null;
};

export type Usage = {
  /** The corresponding skill */
  skillRqidLink: RqidLink<RqidString | ""> | undefined;
  combatManeuvers: CombatManeuver[];
  /** Weapon damage formula */
  damage: string;
  minStrength: number;
  minDexterity: number;
  //** Melee weapon SR */
  strikeRank?: number | null;
};

const { ArrayField, BooleanField, NumberField, SchemaField, StringField } = foundry.data.fields;

function usageEffectSchemaField() {
  return new SchemaField({
    attack: new NumberField({ integer: true, nullable: false, initial: 0, persisted: false }),
    parry: new NumberField({ integer: true, nullable: false, initial: 0, persisted: false }),
    // Magical damage, added once and never doubled by a special or maximised by a critical
    // (Core p.203, p.204): Bladesharp's +N, and dice like Slash's "+(2)d6" concatenated by ADD changes.
    magicDamage: new NumberField({ integer: true, nullable: false, initial: 0, persisted: false }),
    magicDamageDice: new StringField({
      blank: true,
      nullable: false,
      initial: "",
      persisted: false,
    }),
  });
}

function usageEffectMultiplierSchemaField() {
  return new SchemaField({
    // How many times the weapon's own damage dice are rolled, e.g. 2 for True Sword.
    damage: new NumberField({ nullable: false, min: 0, initial: 1, persisted: false }),
  });
}

function usageSchemaField() {
  return new SchemaField({
    skillRqidLink: rqidLinkSchemaField({ nullable: true }),
    combatManeuvers: new ArrayField(
      weaponCombatManeuverSchemaField({
        name: { blank: true, nullable: false, initial: "" },
        damageType: {
          blank: false,
          nullable: false,
          initial: damageType.Crush,
          choices: enumChoices(damageType, "RQG.Item.Weapon.DamageTypeEnum."),
        },
        description: { blank: true, nullable: true, initial: "" },
      }),
    ),
    damage: new StringField({ blank: true, nullable: false, initial: "" }),
    minStrength: new NumberField({ integer: true, min: 0, nullable: false, initial: 0 }),
    minDexterity: new NumberField({ integer: true, min: 0, nullable: false, initial: 0 }),
    strikeRank: new NumberField({ integer: true, min: 0, nullable: true, initial: 0 }),
  });
}

function defineWeaponSchema() {
  return {
    ...physicalItemSchemaFields(),
    effect: new SchemaField({
      add: new SchemaField({
        melee: usageEffectSchemaField(),
        missile: usageEffectSchemaField(),
      }),
      multiply: new SchemaField({
        melee: usageEffectMultiplierSchemaField(),
        missile: usageEffectMultiplierSchemaField(),
      }),
      // Firearrow's damage replaces the missile's own
      override: new SchemaField({
        missile: new SchemaField({
          damage: new StringField({ blank: true, nullable: false, initial: "", persisted: false }),
        }),
      }),
    }),
    usage: new SchemaField({
      oneHand: usageSchemaField(),
      offHand: usageSchemaField(),
      twoHand: usageSchemaField(),
      missile: usageSchemaField(),
    }),
    defaultUsage: new StringField({
      blank: false,
      nullable: true,
      initial: undefined,
      choices: weaponUsageChoices(),
    }),
    // nullableMax: a natural/body-part weapon (hitPointLocation set) has no independent max HP of
    // its own - see the sheet's blanking logic below and #1012.
    hitPoints: resourceSchemaField({ nullableMax: true }),
    hitPointLocation: new StringField({ blank: true, nullable: false, initial: "" }),
    isNatural: new BooleanField({ nullable: false, initial: false }),
    rate: new NumberField({ integer: true, min: 0, max: 5, nullable: false, initial: 0 }),
    range: new NumberField({ integer: true, min: 0, nullable: false, initial: 0 }),
    isProjectile: new BooleanField({ nullable: false, initial: false }),
    isProjectileWeapon: new BooleanField({ nullable: false, initial: false }),
    isThrownWeapon: new BooleanField({ nullable: false, initial: false }),
    isRangedWeapon: new BooleanField({ nullable: false, initial: false }),
    projectileId: new StringField({ blank: true, nullable: false, initial: "" }),
  } as const;
}

type WeaponSchema = ReturnType<typeof defineWeaponSchema>;

export class WeaponDataModel extends RqgItemDataModel<WeaponSchema> {
  static override LOCALIZATION_PREFIXES = ["RQG.Item.Weapon", "RQG.Item.Physical"];

  static override defineSchema() {
    return defineWeaponSchema();
  }

  /**
   * Encode legacy weapon skill link data into the rqid field as a legacy-encoded rqid
   * so it survives schema cleaning and can be resolved by migrations.
   *
   * Also turns combat maneuver labels into their keys, and rewrites the retired "cut" damageType
   * (renamed to "slash" before this schema's choices were fixed) so old worlds and stale compendium builds - e.g. natural weapon
   * "Claw" maneuvers imported from a pre-fix wiki module build - don't fail schema
   * validation or get silently reset to the "crush" default on import.
   */
  static override migrateData(source: Record<string, unknown>): Record<string, unknown> {
    // Also runs on the partial data of an update, where a missing rate must stay missing
    if ("rate" in source) {
      const parsedRate = Math.trunc(Number(source["rate"]));
      source["rate"] = Number.isFinite(parsedRate) ? Math.max(0, Math.min(5, parsedRate)) : 0;
    }

    const usage = source["usage"] as Record<string, Record<string, unknown>> | undefined;

    if (usage && typeof usage === "object") {
      for (const usageType of weaponUsageTypes) {
        const u = usage[usageType];
        if (!u || typeof u !== "object") {
          continue;
        }
        const encoded = encodeLegacyWeaponSkillReferenceInRqid(u);
        if (encoded) {
          u["skillRqidLink"] = encoded;
        }

        const combatManeuvers = u["combatManeuvers"];
        if (Array.isArray(combatManeuvers)) {
          for (const maneuver of combatManeuvers) {
            if (!maneuver || typeof maneuver !== "object") {
              continue;
            }
            const m = maneuver as Record<string, unknown>;
            if (m["damageType"] === "cut") {
              m["damageType"] = damageType.Slash;
            }
            // Older data stores the label in the language the item was edited in
            if (typeof m["name"] === "string") {
              m["name"] = combatManeuverKey(m["name"]);
            }
          }
        }
      }
    }

    return super.migrateData(source);
  }

  /** Open the attack dialog. `usage` preselects how the weapon is used and is remembered on it. */
  async attack(options: AttackOptions = {}): Promise<void> {
    const weapon = this.parent as unknown as WeaponItem;
    if (options.usage && options.usage !== this.defaultUsage) {
      // Dynamic imports to avoid circular dependency through weapon.ts → rqgItem.ts
      const { hasLinkedSkillReference } =
        await import("../../items/weapon-item/weapon-skill-links");
      if (!hasLinkedSkillReference(weapon, options.usage)) {
        logger.throw(
          localize("RQG.Item.Weapon.UsageNotAvailable", {
            weaponName: weapon.name ?? "",
            usage: localize(`RQG.Game.WeaponUsage.${options.usage}-full`),
          }),
        );
      }
      await weapon.update({ system: { defaultUsage: options.usage } });
    }
    const { AttackDialogV2 } = await import("../../applications/attack-flow/attack-dialog-v2");
    await new AttackDialogV2(weapon).render({ force: true });
  }

  /**
   * Attack chance (the linked skill plus weapon effect modifiers) and the STR/DEX requirement
   * status for one way of using this weapon, as wielded by the actor that owns it.
   *
   * @public since 6.2.0
   */
  getUsageInfo(usage: UsageType): WeaponUsageChanceInfo {
    const weapon = this.parent as unknown as WeaponItem;
    const actor = weapon.parent;
    if (!isDocumentSubType<CharacterActor>(actor, ActorTypeEnum.Character)) {
      return logger.throw(`getUsageInfo needs a weapon owned by a character, got ${weapon.name}`);
    }
    return getWeaponUsageChanceInfo(actor, weapon, usage);
  }

  /**
   * The weapon's magical damage as formula parts. Magical damage is added once and never doubled or
   * maximised by a special (Core p.203, p.204): Bladesharp/Dullblade/Speedart's flat damage, Slash's
   * dice, and True Sword's extra rolls of the weapon dice (RBM p.100).
   */
  getMagicDamageFormula(effectGroup: "melee" | "missile", weaponDice: string): string {
    const magicDamage = this.effect.add[effectGroup].magicDamage;
    const diceMultiplier = Math.max(1, Math.trunc(this.effect.multiply[effectGroup].damage));
    const extraWeaponDice = weaponDice
      ? Array(diceMultiplier - 1)
          .fill(weaponDice)
          .join("+")
      : "";
    return (
      (magicDamage
        ? formatDamagePart(
            String(Math.abs(magicDamage)),
            "RQG.Roll.DamageRoll.MagicDamage",
            magicDamage < 0 ? "-" : "+",
          )
        : "") +
      formatDamagePart(extraWeaponDice, "RQG.Roll.DamageRoll.MagicDamage", "+") +
      formatDamagePart(
        this.effect.add[effectGroup].magicDamageDice.replace(/^\+/, ""),
        "RQG.Roll.DamageRoll.MagicDamage",
        "+",
      )
    );
  }

  /**
   * Get a damage Roll depending on weapon usage and success level.
   * The damageBonus description & actual formula is added in applyDamageBonusToFormula
   * during combat calculations. From here it's only a placeholder like "+db".
   * `magicDamage` replaces the weapon's current magical damage, for a missile already fired.
   * `damageBonusArg` replaces the actor's damage bonus where a crushing hit uses its maximum.
   */
  getDamageFormula(
    usage: UsageType | undefined,
    damageDegree: DamageDegree,
    damageTypeArg: DamageType,
    damageOverride = "",
    magicDamage?: string,
    damageBonusArg?: string,
  ): string | undefined {
    if (!usage) {
      return undefined;
    }
    const weaponDamage = this.usage[usage].damage;
    const actor = this.parent?.parent;
    assertDocumentSubType<CharacterActor>(actor, ActorTypeEnum.Character, "Item is not embedded");
    const damageBonus = damageBonusArg ?? actor.system.attributes.damageBonus ?? "";

    requireValue(
      damageTypeArg,
      "Could not get damageType when calculating damage formula",
      this.parent,
      usage,
      damageDegree,
      damageTypeArg,
    );

    if (damageDegree === "none") {
      return undefined;
    }

    const effectGroup = usage === "missile" ? "missile" : "melee";
    const normalized = getNormalizedDamageFormulaAndDamageBonus(weaponDamage);
    const { damageBonusPlaceholder } = normalized;
    const damageFormula =
      damageOverride ||
      (effectGroup === "missile" ? this.effect.override.missile.damage : "") ||
      normalized.damageFormula;
    const magicDamagePart = magicDamage ?? this.getMagicDamageFormula(effectGroup, damageFormula);

    // The most the weapon's own share of the damage bonus can give: all, half (db/2) or none
    const maximisedDamageBonus = (): string => {
      const share =
        !damageBonusPlaceholder || !damageBonus || damageBonus === "0"
          ? ""
          : damageBonusPlaceholder === "+db/2"
            ? halveDamageBonus(damageBonus)
            : damageBonus;
      return share && this.getMaximisedDamageBonusValue(share);
    };

    if (damageDegree === "normal") {
      const wd = formatDamagePart(damageFormula, "RQG.Roll.DamageRoll.WeaponDamage");
      return `${wd}${damageBonusPlaceholder}${magicDamagePart}`;
    }

    if (damageDegree === "special") {
      switch (damageTypeArg) {
        case "crush": {
          const wd = formatDamagePart(damageFormula, "RQG.Roll.DamageRoll.WeaponDamage");
          const specialDamage = formatDamagePart(
            maximisedDamageBonus(),
            "RQG.Roll.DamageRoll.SpecialDamage",
            "+",
          );
          return `${wd}${damageBonusPlaceholder}${specialDamage}${magicDamagePart}`;
        }
        case "slash":
        case "impale": {
          const wd = formatDamagePart(damageFormula, "RQG.Roll.DamageRoll.WeaponDamage");
          const specialDamage = formatDamagePart(
            damageFormula,
            "RQG.Roll.DamageRoll.SpecialDamage",
            "+",
          );
          return `${wd}${specialDamage}${damageBonusPlaceholder}${magicDamagePart}`;
        }
        default: {
          return undefined; // parry or special
        }
      }
    }

    if (damageDegree === "maxNormal" || damageDegree === "maxSpecial") {
      const damageFormulaRoll = new Roll(damageFormula);
      damageFormulaRoll.evaluateSync({ maximize: true });
      const evaluatedWeaponDamage = formatDamagePart(
        damageFormulaRoll.total?.toString() ?? "",
        "RQG.Roll.DamageRoll.WeaponDamage",
      );
      if (damageDegree === "maxNormal") {
        return `${evaluatedWeaponDamage}${damageBonusPlaceholder}${magicDamagePart}`;
      }

      switch (damageTypeArg) {
        case "crush": {
          const evaluatedDamageBonus = formatDamagePart(
            maximisedDamageBonus(),
            "RQG.Roll.DamageRoll.DamageBonus",
            "+",
          );
          const evaluatedSpecialDamage = formatDamagePart(
            maximisedDamageBonus(),
            "RQG.Roll.DamageRoll.SpecialDamage",
            "+",
          );
          return `${evaluatedWeaponDamage}${evaluatedDamageBonus}${evaluatedSpecialDamage}${magicDamagePart}`;
        }

        case "slash":
        case "impale": {
          const evaluatedSpecialDamage = formatDamagePart(
            damageFormulaRoll.total?.toString() ?? "",
            "RQG.Roll.DamageRoll.SpecialDamage",
            "+",
          );
          // Only the weapon damage is maximised, the damage bonus is rolled (Core p.206 with Q&A)
          return `${evaluatedWeaponDamage}${evaluatedSpecialDamage}${damageBonusPlaceholder}${magicDamagePart}`;
        }

        default: {
          return undefined; // parry or special
        }
      }
    }

    throw new RqgError("Tried to get damageFormula for invalid damageDegree");
  }

  /**
   * Create a string with the maximised or minimised result of a damage bonus roll.
   */
  getMaximisedDamageBonusValue(dbFormula: string): string {
    const dbRoll = new Roll(dbFormula);
    if (dbFormula.startsWith("-")) {
      // TODO Actors with negative db will actually do less damage with special success! Rule inconsistency.
      dbRoll.evaluateSync({ minimize: true });
    } else {
      dbRoll.evaluateSync({ maximize: true });
    }
    return dbRoll.total?.toString() ?? "";
  }
}
