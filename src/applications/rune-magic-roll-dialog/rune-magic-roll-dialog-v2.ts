import type { DeepPartial } from "fvtt-types/utils";
import type { RqgActor } from "@actors/rqg-actor.ts";
import { ActorTypeEnum, type CharacterActor } from "../../data-model/actor-data/rqg-actor-data.ts";
import { systemId } from "../../system/config";
import { templatePaths } from "../../system/load-handlebars-templates";
import {
  assertDocumentSubType,
  getSpeakerDisplayName,
  localize,
  normalizeOtherModifierDescriptionForRoll,
  offeredOr,
} from "../../system/util";
import { getSpeakerCompat } from "../../system/fvtt-type-compat";
import { RqgLogger } from "../../system/logging/rqg-logger";
import { ERR } from "../../system/error-registry";
import { RqgItem } from "@items/rqg-item.ts";
import type { SpellCastOptions } from "../../rolls/roll-method-options";
import type {
  RuneMagicRollDialogContext,
  RuneMagicRollDialogFormData,
} from "./rune-magic-roll-dialog-data.types.ts";
import type { PartialAbilityItem } from "../ability-roll-dialog/ability-roll-dialog-data.types.ts";
import { ItemTypeEnum } from "@item-model/item-types.ts";
import type { RuneMagicItem } from "@item-model/rune-magic-data-model.ts";
import {
  canChooseSpellCastRollMode,
  getConfiguredRollModeOptions,
  getSelectedRollMode,
} from "../app-parts/roll-mode";
import { RqgInteractiveRollApplicationBase } from "../app-parts/rqg-interactive-roll-application-base";
import {
  type PreparedRoll,
  preparedModifierTotal,
  preparedRoll,
} from "../../rolls/roll-preparation";
import { preparedForbiddenHtml, preparedModifiersHtml } from "../app-parts/prepared-roll-view";
import { SpellCastTargets } from "../app-parts/spell-cast-target-note";
import { onTargetTokenSelectChange } from "../app-parts/target-token-select";
import {
  AUTO_MAGIC_POINT_SOURCE,
  getAlliedBondActor,
  getMagicPointSourceOptions,
} from "../../system/magic-point-source";
import { getRunePointSourceOptions, SELF_RUNE_POINT_SOURCE } from "../../system/rune-point-source";

const logger = new RqgLogger("RuneMagicRollDialogV2");

export class RuneMagicRollDialogV2 extends RqgInteractiveRollApplicationBase {
  protected override async _onRender(
    context: DeepPartial<any>,
    options: DeepPartial<foundry.applications.api.ApplicationV2.RenderOptions>,
  ): Promise<void> {
    await super._onRender(context, options);
    this.castTargets.open(Number(context["formData"]?.levelUsed));
    this.showSpellAbout(this.spellItem);
  }

  protected override _onClose(
    options: DeepPartial<foundry.applications.api.ApplicationV2.RenderOptions>,
  ): void {
    this.castTargets.close();
    super._onClose(options);
  }

  protected override onUserTargetsChanged(): void {
    this.castTargets.targetsChanged(this.element);
  }

  protected override getLivePreviewFormBehaviorConfig() {
    return {
      submitButtonSelectorForBlurGuard: "button[data-ability-roll]",
      updateLivePreview: () => this.updateLivePreview(),
      onCommittedFormChange: (event: Event) => onTargetTokenSelectChange(event),
    };
  }

  private computeTotalChance(formData: RuneMagicRollDialogFormData): number {
    const eligibleRunes = this.spellItem.system.getEligibleRunes(this.casterActor);
    const usedRune = eligibleRunes.find((r) => r.id === formData.usedRuneId);
    return this.spellItem.system.getCastChance(usedRune, [
      { value: formData.augmentModifier },
      { value: formData.meditateModifier },
      { value: formData.otherModifier },
      { value: preparedModifierTotal(this.prepared) },
    ]);
  }

