import { ItemTypeEnum } from "@item-model/item-types.ts";
import { SpellResistedByEnum, SpellTargetKindEnum } from "../../../data-model/item-data/spell";
import { Rqid } from "../../api/rqid-api";
import { isValidRqidString } from "../../api/rqid-validation";
import { escapeRegex } from "../../util";
import type { RqgItem } from "@items/rqg-item.ts";
import {
  defaultItemIconsObject,
  getDefaultItemIconSettings,
} from "../../settings/default-item-icons";

type SpellSurveyFields = {
  effectRqidLink?: { rqid?: string } | null;
  targetKind?: string;
  resistedBy?: string;
  passesSpellBarriers?: boolean;
};

// One lookup per rqid and language, however many actors know the spell.
const compendiumSpells = new Map<string, Promise<RqgItem[]>>();

const rqidPriority = (item: RqgItem): number =>
  Number(item.flags?.rqg?.documentRqidFlags?.priority ?? 0);
const isInWorldCompendium = (item: RqgItem): boolean =>
  !!item.uuid?.startsWith("Compendium.world.");

let spellsLoaded: Promise<unknown> | undefined;

/** Fetch each compendium's spells in one request, as Rqid otherwise fetches them one by one. */
function loadCompendiumSpells(): Promise<unknown> {
  const spellTypes: string[] = [ItemTypeEnum.SpiritMagic, ItemTypeEnum.RuneMagic];
  spellsLoaded ??= Promise.all(
    [...(game.packs ?? [])]
      .filter((pack) => pack.metadata.type === "Item")
      .map((pack) => pack.getDocuments({ type__in: spellTypes } as object)),
  );
  return spellsLoaded;
}

/**
 * Every compendium spell with this rqid, best first. The world's own compendiums come after the
 * modules' at the same priority: they often hold old copies that lack the newer fields.
 */
function findCompendiumSpells(rqid: string, lang: string): Promise<RqgItem[]> {
  const key = `${lang}|${rqid}`;
  let spells = compendiumSpells.get(key);
  if (!spells) {
    const exactRqid = new RegExp(`^${escapeRegex(rqid)}$`);
    spells = loadCompendiumSpells()
      .then(() => Rqid.fromRqidRegex(exactRqid, "i", lang, { source: "packs", mode: "all" }))
      .then((docs) =>
        (docs as RqgItem[]).toSorted(
          (a, b) =>
            rqidPriority(b) - rqidPriority(a) ||
            Number(isInWorldCompendium(a)) - Number(isInWorldCompendium(b)),
        ),
      );
    compendiumSpells.set(key, spells);
  }
  return spells;
}

/** The icon a spell has when nobody chose one: the system's default, or the world's own default. */
function isDefaultSpellIcon(
  img: string | null | undefined,
  type: "spiritMagic" | "runeMagic",
): boolean {
  return !img || img === defaultItemIconsObject[type] || img === getDefaultItemIconSettings()[type];
}

/**
 * Fill a spell's effect link, survey fields, resistedBy, passesSpellBarriers and icon from the
 * compendium spells with the same rqid, each field from the first one that has it (#1086).
 * Only fills what is unset - an empty link, "none", false, or a default icon - so a GM's own
 * choice is never overwritten.
 */
export async function resyncSpellFieldsFromCompendium(itemData: RqgItem): Promise<Item.UpdateData> {
  if (itemData.type !== ItemTypeEnum.SpiritMagic && itemData.type !== ItemTypeEnum.RuneMagic) {
    return {};
  }
  const spellType = itemData.type as "spiritMagic" | "runeMagic";
  const rqidFlags = itemData.flags?.rqg?.documentRqidFlags;
  const system = itemData.system as SpellSurveyFields;
  const needsLink = !isValidRqidString(system.effectRqidLink?.rqid);
  const needsTargetKind = system.targetKind === SpellTargetKindEnum.None;
  const needsResistedBy = system.resistedBy === SpellResistedByEnum.None;
  const needsPassesSpellBarriers = !system.passesSpellBarriers;
  const needsImg = isDefaultSpellIcon(itemData.img, spellType);
  if (
    !rqidFlags?.id ||
    !(needsLink || needsTargetKind || needsResistedBy || needsPassesSpellBarriers || needsImg)
  ) {
    return {};
  }

  // The link and survey fields don't depend on language, so a pack in the spell's own language
  // that predates them falls back field by field to the fallback language's pack.
  const langs = [
    ...new Set([rqidFlags.lang ?? CONFIG.RQG.fallbackLanguage, CONFIG.RQG.fallbackLanguage]),
  ];
  const sourceItems = (
    await Promise.all(langs.map((lang) => findCompendiumSpells(rqidFlags.id!, lang)))
  )
    .flat()
    .filter((source) => source.uuid !== itemData.uuid);
  const sources = sourceItems.map((source) => source.system as SpellSurveyFields);
  const firstSet = (pick: (from: SpellSurveyFields) => string | undefined, unset: string) =>
    sources.map(pick).find((value) => !!value && value !== unset);

  const patch: Record<string, unknown> = {};
  if (needsLink) {
    const link = sources.map((from) => from.effectRqidLink).find((l) => isValidRqidString(l?.rqid));
    if (link) {
      patch["effectRqidLink"] = { rqid: link.rqid };
    }
  }
  const targetKind =
    needsTargetKind && firstSet((from) => from.targetKind, SpellTargetKindEnum.None);
  if (targetKind) {
    patch["targetKind"] = targetKind;
  }
  const resistedBy =
    needsResistedBy && firstSet((from) => from.resistedBy, SpellResistedByEnum.None);
  if (resistedBy) {
    patch["resistedBy"] = resistedBy;
  }
  if (needsPassesSpellBarriers && sources.some((from) => from.passesSpellBarriers === true)) {
    patch["passesSpellBarriers"] = true;
  }
  const img =
    needsImg &&
    sourceItems.map((source) => source.img).find((i) => !isDefaultSpellIcon(i, spellType));
  const update: Item.UpdateData = Object.keys(patch).length ? { system: patch } : {};
  return img ? { ...update, img: img } : update;
}
