import { getDomDataset, getRequiredDomDataset, hasActiveGm, localize } from "../system/util";
import { templatePaths } from "../system/load-handlebars-templates";
import { getResistanceRequestTargetOutcome } from "../data-model/shared/spell-cast-outcome";
import { canApplySpell } from "../system/spell-effects/spell-behavior";
import { Rqid } from "../system/api/rqid-api";
import { applySpellEffect } from "../system/spell-effects/apply-spell-effect";
import {
  castSpellOf,
  continueSpellCast,
  recordCast,
  targetOf,
} from "../system/spell-effects/spell-cast-runner";
import type { RqgItem } from "@items/rqg-item.ts";
import {
  spellTargetRulingState,
  type SpellTargetOutcomeResolvedBy,
  type SpellTargetOutcomeState,
  type SpellTargetRulingState,
} from "../data-model/shared/spell-cast-outcome.defs";
import { SpellResistedByEnum } from "@item-model/spell.ts";
import {
  isSpellCastRecordMessage,
  spellCastRecordMessageOf,
  type SpellCastEntry,
  type SpellCastRecord,
} from "../data-model/shared/spell-cast-record";
import { resolveActorFromUuid } from "../applications/resistance-roll-dialog/resistance-roll-shared";
import { actorRefUuid } from "../data-model/shared/actor-ref";
import { bindApplyRequest } from "../system/spell-effects/spell-apply-request";
import { spellTargetReachLabel } from "../system/spell-effects/spell-target-reach";
import type { SpellTargetReachWarning } from "../system/spell-effects/spell-target-reach.defs";

const rulingIcons: Record<SpellTargetRulingState, string> = {
  affected: "fa-solid fa-check",
  unaffected: "fa-solid fa-xmark",
  dismissed: "fa-solid fa-ban",
};

/** What the GM rules on for a spirit-combat gate, in place of the generic ruling wording. */
const spiritCombatLabels: Partial<
  Record<
    SpellResistedByEnum,
    { pending: string; ruling: Partial<Record<SpellTargetRulingState, string>> }
  >
> = {
  [SpellResistedByEnum.SpiritCombatRound]: {
    pending: "RQG.ChatMessage.SpellCast.SpiritCombat.PendingRound",
    ruling: {
      affected: "RQG.ChatMessage.SpellCast.SpiritCombat.CasterWonRound",
      unaffected: "RQG.ChatMessage.SpellCast.SpiritCombat.CasterLostRound",
    },
  },
  [SpellResistedByEnum.SpiritCombatDefeat]: {
    pending: "RQG.ChatMessage.SpellCast.SpiritCombat.PendingDefeat",
    ruling: {
      affected: "RQG.ChatMessage.SpellCast.SpiritCombat.CasterDefeatedOpponent",
      unaffected: "RQG.ChatMessage.SpellCast.SpiritCombat.CasterBrokeOff",
    },
  },
};

/** One target row, read off the cast record or, where that isn't visible, the request card. */
type TargetRow = {
  entryId: string;
  targetUuid: string;
  state: SpellTargetOutcomeState;
  resolvedBy: SpellTargetOutcomeResolvedBy | null | undefined;
  effectUuids: string[];
  blockedReason: string;
  reachWarning: SpellTargetReachWarning;
};

function reasonKey(row: TargetRow): string | undefined {
  if (row.resolvedBy === "resistanceRoll") {
    return row.state === "affected" ? "resistanceOvercame" : "resistanceHeld";
  }
  return row.resolvedBy ?? undefined;
}

function entryRow(entry: SpellCastEntry): TargetRow {
  return {
    entryId: entry.id,
    targetUuid: actorRefUuid(entry),
    state: entry.state,
    resolvedBy: entry.resolvedBy,
    effectUuids: entry.effectUuids,
    blockedReason: entry.effectBlockedReason,
    reachWarning: entry.reachWarning ?? "",
  };
}

/**
 * The rows a card shows: every entry of the record it holds, or the one entry a request card
 * answers for. A hidden cast's record is whispered to the GMs, so its anonymous request card reads
 * its own answer instead.
 */
