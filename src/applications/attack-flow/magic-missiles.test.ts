import { beforeEach, describe, expect, it, vi } from "vitest";
import { postMagicMissiles } from "./magic-missiles";

vi.mock("../../system/load-handlebars-templates", () => ({ templatePaths: {} }));
vi.mock("../../system/util", () => ({ localize: (key: string) => key }));

describe("postMagicMissiles", () => {
  const create = vi.fn();

  beforeEach(() => {
    create.mockReset();
    const g = globalThis as any;
    g.foundry = {
      ...g.foundry,
      utils: { ...g.foundry?.utils, deepClone: structuredClone },
      applications: { handlebars: { renderTemplate: async () => "" } },
    };
    g.ChatMessage = { create };
  });

  it("leaves Sureshot to the real missile", async () => {
    const options = {
      naturalSkill: 50,
      sureHit: true,
      undefendable: true,
      noExperienceCheck: true,
    };
    const message = {
      toObject: () => ({
        system: { attackRoll: JSON.stringify({ options }) },
        flavor: "",
        speaker: {},
      }),
    };

    await postMagicMissiles(message as any, 2);

    expect(create).toHaveBeenCalledTimes(2);
    for (const [data] of create.mock.calls) {
      expect(data.system.attackIsMagicMissile).toBe(true);
      expect(JSON.parse(data.system.attackRoll).options).toEqual({ naturalSkill: 50 });
    }
  });
});
