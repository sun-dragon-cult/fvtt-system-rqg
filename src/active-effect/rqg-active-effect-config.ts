import type { DeepPartial } from "fvtt-types/utils";
import { decorateRqidFrameButton, getRqidFrameButton } from "../documents/rqid-sheet-button";

export class RqgActiveEffectConfig extends foundry.applications.sheets.ActiveEffectConfig {
  override _getFrameButtons(
    options: DeepPartial<foundry.applications.api.ApplicationV2.RenderOptions>,
  ): foundry.applications.api.ApplicationV2.HeaderControlsEntry[] {
    const buttons = super._getFrameButtons(options);
    buttons.unshift(getRqidFrameButton(this as unknown as DocumentSheet<any, any>));
    return buttons;
  }

  override async _preparePartContext(
    partId: string,
    context: foundry.applications.sheets.ActiveEffectConfig.RenderContext,
    options: DeepPartial<foundry.applications.sheets.ActiveEffectConfig.RenderOptions>,
  ) {
    const partContext = await super._preparePartContext(partId, context, options);
    if (partId === "details") {
      // Statuses a module sets without registering them would be dropped on save otherwise
      const statuses = (partContext as { statuses?: { value: string; label: string }[] }).statuses;
      const listed = new Set(statuses?.map((status) => status.value));
      for (const id of this.document._source.statuses ?? []) {
        if (!listed.has(id)) {
          statuses?.push({ value: id, label: id });
        }
      }
    }
    return partContext;
  }

  override async _onRender(
    context: DeepPartial<foundry.applications.sheets.ActiveEffectConfig.RenderContext>,
    options: DeepPartial<foundry.applications.sheets.ActiveEffectConfig.RenderOptions>,
  ): Promise<void> {
    await super._onRender(context, options);
    await decorateRqidFrameButton(this as unknown as DocumentSheet<any, any>);
  }
}
