import { ipcMain } from "electron";
import type { LocalTemplate, ProfileField } from "../../shared/types";
import { DEFAULT_TEMPLATES } from "../defaults";
import type { IpcContext } from "./context";

// Chain C（隐私资料与本地模板）：100% 本地处理，严禁引入 AI 或网络模块。
export function registerProfileIpcHandlers(
  ctx: Pick<IpcContext, "store" | "windows">
): void {
  ipcMain.handle("profile:saveFields", (_e, fields: ProfileField[]) => {
    ctx.store.saveProfileFields(fields);
    ctx.windows.broadcastState();
    return { ok: true };
  });

  ipcMain.handle("profile:saveTemplates", (_e, templates: LocalTemplate[]) => {
    ctx.store.saveTemplates(templates);
    ctx.windows.broadcastState();
    return { ok: true };
  });

  ipcMain.handle("profile:loadPresetTemplates", () => {
    const existing = ctx.store.getSnapshot().templates;
    const existingNames = new Set(existing.map((t) => t.name));
    const toAdd = DEFAULT_TEMPLATES.filter((t) => !existingNames.has(t.name)).map(
      (t) => ({ ...t })
    );
    if (toAdd.length > 0) {
      ctx.store.saveTemplates([...existing, ...toAdd]);
      ctx.windows.broadcastState();
    }
    return { ok: true, added: toAdd.length };
  });
}
