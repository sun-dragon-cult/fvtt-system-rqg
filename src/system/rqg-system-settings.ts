import { DefaultItemIconSettings } from "../applications/default-item-icon-settings";
import { systemId } from "./config";
import { spellStackingRules } from "../active-effect/data-model/spell-effect.defs";
import { defaultItemIconsObject } from "./settings/default-item-icons";
import TokenRulerSettings from "../applications/settings/token-ruler-settings";
import { defaultTokenRulerSettings } from "./settings/default-token-ruler-settings";
import { isDocumentSubType } from "./util.ts";
import { ActorTypeEnum, type CharacterActor } from "../data-model/actor-data/rqg-actor-data.ts";

export const registerRqgSystemSettings = function () {
  game.settings?.register(systemId, "worldLanguage", {
    name: "RQG.Settings.WorldLanguage.settingName",
    hint: "RQG.Settings.WorldLanguage.settingHint",
    scope: "world",
    config: true,
    type: String,
    choices: CONFIG.supportedLanguages,
    default: CONFIG.RQG.fallbackLanguage,
    requiresReload: true,
  });

  game.settings?.register(systemId, "autoActivateChatTab", {
    name: "RQG.Settings.AutoactivateChatTab.settingName",
    hint: "RQG.Settings.AutoactivateChatTab.settingHint",
    scope: "client",
    config: true,
    type: Boolean,
    default: false,
  });

  game.settings?.register(systemId, "sortHitLocationsLowToHigh", {
    name: "RQG.Settings.SortHitLocationsLowToHigh.settingName",
    hint: "RQG.Settings.SortHitLocationsLowToHigh.settingHint",
    scope: "client",
    config: true,
    type: Boolean,
    default: false,
    // Rerender all actor sheets the user has open
    onChange: () => {
      Object.values(ui.windows).forEach((a: any) => {
        if (isDocumentSubType<CharacterActor>(a?.document, ActorTypeEnum.Character)) {
          a.render();
        }
      });
    },
  });

  game.settings?.registerMenu(systemId, "defaultItemIconSettings", {
    name: "RQG.Settings.DefaultItemIcons.settingName",
    label: "RQG.Settings.DefaultItemIcons.settingLabel",
    hint: "RQG.Settings.DefaultItemIcons.settingHint",
    icon: "fas fa-image",
    type: DefaultItemIconSettings as any,
    restricted: true,
  });

  game.settings?.register(systemId, "defaultItemIconSettings", {
    scope: "world",
    config: false,
    type: Object as never, // TODO how to type?
    default: defaultItemIconsObject,
  });

  game.settings?.register(systemId, "fumbleRollTable", {
    name: "RQG.Settings.FumbleRollTable.settingName",
    hint: "RQG.Settings.FumbleRollTable.settingHint",
    scope: "world",
    config: true,
    type: String,
    default: "Fumble",
  });

  game.settings?.registerMenu(systemId, "tokenRulerSettings", {
    name: "RQG.Settings.TokenRulerSettings.settingName",
    label: "RQG.Settings.TokenRulerSettings.settingLabel",
    hint: "RQG.Settings.TokenRulerSettings.settingHint",
    icon: "fa-solid fa-ruler",
    type: TokenRulerSettings,
    restricted: true,
  });

  game.settings?.register(systemId, "tokenRulerSettings", {
    scope: "world",
    config: false,
    type: Object,
    default: defaultTokenRulerSettings,
  });

  game.settings?.register(systemId, "allowCombatWithoutToken", {
    name: "RQG.Settings.AllowCombatWithoutToken.settingName",
    hint: "RQG.Settings.AllowCombatWithoutToken.settingHint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
  });

  game.settings?.register(systemId, "showHeropoints", {
    name: "RQG.Settings.ShowHeropoints.settingName",
    hint: "RQG.Settings.ShowHeropoints.settingHint",
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
  });

  game.settings?.register(systemId, "worldMigrationVersion", {
    name: "RQG.Settings.WorldMigrationVersion.settingName",
    hint: "RQG.Settings.WorldMigrationVersion.settingHint",
    scope: "world",
    config: false,
    type: String,
    default: "",
  });

  game.settings?.register(systemId, "spellModuleVersions", {
    scope: "world",
    config: false,
    type: Object,
    default: {},
  });

  game.settings?.register(systemId, "showCharacteristicRatings", {
    name: "RQG.Settings.ShowCharacteristicRatings.settingName",
    hint: "RQG.Settings.ShowCharacteristicRatings.settingHint",
    scope: "client",
    config: true,
    type: Boolean,
    default: false,
  });

  game.settings?.register(systemId, "matchEffectSuspensionToEquippedStatusDefault", {
    name: "RQG.Settings.MatchEffectSuspensionToEquippedStatusDefault.settingName",
    hint: "RQG.Settings.MatchEffectSuspensionToEquippedStatusDefault.settingHint",
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
  });

  game.settings?.register(systemId, "spellStackingRule", {
    name: "RQG.Settings.SpellStackingRule.settingName",
    hint: "RQG.Settings.SpellStackingRule.settingHint",
    scope: "world",
    config: true,
    type: String,
    choices: Object.fromEntries(
      spellStackingRules.map((rule) => [rule, `RQG.Settings.SpellStackingRule.${rule}`]),
    ),
    default: "strongestTakesEffect",
  });

  game.settings?.register(systemId, "showActorActiveEffectsTab", {
    name: "RQG.Settings.ShowActorActiveEffectsTab.settingName",
    hint: "RQG.Settings.ShowActorActiveEffectsTab.settingHint",
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
  });

  game.settings?.register(systemId, "naturalHealingEnabled", {
    name: "RQG.Settings.NaturalHealingEnabled.settingName",
    hint: "RQG.Settings.NaturalHealingEnabled.settingHint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
  });

  game.settings?.register(systemId, "magicPointRecoveryEnabled", {
    name: "RQG.Settings.MagicPointRecoveryEnabled.settingName",
    hint: "RQG.Settings.MagicPointRecoveryEnabled.settingHint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
  });

  game.settings?.register(systemId, "showResistanceRequestTokenHudButton", {
    name: "RQG.Settings.ShowResistanceRequestTokenHudButton.settingName",
    hint: "RQG.Settings.ShowResistanceRequestTokenHudButton.settingHint",
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
  });

  game.settings?.register(systemId, "actor-wizard-feature-flag", {
    name: "Feature Flag: Enable Actor Wizard",
    hint: "For RnD use only",
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
  });
};
