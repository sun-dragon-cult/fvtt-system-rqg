import type { RqgActor } from "@actors/rqg-actor.ts";
import type { SpellEffectApplied, SpellApplyScope, SpellEffectCast } from "./apply-spell-effect";
import { spellBehaviorForEffect, type SpellBehavior } from "./spell-behavior";
import { meetBarriers } from "./spell-barriers";
import { actorRefUuid } from "../../data-model/shared/actor-ref";
import { tokenOfDocument, tokenOfUuid } from "./spell-across";

/**
 * Active effects grouped by a hook of the spell that made them. Spells that share a hook
 * (Countermagic and Shield) form one group, so layered defences are decided together.
 */
export function groupEffectsByHook<T extends { active: boolean }, F>(
  effects: Iterable<T>,
  hookOf: (effect: T) => F | undefined,
): Map<F, T[]> {
  const groups = new Map<F, T[]>();
  for (const effect of effects) {
    const hook = effect.active ? hookOf(effect) : undefined;
    if (hook) {
      const group = groups.get(hook) ?? [];
      group.push(effect);
      groups.set(hook, group);
    }
  }
  return groups;
}

/** An actor's active spell effects, grouped by a hook of their spells' behaviors. */
export function actorEffectsByHook<F>(
  actor: RqgActor,
  hookOf: (behavior: SpellBehavior) => F | undefined,
): Map<F, ActiveEffect[]> {
  return groupEffectsByHook(
    actor.allApplicableEffects() as Iterable<ActiveEffect & { active: boolean }>,
    (effect) => {
      const behavior = spellBehaviorForEffect(effect);
      return behavior && hookOf(behavior);
    },
  );
}

/**
 * Whether the spell comes from outside the target. Defences are layers around the target, so they
 * don't stop spells it casts itself (Core Q&A). One put on from the token HUD without "Cast by"
 * ticked has no caster and counts as cast by someone else.
 */
function isFromOutside(cast: SpellEffectCast, targetActor: RqgActor): boolean {
  return cast.caster.actorUuid !== targetActor.uuid;
}

/**
 * Meet the target's barriers, then run its protective spells' hooks; the blocked result when one
 * of them stops the spell. Otherwise `onSpellReached` runs. A reflected spell comes at its caster
 * from outside, from the one who reflected it. Spells that pass barriers (Dismiss Magic) skip the
 * barriers.
 */
export async function interceptIncomingSpell(
  scope: SpellApplyScope,
  reflected = false,
): Promise<SpellEffectApplied | undefined> {
  if (!reflected && !isFromOutside(scope.cast, scope.targetActor)) {
    return undefined;
  }
  if (!scope.spell.system?.passesSpellBarriers) {
    const token = scope.targetToken ?? tokenOfDocument(scope.targetActor);
    // Only Regions need to know where the spell comes from
    const casterToken =
      reflected || !token?.regions?.size ? undefined : tokenOfUuid(actorRefUuid(scope.cast.caster));
    const stopped = await meetBarriers(
      scope.spell.name ?? "",
      scope.cast,
      scope.targetActor,
      token,
      casterToken,
    );
    if (stopped) {
      return { outcome: "blocked", reason: "intercepted" };
    }
  }
  const groups = actorEffectsByHook(scope.targetActor, (behavior) => behavior.onIncomingSpell);
  for (const [onIncomingSpell, effects] of groups) {
    const result = await onIncomingSpell({ ...scope, effects });
    if (result?.outcome === "stopped") {
      return { outcome: "blocked", reason: "intercepted" };
    }
  }
  // Read again, as the hooks above may have removed effects
  const reachedGroups = actorEffectsByHook(
    scope.targetActor,
    (behavior) => behavior.onSpellReached,
  );
  for (const [onSpellReached, effects] of reachedGroups) {
    await onSpellReached({ ...scope, effects });
  }
  return undefined;
}
