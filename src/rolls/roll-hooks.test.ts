import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RqgActor } from "../actors/rqg-actor";
import { ActorTypeEnum } from "../data-model/actor-data/rqg-actor-data";
import { AbilityDataModel } from "../data-model/item-data/ability-data-model";
import { AbilityRoll } from "./ability-roll/ability-roll";
import { AbilitySuccessLevelEnum } from "./ability-roll/ability-roll.defs";
import { CharacteristicRoll } from "./characteristic-roll/characteristic-roll";
import { SpiritMagicDataModel } from "../data-model/item-data/spirit-magic-data-model";
import { RuneMagicDataModel } from "../data-model/item-data/rune-magic-data-model";

vi.mock("../system/fvtt-type-compat", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSpeakerCompat: () => ({ alias: "Test Actor" }),
}));

const listeners = new Map<string, ((...args: any[]) => unknown)[]>();

function on(hook: string, fn: (...args: any[]) => unknown): void {
  listeners.set(hook, [...(listeners.get(hook) ?? []), fn]);
}

function createCharacterActor(): any {
  const actor = new RqgActor({ name: "Test Actor", type: ActorTypeEnum.Character }) as any;
  actor.type = ActorTypeEnum.Character;
  actor.checkExperience = vi.fn().mockResolvedValue(undefined);
  return actor;
}

