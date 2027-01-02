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

test("parry damage goes to the parrying arm, or to where a natural weapon sits", async ({
  page,
  baseURL,
}) => {
  test.setTimeout(120000);
  await loginToConfiguredWorld(page, baseURL);
  await removeTestDocuments(page);
  try {
    // An attack that hit the leg with 2 points past the parry, and a parried bite that took 5
    const cardIds = await page.evaluate(async (name) => {
      const location = (
        id: string,
        hitLocationType: string,
        die: number,
        connectedTo = "",
        naturalAp = 0,
      ) => ({
        name: id,
        type: "hitLocation",
        system: {
          dieFrom: die,
          dieTo: die,
          hitLocationType,
          connectedTo,
          baseHpDelta: 5,
          naturalAp,
        },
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
          location("e2e-head", "head", 4, "", 2),
          { name: "E2E sword", type: "weapon" },
          {
            name: "E2E bite",
            type: "weapon",
            system: { isNatural: true, hitPointLocation: "Head" },
          },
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
        hitLocationRoll: await roll("HitLocationRoll", "3", { hitLocationNames: [] }),
        weaponDoingDamage: "attackingWeapon",
        defenderHitLocationDamage: 2,
        useParryHitLocation: true,
      };
      const createCard = async (changes: object) => {
        const cardSystem = { ...system, ...changes };
        const content = await (foundry as any).applications.handlebars.renderTemplate(
          "systems/rqg/applications/attack-flow/attack-chat-template.hbs",
          cardSystem,
        );
        const card = { type: "combat", system: cardSystem, content };
        return (await (ChatMessage as any).create(card)).id as string;
      };
      return {
        pastParry: await createCard({ damagedWeaponUuid: actor.items.getName("E2E sword").uuid }),
        bite: await createCard({
          damagedWeaponUuid: actor.items.getName("E2E bite").uuid,
          weaponDoingDamage: "parryWeapon",
          weaponDamage: 5,
          defenderHitLocationDamage: null,
          useParryHitLocation: false,
        }),
      };
    }, actorName);

    const applyDamage = (cardId: string, button: string) =>
      page
        .locator(`#chat [data-message-id="${cardId}"] [${button}]`)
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

    const closeDialog = (action: "close" | "ok") =>
      page
        .locator(`dialog.application:has(select[name='hitLocationId']) [data-action='${action}']`)
        .evaluate((button: HTMLElement) => button.click());
    const unhurt = { "e2e-chest": [], "e2e-arm": [], "e2e-leg": [], "e2e-head": [] };

    // Closing the question applies nothing
    await applyDamage(cardIds.pastParry, "data-apply-damage-to-actor");
    await expect(select.locator("optgroup").first().locator("option")).toHaveText(["e2e-arm"]);
    await expect(select.locator("option")).toHaveCount(4);
    await closeDialog("close");
    await expect(select).toHaveCount(0);
    expect(await wounds()).toEqual(unhurt);

    await applyDamage(cardIds.pastParry, "data-apply-damage-to-actor");
    await closeDialog("ok");
    await expect.poll(wounds).toEqual({ ...unhurt, "e2e-arm": [2] });
    await expect(select).toHaveCount(0);

    // The head has 2 points of armor
    await applyDamage(cardIds.bite, "data-apply-damage-to-weapon");
    await expect(select.locator("optgroup").first().locator("option")).toHaveText(["e2e-head"]);
    await closeDialog("ok");
    await expect.poll(wounds).toEqual({ ...unhurt, "e2e-arm": [2], "e2e-head": [3] });
  } finally {
    await removeTestDocuments(page);
  }
});