  /** The cast options the dialog's form describes. */
  private static castOptions(
    formData: RuneMagicRollDialogFormData,
    token: TokenDocument | null | undefined,
  ): SpellCastOptions {
    return {
      token,
      usedRuneId: formData.usedRuneId || undefined,
      levelUsed: formData.levelUsed,
      magicPointBoost: formData.boost,
      magicPointSource: formData.magicPointSource,
      runePointSource: formData.runePointSource,
      modifiers: [
        {
          value: Number(formData.augmentModifier),
          description: localize("RQG.Roll.Common.Augment"),
        },
        {
          value: Number(formData.meditateModifier),
          description:
            Number(formData.meditateModifier) >= 30
              ? localize("RQG.Roll.RuneMagicRoll.Ritual")
              : localize("RQG.Roll.Common.Meditate"),
        },
        {
          value: Number(formData.otherModifier),
          description: normalizeOtherModifierDescriptionForRoll(formData.otherModifierDescription),
        },
      ],
    };
  }

  /** What the prepare hook makes of the cast as the form stands. */
  private prepareCast(formData: RuneMagicRollDialogFormData): PreparedRoll | undefined {
    const castOptions = RuneMagicRollDialogV2.castOptions(formData, this.token);
    const prepared = this.spellItem.system.prepareCast(this.casterActor, castOptions);
    return prepared
      ? preparedRoll(
          prepared.options.modifiers,
          castOptions.modifiers?.length ?? 0,
          prepared.preparation,
        )
      : undefined;
  }

  private static augmentOptions: SelectOptionData<number>[] = [
    { value: 0, label: "RQG.Dialog.Common.AugmentOptions.None" },
    { value: 50, label: "RQG.Dialog.Common.AugmentOptions.CriticalSuccess" },
    { value: 30, label: "RQG.Dialog.Common.AugmentOptions.SpecialSuccess" },
    { value: 20, label: "RQG.Dialog.Common.AugmentOptions.Success" },
    { value: -20, label: "RQG.Dialog.Common.AugmentOptions.Failure" },
    { value: -50, label: "RQG.Dialog.Common.AugmentOptions.Fumble" },
  ];

  private static meditateOptions: SelectOptionData<number>[] = [
    { value: 0, label: "RQG.Dialog.Common.MeditateOptions.None" },
    { value: 5, label: "RQG.Dialog.Common.MeditateOptions.1mr" },
    { value: 10, label: "RQG.Dialog.Common.MeditateOptions.2mr" },
    { value: 15, label: "RQG.Dialog.Common.MeditateOptions.5mr" },
    { value: 20, label: "RQG.Dialog.Common.MeditateOptions.25mr" },
    { value: 25, label: "RQG.Dialog.Common.MeditateOptions.50mr" },
  ];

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

  private spellItem: RuneMagicItem;
  private casterActor: CharacterActor;
  private token: TokenDocument | null | undefined;
  private castTargets: SpellCastTargets;
  /** Cast options the dialog starts with, e.g. from the roll API */
  private initial: SpellCastOptions;

  /**
   * `casterActor` defaults to the spell's own owner - pass it explicitly when the spell is being
   * cast via an external spell source (#1002, e.g. an Allied Spirit bond partner's known spells)
   * so eligible Runes, chances, and the MP/RP source pickers all reflect the actual caster.
   */
  constructor(
    spellItem: RuneMagicItem,
    token?: TokenDocument | null,
    casterActor?: RqgActor,
    initial: SpellCastOptions = {},
    options?: Partial<foundry.applications.types.ApplicationConfiguration>,
  ) {
    super(options);
    this.initial = initial;
    if (initial.rollMode) {
      this.rollMode = initial.rollMode;
    }
    const caster = casterActor ?? spellItem.parent;
    assertDocumentSubType<CharacterActor>(caster, ActorTypeEnum.Character);
    this.spellItem = spellItem;
    this.casterActor = caster;
    this.token = token;
    this.castTargets = new SpellCastTargets(spellItem, token, caster);
  }

  static override DEFAULT_OPTIONS = {
    id: "rune-magic-{id}",
    tag: "form",
    classes: [systemId, "form", "roll-dialog", "rune-magic-roll-dialog"],
    form: {
      handler: RuneMagicRollDialogV2.onSubmit,
      submitOnChange: false,
      // Closed by onSubmit once the cast rolls, so cancelling e.g. the no-target prompt goes back
      closeOnSubmit: false,
    },
    position: {
      width: "auto" as const,
      height: "auto" as const,
      left: 35,
      top: 15,
    },
    window: {
      contentClasses: ["standard-form"],
      icon: "fa-solid fa-dice",
      title: "RQG.Dialog.RuneMagicRoll.Title",
      resizable: false,
    },
  };

