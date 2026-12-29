import { passionKey, passionLabel, type PassionItem } from "@item-model/passion-data-model.ts";
import { PassionsEnum, passionKeys } from "@item-model/passion-enums.ts";
import {
  RqgItemSheetV2,
  type RqgItemSheetContext,
  type PrepareContextOptions,
} from "../rqg-item-sheet-v2";
import { systemId } from "../../system/config";
import { templatePaths } from "../../system/load-handlebars-templates";
import { buildItemName } from "../item-name";
import { ItemTypeEnum } from "@item-model/item-types.ts";

interface PassionSheetContext extends RqgItemSheetContext {
  enrichedDescription: string;
  enrichedGmNotes: string;
  /** The stored passion as shown in the current language */
  passionLabel: string;
  /** Labels of the known passions */
  passionTypes: string[];
}

export class PassionSheetV2 extends RqgItemSheetV2 {
  /** Map passion type → image path */
  static passionImgUrl = new Map<string, string>([
    [PassionsEnum.Ambition, "systems/rqg/assets/images/passion/ambition.svg"],
    [PassionsEnum.Cowardly, "systems/rqg/assets/images/passion/cowardly.svg"],
    [PassionsEnum.Devotion, "systems/rqg/assets/images/passion/devotion.svg"],
    [PassionsEnum.Fear, "systems/rqg/assets/images/passion/fear.svg"],
    [PassionsEnum.Gluttony, "systems/rqg/assets/images/passion/gluttony.svg"],
    [PassionsEnum.Hate, "systems/rqg/assets/images/passion/hate.svg"],
    [PassionsEnum.Honor, "systems/rqg/assets/images/passion/honor.svg"],
    [PassionsEnum.Loyalty, "systems/rqg/assets/images/passion/loyalty.svg"],
    [PassionsEnum.Love, "systems/rqg/assets/images/passion/love.svg"],
    [PassionsEnum.Vanity, "systems/rqg/assets/images/passion/vanity.svg"],
  ]);

  override get document(): PassionItem {
    return super.document as PassionItem;
  }

  static override DEFAULT_OPTIONS = {
    classes: [systemId, "item-sheet", "sheet", "passion"],
    position: { width: 600, height: 310 },
    form: { handler: PassionSheetV2.onSubmit, submitOnChange: true, closeOnSubmit: false },
    window: { resizable: true },
  };

  static override PARTS = {
    header: { template: templatePaths.itemPassionSheetV2Header },
    tabs: { template: "templates/generic/tab-navigation.hbs" },
    passion: { template: templatePaths.itemPassionSheetV2Passion, scrollable: [""] },
    backstory: { template: templatePaths.itemPassionSheetV2Backstory, scrollable: [""] },
    gm: { template: templatePaths.itemPassionSheetV2Gm, scrollable: [""] },
  };

  static override TABS = {
    sheet: {
      tabs: [
        { id: "passion", label: "RQG.Item.SheetTab.Passion" },
        { id: "backstory", label: "RQG.Item.Passion.BackStory" },
        { id: "gm", label: "RQG.Item.SheetTab.GMNotes" },
      ],
      initial: "passion",
      labelPrefix: null,
    },
  };

  override async _prepareContext(options: PrepareContextOptions): Promise<PassionSheetContext> {
    const base = await super._prepareContext(options);
    const system = base.system as any;

    const context: PassionSheetContext = {
      ...base,
      enrichedDescription: await foundry.applications.ux.TextEditor.implementation.enrichHTML(
        system.description,
      ),
      enrichedGmNotes: await foundry.applications.ux.TextEditor.implementation.enrichHTML(
        system.gmNotes,
      ),
      passionLabel: passionLabel(system.passion),
      passionTypes: passionKeys.map(passionLabel),
    };

    if (!context.isGM && this.tabGroups?.["sheet"] === "gm") {
      this.tabGroups["sheet"] = PassionSheetV2.TABS["sheet"].initial;
    }

    context.tabs = this._prepareTabs("sheet");

    if (!context.isGM) {
      delete context.tabs["gm"];
    }

    return context;
  }

  protected static override async onSubmit(
    _event: SubmitEvent | Event,
    _form: HTMLFormElement,
    formData: foundry.applications.ux.FormDataExtended,
  ): Promise<void> {
    const sheet = this as unknown as PassionSheetV2;
    const data = formData.object as Record<string, unknown>;

    const passion = passionKey(String(data["system.passion"] ?? sheet.document.system.passion));
    data["system.passion"] = passion;
    const name = buildItemName(ItemTypeEnum.Passion, {
      passion,
      subject: data["system.subject"] ?? sheet.document.system.subject,
    });
    if (name) {
      data["name"] = name;
    }

    const img = PassionSheetV2.passionImgUrl.get(passion);
    if (img) {
      data["img"] = img;
    }

    await sheet.document.update(data);
  }
}
