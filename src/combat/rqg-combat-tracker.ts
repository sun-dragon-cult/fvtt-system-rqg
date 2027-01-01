import { getCombatantsSharingToken } from "./combatant-utils";
import { getDomDataset, getRequiredDomDataset, isFoundryElementInstanceOf } from "../system/util";
import { templatePaths } from "../system/load-handlebars-templates";
import type { RqgActor } from "@actors/rqg-actor.ts";
import { spellEffectDetails, spellEffectHudEntries } from "../foundry-ui/token-hud-spell-effects";
import { actsWhileActive, spellBehaviorForEffect } from "../system/spell-effects/spell-behavior";
import type { RqgContextMenuEntry } from "../foundry-ui/rqg-context-menu";

import CombatTracker = foundry.applications.sidebar.tabs.CombatTracker;

type RqgCombatContextMenuEntry = Omit<RqgContextMenuEntry, "onClick"> & {
  onClick: (_event: Event, target: HTMLElement) => unknown | Promise<unknown>;
};

export class RqgCombatTracker<
  RenderContext extends CombatTracker.RenderContext = CombatTracker.RenderContext,
  Configuration extends CombatTracker.Configuration = CombatTracker.Configuration,
  RenderOptions extends CombatTracker.RenderOptions = CombatTracker.RenderOptions,
