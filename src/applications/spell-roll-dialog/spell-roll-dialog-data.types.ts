import type { RollHeaderData } from "../app-parts/roll-header.types.ts";
import type { RollFooterData } from "../app-parts/roll-footer.types.ts";

/** What the cast dialogs of both magics show. */
export type SpellRollDialogContext<FormData extends SpellRollDialogFormData> = RollHeaderData &
  RollFooterData & {
    formData: FormData;

    speakerName: string;
    /** Target names plus any note about an unusual target count - see buildSpellCastTargetNote. */
    targetName: string;
    targetNote: string;
    targetNoteClass: string;
    /** A single-target spell's target picker; empty for spells that take any number. */
    targetOptions: SelectOptionData<string>[];
    selectedTarget: string;
    /** Who a spell centered on its caster reaches, which it targets instead; "" otherwise. */
    areaTargets: string;

    augmentOptions: SelectOptionData<number>[];
    meditateOptions: SelectOptionData<number>[];
    magicPointSourceOptions: SelectOptionData<string>[];
  };

/** What the cast dialogs of both magics ask for. */
export type SpellRollDialogFormData = {
  levelUsed: number;
  boost: number;
  magicPointSource: string;
  augmentModifier: number;
  meditateModifier: number;
  otherModifier: number;
  otherModifierDescription: string;

  spellItemUuid?: string; // hidden field
  // Set only when spellItem is unembedded (e.g. a transient Matrix Spell resolution, #959) -
  // spellItemUuid alone can't round-trip through fromUuid for those. Same "unpersisted item
  // survives as JSON" idiom as reputationItemJson in ability-roll-dialog-data.types.ts.
  spellItemJson?: string; // hidden field
  tokenUuid?: string; // hidden field
  casterActorUuid?: string; // hidden field
};
