import type { DeepPartial } from "fvtt-types/utils";
import type { RqgActor } from "@actors/rqg-actor.ts";
import { RqgItem } from "@items/rqg-item.ts";
import type { ItemTypeEnum } from "@item-model/item-types.ts";
import type { RuneMagicItem } from "@item-model/rune-magic-data-model.ts";
import type { SpiritMagicItem } from "@item-model/spirit-magic-data-model.ts";
import { ActorTypeEnum, type CharacterActor } from "../../data-model/actor-data/rqg-actor-data.ts";
import {
  assertDocumentSubType,
  getSpeakerDisplayName,
  localize,
  localizeItemType,
  normalizeOtherModifierDescriptionForRoll,
  offeredOr,
} from "../../system/util";
import { getSpeakerCompat } from "../../system/fvtt-type-compat";
import {
  AUTO_MAGIC_POINT_SOURCE,
  getMagicPointSourceOptions,
} from "../../system/magic-point-source";
import type { SpellCastOptions } from "../../rolls/roll-method-options";
import {
  type PreparedRoll,
  preparedModifierTotal,
  preparedRoll,
} from "../../rolls/roll-preparation";
import { chanceWithModifiers } from "../../rolls/spell-roll/chance-with-modifiers";
import {
  canChooseSpellCastRollMode,
  getConfiguredRollModeOptions,
  getSelectedRollMode,
} from "../app-parts/roll-mode";
import { RqgInteractiveRollApplicationBase } from "../app-parts/rqg-interactive-roll-application-base";
import { preparedForbiddenHtml, preparedModifiersHtml } from "../app-parts/prepared-roll-view";
import { SpellCastTargets } from "../app-parts/spell-cast-target-note";
import { onTargetTokenSelectChange } from "../app-parts/target-token-select";
import type {
  SpellRollDialogContext,
  SpellRollDialogFormData,
} from "./spell-roll-dialog-data.types.ts";

/**
 * Abstract base for the cast dialogs of Rune magic and spirit magic. Each says what its level field
 * allows, what it rolls against, and what more it asks for.
 */
export abstract class SpellRollDialogBase<
  SpellItem extends RuneMagicItem | SpiritMagicItem,
  FormData extends SpellRollDialogFormData,
