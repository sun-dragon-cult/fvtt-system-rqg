import type { RqgItem } from "@items/rqg-item.ts";
import { AbilityDataModel } from "./ability-data-model";
import { abilitySchemaFields } from "../shared/ability-schema-fields";
import { rqidLinkSchemaField, rqidLinkArraySchemaField } from "../shared/rqid-link-field";
import type { RqidLink } from "../shared/rqid-link";
import type { RqidString } from "../../system/api/rqid-api";
import { enumChoices } from "../shared/enum-choices";
import { RqgLogger } from "../../system/logging/rqg-logger";
import { ERR } from "../../system/error-registry";
import { SkillCategoryEnum } from "./skill-enums";

export type SkillItem = RqgItem & { system: Item.SystemOfType<"skill"> };

const logger = new RqgLogger("SkillDataModel");

const { NumberField, StringField } = foundry.data.fields;

function defineSkillSchema() {
  return {
    ...abilitySchemaFields(),
    descriptionRqidLink: rqidLinkSchemaField({ nullable: true }),
    category: new StringField({
      blank: false,
      nullable: false,
      initial: SkillCategoryEnum.Magic,
      choices: enumChoices(SkillCategoryEnum, "RQG.Actor.Skill.SkillCategory."),
    }),
    skillName: new StringField({ blank: true, nullable: false, initial: "" }),
    specialization: new StringField({ blank: true, nullable: false, initial: "" }),
    baseChance: new NumberField({ integer: true, min: 0, nullable: false, initial: 0 }),
    gainedChance: new NumberField({ integer: true, nullable: false, initial: 0 }),
    runeRqidLinks: rqidLinkArraySchemaField(),
    categoryMod: new NumberField({ integer: true, nullable: false, initial: 0, persisted: false }),
    chance: new NumberField({ integer: true, nullable: false, initial: 0, persisted: false }),
  } as const;
}

type SkillSchema = ReturnType<typeof defineSkillSchema>;

export class SkillDataModel extends AbilityDataModel<SkillSchema> {
  static override LOCALIZATION_PREFIXES = ["RQG.Item.Skill", "RQG.Item.Ability"];

  declare baseChance: number;
  declare gainedChance: number;
  declare runeRqidLinks: RqidLink<`i.rune.${string}`>[];
  declare descriptionRqidLink: RqidLink<RqidString>;

  static override defineSchema() {
    return defineSkillSchema();
  }

  override async applyChanceGain(gain: number): Promise<void> {
    const item = this.parent;
    if (!item) {
      logger.error(ERR.improveTargetNotEmbedded);
      return;
    }

    const source = item._source.system;
    const newGainedChance = Math.max(
      Number(source.gainedChance) + gain,
      0 - Number(source.baseChance),
    );
    await item.update({
      system: { hasExperience: false, gainedChance: newGainedChance },
    });
  }
}