describe("roll hooks (#1132)", () => {
  beforeEach(() => {
    listeners.clear();
    vi.stubGlobal("Hooks", {
      call: (hook: string, ...args: unknown[]) =>
        (listeners.get(hook) ?? []).every((fn) => fn(...args) !== false),
      callAll: (hook: string, ...args: unknown[]) => {
        (listeners.get(hook) ?? []).forEach((fn) => fn(...args));
        return true;
      },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe("ability rolls", () => {
    const success = { successLevel: AbilitySuccessLevelEnum.Success } as AbilityRoll;

    function abilityModel(embedded = true): any {
      const model: any = {
        parent: { name: "Climb", isEmbedded: embedded, getFlag: () => undefined },
        checkExperience: vi.fn().mockResolvedValue(undefined),
      };
      model.assertEmbedded = (AbilityDataModel.prototype as any).assertEmbedded;
      model.runPrepareHook = (AbilityDataModel.prototype as any).runPrepareHook;
      return model;
    }

    it("refuses to roll a skill that isn't on an actor", async () => {
      const rollAndShow = vi.spyOn(AbilityRoll, "rollAndShow");

      await expect(
        (AbilityDataModel.prototype as any).rollWithOptions.call(abilityModel(false), {
          naturalSkill: 50,
        }),
      ).rejects.toThrow();
      expect(rollAndShow).not.toHaveBeenCalled();
    });

    it("lets a prepare hook add modifiers, then reports the roll and checks experience", async () => {
      const rollAndShow = vi.spyOn(AbilityRoll, "rollAndShow").mockResolvedValue(success);
      const after = vi.fn();
      on("rqg.prepareAbilityRoll", (_item, options) => {
        options.modifiers.push({ description: "Demoralized", value: -20 });
      });
      on("rqg.abilityRoll", after);
      const model = abilityModel();

      const roll = await (AbilityDataModel.prototype as any).rollWithOptions.call(model, {
        naturalSkill: 50,
      });

      expect(rollAndShow).toHaveBeenCalledWith(
        expect.objectContaining({ modifiers: [{ description: "Demoralized", value: -20 }] }),
      );
      expect(after).toHaveBeenCalledWith(model.parent, success, expect.anything());
      expect(model.checkExperience).toHaveBeenCalledWith(AbilitySuccessLevelEnum.Success);
      expect(roll).toBe(success);
    });

    it("gives no experience check when a prepare hook says so", async () => {
      vi.spyOn(AbilityRoll, "rollAndShow").mockResolvedValue(success);
      on("rqg.prepareAbilityRoll", (_item, options) => {
        options.noExperienceCheck = true;
      });
      const model = abilityModel();

      await (AbilityDataModel.prototype as any).rollWithOptions.call(model, { naturalSkill: 50 });

      expect(model.checkExperience).not.toHaveBeenCalled();
    });

    it("refuses the roll with a warning when a prepare hook forbids it", async () => {
      const rollAndShow = vi.spyOn(AbilityRoll, "rollAndShow");
      const pre = vi.fn();
      const warn = vi.fn();
      vi.stubGlobal("ui", { notifications: { warn } });
      on("rqg.prepareAbilityRoll", (_item, _options, preparation) => {
        preparation.forbidden = "Too scared";
      });
      on("rqg.preAbilityRoll", pre);

      const roll = await (AbilityDataModel.prototype as any).rollWithOptions.call(abilityModel(), {
        naturalSkill: 50,
      });

      expect(roll).toBeUndefined();
      expect(warn).toHaveBeenCalledWith("Too scared");
      expect(pre).not.toHaveBeenCalled();
      expect(rollAndShow).not.toHaveBeenCalled();
    });

    it("rolls nothing when a pre hook returns false", async () => {
      const rollAndShow = vi.spyOn(AbilityRoll, "rollAndShow");
      const after = vi.fn();
      on("rqg.preAbilityRoll", () => false);
      on("rqg.abilityRoll", after);
      const model = abilityModel();

      const roll = await (AbilityDataModel.prototype as any).rollWithOptions.call(model, {
        naturalSkill: 50,
      });

      expect(roll).toBeUndefined();
      expect(rollAndShow).not.toHaveBeenCalled();
      expect(after).not.toHaveBeenCalled();
      expect(model.checkExperience).not.toHaveBeenCalled();
    });
  });

  describe("characteristic rolls", () => {
    it("prepares the roll for a dialog without rolling", () => {
      const rollAndShow = vi.spyOn(CharacteristicRoll, "rollAndShow");
      on("rqg.prepareCharacteristicRoll", (_actor, options, preparation) => {
        options.modifiers.push({ description: "Berserker", value: 5 });
        preparation.forbidden = "No";
      });
      const actor = createCharacterActor();
      actor.system = { characteristics: { constitution: { value: 18 } } };
      const own = [{ description: "Augment", value: 0 }];

      const { options, preparation } = actor.prepareCharacteristicRoll("constitution", {
        modifiers: own,
      });

      expect(options.modifiers).toEqual([
        { description: "Augment", value: 0 },
        { description: "Berserker", value: 5 },
      ]);
      expect(own).toHaveLength(1);
      expect(preparation).toEqual({ forbidden: "No" });
      expect(rollAndShow).not.toHaveBeenCalled();
    });

    it("runs both hooks around the roll and checks experience", async () => {
      const roll = { successLevel: AbilitySuccessLevelEnum.Special } as CharacteristicRoll;
      vi.spyOn(CharacteristicRoll, "rollAndShow").mockResolvedValue(roll);
      const before = vi.fn();
      const after = vi.fn();
      on("rqg.preCharacteristicRoll", before);
      on("rqg.characteristicRoll", after);
      const actor = createCharacterActor();
      const options = { characteristicName: "power", characteristicValue: 12 };

      await actor["rollCharacteristicWithOptions"](options);

      expect(before).toHaveBeenCalledWith(actor, expect.objectContaining({ modifiers: [] }));
      expect(after).toHaveBeenCalledWith(actor, roll, options);
      expect(actor.checkExperience).toHaveBeenCalledWith("power", AbilitySuccessLevelEnum.Special);
    });

    it("rolls nothing when a pre hook returns false", async () => {
      const rollAndShow = vi.spyOn(CharacteristicRoll, "rollAndShow");
      on("rqg.preCharacteristicRoll", () => false);
      const actor = createCharacterActor();

      const roll = await actor["rollCharacteristicWithOptions"]({
        characteristicName: "power",
        characteristicValue: 12,
      });

      expect(roll).toBeUndefined();
      expect(rollAndShow).not.toHaveBeenCalled();
      expect(actor.checkExperience).not.toHaveBeenCalled();
    });
  });

  describe("reputation rolls", () => {
    it("runs both hooks around the roll", async () => {
      const roll = { successLevel: AbilitySuccessLevelEnum.Failure } as AbilityRoll;
      vi.spyOn(AbilityRoll, "rollAndShow").mockResolvedValue(roll);
      const after = vi.fn();
      on("rqg.preReputationRoll", (_actor, options) => {
        options.modifiers.push({ description: "Famous here", value: 10 });
      });
      on("rqg.reputationRoll", after);
      const actor = createCharacterActor();

      const result = await actor["rollReputationWithOptions"]({ naturalSkill: 15 });

      expect(result).toBe(roll);
      expect(after).toHaveBeenCalledWith(
        actor,
        roll,
        expect.objectContaining({ modifiers: [{ description: "Famous here", value: 10 }] }),
      );
    });

    it("rolls nothing when a pre hook returns false", async () => {
      const rollAndShow = vi.spyOn(AbilityRoll, "rollAndShow");
      on("rqg.preReputationRoll", () => false);
      const actor = createCharacterActor();

      expect(await actor["rollReputationWithOptions"]({ naturalSkill: 15 })).toBeUndefined();
      expect(rollAndShow).not.toHaveBeenCalled();
    });
  });

  describe("spell casts", () => {
    const caster = { type: "character", system: { characteristics: { power: { value: 12 } } } };

    const originalCanvas = (globalThis as any).canvas;
    beforeEach(() => {
      // cast() looks for the caster's token on the scene
      (globalThis as any).canvas = undefined;
    });
    afterEach(() => {
      (globalThis as any).canvas = originalCanvas;
    });

    it("passes the spirit magic cast options to rqg.preSpellCast, and a false stops the cast", async () => {
      const before = vi.fn().mockReturnValue(false);
      on("rqg.preSpellCast", before);
      const model: any = {
        parent: { name: "Heal", img: "heal.svg" },
        points: 2,
        getCastValidationError: vi.fn(),
        prepareCast: SpiritMagicDataModel.prototype.prepareCast,
        castWithoutDialog: (SpiritMagicDataModel.prototype as any).castWithoutDialog,
      };

      const roll = await SpiritMagicDataModel.prototype.cast.call(model, caster as any, {
        skipDialog: true,
        magicPointBoost: 1,
        modifiers: [{ description: "Meditate", value: 10 }],
      });

      expect(roll).toBeUndefined();
      expect(before).toHaveBeenCalledWith(
        model.parent,
        caster,
        expect.objectContaining({
          powX5: 60,
          levelUsed: 2,
          magicPointBoost: 1,
          modifiers: [{ description: "Meditate", value: 10 }],
        }),
      );
      expect(model.getCastValidationError).not.toHaveBeenCalled();
    });

    it("stops a cast a prepare hook forbids before the pre hook runs", async () => {
      const pre = vi.fn();
      const warn = vi.fn();
      vi.stubGlobal("ui", { notifications: { warn } });
      on("rqg.prepareSpellCast", (_spell, _caster, _options, preparation) => {
        preparation.forbidden = "Berserk";
      });
      on("rqg.preSpellCast", pre);
      const model: any = {
        parent: { name: "Heal", img: "heal.svg" },
        points: 2,
        prepareCast: SpiritMagicDataModel.prototype.prepareCast,
        castWithoutDialog: (SpiritMagicDataModel.prototype as any).castWithoutDialog,
      };

      const roll = await SpiritMagicDataModel.prototype.cast.call(model, caster as any, {
        skipDialog: true,
      });

      expect(roll).toBeUndefined();
      expect(warn).toHaveBeenCalledWith("Berserk");
      expect(pre).not.toHaveBeenCalled();
    });

    it("checks the rune magic cast with what the pre hook changed", async () => {
      on("rqg.preSpellCast", (_spell, _caster, options) => {
        options.levelUsed = 3;
      });
      const model: any = {
        parent: { name: "Shield", img: "shield.svg" },
        points: 1,
        isOneUse: false,
        getCastingCult: () => ({ id: "cult" }),
        getStrongestEligibleRune: () => ({ name: "Truth", system: { chance: 80 } }),
        getCastValidationError: vi.fn().mockReturnValue("no rune points"),
        prepareCast: RuneMagicDataModel.prototype.prepareCast,
        castWithoutDialog: (RuneMagicDataModel.prototype as any).castWithoutDialog,
      };
      vi.stubGlobal("ui", { notifications: { warn: vi.fn() } });

      const roll = await RuneMagicDataModel.prototype.cast.call(model, caster as any, {
        skipDialog: true,
      });

      expect(roll).toBeUndefined();
      expect(model.getCastValidationError).toHaveBeenCalledWith(
        3,
        0,
        expect.anything(),
        expect.anything(),
        caster,
      );
    });
  });
});
