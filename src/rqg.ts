import { registerRqgSystemSettings } from "./system/rqg-system-settings.js";
import { loadHandlebarsTemplates } from "./system/load-handlebars-templates.js";
import { RqgActor } from "./actors/rqg-actor.js";
import { RqgDotPickerElement } from "./applications/dot-picker/dot-picker-element";
import { RqgLinkElement } from "./applications/rqg-link/rqg-link-element";
import { RqgLinkFieldElement } from "./applications/rqg-link/rqg-link-field-element";
import { RqgItem } from "./items/rqg-item";
import { registerHandlebarsHelpers } from "./system/register-handlebars-helpers";
import { RqgActiveEffect } from "./active-effect/rqg-active-effect";
import { RqgCombat } from "./combat/rqg-combat";
import { RQG_CONFIG, systemId } from "./system/config";
import { migrateWorld } from "./system/migrations/migrate-world";
import { updateSpellsFromModules } from "./system/migrations/update-spells-from-modules";
import { RqgCombatTracker } from "./combat/rqg-combat-tracker";
import { initTokenHooks } from "./combat/token-hooks";
import { cacheAvailableHitLocations, cacheAvailableRunes } from "./system/util";
import { RqgChatMessage } from "./chat/rqg-chat-message";
import { createRqgApi } from "./system/api/rqg-api";
import { Rqid } from "./system/api/rqid-api.js";
import { RqgHotbar } from "./foundry-ui/rqg-hotbar";
import { RqgActorDirectory } from "./foundry-ui/rqg-actor-directory";
import { RqgTokenHud } from "./foundry-ui/rqg-token-hud";
import { TextEditorHooks } from "./foundry-ui/text-editor-hooks";
import { RqgJournalEntry } from "./journals/rqg-journal-entry";
import { getTokenStatusEffects } from "./system/token-status-effects";
import { RqgSettings } from "./foundry-ui/rqg-settings";
import { initSockets } from "./sockets/rqg-socket";
import { AbilityRoll } from "./rolls/ability-roll/ability-roll";
import { CharacteristicRoll } from "./rolls/characteristic-roll/characteristic-roll";
import { SpiritMagicRoll } from "./rolls/spirit-magic-roll/spirit-magic-roll";
import { RuneMagicRoll } from "./rolls/rune-magic-roll/rune-magic-roll";
import { HitLocationRoll } from "./rolls/hit-location-roll/hit-location-roll";
import { DamageRoll } from "./rolls/damage-roll/damage-roll";
import { ResistanceRoll } from "./rolls/resistance-roll/resistance-roll";
import { RqgRollTableSheet } from "./roll-tables/rqg-roll-table-sheet";
import { RqgActiveEffectConfig } from "./active-effect/rqg-active-effect-config";
import { RqgTokenRuler } from "./combat/rqg-token-ruler";
import { ClickableScriptsRegionBehavior } from "./scene/clickable-scripts-region-behavior";
import { RqgTokenLayer } from "./scene/rqg-token-layer";
import { initDarkWalk } from "./scene/dark-walk";
import { PowAuraDetectionMode } from "./scene/pow-aura-detection-mode";
import { RqgCombatant } from "./combat/rqg-combatant";
import { setConfigStatusEffects } from "./system/fvtt-type-compat";
import { initCharacterPassiveRecovery } from "./actors/passive-recovery";
import { initSpelledProjectiles } from "./items/weapon-item/spelled-projectile";
import { initApplySpellBehaviorQuery } from "./system/spell-effects/run-spell-apply";
import { initContinueSpellCastQuery } from "./system/spell-effects/spell-cast-runner";
import { initSpellEnd } from "./system/spell-effects/spell-end";
import { initCreateSpellAreaQuery, initSpellAreaCleanup } from "./system/spell-effects/spell-area";
import { initCreateSpellLightQuery } from "./system/spell-effects/spell-light";
import { initSummonQuery } from "./system/spell-effects/summon";
import { initSpellAnchors } from "./system/spell-effects/spell-anchor";
import { SpellAreaRegionBehavior } from "./scene/spell-area-region-behavior";
import { initSpellBehaviors } from "./system/spell-effects/spell-behavior";
import { initSpellRollEntries } from "./system/spell-effects/spell-roll-entries";
import { initSkillBehaviors } from "./system/skill-behaviors/skill-behavior";

// CONFIG.debug.hooks = true; // console log when hooks fire
// CONFIG.debug.time = true; // console log time

