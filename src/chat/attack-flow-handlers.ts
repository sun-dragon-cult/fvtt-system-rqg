import type { RqgItem } from "../items/rqg-item";
import {
  activateChatTab,
  assertDocumentSubType,
  getRequiredDomDataset,
  localize,
  logMisconfiguration,
  requireValue,
  RqgError,
  safeFromJSON,
} from "../system/util";
import { ItemTypeEnum } from "@item-model/item-types.ts";
import { DefenceDialogV2 } from "../applications/attack-flow/defence-dialog-v2";
import { chooseWeaponHitLocation } from "../applications/attack-flow/parry-hit-location";
import { systemId } from "../system/config";
import { templatePaths } from "../system/load-handlebars-templates";
import type { RqgActor } from "../actors/rqg-actor";
import type { RqgChatMessage } from "./rqg-chat-message";
import { AbilitySuccessLevelEnum } from "../rolls/ability-roll/ability-roll.defs";
import { updateChatMessage } from "../sockets/socketable-requests";
import { HitLocationRoll } from "../rolls/hit-location-roll/hit-location-roll";
import { DamageRoll } from "../rolls/damage-roll/damage-roll";
import { AbilityRoll } from "../rolls/ability-roll/ability-roll";
import type { WeaponItem } from "@item-model/weapon-data-model.ts";
import type { DamageType } from "@item-model/weapon-enums.ts";
import { getDamageDegree } from "../system/combat-calculations";
import type { DamageDegree } from "../system/combat-calculations.defs";
import type { DefenceType } from "../applications/attack-flow/defence-dialog-data.types";
import type { CombatChatMessage } from "./data-model/combat-chat-message.types";

/**
 * Open the Defence Dialog to let someone defend against the attack
 */
export async function handleDefence(clickedButton: HTMLButtonElement): Promise<void> {
  const { chatMessageId, attackWeaponUuid } = await getChatMessageInfo(clickedButton);

  const attackingWeapon = (await fromUuid(attackWeaponUuid)) as RqgItem | undefined;
  assertDocumentSubType<WeaponItem>(attackingWeapon, ItemTypeEnum.Weapon);
  await new DefenceDialogV2(chatMessageId).render({ force: true });
}

/**
 * Roll Damage and hit location rolls and update AttackChat with new state
 */
export async function handleRollDamageAndHitLocation(
  clickedButton: HTMLButtonElement,
): Promise<void> {
  const { chatMessageId } = await getChatMessageInfo(clickedButton);

  const attackChatMessage = game.messages?.get(chatMessageId) as CombatChatMessage | undefined;
  assertDocumentSubType<CombatChatMessage>(
    attackChatMessage,
    "combat",
    "Trying to handle roll damage and hitlocation, but did not find a combat chat message",
  );

  const hitLocationRoll = safeFromJSON<HitLocationRoll>(
    HitLocationRoll,
    attackChatMessage.system.hitLocationRoll,
  );
  requireValue(hitLocationRoll, "Hit location roll not found in chat message");

  const shouldRollHitLocation = attackChatMessage.system.weaponDoingDamage === "attackingWeapon";

  if (shouldRollHitLocation) {
    await hitLocationRoll.evaluate();
  }

  if (game.dice3d) {
    // TODO figure out if it's attacker or defender that deals damage - hardcoded true now
    const defenderDamage = true;

    const userDealingDamage = defenderDamage ? game.user! : attackChatMessage.author;

    // DamageRoll is already evaluated in CombatOutcome to calc weaponDamage
    const damageRoll = safeFromJSON<DamageRoll>(DamageRoll, attackChatMessage.system.damageRoll);
    if (damageRoll) {
      void game.dice3d.showForRoll(damageRoll, userDealingDamage ?? undefined, true, null, false);
    }
    if (shouldRollHitLocation) {
      await game.dice3d.showForRoll(
        hitLocationRoll,
        userDealingDamage ?? undefined,
        true,
        null,
        false,
      );
    }
  }

  const messageData = attackChatMessage.toObject();
  foundry.utils.mergeObject(
    messageData,
    {
      system: {
        attackState: `DamageRolled`,
        hitLocationRoll: shouldRollHitLocation ? hitLocationRoll.toJSON() : null,
      },
    },
    { overwrite: true },
  );

  messageData.content = await foundry.applications.handlebars.renderTemplate(
    templatePaths.attackChatMessage,
    messageData.system,
  );

  activateChatTab();
  await updateChatMessage(attackChatMessage, messageData);
}

/**
 * Apply previously rolled damage to the actor pointed to by the actor-damage button
 */
