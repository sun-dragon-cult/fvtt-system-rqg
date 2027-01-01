import type { RqgActor } from "@actors/rqg-actor.ts";
import type { RqgItem } from "@items/rqg-item.ts";
import { type PreparedSpellCast, SpellDataModel } from "./spell-data-model";
import { spellSchemaFields } from "../shared/spell-schema-fields";
import { getSpellPointsError } from "../shared/spell-cast-points";
import { localize, assertDocumentSubType } from "../../system/util";
import { callRqgHook, getSpeakerCompat } from "../../system/fvtt-type-compat";
import { type RollPreparation } from "../../rolls/roll-preparation";
import type { SpellCastOptions } from "../../rolls/roll-method-options";
import type { SpiritMagicRollOptions } from "../../rolls/spirit-magic-roll/spirit-magic-roll.types";
import type { AbilitySuccessLevelEnum } from "../../rolls/ability-roll/ability-roll.defs";
import type { SpiritMagicRoll } from "../../rolls/spirit-magic-roll/spirit-magic-roll";
import { ActorTypeEnum, type CharacterActor } from "../actor-data/rqg-actor-data";
import {
  AUTO_MAGIC_POINT_SOURCE,
  getAvailableMagicPoints,
  type MagicPointSourceSelection,
} from "../../system/magic-point-source";

export type SpiritMagicItem = RqgItem & { system: Item.SystemOfType<"spiritMagic"> };

const { BooleanField, StringField } = foundry.data.fields;

function defineSpiritMagicSchema() {
  return {
    ...spellSchemaFields(),
    isVariable: new BooleanField({ nullable: false, initial: false }),
    spellFocus: new StringField({ blank: true, nullable: false, initial: "" }),
    isMatrix: new BooleanField({ nullable: false, initial: false }),
  } as const;
}

type SpiritMagicSchema = ReturnType<typeof defineSpiritMagicSchema>;

type PreparedSpiritMagicCast = PreparedSpellCast<SpiritMagicRollOptions>;

export class SpiritMagicDataModel extends SpellDataModel<
  SpiritMagicSchema,
  SpiritMagicRoll,
  PreparedSpiritMagicCast
> {
  static override LOCALIZATION_PREFIXES = ["RQG.Item.SpiritMagic", "RQG.Item.Spell"];

  protected override get rangedMeters(): number {
    return 50;
  }

  protected override get temporalMinutes(): number {
    return 2;
  }

  static override defineSchema() {
    return defineSpiritMagicSchema();
  }

  getCastValidationError(
    levelUsed: number | undefined,
    boost: number = 0,
    magicPointSource?: MagicPointSourceSelection,
    casterActor: RqgActor | undefined = this.parent?.actor ?? undefined,
    maxLevel: number = this.points,
  ): string | undefined {
    const normalizedLevelUsed = levelUsed == null ? undefined : Number(levelUsed);
    const normalizedBoost = Number(boost) || 0;
    const availableMagicPoints = casterActor
      ? getAvailableMagicPoints(casterActor, magicPointSource)
      : 0;

    if (normalizedLevelUsed == null || !Number.isFinite(normalizedLevelUsed)) {
      return localize("RQG.Item.SpiritMagic.CantCastSpellAboveLearnedLevel");
    }
    const pointsError = getSpellPointsError(
      normalizedLevelUsed,
      normalizedBoost,
      this.isVariable ? 1 : this.points,
      Math.max(this.points, maxLevel),
    );
    if (pointsError) {
      return pointsError;
    }

    if (normalizedLevelUsed + normalizedBoost > availableMagicPoints) {
      return localize("RQG.Item.SpiritMagic.NotEnoughMagicPoints");
    }

    return undefined;
  }

  protected override async openCastDialog(
    token: TokenDocument | null,
    casterActor: RqgActor,
    options: SpellCastOptions,
  ): Promise<void> {
    // Dynamic import to avoid circular dependency through SpiritMagicRollDialogV2 → rqgItem.ts
    const { SpiritMagicRollDialogV2 } =
      await import("../../applications/spirit-magic-roll-dialog/spirit-magic-roll-dialog-v2");
    await new SpiritMagicRollDialogV2(
      this.parent as unknown as SpiritMagicItem,
      token,
      casterActor,
      options,
    ).render({ force: true });
  }

  /** The options a cast would roll with and what the `rqg.prepareSpellCast` hook made of them. */
  override prepareCast(casterActor: RqgActor, options: SpellCastOptions): PreparedSpiritMagicCast {
    const item = this.parent as unknown as SpiritMagicItem;
    assertDocumentSubType<CharacterActor>(
      casterActor,
      ActorTypeEnum.Character,
      "Item is not embedded",
    );
    const rollOptions: SpiritMagicRollOptions = {
      powX5: (Number(casterActor.system.characteristics.power.value) || 0) * 5, // Handle NaN
      levelUsed: Number(options.levelUsed ?? this.points),
      magicPointBoost: Number(options.magicPointBoost) || 0,
      // Quick Roll (no dialog) never sets this, so fall back to Auto (drain stored sources first)
      // instead of always using the caster's own pool - matches the cast dialogs' default.
      magicPointSource: options.magicPointSource ?? AUTO_MAGIC_POINT_SOURCE,
      modifiers: [...(options.modifiers ?? [])],
      spellName: item.name ?? undefined,
      spellImg: item.img ?? undefined,
      speaker: getSpeakerCompat({ actor: casterActor, token: options.token }),
      rollMode: options.rollMode,
    };
    const preparation: RollPreparation = {};
    callRqgHook("rqg.prepareSpellCast", item, casterActor, rollOptions, preparation);
    return { options: rollOptions, preparation };
  }

  protected override castProblem(
    { options, preparation }: PreparedSpiritMagicCast,
    casterActor: RqgActor,
  ): string | undefined {
    return this.getCastValidationError(
      options.levelUsed,
      options.magicPointBoost ?? 0,
      options.magicPointSource ?? AUTO_MAGIC_POINT_SOURCE,
      casterActor,
      preparation.maxLevel,
    );
  }

  protected override magicPointCost(options: SpiritMagicRollOptions): number {
    return options.levelUsed + (options.magicPointBoost ?? 0);
  }

  protected override async rollCast(options: SpiritMagicRollOptions): Promise<SpiritMagicRoll> {
    // Dynamic import to avoid circular dependency through SpiritMagicRoll → itemTypes.ts → rqgItem.ts
    const { SpiritMagicRoll } = await import("../../rolls/spirit-magic-roll/spirit-magic-roll");
    return await SpiritMagicRoll.roll(options);
  }

  protected override async spendCastPoints(
    { options }: PreparedSpiritMagicCast,
    successLevel: AbilitySuccessLevelEnum,
    casterActor: CharacterActor,
    avoidRelease: boolean | undefined,
  ): Promise<void> {
    await casterActor.drawMagicPoints(
      this.magicPointCost(options),
      successLevel,
      options.magicPointSource ?? AUTO_MAGIC_POINT_SOURCE,
      avoidRelease,
    );
  }

  protected override get pointsSummary(): string {
    const pointsTranslated =
      this.points === 1 ? localize("RQG.Item.Spell.Point") : localize("RQG.Item.Spell.Points");
    const variable = this.isVariable ? " " + localize("RQG.Item.SpiritMagic.Variable") : "";
    return `${this.points} ${pointsTranslated}${variable}`;
  }

  /**
   * Same as spellSummary but without the leading points/variable phrase, for use where the points
   * value is displayed / edited separately (e.g. an editable points input).
   */
  get spellSummaryRest(): string {
    return this.summaryParts().join(", ");
  }
}