Hooks.once("init", () => {
  console.log(
    "%c                                                                                            \n" +
      "                                                                                            \n" +
      '`7MM"""Mq.                                   .g8""8q.                                 mm    \n' +
      "  MM   `MM.                                .dP'    `YM.                               MM    \n" +
      '  MM   ,M9 `7MM  `7MM  `7MMpMMMb.  .gP"Ya  dM\'      `MM `7MM  `7MM  .gP"Ya  ,pP"Ybd mmMMmm  \n' +
      "  MMmmdM9    MM    MM    MM    MM ,M'   Yb MM        MM   MM    MM ,M'   Yb 8I   `\"   MM    \n" +
      '  MM  YM.    MM    MM    MM    MM 8M"""""" MM.      ,MP   MM    MM 8M"""""" `YMMMa.   MM    \n' +
      "  MM   `Mb.  MM    MM    MM    MM YM.    , `Mb.    ,dP'   MM    MM YM.    , L.   I8   MM    \n" +
      ".JMML. .JMM. `Mbod\"YML..JMML  JMML.`Mbmmd'   `\"bmmd\"'     `Mbod\"YML.`Mbmmd' M9mmmP'   `Mbmo \n" +
      "                                                 MMb                                        \n" +
      "                                                  `bood'                                    \n" +
      "              ,,                                             ,,                 \n" +
      '  .g8"""bgd `7MM                                      mm   `7MM                 \n' +
      ".dP'     `M   MM                                      MM     MM                 \n" +
      'dM\'       `   MM  ,pW"Wq.`7Mb,od8 ,6"Yb.  `7MMpMMMb.mmMMmm   MMpMMMb.   ,6"Yb.  \n' +
      "MM            MM 6W'   `Wb MM' \"'8)   MM    MM    MM  MM     MM    MM  8)   MM  \n" +
      "MM.    `7MMF' MM 8M     M8 MM     ,pm9MM    MM    MM  MM     MM    MM   ,pm9MM  \n" +
      "`Mb.     MM   MM YA.   ,A9 MM    8M   MM    MM    MM  MM     MM    MM  8M   MM  \n" +
      "  `\"bmmmdPY .JMML.`Ybmd9'.JMML.  `Moo9^Yo..JMML  JMML.`Mbmo.JMML  JMML.`Moo9^Yo.\n" +
      "                                                                                \n" +
      "                                                                                \n",
    "color: #F3A71E",
  );
  console.log("RQG | Initializing the Runequest Glorantha Game System");

  CONFIG.RQG = RQG_CONFIG;

  CONFIG.time.turnTime = 0; // Don't advance time per combatant
  CONFIG.time.roundTime = 12; // Melee round

  setConfigStatusEffects(getTokenStatusEffects());

  CONFIG.fontDefinitions["Norse"] = {
    editor: true,
    fonts: [
      { urls: ["systems/rqg/fonts/Norse-KaWl.otf"] },
      { urls: ["systems/rqg/fonts/NorseBold-2Kge.otf"], weight: "bold" },
    ],
  };

  CONFIG.Dice.rolls = [
    ...CONFIG.Dice.rolls,
    AbilityRoll,
    CharacteristicRoll,
    SpiritMagicRoll,
    RuneMagicRoll,
    HitLocationRoll,
    DamageRoll,
    ResistanceRoll,
  ];

  Rqid.init();
  RqgChatMessage.init();
  RqgActiveEffect.init();
  RqgCombat.init();
  RqgCombatTracker.init();
  RqgTokenRuler.init();
  initTokenHooks();
  RqgActor.init();
  RqgDotPickerElement.register();
  RqgLinkElement.register();
  RqgLinkFieldElement.register();
  initCharacterPassiveRecovery();
  initSpelledProjectiles();
  initSpellBehaviors();
  initSpellRollEntries();
  initSkillBehaviors();
  initApplySpellBehaviorQuery();
  initContinueSpellCastQuery();
  initSpellEnd();
  initSpellAreaCleanup();
  initSpellAnchors();
  initCreateSpellAreaQuery();
  initCreateSpellLightQuery();
  initSummonQuery();
  RqgItem.init();
  RqgHotbar.init();
  RqgActorDirectory.init();
  RqgTokenHud.init();
  RqgJournalEntry.init();
  TextEditorHooks.init();
  RqgSettings.init();
  RqgTokenLayer.init();
  PowAuraDetectionMode.init();
  initDarkWalk();
  ClickableScriptsRegionBehavior.init();
  SpellAreaRegionBehavior.init();
  RqgCombatant.init();
  initSockets();

  const DocumentSheetConfig = foundry.applications.apps.DocumentSheetConfig;
  const sheets = foundry.applications.sheets;

  DocumentSheetConfig.unregisterSheet(RollTable, "core", sheets.RollTableSheet);
  DocumentSheetConfig.registerSheet(RollTable, systemId, RqgRollTableSheet, {
    label: "RQG.SheetName.RollTable",
    makeDefault: true,
  });
  DocumentSheetConfig.unregisterSheet(ActiveEffect, "core", sheets.ActiveEffectConfig);
  DocumentSheetConfig.registerSheet(ActiveEffect, systemId, RqgActiveEffectConfig, {
    label: "RQG.SheetName.ActiveEffect",
    makeDefault: true,
  });

  registerHandlebarsHelpers();
  registerRqgSystemSettings();

  (game.system as any).api = createRqgApi();
});

Hooks.once("i18nInit", () => {
  // Preload Handlebars templates in the background while Foundry continues initialization.
  // By the time any sheet renders (setup/ready), the templates will already be cached.
  loadHandlebarsTemplates();
});

Hooks.once("ready", async () => {
  await migrateWorld();
  // Preload compendium item caches in parallel - both scan all packs but are independent
  await Promise.all([
    cacheAvailableRunes(),
    cacheAvailableHitLocations(),
    Rqid.indexPacksForNames(),
  ]);
  await updateSpellsFromModules();

  // Verify that at least one wiki module is activated
  if (
    game.user?.isGM &&
    ![...game.modules.entries()].some(([name, mod]) => /wiki-[a-z]{2}-rqg/.test(name) && mod.active)
  ) {
    await Rqid.renderRqidDocument("je..quick-start");
  }
});
