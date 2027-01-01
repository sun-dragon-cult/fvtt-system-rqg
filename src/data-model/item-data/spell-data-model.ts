import type { RqgActor } from "@actors/rqg-actor.ts";
import { RqgItemDataModel } from "./rqg-item-data-model";
import { migrateSpellBooleanFields, type spellSchemaFields } from "../shared/spell-schema-fields";
import { postSpellCastResult, resolveResistedSpellCastTarget } from "../shared/spell-resisted-by";
import { spellMaxTargets, tokensInSpellArea } from "../../system/spell-effects/spell-area-targets";
import type { RqidLink } from "../shared/rqid-link";
import type { RqidString } from "../../system/api/rqid-api";
import { localize, assertDocumentSubType, getTokenFromActor } from "../../system/util";
import { RqgLogger } from "../../system/logging/rqg-logger";
import { ERR } from "../../system/error-registry";
import { callRqgHook, callRqgPreHook } from "../../system/fvtt-type-compat";
import { isForbidden, type RollPreparation } from "../../rolls/roll-preparation";
import type { AbilitySuccessLevelEnum } from "../../rolls/ability-roll/ability-roll.defs";
import type { SpellCastOptions } from "../../rolls/roll-method-options";
import type { RuneMagicRoll } from "../../rolls/rune-magic-roll/rune-magic-roll";
import type { RuneMagicRollOptions } from "../../rolls/rune-magic-roll/rune-magic-roll.types";
import type { SpiritMagicRoll } from "../../rolls/spirit-magic-roll/spirit-magic-roll";
import type { SpiritMagicRollOptions } from "../../rolls/spirit-magic-roll/spirit-magic-roll.types";
import { ActorTypeEnum, type CharacterActor } from "../actor-data/rqg-actor-data";
import { AUTO_MAGIC_POINT_SOURCE, confirmBoundSpiritDrain } from "../../system/magic-point-source";
import {
  type SpellItem,
  SpellConcentrationEnum,
  spellItemTypes,
  SpellDurationEnum,
  SpellRangeEnum,
} from "./spell";

const logger = new RqgLogger("SpellDataModel");
type SpellSchema = ReturnType<typeof spellSchemaFields>;

/** The options a cast would roll with and what the `rqg.prepareSpellCast` hook made of them. */
export type PreparedSpellCast<
  Options extends RuneMagicRollOptions | SpiritMagicRollOptions =
    RuneMagicRollOptions | SpiritMagicRollOptions,
> = { options: Options; preparation: RollPreparation };

/**
 * Abstract base DataModel for Rune magic and spirit magic. It casts and describes the spell; each
 * magic says what its cast costs, rolls and needs, and what its usual range and duration are.
 */
export abstract class SpellDataModel<
  Schema extends SpellSchema,
  CastRoll extends RuneMagicRoll | SpiritMagicRoll,
  Prepared extends PreparedSpellCast,
