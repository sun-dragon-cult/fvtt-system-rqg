import {
  isDocumentSubType,
  localize,
  logMisconfiguration,
  notifyMisconfiguration,
} from "../system/util";
import { RqgLogger } from "../system/logging/rqg-logger";
import { systemId } from "../system/config";
import { physicalItemTypes } from "@item-model/i-physical-item.ts";
import {
  isRoutedSelectorShaped,
  parseRoutedKey,
  parseRoutedKeyBody,
} from "./routed-key/parse-routed-key";
import { resolveRoutedTarget } from "./routed-key/resolve-routed-target";
import { isNativeChangeType } from "./routed-key/change-type-contract";
import {
  RoutedKeyWarningTracker,
  routedKeyWarningI18nKey,
  type RoutedKeyWarningReason,
} from "./routed-key/routed-key-warnings";

import { warnDeprecated } from "../system/deprecation";
import type { AnyMutableObject, AnyObject } from "fvtt-types/utils";
import { ActorTypeEnum, type CharacterActor } from "../data-model/actor-data/rqg-actor-data";
import type { RqgItem } from "@items/rqg-item.ts";
import type { RoutedSelector } from "./routed-key/routed-key.types";
import { RqgActiveEffectDataModel } from "./data-model/rqg-active-effect-data-model";
import { renameForSpellLevel } from "../system/spell-effects/spell-effect-name";
import { tokenChangeInSceneUnits } from "../system/spell-effects/scene-distance";

export class RqgActiveEffect extends ActiveEffect<ActiveEffect.SubType> {
  private static readonly logger = new RqgLogger("RqgActiveEffect");

