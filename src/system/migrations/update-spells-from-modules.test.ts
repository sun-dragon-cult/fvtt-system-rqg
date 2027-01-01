import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { updateSpellsFromModules } from "./update-spells-from-modules";
import { runWorldMigrations } from "./migrate-world";
import { resyncSpellFieldsFromCompendium } from "./migrations-item/resync-spell-fields-from-compendium";

vi.mock("./migrate-world", () => ({ runWorldMigrations: vi.fn() }));
vi.mock("./migrations-item/resync-spell-fields-from-compendium", () => ({
  resyncSpellFieldsFromCompendium: vi.fn(),
}));

const g = game as any;
const original = { ...g };
const originalNotifications = (ui as any).notifications;
let settings: Record<string, any>;
let isActiveGm: boolean;

const pack = (packageName: string, itemType: string, packageType = "module") => ({
  metadata: { packageType, packageName, type: "Item" },
  index: new Map([["x", { type: itemType }]]),
});

describe("updateSpellsFromModules", () => {
  beforeEach(() => {
    settings = { worldMigrationVersion: "6.2.0", spellModuleVersions: {} };
    isActiveGm = true;
    Object.assign(g, {
      system: { version: "6.2.0" },
      users: { activeGM: { isSelf: true } },
      settings: {
        get: (_scope: string, key: string) => settings[key],
        set: vi.fn(async (_scope: string, key: string, value: unknown) => {
          settings[key] = value;
        }),
      },
      packs: [
        pack("wiki-en-rqg", "runeMagic"),
        pack("gear-module", "gear"),
        pack("world", "runeMagic", "world"),
      ],
      modules: new Map([
        ["wiki-en-rqg", { version: "2.1.0" }],
        ["gear-module", { version: "1.0.0" }],
      ]),
    });
    Object.defineProperty(g.users.activeGM, "isSelf", { get: () => isActiveGm });
    (ui as any).notifications = { info: vi.fn(() => ({ remove: vi.fn() })), warn: vi.fn() };
    vi.mocked(resyncSpellFieldsFromCompendium).mockResolvedValue({ img: "new.svg" });
    vi.mocked(runWorldMigrations).mockImplementation(async (run) => {
      await run.items[0]!({} as any);
      return { errorCount: 0 } as any;
    });
  });
  afterEach(() => {
    Object.assign(g, original);
    (ui as any).notifications = originalNotifications;
    vi.clearAllMocks();
  });

  it("updates the world once per module version, and remembers only modules with spells", async () => {
    await updateSpellsFromModules();
    await updateSpellsFromModules();
    expect(runWorldMigrations).toHaveBeenCalledTimes(1);
    expect(settings["spellModuleVersions"]).toEqual({ "wiki-en-rqg": "2.1.0" });

    g.modules.get("wiki-en-rqg").version = "2.2.0";
    await updateSpellsFromModules();
    expect(runWorldMigrations).toHaveBeenCalledTimes(2);
  });

  it("does nothing for other users, or before the world is migrated", async () => {
    isActiveGm = false;
    await updateSpellsFromModules();
    isActiveGm = true;
    settings["worldMigrationVersion"] = "6.1.0";
    await updateSpellsFromModules();
    expect(runWorldMigrations).not.toHaveBeenCalled();
  });

  it("tries again next time after an error", async () => {
    vi.mocked(runWorldMigrations).mockResolvedValue({ errorCount: 1 } as any);
    await updateSpellsFromModules();
    expect(settings["spellModuleVersions"]).toEqual({});
    expect(ui.notifications!.warn).toHaveBeenCalledTimes(1);

    vi.mocked(runWorldMigrations).mockRejectedValue(new Error("no"));
    await updateSpellsFromModules();
    expect(settings["spellModuleVersions"]).toEqual({});
  });

  it("says nothing when no spell changed", async () => {
    vi.mocked(resyncSpellFieldsFromCompendium).mockResolvedValue({});
    await updateSpellsFromModules();
    // Only the progress bar
    expect(ui.notifications!.info).toHaveBeenCalledTimes(1);
  });
});