  static override PARTS = {
    header: { template: templatePaths.rollHeader },
    form: { template: templatePaths.runeMagicRollDialogV2, scrollable: [""] },
    footer: { template: templatePaths.rollFooter },
  };

  override async _prepareContext(): Promise<RuneMagicRollDialogContext> {
    const formData = ((this.element &&
      new foundry.applications.ux.FormDataExtended(this.element, {}).object) ??
      {}) as RuneMagicRollDialogFormData;

    const speaker = getSpeakerCompat({
      actor: this.casterActor,
      token: this.token,
    });

    const eligibleRunes = this.spellItem.system.getEligibleRunes(this.casterActor);

    const eligibleRuneOptions = eligibleRunes.map((rune) => ({
      value: rune.id ?? "",
      label: rune.name ?? "",
    }));
    const magicPointSourceOptions = getMagicPointSourceOptions(this.casterActor);
    const runePointSourceOptions = getRunePointSourceOptions(
      this.casterActor,
      this.spellItem.system.getCastingCult(this.casterActor),
    );
    // The level field is readonly unless the spell stacks, see the spirit magic dialog
    formData.levelUsed ??=
      (this.spellItem.system.isStackable ? this.initial.levelUsed : undefined) ??
      this.spellItem.system.points;
    formData.usedRuneId ??= offeredOr(
      this.initial.usedRuneId,
      eligibleRuneOptions,
      this.spellItem.system.getStrongestEligibleRune(this.casterActor)?.id ?? "",
    );
    formData.boost ??= this.initial.magicPointBoost ?? 0;
    // Rune Magic only spends Magic Points when boosting, so the source picker only matters (and
    // is only shown) once the caster has actually entered a boost - see showMagicPointSource
    // below. "Auto" (drain stored sources first) is always the sensible default for that rare
    // case, regardless of any Magic Point Source Order preference set for regular Spirit Magic
    // Magic Point spending.
    formData.magicPointSource ??= offeredOr(
      this.initial.magicPointSource,
      magicPointSourceOptions,
      AUTO_MAGIC_POINT_SOURCE,
    );
    // Rune Points are always spent when casting (unlike the Magic Point boost, which is
    // optional), so - unlike magicPointSource above - this picker's default doesn't depend on
    // any other field: "self" is always the safe default, and the picker only even appears when
    // there's a shared-cult ally to draw from (see showRunePointSource below).
    formData.runePointSource ??= offeredOr(
      this.initial.runePointSource,
      runePointSourceOptions,
      SELF_RUNE_POINT_SOURCE,
    );
    formData.augmentModifier ??= 0;
    formData.meditateModifier ??= 0;
    formData.otherModifier ??= 0;
    formData.otherModifierDescription ??= localize("RQG.Dialog.Common.OtherModifier");
    formData.spellItemUuid ??= this.spellItem.uuid ?? undefined;
    formData.tokenUuid ??= this.token?.uuid ?? undefined;
    formData.casterActorUuid ??= this.casterActor.uuid ?? undefined;

    const usedRune = eligibleRunes.find((r) => r.id === formData.usedRuneId);
    // A bonded ally exists but doesn't have a Cult item matching this spell's exact cult (e.g. a
    // different subcult of the same deity) - without this, that misconfiguration is silent: the
    // picker just never appears, indistinguishable from having no bond at all.
    const alliedBondActor = getAlliedBondActor(this.casterActor);
    const showRunePointSourceMismatchWarning =
      runePointSourceOptions.length === 0 && !!alliedBondActor;

    const targetNote = this.castTargets.note(Number(formData.levelUsed));
    this.prepared = this.prepareCast(formData);

    return {
      formData: formData,

      speakerName: getSpeakerDisplayName(speaker),
      targetName: targetNote.targetName,
      targetNote: targetNote.targetNote,
      targetNoteClass: targetNote.targetNoteClass,
      targetOptions: targetNote.targetOptions,
      selectedTarget: targetNote.selectedTarget,
      disableRoll: targetNote.tooManyTargets,
      areaTargets: this.castTargets.areaLabel(Number(formData.levelUsed)),
      isStackable: this.spellItem.system.isStackable,
      isOneUse: this.spellItem.system.isOneUse,
      usedRune: usedRune,
      eligibleRuneOptions: eligibleRuneOptions,
      augmentOptions: RuneMagicRollDialogV2.augmentOptions,
      meditateOptions: RuneMagicRollDialogV2.meditateOptions,
      ritualOptions: RuneMagicRollDialogV2.ritualOptions,
      magicPointSourceOptions: magicPointSourceOptions,
      showMagicPointSource: magicPointSourceOptions.length > 0 && Number(formData.boost) > 0,
      runePointSourceOptions: runePointSourceOptions,
      showRunePointSource: runePointSourceOptions.length > 0,
      showRunePointSourceMismatchWarning: showRunePointSourceMismatchWarning,

      // RollHeader
      rollType: localize("TYPES.Item.runeMagic"),
      rollName: this.spellItem.name ?? "",
      spellSummary: this.spellItem.spellSummary ?? "",
      spellSummaryTooltip: this.spellItem.spellSummaryTooltip ?? "",
      baseChance: this.spellItem.system.getBaseChance(usedRune) + "%",

      // RollFooter
      totalChance: this.computeTotalChance(formData),
      preparedModifiersHtml: preparedModifiersHtml(this.prepared),
      preparedForbiddenHtml: preparedForbiddenHtml(this.prepared),
      // A player's cast always posts a shared card, so only a GM picks a mode.
      rollMode: this.rollMode,
      rollModes: canChooseSpellCastRollMode() ? getConfiguredRollModeOptions() : [],
    };
  }

