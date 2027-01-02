import { describe, it, expect, vi } from "vitest";
import {
  __setLocalizeFunction,
  combatOutcome,
  exportedForTesting,
  getDamageDegree,
  getMasterOpponentModifier,
  missileDamageDegree,
  naturalWeaponDamages,
} from "./combat-calculations";
import { DamageDegree } from "./combat-calculations.defs";
import { AbilitySuccessLevelEnum } from "../rolls/ability-roll/ability-roll.defs";
import { RqgError } from "./util";

describe("missileDamageDegree", () => {
  const { None, Normal, MaxNormal, Special, MaxSpecial } = DamageDegree;
  it.each([
    ["an ordinary missile", false, false, [None, Normal, Special, MaxSpecial]],
    ["a magic missile", true, false, [None, Normal, Normal, MaxNormal]],
    ["Firearrow", false, true, [None, Normal, Normal, Normal]],
  ])("%s", (_, isMagicMissile, isFirearrow, expected) => {
    const degrees = [None, Normal, Special, MaxSpecial];
    expect(degrees.map((d) => missileDamageDegree(d, isMagicMissile, isFirearrow))).toEqual(
      expected,
    );
  });
});

describe("combatOutcome of a parry that would damage the attacking weapon", () => {
  const { Critical, Special, Success, Failure, Fumble } = AbilitySuccessLevelEnum;
  const weapon = (system: object) =>
    ({
      type: "weapon",
      documentName: "Item",
      system: { hitPoints: { value: 8 }, ...system },
    }) as any;

  const outcome = (
    attacker: object,
    usage: "missile" | "oneHand",
    levels: [AbilitySuccessLevelEnum, AbilitySuccessLevelEnum],
    isMagicMissile = false,
  ) => {
    const attackingWeapon = weapon(attacker);
    const parryingWeapon = weapon({});
    for (const w of [attackingWeapon, parryingWeapon]) {
      w.getDamageFormula = () => {
        throw new Error("damage rolled");
      };
    }
    return combatOutcome(
      "parry",
      { successLevel: levels[0] } as any,
      { successLevel: levels[1] } as any,
      attackingWeapon,
      usage,
      "",
      "",
      "",
      "",
      parryingWeapon,
      "oneHand",
      "impale",
      "impale",
      isMagicMissile,
    );
  };
  const bow = { isProjectileWeapon: true, isThrownWeapon: false };
  const javelin = { isProjectileWeapon: false, isThrownWeapon: true };

  it.each([
    [Special, Critical],
    [Success, Critical],
    [Success, Special],
    [Failure, Critical],
    [Failure, Success],
    [Fumble, Critical],
  ])("spares a bow (attack %s, parry %s)", async (attack, parry) => {
    expect(await outcome(bow, "missile", [attack, parry])).toMatchObject({
      attackingWeaponSpared: true,
      damageRoll: undefined,
      damagedWeapon: undefined,
      weaponDamage: undefined,
    });
  });

  it("spares the thrown weapon when a magic copy of it is parried", async () => {
    const result = await outcome(javelin, "missile", [Failure, Critical], true);
    expect(result.attackingWeaponSpared).toBe(true);
  });

  it("still rolls damage against thrown and melee weapons", async () => {
    await expect(outcome(javelin, "missile", [Failure, Critical])).rejects.toThrow("damage rolled");
    await expect(outcome(javelin, "oneHand", [Failure, Critical])).rejects.toThrow("damage rolled");
  });

  it("still rolls an arrow's damage against the parrying weapon", async () => {
    await expect(outcome(bow, "missile", [Success, Success])).rejects.toThrow("damage rolled");
  });
});

describe("naturalWeaponDamages", () => {
  it("does all the damage to an attacking bite, and not just 1 point", () => {
    const damages = {
      weaponDamage: 1,
      defenderHitLocationDamage: undefined,
      affectParryingHitLocation: false,
    };
    expect(naturalWeaponDamages(damages, 7)).toEqual({ ...damages, weaponDamage: 7 });
  });

  it("does all the damage once to a claw that parries", () => {
    const damages = {
      weaponDamage: 1,
      defenderHitLocationDamage: 2,
      affectParryingHitLocation: true,
    };
    expect(naturalWeaponDamages(damages, 7)).toEqual({
      weaponDamage: undefined,
      defenderHitLocationDamage: 7,
      affectParryingHitLocation: true,
    });
  });
});

