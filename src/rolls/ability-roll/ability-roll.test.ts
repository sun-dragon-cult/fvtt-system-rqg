import { afterEach, describe, expect, it, vi } from "vitest";
import { AbilityRoll } from "./ability-roll";
import { CharacteristicRoll } from "../characteristic-roll/characteristic-roll";

describe.each([
  ["AbilityRoll", AbilityRoll],
  ["CharacteristicRoll", CharacteristicRoll],
])("%s tooltip", (_name, RollClass) => {
  afterEach(() => vi.unstubAllGlobals());

  it("shows a modifier's shorter chat text when it has one", async () => {
    const renderTemplate = vi.fn().mockResolvedValue("");
    vi.stubGlobal("foundry", { applications: { handlebars: { renderTemplate } } });
    vi.stubGlobal("ChatMessage", { getSpeakerActor: () => undefined });
    const modifiers = [
      {
        description: "Shimmer (1): attacking a blurred target",
        chatDescription: "Shimmer (1)",
        value: -5,
      },
      { description: "Aimed blow", value: 20 },
      { description: "Other", value: 0 },
    ];

    const roll = Object.create(RollClass.prototype, { options: { value: { modifiers } } });
    await roll.getTooltip();

    expect(renderTemplate.mock.calls[0]?.[1].modifiers).toEqual([
      { description: "Shimmer (1)", value: "-5" },
      { description: "Aimed blow", value: "+20" },
    ]);
  });
});
