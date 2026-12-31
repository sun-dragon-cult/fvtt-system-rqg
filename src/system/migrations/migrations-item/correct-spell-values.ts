import { ItemTypeEnum } from "@item-model/item-types.ts";
import type { RuneMagicItem } from "@item-model/rune-magic-data-model.ts";
import type { RqgItem } from "@items/rqg-item.ts";
import { isDocumentSubType } from "../../util.ts";

/** Correct two spells that the wiki modules before 2.1.0 had wrong, where the old value is left. */
export async function correctSpellValues(itemData: RqgItem): Promise<Item.UpdateData> {
  if (!isDocumentSubType<RuneMagicItem>(itemData, ItemTypeEnum.RuneMagic)) {
    return {};
  }
  const rqid = itemData.flags?.rqg?.documentRqidFlags?.id;
  if (rqid === "i.rune-magic.fear" && itemData.system.points === 2) {
    return { system: { points: 1 } };
  }
  if (rqid === "i.rune-magic.inviolable" && !itemData.system.isStackable) {
    return { system: { isStackable: true } };
  }
  return {};
}
