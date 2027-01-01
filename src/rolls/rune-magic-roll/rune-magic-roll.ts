import { localize } from "../../system/util";
import { ItemTypeEnum } from "@item-model/item-types.ts";
import { RuneMagicDataModel } from "@item-model/rune-magic-data-model.ts";
import { SpellRoll } from "../spell-roll/spell-roll";
import type { RuneMagicRollOptions } from "./rune-magic-roll.types";
import type { AnyObject, EmptyObject } from "fvtt-types/utils";

export class RuneMagicRoll<D extends AnyObject = EmptyObject> extends SpellRoll<
  RuneMagicRollOptions,
  D
> {
  /** Evaluate without posting; postSpellCastResult decides which card carries the result. */
  public static async roll(options: RuneMagicRollOptions) {
    const roll = new RuneMagicRoll(undefined, {}, options);
    await roll.evaluate();
    return roll;
  }

  protected override get itemType(): ItemTypeEnum {
    return ItemTypeEnum.RuneMagic;
  }

  protected override get baseChance() {
    return { value: Number(this.options.usedRuneChance ?? 0), label: this.options.usedRuneName };
  }

  protected override get costText(): string {
    const cost = RuneMagicDataModel.calculatePointCosts(
      this.successLevel ?? 0,
      this.options.levelUsed,
      this.options.magicPointBoost,
    );
    return localize(
      this.options.isOneUse
        ? "RQG.Roll.RuneMagicRoll.OneUseUsageCost"
        : "RQG.Roll.RuneMagicRoll.UsageCost",
      { runePointsCost: cost.rp.toString(), magicPointCost: cost.mp.toString() },
    );
  }
}
