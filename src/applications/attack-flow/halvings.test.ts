import { describe, expect, it } from "vitest";
import { getAttackHalvings, getHalvings, settleHalvings } from "./halvings";

describe("getHalvings", () => {
  it("halves what the previous halving left, rounded up (Core p.214)", () => {
    expect(getHalvings(70, 3)).toEqual([-35, -17, -9]);
    expect(getHalvings(75, 1)).toEqual([-37]);
  });

  it("takes nothing from a chance of 0 or less", () => {
    expect(getHalvings(-5, 2)).toEqual([0, 0]);
  });
});

describe("getAttackHalvings", () => {
  it("only gives the halvings that are on", () => {
    expect(getAttackHalvings(70, { halved: false, aimedBlow: 20, proneAttacker: true })).toEqual({
      halved: 0,
      aimedBlow: -35,
      proneAttacker: -17,
    });
  });
});

describe("settleHalvings", () => {
  const chance = (options: Parameters<typeof settleHalvings>[0]) =>
    options.modifiers!.reduce((sum, modifier) => sum + modifier.value, options.naturalSkill);

  it("halves after all other modifiers, also those added later", () => {
    const options = {
      naturalSkill: 70,
      modifiers: [
        { description: "Halved", value: 0, halves: true },
        { description: "Augment", value: 20 },
      ],
    };
    settleHalvings(options);
    expect(chance(options)).toBe(45);

    options.modifiers.push({ description: "From a hook", value: -30 });
    settleHalvings(options);
    expect(chance(options)).toBe(30);
  });

  it("doesn't halve what is applied last", () => {
    const options = {
      naturalSkill: 80,
      modifiers: [
        { description: "Halved", value: 0, halves: true },
        { description: "Master Opponent", value: -10 },
      ],
    };
    settleHalvings(options, "Master Opponent");
    expect(chance(options)).toBe(30);
  });
});
