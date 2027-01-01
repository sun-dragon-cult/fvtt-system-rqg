import type {
  SpellRollDialogContext,
  SpellRollDialogFormData,
} from "../spell-roll-dialog/spell-roll-dialog-data.types.ts";

export type SpiritMagicRollDialogContext = SpellRollDialogContext<SpellRollDialogFormData> & {
  isVariable: boolean;
};
