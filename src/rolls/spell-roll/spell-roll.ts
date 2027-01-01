import {
  activateChatTab,
  isTruthy,
  localize,
  localizeItemType,
  toSignedString,
} from "../../system/util";
import { templatePaths } from "../../system/load-handlebars-templates";
import { calculateAbilitySuccessLevel } from "../ability-roll/calculate-ability-success-level";
import type { AbilitySuccessLevelEnum } from "../ability-roll/ability-roll.defs";
import type { ItemTypeEnum } from "@item-model/item-types.ts";
import type { RuneMagicRollOptions } from "../rune-magic-roll/rune-magic-roll.types";
import type { SpiritMagicRollOptions } from "../spirit-magic-roll/spirit-magic-roll.types";
import { chanceWithModifiers } from "./chance-with-modifiers";
import type { AnyObject, EmptyObject } from "fvtt-types/utils";

import Roll = foundry.dice.Roll;

/**
 * Abstract base for the casting rolls of Rune magic and spirit magic. Each says what it rolls
 * against and what the cast cost.
 */
export abstract class SpellRoll<
  Options extends RuneMagicRollOptions | SpiritMagicRollOptions,
  D extends AnyObject = EmptyObject,
> extends Roll<D> {
  declare options: Options;

  protected abstract get itemType(): ItemTypeEnum;

  /** The chance before modifiers, and what it comes from. */
  protected abstract get baseChance(): { value: number; label: string };

  protected abstract get costText(): string;

  constructor(formula: string = "1d100", data?: D, options?: Options) {
    super(formula, data, options);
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

  get isEvaluated(): boolean {
    return this._evaluated;
  }

  get targetChance(): number {
    return chanceWithModifiers(this.baseChance.value, this.options.modifiers);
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
    return foundry.applications.handlebars.renderTemplate(templatePaths.spellRoll, chatData);
  }

  // Html for what modifiers are applied and what the cast cost
  override async getTooltip(): Promise<string> {
    return foundry.applications.handlebars.renderTemplate(templatePaths.spellRollTooltip, {
      costText: this.costText,
      baseChance: this.baseChance,
      modifiers: (this.options.modifiers ?? [])
        .filter((m) => isTruthy(m.value))
        .map((m) => ({ ...m, value: toSignedString(Number(m.value)) })),
      speakerUuid: ChatMessage.getSpeakerActor(this.options.speaker)?.uuid,
    });
  }

  // Html for what spell the roll is about
  get flavor(): string {
    const { spellName, spellImg, levelUsed } = this.options;
    const flavorImg = spellImg ? `<img src="${spellImg}">` : "";
    return `
<div class="rqg flavor">${flavorImg}</div>
<span class="roll-action">${spellName} <span class="roll-level">${levelUsed}</span></span>
<span>${localizeItemType(this.itemType)}</span><br>`;
  }
}