export async function handleApplyActorDamage(clickedButton: HTMLButtonElement): Promise<void> {
  const { chatMessageId } = await getChatMessageInfo(clickedButton);

  const attackChatMessage = game.messages?.get(chatMessageId) as CombatChatMessage | undefined;
  assertDocumentSubType<CombatChatMessage>(
    attackChatMessage,
    "combat",
    "Trying to apply weapon damage but could noit find combat chat message",
  );

  const hitLocationRoll = safeFromJSON<HitLocationRoll>(
    HitLocationRoll,
    attackChatMessage.system.hitLocationRoll,
  );
  requireValue(
    hitLocationRoll?.total,
    "HitLocation roll was not evaluated before applying to actor",
  );

  const defenderHitLocationDamage: number | undefined =
    attackChatMessage.system.defenderHitLocationDamage;
  requireValue(
    defenderHitLocationDamage,
    "No defenderHitLocationDamage was calculated before applying to actor",
  );

  const ignoreDefenderAp = attackChatMessage.system.ignoreDefenderAp;
  requireValue(ignoreDefenderAp, "Damage roll was not evaluated before applying to actor");

  const damagedTokenOrActorUuid = attackChatMessage.system.defendingTokenOrActorUuid as string;
  const damagedTokenOrActor = (await fromUuid(damagedTokenOrActorUuid)) as
    RqgActor | TokenDocument | undefined;

  const damagedActor =
    damagedTokenOrActor instanceof TokenDocument ? damagedTokenOrActor.actor : damagedTokenOrActor;
  if (
    !damagedActor ||
    (damagedTokenOrActor instanceof Actor && !damagedTokenOrActor?.prototypeToken.actorLink)
  ) {
    ui.notifications?.info("RQG.ChatMessage.Combat.CannotApplyDamageToUnlinkedActor", {
      localize: true,
    });
    return;
  }
  const wasDamagedReducedByParry = !!attackChatMessage.system.damagedWeaponUuid;

  const attackRoll = safeFromJSON<AbilityRoll>(AbilityRoll, attackChatMessage.system.attackRoll);
  requireValue(attackRoll, "Attack roll not found in chat message");

  const damagedLocation = attackChatMessage.system.useParryHitLocation
    ? await chooseWeaponHitLocation(
        damagedActor,
        // When damage gets past a parry, the damaged weapon is the one that parried
        ((await fromUuid(attackChatMessage.system.damagedWeaponUuid)) as WeaponItem | null) ??
          undefined,
        defenderHitLocationDamage,
      )
    : damagedActor.getHitLocationByRoll(hitLocationRoll.total);
  if (!damagedLocation) {
    return;
  }

  await damagedActor.damage({
    amount: defenderHitLocationDamage,
    location: damagedLocation,
    ...(ignoreDefenderAp ? { armorPoints: 0 } : {}),
    damageType: attackChatMessage.system.attackCombatManeuver.damageType as DamageType,
    reducedByParry: wasDamagedReducedByParry,
    attackSuccessLevel: attackRoll.successLevel,
  });

  const messageData = attackChatMessage.toObject();
  const messageDataUpdate = {
    system: {
      actorDamagedApplied: true,
    },
  };
  foundry.utils.mergeObject(messageData, messageDataUpdate, { overwrite: true });

  messageData.content = await foundry.applications.handlebars.renderTemplate(
    templatePaths.attackChatMessage,
    messageData.system,
  );

  await updateChatMessage(attackChatMessage, messageData);
}

/**
 * Reduce weapon HP by the number of points specified by the data-weapon-damage dataset on the button
 * or by looking at the system data?
 */
export async function handleApplyWeaponDamage(clickedButton: HTMLButtonElement): Promise<void> {
  const { chatMessageId } = await getChatMessageInfo(clickedButton);

  const attackChatMessage = game.messages?.get(chatMessageId) as CombatChatMessage | undefined;
  assertDocumentSubType<CombatChatMessage>(
    attackChatMessage,
    "combat",
    "Trying to apply weapon damage on non-combat chat message",
  );

  const weaponDamage: number | undefined = attackChatMessage.system.weaponDamage;
  const damagedWeaponUuid = attackChatMessage.system.damagedWeaponUuid;
  const damagedWeapon = (await fromUuid(damagedWeaponUuid)) as WeaponItem | undefined;

  if (damagedWeapon?.system.isNatural) {
    const weaponActor = damagedWeapon.actor;
    if (!weaponActor || (!weaponActor.isToken && !weaponActor.prototypeToken.actorLink)) {
      ui.notifications?.info("RQG.ChatMessage.Combat.CannotApplyDamageToUnlinkedActor", {
        localize: true,
      });
      return;
    }
    const location = await chooseWeaponHitLocation(weaponActor, damagedWeapon, weaponDamage ?? 0);
    if (!location) {
      return;
    }
    await weaponActor.damage({ amount: weaponDamage ?? 0, location });
  } else {
    const currentWeaponHp = damagedWeapon?.system.hitPoints.value;
    const newWeaponHp = (currentWeaponHp ?? 0) - (weaponDamage ?? 0);

    await damagedWeapon?.update({ system: { hitPoints: { value: newWeaponHp } } });
  }

  const messageData = attackChatMessage.toObject();

  const messageDataUpdate = {
    system: {
      weaponDamageApplied: true,
    },
  };
  foundry.utils.mergeObject(messageData, messageDataUpdate, { overwrite: true });

  messageData.content = await foundry.applications.handlebars.renderTemplate(
    templatePaths.attackChatMessage,
    messageData.system,
  );
  await updateChatMessage(attackChatMessage, messageData);
}

