import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { resyncSpellFieldsFromCompendium } from "./resync-spell-fields-from-compendium";
import { Rqid } from "../../api/rqid-api";
import type { RqgItem } from "@items/rqg-item.ts";

const spell = (
  rqid: string | undefined,
  system: Record<string, unknown>,
  uuid = "Actor.a.Item.copy",
  type = "spiritMagic",
  lang = "en",
) =>
  ({
    uuid,
    type,
    system: {
      effectRqidLink: { rqid: "" },
      targetKind: "none",
      resistedBy: "none",
      ...system,
    },
    flags: rqid ? { rqg: { documentRqidFlags: { id: rqid, lang } } } : {},
  }) as unknown as RqgItem;

const compendium = (rqid: string, system: Record<string, unknown>, lang = "en") =>
  spell(
    rqid,
    system,
    `Compendium.wiki-${lang}-rqg.spirit-magic-spells.Item.x`,
    "spiritMagic",
    lang,
  );

function packsContain(...docs: RqgItem[]) {
  return vi
    .spyOn(Rqid, "fromRqidRegex")
    .mockImplementation(
      async (regex, _kind, lang) =>
        docs.filter(
          (d) =>
            regex!.test((d.flags as any).rqg.documentRqidFlags.id) &&
            (d.flags as any).rqg.documentRqidFlags.lang === lang,
        ) as any,
    );
}

describe("resyncSpellFieldsFromCompendium", () => {
  beforeAll(() => {
    (CONFIG as any).RQG = { ...(CONFIG as any).RQG, fallbackLanguage: "en" };
  });
  afterEach(() => vi.restoreAllMocks());

  it("fills an unset link, target kind and resistedBy from the compendium spell", async () => {
    const lookup = packsContain(
      compendium("i.spirit-magic.fill-all", {
        effectRqidLink: { rqid: "ae..fill-all" },
        targetKind: "weapon",
        resistedBy: "resistanceRoll",
      }),
    );

    expect(await resyncSpellFieldsFromCompendium(spell("i.spirit-magic.fill-all", {}))).toEqual({
      system: {
        effectRqidLink: { rqid: "ae..fill-all" },
        targetKind: "weapon",
        resistedBy: "resistanceRoll",
      },
    });
    expect(lookup).toHaveBeenCalledWith(expect.any(RegExp), "i", "en", {
      source: "packs",
      mode: "all",
    });
  });

  it("never overwrites what the copy already has", async () => {
    packsContain(
      compendium("i.spirit-magic.keep", {
        effectRqidLink: { rqid: "ae..keep" },
        targetKind: "weapon",
        resistedBy: "resistanceRoll",
      }),
    );
    const copy = spell("i.spirit-magic.keep", {
      effectRqidLink: { rqid: "ae..homebrew" },
      targetKind: "creature",
      resistedBy: "resistanceRollArea",
    });

    expect(await resyncSpellFieldsFromCompendium(copy)).toEqual({});
  });

  it("falls back to the English pack for fields its own language's pack lacks", async () => {
    packsContain(
      compendium("i.spirit-magic.swedish", { targetKind: "weapon" }, "sv"),
      compendium("i.spirit-magic.swedish", {
        effectRqidLink: { rqid: "ae..swedish" },
        targetKind: "creature",
      }),
    );
    const copy = spell("i.spirit-magic.swedish", {}, "Actor.a.Item.copy", "spiritMagic", "sv");

    expect(await resyncSpellFieldsFromCompendium(copy)).toEqual({
      system: {
        effectRqidLink: { rqid: "ae..swedish" },
        targetKind: "weapon",
      },
    });
  });

  it("looks past an old copy in a world compendium", async () => {
    const oldCopy = spell(
      "i.spirit-magic.old-copy",
      { targetKind: "creature" },
      "Compendium.world.old-characters.Item.x",
    );
    packsContain(
      oldCopy,
      compendium("i.spirit-magic.old-copy", {
        effectRqidLink: { rqid: "ae..old-copy" },
        targetKind: "weapon",
      }),
    );

    expect(await resyncSpellFieldsFromCompendium(spell("i.spirit-magic.old-copy", {}))).toEqual({
      system: { effectRqidLink: { rqid: "ae..old-copy" }, targetKind: "weapon" },
    });
  });

  it("lets a world compendium spell with a higher priority win, field by field", async () => {
    const homebrew = spell(
      "i.spirit-magic.homebrew",
      { targetKind: "creature" },
      "Compendium.world.homebrew.Item.x",
    );
    (homebrew.flags as any).rqg.documentRqidFlags.priority = 10;
    packsContain(
      compendium("i.spirit-magic.homebrew", {
        effectRqidLink: { rqid: "ae..homebrew" },
        targetKind: "weapon",
      }),
      homebrew,
    );

    expect(await resyncSpellFieldsFromCompendium(spell("i.spirit-magic.homebrew", {}))).toEqual({
      system: { effectRqidLink: { rqid: "ae..homebrew" }, targetKind: "creature" },
    });
  });

  it("marks a spell that gets through spell barriers when its compendium spell does", async () => {
    packsContain(
      compendium("i.spirit-magic.dispel-magic", {
        passesSpellBarriers: true,
      }),
    );
    const copy = spell("i.spirit-magic.dispel-magic", {});

    expect(await resyncSpellFieldsFromCompendium(copy)).toEqual({
      system: { passesSpellBarriers: true },
    });
  });

  it("copies nothing the compendium spell doesn't have either", async () => {
    packsContain(compendium("i.spirit-magic.unclassified", {}));

    expect(await resyncSpellFieldsFromCompendium(spell("i.spirit-magic.unclassified", {}))).toEqual(
      {},
    );
  });

  it("leaves spells without an rqid, other items, and the compendium spell itself alone", async () => {
    const source = compendium("i.spirit-magic.self", { targetKind: "weapon" });
    const lookup = packsContain(source);

    expect(await resyncSpellFieldsFromCompendium(spell(undefined, {}))).toEqual({});
    expect(
      await resyncSpellFieldsFromCompendium(spell("i.skill.jump", {}, "Actor.a.Item.s", "skill")),
    ).toEqual({});
    expect(await resyncSpellFieldsFromCompendium(source)).toEqual({});
    expect(lookup).toHaveBeenCalledTimes(1);
  });

  it("replaces a default spell icon with the compendium spell's own, and keeps a chosen one", async () => {
    const wikiIcon = "modules/wiki-en-rqg/icons/spells/bladesharp.svg";
    packsContain(Object.assign(compendium("i.spirit-magic.icon", {}), { img: wikiIcon }));
    const withIcon = (img: string) => Object.assign(spell("i.spirit-magic.icon", {}), { img: img });

    expect(
      await resyncSpellFieldsFromCompendium(
        withIcon("systems/rqg/assets/images/items/spirit-magic.svg"),
      ),
    ).toEqual({ img: wikiIcon });
    expect(await resyncSpellFieldsFromCompendium(withIcon("worlds/w/my-icon.webp"))).toEqual({});
  });

  it("doesn't copy the compendium spell's icon when that is a default one too", async () => {
    packsContain(
      Object.assign(compendium("i.spirit-magic.plain", {}), {
        img: "systems/rqg/assets/images/items/spirit-magic.svg",
      }),
    );

    expect(
      await resyncSpellFieldsFromCompendium(
        Object.assign(spell("i.spirit-magic.plain", {}), {
          img: "systems/rqg/assets/images/items/spirit-magic.svg",
        }),
      ),
    ).toEqual({});
  });
});