function targetRows(message: ChatMessage): TargetRow[] {
  const system = message.system as any;
  if (isSpellCastRecordMessage(message as any)) {
    return (system.targets as SpellCastEntry[]).map(entryRow);
  }
  const record = spellCastRecordMessageOf(message as any);
  const entry = (record?.system as any)?.targets?.find(
    (e: SpellCastEntry) => e.id === system.entryId,
  );
  if (entry) {
    return [entryRow(entry)];
  }
  const outcome = getResistanceRequestTargetOutcome(message as any);
  return outcome.state === "pending"
    ? []
    : [
        {
          entryId: system.entryId ?? "",
          targetUuid: outcome.targetTokenOrActorUuid,
          state: outcome.state,
          resolvedBy: outcome.resolvedBy,
          effectUuids: system.appliedEffectUuids ?? [],
          blockedReason: system.effectBlockedReason ?? "",
          reachWarning: "",
        },
      ];
}

/** The spell a card is about. A hidden cast's anonymous request names no spell. */
export async function spellOfCard(message: ChatMessage): Promise<RqgItem | undefined> {
  const record = spellCastRecordMessageOf(message as any) ?? message;
  return castSpellOf(record.system as { spellUuid?: string; spellRqid?: string });
}

/** Whether this user may read about the spell on its card: an NPC's only for the GM and its owners. */
export function canReadAboutSpell(message: ChatMessage): boolean {
  if (game.user?.isGM) {
    return true;
  }
  const record = spellCastRecordMessageOf(message as any) ?? message;
  const ref = (record.system as unknown as SpellCastRecord).caster;
  // The token may have left its scene since
  const caster = resolveActorFromUuid(ref?.tokenUuid) ?? resolveActorFromUuid(ref?.actorUuid);
  return !message.blind && !!caster && (caster.isOwner || caster.hasPlayerOwner);
}

/** The spell a card can apply an effect from. */
async function applicableSpell(message: ChatMessage): Promise<RqgItem | undefined> {
  const spell = await spellOfCard(message);
  return spell &&
    canApplySpell(Rqid.getDocumentFlag(spell)?.id, (spell.system as any).effectRqidLink)
    ? spell
    : undefined;
}

function isOwnedByUser(uuid: string): boolean {
  return !!uuid && !!(fromUuidSync(uuid) as { isOwner?: boolean } | null)?.isOwner;
}

function targetName(uuid: string, spiritCombat: boolean): string {
  if (!uuid) {
    return localize(
      spiritCombat
        ? "RQG.ChatMessage.SpellCast.SpiritCombat.Opponent"
        : "RQG.ChatMessage.SpellCast.NoTarget",
    );
  }
  return (
    (fromUuidSync(uuid) as { name?: string } | null)?.name ??
    localize("RQG.ChatMessage.SpellCast.UnknownTarget")
  );
}

/** Target outcome rows, the same on every card that decides a spell. */
export async function renderSpellCastTargets(message: ChatMessage): Promise<string> {
  const rows = targetRows(message);
  if (!rows.length) {
    return "";
  }
  const spell = await applicableSpell(message);
  const record = spellCastRecordMessageOf(message as any);
  const gateLabels = spiritCombatLabels[(record?.system as any)?.resistedBy as SpellResistedByEnum];
  const viewRows = rows.map((row) => {
    const reason = reasonKey(row);
    const isOwner = isOwnedByUser(row.targetUuid);
    const resolved = row.blockedReason === "resolved";
    const settled = row.effectUuids.length > 0 || !!row.blockedReason;
    return {
      entryId: row.entryId,
      applied: row.effectUuids.length > 0,
      resolved: resolved,
      // A ruling can't undo an effect that's already on the target, or overrule a protective spell.
      canRule:
        !!game.user?.isGM &&
        !!record &&
        !settled &&
        row.resolvedBy !== "intercepted" &&
        row.resolvedBy !== "reflected",
      // Why it was blocked tells what's already on the target, so only its owners see it.
      blockedLabel:
        row.blockedReason && !resolved && isOwner
          ? localize(`RQG.ChatMessage.SpellCast.NotApplied.${row.blockedReason}`)
          : "",
      // Only the target's owner applies it, so a hostile target's items are listed to the GM alone.
      canApply: !!spell && !!record && row.state === "affected" && !settled && isOwner,
      name: targetName(row.targetUuid, !!gateLabels),
      reachLabel: spellTargetReachLabel(row.reachWarning),
      state: row.state,
      stateLabel:
        row.state === "pending" && gateLabels
          ? localize(gateLabels.pending)
          : localize(`RQG.ChatMessage.SpellCast.State.${row.state}`),
      reasonLabel: reason ? localize(`RQG.ChatMessage.SpellCast.Reason.${reason}`) : "",
    };
  });
  return foundry.applications.handlebars.renderTemplate(templatePaths.spellCastTargets, {
    rulings: spellTargetRulingState.map((state) => ({
      state: state,
      icon: rulingIcons[state],
      label: localize(gateLabels?.ruling[state] ?? `RQG.ChatMessage.SpellCast.Ruling.${state}`),
    })),
    decided: viewRows.filter((row) => row.state !== "pending"),
    pending: viewRows.filter((row) => row.state === "pending"),
  });
}