/**
 * Roll the fumble rolltable and put the result in fumbleOutcome
 */
export async function handleRollFumble(clickedButton: HTMLButtonElement): Promise<void> {
  const chatMessageId = getRequiredDomDataset(clickedButton, "message-id");
  const fumblingActor = getRequiredDomDataset(clickedButton, "fumble");
  const attackChatMessage = game.messages?.get(chatMessageId) as RqgChatMessage | undefined;
  if (!attackChatMessage) {
    throw new RqgError("Couldn't find attack chat message");
  }

  const fumbleOutcome = await fumbleRoll();

  const messageData = attackChatMessage.toObject();
  let messageDataUpdate;

  if (fumblingActor === "attacker") {
    messageDataUpdate = {
      system: {
        attackerFumbled: false,
        attackerFumbleOutcome: fumbleOutcome,
      },
    };
  } else if (fumblingActor === "defender") {
    messageDataUpdate = {
      system: {
        defenderFumbled: false,
        defenderFumbleOutcome: fumbleOutcome,
      },
    };
  } else {
    throw new RqgError("Got unknown value in fumble button");
  }
  foundry.utils.mergeObject(messageData, messageDataUpdate, { overwrite: true });

  messageData.content = await foundry.applications.handlebars.renderTemplate(
    templatePaths.attackChatMessage,
    messageData.system,
  );

  await updateChatMessage(attackChatMessage, messageData);
}

async function fumbleRoll(): Promise<string> {
  const fumbleTableName = game.settings?.get(systemId, "fumbleRollTable") ?? "Fumble";
  const fumbleTable = game.tables?.getName(fumbleTableName);
  if (!fumbleTable) {
    logMisconfiguration(
      localize("RQG.RQGSystem.Error.FumbleTableMissing", {
        fumbleTableName: fumbleTableName,
      }),
      true,
    );
    return "";
  }

  const draw = await fumbleTable.draw({ displayChat: false } as RollTable.DrawOptions); // TODO typings wrong? should not have to define all options
  const text = draw.results.map((r: any) => `${r.description}<br>`);
  return await foundry.applications.ux.TextEditor.implementation.enrichHTML(text.join());
}

/**
 * Utility function to extract data from the AttackChat html.
 * TODO How to decide what should be in html and what should be in system data?
 */
async function getChatMessageInfo(button: HTMLElement): Promise<{
  chatMessageId: string;
  attackWeaponUuid: string;
}> {
  const chatMessageId = getRequiredDomDataset(button, "message-id");
  const attackChatMessage = game.messages?.get(chatMessageId) as CombatChatMessage | undefined;
  assertDocumentSubType<CombatChatMessage>(
    attackChatMessage,
    "combat",
    "Trying to get chat info on non-combat chat message",
  );

  const attackWeaponUuid = attackChatMessage?.system.attackWeaponUuid;
  if (!attackWeaponUuid) {
    throw new RqgError("No attackWeapon in chat system data", attackChatMessage);
  }
  return {
    chatMessageId: chatMessageId,
    attackWeaponUuid: attackWeaponUuid,
  };
}

export function getBasicOutcomeDescription(
  defence: string | undefined,
  attackSuccessLevel: AbilitySuccessLevelEnum,
  defenceSuccessLevel: AbilitySuccessLevelEnum | undefined,
  damageDegree: DamageDegree,
  attackingWeaponSpared: boolean,
  naturalWeaponDamaged = false,
): string {
  if (attackingWeaponSpared) {
    return localize(
      attackSuccessLevel === AbilitySuccessLevelEnum.Fumble
        ? "RQG.Game.FumbledMissileParried"
        : "RQG.Game.MissileParried",
    );
  }
  // Ignore (undefined defenceSuccessLevel) is handled like a failed parry
  const table = defence === "dodge" ? "DodgeResults" : "AttackParryResults";
  const outcome = localize(
    `RQG.Game.${table}.${attackSuccessLevel}-${defenceSuccessLevel ?? AbilitySuccessLevelEnum.Failure}`,
    { damage: localize(`RQG.Game.OutcomeDamage.${damageDegree}`) },
  );
  const rolledDamageDegree = getDamageDegree(
    (defence ?? "ignore") as DefenceType,
    attackSuccessLevel,
    defenceSuccessLevel,
  );
  return [
    outcome,
    damageDegree === rolledDamageDegree ? "" : localize("RQG.Game.MissileWithoutSpecialDamage"),
    naturalWeaponDamaged ? localize("RQG.Game.NaturalWeaponDamaged") : "",
  ]
    .filter(Boolean)
    .join("<br>");
}
