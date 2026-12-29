import type { RuneItem } from "@item-model/rune-data-model.ts";
import { RuneTypeEnum } from "@item-model/rune-enums.ts";
import { localize, getSelectRuneOptions } from "../../system/util";
import {
  RqgItemSheetV2,
  type RqgItemSheetContext,
  type PrepareContextOptions,
} from "../rqg-item-sheet-v2";
import { systemId } from "../../system/config";
import { templatePaths } from "../../system/load-handlebars-templates";
import { buildItemName } from "../item-name";
import { ItemTypeEnum } from "@item-model/item-types.ts";

interface RuneSheetContext extends RqgItemSheetContext {
  opposingRuneOptions: SelectOptionData<string>[];
  minorRuneOptions: SelectOptionData<string>[];
  runeTypeOption: SelectOptionData<RuneTypeEnum>[];
  rqid: string;
}

export class RuneSheetV2 extends RqgItemSheetV2 {
  override get document(): RuneItem {
    return super.document as RuneItem;
  }

  static override DEFAULT_OPTIONS = {
    classes: [systemId, "item-sheet", "sheet", "rune"],
    position: { width: 600, height: 450 },
    form: { handler: RuneSheetV2.onSubmit, submitOnChange: true, closeOnSubmit: false },
    window: { resizable: true },
  };

  static override PARTS = {
    header: { template: templatePaths.itemRuneSheetV2Header },
    tabs: { template: "templates/generic/tab-navigation.hbs" },
    rune: { template: templatePaths.itemRuneSheetV2Rune, scrollable: [""] },
  };

  static override TABS = {
    sheet: {
      tabs: [{ id: "rune", label: "RQG.Item.SheetTab.Rune" }],
      initial: "rune",
      labelPrefix: null,
    },
  };

  override async _prepareContext(options: PrepareContextOptions): Promise<RuneSheetContext> {
    const base = await super._prepareContext(options);
    const system = base.system as any;

    if (!system.rune) {
      system.rune = this.document.name;
    }
    const rqid = this.document.flags?.[systemId]?.documentRqidFlags?.id ?? "";
    const opposingRuneOptions = getSelectRuneOptions(
      "RQG.Item.Rune.SetOpposingRunePlaceholder",
    ).filter((option) => option.value === "empty" || (rqid && option.value !== rqid));

    const context: RuneSheetContext = {
      ...base,
      rqid,
      opposingRuneOptions,
      minorRuneOptions: getSelectRuneOptions("RQG.Item.Rune.AddMinorRunePlaceholder"),
      runeTypeOption: Object.values(RuneTypeEnum).map((rt) => ({
        value: rt,
        label: localize(`RQG.Item.Rune.RuneType.${rt}`),
      })),
    };

    context.tabs = this._prepareTabs("sheet");

    return context;
  }

  protected static override async onSubmit(
    _event: SubmitEvent | Event,
    _form: HTMLFormElement,
    formData: foundry.applications.ux.FormDataExtended,
  ): Promise<void> {
    const sheet = this as unknown as RuneSheetV2;
    const data = formData.object as Record<string, unknown>;

    const name = buildItemName(ItemTypeEnum.Rune, {
      rune: data["system.rune"] ?? sheet.document.system.rune,
      runeType: data["system.runeType"] ?? sheet.document.system.runeType,
    });
    if (name) {
      data["name"] = name;
    }

    data["system.chance"] = Number(data["system.chance"]);

    await sheet.document.update(data);
  }
}
