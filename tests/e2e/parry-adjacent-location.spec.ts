import { expect, test, type Page } from "@playwright/test";
import { loginToConfiguredWorld } from "./utils/foundrySession";

const actorName = "E2E parrying defender";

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

test("damage past a parry goes to the adjacent location that is picked", async ({
  page,
  baseURL,
}) => {
  test.setTimeout(120000);
  await loginToConfiguredWorld(page, baseURL);
  await removeTestDocuments(page);
  try {
    // An attack that hit the chest with 2 points past the parry, ready to be applied
    const cardId = await page.evaluate(async (name) => {
      const location = (id: string, hitLocationType: string, die: number, connectedTo = "") => ({
        name: id,
        type: "hitLocation",
        system: { dieFrom: die, dieTo: die, hitLocationType, connectedTo, baseHpDelta: 5 },
        flags: { rqg: { documentRqidFlags: { id: `i.hit-location.${id}`, lang: "en" } } },
      });
      const actor = await (Actor as any).create({
        name,
        type: "character",
        prototypeToken: { actorLink: true },
        items: [
          location("e2e-chest", "chest", 1),
          location("e2e-arm", "limb", 2, "i.hit-location.e2e-chest"),
          location("e2e-leg", "limb", 3),
          { name: "E2E sword", type: "weapon" },
        ],
      });
      for (let i = 0; i < 50 && !actor.system.attributes.hitPoints.value; i++) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      const roll = async (className: string, formula: string, options: object) => {
        const RollClass = (CONFIG as any).Dice.rolls.find((r: any) => r.name === className);
        const instance = new RollClass(formula, {}, options);
        await instance.evaluate();
        return instance.toJSON();
      };
      const system = {
        attackState: "DamageRolled",
        attackingTokenOrActorUuid: actor.uuid,
        defendingTokenOrActorUuid: actor.uuid,
        attackWeaponUuid: actor.items.getName("E2E sword").uuid,
        attackWeaponUsage: "oneHand",
        attackCombatManeuver: { name: "slash", damageType: "slash", description: "-" },
        attackRoll: await roll("AbilityRoll", "1d100", { naturalSkill: 50 }),
        damageRoll: await roll("DamageRoll", "2", {}),
        hitLocationRoll: await roll("HitLocationRoll", "1", { hitLocationNames: [] }),
        weaponDoingDamage: "attackingWeapon",
        defenderHitLocationDamage: 2,
        hitsAdjacentLocation: true,
      };
      const content = await (foundry as any).applications.handlebars.renderTemplate(
        "systems/rqg/applications/attack-flow/attack-chat-template.hbs",
        system,
      );
      return (await (ChatMessage as any).create({ type: "combat", system, content })).id as string;
    }, actorName);

    const applyDamage = () =>
      page
        .locator(`#chat [data-message-id="${cardId}"] [data-apply-damage-to-actor]`)
        .evaluate((button: HTMLElement) => button.click());
    const wounds = () =>
      page.evaluate((name) => {
        const items = (game as any).actors.getName(name).items;
        return Object.fromEntries(
          items
            .filter((i: any) => i.type === "hitLocation")
            .map((i: any) => [i.name, [...i.system.wounds]]),
        );
      }, actorName);
    const select = page.locator("select[name='hitLocationId']");

    // Closing the question applies nothing
    await applyDamage();
    await expect(select.locator("optgroup")).toHaveCount(2);
    await expect(select.locator("option")).toHaveText(["e2e-arm", "e2e-chest", "e2e-leg"]);
    await page
      .locator("dialog.application:has(select[name='hitLocationId']) [data-action='close']")
      .evaluate((button: HTMLElement) => button.click());
    await expect(select).toHaveCount(0);
    expect(await wounds()).toEqual({ "e2e-chest": [], "e2e-arm": [], "e2e-leg": [] });

    await applyDamage();
    await page
      .locator("dialog.application:has(select[name='hitLocationId']) [data-action='ok']")
      .evaluate((button: HTMLElement) => button.click());
    await expect.poll(wounds).toEqual({ "e2e-chest": [], "e2e-arm": [2], "e2e-leg": [] });
  } finally {
    await removeTestDocuments(page);
  }
});
