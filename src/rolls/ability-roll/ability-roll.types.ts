import type { AbilitySuccessLevelEnum } from "./ability-roll.defs";

export type Modifier = {
  description: string;
  value: number;
  /** Shorter text for the chat message of an ability or characteristic roll. */
  chatDescription?: string;
  /** Internal: halves the chance, and gets its value from `settleHalvings`. */
  halves?: boolean;
};

export type AbilityRollOptions = Partial<Roll.Options> & {
  naturalSkill: number; // Unmodified chance
  modifiers?: Modifier[];
  /** Anything but 96-00 hits, as for Sureshot. Critical, special and fumble still follow the skill. */
  sureHit?: boolean;
  /** An attack the defender may only ignore, as for Sureshot: no parry or dodge. */
  undefendable?: boolean;
  /** A success gives no experience check, as for a hit made with Sureshot. */
  noExperienceCheck?: boolean;
  /** Alternative roll heading, used instead of flavor */
  heading?: string;
  abilityName?: string; // Skill name
  abilityType?: Item.SubType;
  abilityImg?: string; // Usually skill item image
  /** Set when the skill has a behavior, so the roll card can offer Apply */
  abilityUuid?: string;
  /** The targeted tokens, or the rolling actor when nothing was targeted */
  targetUuids?: string[];
  /** Extra html to display in the roll, by success level. A Map is stored as a plain object. */
  resultMessages?:
    Map<AbilitySuccessLevelEnum | undefined, string> | Partial<Record<string, string>>;
  speaker?: ChatMessage.SpeakerData;
  rollMode?: foundry.dice.Roll.Mode;
};
