import { expect, test, type Page } from "@playwright/test";

import { loginToConfiguredWorld } from "./utils/foundrySession";

const actorName = "E2E spelled dagger thrower";

async function removeTestDocuments(page: Page): Promise<void> {
  await page.evaluate(async (name) => {
    const g = game as any;
    const actor = g.actors.getName(name);
    if (!actor) {
      return;
    }
    const messages = g.messages.filter(
      (m: any) => m.system?.attackingTokenOrActorUuid === actor.uuid,
    );
    for (const message of messages) {
      await message.delete();
    }
    await actor.delete();
  }, actorName);
}

/** An actor with a dagger to throw, with Speedart's changes on it. */
async function createThrower(page: Page): Promise<void> {
  await page.evaluate(async (name) => {
    const actor = await (Actor as any).create({ name, type: "character" });
    const skillRqid = "i.skill.thrown-e2e-dagger";
    await actor.createEmbeddedDocuments("Item", [
      {
        name: "Thrown E2E dagger",
        type: "skill",
        system: { baseChance: 90, category: "missileWeapons" },
        flags: { rqg: { documentRqidFlags: { id: skillRqid, lang: "en", priority: 0 } } },
      },
    ]);
    const maneuver = { name: "Throw", damageType: "impale", description: "" };
    const [dagger] = await actor.createEmbeddedDocuments("Item", [
      {
        name: "E2E dagger",
        type: "weapon",
        system: {
          isThrownWeapon: true,
          physicalItemType: "consumable",
          equippedStatus: "equipped",
          quantity: 2,
          defaultUsage: "missile",
          usage: {
            missile: {
              skillRqidLink: { rqid: skillRqid, name: "Thrown E2E dagger" },
              combatManeuvers: [maneuver],
              damage: "1d4",
            },
          },
        },
      },
    ]);
    await dagger.createEmbeddedDocuments("ActiveEffect", [
      {
        name: "E2E Speedart",
        type: "base",
        system: {
          changes: [
            { key: "@.:system.effect.add.missile.attack", type: "add", value: "15" },
            { key: "@.:system.effect.add.missile.magicDamage", type: "add", value: "3" },
          ],
        },
      },
    ]);
    await dagger.system.attack({ usage: "missile" });
  }, actorName);
}

test("a spell on a thrown weapon counts for the throw after it is spent", async ({
  page,
  baseURL,
}) => {
  test.setTimeout(60000);
  await loginToConfiguredWorld(page, baseURL);
  await removeTestDocuments(page);
  try {
    // Every d100 rolls 51, so the attack hits
    await page.evaluate(() => {
      (CONFIG as any).Dice.randomUniform = () => 0.5;
    });
    await createThrower(page);
    // Clicked in the DOM, since the game menu or a module's window can cover the dialogs
    await page
      .locator("button[name='combatManeuverRoll']")
      .evaluate((button: HTMLElement) => button.click());

    const attackCard = () =>
      page.evaluate((name) => {
        const g = game as any;
        const actor = g.actors.getName(name);
        const card = g.messages.contents.findLast(
          (m: any) => m.system?.attackingTokenOrActorUuid === actor.uuid,
        );
        return card
          ? {
              id: card.id as string,
              spellDamage: card.system.attackProjectileDamage as string,
              state: card.system.attackState as string,
              damage: JSON.stringify(card.system.damageRoll ?? ""),
            }
          : undefined;
      }, actorName);
    await expect.poll(async () => (await attackCard())?.spellDamage).toMatch(/^\+3\[/);

    // The spell is spent by the throw, and the defender takes the hit
    await page.evaluate(
      async ({ name, id }) => {
        const g = game as any;
        const actor = g.actors.getName(name);
        const dagger = actor.items.getName("E2E dagger");
        await dagger.deleteEmbeddedDocuments(
          "ActiveEffect",
          dagger.effects.map((e: any) => e.id),
        );
        const card = g.messages.get(id);
        await card.update({ system: { defendingTokenOrActorUuid: actor.uuid } });
      },
      { name: actorName, id: (await attackCard())!.id },
    );
    await page.evaluate(
      (id) => {
        document
          .querySelector<HTMLElement>(`#chat [data-message-id="${id}"] [data-defence]`)
          ?.click();
      },
      (await attackCard())!.id,
    );
    const defence = page.locator("select[name='defence']");
    await defence.selectOption("ignore");
    await page.locator("button[data-defend]").evaluate((button: HTMLElement) => button.click());

    await expect.poll(async () => (await attackCard())?.state).not.toBe("Attacked");
    // Only once, and still there although the dagger no longer has the spell
    expect((await attackCard())!.damage.match(/\+ ?3\[/g)).toHaveLength(1);
  } finally {
    await removeTestDocuments(page);
  }
});
