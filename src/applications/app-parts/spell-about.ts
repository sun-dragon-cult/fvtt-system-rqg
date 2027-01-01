import type { RqgItem } from "@items/rqg-item.ts";
import { plainText } from "../../foundry-ui/token-hud-spell-effects";
import { Rqid } from "../../system/api/rqid-api";
import { templatePaths } from "../../system/load-handlebars-templates";
import { resolveSpellEffectRqid } from "../../system/spell-effects/resolve-spell-effect-rqid";
import { actsWhileActive, spellBehaviorOf } from "../../system/spell-effects/spell-behavior";
import { localize } from "../../system/util";

export type SpellAbout = {
  /** What is and isn't automated, as plain text. */
  note: string;
  /** A content link to the spell's description, "" when there is none or the user may not read it. */
  descriptionLink: string;
};

/**
 * A closed section about the spell, undefined when there is nothing to tell. The caller gives it a
 * summary or another way to open it. The texts are only looked up once it's opened, so a chat log
 * full of casts stays cheap to show.
 */
export function createSpellAbout(
  spell: RqgItem,
  options: { open?: boolean; onToggle?: (open: boolean) => void } = {},
): HTMLDetailsElement | undefined {
  if (!hasSpellAbout(spell)) {
    return undefined;
  }
  const details = document.createElement("details");
  details.className = "spell-about";
  const summary = document.createElement("summary");
  const body = document.createElement("div");
  body.className = "spell-about-body";
  details.append(summary, body);

  let filled = false;
  details.addEventListener("toggle", async () => {
    options.onToggle?.(details.open);
    if (!details.open || filled) {
      return;
    }
    filled = true;
    body.innerHTML = await foundry.applications.handlebars.renderTemplate(
      templatePaths.spellAbout,
      await getSpellAbout(spell),
    );
  });
  details.open = !!options.open;
  return details;
}

export function hasSpellAbout(spell: RqgItem): boolean {
  return (
    !!(spell.system as any).descriptionRqidLink?.rqid ||
    !!resolveSpellEffectRqid(spell as any) ||
    !!spellBehaviorOf(spell)
  );
}

export async function getSpellAbout(spell: RqgItem): Promise<SpellAbout> {
  const [effect, description] = await Promise.all([
    Rqid.fromRqid(resolveSpellEffectRqid(spell as any), undefined, true) as Promise<any>,
    Rqid.fromRqid((spell.system as any).descriptionRqidLink?.rqid, undefined, true) as Promise<any>,
  ]);
  const behavior = spellBehaviorOf(spell);
  const automatic =
    !!effect?.system?.changes?.length ||
    !!behavior?.apply ||
    !!behavior?.light ||
    !!behavior?.onNotApplied ||
    actsWhileActive(behavior);
  return {
    note:
      plainText(effect?.description ?? "") ||
      plainText(behavior?.note ?? "") ||
      localize(
        automatic
          ? "RQG.TokenHud.SpellEffectAutomatic"
          : effect
            ? "RQG.TokenHud.SpellEffectMarker"
            : "RQG.Item.Spell.About.NotAutomated",
      ),
    descriptionLink: description?.testUserPermission(game.user, "OBSERVER")
      ? description.toAnchor().outerHTML
      : "",
  };
}
