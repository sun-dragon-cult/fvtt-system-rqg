import type { RqgItem } from "@items/rqg-item.ts";
import { plainText } from "../../foundry-ui/token-hud-spell-effects";
import { Rqid } from "../../system/api/rqid-api";
import { templatePaths } from "../../system/load-handlebars-templates";
import { resolveSpellEffectRqid } from "../../system/spell-effects/resolve-spell-effect-rqid";
import { actsWhileActive, spellBehaviorOf } from "../../system/spell-effects/spell-behavior";
import { localize } from "../../system/util";

export type SpellAbout = {
  /** How much of the spell the system handles. */
  automation: string;
  /** What the spell's effect says is and isn't automated, as plain text. */
  note: string;
  /** The spell's description, "" when there is none or the user may not read it. */
  descriptionHtml: string;
  /** A content link to the whole description. */
  descriptionLink: string;
};

/**
 * A closed "About the spell" section, undefined when there is nothing to tell. The texts are only
 * looked up once it's opened, so a chat log full of casts stays cheap to show.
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
  summary.textContent = localize("RQG.Item.Spell.About.Title");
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
    getDescription((spell.system as any).descriptionRqidLink?.rqid),
  ]);
  const behavior = spellBehaviorOf(spell);
  const automatic =
    !!effect?.system?.changes?.length ||
    !!behavior?.apply ||
    !!behavior?.light ||
    !!behavior?.onNotApplied ||
    actsWhileActive(behavior);
  return {
    automation: localize(
      automatic
        ? "RQG.TokenHud.SpellEffectAutomatic"
        : effect
          ? "RQG.TokenHud.SpellEffectMarker"
          : "RQG.Item.Spell.About.NotAutomated",
    ),
    note: plainText(effect?.description ?? ""),
    ...description,
  };
}

/** The first text page the user may read, and a link to the document it's in. */
async function getDescription(
  rqid: string | undefined,
): Promise<Pick<SpellAbout, "descriptionHtml" | "descriptionLink">> {
  const document = (await Rqid.fromRqid(rqid, undefined, true)) as any;
  const canRead = (doc: any) => !!doc?.testUserPermission?.(game.user, "OBSERVER");
  if (!canRead(document)) {
    return { descriptionHtml: "", descriptionLink: "" };
  }
  const pages: any[] = document.pages
    ? [...document.pages.contents].sort((a, b) => a.sort - b.sort)
    : [document];
  const page = pages.find((p) => !!p.text?.content && canRead(p));
  return {
    descriptionHtml: page
      ? await foundry.applications.ux.TextEditor.implementation.enrichHTML(page.text.content, {
          relativeTo: page,
        })
      : "",
    descriptionLink: document.toAnchor().outerHTML,
  };
}
