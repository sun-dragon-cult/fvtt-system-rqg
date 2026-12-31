import { describe, expect, it, vi } from "vitest";
import { runOnDamaged } from "./spell-damaged";
import { magicalArmorPoints } from "./spell-damage";

const onDamaged = vi.fn();
vi.mock("./spell-behavior", () => ({
  spellBehaviorForEffect: (effect: { name: string }) =>
    effect.name === "Sleep" ? { onDamaged } : undefined,
}));

describe("runOnDamaged", () => {
  it("runs the hook of the actor's active spell effects", async () => {
    const sleep = { name: "Sleep", active: true };
    const actor = {
      allApplicableEffects: () => [sleep, { name: "Shield", active: true }],
    } as any;
    const result = { damage: 3 } as any;

    await runOnDamaged(actor, result);

    expect(onDamaged).toHaveBeenCalledExactlyOnceWith({
      targetActor: actor,
      effects: [sleep],
      result,
    });
  });
});

describe("magicalArmorPoints", () => {
  it("counts what effects add to natural armor, not the natural armor itself", () => {
    const location = (naturalAp: number, source: number) =>
      ({ system: { naturalAp }, _source: { system: { naturalAp: source } } }) as any;
    expect(magicalArmorPoints(location(5, 3))).toBe(2);
    expect(magicalArmorPoints(location(3, 3))).toBe(0);
  });
});