  static init() {
    CONFIG.ActiveEffect.documentClass = RqgActiveEffect as any;
    // TEMP(v14-types): DataModelConfig["ActiveEffect"] can't be augmented without RqgActiveEffectDataModel
    // fully satisfying fvtt-types' internal AnyDataModel shape, which our runtime-safe
    // ActiveEffectTypeDataModelBase polyfill (see rqg-active-effect-data-model.ts) doesn't statically expose.
    // @ts-expect-error TEMP(v14-types)
    CONFIG.ActiveEffect.dataModels["base"] = RqgActiveEffectDataModel;

    // Registered first, so it lands above the equipped-suspension checkbox added below.
    Hooks.on(
      "renderActiveEffectConfig",
      (app: foundry.applications.sheets.ActiveEffectConfig, html: HTMLElement | JQuery) => {
        const spell = (app.document.system as RqgActiveEffectDataModel | undefined)?.spell;
        const form = html instanceof HTMLElement ? html : (html.get(0) as HTMLElement | undefined);
        const disabledGroup = form
          ?.querySelector<HTMLInputElement>('input[name="disabled"]')
          ?.closest(".form-group");
        if (!spell || !disabledGroup || form?.querySelector('[name="system.spell.level"]')) {
          return;
        }
        for (const [labelKey, field] of [
          ["RQG.Foundry.ActiveEffect.SpellLevel", "level"],
          ["RQG.Foundry.ActiveEffect.MagicPointsSpent", "magicPointsSpent"],
        ] as const) {
          const group = document.createElement("div");
          group.classList.add("form-group");
          group.innerHTML = `
            <label>${localize(labelKey)}</label>
            <input type="number" name="system.spell.${field}" min="0" step="1" value="${spell[field]}">
          `;
          disabledGroup.before(group);
        }
      },
    );

    Hooks.on(
      "renderActiveEffectConfig",
      (app: foundry.applications.sheets.ActiveEffectConfig, html: HTMLElement | JQuery) => {
        const effect = app.document;
        const system = effect.system as RqgActiveEffectDataModel | undefined;
        const form = html instanceof HTMLElement ? html : (html.get(0) as HTMLElement | undefined);
        const disabledGroup = form
          ?.querySelector<HTMLInputElement>('input[name="disabled"]')
          ?.closest(".form-group");
        // An effect outside an actor or item is a template, or about to become one
        const isSpellEffect = !!system?.spell || !!system?.spellTarget || !effect.parent;
        if (
          !system ||
          !isSpellEffect ||
          !disabledGroup ||
          form?.querySelector('[name="system.defensive"]')
        ) {
          return;
        }
        for (const [field, label, hint] of [
          [
            "defensive",
            localize("RQG.Foundry.ActiveEffect.Defensive"),
            localize("RQG.Foundry.ActiveEffect.DefensiveHint"),
          ],
          [
            "undispellable",
            localize("RQG.Foundry.ActiveEffect.Undispellable"),
            localize("RQG.Foundry.ActiveEffect.UndispellableHint"),
          ],
        ] as const) {
          const group = document.createElement("div");
          group.classList.add("form-group");
          group.innerHTML = `
            <label>${label}</label>
            <input type="checkbox" name="system.${field}" ${system[field] ? "checked" : ""}>
            <p class="hint">${hint}</p>
          `;
          disabledGroup.before(group);
        }
      },
    );

    Hooks.on(
      "renderActiveEffectConfig",
      (app: foundry.applications.sheets.ActiveEffectConfig, html: HTMLElement | JQuery) => {
        const effect = app.document;
        if (!RqgActiveEffect.#isOnPhysicalItem(effect)) {
          return;
        }

        const form = html instanceof HTMLElement ? html : (html.get(0) as HTMLElement | undefined);
        if (!form) {
          return;
        }

        const disabledInput = form.querySelector<HTMLInputElement>('input[name="disabled"]');
        if (!disabledInput) {
          return;
        }

        const disabledGroup = disabledInput.closest(".form-group") as HTMLElement | null;
        if (!disabledGroup) {
          return;
        }

        const existingInput = form.querySelector<HTMLInputElement>(
          'input[name="system.matchSuspensionToEquippedStatus"]',
        );

        const matchSuspensionToEquippedStatus =
          existingInput?.checked ??
          RqgActiveEffect.#getMatchSuspensionToEquippedStatusOrWorldDefault(effect);

        let checkbox = existingInput;
        if (!checkbox) {
          const newGroup = document.createElement("div");
          newGroup.classList.add("form-group");
          newGroup.innerHTML = `
            <label>${localize("RQG.Foundry.ActiveEffect.MatchSuspensionToEquippedStatus")}</label>
            <input type="checkbox" name="system.matchSuspensionToEquippedStatus" ${matchSuspensionToEquippedStatus ? "checked" : ""}>
          `;
          disabledGroup.parentElement?.insertBefore(newGroup, disabledGroup);
          checkbox = newGroup.querySelector<HTMLInputElement>(
            'input[name="system.matchSuspensionToEquippedStatus"]',
          );
        }

        const syncSuspendedInput = (): void => {
          const enabled = checkbox?.checked === true;
          if (enabled) {
            disabledInput.checked = !RqgActiveEffect.#isParentItemEquipped(effect);
          }
          disabledInput.disabled = enabled;
          const disabledLabel = disabledGroup.querySelector("label");
          if (disabledLabel) {
            disabledLabel.style.opacity = enabled ? "0.6" : "";
          }
        };

        syncSuspendedInput();
        checkbox?.addEventListener("change", syncSuspendedInput);
      },
    );
  }

