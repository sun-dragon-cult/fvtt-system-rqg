import { describe, expect, it } from "vitest";
import type { RqgItem } from "@items/rqg-item.ts";
import { correctSpellValues } from "./correct-spell-values";

const runeMagic = (slug: string, system: Record<string, unknown>) =>
  ({
    type: "runeMagic",
    system,
    flags: { rqg: { documentRqidFlags: { id: `i.rune-magic.${slug}`, lang: "en" } } },
  }) as unknown as RqgItem;

describe("correctSpellValues", () => {
  it("lowers Fear from 2 Rune points to 1", async () => {
    expect(await correctSpellValues(runeMagic("fear", { points: 2 }))).toEqual({
      system: { points: 1 },
    });
  });

  it("makes Inviolable stackable", async () => {
    expect(await correctSpellValues(runeMagic("inviolable", { isStackable: false }))).toEqual({
      system: { isStackable: true },
    });
  });

  it("leaves corrected spells, a GM's own value and other spells alone", async () => {
    expect(await correctSpellValues(runeMagic("fear", { points: 1 }))).toEqual({});
    expect(await correctSpellValues(runeMagic("fear", { points: 3 }))).toEqual({});
    expect(await correctSpellValues(runeMagic("inviolable", { isStackable: true }))).toEqual({});
    expect(
      await correctSpellValues(runeMagic("shield", { points: 2, isStackable: false })),
    ).toEqual({});
  });
});
