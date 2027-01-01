import { expect, test, type Page } from "@playwright/test";

import { loginToConfiguredWorld } from "./utils/foundrySession";

const spellRqid = "i.spirit-magic.e2e-about";
const descriptionRqid = "je..e2e-about";
const names = { scene: "E2E about", actor: "E2E about caster", journal: "E2E about description" };
const note = "Not automated: the GM decides";

async function removeTestDocuments(page: Page): Promise<void> {
  await page.evaluate(
    async ({ names, spellRqid }) => {
      const g = game as any;
      const scene = g.scenes.getName(names.scene);
      await g.combats.find((c: any) => scene && c.scene?.id === scene.id)?.delete();
      await scene?.delete();
      await g.actors.getName(names.actor)?.delete();
      await g.journal.getName(names.journal)?.delete();
      const messages = g.messages.filter((m: any) => m.system?.spellRqid === spellRqid);
      await (ChatMessage as any).deleteDocuments(messages.map((m: any) => m.id));
    },
    { names, spellRqid },
  );
}

/** A caster in combat with a spell, its description, its effect on them and a card of its cast. */
async function createTestDocuments(page: Page) {
  return page.evaluate(
    async ({ names, spellRqid, descriptionRqid, note }) => {
      const rqidFlags = (id: string) => ({
        rqg: { documentRqidFlags: { id, lang: "en", priority: 0 } },
      });
      await (JournalEntry as any).create({
        name: names.journal,
        flags: rqidFlags(descriptionRqid),
      });
      const actor = await (Actor as any).create({ name: names.actor, type: "character" });
      const [spell] = await actor.createEmbeddedDocuments("Item", [
        {
          name: "E2E About",
          type: "spiritMagic",
          system: {
            points: 2,
            isVariable: true,
            descriptionRqidLink: { rqid: descriptionRqid, name: "E2E About" },
          },
          flags: rqidFlags(spellRqid),
        },
      ]);
      await actor.createEmbeddedDocuments("ActiveEffect", [
        {
          name: "E2E About (2)",
          img: "icons/svg/aura.svg",
          description: note,
          showIcon: (CONST as any).ACTIVE_EFFECT_SHOW_ICON.ALWAYS,
          duration: { value: 2, units: "minutes" },
          system: { spell: { spellRqid, spellName: "E2E About", level: 2 } },
        },
      ]);

      const scene = await (Scene as any).create({ name: names.scene, width: 2000, height: 2000 });
      await scene.view();
      const [token] = await scene.createEmbeddedDocuments("Token", [
        { name: actor.name, actorId: actor.id, actorLink: true, x: 500, y: 500 },
      ]);
      const combat = await (Combat as any).create({ scene: scene.id });
      await combat.createEmbeddedDocuments("Combatant", [
        { tokenId: token.id, sceneId: scene.id, actorId: actor.id },
      ]);

      const message = await (ChatMessage as any).create({
        type: "spellCast",
        content: `<div class="rqg chat-card"><div><span data-cast-roll-html></span></div><div data-spell-cast-targets></div></div>`,
        flavor: `<span class="roll-action">${spell.name}</span><br>`,
        speaker: { actor: actor.id },
        system: {
          spellUuid: spell.uuid,
          spellRqid: spellRqid,
          caster: { actorUuid: actor.uuid, tokenUuid: token.uuid },
          casterPower: 12,
          castSuccessLevel: 2,
          resistedBy: "none",
          castRollMode: "public",
          castOptions: { levelUsed: 2, magicPointBoost: 0 },
          areaRoll: null,
          targets: [],
        },
      });
      return {
        actorId: actor.id as string,
        spellId: spell.id as string,
        messageId: message.id as string,
        combatId: combat.id as string,
      };
    },
    { names, spellRqid, descriptionRqid, note },
  );
}

