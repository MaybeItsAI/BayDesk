import { dialog, ipcMain, type OpenDialogOptions } from "electron";
import type {
  PluginActionInvokeResult,
  PluginOperationResult,
  PluginPanelState,
  PluginSummary,
} from "../../shared/types";
import type { IpcContext } from "./context";

async function pickPluginPackagePath(
  ctx: IpcContext,
  title: string
): Promise<string | null> {
  const parent = ctx.windows.getMainWindow() ?? undefined;
  const options: OpenDialogOptions = {
    title,
    properties: ["openFile"],
    filters: [
      { name: "BayDesk 插件包", extensions: ["bdpkg", "zip"] },
      { name: "所有文件", extensions: ["*"] },
    ],
  };
  const { canceled, filePaths } = parent
    ? await dialog.showOpenDialog(parent, options)
    : await dialog.showOpenDialog(options);
  if (canceled || filePaths.length === 0) return null;
  return filePaths[0];
}

export function registerPluginIpcHandlers(ctx: IpcContext): void {
  ipcMain.handle("plugins:list", (): PluginSummary[] => {
    return ctx.plugins.listPlugins();
  });

  ipcMain.handle(
    "plugins:installFromPath",
    async (_e, sourcePath: string): Promise<PluginOperationResult> => {
      return ctx.plugins.installPluginFromPath(sourcePath);
    }
  );

  ipcMain.handle("plugins:pickAndInstall", async (): Promise<PluginOperationResult> => {
    const picked = await pickPluginPackagePath(ctx, "选择本地 BayDesk 插件包（.bdpkg / .zip）");
    if (!picked) return { ok: false, canceled: true };
    return ctx.plugins.installPluginFromPath(picked);
  });

  ipcMain.handle(
    "plugins:enable",
    async (_e, pluginId: string): Promise<PluginOperationResult> => {
      return ctx.plugins.enablePlugin(pluginId);
    }
  );

  ipcMain.handle(
    "plugins:disable",
    async (_e, pluginId: string): Promise<PluginOperationResult> => {
      return ctx.plugins.disablePlugin(pluginId);
    }
  );

  ipcMain.handle(
    "plugins:updateFromPath",
    async (_e, pluginId: string, sourcePath: string): Promise<PluginOperationResult> => {
      return ctx.plugins.updatePluginFromPath(pluginId, sourcePath);
    }
  );

  ipcMain.handle(
    "plugins:pickAndUpdate",
    async (_e, pluginId: string): Promise<PluginOperationResult> => {
      const picked = await pickPluginPackagePath(ctx, "选择新版本 BayDesk 插件包进行更新");
      if (!picked) return { ok: false, canceled: true };
      return ctx.plugins.updatePluginFromPath(pluginId, picked);
    }
  );

  ipcMain.handle(
    "plugins:uninstall",
    async (_e, pluginId: string): Promise<PluginOperationResult> => {
      return ctx.plugins.uninstallPlugin(pluginId);
    }
  );

  ipcMain.handle(
    "plugins:getPanelState",
    async (_e, pluginId: string): Promise<PluginPanelState | null> => {
      return ctx.plugins.getPluginPanelState(pluginId);
    }
  );

  ipcMain.handle(
    "plugins:saveConfig",
    async (
      _e,
      pluginId: string,
      configPatch: Record<string, unknown>,
      secretPatch?: Record<string, string>
    ): Promise<PluginActionInvokeResult> => {
      return ctx.plugins.savePluginConfig(pluginId, configPatch, secretPatch);
    }
  );

  ipcMain.handle(
    "plugins:clearSecret",
    async (_e, pluginId: string, key: string): Promise<PluginActionInvokeResult> => {
      return ctx.plugins.clearPluginSecret(pluginId, key);
    }
  );

  ipcMain.handle(
    "plugins:invokeAction",
    async (
      _e,
      pluginId: string,
      action: string,
      payload?: Record<string, unknown>
    ): Promise<PluginActionInvokeResult> => {
      return ctx.plugins.invokePluginAction(pluginId, action, payload);
    }
  );
}
