type Point = { x: number; y: number };

/** What the user is picking: how it is drawn, and what a click means. */
export type CanvasPick<T> = {
  /** Draw it with the pointer at a point; also called again with the same one by `redraw`. */
  draw: (pointer: Point) => void;
  /** A left click: what was picked, or undefined to go on. */
  click: (point: Point) => T | undefined;
  /** A right click: true when it took something back. Otherwise, and without this, it cancels. */
  takeBack?: () => boolean;
  /** The pick is over, whether something was picked or not. */
  end?: () => void;
};

/** How far the pointer may move, in screen pixels, for a right click not to be a drag. */
const maxClickMovement = 5;

/**
 * Let the user pick something by clicking on the canvas, with the pointer snapped by `snap` unless
 * Shift is held, as in Foundry's own placement. `start` gets the overlay to draw on. Resolves to
 * what `click` gives, or undefined when cancelled: by a right click, Escape, `signal` or the scene
 * closing. A right drag pans as usual.
 */
export function pickOnCanvas<T>(
  snap: (point: Point) => Point,
  signal: AbortSignal | undefined,
  start: (overlay: PIXI.Graphics, redraw: () => void) => CanvasPick<T>,
): Promise<T | undefined> {
  // Covers the canvas and takes the clicks itself, so they don't select or drag tokens below
  const overlay = new PIXI.Graphics();
  overlay.eventMode = "static";
  overlay.cursor = "crosshair";
  overlay.hitArea = canvas!.dimensions!.rect;
  canvas!.controls!.addChild(overlay);

  const pointer = (): Point => {
    const position = { x: canvas!.mousePosition.x, y: canvas!.mousePosition.y };
    return game.keyboard?.isModifierActive("SHIFT") ? position : snap(position);
  };
  let drawnAt = pointer();
  const drawAt = (point: Point) => {
    drawnAt = point;
    pick.draw(point);
  };
  const pick = start(overlay, () => drawAt(drawnAt));

  return new Promise((resolve) => {
    let rightDownAt: Point | undefined;
    const finish = (result: T | undefined) => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("keydown", onShift);
      document.removeEventListener("keyup", onShift);
      Hooks.off("canvasTearDown", cancel);
      signal?.removeEventListener("abort", cancel);
      pick.end?.();
      if (!overlay.destroyed) {
        overlay.destroy({ children: true });
      }
      resolve(result);
    };
    const cancel = () => finish(undefined);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        cancel();
      }
    };
    const onShift = (event: KeyboardEvent) => {
      if (event.key === "Shift" && !event.repeat) {
        drawAt(pointer());
      }
    };
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("keydown", onShift);
    document.addEventListener("keyup", onShift);
    Hooks.once("canvasTearDown", cancel);
    signal?.addEventListener("abort", cancel, { once: true });

    overlay.on("pointermove", () => {
      const point = pointer();
      if (point.x !== drawnAt.x || point.y !== drawnAt.y) {
        drawAt(point);
      }
    });
    overlay.on("pointerdown", (event: PIXI.FederatedPointerEvent) => {
      event.stopPropagation();
      if (event.button === 2) {
        rightDownAt = { x: event.global.x, y: event.global.y };
      } else if (event.button === 0) {
        const point = pointer();
        const picked = pick.click(point);
        if (picked === undefined) {
          drawAt(point);
        } else {
          finish(picked);
        }
      }
    });
    overlay.on("rightup", (event: PIXI.FederatedPointerEvent) => {
      const moved = rightDownAt
        ? Math.hypot(event.global.x - rightDownAt.x, event.global.y - rightDownAt.y)
        : Infinity;
      rightDownAt = undefined;
      if (moved >= maxClickMovement) {
        return;
      }
      if (pick.takeBack?.()) {
        drawAt(pointer());
      } else {
        cancel();
      }
    });
    drawAt(drawnAt);
  });
}
