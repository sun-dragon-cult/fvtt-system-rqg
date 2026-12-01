import { beforeEach, describe, expect, it, vi } from "vitest";

const base = vi.hoisted(() => {
  class Token {
    constructor(public document: unknown) {}
  }
  const g = globalThis as any;
  g.foundry = {
    ...g.foundry,
    canvas: { ...g.foundry?.canvas, placeables: { Token } },
  };
  return { Token };
});

import { darkWalkStatusId, initDarkWalk, isDarkWalking } from "./dark-walk";

function token(statuses: string[] = []) {
  return new base.Token({ hasStatusEffect: (id: string) => statuses.includes(id) });
}

function coreMode() {
  return { _canDetect: vi.fn((_source: unknown, _target: unknown) => true) };
}

describe("Dark Walk", () => {
  let modes: Record<string, ReturnType<typeof coreMode>>;

  beforeEach(() => {
    modes = {
      basicSight: coreMode(),
      feelTremor: coreMode(),
      lightPerception: coreMode(),
      powAura: coreMode(),
    };
    (globalThis as any).CONFIG = { Canvas: { detectionModes: modes } };
    initDarkWalk();
  });

  it("recognizes a token with the Dark Walk status", () => {
    expect(isDarkWalking(token([darkWalkStatusId]))).toBe(true);
    expect(isDarkWalking(token(["invisible"]))).toBe(false);
    expect(isDarkWalking({})).toBe(false);
  });

  it.each(["basicSight", "feelTremor"])("hides a Dark Walker from %s", (id) => {
    expect(modes[id]!._canDetect({}, token([darkWalkStatusId]))).toBe(false);
  });

  it.each(["basicSight", "feelTremor"])("leaves %s as core has it for others", (id) => {
    expect(modes[id]!._canDetect({}, token())).toBe(true);
  });

  it("still lets light perception see a Dark Walker standing in light", () => {
    expect(modes["lightPerception"]!._canDetect({}, token([darkWalkStatusId]))).toBe(true);
  });
});
