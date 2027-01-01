import { expect, test, type Page } from "@playwright/test";

import { loginToConfiguredWorld } from "./utils/foundrySession";

const names = { caster: "E2E spell caster", spirit: "E2E spirit magic", rune: "E2E Rune magic" };

async function removeTestDocuments(page: Page): Promise<void> {
  await page.evaluate(async (names) => {
    const g = game as any;
    const actor = g.actors.getName(names.caster);
    const messages = g.messages.filter((m: any) => m.speaker?.actor === actor?.id && actor);
    await (ChatMessage as any).deleteDocuments(messages.map((m: any) => m.id));
    await actor?.delete();
  }, names);
}

/** A caster with a cult, a Rune and a spell of each magic, whose every roll is a 50. */
async function createCaster(page: Page): Promise<void> {
  await page.evaluate(async (names) => {
    CONFIG.Dice.randomUniform = () => 0.5;
    const rqid = (id: string) => ({ rqg: { documentRqidFlags: { id, lang: "en", priority: 0 } } });
    const link = { rqid: "i.rune.e2e-rune", name: "E2E Rune" };
    const actor = await (Actor as any).create({
      name: names.caster,
      type: "character",
      // An unlinked new actor rolls its characteristics, in its own time
      prototypeToken: { actorLink: true },
    });
    await actor.update({ "system.characteristics.power.value": 15 });
    await actor.update({ "system.attributes.magicPoints.value": 15 });
    const [cult] = await actor.createEmbeddedDocuments("Item", [
      {
        name: "E2E cult",
        type: "cult",
        system: { runePoints: { value: 3, max: 3 }, runeRqidLinks: [link] },
        flags: rqid("i.cult.e2e-cult"),
      },
      { name: "E2E Rune", type: "rune", system: { chance: 80 }, flags: rqid(link.rqid) },
      { name: names.spirit, type: "spiritMagic", system: { points: 3, isVariable: true } },
    ]);
    await actor.createEmbeddedDocuments("Item", [
      {
        name: names.rune,
        type: "runeMagic",
        system: { points: 1, isStackable: true, cultId: cult.id, runeRqidLinks: [link] },
      },
    ]);
  }, names);
}

const points = (page: Page) =>
  page.evaluate((name) => {
    const actor = (game as any).actors.getName(name);
    const cult = actor.items.find((i: any) => i.type === "cult");
    const cards = (game as any).messages.filter(
      (m: any) => m.speaker?.actor === actor.id && m.type === "spellCast",
    );
    return {
      magic: actor.system.attributes.magicPoints.value,
      rune: cult.system.runePoints.value,
      cards: cards.length,
      experience: !!actor.items.find((i: any) => i.type === "rune").system.hasExperience,
    };
  }, names.caster);

const cast = (page: Page, spell: string, options: Record<string, unknown>) =>
  page.evaluate(
    async ({ caster, spell, options }) => {
      const roll = await (game as any).actors.getName(caster).items.getName(spell).cast(options);
      return roll ? { total: roll.total, successLevel: roll.successLevel } : null;
    },
    { caster: names.caster, spell, options },
  );

test("both magics cast, with and without the dialog", async ({ page, baseURL }) => {
  test.slow();
  await loginToConfiguredWorld(page, baseURL);
  await removeTestDocuments(page);

  try {
    await createCaster(page);
    expect(await points(page)).toEqual({ magic: 15, rune: 3, cards: 0, experience: false });

    // Without the dialog: spirit magic costs its level and boost, Rune magic only the boost
    const now = { skipDialog: true, magicPointBoost: 1 };
    const success = { total: expect.any(Number), successLevel: 2 };
    expect(await cast(page, names.spirit, { ...now, levelUsed: 2 })).toEqual(success);
    await expect.poll(() => points(page)).toMatchObject({ magic: 12, rune: 3, cards: 1 });
    expect(await cast(page, names.rune, now)).toEqual(success);
    await expect
      .poll(() => points(page))
      .toEqual({ magic: 11, rune: 2, cards: 2, experience: true });

    // More magic points than the caster has
    expect(await cast(page, names.spirit, { skipDialog: true, magicPointBoost: 20 })).toBeNull();
    expect(await points(page)).toMatchObject({ magic: 11, cards: 2 });

    // With the dialog, from the options it starts with
    for (const [spell, expected] of [
      [names.spirit, { magic: 8, rune: 2, cards: 3 }],
      [names.rune, { magic: 7, rune: 1, cards: 4 }],
    ] as const) {
      const levelUsed = spell === names.spirit ? 2 : 1;
      expect(await cast(page, spell, { levelUsed, magicPointBoost: 1 })).toBeNull();
      const dialog = page.locator("form.roll-dialog");
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText(spell);
      await dialog.locator("button[data-ability-roll]").click();
      await expect.poll(() => points(page)).toMatchObject(expected);
      await expect(dialog).toHaveCount(0);
    }
  } finally {
    await removeTestDocuments(page);
  }
});
