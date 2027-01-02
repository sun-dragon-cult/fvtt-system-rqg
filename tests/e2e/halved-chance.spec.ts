import { expect, test, type Locator, type Page } from "@playwright/test";
import { loginToConfiguredWorld } from "./utils/foundrySession";

const actorName = "E2E halved fighter";

async function removeTestDocuments(page: Page): Promise<void> {
  await page.evaluate(async (name) => {
    const g = game as any;
    const actor = g.actors.getName(name);
    if (!actor) {
      return;
    }
    for (const message of g.messages.filter(
      (m: any) => m.system?.attackingTokenOrActorUuid === actor.uuid,
    )) {
      await message.delete();
    }
    await actor.delete();
  }, actorName);
}

/** Set a field the way a user does. The game menu or a module's window can cover the dialogs. */
async function setField(dialog: Locator, name: string, value: string | boolean): Promise<void> {
  await dialog.locator(`[name='${name}']`).evaluate((field: any, value) => {
    if (typeof value === "boolean") {
      field.checked = value;
    } else {
      field.value = value;
    }
    field.dispatchEvent(new Event("change", { bubbles: true }));
  }, value);
}

test("a halved attack and dodge are halved after the other modifiers", async ({
  page,
  baseURL,
}) => {
  test.setTimeout(120000);
  await loginToConfiguredWorld(page, baseURL);
  await removeTestDocuments(page);
  try {
    const skills = await page.evaluate(async (name) => {
      const skill = (skillName: string, id: string, category: string) => ({
        name: skillName,
        type: "skill",
        system: { baseChance: 40, gainedChance: 20, category },
        flags: { rqg: { documentRqidFlags: { id, lang: "en", priority: 0 } } },
      });
      const actor = await (Actor as any).create({
        name,
        type: "character",
        prototypeToken: { actorLink: true },
        items: [
          skill("E2E sword", "i.skill.e2e-sword", "meleeWeapons"),
          skill("Dodge", "i.skill.dodge", "agility"),
          {
            name: "E2E sword",
            type: "weapon",
            system: {
              equippedStatus: "equipped",
              defaultUsage: "oneHand",
              usage: {
                oneHand: {
                  skillRqidLink: { rqid: "i.skill.e2e-sword", name: "E2E sword" },
                  combatManeuvers: [{ name: "Slash", damageType: "slash", description: "" }],
                  damage: "1d8",
                },
              },
            },
          },
        ],
      });
      for (let i = 0; i < 50 && !actor.system.attributes.hitPoints.value; i++) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      const chance = (id: string) =>
        actor.items.find((i: any) => i.flags.rqg?.documentRqidFlags?.id === id).system.chance;
      await actor.items.find((i: any) => i.type === "weapon").system.attack({ usage: "oneHand" });
      return { sword: chance("i.skill.e2e-sword"), dodge: chance("i.skill.dodge") };
    }, actorName);

    const attackDialog = page.locator("form", {
      has: page.locator("button[name='combatManeuverRoll']"),
    });
    const attackShown = attackDialog.locator("[data-total-chance]");
    const attackChance = Math.ceil((skills.sword + 20) / 2);
    await setField(attackDialog, "augmentModifier", "20");
    await setField(attackDialog, "halved", true);
    await expect(attackShown).toHaveText(`${attackChance}%`);
    // Two halvings: a quarter of it, not nothing
    await setField(attackDialog, "proneAttacker", true);
    await expect(attackShown).toHaveText(`${Math.ceil(attackChance / 2)}%`);
    await page
      .locator("button[name='combatManeuverRoll']")
      .evaluate((button: HTMLElement) => button.click());

    const card = () =>
      page.evaluate((name) => {
        const g = game as any;
        const uuid = g.actors.getName(name).uuid;
        const message = g.messages.contents.findLast(
          (m: any) => m.system?.attackingTokenOrActorUuid === uuid,
        );
        const chance = (data: any) => {
          const options = (typeof data === "string" ? JSON.parse(data) : data)?.options;
          return options?.modifiers.reduce(
            (sum: number, m: any) => sum + Number(m.value),
            options.naturalSkill,
          ) as number | undefined;
        };
        return message
          ? {
              id: message.id as string,
              attack: chance(message.system.attackRoll),
              defence: chance(message.system.defenceRoll),
            }
          : undefined;
      }, actorName);
    await expect.poll(async () => (await card())?.attack).toBe(Math.ceil(attackChance / 2));

    const id = (await card())!.id;
    await page.evaluate(
      async ({ name, id }) => {
        const g = game as any;
        const defendingTokenOrActorUuid = g.actors.getName(name).uuid;
        await g.messages.get(id).update({ system: { defendingTokenOrActorUuid } });
      },
      { name: actorName, id },
    );
    await page
      .locator(`#chat [data-message-id="${id}"] [data-defence]`)
      .evaluate((button: HTMLElement) => button.click());
    const defenceDialog = page.locator("form", { has: page.locator("button[data-defend]") });
    const dodgeChance = Math.ceil((skills.dodge + 20) / 2);
    await setField(defenceDialog, "defence", "dodge");
    await setField(defenceDialog, "augmentModifier", "20");
    await setField(defenceDialog, "halved", true);
    await expect(defenceDialog.locator("[data-total-chance]")).toHaveText(`${dodgeChance}%`);
    await page.locator("button[data-defend]").evaluate((button: HTMLElement) => button.click());
    await expect.poll(async () => (await card())?.defence).toBe(dodgeChance);
  } finally {
    await removeTestDocuments(page);
  }
});
