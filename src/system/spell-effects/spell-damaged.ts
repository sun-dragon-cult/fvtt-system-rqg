import type { DamageResult, RqgActor } from "@actors/rqg-actor.ts";
import { actorEffectsByHook } from "./incoming-spell";

/** Tell the spells on an actor that damage got through its armor. */
export async function runOnDamaged(targetActor: RqgActor, result: DamageResult): Promise<void> {
  const groups = actorEffectsByHook(targetActor, (behavior) => behavior.onDamaged);
  for (const [onDamaged, effects] of groups) {
    await onDamaged({ targetActor, effects, result });
  }
}
