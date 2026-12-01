const { Token } = foundry.canvas.placeables;

/** Status of a token under Dark Walk, set by the spell's effect. */
export const darkWalkStatusId = "darkWalk";

/**
 * Detection modes that find a token in darkness or shadow: seeing in the dark and Earthsense
 * (RBM p.40). Light perception is left alone, so a Dark Walker standing in light is still seen.
 */
const darkWalkBlindModeIds = ["basicSight", "feelTremor"] as const;

type CanDetect = (visionSource: unknown, target: unknown) => boolean;

export function isDarkWalking(target: unknown): boolean {
  return target instanceof Token && target.document.hasStatusEffect(darkWalkStatusId);
}

export function initDarkWalk(): void {
  for (const id of darkWalkBlindModeIds) {
    // _canDetect is protected; wrapping the core instance keeps other modules' changes to it
    const mode = CONFIG.Canvas.detectionModes[id] as unknown as
      { _canDetect: CanDetect } | undefined;
    if (!mode) {
      continue;
    }
    const canDetect = mode._canDetect.bind(mode);
    mode._canDetect = (visionSource, target) =>
      !isDarkWalking(target) && canDetect(visionSource, target);
  }
}
