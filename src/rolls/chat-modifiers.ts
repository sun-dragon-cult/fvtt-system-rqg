import type { Modifier } from "./ability-roll/ability-roll.types";
import { isTruthy, toSignedString } from "../system/util";

/** The modifiers that count, with the text and signed value a roll's chat tooltip shows. */
export function chatModifiers(
  modifiers: Modifier[] = [],
): { description: string; value: string }[] {
  return modifiers
    .filter((m) => isTruthy(m.value))
    .map((m) => ({
      description: m.chatDescription ?? m.description,
      value: toSignedString(Number(m.value)),
    }));
}
