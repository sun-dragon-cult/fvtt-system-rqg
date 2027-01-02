import type { RqgActor } from "@actors/rqg-actor.ts";
import type { HitLocationItem } from "@item-model/hit-location-data-model.ts";
import { HitLocationTypesEnum } from "@item-model/hit-location-enums.ts";
import { ItemTypeEnum } from "@item-model/item-types.ts";
import { systemId } from "../../system/config";
import { isDocumentSubType, localize } from "../../system/util";

const { Abdomen, Chest, Head, Limb } = HitLocationTypesEnum;

function areAdjacent(a: HitLocationItem, b: HitLocationItem): boolean {
  const isConnected = (from: HitLocationItem, to: HitLocationItem) => {
    const rqid = to.flags?.[systemId]?.documentRqidFlags?.id;
    return !!rqid && from.system.connectedTo === rqid;
  };
  const types = [a.system.hitLocationType, b.system.hitLocationType];
  return (
    a !== b &&
    (isConnected(a, b) ||
      isConnected(b, a) ||
      (types.includes(Chest) && (types.includes(Abdomen) || types.includes(Head))))
  );
}

/**
 * The locations next to `rolled`, likeliest first: after a parry that is "likely the arm"
 * (Core p.198), here the limbs connected to the chest.
 */
export function getAdjacentHitLocations(
  hitLocations: HitLocationItem[],
  rolled: HitLocationItem,
): HitLocationItem[] {
  const adjacent = hitLocations.filter((location) => areAdjacent(location, rolled));
  const isLimb = (location: HitLocationItem) => location.system.hitLocationType === Limb;
  return [...adjacent.filter(isLimb), ...adjacent.filter((location) => !isLimb(location))];
}

/** Ask where the damage that got past a parry goes. Undefined when the dialog is closed. */
export async function chooseAdjacentHitLocation(
  actor: RqgActor,
  rolled: HitLocationItem,
  damage: number,
): Promise<HitLocationItem | undefined> {
  const hitLocations = actor.items.filter((item) =>
    isDocumentSubType<HitLocationItem>(item, ItemTypeEnum.HitLocation),
  ) as HitLocationItem[];
  const adjacent = getAdjacentHitLocations(hitLocations, rolled);
  const others = hitLocations.filter((location) => !adjacent.includes(location));

  const optionGroup = (label: string, locations: HitLocationItem[]) => {
    const options = locations.map(
      (location) =>
        `<option value="${location.id}">${foundry.utils.escapeHTML(location.name ?? "")}</option>`,
    );
    return options.length
      ? `<optgroup label="${foundry.utils.escapeHTML(localize(label))}">${options.join("")}</optgroup>`
      : "";
  };
  const explanation = localize("RQG.ChatMessage.Combat.AdjacentHitLocation.Explanation", {
    damage: damage.toString(),
    hitLocationName: foundry.utils.escapeHTML(rolled.name ?? ""),
  });
  const hitLocationId = await foundry.applications.api.DialogV2.prompt({
    window: {
      title: localize("RQG.ChatMessage.Combat.AdjacentHitLocation.Title", {
        actorName: actor.name ?? "",
      }),
    },
    position: { width: 350 },
    content: `<p>${explanation}</p><select name="hitLocationId">${optionGroup("RQG.ChatMessage.Combat.AdjacentHitLocation.Adjacent", adjacent)}${optionGroup("RQG.ChatMessage.Combat.AdjacentHitLocation.Other", others)}</select>`,
    ok: {
      label: "RQG.ChatMessage.Combat.ApplyActorDamage",
      callback: (_event: Event, button: HTMLButtonElement) =>
        (button.form?.elements.namedItem("hitLocationId") as HTMLSelectElement | null)?.value,
    },
    rejectClose: false,
  });
  return hitLocations.find((location) => location.id === hitLocationId);
}
