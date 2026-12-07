import type { CultItem } from "@item-model/cult-data-model.ts";
import { CultRankEnum } from "@item-model/cult-enums.ts";
import { getRequiredDomDataset, getSelectRuneOptions } from "../../system/util";
import {
  RqgItemSheetV2,
  type RqgItemSheetContext,
  type AppV2RenderContext,
  type AppV2RenderOptions,
  type PrepareContextOptions,
} from "../rqg-item-sheet-v2";
import { systemId } from "../../system/config";
import { templatePaths } from "../../system/load-handlebars-templates";
import { buildItemName } from "../item-name";
import { ItemTypeEnum } from "@item-model/item-types.ts";

interface CultSheetContext extends RqgItemSheetContext {
  allRuneOptions: SelectOptionData<string>[];
  rankOptions: SelectOptionData<string>[];
  enrichedGifts: string;
  enrichedGeases: string;
  enrichedSubCults: string;
  enrichedHolyDays: string;
}

export class CultSheetV2 extends RqgItemSheetV2 {
  override get document(): CultItem {
    return super.document as CultItem;
  }

  static override DEFAULT_OPTIONS = {
    classes: [systemId, "item-sheet", "sheet", "cult"],
    position: { width: 700, height: 560 },
    form: { handler: CultSheetV2.onSubmit, submitOnChange: true, closeOnSubmit: false },
    window: { resizable: true },
  };

  static override PARTS = {
    header: { template: templatePaths.itemCultSheetV2Header },
    tabs: { template: "templates/generic/tab-navigation.hbs" },
    deity: { template: templatePaths.itemCultSheetV2Deity, scrollable: [""] },
    giftsandgeases: { template: templatePaths.itemCultSheetV2GiftsGeases, scrollable: [""] },
    cults: { template: templatePaths.itemCultSheetV2Cults, scrollable: [""] },
  };

  static override TABS = {
    sheet: {
      tabs: [
        { id: "deity", label: "RQG.Item.SheetTab.Deity" },
        { id: "giftsandgeases", label: "RQG.Item.SheetTab.GiftsAndGeases" },
        { id: "cults", label: "RQG.Item.SheetTab.Cults" },
      ],
      initial: "deity",
      labelPrefix: null,
    },
  };

  override async _prepareContext(options: PrepareContextOptions): Promise<CultSheetContext> {
    const base = await super._prepareContext(options);
    const system = base.system as any;

    if (!system.deity) {
      system.deity = this.document.name;
    }

    const context: CultSheetContext = {
      ...base,
      enrichedGifts: await foundry.applications.ux.TextEditor.implementation.enrichHTML(
        system.gifts,
      ),
      enrichedGeases: await foundry.applications.ux.TextEditor.implementation.enrichHTML(
        system.geases,
      ),
      enrichedSubCults: await foundry.applications.ux.TextEditor.implementation.enrichHTML(
        system.subCults,
      ),
      enrichedHolyDays: await foundry.applications.ux.TextEditor.implementation.enrichHTML(
        system.holyDays,
      ),
      rankOptions: Object.values(CultRankEnum).map((cr) => ({
        value: cr,
        label: "RQG.Actor.RuneMagic.CultRank." + cr,
      })),
      allRuneOptions: getSelectRuneOptions("RQG.Item.Cult.AddCultRunePlaceholder"),
    };

    const tabs = this._prepareTabs("sheet");
    if (!this.document.isEmbedded) {
      delete tabs["giftsandgeases"];
    }
    context.tabs = tabs;

    return context;
  }

  override async _onRender(
    context: AppV2RenderContext,
    options: AppV2RenderOptions,
  ): Promise<void> {
    await super._onRender(context, options);

    this.element.querySelectorAll<HTMLElement>("[data-add-cult]").forEach((el) => {
      el.addEventListener("click", async () => {
        this.document.system.joinedCults.push({
          rank: CultRankEnum.LayMember,
          cultName: undefined,
          tagline: "",
        });
        await this.document.update({
          system: { joinedCults: this.document.system.joinedCults },
        });
      });
    });

    this.element.querySelectorAll<HTMLElement>("[data-delete-cult]").forEach((el) => {
      el.addEventListener("click", async () => {
        const indexToDelete = Number(getRequiredDomDataset(el, "delete-cult"));
        this.document.system.joinedCults.splice(indexToDelete, 1);
        const newName = this.deriveItemName();
        await this.document.update({
          ...(newName ? { name: newName } : {}),
          system: { joinedCults: this.document.system.joinedCults },
        });
      });
    });
  }

  deriveItemName(): string {
    return CultSheetV2.deriveItemName(
      this.document.system.deity ?? "",
      this.document.system.joinedCults.map((c: any) => c.cultName),
    );
  }

  static deriveItemName(deity: string, cultNames: (string | undefined)[]): string {
    return buildItemName(ItemTypeEnum.Cult, {
      deity,
      joinedCults: cultNames.map((cultName) => ({ cultName })),
    });
  }

  protected static override async onSubmit(
    _event: SubmitEvent | Event,
    _form: HTMLFormElement,
    formData: foundry.applications.ux.FormDataExtended,
  ): Promise<void> {
    const sheet = this as unknown as CultSheetV2;
    const data = formData.object as Record<string, unknown>;

    const formCultName = data["system.joinedCults.cultName"];
    const formTagLine = data["system.joinedCults.tagline"];
    const formRank = data["system.joinedCults.rank"];

    let cultNames = Array.isArray(formCultName) ? formCultName : [formCultName];
    const taglines = Array.isArray(formTagLine) ? formTagLine : [formTagLine];
    const ranks = Array.isArray(formRank) ? formRank : [formRank];

    cultNames = cultNames.map((name) => name || data["system.deity"]);

    data["system.joinedCults"] = ranks.map((rank: any, index: number) => ({
      cultName: cultNames[index],
      tagline: taglines[index],
      rank: rank,
    }));

    const name = CultSheetV2.deriveItemName(data["system.deity"] as string, cultNames as string[]);
    if (name) {
      data["name"] = name;
    }

    await sheet.document.update(data);
  }
}
