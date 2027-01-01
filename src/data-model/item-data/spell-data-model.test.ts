import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AbilitySuccessLevelEnum } from "../../rolls/ability-roll/ability-roll.defs";
import { RuneMagicDataModel } from "./rune-magic-data-model";
import { SpiritMagicDataModel } from "./spirit-magic-data-model";

const mocks = vi.hoisted(() => ({
  calls: [] as string[],
  resolveTarget: vi.fn(),
  postResult: vi.fn(),
  confirmDrain: vi.fn(),
  handleRollResult: vi.fn(),
  runeRoll: vi.fn(),
  spiritRoll: vi.fn(),
}));

vi.mock("../../system/fvtt-type-compat", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSpeakerCompat: () => ({ alias: "Caster" }),
  callRqgHook: (hook: string) => mocks.calls.push(hook),
  callRqgPreHook: (hook: string) => {
    mocks.calls.push(hook);
    return true;
  },
}));
vi.mock("../shared/spell-resisted-by", () => ({
  resolveResistedSpellCastTarget: mocks.resolveTarget,
  postSpellCastResult: mocks.postResult,
}));
vi.mock("../../system/spell-effects/spell-area-targets", () => ({
  spellMaxTargets: () => 1,
  tokensInSpellArea: () => undefined,
}));
vi.mock("../../system/spell-effects/spell-target-reach", () => ({
  spellTargetReachChecker: () => "checker",
}));
vi.mock("../../system/magic-point-source", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  confirmBoundSpiritDrain: mocks.confirmDrain,
  getAvailableMagicPoints: () => 10,
}));
vi.mock("../../system/rune-point-source", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getAvailableRunePoints: () => 5,
}));
vi.mock("../../items/rune-magic-item/rune-magic-casting", () => ({
  handleRollResult: mocks.handleRollResult,
}));
vi.mock("../../rolls/rune-magic-roll/rune-magic-roll", () => ({
  RuneMagicRoll: { roll: mocks.runeRoll },
}));
vi.mock("../../rolls/spirit-magic-roll/spirit-magic-roll", () => ({
  SpiritMagicRoll: { roll: mocks.spiritRoll },
}));

const baseFields = {
  points: 2,
  castingRange: "ranged",
  duration: "temporal",
  concentration: "passive",
  isRitual: false,
  isEnchantment: false,
  resistedBy: "none",
  targetKind: "creature",
};

/** A model with plain fields, and the prototype's methods and getters. */
function createModel(prototype: object, type: string, fields: Record<string, unknown> = {}): any {
  const model = Object.create(prototype);
  const parent = { name: "Spell", type, uuid: "Item.spell", img: "spell.svg", flags: {} };
  for (const [key, value] of Object.entries({ parent, ...baseFields, ...fields })) {
    Object.defineProperty(model, key, { value, configurable: true, writable: true });
  }
  return model;
}
const runeMagic = (fields = {}) => createModel(RuneMagicDataModel.prototype, "runeMagic", fields);
const spiritMagic = (fields = {}) =>
  createModel(SpiritMagicDataModel.prototype, "spiritMagic", fields);

