import type { RqgActor } from "@actors/rqg-actor.ts";
import type { HitLocationItem } from "@item-model/hit-location-data-model.ts";
import { HitLocationTypesEnum } from "@item-model/hit-location-enums.ts";
import { ItemTypeEnum } from "@item-model/item-types.ts";
import type { WeaponItem } from "@item-model/weapon-data-model.ts";
import { systemId } from "../../system/config";
import { isDocumentSubType, localize } from "../../system/util";

const rqidOf = (location: HitLocationItem): string =>
  location.flags?.[systemId]?.documentRqidFlags?.id ?? "";

/** The arms, or for a creature without arms the limbs at its chest. */
function getArms(hitLocations: HitLocationItem[]): HitLocationItem[] {
  const chests = hitLocations
    .filter((location) => location.system.hitLocationType === HitLocationTypesEnum.Chest)
    .map(rqidOf);
  const limbs = hitLocations.filter(
    (location) =>
      location.system.hitLocationType === HitLocationTypesEnum.Limb &&
      !!location.system.connectedTo &&
      chests.includes(location.system.connectedTo),
  );
  const arms = limbs.filter((location) => /\barm\b/.test(rqidOf(location)));
  return arms.length ? arms : limbs;
}

/**
 * The hit locations a weapon may be in: what a natural weapon's free text names, like "leg" for both
 * legs, else the arms. Which arm holds a weapon isn't known.
 */
export function getWeaponHitLocations(
  hitLocations: HitLocationItem[],
  weapon: WeaponItem | undefined,
): HitLocationItem[] {
  const text = weapon?.system.isNatural
    ? weapon.system.hitPointLocation.trim().toLowerCase()
    : undefined;
  if (!text) {
    return text === undefined ? getArms(hitLocations) : [];
  }
  return hitLocations.filter((location) => location.name?.toLowerCase().includes(text));
}

/** Ask which hit location gets damage done to a weapon or past it. Undefined when closed. */
export async function chooseWeaponHitLocation(
  actor: RqgActor,
  weapon: WeaponItem | undefined,
  damage: number,
): Promise<HitLocationItem | undefined> {
  const hitLocations = actor.items.filter((item) =>
    isDocumentSubType<HitLocationItem>(item, ItemTypeEnum.HitLocation),
  ) as HitLocationItem[];
  const likely = getWeaponHitLocations(hitLocations, weapon);
  const others = hitLocations.filter((location) => !likely.includes(location));

  const optionGroup = (label: string, locations: HitLocationItem[]) => {
    const options = locations.map(
      (location) =>
        `<option value="${location.id}">${foundry.utils.escapeHTML(location.name ?? "")}</option>`,
    );
    return options.length
      ? `<optgroup label="${foundry.utils.escapeHTML(localize(label))}">${options.join("")}</optgroup>`
      : "";
  };
  const placeholders = {
    damage: damage.toString(),
    weaponName: foundry.utils.escapeHTML(weapon?.name ?? ""),
  };
  const explanation = weapon?.system.isNatural
    ? localize("RQG.ChatMessage.Combat.ParryHitLocation.NaturalWeapon", placeholders)
    : localize("RQG.ChatMessage.Combat.ParryHitLocation.PastParry", placeholders);
  const hitLocationId = await foundry.applications.api.DialogV2.prompt({
    window: {
      title: localize("RQG.ChatMessage.Combat.ParryHitLocation.Title", {
        actorName: actor.name ?? "",
      }),
    },
    position: { width: 350 },
    content: `<p>${explanation}</p><select name="hitLocationId">${optionGroup("RQG.ChatMessage.Combat.ParryHitLocation.Likely", likely)}${optionGroup("RQG.ChatMessage.Combat.ParryHitLocation.Other", others)}</select>`,
    ok: {
      label: "RQG.ChatMessage.Combat.ApplyActorDamage",
      callback: (_event: Event, button: HTMLButtonElement) =>
        (button.form?.elements.namedItem("hitLocationId") as HTMLSelectElement | null)?.value,
    },
    rejectClose: false,
  });
  return hitLocations.find((location) => location.id === hitLocationId);
}
