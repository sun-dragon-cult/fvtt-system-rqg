import { localize } from "../../system/util";
import { AbilitySuccessLevelEnum } from "../ability-roll/ability-roll.defs";
import { ItemTypeEnum } from "@item-model/item-types.ts";
import { SpellRoll } from "../spell-roll/spell-roll";
import type { SpiritMagicRollOptions } from "./spirit-magic-roll.types";
import type { AnyObject, EmptyObject } from "fvtt-types/utils";

export class SpiritMagicRoll<D extends AnyObject = EmptyObject> extends SpellRoll<
  SpiritMagicRollOptions,
  D
> {
  /** Evaluate without posting; postSpellCastResult decides which card carries the result. */
  public static async roll(options: SpiritMagicRollOptions) {
    const roll = new SpiritMagicRoll(undefined, {}, options);
    await roll.evaluate();
    return roll;
  }

  protected override get itemType(): ItemTypeEnum {
    return ItemTypeEnum.SpiritMagic;
  }

  protected override get baseChance() {
    return { value: this.options.powX5, label: localize("RQG.Roll.SpiritMagicRoll.Base") };
  }

  protected override get costText(): string {
    const cost = this.options.levelUsed + (this.options.magicPointBoost ?? 0);
    const drawn = this.successLevel! <= AbilitySuccessLevelEnum.Success ? cost : 0;
    return localize("RQG.Roll.SpiritMagicRoll.MagicPointCost", { cost: drawn.toString() });
  }
}
