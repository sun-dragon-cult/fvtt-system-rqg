import type { DamageResult, RqgActor } from "@actors/rqg-actor.ts";
import { groupEffectsByHook } from "./incoming-spell";
import { spellBehaviorForEffect } from "./spell-behavior";

/** Tell the spells on an actor that damage got through its armor. */
export async function runOnDamaged(actor: RqgActor, result: DamageResult): Promise<void> {
  const groups = groupEffectsByHook(
    actor.allApplicableEffects() as Iterable<ActiveEffect & { active: boolean }>,
    (effect) => spellBehaviorForEffect(effect)?.onDamaged,
  );
  for (const [onDamaged, effects] of groups) {
    await onDamaged({ actor, effects, result });
  }
}
