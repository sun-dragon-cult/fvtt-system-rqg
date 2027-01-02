import { describe, expect, it } from "vitest";
import type { HitLocationItem } from "@item-model/hit-location-data-model.ts";
import { getAdjacentHitLocations } from "./adjacent-hit-location";

function hitLocation(name: string, hitLocationType: string, connectedTo = ""): HitLocationItem {
  return {
    name,
    flags: { rqg: { documentRqidFlags: { id: `i.hit-location.${name}` } } },
    system: { hitLocationType, connectedTo: connectedTo && `i.hit-location.${connectedTo}` },
  } as unknown as HitLocationItem;
}

const humanoid = [
  hitLocation("head", "head"),
  hitLocation("chest", "chest"),
  hitLocation("abdomen", "abdomen"),
  hitLocation("left-arm", "limb", "chest"),
  hitLocation("right-arm", "limb", "chest"),
  hitLocation("left-leg", "limb", "abdomen"),
  hitLocation("right-leg", "limb", "abdomen"),
];

describe("getAdjacentHitLocations", () => {
  it.each([
    ["chest", ["left-arm", "right-arm", "head", "abdomen"]],
    ["abdomen", ["left-leg", "right-leg", "chest"]],
    ["head", ["chest"]],
    ["left-arm", ["chest"]],
    ["right-leg", ["abdomen"]],
  ])("finds what is next to the %s", (rolled, expected) => {
    const location = humanoid.find((l) => l.name === rolled)!;
    expect(getAdjacentHitLocations(humanoid, location).map((l) => l.name)).toEqual(expected);
  });

  it("finds nothing next to a location without connections", () => {
    const unknown = hitLocation("tail", "limb");
    expect(getAdjacentHitLocations([...humanoid, unknown], unknown)).toEqual([]);
  });
});
