import type { DeepPartial } from "fvtt-types/utils";
import { getDefaultRollMode, getSelectedRollModeFromClickEvent } from "./roll-mode";
import type { PreparedRoll } from "../../rolls/roll-preparation";
import { showPreparedRoll } from "./prepared-roll-view";
import { createSpellAbout } from "./spell-about";
import type { RqgItem } from "@items/rqg-item.ts";

type LivePreviewFormBehaviorConfig = {
  submitButtonSelectorForBlurGuard?: string;
  updateLivePreview: () => void;
  onCommittedFormChange?: (event: Event) => boolean | void;
  shouldRerenderOnCommittedChange?: (event: Event) => boolean;
};

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export abstract class RqgInteractiveRollApplicationBase extends HandlebarsApplicationMixin(
  ApplicationV2<any>,
) {
  private _skipNextChangeRerender = false;
  private _livePreviewHandlersBoundTo?: HTMLFormElement;
  private _targetHookId: number | undefined;
  protected rollMode: foundry.dice.Roll.Mode = getDefaultRollMode();
  /** What the `rqg.prepare…` hooks make of the roll as the form stands. */
  protected prepared: PreparedRoll | undefined;

  /**
   * The user's targets changed while this dialog is open. Override to keep target-dependent UI in
   * step; dialogs that don't care inherit a no-op. Patch in place where the affected markup
   * is text or a disabled state; re-render where it isn't, e.g. a select whose options come from
   * the target - a re-render costs the focus of whatever field is being typed into.
   */
  protected onUserTargetsChanged(): void {}

  protected onRollModeParentClick(_event: MouseEvent): void {
    // Subclasses can opt in by overriding applySelectedRollMode.
    const newRollMode = getSelectedRollModeFromClickEvent(_event);
    if (!newRollMode) {
      return;
    }

    const changed = this.applySelectedRollMode(newRollMode);
    if (changed) {
      this.render();
    }
  }

  protected applySelectedRollMode(_rollMode: foundry.dice.Roll.Mode): boolean {
    if (this.rollMode === _rollMode) {
      return false;
    }

    this.rollMode = _rollMode;
    return true;
  }

  protected abstract getLivePreviewFormBehaviorConfig(): LivePreviewFormBehaviorConfig;

  protected override _onClickAction(
    event: PointerEvent,
    target: foundry.applications.api.ApplicationV2.ActionTarget,
  ): void {
    if (target.dataset["action"] === "rollMode") {
      this.onRollModeParentClick(event as MouseEvent);
      return;
    }

    super._onClickAction(event, target);
  }

  private bindLivePreviewHandlers(element: HTMLFormElement): void {
    if (this._livePreviewHandlersBoundTo === element) {
      return;
    }

    element.addEventListener("pointerdown", (event) => this.onPointerDownForBlurGuard(event));
    // A blur's change comes before the click; without one the guard would eat the next real change
    element.addEventListener("click", () => (this._skipNextChangeRerender = false));
    element.addEventListener("input", () => this.onLivePreviewInput());
    this._livePreviewHandlersBoundTo = element;
  }

  private onPointerDownForBlurGuard(event: PointerEvent): void {
    const selector = this.getLivePreviewFormBehaviorConfig().submitButtonSelectorForBlurGuard;
    if (!selector) {
      return;
    }

    const target = event.target;
    if (target instanceof Element && target.closest(selector)) {
      this._skipNextChangeRerender = true;
    }
  }

  private onLivePreviewInput(): void {
    this.getLivePreviewFormBehaviorConfig().updateLivePreview();
  }

  /** Show a new prepared roll in place, without a re-render. */
  protected updatePreparedRoll(prepared: PreparedRoll | undefined): void {
    this.prepared = prepared;
    this.showPrepared();
  }

  private showPrepared(): void {
    const selector = this.getLivePreviewFormBehaviorConfig().submitButtonSelectorForBlurGuard;
    if (this.element && selector) {
      showPreparedRoll(this.element, this.prepared, selector);
    }
  }

  /**
   * Let the spell's name open what there is to tell about it, below the header. That is added once:
   * outside the parts, a re-render leaves it open. The name is redrawn with the header.
   */
  protected showSpellAbout(spell: RqgItem): void {
    const header = this.element.querySelector(".roll-header");
    const name = header?.querySelector(".main-header");
    if (!header || !name || name.querySelector("button")) {
      return;
    }
    let about = this.element.querySelector<HTMLDetailsElement>(".spell-about");
    if (!about) {
      about = createSpellAbout(spell);
      header.after(about);
    }
    const details = about;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "spell-about-toggle";
    button.ariaExpanded = String(details.open);
    button.append(...name.childNodes);
    button.addEventListener("click", () => {
      details.open = !details.open;
      button.ariaExpanded = String(details.open);
    });
    // Leaving an edited field would redraw the header, and the name with it, in the middle of a click
    button.addEventListener("mousedown", (event) => event.preventDefault());
    name.append(button);
  }

  /** Update the footer target% in place, without a re-render. */
  protected updateTotalChanceDisplay(totalChance: number): void {
    const totalChanceElement = this.element.querySelector<HTMLElement>("[data-total-chance]");
    if (totalChanceElement) {
      totalChanceElement.textContent = `${totalChance}%`;
    }
  }

  override get element(): HTMLFormElement {
    return super.element as HTMLFormElement;
  }

  protected override async _onRender(
    context: DeepPartial<any>,
    options: DeepPartial<foundry.applications.api.ApplicationV2.RenderOptions>,
  ): Promise<void> {
    await super._onRender(context, options);
    this.bindLivePreviewHandlers(this.element);
    this.bindUserTargetHook();
    this.showPrepared();
  }

  private bindUserTargetHook(): void {
    if (this._targetHookId != null) {
      return;
    }
    // Fires for every user's targeting, so react only to this one's.
    this._targetHookId = Hooks.on("targetToken", (user: User) => {
      if (user?.id === game.user?.id) {
        this.onUserTargetsChanged();
      }
    }) as unknown as number;
  }

  protected override _onClose(
    options: DeepPartial<foundry.applications.api.ApplicationV2.RenderOptions>,
  ): void {
    if (this._targetHookId != null) {
      Hooks.off("targetToken", this._targetHookId);
      this._targetHookId = undefined;
    }
    super._onClose(options);
  }

  protected override _onChangeForm(
    formConfig: foundry.applications.api.ApplicationV2.FormConfiguration,
    event: Event,
  ): void {
    if (this._skipNextChangeRerender) {
      this._skipNextChangeRerender = false;
      return;
    }

    const behaviorConfig = this.getLivePreviewFormBehaviorConfig();
    const committedChangeResult = behaviorConfig.onCommittedFormChange?.(event);
    super._onChangeForm(formConfig, event);

    const shouldRerender =
      committedChangeResult === false
        ? false
        : (behaviorConfig.shouldRerenderOnCommittedChange?.(event) ?? true);
    if (shouldRerender) {
      this.render();
    }
  }
}
