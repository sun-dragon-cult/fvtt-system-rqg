import { applySureHit, calculateAbilitySuccessLevel } from "./calculate-ability-success-level";
import {
  activateChatTab,
  isTruthy,
  localize,
  localizeItemType,
  toSignedString,
} from "../../system/util";
import { AbilitySuccessLevelEnum } from "./ability-roll.defs";
import { templatePaths } from "../../system/load-handlebars-templates";
import type { AbilityRollOptions } from "./ability-roll.types";
import type { AnyObject, EmptyObject } from "fvtt-types/utils";

import Roll = foundry.dice.Roll;

export class AbilityRoll<D extends AnyObject = EmptyObject> extends Roll<D> {
  declare options: AbilityRollOptions;

  public static async rollAndShow(options: AbilityRollOptions) {
    const roll = new AbilityRoll(undefined, {}, options);
    await roll.evaluate();
    activateChatTab();
    const msg = await roll.toMessage({ flavor: roll.flavor, speaker: options.speaker }, {
      messageMode: options.rollMode,
      create: true,
    } as unknown as Record<string, unknown>);
    if (msg?.id != null) {
      await game.dice3d?.waitFor3DAnimationByMessageID(msg.id);
    }
    return roll;
  }

  constructor(formula: string = "1d100", data?: D, options?: AbilityRollOptions) {
    // A Map wouldn't survive being saved with the chat message
    const resultMessages = options?.resultMessages;
    const rollOptions: AbilityRollOptions | undefined =
      options && resultMessages instanceof Map
        ? { ...options, resultMessages: Object.fromEntries(resultMessages) }
        : options;
    super(formula, data, rollOptions);
  }

  get isEvaluated(): boolean {
    return this._evaluated;
  }

  get successLevel(): AbilitySuccessLevelEnum | undefined {
    if (!this._evaluated || this.total == null) {
      return undefined;
    }
    return applySureHit(
      calculateAbilitySuccessLevel(this.targetChance, this.total),
      this.total,
      this.options.sureHit,
    );
  }

  get targetChance(): number {
    const modificationsSum =
      this.options.modifiers?.reduce((acc: number, mod) => acc + Number(mod?.value) || 0, 0) ?? 0;
    return Math.max(0, this.options.naturalSkill! + modificationsSum); // -50% => 0% to make the calculations work;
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
      heading: this.options.heading,
      tooltip: isPrivate ? "" : await this.getTooltip(),
      total: isPrivate ? "??" : Math.round(this.total! * 100) / 100,
      target: isPrivate ? undefined : this.targetChance,
      successLevel: isPrivate ? "private" : this.successLevel,
      successLevelText: isPrivate
        ? undefined
        : localize(`RQG.Game.AbilityResultEnum.${this.successLevel}`),
      speakerUuid: ChatMessage.getSpeakerActor(this.options.speaker)?.uuid, // Used for hiding parts
    };
    return foundry.applications.handlebars.renderTemplate(templatePaths.abilityRoll, chatData);
  }

  // Html for what modifiers are applied
  override async getTooltip(): Promise<string> {
    const modifiers = this.options.modifiers ?? [];
    const nonzeroSignedModifiers = modifiers
      .filter((m) => isTruthy(m.value))
      .map((m) => ({
        description: m.chatDescription ?? m.description,
        value: toSignedString(Number(m.value)),
      }));
    return foundry.applications.handlebars.renderTemplate(templatePaths.abilityRollTooltip, {
      naturalSkill: this.options.naturalSkill,
      modifiers: nonzeroSignedModifiers,
      speakerUuid: ChatMessage.getSpeakerActor(this.options.speaker)?.uuid,
    });
  }

  // Html for what ability the roll is about
  get flavor(): string {
    const messages = this.options.resultMessages;
    const resultMsgHtml =
      (messages instanceof Map
        ? messages.get(this.successLevel)
        : messages?.[String(this.successLevel)]) ?? "";
    const flavorImg = this.options.abilityImg ? `<img src="${this.options.abilityImg}">` : "";
    const itemType = this.options.abilityType ? localizeItemType(this.options.abilityType) : "";
    return `
<div class="rqg flavor">${flavorImg}</div>
<span class="roll-action">${this.options.abilityName ?? ""}</span>
<span>${itemType}</span><br>
<div>${resultMsgHtml}</div>`;
  }
}
