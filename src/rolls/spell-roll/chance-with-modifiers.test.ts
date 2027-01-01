import { expect, it } from "vitest";
import { chanceWithModifiers } from "./chance-with-modifiers";

it("adds the modifiers, counts what isn't a number as 0, and stops at 0", () => {
  expect(chanceWithModifiers(55, [{ value: 20 }, { value: -10 }, { value: "5" }])).toBe(70);
  expect(chanceWithModifiers(55, [{ value: undefined }, { value: "x" }])).toBe(55);
  expect(chanceWithModifiers(55, [{ value: -80 }])).toBe(0);
  expect(chanceWithModifiers(Number.NaN, [{ value: 10 }])).toBe(10);
  expect(chanceWithModifiers(undefined)).toBe(0);
});