describe("the spell summary", () => {
  const unusual = {
    points: 1,
    castingRange: "touch",
    duration: "special",
    concentration: "active",
    isRitual: true,
    isEnchantment: true,
  };

  it("has only the points for a usual spell", () => {
    expect(runeMagic().spellSummary).toMatchInlineSnapshot(`"2 RQG.Item.Spell.Points + "`);
    expect(spiritMagic().spellSummary).toMatchInlineSnapshot(`"2 RQG.Item.Spell.Points + "`);
    expect(spiritMagic().spellSummaryRest).toBe("");
  });

  it("lists what is unusual", () => {
    expect(
      runeMagic({ ...unusual, isStackable: true, isOneUse: true }).spellSummary,
    ).toMatchInlineSnapshot(
      `"1+ RQG.Item.Spell.Point + , RQG.Item.Spell.Ritual + , RQG.Item.Spell.Enchantment + , RQG.Item.Spell.RangeEnum.touch + , RQG.Item.SpiritMagic.Duration + (rqg.item.spell.durationenum.special + ), RQG.Item.Spell.ConcentrationEnum.active + , RQG.Item.RuneMagic.OneUse + "`,
    );
    expect(spiritMagic({ ...unusual, isVariable: true }).spellSummary).toMatchInlineSnapshot(
      `"1 RQG.Item.Spell.Point +  RQG.Item.SpiritMagic.Variable + , RQG.Item.Spell.Ritual + , RQG.Item.Spell.Enchantment + , RQG.Item.Spell.RangeEnum.touch + , RQG.Item.SpiritMagic.Duration + (rqg.item.spell.durationenum.special + ), RQG.Item.Spell.ConcentrationEnum.active + "`,
    );
    expect(
      spiritMagic({ ...unusual, castingRange: "special", duration: "instant" }).spellSummaryRest,
    ).toMatchInlineSnapshot(
      `"RQG.Item.Spell.Ritual + , RQG.Item.Spell.Enchantment + , RQG.Item.SpiritMagic.Range + (rqg.item.spell.rangeenum.special + ), RQG.Item.Spell.DurationEnum.instant + , RQG.Item.Spell.ConcentrationEnum.active + "`,
    );
  });

  it("explains range and duration in the tooltip, by each magic's own defaults", () => {
    expect(runeMagic().spellSummaryTooltip).toMatchInlineSnapshot(
      `"RQG.Item.Spell.SummaryTooltip.Range + range,RQG.Item.Spell.SummaryTooltip.Meters + meters,160 | RQG.Item.Spell.SummaryTooltip.Duration + duration,RQG.Item.Spell.SummaryTooltip.Minutes + minutes,15 | RQG.Item.Spell.ConcentrationEnum.passive + "`,
    );
    expect(spiritMagic().spellSummaryTooltip).toMatchInlineSnapshot(
      `"RQG.Item.Spell.SummaryTooltip.Range + range,RQG.Item.Spell.SummaryTooltip.Meters + meters,50 | RQG.Item.Spell.SummaryTooltip.Duration + duration,RQG.Item.Spell.SummaryTooltip.Minutes + minutes,2 | RQG.Item.Spell.ConcentrationEnum.passive + "`,
    );
    expect(runeMagic({ ...unusual, isStackable: true }).spellSummaryTooltip).toMatchInlineSnapshot(
      `"RQG.Item.Spell.SummaryTooltip.Range + range,RQG.Item.Spell.RangeEnum.touch +  | RQG.Item.Spell.SummaryTooltip.Duration + duration,RQG.Item.Spell.DurationEnum.special +  | RQG.Item.Spell.ConcentrationEnum.active +  | RQG.Item.RuneMagic.Stackable +  | RQG.Item.Spell.Enchantment + "`,
    );
    expect(
      spiritMagic({ ...unusual, duration: "instant" }).spellSummaryTooltip,
    ).toMatchInlineSnapshot(
      `"RQG.Item.Spell.SummaryTooltip.Range + range,RQG.Item.Spell.RangeEnum.touch +  | RQG.Item.Spell.SummaryTooltip.Duration + duration,RQG.Item.Spell.DurationEnum.instant + "`,
    );
  });
});

