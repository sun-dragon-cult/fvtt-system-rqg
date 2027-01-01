import type {
  SpellRollDialogContext,
  SpellRollDialogFormData,
} from "../spell-roll-dialog/spell-roll-dialog-data.types.ts";

/** Minimal rune data needed for the roll rune dialog to avoid complex type recursion */
export type PartialRuneItem = {
  id: string | null;
  name: string | null;
  img: string | null;
  system: {
    chance: number;
    hasExperience?: boolean;
  };
};

export type RuneMagicRollDialogContext = SpellRollDialogContext<RuneMagicRollDialogFormData> & {
  isStackable: boolean;
  isOneUse: boolean;

  usedRune: PartialRuneItem | undefined;
  eligibleRuneOptions: SelectOptionData<string>[];
  ritualOptions: SelectOptionData<number>[];
  showMagicPointSource: boolean;
  runePointSourceOptions: SelectOptionData<string>[];
  showRunePointSource: boolean;
  showRunePointSourceMismatchWarning: boolean;
};

export type RuneMagicRollDialogFormData = SpellRollDialogFormData & {
  usedRuneId: string; // id of embedded rune
  runePointSource: string;
};
