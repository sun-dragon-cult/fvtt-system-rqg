import { templatePaths } from "../../system/load-handlebars-templates";
import { localize } from "../../system/util";

/** What only the real missile gets: Sureshot (RBM p.97) doesn't reach Multimissile's copies. */
const realMissileOnly = ["sureHit", "undefendable", "noExperienceCheck"] as const;

/**
 * Post `count` more attacks like the one on an attack card, for the magical missiles of
 * Multimissile (RBM p.117). Each is rolled and defended separately; none uses ammunition, and only
 * the original can impale or crush.
 */
export async function postMagicMissiles(attackMessage: ChatMessage, count: number): Promise<void> {
  const source = attackMessage.toObject() as unknown as {
    system: Record<string, unknown>;
    flavor?: string;
    speaker: ChatMessage.SpeakerData;
  };
  const system: Record<string, unknown> = {
    ...foundry.utils.deepClone(source.system),
    attackIsMagicMissile: true,
  };
  // The source of a JSONField is a string
  const attackRoll = system["attackRoll"];
  if (typeof attackRoll === "string") {
    const roll = JSON.parse(attackRoll) as { options?: Record<string, unknown> };
    for (const key of realMissileOnly) {
      delete roll.options?.[key];
    }
    system["attackRoll"] = JSON.stringify(roll);
  }
  const content = await foundry.applications.handlebars.renderTemplate(
    templatePaths.attackChatMessage,
    system,
  );
  for (let i = 0; i < Math.max(0, Math.trunc(count)); i++) {
    await ChatMessage.create({
      type: "combat",
      system,
      flavor: `${source.flavor ?? ""} (${localize("RQG.Dialog.Attack.MagicMissile")})`,
      content,
      speaker: source.speaker,
    } as any);
  }
}