> extends CombatTracker<RenderContext, Configuration, RenderOptions> {
  static init() {
    Hooks.on("ready", () => {
      // one listener for sidebar combat & popped out combat
      document.addEventListener("change", RqgCombatTracker.editSRHandler);
      document.addEventListener("pointerenter", RqgCombatTracker.onHoverEffects, { capture: true });
    });
  }

  /** @override */
  static override PARTS = {
    header: {
      template: templatePaths.combatHeader,
    },
    tracker: {
      template: templatePaths.combatTracker,
    },
    footer: {
      template: "templates/sidebar/tabs/combat/footer.hbs",
    },
  };

  static override DEFAULT_OPTIONS = {
    actions: {
      activateFirstTurn: RqgCombatTracker._activateFirstTurnAction,
    },
  };

  /**
   * The token's owners also see what core's tooltip only names: a spell's time left and its note.
   * Added when hovering, before the tooltip is shown: the time left changes without a render.
   */
  private static onHoverEffects(event: PointerEvent): void {
    const effects = event.target;
    if (!(effects instanceof HTMLElement) || !effects.matches(".combat-tracker .token-effects")) {
      return;
    }
    const combatantId = effects.closest<HTMLElement>("[data-combatant-id]")?.dataset["combatantId"];
    const combatant = game.combats?.contents
      .map((combat) => combat.combatants.get(combatantId ?? ""))
      .find((found) => !!found);
    const actor = combatant?.actor as RqgActor | null | undefined;
    const tooltip = effects.dataset["tooltipHtml"];
    if (actor?.isOwner && tooltip) {
      effects.dataset["tooltipHtml"] = RqgCombatTracker.addSpellDetails(tooltip, actor);
    }
  }

  private static addSpellDetails(tooltip: string, actor: RqgActor): string {
    const spellEffects = (actor.appliedEffects as any[]).filter((effect) => effect.system?.spell);
    const entries = spellEffectHudEntries(spellEffects, actor, (effect) =>
      actsWhileActive(spellBehaviorForEffect(effect)),
    );
    const template = document.createElement("template");
    template.innerHTML = tooltip;
    for (const row of template.content.querySelectorAll("li")) {
      const name = row.querySelector("span");
      // Only the title holds the name once the details have been added
      const effectName = (name?.querySelector("strong") ?? name)?.textContent;
      const index = entries.findIndex((entry) => entry.name === effectName);
      if (!name || index < 0) {
        continue;
      }
      // Taken out, so that two effects with the same name get their own details
      const [entry] = entries.splice(index, 1);
      const title = document.createElement("strong");
      title.textContent = entry!.name;
      row.classList.add("spell-effect-details");
      name.replaceChildren(
        title,
        ...spellEffectDetails(entry!).flatMap((line) => [document.createElement("br"), line]),
      );
    }
    return template.innerHTML;
  }

  override async _onToggleDefeatedStatus(combatant: Combatant.Stored): Promise<void> {
    const isDefeated = !combatant.isDefeated;

    // --- start RQG code --- replace the updating to update all combatants sharing a token
    const combatantsSharingToken = getCombatantsSharingToken(combatant);
    const combat = combatant.parent;
    const updates = combatantsSharingToken.map((combatant) => ({
      _id: combatant.id,
      defeated: isDefeated,
    }));
    combat?.updateEmbeddedDocuments("Combatant", updates);
    // --- end RQG code ---

    const defeatedId = CONFIG.specialStatusEffects.DEFEATED;
    // @ts-expect-error toggleStatusEffect
    await combat.actor?.toggleStatusEffect(defeatedId, { overlay: true, active: isDefeated });
  }

  // CombatTracker - Add a Duplicate Combatant option
  override _getEntryContextOptions(): ContextMenu.Entry<HTMLElement>[] {
    const getCombatant = (li: HTMLElement) =>
      this.viewed?.combatants.get(li.dataset["combatantId"] ?? "");
    const entries: RqgCombatContextMenuEntry[] = [
      {
        label: "RQG.Foundry.CombatTracker.DuplicateCombatant",
        icon: '<i class="far fa-copy fa-fw"></i>',
        visible: () => game.user?.isGM ?? false,
        onClick: async (_event: Event, li: HTMLElement) => {
          const combatant = getCombatant(li);
          if (combatant) {
            await this.viewed!.createEmbeddedDocuments("Combatant", [combatant]);
          }
        },
      },
      {
        label: "COMBATANT.ACTIONS.Update",
        icon: '<i class="fa-solid fa-pen-to-square"></i>',
        visible: () => game.user?.isGM ?? false,
        onClick: (_event: Event, li: HTMLElement) =>
          // @ts-expect-error render
          getCombatant(li)?.sheet?.render({
            force: true,
            position: {
              top: Math.min(li.offsetTop, window.innerHeight - 350),
              left: window.innerWidth - 720,
            },
          }),
      },
      {
        label: "COMBATANT.ACTIONS.Clear",
        icon: '<i class="fa-solid fa-arrow-rotate-left"></i>',
        visible: (li: HTMLElement) =>
          (game.user?.isGM && Number.isFinite(getCombatant(li)?.initiative)) ?? false,
        onClick: async (_event: Event, li: HTMLElement) => {
          const combatant = getCombatant(li);
          if (combatant) {
            await combatant?.update({ initiative: null });
          }
        },
      },
      {
        label: "COMBATANT.ACTIONS.ClearMovementHistory",
        icon: '<i class="fa-solid fa-shoe-prints"></i>',
        visible: (li: HTMLElement) =>
          (game.user?.isGM && (getCombatant(li)?.token?.movementHistory.length ?? 0) > 0) ?? false,
        onClick: async (_event: Event, li: HTMLElement) => {
          const combatant = getCombatant(li);
          if (!combatant) {
            return;
          }
          await combatant.clearMovementHistory();
          ui.notifications?.info("COMBATANT.MovementHistoryCleared", {
            // @ts-expect-error format
            format: { name: combatant.token?.name },
          });
        },
      },
      {
        label: "COMBATANT.ACTIONS.Remove",
        icon: '<i class="fa-solid fa-trash"></i>',
        visible: () => game.user?.isGM ?? false,
        onClick: (_event: Event, li: HTMLElement) => getCombatant(li)?.delete(),
      },
      {
        label: "RQG.Foundry.CombatTracker.RemoveAllDuplicates",
        icon: '<i class="fa-solid fa-trash"></i>',
        visible: () => game.user?.isGM ?? false,
        onClick: async (_event: Event, li: HTMLElement) => {
          const combatant = getCombatant(li);
          if (combatant) {
            const combatantIds = getCombatantsSharingToken(combatant)
              .map((c) => c.id)
              .filter((id): id is string => id != null);
            if (combatantIds.length > 1) {
              const indexToKeep = combatantIds.indexOf(combatant.id);
              combatantIds.splice(indexToKeep, 1); // Keep the selected combatant
              await combatant.parent?.deleteEmbeddedDocuments("Combatant", combatantIds);
            }
          }
        },
      },
      {
        label: "RQG.Game.RequestResistanceRoll",
        icon: '<i class="fa-solid fa-scale-unbalanced fa-fw"></i>',
        visible: () => game.user?.isGM ?? false,
        onClick: async (_event: Event, li: HTMLElement) => {
          const combatant = getCombatant(li);
          const uuid = combatant?.token?.uuid ?? combatant?.actor?.uuid;
          if (!uuid) {
            return;
          }
          const { openResistanceRequest } =
            await import("../applications/resistance-roll-dialog/open-resistance-request");
          await openResistanceRequest(uuid);
        },
      },
    ];
    return entries as unknown as ContextMenu.Entry<HTMLElement>[];
  }

  // Open the tokenActor instead of the actor
  override _onCombatantMouseDown(event: PointerEvent, target: HTMLElement): void {
    if (
      isFoundryElementInstanceOf(event.target, HTMLInputElement) ||
      isFoundryElementInstanceOf(event.target, HTMLButtonElement)
    ) {
      return;
    }
    const { combatantId } = target?.dataset ?? {};
    const combatant = this.viewed?.combatants.get(combatantId ?? "");
    if (!combatant || !game.user) {
      return;
    }
    if (event.type === "dblclick") {
      if (combatant.actor?.testUserPermission(game.user, "OBSERVER")) {
        combatant.token?.actor?.sheet?.render(true); // --- RQG code --- open the token actor instead of the combatant actor
      }
      return;
    }
    const token = combatant.token?.object;
    if (!token) {
      return;
    }
    const controlled = token.control({ releaseOthers: true });
    if (controlled) {
      void canvas?.animatePan(token.center);
    }
  }

  // Set the currently active combatant to be first in the turn order, without changing SR/sorting
  private static async _activateFirstTurnAction(
    this: RqgCombatTracker,
    _event: PointerEvent,
    _target: HTMLElement,
  ): Promise<void> {
    const combat = this.viewed;
    if (!combat || !game.user?.isGM) {
      return;
    }
    await combat.update({ turn: 0 });
  }

  public static async editSRHandler(inputEvent: Event): Promise<void> {
    const changedInput = inputEvent.target as HTMLInputElement;
    const isSRInput = getDomDataset(changedInput, "strike-rank");
    if (isSRInput == undefined) {
      return;
    }

    const combatantId = getRequiredDomDataset(changedInput, "combatant-id");
    const combatant = game.combats?.active?.combatants.get(combatantId);
    const inputValue = Number(changedInput.value);
    const newSR = inputValue < 1 || inputValue > 12 ? null : inputValue;

    await combatant?.parent?.setInitiative(combatantId, newSR!); // setInitiative can handle null - fake !
  }
}
