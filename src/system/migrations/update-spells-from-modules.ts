import { ItemTypeEnum } from "@item-model/item-types.ts";
import type { RqgItem } from "@items/rqg-item.ts";
import { systemId } from "../config";
import { RqgLogger } from "../logging/rqg-logger";
import { localize } from "../util";
import { runWorldMigrations } from "./migrate-world";
import { resyncSpellFieldsFromCompendium } from "./migrations-item/resync-spell-fields-from-compendium";

const logger = new RqgLogger("Migration");
const spellTypes: string[] = [ItemTypeEnum.SpiritMagic, ItemTypeEnum.RuneMagic];

/** Version by id of each active module that has spells in a compendium. */
function getSpellModuleVersions(): Record<string, string> {
  const versions: Record<string, string> = {};
  for (const pack of game.packs ?? []) {
    const { packageType, packageName, type } = pack.metadata;
    if (packageType !== "module" || type !== "Item" || packageName in versions) {
      continue;
    }
    const entries = [...pack.index.values()] as { type?: string }[];
    if (entries.some((entry) => spellTypes.includes(entry.type ?? ""))) {
      versions[packageName] = game.modules?.get(packageName)?.version ?? "";
    }
  }
  return versions;
}

/**
 * Fill in what the world's spells lack when a module with spells is new or has another version.
 * The world migration does the same, but only runs for a new system version, and finds nothing
 * when the module is updated after the system.
 */
export async function updateSpellsFromModules(): Promise<void> {
  if (
    !game.users?.activeGM?.isSelf ||
    game.settings?.get(systemId, "worldMigrationVersion") !== game.system?.version
  ) {
    return;
  }
  const seenVersions = game.settings.get(systemId, "spellModuleVersions") ?? {};
  const versions = getSpellModuleVersions();
  if (Object.entries(versions).every(([id, version]) => seenVersions[id] === version)) {
    return;
  }

  let updatedCount = 0;
  const updateSpell = async (item: RqgItem): Promise<Item.UpdateData> => {
    const update = await resyncSpellFieldsFromCompendium(item);
    if (!foundry.utils.isEmpty(update)) {
      updatedCount++;
    }
    return update;
  };

  const progress = ui.notifications?.info("", { permanent: true, console: false, progress: true });
  try {
    const { errorCount } = await runWorldMigrations({
      items: [updateSpell],
      actors: [],
      activeEffects: [],
      scope: "world",
      notification: progress,
    });
    if (errorCount > 0) {
      ui.notifications?.warn(localize("RQG.Migration.spellsUpdateFailed"), { console: false });
      return;
    }
    await game.settings.set(systemId, "spellModuleVersions", { ...seenVersions, ...versions });
    if (updatedCount > 0) {
      ui.notifications?.info(
        localize("RQG.Migration.spellsUpdated", { count: updatedCount.toString() }),
        { console: false },
      );
    }
  } catch (err: unknown) {
    logger.warn(`Could not update spells from modules: ${String(err)}`, { notify: false });
    ui.notifications?.warn(localize("RQG.Migration.spellsUpdateFailed"), { console: false });
  } finally {
    progress?.remove();
  }
}
