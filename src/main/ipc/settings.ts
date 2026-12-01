import { dialog, ipcMain, type OpenDialogOptions } from "electron";
import type { EventTag, ThemeMode } from "../../shared/types";
import { testAiConnection } from "../aiEngine";
import type { IpcContext } from "./context";

export function registerSettingsIpcHandlers(ctx: IpcContext): void {
  ipcMain.handle(
    "settings:updateAi",
    (
      _e,
      patch: {
        baseUrl?: string;
        model?: string;
        apiKey?: string;
      }
    ) => {
      ctx.store.updateAiSettings(patch);
      ctx.windows.broadcastState();
      return ctx.store.getSnapshot().settings;
    }
  );

  ipcMain.handle("settings:testAi", async () => {
    return testAiConnection(ctx.store.getAiRuntimeConfig());
  });

  ipcMain.handle("settings:updateCourses", (_e, courses: string[]) => {
    ctx.store.updateCourses(courses);
    ctx.windows.broadcastState();
    return ctx.store.getSnapshot().settings;
  });

  ipcMain.handle("settings:updateEventTags", (_e, tags: EventTag[]) => {
    ctx.store.updateEventTags(tags);
    ctx.windows.broadcastState();
    return ctx.store.getSnapshot().settings;
  });

  ipcMain.handle("settings:pickArchiveRoot", async () => {
    const parent = ctx.windows.getMainWindow() ?? undefined;
    const options: OpenDialogOptions = {
      title: "选择课程文件归档根目录",
      defaultPath: ctx.store.getArchiveRoot(),
      properties: ["openDirectory", "createDirectory"],
    };
    const { canceled, filePaths } = parent
      ? await dialog.showOpenDialog(parent, options)
      : await dialog.showOpenDialog(options);
    if (canceled || filePaths.length === 0) return { ok: false, canceled: true };
    ctx.store.updateArchiveRoot(filePaths[0]);
    ctx.windows.broadcastState();
    return { ok: true, archiveRoot: filePaths[0] };
  });

  ipcMain.handle("settings:updateShortcut", (_e, accelerator: string) => {
    ctx.store.updateShortcut(accelerator);
    const res = ctx.registerShortcut(accelerator);
    ctx.windows.broadcastState();
    return res;
  });

  ipcMain.handle("settings:clearData", () => {
    ctx.store.clearAllData();
    ctx.windows.broadcastState();
    return ctx.store.getSnapshot();
  });

  ipcMain.handle("settings:updateTheme", (_e, theme: ThemeMode) => {
    ctx.store.updateThemePreference(theme);
    ctx.windows.applyTheme(theme);
    return { ok: true };
  });
}