describe("getDamageDegree", () => {
  it("should return the correct damage degree for parry", () => {
    const result = getDamageDegree(
      "parry",
      AbilitySuccessLevelEnum.Success,
      AbilitySuccessLevelEnum.Failure,
    );
    expect(result).toBe("normal");
  });

  it("should return the correct damage degree for dodge", () => {
    const result = getDamageDegree(
      "dodge",
      AbilitySuccessLevelEnum.Special,
      AbilitySuccessLevelEnum.Failure,
    );
    expect(result).toBe("special");
  });

  it("should return the correct damage degree for ignore", () => {
    const result = getDamageDegree(
      "ignore",
      AbilitySuccessLevelEnum.Critical,
      AbilitySuccessLevelEnum.Failure,
    );
    expect(result).toBe("maxSpecial");
  });

  it("should throw an error for unsupported defence type", () => {
    expect(() =>
      getDamageDegree(
        "unsupported" as any,
        AbilitySuccessLevelEnum.Success,
        AbilitySuccessLevelEnum.Failure,
      ),
    ).toThrow(RqgError);
  });
});

const calculateDamages = exportedForTesting.calculateDamages;

describe("calculateDamages", () => {
  it("should return correct damage for Success:Success attack and parry", () => {
    const result = calculateDamages(
      "parry",
      10,
      AbilitySuccessLevelEnum.Success,
      AbilitySuccessLevelEnum.Success,
      5,
      5,
    );
    expect(result).toEqual({
      weaponDamage: 1,
      defenderHitLocationDamage: 5,
      affectParryingHitLocation: true,
    });
  });

  it("should return correct damage for Success:Failure attack and parry", () => {
    const result = calculateDamages(
      "parry",
      20,
      AbilitySuccessLevelEnum.Success,
      AbilitySuccessLevelEnum.Failure,
      10,
      4,
    );
    expect(result).toEqual({
      weaponDamage: undefined,
      defenderHitLocationDamage: 20,
      affectParryingHitLocation: false,
    });
  });

  it("should return correct damage for Crit:Special attack and parry", () => {
    const result = calculateDamages(
      "parry",
      50,
      AbilitySuccessLevelEnum.Critical,
      AbilitySuccessLevelEnum.Special,
      4,
      12,
    );
    expect(result).toEqual({
      weaponDamage: 1,
      defenderHitLocationDamage: 46,
      affectParryingHitLocation: true,
    });
  });

  it("should return correct damage for Failure:Success attack and parry", () => {
    const result = calculateDamages(
      "parry",
      20,
      AbilitySuccessLevelEnum.Success,
      AbilitySuccessLevelEnum.Failure,
      10,
      4,
    );
    expect(result).toEqual({
      weaponDamage: undefined,
      defenderHitLocationDamage: 20,
      affectParryingHitLocation: false,
    });
  });

  it("should return correct damage for Success:Success attack and dodge", () => {
    const result = calculateDamages(
      "dodge",
      10,
      AbilitySuccessLevelEnum.Success,
      AbilitySuccessLevelEnum.Success,
      undefined,
      undefined,
    );
    expect(result).toEqual({
      weaponDamage: undefined,
      defenderHitLocationDamage: undefined,
      affectParryingHitLocation: false,
    });
  });

  it("should return correct damage for Success:Failure attack and dodge", () => {
    const result = calculateDamages(
      "dodge",
      10,
      AbilitySuccessLevelEnum.Success,
      AbilitySuccessLevelEnum.Failure,
      undefined,
      undefined,
    );
    expect(result).toEqual({
      weaponDamage: undefined,
      defenderHitLocationDamage: 10,
      affectParryingHitLocation: false,
    });
  });

  it("should return correct damage for ignore defense", () => {
    const result = calculateDamages(
      "ignore",
      10,
      AbilitySuccessLevelEnum.Success,
      AbilitySuccessLevelEnum.Failure,
      undefined,
      undefined,
    );
    expect(result).toEqual({
      weaponDamage: undefined,
      defenderHitLocationDamage: 10,
      affectParryingHitLocation: false,
    });
  });

  it("should throw an error if defence success level is undefined for parry", () => {
    expect(() =>
      calculateDamages("parry", 10, AbilitySuccessLevelEnum.Success, undefined, 5, 5),
    ).toThrow(RqgError);
  });

  it("should throw an error if no damage calculating function is found for parry", () => {
    expect(() =>
      calculateDamages("parry", 10, "unsupported" as any, AbilitySuccessLevelEnum.Success, 5, 5),
    ).toThrow(RqgError);
  });
});

const getDamagedWeapon = exportedForTesting.getDamagedWeapon;

describe("getDamagedWeapon", () => {
  it("should return 'none' for dodge defense", () => {
    const result = getDamagedWeapon(
      "dodge",
      AbilitySuccessLevelEnum.Success,
      AbilitySuccessLevelEnum.Success,
    );
    expect(result).toBe("none");
  });

  it("should return 'parryWeapon' for parry defense with Success:Success", () => {
    const result = getDamagedWeapon(
      "parry",
      AbilitySuccessLevelEnum.Success,
      AbilitySuccessLevelEnum.Success,
    );
    expect(result).toBe("parryWeapon");
  });

  it("should return 'none' for parry defense with Crit:Failure", () => {
    const result = getDamagedWeapon(
      "parry",
      AbilitySuccessLevelEnum.Critical,
      AbilitySuccessLevelEnum.Failure,
    );
    expect(result).toBe("none");
  });
});

