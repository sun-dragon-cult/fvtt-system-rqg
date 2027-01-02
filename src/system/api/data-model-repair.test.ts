import { describe, expect, it } from "vitest";
import { buildRepairUpdate, findErrors } from "./data-model-repair";

describe("findErrors", () => {
  it("doesn't count a missing value as an error", () => {
    const errors = findErrors(
      { links: [{ rqid: "i.rune.air-element", bonus: undefined }], points: undefined },
      { "links[].bonus": { type: "number", nullable: true }, points: { type: "number" } },
    );

    expect(errors).toEqual([]);
  });

  it("finds an invalid entry in a list of numbers", () => {
    const errors = findErrors({ wounds: [3, {}] }, { "wounds[]": { type: "number" } });

    expect(errors.map((error) => error.fieldPath)).toEqual(["wounds.1"]);
  });
});

describe("buildRepairUpdate", () => {
  it("keeps the other entries of a list", () => {
    const source = { wounds: [{}, 3, 2] };

    expect(buildRepairUpdate(source, [{ fieldPath: "wounds.0", value: 0 }])).toEqual({
      "system.wounds": [0, 3, 2],
    });
    expect(source.wounds).toEqual([{}, 3, 2]);
  });

  it("keeps the other fields of a list entry", () => {
    const source = { links: [{ rqid: "i.rune.air-element", bonus: "x" }, { rqid: "b" }] };

    expect(buildRepairUpdate(source, [{ fieldPath: "links[0].bonus", value: 5 }])).toEqual({
      "system.links": [{ rqid: "i.rune.air-element", bonus: 5 }, { rqid: "b" }],
    });
  });

  it("puts several fixes in the same list together", () => {
    expect(
      buildRepairUpdate({ usage: { oneHand: { values: ["a", 1, "b"] } } }, [
        { fieldPath: "usage.oneHand.values.0", value: 4 },
        { fieldPath: "usage.oneHand.values.2", value: 6 },
      ]),
    ).toEqual({ "system.usage.oneHand.values": [4, 1, 6] });
  });

  it("sets a field outside a list by its path", () => {
    expect(
      buildRepairUpdate({ hitPoints: { value: "x" }, duration: "temoral" }, [
        { fieldPath: "hitPoints.value", value: 0 },
        { fieldPath: "duration", value: "temporal" },
      ]),
    ).toEqual({ "system.hitPoints.value": 0, "system.duration": "temporal" });
  });
});
