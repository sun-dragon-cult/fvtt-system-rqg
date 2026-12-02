import { systemId } from "../config";
import { spellBehaviorForEffect, spellRqidOfEffect } from "./spell-behavior";
import { givesOwnership, hasRunOut, holdsOf, isOnEndingToken, releaseHeld } from "./spell-anchor";
import { splitFromProjectileIdFlag } from "../../data-model/shared/rqg-document-flags";

/**
 * Only the active GM's client ends effects, and only spell effects, what they hold and the
 * ownership they give need it.
 */
function needsEnding(effect: ActiveEffect): boolean {
  return (
    !!game.users?.activeGM?.isSelf &&
    (!!spellRqidOfEffect(effect) || holdsOf(effect).length > 0 || givesOwnership(effect))
  );
}

/** Core's expiry tracker can hold a stale copy of an edited effect, which then expires too. */
const ending = new Set<string>();

/**
 * True when it deleted what the effect held, whose deletion then takes the effect with it. Undefined
 * when the effect is already ending.
 */
async function endSpellEffect(effect: ActiveEffect): Promise<boolean | undefined> {
  const uuid = effect.uuid ?? "";
  if (ending.has(uuid)) {
    return undefined;
  }
  ending.add(uuid);
  try {
    await spellBehaviorForEffect(effect)?.onEnd?.({ effect });
    return await releaseHeld(effect);
  } finally {
    ending.delete(uuid);
  }
}

/** The token, or the effect itself, can go between the check and the delete, which then fails. */
async function deleteUnlessGone(effect: ActiveEffect): Promise<void> {
  try {
    await effect.delete();
  } catch (error) {
    const isGone = !!effect.parent && !effect.parent.effects.has(effect.id!);
    if (!isGone && !isOnEndingToken(effect)) {
      throw error;
    }
  }
}

/** A missile split off its stack, whose spent spells go back to the stack with it. */
function isOnSplitOffMissile(effect: ActiveEffect): boolean {
  const parent = effect.parent;
  return parent instanceof Item && !!parent.getFlag(systemId, splitFromProjectileIdFlag);
}

/**
 * Foundry only tracks the expiry of active effects, so a spell effect suspended while its item was
 * unequipped (RBM p.6: the duration runs anyway) can come back after its time is up. Same rule as
 * Foundry's registry on a time advance, so an effect ending at a combat turn still waits for it.
 */
function isOverdueOnReenable(effect: ActiveEffect, changed: { disabled?: unknown }): boolean {
  return (
    changed.disabled === false &&
    !effect.duration.expired &&
    hasRunOut(effect) &&
    effect.isExpiryEvent("updateWorldTime", {})
  );
}

/**
 * End a spell effect once when it expires or is deleted (e.g. by Dispel Magic): run its spell's
 * `onEnd` and delete what it held, e.g. a spell area's Region or a summoned token. An expired spell
 * effect is then deleted, which doesn't end it again. Runs on the active GM's client, which marks
 * expiry.
 */
export function initSpellEnd(): void {
  Hooks.on("updateActiveEffect", async (effect: ActiveEffect, changed: any) => {
    if (changed.duration?.expired === true && needsEnding(effect)) {
      const heldDeleted = await endSpellEffect(effect);
      // spelled-projectile deletes a split-off missile's spells along with the missile
      if (
        spellRqidOfEffect(effect) &&
        heldDeleted === false &&
        !isOnSplitOffMissile(effect) &&
        !isOnEndingToken(effect)
      ) {
        await deleteUnlessGone(effect);
      }
    } else if (isOverdueOnReenable(effect, changed) && needsEnding(effect)) {
      await effect.update({ duration: { expired: true } });
    }
  });
  Hooks.on("deleteActiveEffect", (effect: ActiveEffect) => {
    if (!(effect as any).duration?.expired && needsEnding(effect)) {
      void endSpellEffect(effect);
    }
  });
}
