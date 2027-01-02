import type { ActorHealthState } from "../../data-model/actor-data/attributes";
import { assertDocumentSubType, isDocumentSubType } from "../../system/util";
import { RqgLogger } from "../../system/logging/rqg-logger";
import { ERR } from "../../system/error-registry";
import type { HitLocationItem } from "@item-model/hit-location-data-model.ts";
import {
  HitLocationTypesEnum,
  type HitLocationHealthState,
} from "@item-model/hit-location-enums.ts";
import { ActorTypeEnum, type CharacterActor } from "../../data-model/actor-data/rqg-actor-data";
import { ItemTypeEnum } from "@item-model/item-types.ts";
import type { RqgActor } from "@actors/rqg-actor.ts";
import type { RqgItem } from "../rqg-item";
import { systemId } from "../../system/config";

import type { DeepPartial } from "fvtt-types/utils";

const logger = new RqgLogger("HealingCalculations");

export interface HealingEffects {
  /** Updates to the hitlocation item's wounds, health and actor health impact */
  hitLocationUpdates: Item.UpdateData;
  /** Updates to the actor health */
  actorUpdates: Actor.UpdateData;
  /** Updates to make limbs useful again */
  usefulLegs: DeepPartial<Item.Source>[];
}

export function sumWounds(wounds: readonly number[]): number {
  return wounds.reduce((total, wound) => total + wound, 0);
}

/**
 * How many of `points` each wound gets, worst first (Core p.314 example: "choosing his worst
 * injury first"); ties go to the first listed.
 */
export function distributeHealing(damages: readonly number[], points: number): number[] {
  const order = damages.map((_damage, index) => index).sort((a, b) => damages[b]! - damages[a]!);
  const healing = damages.map(() => 0);
  let left = Math.max(0, points);
  for (const index of order) {
    healing[index] = Math.min(damages[index]!, left);
    left -= healing[index];
  }
  return healing;
}

/**
 * How many of `points` each wound gets, spread evenly with any extra to the lightest (Core p.149).
 * What a wound doesn't need goes to the others, since the location heals its full rate.
 */
export function spreadHealing(damages: readonly number[], points: number): number[] {
  const healing = damages.map(() => 0);
  let left = Math.min(points, sumWounds(damages));
  while (left > 0) {
    const wounds = damages
      .map((damage, index) => ({ index, damage: damage - healing[index]! }))
      .filter((wound) => wound.damage > 0)
      .sort((a, b) => a.damage - b.damage);
    const share = Math.floor(left / wounds.length);
    const extra = left - share * wounds.length;
    wounds.forEach((wound, order) => {
      const healed = Math.min(wound.damage, share + (order === 0 ? extra : 0));
      healing[wound.index]! += healed;
      left -= healed;
    });
  }
  return healing;
}

/**
 * Calculate the effects to apply to hitLocations and actor from healing previous damage.
 */
export class HealingCalculations {
  /**
   * Heal `healPoints` on one wound, or with no `healWoundIndex` on the location's wounds from the
   * largest down. `restoreSevered` un-severs the location. Natural healing
   * (healLocationNaturally) never does.
   */
  static healWound(
    healPoints: number,
    healWoundIndex: number | undefined,
    hitLocation: RqgItem,
    actor: RqgActor,
    restoreSevered: boolean,
  ): HealingEffects {
    assertDocumentSubType<CharacterActor>(actor, ActorTypeEnum.Character);
    assertDocumentSubType<HitLocationItem>(hitLocation, ItemTypeEnum.HitLocation);

    if (
      healWoundIndex != null &&
      (!Number.isInteger(healWoundIndex) || hitLocation.system.wounds.length <= healWoundIndex)
    ) {
      logger.throw(ERR.healWoundIndexOutOfRange, healWoundIndex, hitLocation);
    }

    const wounds = hitLocation.system.wounds.slice();
    let hitLocationHealthState: HitLocationHealthState =
      hitLocation.system.hitLocationHealthState || "healthy";

    if (restoreSevered && hitLocationHealthState === "severed") {
      // Still useless while its damage is at or above max HP; recalculated below otherwise
      hitLocationHealthState = "useless";
    }

    const healing =
      healWoundIndex != null
        ? wounds.map((damage, i) =>
            i === healWoundIndex ? Math.min(damage, Math.max(0, healPoints)) : 0,
          )
        : distributeHealing(wounds, healPoints);
    healing.forEach((healed, i) => (wounds[i] = (wounds[i] ?? 0) - healed));
    const healPointsApplied = sumWounds(healing);

    return HealingCalculations.applyHealedWounds(
      wounds,
      healPointsApplied,
      hitLocationHealthState,
      hitLocation,
      actor,
    );
  }

