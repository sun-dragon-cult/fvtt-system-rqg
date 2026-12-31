import { beforeEach, describe, expect, it, vi } from "vitest";
import { dealSpellDamage } from "./spell-damage";

const hitLocationFormulas = vi.hoisted(() => [] as string[]);

vi.mock("../../rolls/damage-roll/damage-roll", () => ({
  DamageRoll: class {
    total = 5;
    evaluate = async () => this;
  },
}));
vi.mock("../../rolls/hit-location-roll/hit-location-roll", () => ({
  HitLocationRoll: class {
    static tokenToHitLocationNames = () => [];
    total = 3;
    constructor(formula: string) {
      hitLocationFormulas.push(formula);
    }
    evaluate = async () => this;
  },
}));
vi.mock("../fvtt-type-compat", () => ({ getSpeakerCompat: () => ({}) }));
vi.mock("./spell-across", () => ({ tokenOfDocument: () => undefined }));

const headRqid = "i.hit-location.head";
const location = (name: string, dieFrom: number) => ({
  type: "hitLocation",
  name,
  system: { dieFrom, naturalAp: 3 },
  _source: { system: { naturalAp: 1 } },
});
const head = location("Head", 19);
const leg = location("Leg", 1);

function strike(items: Record<string, unknown>, hitLocationRqid?: string) {
  const targetActor = {
    getBestEmbeddedDocumentByRqid: (rqid: string) => items[rqid],
    getHitLocationByRoll: () => leg,
    damage: vi.fn(),
  };
  const scope = {
    spell: { name: "Mindblast" },
    targetActor,
    targetName: "Victim",
    cast: { caster: { actorUuid: "", tokenUuid: "" } },
  };
  return dealSpellDamage(scope as any, {
    formula: "1d6+2",
    armorPoints: "magical",
    ...(hitLocationRqid ? { hitLocationRqid } : {}),
  }).then(() => targetActor.damage.mock.calls[0]?.[0]);
}

describe("dealSpellDamage", () => {
  beforeEach(() => {
    hitLocationFormulas.length = 0;
    vi.stubGlobal("ChatMessage", { create: vi.fn(async () => ({ id: "m" })) });
  });

  it("strikes a random location by default", async () => {
    expect(await strike({ [headRqid]: head })).toMatchObject({ location: leg });
    expect(hitLocationFormulas).toEqual(["1d20"]);
  });

  it("strikes the asked for location, with the armor spells give it", async () => {
    expect(await strike({ [headRqid]: head }, headRqid)).toEqual({
      amount: 5,
      location: head,
      armorPoints: 2,
    });
    expect(hitLocationFormulas).toEqual(["19"]);
  });

  it("strikes a random location when the target doesn't have the one asked for", async () => {
    expect(await strike({}, headRqid)).toMatchObject({ location: leg });
    expect(hitLocationFormulas).toEqual(["1d20"]);
  });
});
