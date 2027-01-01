import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RuneMagicRoll } from "../rune-magic-roll/rune-magic-roll";
import { SpiritMagicRoll } from "../spirit-magic-roll/spirit-magic-roll";

const modifiers = [
  { description: "Augment", value: 20 },
  { description: "Meditate", value: 0 },
  { description: "Demoralize", value: -30 },
];

function evaluated(prototype: object, total: number, options: object): any {
  return Object.create(prototype, {
    options: {
      value: { spellName: "Spell", levelUsed: 2, magicPointBoost: 3, modifiers, ...options },
    },
    _evaluated: { value: true },
    _formula: { value: "1d100" },
    total: { value: total },
  });
}
const rune = (total: number, options = {}) =>
  evaluated(RuneMagicRoll.prototype, total, {
    usedRuneName: "Truth",
    usedRuneChance: 80,
    ...options,
  });
const spirit = (total: number, options = {}) =>
  evaluated(SpiritMagicRoll.prototype, total, { powX5: 60, ...options });

describe("SpellRoll", () => {
  const handlebars = (foundry.applications as any).handlebars;
  const user = (game as any).user;

  beforeEach(() => {
    vi.stubGlobal("ChatMessage", { getSpeakerActor: () => ({ uuid: "Actor.caster" }) });
    (game as any).user = { id: "user" };
    (foundry.applications as any).handlebars = {
      renderTemplate: async (_: string, data: any) => data,
    };
  });
  afterEach(() => {
    (foundry.applications as any).handlebars = handlebars;
    (game as any).user = user;
    vi.unstubAllGlobals();
  });

  it("explains what Rune magic rolled against and cost", async () => {
    expect(await rune(50).getTooltip()).toEqual({
      costText: expect.stringContaining("UsageCost + runePointsCost,2,magicPointCost,3"),
      baseChance: { value: 80, label: "Truth" },
      modifiers: [
        { description: "Augment", value: "+20" },
        { description: "Demoralize", value: "-30" },
      ],
      speakerUuid: "Actor.caster",
    });
    expect((await rune(99, { isOneUse: true }).getTooltip()).costText).toContain("OneUseUsageCost");
  });

  it("explains what spirit magic rolled against and cost", async () => {
    expect(await spirit(40).getTooltip()).toMatchObject({
      costText: expect.stringContaining("MagicPointCost + cost,5"),
      baseChance: { value: 60, label: expect.stringContaining("SpiritMagicRoll.Base") },
    });
    expect((await spirit(99).getTooltip()).costText).toContain("cost,0");
  });

  it("shows the chance and the outcome, but not when private", async () => {
    expect(await rune(50).render()).toMatchObject({ total: 50, target: 70, successLevel: 2 });
    expect(await spirit(99).render()).toMatchObject({ total: 99, target: 50, successLevel: 4 });
    expect(await rune(50).render({ isPrivate: true })).toMatchObject({
      total: "??",
      target: undefined,
      successLevel: "private",
      successLevelText: undefined,
      tooltip: "",
    });
  });

  it("names the spell, its level and its magic", () => {
    expect(rune(50).flavor).toMatch(/Spell <span class="roll-level">2<[^]*Item\.runeMagic/);
    expect(spirit(40).flavor).toMatch(/Spell <span class="roll-level">2<[^]*Item\.spiritMagic/);
  });

  it("never has a chance below 0", () => {
    const penalty = { modifiers: [{ description: "", value: -200 }] };
    expect(rune(50, penalty).targetChance).toBe(0);
    expect(spirit(50, penalty).targetChance).toBe(0);
  });
});
