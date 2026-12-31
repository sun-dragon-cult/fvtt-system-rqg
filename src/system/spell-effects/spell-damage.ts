import { isDocumentSubType, localize } from "../util";
import { getSpeakerCompat } from "../fvtt-type-compat";
import { DamageRoll } from "../../rolls/damage-roll/damage-roll";
import { HitLocationRoll } from "../../rolls/hit-location-roll/hit-location-roll";
import { tokenOfDocument } from "./spell-across";
import type { SpellApplyScope } from "./apply-spell-effect";
import { actorRefUuid } from "../../data-model/shared/actor-ref";
import { ItemTypeEnum } from "@item-model/item-types.ts";
import type { RqidString } from "../api/rqid-api";
import type { DamageResult } from "@actors/rqg-actor.ts";
import type { HitLocationItem } from "@item-model/hit-location-data-model.ts";

/** The armor active effects, such as Protection and Shield, add to a location's natural armor. */
export function magicalArmorPoints(location: HitLocationItem): number {
  return Math.max(0, location.system.naturalAp - location._source.system.naturalAp);
}

/**
 * Roll a spell's damage and the hit location it strikes, shown like an attack's, then deal it to
 * the target once the dice have landed. `armorPoints` is 0 for damage armor doesn't stop, and
 * "magical" for damage only armor from spells stops; the location's own armor counts when it's left
 * out. `hitLocationRqid` strikes that location instead of a random one, if the target has it. Run as the GM when the target isn't the user's.
 *
 * @public since 6.2.0
 */
export async function dealSpellDamage(
  scope: SpellApplyScope,
  options: { formula: string; armorPoints?: number | "magical"; hitLocationRqid?: string },
): Promise<DamageResult> {
  const { spell, targetActor, targetName, cast } = scope;
  const casterUuid = actorRefUuid(cast.caster);
  const caster = casterUuid ? await fromUuid(casterUuid) : null;
  const casterToken = tokenOfDocument(caster);
  const speaker = getSpeakerCompat({
    token: casterToken ?? undefined,
    actor: casterToken?.actor ?? (caster instanceof Actor ? caster : undefined) ?? undefined,
  });
  const damageRoll = await new DamageRoll(options.formula).evaluate();
  const aimedAt = options.hitLocationRqid
    ? targetActor.getBestEmbeddedDocumentByRqid(options.hitLocationRqid as RqidString)
    : undefined;
  const aimedLocation = isDocumentSubType<HitLocationItem>(aimedAt, ItemTypeEnum.HitLocation)
    ? aimedAt
    : undefined;
  // A fixed "roll" shows the aimed location the way a rolled one is
  const hitLocationRoll = await new HitLocationRoll(
    String(aimedLocation?.system.dieFrom ?? "1d20"),
    {},
    {
      hitLocationNames: HitLocationRoll.tokenToHitLocationNames(targetActor),
      speaker: speaker,
    },
  ).evaluate();
  const location = aimedLocation ?? targetActor.getHitLocationByRoll(hitLocationRoll.total ?? 0);
  const armorPoints =
    options.armorPoints === "magical" ? magicalArmorPoints(location) : options.armorPoints;
  const flavorKey =
    armorPoints === 0
      ? "RQG.ChatMessage.SpellCast.Damage.StrikesIgnoringArmor"
      : options.armorPoints === "magical"
        ? "RQG.ChatMessage.SpellCast.Damage.StrikesMagicalArmor"
        : "RQG.ChatMessage.SpellCast.Damage.Strikes";
  // Without content, Foundry shows the rolls the way the attack card does
  const message = (await ChatMessage.create({
    speaker: speaker,
    flavor: localize(flavorKey, {
      spellName: spell.name ?? "",
      targetName: targetName,
      armorPoints: String(armorPoints ?? ""),
    }),
    rolls: [damageRoll, hitLocationRoll],
  } as any)) as ChatMessage | undefined;
  await game.dice3d?.waitFor3DAnimationByMessageID(message?.id ?? "");
  return targetActor.damage({
    amount: damageRoll.total,
    location: location,
    ...(armorPoints != null ? { armorPoints: armorPoints } : {}),
  });
}