  /**
   * Natural healing (#436, Core p.148-149): distribute `weeklyHealPoints` across all of
   * `hitLocation`'s wounds - "spread evenly among those wounds, with any additional points going
   * to the lightest injury." Unlike healWound, never restores a severed/useless location's
   * *function*: Core p.148 is explicit that such a location's hit points can still be restored by
   * any healing, but only magic capable of regrowing limbs restores its use - so this never
   * applies healWound's >=6-point un-sever exception, which is specific to a burst of magical
   * healing, not gradual natural recovery.
   */
  static healLocationNaturally(
    weeklyHealPoints: number,
    hitLocation: RqgItem,
    actor: RqgActor,
  ): HealingEffects {
    assertDocumentSubType<CharacterActor>(actor, ActorTypeEnum.Character);
    assertDocumentSubType<HitLocationItem>(hitLocation, ItemTypeEnum.HitLocation);

    const wounds = hitLocation.system.wounds.slice();
    if (wounds.length === 0 || weeklyHealPoints <= 0) {
      return { hitLocationUpdates: {}, actorUpdates: {}, usefulLegs: [] };
    }

    const healing = spreadHealing(wounds, weeklyHealPoints);
    healing.forEach((healed, i) => (wounds[i] = (wounds[i] ?? 0) - healed));
    const healPointsApplied = sumWounds(healing);

    const hitLocationHealthState: HitLocationHealthState =
      hitLocation.system.hitLocationHealthState || "healthy";

    return HealingCalculations.applyHealedWounds(
      wounds,
      healPointsApplied,
      hitLocationHealthState,
      hitLocation,
      actor,
    );
  }

  /**
   * Shared tail for both healing paths above: prune healed-out wounds, derive
   * hitLocationHealthState/actorHealthImpact (never un-severing on its own - callers that want
   * that, i.e. healWound's magical >=6-point exception, must pre-adjust hitLocationHealthState
   * before calling this), restore connected "useless" legs when an abdomen heals below its
   * useless-threshold, and bump the actor's aggregate hitPoints.value.
   */
  private static applyHealedWounds(
    wounds: number[],
    healPointsApplied: number,
    hitLocationHealthState: HitLocationHealthState,
    hitLocation: RqgItem,
    actor: RqgActor,
  ): HealingEffects {
    assertDocumentSubType<HitLocationItem>(hitLocation, ItemTypeEnum.HitLocation);
    const healingEffects: HealingEffects = {
      hitLocationUpdates: {},
      actorUpdates: {},
      usefulLegs: [],
    };

    const hpMax = hitLocation.system.hitPoints.max ?? CONFIG.RQG.minTotalHitPoints;
    let actorHealthImpact: ActorHealthState = hitLocation.system.actorHealthImpact || "healthy";

    // Remove healed-out wounds so arrays do not accumulate 0 entries.
    const prunedWounds = wounds.filter((w) => w > 0);

    const woundsSumAfter = sumWounds(prunedWounds);
    if (woundsSumAfter === 0) {
      actorHealthImpact = "healthy";
      if (hitLocationHealthState !== "severed") {
        hitLocationHealthState = "healthy";
      }
    } else if (woundsSumAfter < hpMax) {
      actorHealthImpact = "wounded";
      if (hitLocationHealthState !== "severed") {
        hitLocationHealthState = "wounded";
      }
    }

    // A healed abdomen wound that drops below the useless-legs threshold restores any
    // connected legs that were only made useless by the abdomen wound (not by their own damage).
    if (
      hitLocation.system.hitLocationType === HitLocationTypesEnum.Abdomen &&
      woundsSumAfter < hpMax
    ) {
      const hitLocationRqid = hitLocation.flags?.[systemId]?.documentRqidFlags?.id;
      const connectedLimbs = actor.items.filter(
        (i) =>
          isDocumentSubType<HitLocationItem>(i, ItemTypeEnum.HitLocation) &&
          i.system.connectedTo === hitLocationRqid,
      ) as HitLocationItem[];

      for (const limb of connectedLimbs) {
        if (limb.system.hitLocationHealthState !== "useless") {
          continue;
        }
        const limbHpMax = limb.system.hitPoints.max ?? CONFIG.RQG.minTotalHitPoints;
        const limbDamage = sumWounds(limb.system.wounds);
        if (limbDamage >= limbHpMax) {
          continue; // Limb is independently useless from its own damage
        }
        healingEffects.usefulLegs.push({
          _id: limb.id ?? "",
          system: {
            hitLocationHealthState: limbDamage === 0 ? "healthy" : "wounded",
          },
        });
      }
    }

    foundry.utils.mergeObject(healingEffects.hitLocationUpdates, {
      system: {
        wounds: prunedWounds,
        actorHealthImpact: actorHealthImpact,
        hitLocationHealthState: hitLocationHealthState,
      },
    });

    const actorTotalHp = actor.system.attributes.hitPoints.value ?? 0;
    const actorMaxHp = actor.system.attributes.hitPoints.max ?? CONFIG.RQG.minTotalHitPoints;

    const totalHpAfter = Math.min(actorTotalHp + healPointsApplied, actorMaxHp);
    foundry.utils.mergeObject(healingEffects.actorUpdates, {
      system: { attributes: { hitPoints: { value: totalHpAfter } } },
    });

    return healingEffects;
  }
}