const applyDamageBonusToFormula = exportedForTesting.applyDamageBonusToFormula;

describe("applyDamageBonusToFormula", () => {
  const mockLocalize = vi.fn((key) => key);
  __setLocalizeFunction(mockLocalize);

  it("should return the formula without db if damageBonus is 0", () => {
    const result = applyDamageBonusToFormula("1d6 + db", "0");
    expect(result).toBe("1d6");
  });

  it("should replace db with 2d6 damageBonus", () => {
    const result = applyDamageBonusToFormula("1d6 + db", "2d6");
    expect(result).toBe("1d6 + 2d6[RQG.Roll.DamageRoll.DamageBonus]");
  });

  it("should replace db/2 with half 2d6 damageBonus", () => {
    const result = applyDamageBonusToFormula("1d6 + db/2", "2d6");
    expect(result).toBe("1d6 + 1d6[RQG.Roll.DamageRoll.DamageBonus]");
  });

  it("should replace db/2 with half 1d4 damageBonus v2", () => {
    const result = applyDamageBonusToFormula("1d6 + db/2", "1d4");
    expect(result).toBe("1d6 + 1d2[RQG.Roll.DamageRoll.DamageBonus]");
  });

  it("should handle odd dice numbers for db/2 with db 3d6", () => {
    const result = applyDamageBonusToFormula("1d6 + db/2", "3d6");
    expect(result).toBe("1d6 + (1d6+1d3)[RQG.Roll.DamageRoll.DamageBonus]");
  });

  it("should replace db/2 with half of 5d6", () => {
    const result = applyDamageBonusToFormula("1d6 + db/2", "5d6");
    expect(result).toBe("1d6 + (2d6+1d3)[RQG.Roll.DamageRoll.DamageBonus]");
  });

  it("should handle db/2 with negative db of -1d4", () => {
    const result = applyDamageBonusToFormula("1d6 + db/2", "-1d4");
    expect(result).toBe("1d6 + -1d2[RQG.Roll.DamageRoll.DamageBonus]");
  });

  it("should remove db if damageBonus is empty", () => {
    const result = applyDamageBonusToFormula("1d6 + db", "");
    expect(result).toBe("1d6");
  });

  it("should handle complex formulas with db", () => {
    const result = applyDamageBonusToFormula("1d6 + 2d4 + db", "1d8");
    expect(result).toBe("1d6 + 2d4 + 1d8[RQG.Roll.DamageRoll.DamageBonus]");
  });

  it("should handle complex formulas with db/2", () => {
    const result = applyDamageBonusToFormula("1d6 + 2d4 + db/2", "1d8");
    expect(result).toBe("1d6 + 2d4 + 1d4[RQG.Roll.DamageRoll.DamageBonus]");
  });
});

describe("getMasterOpponentModifier", () => {
  it("should return a modifier of 0 for both when both chances are 100", () => {
    const result = getMasterOpponentModifier(100, 100);
    expect(result).toEqual({ attackModifier: 0, defenceModifier: 0 });
  });

  it("should return a modifier of -50 for both when both chances are equal above 100", () => {
    const result = getMasterOpponentModifier(150, 150);
    expect(result).toEqual({ attackModifier: -50, defenceModifier: -50 });
  });

  it("should return a defenceModifier of -50 when attack chance is greater than defence chance (only attack above 100)", () => {
    const result = getMasterOpponentModifier(150, 100);
    expect(result).toEqual({ attackModifier: 0, defenceModifier: -50 });
  });

  it("should return an attackModifier of -50 when defence chance is greater than attack chance (only defence above 100)", () => {
    const result = getMasterOpponentModifier(100, 150);
    expect(result).toEqual({ attackModifier: -50, defenceModifier: 0 });
  });

  it("should return a modifier of 0 for both when both chances are less than 100", () => {
    const result = getMasterOpponentModifier(50, 50);
    expect(result).toEqual({ attackModifier: 0, defenceModifier: 0 });
  });

  it("should handle cases where attack chance is over 100 and defence chance is less than 100", () => {
    const result = getMasterOpponentModifier(150, 50);
    expect(result).toEqual({ attackModifier: 0, defenceModifier: -50 });
  });

  it("should handle cases where defence chance is over 100 and attack chance is less than 100", () => {
    const result = getMasterOpponentModifier(50, 150);
    expect(result).toEqual({ attackModifier: -50, defenceModifier: 0 });
  });

  it("should apply -50 to both when the attack chance is over 100 and the defence chance is lower, but over 100", () => {
    const result = getMasterOpponentModifier(150, 130);
    expect(result).toEqual({ attackModifier: -50, defenceModifier: -50 });
  });

  it("should apply -40 to both when the attack chance is over 100 and the defence chance is higher, and over 100", () => {
    const result = getMasterOpponentModifier(110, 140);
    expect(result).toEqual({ attackModifier: -40, defenceModifier: -40 });
  });
});
