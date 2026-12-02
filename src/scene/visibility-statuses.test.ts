import { describe, expect, it, vi } from "vitest";

const hooks = new Map<string, (...args: unknown[]) => void>();
(globalThis as any).Hooks = {
  on: (name: string, fn: (...args: unknown[]) => void) => hooks.set(name, fn),
};
(globalThis as any).CONFIG = { specialStatusEffects: {} };

import { registerVisibilityStatus } from "./visibility-statuses";

describe("registerVisibilityStatus", () => {
  it("re-tests visibility when a registered status starts or ends", () => {
    registerVisibilityStatus("darkWalk");
    registerVisibilityStatus("discorporate");
    expect(Object.values((globalThis as any).CONFIG.specialStatusEffects)).toEqual([
      "darkWalk",
      "discorporate",
    ]);

    const update = vi.fn();
    (globalThis as any).canvas = { perception: { update } };
    hooks.get("applyTokenStatusEffect")?.({}, "invisible", true);
    expect(update).not.toHaveBeenCalled();
    hooks.get("applyTokenStatusEffect")?.({}, "darkWalk", false);
    hooks.get("applyTokenStatusEffect")?.({}, "discorporate", true);
    expect(update).toHaveBeenCalledTimes(2);
    expect(update).toHaveBeenCalledWith({ refreshVision: true });
  });
});
