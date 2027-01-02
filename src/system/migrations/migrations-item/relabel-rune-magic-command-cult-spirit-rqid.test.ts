import { describe, expect, it } from "vitest";
import type { RqgItem } from "@items/rqg-item.ts";
import { relabelRuneMagicCommandCultSpiritRqid } from "./relabel-rune-magic-command-cult-spirit-rqid";

function cultWithCommonRuneMagic(...rqids: string[]): RqgItem {
  return {
    type: "cult",
    name: "Orlanth",
    system: { commonRuneMagicRqidLinks: rqids.map((rqid) => ({ rqid })) },
  } as unknown as RqgItem;
}

describe("relabelRuneMagicCommandCultSpiritRqid", () => {
  it("replaces a cult's link with a plain object, which is all Foundry reads in an update", async () => {
    const cult = cultWithCommonRuneMagic(
      "i.rune-magic.command-cult-spirit-elemental",
      "i.rune-magic.extension",
    );

    const update = (await relabelRuneMagicCommandCultSpiritRqid(cult)) as any;

    expect(update.system.commonRuneMagicRqidLinks).toStrictEqual([
      { rqid: "i.rune-magic.command-cult-spirit" },
      { rqid: "i.rune-magic.extension" },
    ]);
  });

  it("leaves a cult without the old link alone", async () => {
    const cult = cultWithCommonRuneMagic("i.rune-magic.command-cult-spirit");

    expect(await relabelRuneMagicCommandCultSpiritRqid(cult)).toEqual({});
  });
});
