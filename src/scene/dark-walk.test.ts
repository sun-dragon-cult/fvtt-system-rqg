import { beforeEach, describe, expect, it, vi } from "vitest";

const base = vi.hoisted(() => {
  class Token {
    constructor(public document: unknown) {}
  }
  class GlobalLightSource {
    constructor(public data: { bright: number }) {}
  }
  const g = globalThis as any;
  g.foundry = {
    ...g.foundry,
    canvas: { ...g.foundry?.canvas, placeables: { Token }, sources: { GlobalLightSource } },
  };
  return { Token, GlobalLightSource };
});

import { darkWalkStatusId, initDarkWalk, isDarkWalking, isInBrightLight } from "./dark-walk";

function token(statuses: string[] = []) {
  return new base.Token({ hasStatusEffect: (id: string) => statuses.includes(id) });
}

function pointLight(bright: number) {
  return { origin: { x: 0, y: 0 }, data: { bright } };
}

/** Lights at the test point, as core's testInsideLight would find them, and the darkness level. */
function scene(lights: unknown[], darknessLevel = 1) {
  (globalThis as any).canvas = {
    effects: {
      getDarknessLevel: () => darknessLevel,
      testInsideLight: (_point: unknown, { condition }: { condition: (s: unknown) => boolean }) =>
        lights.some((light) => condition(light)),
    },
  };
}

const point = { x: 300, y: 400, elevation: 0 };

const hooks = new Map<string, (...args: unknown[]) => void>();
(globalThis as any).Hooks = {
  on: (name: string, fn: (...args: unknown[]) => void) => hooks.set(name, fn),
};

describe("Dark Walk", () => {
  let modes: Record<string, any>;

  beforeEach(() => {
    modes = {
      basicSight: { _canDetect: vi.fn((_s: unknown, _t: unknown) => true) },
      feelTremor: { _canDetect: vi.fn((_s: unknown, _t: unknown) => true) },
      // Core's light perception only passes points inside some light
      lightPerception: { _testPoint: vi.fn((..._args: unknown[]) => true) },
    };
    hooks.clear();
    (globalThis as any).CONFIG = { Canvas: { detectionModes: modes }, specialStatusEffects: {} };
    initDarkWalk();
  });

  it("re-tests visibility when the Dark Walk status starts or ends", () => {
    expect(Object.values((globalThis as any).CONFIG.specialStatusEffects)).toContain(
      darkWalkStatusId,
    );
    const update = vi.fn();
    (globalThis as any).canvas = { perception: { update } };
    hooks.get("applyTokenStatusEffect")?.({}, "invisible", true);
    expect(update).not.toHaveBeenCalled();
    hooks.get("applyTokenStatusEffect")?.({}, darkWalkStatusId, false);
    expect(update).toHaveBeenCalledWith({ refreshVision: true });
  });

  it("recognizes a token with the Dark Walk status", () => {
    expect(isDarkWalking(token([darkWalkStatusId]))).toBe(true);
    expect(isDarkWalking(token(["invisible"]))).toBe(false);
    expect(isDarkWalking({})).toBe(false);
  });

  it.each(["basicSight", "feelTremor"])("hides a Dark Walker from %s", (id) => {
    expect(modes[id]._canDetect({}, token([darkWalkStatusId]))).toBe(false);
    expect(modes[id]._canDetect({}, token())).toBe(true);
  });

  describe("light perception", () => {
    const sees = (target: unknown) =>
      modes["lightPerception"]._testPoint({}, {}, target, { point });

    it("sees a Dark Walker in a light's bright radius", () => {
      scene([pointLight(500)]);
      expect(sees(token([darkWalkStatusId]))).toBe(true);
    });

    it("doesn't see a Dark Walker in dim light, which is shadow", () => {
      scene([pointLight(100)]);
      expect(sees(token([darkWalkStatusId]))).toBe(false);
    });

    it("still sees others in dim light", () => {
      scene([pointLight(100)]);
      expect(sees(token())).toBe(true);
    });

    it("sees a Dark Walker in bright global light", () => {
      scene([new base.GlobalLightSource({ bright: 1000 })]);
      expect(sees(token([darkWalkStatusId]))).toBe(true);
    });

    it("sees a Dark Walker in dim global light at full day", () => {
      scene([new base.GlobalLightSource({ bright: 0 })], 0);
      expect(sees(token([darkWalkStatusId]))).toBe(true);
    });

    it("doesn't see a Dark Walker in dim global light at night", () => {
      scene([new base.GlobalLightSource({ bright: 0 })], 0.7);
      expect(sees(token([darkWalkStatusId]))).toBe(false);
    });

    it("keeps core's own test", () => {
      scene([pointLight(500)]);
      modes["lightPerception"] = { _testPoint: vi.fn(() => false) };
      (globalThis as any).CONFIG = { Canvas: { detectionModes: modes }, specialStatusEffects: {} };
      initDarkWalk();
      expect(sees(token())).toBe(false);
    });
  });

  it("doesn't count a dim-only light as bright, even at its center", () => {
    scene([{ origin: point, data: { bright: 0 } }]);
    expect(isInBrightLight(point)).toBe(false);
  });

  it("measures the bright radius from the light's origin", () => {
    scene([pointLight(499)]);
    expect(isInBrightLight(point)).toBe(false);
    scene([pointLight(500)]);
    expect(isInBrightLight(point)).toBe(true);
  });
});