test("a spell is explained when casting it, on its card and in the combat tracker", async ({
  page,
  baseURL,
}) => {
  test.slow();
  await loginToConfiguredWorld(page, baseURL);
  await page.evaluate(() => (ui as any).menu?.close());
  await removeTestDocuments(page);

  try {
    const ids = await createTestDocuments(page);

    // The chat card: closed at first, and still open after a redraw
    await page.evaluate(() => {
      (ui as any).sidebar.expand();
      (ui as any).sidebar.changeTab("chat", "primary");
    });
    const cardAbout = page.locator(`#chat [data-message-id="${ids.messageId}"] .spell-about`);
    await expect(cardAbout).toBeVisible();
    await expect(cardAbout).not.toHaveAttribute("open");
    await cardAbout.getByText("E2E About", { exact: true }).click();
    await expect(cardAbout.locator("a.content-link")).toBeVisible();
    await expect(cardAbout.getByText("Range:")).toBeVisible();
    await cardAbout.evaluate((element) => ((element as any).beforeRedraw = true));
    await page.evaluate((id) => {
      const g = game as any;
      return g.messages.get(id).update({ "system.castOptions.magicPointBoost": 1 });
    }, ids.messageId);
    await expect.poll(() => cardAbout.evaluate((e) => !!(e as any).beforeRedraw)).toBe(false);
    await expect(cardAbout.locator("a.content-link")).toBeVisible();

    // The cast dialog: as wide as before, and still open when a change redraws it
    await page.evaluate(({ actorId, spellId }) => {
      void (game as any).actors.get(actorId).items.get(spellId).system.cast();
    }, ids);
    const dialog = page.locator(".spirit-magic-roll-dialog");
    const dialogAbout = dialog.locator(".spell-about");
    const spellName = dialog.getByRole("button", { name: "E2E About" });
    await expect(spellName).toHaveAttribute("aria-expanded", "false");
    await expect(dialogAbout).toBeHidden();
    const closedWidth = (await dialog.boundingBox())!.width;
    await spellName.click();
    await expect(dialogAbout.locator("a.content-link")).toBeVisible();
    await expect(dialogAbout.getByText("Range:")).toBeVisible();
    expect((await dialog.boundingBox())!.width).toBeCloseTo(closedWidth, 0);
    const level = dialog.locator("input[name=levelUsed]");
    await level.fill("1");
    await level.press("Tab");
    await expect(spellName).toHaveAttribute("aria-expanded", "true");

    // Clicking the name straight from an edited field isn't lost to a redraw, however slow the click
    await level.fill("2");
    await spellName.click({ delay: 300 });
    await expect(spellName).toHaveAttribute("aria-expanded", "false");
    await spellName.click();
    await expect(dialog.locator(".spell-about")).toHaveCount(1);
    await expect(spellName).toHaveAttribute("aria-expanded", "true");
    await expect(dialogAbout.locator("a.content-link")).toBeVisible();

    // The combat tracker: details for the token's owners, only the name for others
    const tooltip = () =>
      page.evaluate(async (combatId) => {
        const tracker = (ui as any).combat;
        tracker.viewed = (game as any).combats.get(combatId);
        await tracker.render({ force: true });
        const effects = tracker.element.querySelector(".token-effects");
        effects?.dispatchEvent(new PointerEvent("pointerenter"));
        return effects?.dataset.tooltipHtml ?? "";
      }, ids.combatId);
    await expect.poll(tooltip).toContain(note);

    // Hovering again tells the time left now, without a redraw
    const hoveredAgain = await page.evaluate((actorId) => {
      const effect = (game as any).actors.get(actorId).effects.contents[0];
      const label = effect.duration.label;
      effect.duration.label = "7 seconds";
      try {
        const effects = (ui as any).combat.element.querySelector(".token-effects");
        effects.dispatchEvent(new PointerEvent("pointerenter"));
        return effects.dataset.tooltipHtml as string;
      } finally {
        effect.duration.label = label;
      }
    }, ids.actorId);
    expect(hoveredAgain).toContain("7 seconds");
    expect(hoveredAgain.split(note)).toHaveLength(2);
    await page.evaluate((id) => {
      const actor = (game as any).actors.get(id);
      Object.defineProperty(actor, "isOwner", { get: () => false, configurable: true });
    }, ids.actorId);
    const othersTooltip = await tooltip();
    expect(othersTooltip).toContain("E2E About (2)");
    expect(othersTooltip).not.toContain(note);

    // The card of an NPC's cast explains the spell to the GM, a player character's to everyone
    const explainedToPlayer = (hasPlayerOwner: boolean) =>
      page.evaluate(
        async ({ actorId, messageId, hasPlayerOwner }) => {
          const g = game as any;
          const actor = g.actors.get(actorId);
          Object.defineProperty(actor, "hasPlayerOwner", {
            get: () => hasPlayerOwner,
            configurable: true,
          });
          Object.defineProperty(g.user, "isGM", { get: () => false, configurable: true });
          try {
            const html = await g.messages.get(messageId).renderHTML();
            return {
              name: html.querySelector(".flavor-text")?.textContent.trim(),
              explained: !!html.querySelector(".spell-about"),
            };
          } finally {
            delete g.user.isGM;
          }
        },
        { ...ids, hasPlayerOwner },
      );
    expect(await explainedToPlayer(false)).toEqual({ name: "E2E About", explained: false });
    expect(await explainedToPlayer(true)).toEqual({ name: "E2E About", explained: true });
  } finally {
    await removeTestDocuments(page);
  }
});
