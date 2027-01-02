import { describe, expect, it } from "vitest";
import { getAttackHalvings } from "./attack-halvings";

const sum = (chance: number, active: Parameters<typeof getAttackHalvings>[1]) =>
  Object.values(getAttackHalvings(chance, active)).reduce((total, value) => total + value, chance);

describe("getAttackHalvings", () => {
  it("halves once, rounded up", () => {
    expect(getAttackHalvings(75, { aimedBlow: 20 })).toEqual({
      halved: 0,
      aimedBlow: -37,
      proneAttacker: 0,
    });
  });

  it("halves what the previous halving left (Core p.214)", () => {
    expect(sum(70, { aimedBlow: 20, proneAttacker: true })).toBe(18);
    expect(sum(70, { halved: true, aimedBlow: 20, proneAttacker: true })).toBe(9);
  });

  it("changes nothing without a halving or a chance", () => {
    expect(sum(70, { halved: false, aimedBlow: 0, proneAttacker: false })).toBe(70);
    expect(sum(-5, { halved: true })).toBe(-5);
  });
});
