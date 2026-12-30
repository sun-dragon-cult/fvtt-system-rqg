import { localize } from "../util";
import { getSpeakerCompat } from "../fvtt-type-compat";
import { DamageRoll } from "../../rolls/damage-roll/damage-roll";
import { HitLocationRoll } from "../../rolls/hit-location-roll/hit-location-roll";
import { tokenOfDocument } from "./spell-across";
import type { SpellApplyScope } from "./apply-spell-effect";
import { actorRefUuid } from "../../data-model/shared/actor-ref";
import type { DamageResult } from "@actors/rqg-actor.ts";
import type { HitLocationItem } from "@item-model/hit-location-data-model.ts";

/** The armor active effects, such as Protection and Shield, add to a location's natural armor. */
export function magicalArmorPoints(location: HitLocationItem): number {
  return Math.max(0, location.system.naturalAp - location._source.system.naturalAp);
}

/**
 * Roll a spell's damage and the hit location it strikes, shown like an attack's, then deal it to
 * the target once the dice have landed. `armorPoints: 0` for damage armor doesn't stop, and
 * `magicalArmorOnly` for damage only armor from spells stops; the location's own armor counts when
 * both are left out. Run as the GM when the target isn't the user's.
 *
 * @public since 6.2.0
 */
export async function dealSpellDamage(
  scope: SpellApplyScope,
  options: { formula: string; armorPoints?: number; magicalArmorOnly?: boolean },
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
  const hitLocationRoll = await new HitLocationRoll(
    "1d20",
    {},
    {
      hitLocationNames: HitLocationRoll.tokenToHitLocationNames(targetActor),
      speaker: speaker,
    },
  ).evaluate();
  const location = targetActor.getHitLocationByRoll(hitLocationRoll.total ?? 0);
  const armorPoints = options.magicalArmorOnly ? magicalArmorPoints(location) : options.armorPoints;
  const flavorKey =
    armorPoints === 0
      ? "RQG.ChatMessage.SpellCast.Damage.StrikesIgnoringArmor"
      : options.magicalArmorOnly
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
