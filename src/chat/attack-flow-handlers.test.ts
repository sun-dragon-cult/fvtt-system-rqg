import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import uiContent from "../../static/i18n/en/uiContent.json";
import { getBasicOutcomeDescription } from "./attack-flow-handlers";
import { AbilitySuccessLevelEnum } from "../rolls/ability-roll/ability-roll.defs";
import { DamageDegree } from "../system/combat-calculations.defs";

const { Critical, Special, Failure, Fumble } = AbilitySuccessLevelEnum;

describe("getBasicOutcomeDescription", () => {
  beforeEach(() => {
    const format = (key: string, data: Record<string, string> = {}) => {
      const text = key.split(".").reduce((node: any, part) => node?.[part], uiContent);
      return String(text).replace(/\{(\w+)\}/g, (_, name) => data[name] ?? `{${name}}`);
    };
    vi.stubGlobal("game", { i18n: { format } });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("names the damage of an ordinary critical", () => {
    const text = getBasicOutcomeDescription(
      "ignore",
      Critical,
      undefined,
      DamageDegree.MaxSpecial,
      false,
    );
    expect(text).toContain("inflicts max special damage.");
    expect(text).not.toContain("This missile");
  });

  it.each([
    ["dodge", Critical, DamageDegree.MaxNormal, "max normal damage"],
    ["ignore", Critical, DamageDegree.Normal, "normal damage"],
    ["ignore", Special, DamageDegree.Normal, "normal damage"],
  ] as const)("names the reduced damage (%s, attack %s)", (defence, attack, degree, damage) => {
    const text = getBasicOutcomeDescription(defence, attack, Failure, degree, false);
    expect(text).toContain(` ${damage}`);
    expect(text).toMatch(/This missile can’t do special damage\.$/);
    expect(text.replace(/This missile.*/, "")).not.toContain("special");
  });

  it("says that a parried bow takes no damage", () => {
    const text = (attack: AbilitySuccessLevelEnum) =>
      getBasicOutcomeDescription("parry", attack, Critical, DamageDegree.None, true);
    expect(text(Failure)).toContain("parried or deflected");
    expect(text(Fumble)).toContain("Fumbles table");
    expect(text(Fumble)).toContain("takes no damage");
  });
});