  private updateLivePreview(): void {
    const totalChanceElement = this.element.querySelector<HTMLElement>("[data-total-chance]");
    if (!totalChanceElement) {
      return;
    }

    const formData = new foundry.applications.ux.FormDataExtended(this.element, {})
      .object as RuneMagicRollDialogFormData;
    this.updatePreparedRoll(this.prepareCast(formData));
    totalChanceElement.textContent = `${this.computeTotalChance(formData)}%`;
    this.castTargets.update(this.element, Number(formData.levelUsed));
  }

  private static async onSubmit(
    this: RuneMagicRollDialogV2,
    event: SubmitEvent | Event,
    form: HTMLFormElement,
    formData: foundry.applications.ux.FormDataExtended,
  ): Promise<void> {
    const formDataObject = formData.object as RuneMagicRollDialogFormData;

    const rollMode =
      getSelectedRollMode(
        form?.querySelector<HTMLButtonElement>(
          'button[data-action="rollMode"][aria-pressed="true"]',
        )?.dataset["rollMode"],
      ) ?? this.rollMode;

    const spellItem: RqgItem | PartialAbilityItem | undefined = (await fromUuid(
      formDataObject.spellItemUuid ?? "",
    )) as RqgItem | undefined;

    const token = formDataObject.tokenUuid
      ? ((await fromUuid(formDataObject.tokenUuid)) as TokenDocument | undefined)
      : undefined;

    if (!spellItem || !(spellItem instanceof RqgItem)) {
      ui.notifications?.error("Could not find an rune magic spellItem to roll.");
      return;
    }
    assertDocumentSubType<RuneMagicItem>(spellItem, ItemTypeEnum.RuneMagic);

    const casterActor = formDataObject.casterActorUuid
      ? ((await fromUuid(formDataObject.casterActorUuid)) as RqgActor | undefined)
      : (spellItem.actor ?? undefined);
    assertDocumentSubType<CharacterActor>(casterActor, ActorTypeEnum.Character);

    const eligibleRunes = spellItem.system.getEligibleRunes(casterActor);

    const usedRune = eligibleRunes.find((r) => r.id === formDataObject.usedRuneId);
    if (!usedRune) {
      return logger.throw(ERR.noRuneToCast, formDataObject);
    }

    if (!spellItem.system.getCastingCult(casterActor)) {
      return logger.throw(ERR.runeMagicHasNoCult, {
        actorId: casterActor.id,
        spellItemId: spellItem.id,
        cultId: spellItem.system.cultId,
      });
    }
    const options: SpellCastOptions = {
      ...RuneMagicRollDialogV2.castOptions(formDataObject, token),
      usedRuneId: usedRune.id ?? undefined,
      rollMode: rollMode,
    };
    const validationError = spellItem.system.getCastValidationError(
      formDataObject.levelUsed,
      formDataObject.boost,
      formDataObject.magicPointSource,
      formDataObject.runePointSource,
      casterActor,
    );
    if (validationError) {
      ui.notifications?.warn(validationError);
      return;
    }

    const roll = await spellItem.system.cast(casterActor, { ...options, skipDialog: true });
    if (roll) {
      await this.close({ submitted: true });
    }
  }
}
