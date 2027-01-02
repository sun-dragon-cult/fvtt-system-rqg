import { describe, expect, it } from "vitest";
import type { HitLocationItem } from "@item-model/hit-location-data-model.ts";
import type { WeaponItem } from "@item-model/weapon-data-model.ts";
import { getWeaponHitLocations } from "./parry-hit-location";

function hitLocation(id: string, hitLocationType: string, connectedTo = ""): HitLocationItem {
  return {
    name: id.replace("-", " ").replace(/^./, (c) => c.toUpperCase()),
    flags: { rqg: { documentRqidFlags: { id: `i.hit-location.${id}` } } },
    system: { hitLocationType, connectedTo: connectedTo && `i.hit-location.${connectedTo}` },
  } as unknown as HitLocationItem;
}

const body = [
  hitLocation("head", "head"),
  hitLocation("chest", "chest"),
  hitLocation("abdomen", "abdomen"),
];
const wingedHumanoid = [
  ...body,
  hitLocation("left-wing", "limb", "chest"),
  hitLocation("left-arm", "limb", "chest"),
  hitLocation("right-arm", "limb", "chest"),
  hitLocation("left-leg", "limb", "abdomen"),
  hitLocation("right-leg", "limb", "abdomen"),
];
const quadruped = [
  ...body,
  hitLocation("left-foreleg", "limb", "chest"),
  hitLocation("left-hindleg", "limb", "abdomen"),
];
const naturalWeapon = (hitPointLocation: string) =>
  ({ system: { isNatural: true, hitPointLocation } }) as unknown as WeaponItem;
const sword = { system: { isNatural: false, hitPointLocation: "" } } as unknown as WeaponItem;

describe("getWeaponHitLocations", () => {
  const names = (...args: Parameters<typeof getWeaponHitLocations>) =>
    getWeaponHitLocations(...args).map((location) => location.name);

  it("is an arm for a held weapon or shield", () => {
    expect(names(wingedHumanoid, sword)).toEqual(["Left arm", "Right arm"]);
    expect(names(wingedHumanoid, undefined)).toEqual(["Left arm", "Right arm"]);
  });

  it("is a limb at the chest for a creature without arms", () => {
    expect(names(quadruped, sword)).toEqual(["Left foreleg"]);
  });

  it("is where a natural weapon says it is", () => {
    expect(names(wingedHumanoid, naturalWeapon("head"))).toEqual(["Head"]);
    expect(names(quadruped, naturalWeapon(" Leg "))).toEqual(["Left foreleg", "Left hindleg"]);
  });

  it("is unknown when a natural weapon's location is missing or not found", () => {
    expect(names(wingedHumanoid, naturalWeapon(""))).toEqual([]);
    expect(names(wingedHumanoid, naturalWeapon("---"))).toEqual([]);
  });
});
