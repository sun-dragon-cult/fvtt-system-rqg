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
    // A new actor rolls its characteristics and sets its hit points last
    for (let i = 0; i < 50 && !actor.system.attributes.hitPoints.value; i++) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    // A damage bonus of 1d4
    const characteristics = { strength: { value: 16 }, size: { value: 16 } };
    await actor.update({ system: { characteristics } });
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
              damage: "1d4+db/2",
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
  test.setTimeout(120000);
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

test("a critical throw maximises the weapon damage and rolls half the damage bonus", async ({
  page,
  baseURL,
}) => {
  test.setTimeout(120000);
  await loginToConfiguredWorld(page, baseURL);
  await removeTestDocuments(page);
  try {
    // Every die rolls 1, so the attack is a critical
    await page.evaluate(() => {
      (CONFIG as any).Dice.randomUniform = () => 0.9999;
    });
    await createThrower(page);
    await page
      .locator("button[name='combatManeuverRoll']")
      .evaluate((button: HTMLElement) => button.click());

    const cardId = () =>
      page.evaluate((name) => {
        const g = game as any;
        const actor = g.actors.getName(name);
        return g.messages.contents.findLast(
          (m: any) => m.system?.attackingTokenOrActorUuid === actor.uuid,
        )?.id as string | undefined;
      }, actorName);
    await expect.poll(cardId).toBeTruthy();
    const thrownId = (await cardId())!;

    // The same throw as the real missile, one of Multimissile's magic ones, and a Firearrow
    const formulas: string[] = [];
    const outcomes: string[] = [];
    for (const variant of [
      {},
      { attackIsMagicMissile: true },
      { attackDamageOverride: "3d6", attackProjectileDamage: "" },
    ]) {
      const id = await page.evaluate(
        async ({ name, id, variant }) => {
          const g = game as any;
          const actor = g.actors.getName(name);
          const data = g.messages.get(id).toObject();
          delete data._id;
          Object.assign(data.system, variant);
          data.system.defendingTokenOrActorUuid = actor.uuid;
          return (await (ChatMessage as any).create(data)).id as string;
        },
        { name: actorName, id: thrownId, variant },
      );
      const defend = page.locator(`#chat [data-message-id="${id}"] [data-defence]`);
      await defend.evaluate((button: HTMLElement) => button.click());
      await page.locator("select[name='defence']").selectOption("ignore");
      await page.locator("button[data-defend]").evaluate((button: HTMLElement) => button.click());
      const damage = () =>
        page.evaluate((id) => {
          const roll = (game as any).messages.get(id).system.damageRoll;
          return (typeof roll === "string" ? JSON.parse(roll) : roll)?.formula ?? "";
        }, id);
      await expect.poll(damage).not.toBe("");
      formulas.push(((await damage()) as string).replace(/\[[^\]]*\]/g, ""));
      outcomes.push(
        await page.evaluate((id) => (game as any).messages.get(id).system.outcomeDescription, id),
      );
      await expect(page.locator("button[data-defend]")).toHaveCount(0);
    }
    expect(formulas).toEqual(["4 + 4 + 1d2 + 3", "4 + 3", "3d6 + 1d2"]);
    expect(outcomes[0]).toContain("max special damage");
    expect(outcomes[1]).toContain("max normal damage");
    expect(outcomes[2]).toContain("inflicts normal damage");
  } finally {
    await removeTestDocuments(page);
  }
});
