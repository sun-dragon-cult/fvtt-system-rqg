const { Token } = foundry.canvas.placeables;

/** Status of a token under Dark Walk, set by the spell's effect. */
export const darkWalkStatusId = "darkWalk";

/** Detection modes that find a token in darkness or shadow: seeing in the dark and Earthsense. */
const darkWalkBlindModeIds = ["basicSight", "feelTremor"] as const;

type CanDetect = (visionSource: unknown, target: unknown) => boolean;
type TestPoint = (
  visionSource: unknown,
  mode: unknown,
  target: unknown,
  test: { point: Canvas.ElevatedPoint },
) => boolean;
type LightSource = { origin: Canvas.Point; data: { bright: number } };

export function isDarkWalking(target: unknown): boolean {
  return target instanceof Token && target.document.hasStatusEffect(darkWalkStatusId);
}

/**
 * Full light, where a Dark Walker is seen: a light's bright radius, or the scene's global light when
 * it is bright or it is full day. Dim light is shadow (RBM p.40: even a haze in sunlight will do).
 */
export function isInBrightLight(point: Canvas.ElevatedPoint): boolean {
  const effects = canvas!.effects!;
  const fullDay = effects.getDarknessLevel(point) === 0;
  const GlobalLightSource = foundry.canvas.sources.GlobalLightSource;
  return effects.testInsideLight(point, {
    condition: (source: unknown) => {
      const { origin, data } = source as LightSource;
      if (source instanceof GlobalLightSource) {
        return data.bright > 0 || fullDay;
      }
      return data.bright > 0 && Math.hypot(point.x - origin.x, point.y - origin.y) <= data.bright;
    },
  });
}

/** Hides a token with the Dark Walk status in darkness or shadow (RBM p.40). */
export function initDarkWalk(): void {
  // Core only re-tests visibility when a special status changes, e.g. when the spell ends
  (CONFIG.specialStatusEffects as Record<string, string>)["DARK_WALK"] = darkWalkStatusId;
  Hooks.on("applyTokenStatusEffect", (_token, statusId) => {
    if (statusId === darkWalkStatusId) {
      canvas?.perception?.update({ refreshVision: true });
    }
  });

  const modes = CONFIG.Canvas.detectionModes as unknown as Record<string, object | undefined>;
  // _canDetect and _testPoint are protected; wrapping the core instances keeps other modules' changes
  for (const id of darkWalkBlindModeIds) {
    const mode = modes[id] as { _canDetect: CanDetect } | undefined;
    if (!mode) {
      continue;
    }
    const canDetect = mode._canDetect.bind(mode);
    mode._canDetect = (visionSource, target) =>
      !isDarkWalking(target) && canDetect(visionSource, target);
  }

  const lightPerception = modes["lightPerception"] as { _testPoint: TestPoint } | undefined;
  if (lightPerception) {
    const testPoint = lightPerception._testPoint.bind(lightPerception);
    lightPerception._testPoint = (visionSource, mode, target, test) =>
      testPoint(visionSource, mode, target, test) &&
      (!isDarkWalking(target) || isInBrightLight(test.point));
  }
}
