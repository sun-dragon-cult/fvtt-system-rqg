import { expect, test, type Page } from "@playwright/test";

import { loginToConfiguredWorld } from "./utils/foundrySession";

const names = { scene: "E2E canvas pick", actor: "E2E pick caster" };
const lightRqid = "i.spirit-magic.e2e-light";
type Point = { x: number; y: number };

async function removeTestDocuments(page: Page): Promise<void> {
  await page.evaluate(async (names) => {
    const g = game as any;
    await g.scenes.getName(names.scene)?.delete();
    await g.actors.getName(names.actor)?.delete();
  }, names);
}

/** View a scene with a caster's token, and keep what a spell's Apply gets as `e2eScope`. */
async function createCaster(page: Page, at: Point, padding = 0): Promise<void> {
  await page.evaluate(
    async ({ names, lightRqid, at, padding }) => {
      const scene = await (Scene as any).create({
        name: names.scene,
        width: 2000,
        height: 2000,
        padding,
        grid: { size: 100, distance: 1, units: "m" },
      });
      await scene.view();
      const actor = await (Actor as any).create({ name: names.actor, type: "character" });
      const [token] = await scene.createEmbeddedDocuments("Token", [
        { name: actor.name, actorId: actor.id, actorLink: true, ...at },
      ]);
      for (let i = 0; i < 100 && !(canvas as any).tokens?.get(token.id); i++) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      await (canvas as any).pan({ x: at.x + 100, y: at.y + 100, scale: 0.5 });
      const [spell] = await actor.createEmbeddedDocuments("Item", [
        {
          name: "E2E Pick",
          type: "spiritMagic",
          system: { castingRange: "ranged" },
          flags: { rqg: { documentRqidFlags: { id: lightRqid, lang: "en", priority: 0 } } },
        },
      ]);
      (globalThis as any).e2eScope = {
        spell,
        targetActor: actor,
        targetName: token.name,
        cast: {
          spellRqid: "",
          caster: { actorUuid: actor.uuid, tokenUuid: token.uuid },
          castMessageId: "",
          level: 1,
          magicPointsSpent: 1,
          runePointsSpent: 0,
        },
      };
    },
    { names, lightRqid, at, padding },
  );
}

const overlays = (page: Page) =>
  page.evaluate(
    () => (canvas as any).controls.children.filter((c: any) => c.cursor === "crosshair").length,
  );

/** Start picking a place or the corners of an area; the result ends up in `e2ePicked`. */
async function startPicking(page: Page, what: "location" | "corners", options = {}) {
  await page.evaluate(
    ({ what, options }) => {
      const g = globalThis as any;
      const api = (game as any).system.api.spellEffects;
      g.e2ePicked = "picking";
      const picking =
        what === "location"
          ? api.pickLocation(g.e2eScope, options)
          : api.createArea(g.e2eScope, {
              shape: { kind: "polygon", corners: 3, maxArea: 20 },
              duration: { value: 10, units: "minutes" },
            });
      picking.then(
        (result: unknown) => (g.e2ePicked = result ?? null),
        (error: unknown) => (g.e2ePicked = String(error)),
      );
    },
    { what, options },
  );
  await expect.poll(() => overlays(page)).toBe(1);
}

const picked = (page: Page) => page.evaluate(() => (globalThis as any).e2ePicked);

/** Move the pointer to a point on the canvas, in two steps so the canvas sees it move. */
async function moveTo(page: Page, point: Point): Promise<Point> {
  const at = await page.evaluate((p) => {
    const { x, y } = (canvas as any).clientCoordinatesFromCanvas(p);
    return { x, y };
  }, point);
  await page.mouse.move(at.x - 20, at.y - 20);
  await page.mouse.move(at.x, at.y);
  await page.waitForTimeout(100);
  return at;
}

async function click(page: Page, point: Point, button: "left" | "right" = "left") {
  await moveTo(page, point);
  await page.mouse.down({ button });
  await page.mouse.up({ button });
  await page.waitForTimeout(100);
}

