import { expect, test } from "@playwright/test";
import { loginToConfiguredWorld } from "./utils/foundrySession";

test("a weapon keeps its rate of fire when something else on it changes", async ({
  page,
  baseURL,
}) => {
  await loginToConfiguredWorld(page, baseURL);

  const rate = await page.evaluate(async () => {
    const weapon = await (Item as any).create({
      name: "E2E bow",
      type: "weapon",
      system: { rate: 5, hitPoints: { value: 8, max: 8 } },
    });
    try {
      await weapon.update({ "system.hitPoints.value": 6 });
      return weapon._source.system.rate;
    } finally {
      await weapon.delete();
    }
  });

  expect(rate).toBe(5);
});
