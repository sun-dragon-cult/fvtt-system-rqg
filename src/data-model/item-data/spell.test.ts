import { describe, expect, it } from "vitest";
import {
  SpellResistedByEnum,
  SpellTargetKindEnum,
  findSpellTargetProblem,
  isOneTargetKind,
  isTokenTargetKind,
  resistedByChoices,
} from "./spell";

describe("spell target kinds", () => {
  it("offers a token picker for a weapon spell, which may go on someone else's weapon", () => {
    expect(isTokenTargetKind(SpellTargetKindEnum.Weapon)).toBe(true);
  });

  it("offers no picker for a spell that stays on its caster", () => {
    expect(isTokenTargetKind(SpellTargetKindEnum.Self)).toBe(false);
  });

  it("still casts a weapon or object spell at one target", () => {
    expect(isOneTargetKind(SpellTargetKindEnum.Weapon)).toBe(true);
    expect(isOneTargetKind(SpellTargetKindEnum.Object)).toBe(true);
  });
});

describe("resistedByChoices", () => {
  it("offers only None for a spell on its caster", () => {
    expect(resistedByChoices(SpellTargetKindEnum.Self, SpellResistedByEnum.None)).toEqual(["none"]);
  });

  it("offers the whole-area roll but not a single-target roll for a radius spell", () => {
    expect(resistedByChoices(SpellTargetKindEnum.Radius, SpellResistedByEnum.None)).toEqual([
      "none",
      "resistanceRollArea",
    ]);
  });

  it("restricts nothing for an unset target kind", () => {
    expect(resistedByChoices(SpellTargetKindEnum.None, SpellResistedByEnum.None)).toEqual(
      Object.values(SpellResistedByEnum),
    );
  });

  it("keeps a stored value that doesn't fit the target kind", () => {
    expect(
      resistedByChoices(SpellTargetKindEnum.Weapon, SpellResistedByEnum.ResistanceRoll),
    ).toEqual(["none", "resistanceRoll"]);
  });
});

describe("findSpellTargetProblem", () => {
  const { None, ResistanceRoll, ResistanceRollArea, ResistanceRollPerTarget, SpiritCombatRound } =
    SpellResistedByEnum;

  it.each([ResistanceRoll, SpiritCombatRound])(
    "lets a %s spell have one target, whatever its own limit",
    (resistedBy) => {
      const tooMany = { kind: "tooMany", limit: 1 };
      expect(findSpellTargetProblem(resistedBy, "creature", 1)).toBeUndefined();
      expect(findSpellTargetProblem(resistedBy, "creature", 2)).toEqual(tooMany);
      expect(findSpellTargetProblem(resistedBy, "creature", 4, 3)).toEqual(tooMany);
    },
  );

  it("holds any other spell to its own limit", () => {
    expect(findSpellTargetProblem(ResistanceRollPerTarget, "spirit", 2, 2)).toBeUndefined();
    expect(findSpellTargetProblem(ResistanceRollPerTarget, "spirit", 3, 2)).toEqual({
      kind: "tooMany",
      limit: 2,
    });
    expect(findSpellTargetProblem(None, "ritual", 9)).toBeUndefined();
  });

  it("asks about no target only when each target would roll to resist", () => {
    const untargeted = { kind: "untargeted" };
    expect(findSpellTargetProblem(ResistanceRoll, "creature", 0)).toEqual(untargeted);
    expect(findSpellTargetProblem(ResistanceRollPerTarget, "creature", 0)).toEqual(untargeted);
    expect(findSpellTargetProblem(ResistanceRollArea, "radius", 0)).toBeUndefined();
    expect(findSpellTargetProblem(SpiritCombatRound, "spirit", 0)).toBeUndefined();
    expect(findSpellTargetProblem(None, "creature", 0)).toBeUndefined();
  });

  it("ignores the targets of a spell that goes on its caster", () => {
    expect(findSpellTargetProblem(None, "self", 5, 1)).toBeUndefined();
  });
});