  override async _preCreate(
    data: ActiveEffect.CreateData,
    options: ActiveEffect.Database.PreCreateOptions,
    user: User,
  ): Promise<boolean | void> {
    if (RqgActiveEffect.#isOnPhysicalItem(this)) {
      const fieldFromCreateData = foundry.utils.getProperty(
        data,
        "system.matchSuspensionToEquippedStatus",
      );
      const matchSuspensionToEquippedStatus =
        typeof fieldFromCreateData === "boolean"
          ? fieldFromCreateData
          : RqgActiveEffect.#getWorldDefaultMatchSuspensionToEquippedStatus();

      this.updateSource({
        system: {
          matchSuspensionToEquippedStatus,
        },
      });

      if (matchSuspensionToEquippedStatus) {
        this.updateSource({ disabled: !RqgActiveEffect.#isParentItemEquipped(this) });
      }
    }

    return super._preCreate(data as any, options as any, user as any);
  }

  override async _preUpdate(
    changes: Record<string, unknown>,
    options: ActiveEffect.Database.PreUpdateOptions,
    user: User,
  ): Promise<boolean | void> {
    const expandedChanges = foundry.utils.expandObject(changes as object);
    const spell = (this.system as RqgActiveEffectDataModel).spell;
    const nextLevel = foundry.utils.getProperty(expandedChanges, "system.spell.level");
    const nextName = foundry.utils.getProperty(expandedChanges, "name");
    if (
      spell &&
      typeof nextLevel === "number" &&
      nextLevel !== spell.level &&
      (nextName === undefined || nextName === this.name)
    ) {
      const renamed = renameForSpellLevel(this.name ?? "", spell, nextLevel);
      if (renamed) {
        changes["name"] = renamed;
      }
    }

    if (RqgActiveEffect.#isOnPhysicalItem(this)) {
      const nextMatchSuspensionToEquippedStatus =
        foundry.utils.getProperty(expandedChanges, "system.matchSuspensionToEquippedStatus") ??
        RqgActiveEffect.#getMatchSuspensionToEquippedStatus(this);
      if (nextMatchSuspensionToEquippedStatus === true) {
        changes["disabled"] = !RqgActiveEffect.#isParentItemEquipped(this);
      }
    }

    return super._preUpdate(changes as any, options as any, user as any);
  }

  protected override _onUpdate(
    changed: Record<string, unknown>,
    options: ActiveEffect.Database.OnUpdateOptions,
    userId: string,
  ): void {
    super._onUpdate(changed as any, options as any, userId as any);

    // Only the originating client should issue follow-up writes.
    if (userId !== game.user?.id) {
      return;
    }

    if (!RqgActiveEffect.#isOnPhysicalItem(this)) {
      return;
    }

    if (!RqgActiveEffect.#getMatchSuspensionToEquippedStatus(this)) {
      return;
    }

    const shouldDisable = !RqgActiveEffect.#isParentItemEquipped(this);
    if (this.disabled !== shouldDisable) {
      void this.update({ disabled: shouldDisable });
    }
  }

  static #getMatchSuspensionToEquippedStatus(effect: ActiveEffect): boolean {
    return foundry.utils.getProperty(effect, "system.matchSuspensionToEquippedStatus") === true;
  }

  static #getWorldDefaultMatchSuspensionToEquippedStatus(): boolean {
    return game.settings?.get(systemId, "matchEffectSuspensionToEquippedStatusDefault") === true;
  }

  static #getMatchSuspensionToEquippedStatusOrWorldDefault(effect: ActiveEffect): boolean {
    const hasPersistentId = typeof effect.id === "string" && effect.id.length > 0;
    if (!hasPersistentId) {
      return RqgActiveEffect.#getWorldDefaultMatchSuspensionToEquippedStatus();
    }

    const parent = effect.parent;
    if (!(parent instanceof Item)) {
      // Parent-less effects with an id are treated as persisted.
      return RqgActiveEffect.#getMatchSuspensionToEquippedStatus(effect);
    }

    if (parent.effects.has(effect.id)) {
      return RqgActiveEffect.#getMatchSuspensionToEquippedStatus(effect);
    }

