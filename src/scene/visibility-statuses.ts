const visibilityStatusIds = new Set<string>();

/**
 * Re-tests token visibility when one of these statuses starts or ends. Core only does that for its
 * special statuses, so a status read by a detection mode needs registering here.
 */
export function registerVisibilityStatus(statusId: string): void {
  if (!visibilityStatusIds.size) {
    Hooks.on("applyTokenStatusEffect", (_token, id) => {
      if (visibilityStatusIds.has(id)) {
        canvas?.perception?.update({ refreshVision: true });
      }
    });
  }
  visibilityStatusIds.add(statusId);
  (CONFIG.specialStatusEffects as Record<string, string>)[statusId] = statusId;
}