> extends RqgInteractiveRollApplicationBase {
  static override DEFAULT_OPTIONS: DeepPartial<foundry.applications.types.ApplicationConfiguration> =
    {
      tag: "form",
      form: {
        handler: SpellRollDialogBase.onSubmit,
        submitOnChange: false,
        // Closed by onSubmit once the cast rolls, so cancelling e.g. the no-target prompt goes back
        closeOnSubmit: false,
      },
      position: {
        width: "auto" as const,
        left: 35,
        top: 15,
      },
      window: {
        contentClasses: ["standard-form"],
        icon: "fa-solid fa-dice",
        resizable: false,
      },
    };

  protected static augmentOptions: SelectOptionData<number>[] = [
    { value: 0, label: "RQG.Dialog.Common.AugmentOptions.None" },
    { value: 50, label: "RQG.Dialog.Common.AugmentOptions.CriticalSuccess" },
    { value: 30, label: "RQG.Dialog.Common.AugmentOptions.SpecialSuccess" },
    { value: 20, label: "RQG.Dialog.Common.AugmentOptions.Success" },
    { value: -20, label: "RQG.Dialog.Common.AugmentOptions.Failure" },
    { value: -50, label: "RQG.Dialog.Common.AugmentOptions.Fumble" },
  ];

  protected static meditateOptions: SelectOptionData<number>[] = [
    { value: 0, label: "RQG.Dialog.Common.MeditateOptions.None" },
    { value: 5, label: "RQG.Dialog.Common.MeditateOptions.1mr" },
    { value: 10, label: "RQG.Dialog.Common.MeditateOptions.2mr" },
    { value: 15, label: "RQG.Dialog.Common.MeditateOptions.5mr" },
    { value: 20, label: "RQG.Dialog.Common.MeditateOptions.25mr" },
    { value: 25, label: "RQG.Dialog.Common.MeditateOptions.50mr" },
  ];

  protected readonly spellItem: SpellItem;
  protected readonly casterActor: CharacterActor;
  protected readonly token: TokenDocument | null | undefined;
  /** Cast options the dialog starts with, e.g. from the roll API */
  protected readonly initial: SpellCastOptions;
  private readonly castTargets: SpellCastTargets;

  protected abstract readonly itemType: ItemTypeEnum;

  /** Whether the level can be changed from the spell's own points. */
  protected abstract get levelEditable(): boolean;

  /** The chance before modifiers. */
  protected abstract baseChance(formData: FormData): number;

  protected abstract meditateDescription(formData: FormData): string;

  /** Why the submitted cast isn't possible, or undefined. Throws on what the form can't cause. */
  protected abstract castProblem(
    spellItem: SpellItem,
    formData: FormData,
    casterActor: CharacterActor,
  ): string | undefined;

  /**
   * `casterActor` defaults to the spell's own owner - pass it explicitly when the spell is being
   * cast via an external spell source (#1002, e.g. an Allied Spirit bond partner's known spells)
   * so the chances and the point source pickers all reflect the actual caster.
   */
  constructor(
    spellItem: SpellItem,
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

  /** The form as it stands, empty before the first render. */
  private readForm(): Partial<FormData> {
    return this.element
      ? (new foundry.applications.ux.FormDataExtended(this.element, {}).object as Partial<FormData>)
      : {};
  }

  /** The form with what both magics ask for filled in where it is still empty. */
  protected formWithDefaults(): FormData {
    const formData = this.readForm() as FormData;
    // A given level the player couldn't change in the readonly field isn't used
    formData.levelUsed ??=
      (this.levelEditable ? this.initial.levelUsed : undefined) ?? this.spellItem.system.points;
    formData.boost ??= this.initial.magicPointBoost ?? 0;
    formData.magicPointSource ??= offeredOr(
      this.initial.magicPointSource,
      getMagicPointSourceOptions(this.casterActor),
      AUTO_MAGIC_POINT_SOURCE,
    );
    formData.augmentModifier ??= 0;
    formData.meditateModifier ??= 0;
    formData.otherModifier ??= 0;
    formData.otherModifierDescription ??= localize("RQG.Dialog.Common.OtherModifier");
    formData.spellItemUuid ??= this.spellItem.uuid ?? undefined;
    formData.tokenUuid ??= this.token?.uuid ?? undefined;
    formData.casterActorUuid ??= this.casterActor.uuid ?? undefined;
    return formData;
  }

  /** What both magics' templates show; prepares the cast. */
  protected sharedContext(formData: FormData): SpellRollDialogContext<FormData> {
    const level = Number(formData.levelUsed);
    const targetNote = this.castTargets.note(level);
    this.prepared = this.prepareCast(formData);
    return {
      formData: formData,

      speakerName: getSpeakerDisplayName(
        getSpeakerCompat({ actor: this.casterActor, token: this.token }),
      ),
      targetName: targetNote.targetName,
      targetNote: targetNote.targetNote,
      targetNoteClass: targetNote.targetNoteClass,
      targetOptions: targetNote.targetOptions,
      selectedTarget: targetNote.selectedTarget,
      disableRoll: targetNote.tooManyTargets,
      areaTargets: this.castTargets.areaLabel(level),
      augmentOptions: SpellRollDialogBase.augmentOptions,
      meditateOptions: SpellRollDialogBase.meditateOptions,
      magicPointSourceOptions: getMagicPointSourceOptions(this.casterActor),

      // RollHeader
      rollType: localizeItemType(this.itemType),
      rollName: this.spellItem.name ?? "",
      spellSummary: this.spellItem.spellSummary ?? "",
      baseChance: this.baseChance(formData) + "%",

      // RollFooter - a player's cast always posts a shared card, so only a GM picks a mode.
      totalChance: this.computeTotalChance(formData),
      preparedModifiersHtml: preparedModifiersHtml(this.prepared),
      preparedForbiddenHtml: preparedForbiddenHtml(this.prepared),
      rollMode: this.rollMode,
      rollModes: canChooseSpellCastRollMode() ? getConfiguredRollModeOptions() : [],
    };
  }

  private computeTotalChance(formData: FormData): number {
    return chanceWithModifiers(this.baseChance(formData), [
      { value: formData.augmentModifier },
      { value: formData.meditateModifier },
      { value: formData.otherModifier },
      { value: preparedModifierTotal(this.prepared) },
    ]);
  }

  /** The cast options the dialog's form describes. */
  protected castOptions(
    formData: FormData,
    token: TokenDocument | null | undefined,
  ): SpellCastOptions {
    return {
      token,
      levelUsed: formData.levelUsed,
      magicPointBoost: formData.boost,
      magicPointSource: formData.magicPointSource,
      modifiers: [
        {
          value: Number(formData.augmentModifier),
          description: localize("RQG.Roll.Common.Augment"),
        },
        {
          value: Number(formData.meditateModifier),
          description: this.meditateDescription(formData),
        },
        {
          value: Number(formData.otherModifier),
          description: normalizeOtherModifierDescriptionForRoll(formData.otherModifierDescription),
        },
      ],
    };
  }

  /** What the prepare hook makes of the cast as the form stands. */
  private prepareCast(formData: FormData): PreparedRoll | undefined {
    const castOptions = this.castOptions(formData, this.token);
    const prepared = this.spellItem.system.prepareCast(this.casterActor, castOptions);
    return prepared
      ? preparedRoll(
          prepared.options.modifiers,
          castOptions.modifiers?.length ?? 0,
          prepared.preparation,
        )
      : undefined;
  }

  private updateLivePreview(): void {
    const totalChanceElement = this.element.querySelector<HTMLElement>("[data-total-chance]");
    if (!totalChanceElement) {
      return;
    }
    const formData = this.readForm() as FormData;
    this.updatePreparedRoll(this.prepareCast(formData));
    totalChanceElement.textContent = `${this.computeTotalChance(formData)}%`;
    this.castTargets.update(this.element, Number(formData.levelUsed));
  }

  private static async onSubmit(
    this: SpellRollDialogBase<RuneMagicItem | SpiritMagicItem, SpellRollDialogFormData>,
    _event: SubmitEvent | Event,
    form: HTMLFormElement,
    submitted: foundry.applications.ux.FormDataExtended,
  ): Promise<void> {
    const formData = submitted.object as SpellRollDialogFormData;

    const rollMode =
      getSelectedRollMode(
        form?.querySelector<HTMLButtonElement>(
          'button[data-action="rollMode"][aria-pressed="true"]',
        )?.dataset["rollMode"],
      ) ?? this.rollMode;

    let spellItem = (await fromUuid(formData.spellItemUuid ?? "")) as RqgItem | undefined;
    // spellItemUuid doesn't round-trip for an unembedded/transient spell (e.g. a Matrix Spell
    // resolution, #959, see resolveMatrixSpellItem) - fall back to the JSON snapshot taken at
    // dialog-open time, same "unpersisted item survives as JSON" idiom as reputationItemJson in
    // ability-roll-dialog-v2.ts.
    if (!spellItem && formData.spellItemJson) {
      spellItem = new CONFIG.Item.documentClass(
        JSON.parse(formData.spellItemJson),
      ) as unknown as RqgItem;
    }
    if (!(spellItem instanceof RqgItem)) {
      ui.notifications?.error("Could not find the spell to cast.");
      return;
    }
    assertDocumentSubType<RuneMagicItem | SpiritMagicItem>(spellItem, this.itemType);

    const token = formData.tokenUuid
      ? ((await fromUuid(formData.tokenUuid)) as TokenDocument | undefined)
      : undefined;
    const casterActor = formData.casterActorUuid
      ? ((await fromUuid(formData.casterActorUuid)) as RqgActor | undefined)
      : (spellItem.actor ?? undefined);
    assertDocumentSubType<CharacterActor>(casterActor, ActorTypeEnum.Character);

    const problem = this.castProblem(spellItem, formData, casterActor);
    if (problem) {
      ui.notifications?.warn(problem);
      return;
    }

    const roll = await spellItem.system.cast(casterActor, {
      ...this.castOptions(formData, token),
      rollMode: rollMode,
      skipDialog: true,
    });
    if (roll) {
      await this.close({ submitted: true });
    }
  }
}