    return RqgActiveEffect.#getWorldDefaultMatchSuspensionToEquippedStatus();
  }

  static #isOnPhysicalItem(effect: ActiveEffect): boolean {
    return RqgActiveEffect.#isPhysicalItem(effect.parent);
  }

  static #isPhysicalItem(item: unknown): item is RqgItem {
    return item instanceof Item && physicalItemTypes.includes(item.type as any);
  }

  static #isParentItemEquipped(effect: ActiveEffect): boolean {
    const parent = effect.parent;
    if (!RqgActiveEffect.#isPhysicalItem(parent)) {
      return true;
    }
    return parent.system.equippedStatus === "equipped";
  }

  /**
   * A cast spell resolves `@level` and `@magicPointsSpent` in its changes, e.g. Bladesharp's
   * `@level * 5`. For rune magic, the magic points spent are the boost (Axe Trance).
   */
  override getReplacementData(baseData: AnyObject): AnyObject {
    const spell = (this.system as RqgActiveEffectDataModel).spell;
    return spell == null
      ? baseData
      : { ...baseData, level: spell.level, magicPointsSpent: spell.magicPointsSpent };
  }

  /** De-dupes routed-key misconfiguration warnings by (effect, key, reason) - see #920 plan. */
  static readonly #routedKeyWarnings = new RoutedKeyWarningTracker();

  /**
   * `@`-routed keys (#920) send a change to a different embedded document, across every native
   * mode. Any key not starting with `@` is untouched and behaves exactly as core Foundry.
   *
   *   `@<rqid>:<systemPath>`    one embedded item, best match by rqid
   *   `@~<regex>:<systemPath>`  every embedded item whose rqid matches
   *   `@.:<systemPath>`         the item this effect is parented to
   */
  static override applyChange(
    targetDoc: ActiveEffect.ChangeTarget,
    change: ActiveEffect.ChangeData,
    options?: ActiveEffect.ApplyChangeOptions,
  ): AnyMutableObject {
    const parsed = parseRoutedKey(change.key);
    const effect = (change as { effect?: RqgActiveEffect }).effect;
    if (!parsed.routed) {
      return super.applyChange(
        targetDoc,
        RqgActiveEffect.#inSceneUnits(targetDoc, change, effect),
        options,
      );
    }

    if ("error" in parsed) {
      RqgActiveEffect.#warnRoutedKey(effect, change, parsed.error.reason, parsed.error.detail);
      return {};
    }

    return RqgActiveEffect.#applyRoutedChange(targetDoc, change, parsed, options);
  }

  /**
   * Spell effect templates give token light and sight distances in meters, so they read the same on
   * every scene; other effects keep core's scene units.
   */
  static #inSceneUnits(
    targetDoc: ActiveEffect.ChangeTarget,
    change: ActiveEffect.ChangeData,
    effect: RqgActiveEffect | undefined,
  ): ActiveEffect.ChangeData {
    const token = targetDoc as { documentName?: string; parent?: { grid?: { units?: string } } };
    if (token.documentName !== "Token" || !(effect?.system as RqgActiveEffectDataModel)?.spell) {
      return change;
    }
    return tokenChangeInSceneUnits(change, token.parent?.grid?.units);
  }

  /**
   * @deprecated Pre-#920 syntax: use "@<rqid>:system.path" instead of "<rqid>:system.path". Kept
   * until 6.4.0 for content the #920 migration misses (unlinked packs, hand-authored effects).
   */
  static override _applyChangeCustom(
    targetDoc: Actor.Implementation,
    change: ActiveEffect.ChangeData,
    currentP: unknown,
    deltaP: unknown,
    changes: AnyMutableObject,
  ): void {
    const effect = (change as { effect?: RqgActiveEffect }).effect;
    const parsed = parseRoutedKeyBody(change.key ?? "");
    if ("error" in parsed) {
      // core sends every unresolvable CUSTOM change here, so only claim routed-looking selectors
      if (!isRoutedSelectorShaped(parsed.error.selectorRaw)) {
        super._applyChangeCustom(targetDoc, change, currentP, deltaP, changes);
        return;
      }
      RqgActiveEffect.#warnRoutedKey(effect, change, parsed.error.reason, parsed.error.detail);
      return;
    }

    warnDeprecated(
      `The Active Effect key "${change.key}" in CUSTOM mode`,
      `"@${change.key}" in ADD mode`,
      { since: "6.2.0", until: "6.4.0" },
    );

    // core passes no options here, so the replacement data has to be rebuilt
    RqgActiveEffect.#applyRoutedChange(
      targetDoc,
      // legacy syntax always meant "add", whatever mode routed the change here
      { ...change, type: "add" },
      parsed,
      { replacementData: targetDoc.getRollData() },
    );
  }

  static #applyRoutedChange(
    targetDoc: ActiveEffect.ChangeTarget,
    change: ActiveEffect.ChangeData,
    parsed: { readonly selector: RoutedSelector; readonly systemPath: string },
    options?: ActiveEffect.ApplyChangeOptions,
  ): AnyMutableObject {
    const { selector, systemPath } = parsed;
    const effect = (change as { effect?: RqgActiveEffect }).effect;

    // The type is a property of the change alone, so it is checked before resolving the target -
    // otherwise a misconfigured row pays for a full embedded-item scan on every prep cycle.
    // CUSTOM would write nothing at all, so it is applied as ADD.
    let changeType = change.type ?? "";
    if (changeType === "custom") {
      RqgActiveEffect.#warnRoutedKey(effect, change, "custom-mode-on-routed-key");
      changeType = "add";
    }

    // registered custom types are not routable: they bypass their handler here, and a DataField has
    // no branch for them, so applying one would reset the field to `initial`
    if (!isNativeChangeType(changeType)) {
      RqgActiveEffect.#warnRoutedKey(effect, change, "unsupported-change-type", {
        changeType,
      });
      return {};
    }

    // the `instanceof` narrows away TokenDocument, which isDocumentSubType does not accept
    const targetActor =
      targetDoc instanceof Actor &&
      isDocumentSubType<CharacterActor>(targetDoc, ActorTypeEnum.Character)
        ? targetDoc
        : undefined;
    const owningItem = effect?.parent instanceof Item ? effect.parent : undefined;

    const resolved = resolveRoutedTarget(selector, { targetActor, owningItem });
    if ("error" in resolved) {
      RqgActiveEffect.#warnRoutedKey(effect, change, resolved.error.reason, {
        actorName: targetDoc.name ?? "",
        ...resolved.error.detail,
      });
      return {};
    }

    const fieldPath = systemPath.slice("system.".length);
    const itemChange = { ...change, key: systemPath, type: changeType };
    for (const target of resolved.items) {
      const item = target as unknown as RqgItem;
      try {
        // guarded like core does - a regex fan-out can reach an item type without a DataModel
        const field =
          item.system instanceof foundry.abstract.DataModel
            ? item.system.getFieldForProperty(fieldPath)
            : undefined;
        if (!field) {
          RqgActiveEffect.#warnRoutedKey(effect, change, "field-not-found", { systemPath });
          continue;
        }

        ActiveEffect.applyChangeField(item, itemChange, {
          field,
          replacementData: options?.replacementData,
          modifyTarget: options?.modifyTarget,
        });
      } catch (e) {
        RqgActiveEffect.logger.warn(
          `Routed Active Effect key [${change.key}] failed while applying to item [${item.name}].`,
          { notify: false },
          change,
          e,
        );
      }
    }

    return {};
  }

  /** Toasts owed before the UI exists, shown as one GM summary at `ready`. */
  static #loadWarningCount = 0;

  /** A token actor's effects are copies of its base actor's, which raises the toast instead. */
  static #isOnTokenActor(effect: RqgActiveEffect | undefined): boolean {
    const parent = effect?.parent;
    const actor = parent instanceof Item ? parent.parent : parent;
    return actor instanceof Actor && actor.isToken;
  }

  static #warnRoutedKey(
    effect: RqgActiveEffect | undefined,
    change: ActiveEffect.ChangeData,
    reason: RoutedKeyWarningReason,
    detail?: Readonly<Record<string, string>>,
    notify: boolean = !effect?.disabled && !RqgActiveEffect.#isOnTokenActor(effect),
  ): void {
    const changeKey = change.key ?? "";
    if (
      !RqgActiveEffect.#routedKeyWarnings.shouldWarn(effect?.uuid ?? undefined, changeKey, reason)
    ) {
      return;
    }
    const message = localize(routedKeyWarningI18nKey(reason), { key: changeKey, ...detail });
    // copies of one effect on several actors or tokens share an _id, so the uuid tells them apart
    logMisconfiguration(message, false, effect?.uuid ?? "(no effect)", change, effect);
    if (!notify) {
      return;
    }
    // world documents are prepared before the UI exists, and a toast raised then is dropped
    if (ui.notifications) {
      notifyMisconfiguration(message);
    } else {
      RqgActiveEffect.#deferToLoadSummary();
    }
  }

  static #deferToLoadSummary(): void {
    if (RqgActiveEffect.#loadWarningCount++ > 0) {
      return;
    }
    Hooks.once("ready", () => {
      if (game.user?.isGM) {
        ui.notifications?.warn(
          localize("RQG.Foundry.ActiveEffect.RoutedKey.LoadSummary", {
            count: String(RqgActiveEffect.#loadWarningCount),
          }),
        );
      }
      RqgActiveEffect.#loadWarningCount = 0;
    });
  }
}
