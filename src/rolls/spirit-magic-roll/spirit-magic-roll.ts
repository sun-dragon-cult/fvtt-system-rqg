import {
  activateChatTab,
  isTruthy,
  localize,
  localizeItemType,
  toSignedString,
} from "../../system/util";
import { templatePaths } from "../../system/load-handlebars-templates";
import { calculateAbilitySuccessLevel } from "../ability-roll/calculate-ability-success-level";
import { AbilitySuccessLevelEnum } from "../ability-roll/ability-roll.defs";
import type { SpiritMagicRollOptions } from "./spirit-magic-roll.types";
import { ItemTypeEnum } from "@item-model/item-types.ts";
import type { AnyObject, EmptyObject } from "fvtt-types/utils";

import Roll = foundry.dice.Roll;

export class SpiritMagicRoll<D extends AnyObject = EmptyObject> extends Roll<D> {
  declare options: SpiritMagicRollOptions;

  /** Evaluate without posting; postSpellCastResult decides which card carries the result. */
  public static async roll(options: SpiritMagicRollOptions) {
    const roll = new SpiritMagicRoll(undefined, {}, options);
    await roll.evaluate();
    return roll;
  }

  /** `messageData` is merged into the created message, e.g. its `spellCast` type and system data. */
  public async postToChat(
    messageData: Record<string, unknown> = {},
  ): Promise<ChatMessage | undefined> {
    activateChatTab();
    const msg = (await this.toMessage(
      { ...messageData, flavor: this.flavor, speaker: this.options.speaker },
      {
        messageMode: this.options.rollMode,
        create: true,
      } as unknown as Record<string, unknown>,
    )) as ChatMessage | undefined;
    if (msg?.id != null) {
      await game.dice3d?.waitFor3DAnimationByMessageID(msg.id);
    }
    return msg;
  }

  constructor(formula: string = "1d100", data?: D, options?: SpiritMagicRollOptions) {
    super(formula, data, options);
  }

  get isEvaluated(): boolean {
    return this._evaluated;
  }

  get targetChance(): number {
    const modificationsSum =
      this.options?.modifiers?.reduce((acc, mod) => acc + (Number(mod?.value) || 0), 0) ?? 0;
    return Math.max(0, (this.options.powX5 ?? 0) + modificationsSum); // -50% => 0% to make the calculations work;
  }

  get successLevel(): AbilitySuccessLevelEnum | undefined {
    if (!this._evaluated || this.total == null) {
      return undefined;
    }
    return calculateAbilitySuccessLevel(this.targetChance, this.total);
  }

  // Html for the "content" of the chat-message
  override async render({ flavor = this.flavor, isPrivate = false } = {}) {
    if (!this._evaluated) {
      await this.evaluate();
    }
    const chatData = {
      formula: isPrivate ? "???" : this._formula,
      flavor: isPrivate ? null : flavor,
      user: game.user!.id,
      tooltip: isPrivate ? "" : await this.getTooltip(),
      total: isPrivate ? "??" : Math.round(this.total! * 100) / 100,
      target: isPrivate ? undefined : this.targetChance,
      successLevel: isPrivate ? "private" : this.successLevel,
      successLevelText: isPrivate
        ? undefined
        : localize(`RQG.Game.AbilityResultEnum.${this.successLevel}`),
      speakerUuid: ChatMessage.getSpeakerActor(this.options.speaker)?.uuid, // Used for hiding parts
    };
    return foundry.applications.handlebars.renderTemplate(templatePaths.spiritMagicRoll, chatData);
  }

  // Html for what modifiers are applied and how many mp are used
  override async getTooltip(): Promise<string> {
    const modifiers = this.options.modifiers ?? [];
    const nonzeroSignedModifiers = modifiers
      .filter((m) => isTruthy(m.value))
      .map((m: any) => ({ ...m, value: toSignedString(Number(m.value)) }));
    const mpCost = this.options.levelUsed + (this.options.magicPointBoost ?? 0);
    const mpDrawn = this.successLevel! <= AbilitySuccessLevelEnum.Success ? mpCost : 0;
    return foundry.applications.handlebars.renderTemplate(templatePaths.spiritMagicRollTooltip, {
      magicPointCostText: localize("RQG.Roll.SpiritMagicRoll.MagicPointCost", {
        cost: mpDrawn.toString(),
      }),
      powX5: this.options.powX5,
      modifiers: nonzeroSignedModifiers,
      speakerUuid: ChatMessage.getSpeakerActor(this.options.speaker)?.uuid,
    });
  }

  // Html for what Spirit Magic the roll is about
  get flavor(): string {
    const spellName = this.options.spellName;
    const flavorImg = this.options.spellImg ? `<img src="${this.options.spellImg}">` : "";
    const itemType = localizeItemType(ItemTypeEnum.SpiritMagic);
    const level = this.options.levelUsed;
    return `
<div class="rqg flavor">${flavorImg}</div>
<span class="roll-action">${spellName} <span class="roll-level">${level}</span></span>
<span>${itemType}</span><br>`;
  }
}