/** The record a clicked row belongs to, and its entry. */
function clickedEntry(
  clickedButton: HTMLButtonElement,
): { record: ChatMessage; entry: SpellCastEntry } | undefined {
  const message = game.messages?.get(getRequiredDomDataset(clickedButton, "message-id"));
  const record = spellCastRecordMessageOf(message as any) as ChatMessage | undefined;
  const entryId = getDomDataset(clickedButton, "entry-id") || (message?.system as any)?.entryId;
  const entry = (record?.system as any)?.targets?.find((e: SpellCastEntry) => e.id === entryId);
  return record && entry ? { record, entry } : undefined;
}

/** GM override of whether a spell took effect on one target, for any resistedBy mode. */
export async function handleSpellCastRuling(clickedButton: HTMLButtonElement): Promise<void> {
  if (!game.user?.isGM) {
    return;
  }
  const state = getRequiredDomDataset(clickedButton, "spell-cast-ruling") as SpellTargetRulingState;
  const clicked = clickedEntry(clickedButton);
  if (!clicked || !spellTargetRulingState.includes(state)) {
    return;
  }
  await continueSpellCast(clicked.record.id ?? "", [
    { kind: "ruling", entryId: clicked.entry.id, state: state },
  ]);
}

/** Entries this client is applying, by `recordId.entryId`, so a second click waits for the first. */
const applying = new Set<string>();

/**
 * Apply a spell to a target it took effect on, once. Runs on the client of whoever clicked (the
 * target's owner, who picks the weapon or the wounds), then the cast record notes what it did.
 */
export async function handleApplySpellEffect(clickedButton: HTMLButtonElement): Promise<void> {
  const clicked = clickedEntry(clickedButton);
  if (!clicked) {
    return;
  }
  const key = `${clicked.record.id}.${clicked.entry.id}`;
  if (applying.has(key)) {
    ui.notifications?.info(localize("RQG.ChatMessage.SpellCast.ApplyInProgress"));
    return;
  }
  applying.add(key);
  try {
    await applyEntry(clicked.record, clicked.entry);
  } finally {
    applying.delete(key);
  }
}

async function applyEntry(record: ChatMessage, entry: SpellCastEntry): Promise<void> {
  const spell = await applicableSpell(record);
  if (!spell) {
    return;
  }
  const targetUuid = actorRefUuid(entry);
  if (!isOwnedByUser(targetUuid)) {
    return;
  }
  // A stale card can still show the button after someone else applied it.
  if (entry.stage === "applied") {
    ui.notifications?.warn(localize("RQG.ChatMessage.SpellCast.AlreadyApplied"));
    return;
  }
  if (entry.stage !== "affected" || !hasActiveGm(spell.name ?? "")) {
    return;
  }

  const { actor: targetActor, name } = await targetOf(entry);
  if (!targetActor) {
    return;
  }
  // The GM's client claims the entry for this Apply before doing its part of it
  const applyId = foundry.utils.randomID();
  const cast = bindApplyRequest(recordCast(record.system as any, record.id ?? "", spell, entry), {
    castMessageId: record.id ?? "",
    entryId: entry.id,
    applyId: applyId,
  });
  const applied = await applySpellEffect(spell, targetActor, name, cast);
  if (!applied) {
    return;
  }
  await continueSpellCast(record.id ?? "", [
    {
      kind: "applied",
      entryId: entry.id,
      applyId: applyId,
      effectUuids: applied.outcome === "applied" ? applied.effectUuids : [],
      blockedReason:
        applied.outcome === "blocked"
          ? applied.reason
          : applied.outcome === "resolved"
            ? "resolved"
            : "",
    },
  ]);
}