> extends RqgItemDataModel<Schema> {
  declare descriptionRqidLink: RqidLink<RqidString>;

  /** The range of a "Ranged" spell and the duration of a "Temporal" one. */
  protected abstract get rangedMeters(): number;
  protected abstract get temporalMinutes(): number;

  /** The points as in the books, e.g. "1+ points". */
  protected abstract get pointsSummary(): string;

  private get spellItem(): SpellItem {
    return this.parent as unknown as SpellItem;
  }

  static override migrateData(source: Record<string, unknown>): Record<string, unknown> {
    migrateSpellBooleanFields(source);
    return super.migrateData(source);
  }

  /** Undefined when the caster has nothing to cast it with. */
  abstract prepareCast(casterActor: RqgActor, options: SpellCastOptions): Prepared | undefined;

  protected abstract openCastDialog(
    token: TokenDocument | null,
    casterActor: RqgActor,
    options: SpellCastOptions,
  ): Promise<void>;

  /** Why the prepared cast isn't possible, or undefined. */
  protected abstract castProblem(prepared: Prepared, casterActor: RqgActor): string | undefined;

  /** The most magic points the cast can cost. */
  protected abstract magicPointCost(options: Prepared["options"]): number;

  protected abstract rollCast(options: Prepared["options"]): Promise<CastRoll>;

  protected abstract spendCastPoints(
    prepared: Prepared,
    successLevel: AbilitySuccessLevelEnum,
    casterActor: CharacterActor,
    avoidRelease: boolean | undefined,
  ): Promise<void>;

  /**
   * Open the cast dialog, or with `skipDialog` cast at once. `casterActor` is who casts: the
   * spell's owner, or someone casting through an external spell source (#1002).
   */
  async cast(casterActor: RqgActor, options: SpellCastOptions = {}): Promise<CastRoll | undefined> {
    // A linked caster has no token of its own; use its token on the scene
    const token = options.token ?? getTokenFromActor(casterActor, { linked: true }) ?? null;
    if (!options.skipDialog) {
      await this.openCastDialog(token, casterActor, options);
      return undefined;
    }
    return await this.castWithoutDialog(casterActor, { ...options, token });
  }

  /** `prepareCast` for a cast without the dialog, telling the user why when it isn't possible. */
  protected prepareImmediateCast(
    casterActor: RqgActor,
    options: SpellCastOptions,
  ): Prepared | undefined {
    return this.prepareCast(casterActor, options);
  }

  /**
   * Runs the `rqg.prepareSpellCast` and `rqg.preSpellCast` hooks, checks the cast, rolls, posts the
   * result, spends the points and runs `rqg.spellCast`. Undefined when the cast was stopped.
   */
  protected async castWithoutDialog(
    casterActor: RqgActor,
    options: SpellCastOptions,
  ): Promise<CastRoll | undefined> {
    const item = this.spellItem;
    assertDocumentSubType<CharacterActor>(
      casterActor,
      ActorTypeEnum.Character,
      "Item is not embedded",
    );

    const prepared = this.prepareImmediateCast(casterActor, options);
    if (!prepared || isForbidden(prepared.preparation)) {
      return undefined;
    }
    const rollOptions = prepared.options;
    if (!callRqgPreHook("rqg.preSpellCast", item, casterActor, rollOptions)) {
      return undefined;
    }

    const problem = this.castProblem(prepared, casterActor);
    if (problem) {
      ui.notifications?.warn(problem);
      return undefined;
    }

    const areaTokens = tokensInSpellArea(item, rollOptions.levelUsed, options.token, casterActor);
    // Dynamic import to avoid a circular dependency through the spell effect modules
    const { spellTargetReachChecker } =
      await import("../../system/spell-effects/spell-target-reach");
    const target = await resolveResistedSpellCastTarget(
      this.resistedBy,
      this.targetKind,
      casterActor,
      item.name ?? undefined,
      areaTokens,
      spellMaxTargets(item, rollOptions.levelUsed),
      // The tokens in a spell's area are within its reach by definition
      areaTokens ? undefined : spellTargetReachChecker(item, options.token, casterActor),
    );
    if (!target.proceed) {
      return undefined;
    }

    const drain = await confirmBoundSpiritDrain(
      casterActor,
      this.magicPointCost(rollOptions),
      rollOptions.magicPointSource ?? AUTO_MAGIC_POINT_SOURCE,
    );
    if (!drain.proceed) {
      return undefined;
    }

    const castRoll = await this.rollCast(rollOptions);
    if (castRoll.successLevel == null) {
      return logger.throw(ERR.rollHasNoSuccessLevel, { roll: item.type });
    }

    await postSpellCastResult({
      target: target,
      resistedBy: this.resistedBy,
      targetKind: this.targetKind,
      castRoll: castRoll,
      casterActor: casterActor,
      casterToken: options.token,
      spellUuid: item.uuid ?? "",
      spellRqid: item.flags?.rqg?.documentRqidFlags?.id ?? "",
    });

    await this.spendCastPoints(prepared, castRoll.successLevel, casterActor, drain.avoidRelease);
    callRqgHook("rqg.spellCast", item, casterActor, castRoll, rollOptions);
    return castRoll;
  }

  /** A description close to what is used in the books. */
  get spellSummary(): string {
    return [this.pointsSummary, ...this.summaryParts()].join(", ");
  }

  /** What is unusual about the spell, without its points. */
  protected summaryParts(): string[] {
    const item = this.spellItem;
    assertDocumentSubType<SpellItem>(
      item,
      spellItemTypes,
      "Tried to get spellSummary on a non spell item: " + item?.type,
    );

    const parts: string[] = [];
    if (this.isRitual) {
      parts.push(localize("RQG.Item.Spell.Ritual"));
    }
    if (this.isEnchantment) {
      parts.push(localize("RQG.Item.Spell.Enchantment"));
    }
    if (this.castingRange && this.castingRange !== SpellRangeEnum.Ranged) {
      const range = localize("RQG.Item.Spell.RangeEnum." + this.castingRange);
      parts.push(
        this.castingRange === SpellRangeEnum.Special
          ? `${localize("RQG.Item.SpiritMagic.Range")}(${range.toLowerCase()})`
          : range,
      );
    }
    if (this.duration && this.duration !== SpellDurationEnum.Temporal) {
      const duration = localize("RQG.Item.Spell.DurationEnum." + this.duration);
      parts.push(
        this.duration === SpellDurationEnum.Special
          ? `${localize("RQG.Item.SpiritMagic.Duration")}(${duration.toLowerCase()})`
          : duration,
      );
    }
    if (this.concentration === SpellConcentrationEnum.Active) {
      parts.push(localize("RQG.Item.Spell.ConcentrationEnum." + this.concentration));
    }
    return parts;
  }

  /** Compact tooltip with the range and duration in full, and the concentration. */
  get spellSummaryTooltip(): string {
    return this.tooltipParts().join(" | ");
  }

  protected tooltipParts(): string[] {
    const range =
      this.castingRange === SpellRangeEnum.Ranged
        ? localize("RQG.Item.Spell.SummaryTooltip.Meters", { meters: String(this.rangedMeters) })
        : localize("RQG.Item.Spell.RangeEnum." + (this.castingRange || "undefined"));
    const duration =
      this.duration === SpellDurationEnum.Temporal
        ? localize("RQG.Item.Spell.SummaryTooltip.Minutes", {
            minutes: String(this.temporalMinutes),
          })
        : localize("RQG.Item.Spell.DurationEnum." + (this.duration || "undefined"));

    const parts = [
      localize("RQG.Item.Spell.SummaryTooltip.Range", { range }),
      localize("RQG.Item.Spell.SummaryTooltip.Duration", { duration }),
    ];
    if (this.duration !== SpellDurationEnum.Instant) {
      parts.push(
        localize("RQG.Item.Spell.ConcentrationEnum." + (this.concentration || "undefined")),
      );
    }
    return parts;
  }
}