describe("casting without the dialog", () => {
  const token = { id: "token" };
  const target = { proceed: true, targets: [] };
  const rune = { id: "rune", name: "Truth", system: { chance: 80 } };
  const roll = { successLevel: AbilitySuccessLevelEnum.Success };
  let caster: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.calls.length = 0;
    vi.stubGlobal("ui", { notifications: { warn: vi.fn(), info: vi.fn() } });
    mocks.resolveTarget.mockResolvedValue(target);
    mocks.confirmDrain.mockResolvedValue({ proceed: true, avoidRelease: true });
    mocks.runeRoll.mockResolvedValue(roll);
    mocks.spiritRoll.mockResolvedValue(roll);
    caster = {
      type: "character",
      system: { characteristics: { power: { value: 12 } } },
      drawMagicPoints: vi.fn(async () => mocks.calls.push("spend")),
    };
    mocks.handleRollResult.mockImplementation(async () => mocks.calls.push("spend"));
    mocks.postResult.mockImplementation(async () => mocks.calls.push("post"));
  });
  afterEach(() => vi.unstubAllGlobals());

  const castOptions = { skipDialog: true, token, magicPointBoost: 1 } as any;
  const castable = () =>
    runeMagic({
      isOneUse: false,
      isStackable: false,
      getCastingCult: () => ({ id: "cult" }),
      getStrongestEligibleRune: () => rune,
    });
  const order = ["rqg.prepareSpellCast", "rqg.preSpellCast", "post", "spend", "rqg.spellCast"];

  it("casts Rune magic: only the boost costs magic points, and the Rune gets the experience", async () => {
    const model = castable();
    expect(await model.cast(caster, castOptions)).toBe(roll);

    expect(mocks.calls).toEqual(order);
    expect(mocks.confirmDrain).toHaveBeenCalledWith(caster, 1, "auto");
    expect(mocks.postResult).toHaveBeenCalledWith({
      target,
      resistedBy: "none",
      targetKind: "creature",
      castRoll: roll,
      casterActor: caster,
      casterToken: token,
      spellUuid: "Item.spell",
      spellRqid: "",
    });
    expect(mocks.handleRollResult).toHaveBeenCalledWith(
      roll.successLevel,
      2,
      1,
      rune,
      model.parent,
      "auto",
      "self",
      caster,
      true,
    );
  });

  it("casts spirit magic: the level and the boost cost magic points", async () => {
    const model = spiritMagic({ isVariable: true });
    expect(await model.cast(caster, castOptions)).toBe(roll);

    expect(mocks.calls).toEqual(order);
    expect(mocks.confirmDrain).toHaveBeenCalledWith(caster, 3, "auto");
    expect(mocks.postResult).toHaveBeenCalledWith(
      expect.objectContaining({ target, castRoll: roll, casterToken: token }),
    );
    expect(caster.drawMagicPoints).toHaveBeenCalledWith(3, roll.successLevel, "auto", true);
  });

  it("neither rolls nor spends when the target or a bound spirit's drain is refused", async () => {
    mocks.resolveTarget.mockResolvedValueOnce({ proceed: false, targets: [] });
    expect(await castable().cast(caster, castOptions)).toBeUndefined();
    mocks.confirmDrain.mockResolvedValueOnce({ proceed: false });
    expect(await spiritMagic().cast(caster, castOptions)).toBeUndefined();

    expect(mocks.runeRoll).not.toHaveBeenCalled();
    expect(mocks.spiritRoll).not.toHaveBeenCalled();
    expect(mocks.calls).not.toContain("spend");
  });

  it("refuses Rune magic without a cult, and warns without a Rune to cast it with", async () => {
    const withoutCult = runeMagic({ getCastingCult: () => undefined });
    await expect(withoutCult.cast(caster, castOptions)).rejects.toThrow();
    const withoutRune = runeMagic({
      getCastingCult: () => ({ id: "cult" }),
      getStrongestEligibleRune: () => undefined,
    });
    expect(await withoutRune.cast(caster, castOptions)).toBeUndefined();
    expect(ui.notifications?.warn).toHaveBeenCalledOnce();
    expect(mocks.calls).toEqual([]);
  });

  it("refuses a roll without a result", async () => {
    mocks.runeRoll.mockResolvedValueOnce({});
    mocks.spiritRoll.mockResolvedValueOnce({});
    await expect(castable().cast(caster, castOptions)).rejects.toThrow();
    await expect(spiritMagic().cast(caster, castOptions)).rejects.toThrow();
    expect(mocks.postResult).not.toHaveBeenCalled();
  });
});
