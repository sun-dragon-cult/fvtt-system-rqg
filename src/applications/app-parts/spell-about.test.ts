import { beforeEach, describe, expect, it, vi } from "vitest";
import { Rqid } from "../../system/api/rqid-api";
import * as behaviors from "../../system/spell-effects/spell-behavior";
import { getSpellAbout, hasSpellAbout } from "./spell-about";

const spell = (effectRqid?: string, descriptionRqid?: string) =>
  ({
    system: {
      effectRqidLink: effectRqid ? { rqid: effectRqid } : undefined,
      descriptionRqidLink: descriptionRqid ? { rqid: descriptionRqid } : undefined,
    },
  }) as any;

const page = (content: string, sort: number, readable = true) => ({
  sort: sort,
  text: { content: content },
  testUserPermission: () => readable,
});
const journal = (pages: unknown[], readable = true) => ({
  pages: { contents: pages },
  testUserPermission: () => readable,
  toAnchor: () => ({ outerHTML: "<a>link</a>" }),
});

describe("spell about", () => {
  let documents: Record<string, unknown>;
  beforeEach(() => {
    vi.restoreAllMocks();
    documents = {};
    vi.spyOn(Rqid, "fromRqid").mockImplementation(async (rqid) => documents[rqid ?? ""] as any);
    vi.spyOn(behaviors, "spellBehaviorOf").mockReturnValue(undefined);
    (foundry.applications as any).ux = {
      ...(foundry.applications as any).ux,
      TextEditor: { implementation: { enrichHTML: async (html: string) => html } },
    };
  });

  it("has nothing to tell about a spell without an effect, description or behavior", () => {
    expect(hasSpellAbout(spell())).toBe(false);
    expect(hasSpellAbout(spell("ae..flight"))).toBe(true);
    expect(hasSpellAbout(spell(undefined, "je..flight"))).toBe(true);
  });

  it("gives the effect's note as plain text", async () => {
    documents["ae..flight"] = { system: {}, description: "<p>Not automated: flying</p>" };
    vi.spyOn(behaviors, "spellBehaviorOf").mockReturnValue({ note: "other" });
    expect((await getSpellAbout(spell("ae..flight"))).note).toBe("Not automated: flying");
  });

  it("gives the behavior's note when the effect has none", async () => {
    vi.spyOn(behaviors, "spellBehaviorOf").mockReturnValue({ apply: vi.fn(), note: "You choose" });
    expect((await getSpellAbout(spell())).note).toBe("You choose");
  });

  it("without a note, tells whether anything is automated", async () => {
    documents["ae..flight"] = { system: { changes: [] } };
    documents["ae..shield"] = { system: { changes: [{}] } };
    expect((await getSpellAbout(spell("ae..flight"))).note).toContain("SpellEffectMarker");
    expect((await getSpellAbout(spell("ae..shield"))).note).toContain("SpellEffectAutomatic");
    expect((await getSpellAbout(spell(undefined, "je..x"))).note).toContain("NotAutomated");
    vi.spyOn(behaviors, "spellBehaviorOf").mockReturnValue({ apply: vi.fn() });
    expect((await getSpellAbout(spell())).note).toContain("SpellEffectAutomatic");
  });

  it("shows the first text page the user may read", async () => {
    documents["je..x"] = journal([page("second", 2), page("secret", 0, false), page("first", 1)]);
    const about = await getSpellAbout(spell(undefined, "je..x"), true);
    expect(about.descriptionHtml).toBe("first");
    expect(about.descriptionLink).toBe("<a>link</a>");
  });

  it("only links to the description unless it's asked for", async () => {
    documents["je..x"] = journal([page("text", 0)]);
    const about = await getSpellAbout(spell(undefined, "je..x"));
    expect(about).toMatchObject({ descriptionHtml: "", descriptionLink: "<a>link</a>" });
  });

  it("leaves out a description the user may not read", async () => {
    documents["je..x"] = journal([page("text", 0)], false);
    const about = await getSpellAbout(spell(undefined, "je..x"), true);
    expect(about).toMatchObject({ descriptionHtml: "", descriptionLink: "" });
  });
});
