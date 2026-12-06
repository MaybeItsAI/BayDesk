import { app, dialog, ipcMain, type OpenDialogOptions } from "electron";
import {
  detectAiProviderId,
  isLocalAiEndpoint,
  isSameAiHost,
  normalizeAiBaseUrl,
} from "../../shared/aiEndpoint";
import type {
  AiConfigDraft,
  AiProviderId,
  AiSettingsUpdatePatch,
  CourseMeta,
  EventTag,
  InboxWatchSettings,
  ThemeMode,
} from "../../shared/types";
import {
  fetchAiModels,
  testAiConnection,
  type AiRuntimeConfig,
} from "../aiEngine";
import type { IpcContext } from "./context";

function resolveDraftAiConfig(
  ctx: IpcContext,
  draft?: AiConfigDraft
): {
  config: AiRuntimeConfig;
  providerId: AiProviderId;
  crossHostMissingKey: boolean;
} {
  const activeSaved = ctx.store.getAiRuntimeConfig();
  const providerId: AiProviderId =
    draft?.providerId ??
    (draft?.baseUrl !== undefined
      ? detectAiProviderId(draft.baseUrl)
      : detectAiProviderId(activeSaved.baseUrl));
  const saved = ctx.store.getAiRuntimeConfig(providerId);
  const baseUrl = draft?.baseUrl !== undefined ? draft.baseUrl.trim() : saved.baseUrl;
  const model = draft?.model !== undefined ? draft.model.trim() : saved.model;
  const typedKey = draft?.apiKey?.trim() ?? "";

  if (typedKey) {
    return {
      config: { baseUrl, model, apiKey: typedKey },
      providerId,
      crossHostMissingKey: false,
    };
  }
  if (isLocalAiEndpoint(baseUrl)) {
    const reuseLocalKey = isSameAiHost(baseUrl, saved.baseUrl) ? saved.apiKey : "";
    return {
      config: { baseUrl, model, apiKey: reuseLocalKey },
      providerId,
      crossHostMissingKey: false,
    };
  }
  if (!draft?.baseUrl || isSameAiHost(baseUrl, saved.baseUrl)) {
    return {
      config: { baseUrl, model, apiKey: saved.apiKey },
      providerId,
      crossHostMissingKey: false,
    };
  }
  return {
    config: { baseUrl, model, apiKey: "" },
    providerId,
    crossHostMissingKey: Boolean(saved.apiKey.trim()),
  };
}

export function registerSettingsIpcHandlers(ctx: IpcContext): void {
  ipcMain.handle("settings:updateAi", (_e, patch: AiSettingsUpdatePatch) => {
    ctx.store.updateAiSettings(patch);
    ctx.windows.broadcastState();
    return ctx.store.getSnapshot().settings;
  });

  ipcMain.handle("settings:testAi", async (_e, draft?: AiConfigDraft) => {
    const { config, crossHostMissingKey } = resolveDraftAiConfig(ctx, draft);
    if (crossHostMissingKey) {
      return {
        ok: false,
        message: "已更换至新的接口地址，请填写该地址对应的 API Key 后再测试。",
      };
    }
    return testAiConnection(config);
  });

  ipcMain.handle("settings:fetchAiModels", async (_e, draft?: AiConfigDraft) => {
    const { config, providerId, crossHostMissingKey } = resolveDraftAiConfig(ctx, draft);
    if (crossHostMissingKey) {
      return {
        ok: false,
        models: [],
        message: "已更换至新的接口地址，请填写该地址对应的 API Key 后再获取模型列表。",
      };
    }
    const res = await fetchAiModels({
      baseUrl: config.baseUrl,
      apiKey: config.apiKey,
    });
    if (res.ok && res.models.length > 0) {
      const savedBase = normalizeAiBaseUrl(ctx.store.getAiRuntimeConfig(providerId).baseUrl);
      const draftBase = normalizeAiBaseUrl(config.baseUrl);
      if (savedBase && savedBase === draftBase) {
        ctx.store.updateAiSettings({
          providerId,
          availableModels: res.models.map((m) => m.id),
          activate: false,
        });
        ctx.windows.broadcastState();
      }
    }
    return res;
  });

  ipcMain.handle("settings:updateCourses", (_e, courses: string[]) => {
    ctx.store.updateCourses(courses);
    ctx.windows.broadcastState();
    return ctx.store.getSnapshot().settings;
  });

  ipcMain.handle(
    "settings:updateCourseMetas",
    (_e, metas: Record<string, CourseMeta>) => {
      ctx.store.updateCourseMetas(metas);
      ctx.windows.broadcastState();
      return ctx.store.getSnapshot().settings;
    }
  );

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

  ipcMain.handle(
    "settings:updateReminders",
    (_e, patch: { enabled?: boolean; defaultRemindMinutes?: number[] }) => {
      ctx.store.updateReminderSettings(patch);
      ctx.reminders.refresh();
      ctx.windows.broadcastState();
      return ctx.store.getSnapshot().settings;
    }
  );

  ipcMain.handle("settings:setOpenAtLogin", (_e, enabled: boolean) => {
    try {
      app.setLoginItemSettings({ openAtLogin: Boolean(enabled) });
      const actual = app.getLoginItemSettings().openAtLogin;
      ctx.store.setOpenAtLoginStatus(actual);
      ctx.windows.broadcastState();
      return { ok: true, openAtLogin: actual };
    } catch (err) {
      return {
        ok: false,
        error: `设置开机自启失败：${err instanceof Error ? err.message : String(err)}`,
      };
    }
  });

  ipcMain.handle("settings:setAutoCheckUpdates", (_e, enabled: boolean) => {
    ctx.store.setAutoCheckUpdates(Boolean(enabled));
    ctx.windows.broadcastState();
    return ctx.store.getSnapshot().settings;
  });

  ipcMain.handle(
    "settings:updateInboxWatch",
    (_e, patch: Partial<InboxWatchSettings>) => {
      ctx.store.updateInboxWatchSettings(patch);
      ctx.inboxWatcher.syncWatchers();
      ctx.windows.broadcastState();
      return ctx.store.getSnapshot().settings;
    }
  );

  ipcMain.handle("settings:pickInboxDirectory", async () => {
    const parent = ctx.windows.getMainWindow() ?? undefined;
    const options: OpenDialogOptions = {
      title: "选择要监听的新课件目录（仅提醒，不自动移动）",
      defaultPath: app.getPath("downloads"),
      properties: ["openDirectory"],
    };
    const { canceled, filePaths } = parent
      ? await dialog.showOpenDialog(parent, options)
      : await dialog.showOpenDialog(options);
    if (canceled || filePaths.length === 0) return { ok: false, canceled: true };
    const current = ctx.store.getInboxWatchSettings();
    ctx.store.updateInboxWatchSettings({
      directories: [...current.directories, filePaths[0]],
    });
    ctx.inboxWatcher.syncWatchers();
    ctx.windows.broadcastState();
    return { ok: true, directory: filePaths[0] };
  });

  ipcMain.handle("settings:clearData", () => {
    ctx.store.clearAllData();
    ctx.reminders.refresh();
    ctx.windows.broadcastState();
    return ctx.store.getSnapshot();
  });

  ipcMain.handle("settings:updateTheme", (_e, theme: ThemeMode) => {
    ctx.store.updateThemePreference(theme);
    ctx.windows.applyTheme(theme);
    return { ok: true };
  });
}
