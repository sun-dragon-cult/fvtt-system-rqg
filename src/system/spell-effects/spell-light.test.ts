import { describe, expect, it } from "vitest";
import { ambientLightData, normalizedRotation } from "./spell-light";
import { guardedLight } from "./spell-behavior";

describe("ambientLightData", () => {
  const point = { x: 300, y: 200 };

  it("lights the spell's bright and dim radii in the scene's own units", () => {
    const data = ambientLightData(
      { brightMeters: 10, dimMeters: 24 },
      point,
      0,
      { units: "m" },
      "Light (Harmast)",
    );
    expect(data["config"]).toMatchObject({ bright: 10, dim: 24 });
    const feet = ambientLightData(
      { brightMeters: 3.048, dimMeters: 6.096 },
      point,
      0,
      { units: "ft" },
      "Light",
    );
    expect((feet["config"] as any).bright).toBeCloseTo(10);
    expect((feet["config"] as any).dim).toBeCloseTo(20);
  });

  it("lights no dim light beyond the bright without a dim radius", () => {
    const data = ambientLightData({ brightMeters: 10 }, point, 0, { units: "m" }, "Light");
    expect(data["config"]).toMatchObject({ bright: 10, dim: 10 });
  });

  it("aims a cone and keeps the color and what holds it", () => {
    const data = ambientLightData(
      { brightMeters: 12, dimMeters: 26, angle: 180, color: "#ffeecc" },
      point,
      90,
      { units: "m" },
      "Lantern (Harmast)",
      "Actor.a.ActiveEffect.e",
    );
    expect(data).toMatchObject({
      name: "Lantern (Harmast)",
      x: 300,
      y: 200,
      rotation: 90,
      config: { bright: 12, dim: 26, angle: 180, color: "#ffeecc" },
      flags: { rqg: { heldBy: "Actor.a.ActiveEffect.e" } },
    });
  });
});

describe("normalizedRotation", () => {
  it("wraps into 0 to 360 and ignores what isn't a number", () => {
    expect(normalizedRotation(-90)).toBe(270);
    expect(normalizedRotation(450)).toBe(90);
    expect(normalizedRotation("up")).toBe(0);
    expect(normalizedRotation(undefined)).toBe(0);
  });
});

describe("guardedLight", () => {
  it("gives a full circle unless the angle is usable", () => {
    expect(guardedLight({ brightMeters: 10, dimMeters: 24 })).toEqual({
      brightMeters: 10,
      dimMeters: 24,
      angle: 360,
    });
    expect(guardedLight({ brightMeters: 12, angle: 180, color: "#fff" })).toEqual({
      brightMeters: 12,
      dimMeters: 12,
      angle: 180,
      color: "#fff",
    });
    expect(guardedLight({ brightMeters: 10, angle: 500 })?.angle).toBe(360);
  });

  it("keeps the dim radius out to at least the bright one", () => {
    expect(guardedLight({ brightMeters: 10, dimMeters: 5 })).toMatchObject({ dimMeters: 10 });
    expect(guardedLight({ brightMeters: 0, dimMeters: 5 })).toMatchObject({
      brightMeters: 0,
      dimMeters: 5,
    });
  });

  it("has no light without a usable radius", () => {
    expect(guardedLight(undefined)).toBeUndefined();
    expect(guardedLight({ brightMeters: 0 })).toBeUndefined();
    expect(guardedLight({ brightMeters: Number.NaN, dimMeters: -1 })).toBeUndefined();
  });
});
