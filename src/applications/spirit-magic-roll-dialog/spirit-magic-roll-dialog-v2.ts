import { systemId } from "../../system/config";
import { templatePaths } from "../../system/load-handlebars-templates";
import { localize } from "../../system/util";
import { ItemTypeEnum } from "@item-model/item-types.ts";
import type { SpiritMagicItem } from "@item-model/spirit-magic-data-model.ts";
import type { CharacterActor } from "../../data-model/actor-data/rqg-actor-data.ts";
import { SpellRollDialogBase } from "../spell-roll-dialog/spell-roll-dialog-base";
import type { SpellRollDialogFormData } from "../spell-roll-dialog/spell-roll-dialog-data.types.ts";
import type { SpiritMagicRollDialogContext } from "./spirit-magic-roll-dialog-data.types.ts";

export class SpiritMagicRollDialogV2 extends SpellRollDialogBase<
  SpiritMagicItem,
  SpellRollDialogFormData
> {
  static override DEFAULT_OPTIONS = {
    id: "spirit-magic-{id}",
    classes: [systemId, "form", "roll-dialog", "spirit-magic-roll-dialog"],
    window: { title: "RQG.Dialog.SpiritMagicRoll.Title" },
  };

  static override PARTS = {
    header: { template: templatePaths.rollHeader },
    form: { template: templatePaths.spiritMagicRollDialogV2, scrollable: [""] },
    footer: { template: templatePaths.rollFooter },
  };

  protected override readonly itemType = ItemTypeEnum.SpiritMagic;

  protected override get levelEditable(): boolean {
    const { isVariable, points } = this.spellItem.system;
    return isVariable && points > 1;
  }

  protected override baseChance(): number {
    return (this.casterActor.system.characteristics.power.value ?? 0) * 5;
  }

  protected override meditateDescription(): string {
    return localize("RQG.Roll.Common.Meditate");
  }

  override async _prepareContext(): Promise<SpiritMagicRollDialogContext> {
    const formData = this.formWithDefaults();
    formData.spellItemJson ??= this.spellItem.isEmbedded
      ? undefined
      : JSON.stringify(this.spellItem.toObject());
    const context = this.sharedContext(formData);
    return {
      ...context,
      isVariable:
        this.levelEditable || (this.prepared?.maxLevel ?? 0) > this.spellItem.system.points,
    };
  }

  protected override castProblem(
    spellItem: SpiritMagicItem,
    formData: SpellRollDialogFormData,
    casterActor: CharacterActor,
  ): string | undefined {
    return spellItem.system.getCastValidationError(
      formData.levelUsed,
      Number(formData.boost ?? 0),
      formData.magicPointSource,
      casterActor,
      this.prepared?.maxLevel,
    );
  }
}
