import { describe, expect, it, vi } from "vitest";
import { SkillDataModel } from "./skill-data-model";
import { RuneDataModel } from "./rune-data-model";
import { PassionDataModel } from "./passion-data-model";

describe("Ability item chance persistence", () => {
  it("does not persist `chance` for skill (it's purely derived from baseChance + gainedChance)", () => {
    const schema = SkillDataModel.defineSchema();
    expect(schema.chance.options.persisted).toBe(false);
    expect(schema).toHaveProperty("baseChance");
    expect(schema).toHaveProperty("gainedChance");
  });

  it("persists `chance` for rune", () => {
    const schema = RuneDataModel.defineSchema();
    expect(schema).toHaveProperty("chance");
  });

  it("persists `chance` for passion", () => {
    const schema = PassionDataModel.defineSchema();
    expect(schema).toHaveProperty("chance");
  });
});

describe("SkillDataModel.applyChanceGain", () => {
  it.each`
    baseChance | gainedChance | newGainedChance
    ${25}      | ${10}        | ${9}
    ${25}      | ${0}         | ${-1}
    ${0}       | ${0}         | ${0}
  `(
    "stores a loss on base $baseChance and gained $gainedChance as $newGainedChance",
    async ({ baseChance, gainedChance, newGainedChance }) => {
      const update = vi.fn();
      const parent = { _source: { system: { baseChance, gainedChance } }, update };

      await SkillDataModel.prototype.applyChanceGain.call({ parent } as any, -1);

      expect(update).toHaveBeenCalledWith({
        system: { hasExperience: false, gainedChance: newGainedChance },
      });
    },
  );
});