test("a spell's place and corners are picked on the canvas", async ({ page, baseURL }) => {
  test.slow();
  await loginToConfiguredWorld(page, baseURL);
  await removeTestDocuments(page);

  try {
    await createCaster(page, { x: 900, y: 900 });

    // Snapped to the grid space, and not snapped with Shift held
    await startPicking(page, "location");
    await click(page, { x: 1130, y: 1120 });
    await expect.poll(() => picked(page)).toEqual({ x: 1150, y: 1150 });
    await startPicking(page, "location");
    await page.keyboard.down("Shift");
    await click(page, { x: 1130, y: 1120 });
    await page.keyboard.up("Shift");
    const free = await picked(page);
    expect(Math.abs(free.x - 1130)).toBeLessThan(5);
    expect(Math.abs(free.y - 1120)).toBeLessThan(5);

    // The wheel turns it, and a click out of range doesn't count
    await startPicking(page, "location", { rangeMeters: 3, rotatable: true });
    await click(page, { x: 1550, y: 950 });
    expect(await picked(page)).toBe("picking");
    await moveTo(page, { x: 1150, y: 950 });
    await page.mouse.wheel(0, 100);
    await page.waitForTimeout(100);
    await click(page, { x: 1150, y: 950 });
    await expect.poll(() => picked(page)).toEqual({ x: 1150, y: 950, rotation: 10 });

    // Escape and a right click cancel; a right drag doesn't
    await startPicking(page, "location");
    await page.keyboard.press("Escape");
    await expect.poll(() => picked(page)).toBeNull();
    await startPicking(page, "location");
    const from = await moveTo(page, { x: 1150, y: 1150 });
    await page.mouse.down({ button: "right" });
    await page.mouse.move(from.x + 40, from.y + 40, { steps: 4 });
    await page.mouse.up({ button: "right" });
    await page.waitForTimeout(100);
    expect(await picked(page)).toBe("picking");
    await click(page, { x: 1150, y: 1150 }, "right");
    await expect.poll(() => picked(page)).toBeNull();
    expect(await overlays(page)).toBe(0);

    // A right click takes back the last corner, and cancels when there is none
    await startPicking(page, "corners");
    await click(page, { x: 1000, y: 1000 });
    await click(page, { x: 1000, y: 1000 }, "right");
    expect(await picked(page)).toBe("picking");
    await click(page, { x: 1000, y: 1000 }, "right");
    await expect.poll(() => picked(page)).toBeNull();

    // A corner that makes the area too large doesn't count
    await startPicking(page, "corners");
    await click(page, { x: 800, y: 800 });
    await click(page, { x: 1200, y: 800 });
    await click(page, { x: 800, y: 1900 });
    expect(await picked(page)).toBe("picking");
    await click(page, { x: 800, y: 1200 });
    await expect.poll(async () => (await picked(page))?.outcome).toBe("applied");
    const shapes = await page.evaluate((name) => {
      const regions = (game as any).scenes.getName(name).regions.contents;
      return regions.map((r: any) => r.toObject().shapes[0].points);
    }, names.scene);
    expect(shapes).toEqual([[800, 800, 1200, 800, 800, 1200]]);
    expect(await overlays(page)).toBe(0);
  } finally {
    await removeTestDocuments(page);
  }
});

// The border around the scene is on the canvas too, and tokens can stand there
test("a light can be placed in the border around the scene", async ({ page, baseURL }) => {
  test.slow();
  // The registry is only handed out at `setup`, so it's caught as Foundry defines `Hooks`
  await page.addInitScript((rqid) => {
    let hooks: any;
    Object.defineProperty(globalThis, "Hooks", {
      configurable: true,
      get: () => hooks,
      set: (value) => {
        hooks = value;
        value.once("rqg.registerSpellBehaviors", (registry: any) =>
          registry.register(rqid, { light: { brightMeters: 3 } }, { lang: "en", priority: 0 }),
        );
      },
    });
  }, lightRqid);
  await loginToConfiguredWorld(page, baseURL);
  await removeTestDocuments(page);

  try {
    await createCaster(page, { x: 100, y: 100 }, 0.25);
    await page.evaluate(() => {
      const g = globalThis as any;
      // Another GM in the world would otherwise make the light, without knowing this test's spell
      Object.defineProperty((game as any).users, "activeGM", { get: () => (game as any).user });
      g.e2ePicked = "picking";
      (game as any).system.api.spellEffects.placeLight(g.e2eScope).then(
        (result: unknown) => (g.e2ePicked = result ?? null),
        (error: unknown) => (g.e2ePicked = String(error)),
      );
    });
    await expect.poll(() => overlays(page)).toBe(1);
    await click(page, { x: 250, y: 150 });
    await expect.poll(async () => (await picked(page))?.outcome).toBe("applied");
    const lights = await page.evaluate((name) => {
      const scene = (game as any).scenes.getName(name);
      const { x, y } = scene.dimensions.sceneRect;
      return { at: scene.lights.map((l: any) => ({ x: l.x, y: l.y })), sceneAt: { x, y } };
    }, names.scene);
    expect(lights.at).toEqual([{ x: 250, y: 150 }]);
    expect(lights.sceneAt.x).toBeGreaterThan(250);
  } finally {
    await removeTestDocuments(page);
  }
});
