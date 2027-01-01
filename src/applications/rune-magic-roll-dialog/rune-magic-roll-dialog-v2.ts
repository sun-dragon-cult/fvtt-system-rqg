import { systemId } from "../../system/config";
import { templatePaths } from "../../system/load-handlebars-templates";
import { localize, offeredOr } from "../../system/util";
import { RqgLogger } from "../../system/logging/rqg-logger";
import { ERR } from "../../system/error-registry";
import { ItemTypeEnum } from "@item-model/item-types.ts";
import type { RuneItem } from "@item-model/rune-data-model.ts";
import type { RuneMagicItem } from "@item-model/rune-magic-data-model.ts";
import type { CharacterActor } from "../../data-model/actor-data/rqg-actor-data.ts";
import type { SpellCastOptions } from "../../rolls/roll-method-options";
import { getAlliedBondActor } from "../../system/magic-point-source";
import { getRunePointSourceOptions, SELF_RUNE_POINT_SOURCE } from "../../system/rune-point-source";
import { SpellRollDialogBase } from "../spell-roll-dialog/spell-roll-dialog-base";
import type {
  RuneMagicRollDialogContext,
  RuneMagicRollDialogFormData,
} from "./rune-magic-roll-dialog-data.types.ts";

const logger = new RqgLogger("RuneMagicRollDialogV2");

export class RuneMagicRollDialogV2 extends SpellRollDialogBase<
  RuneMagicItem,
  RuneMagicRollDialogFormData
> {
  static override DEFAULT_OPTIONS = {
    id: "rune-magic-{id}",
    classes: [systemId, "form", "roll-dialog", "rune-magic-roll-dialog"],
    window: { title: "RQG.Dialog.RuneMagicRoll.Title" },
  };

  static override PARTS = {
    header: { template: templatePaths.rollHeader },
    form: { template: templatePaths.runeMagicRollDialogV2, scrollable: [""] },
    footer: { template: templatePaths.rollFooter },
  };

  private static ritualOptions: SelectOptionData<number>[] = [
    { value: 30, label: "RQG.Dialog.Common.RitualOptions.30min" },
    { value: 35, label: "RQG.Dialog.Common.RitualOptions.1h" },
    { value: 40, label: "RQG.Dialog.Common.RitualOptions.5h" },
    { value: 45, label: "RQG.Dialog.Common.RitualOptions.10h" },
    { value: 50, label: "RQG.Dialog.Common.RitualOptions.1d" },
    { value: 55, label: "RQG.Dialog.Common.RitualOptions.2d" },
    { value: 60, label: "RQG.Dialog.Common.RitualOptions.1week" },
    { value: 65, label: "RQG.Dialog.Common.RitualOptions.2weeks" },
    { value: 70, label: "RQG.Dialog.Common.RitualOptions.4weeks" },
    { value: 75, label: "RQG.Dialog.Common.RitualOptions.1season" },
    { value: 80, label: "RQG.Dialog.Common.RitualOptions.1year" },
    { value: 85, label: "RQG.Dialog.Common.RitualOptions.2years" },
    { value: 90, label: "RQG.Dialog.Common.RitualOptions.5years" },
    { value: 95, label: "RQG.Dialog.Common.RitualOptions.10years" },
    { value: 100, label: "RQG.Dialog.Common.RitualOptions.20years" },
  ];

  protected override readonly itemType = ItemTypeEnum.RuneMagic;

  protected override get levelEditable(): boolean {
    return this.spellItem.system.isStackable;
  }

  private usedRune(formData: RuneMagicRollDialogFormData): RuneItem | undefined {
    return this.spellItem.system
      .getEligibleRunes(this.casterActor)
      .find((r) => r.id === formData.usedRuneId);
  }

  protected override baseChance(formData: RuneMagicRollDialogFormData): number {
    return this.spellItem.system.getBaseChance(this.usedRune(formData));
  }

  protected override meditateDescription(formData: RuneMagicRollDialogFormData): string {
    return Number(formData.meditateModifier) >= 30
      ? localize("RQG.Roll.RuneMagicRoll.Ritual")
      : localize("RQG.Roll.Common.Meditate");
  }

  protected override castOptions(
    formData: RuneMagicRollDialogFormData,
    token: TokenDocument | null | undefined,
  ): SpellCastOptions {
    return {
      ...super.castOptions(formData, token),
      usedRuneId: formData.usedRuneId || undefined,
      runePointSource: formData.runePointSource,
    };
  }

  override async _prepareContext(): Promise<RuneMagicRollDialogContext> {
    const { system } = this.spellItem;
    const eligibleRuneOptions = system.getEligibleRunes(this.casterActor).map((rune) => ({
      value: rune.id ?? "",
      label: rune.name ?? "",
    }));
    const runePointSourceOptions = getRunePointSourceOptions(
      this.casterActor,
      system.getCastingCult(this.casterActor),
    );

    const formData = this.formWithDefaults();
    formData.usedRuneId ??= offeredOr(
      this.initial.usedRuneId,
      eligibleRuneOptions,
      system.getStrongestEligibleRune(this.casterActor)?.id ?? "",
    );
    // Rune Points are always spent when casting (unlike the Magic Point boost, which is
    // optional), so this picker's default doesn't depend on any other field: "self" is always the
    // safe default, and the picker only even appears when there's a shared-cult ally to draw from
    // (see showRunePointSource below).
    formData.runePointSource ??= offeredOr(
      this.initial.runePointSource,
      runePointSourceOptions,
      SELF_RUNE_POINT_SOURCE,
    );

    const context = this.sharedContext(formData);
    return {
      ...context,
      isStackable: system.isStackable,
      isOneUse: system.isOneUse,
      usedRune: this.usedRune(formData),
      eligibleRuneOptions: eligibleRuneOptions,
      ritualOptions: RuneMagicRollDialogV2.ritualOptions,
      // Rune magic only spends magic points when boosting
      showMagicPointSource:
        context.magicPointSourceOptions.length > 0 && Number(formData.boost) > 0,
      runePointSourceOptions: runePointSourceOptions,
      showRunePointSource: runePointSourceOptions.length > 0,
      // A bonded ally exists but doesn't have a Cult item matching this spell's exact cult (e.g. a
      // different subcult of the same deity) - without this, that misconfiguration is silent: the
      // picker just never appears, indistinguishable from having no bond at all.
      showRunePointSourceMismatchWarning:
        runePointSourceOptions.length === 0 && !!getAlliedBondActor(this.casterActor),
    };
  }

  protected override castProblem(
    spellItem: RuneMagicItem,
    formData: RuneMagicRollDialogFormData,
    casterActor: CharacterActor,
  ): string | undefined {
    const { system } = spellItem;
    if (!system.getEligibleRunes(casterActor).some((r) => r.id === formData.usedRuneId)) {
      return logger.throw(ERR.noRuneToCast, formData);
    }
    if (!system.getCastingCult(casterActor)) {
      return logger.throw(ERR.runeMagicHasNoCult, {
        actorId: casterActor.id,
        spellItemId: spellItem.id,
        cultId: system.cultId,
      });
    }
    return system.getCastValidationError(
      formData.levelUsed,
      formData.boost,
      formData.magicPointSource,
      formData.runePointSource,
      casterActor,
    );
  }
}
