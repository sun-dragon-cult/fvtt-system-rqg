import { describe, expect, it } from "vitest";
import { SpiritMagicRoll } from "./spirit-magic-roll";

describe("SpiritMagicRoll.targetChance", () => {
  const targetChance = (modifiers: unknown[]) =>
    Object.assign(Object.create(SpiritMagicRoll.prototype), {
      options: { powX5: 50, modifiers },
    }).targetChance;

  it("adds the modifiers to POW×5", () => {
    expect(targetChance([{ value: 10 }, { value: -30 }])).toBe(30);
  });

  it("skips a modifier that isn't a number and keeps the others", () => {
    expect(targetChance([{ value: 20 }, { value: undefined }, { value: "x" }])).toBe(70);
  });
});
