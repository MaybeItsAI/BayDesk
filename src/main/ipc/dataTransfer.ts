import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  app,
  dialog,
  ipcMain,
  type OpenDialogOptions,
  type SaveDialogOptions,
} from "electron";
import type { BackupResult, UpdateCheckResult } from "../../shared/types";
import { createBackupPayload, parseBackupPayload } from "../backup";
import { checkLatestGithubRelease } from "../updateChecker";
import type { IpcContext } from "./context";

export function registerDataTransferIpcHandlers(ctx: IpcContext): void {
  ipcMain.handle(
    "data:exportBackup",
    async (_e, opts?: { includeSensitiveProfile?: boolean }): Promise<BackupResult> => {
      const dateStamp = new Date().toISOString().slice(0, 10);
      const parent = ctx.windows.getMainWindow() ?? undefined;
      const saveOpts: SaveDialogOptions = {
        title: "导出 BayDesk 数据备份",
        defaultPath: join(app.getPath("downloads"), `BayDesk_Backup_${dateStamp}.json`),
        filters: [{ name: "JSON 备份文件", extensions: ["json"] }],
      };
      const { canceled, filePath } = parent
        ? await dialog.showSaveDialog(parent, saveOpts)
        : await dialog.showSaveDialog(saveOpts);
      if (canceled || !filePath) return { ok: false, canceled: true };

      try {
        const payload = createBackupPayload(ctx.store.getSnapshot(), {
          includeSensitiveProfile: Boolean(opts?.includeSensitiveProfile),
        });
        writeFileSync(filePath, JSON.stringify(payload, null, 2), "utf-8");
        return {
          ok: true,
          filePath,
          summary: `已导出 ${payload.data.tasks.length} 条日程、${payload.data.archives.length} 条归档记录与 ${payload.data.timetable.length} 节课程`,
        };
      } catch (err) {
        return {
          ok: false,
          error: `导出备份失败：${err instanceof Error ? err.message : String(err)}`,
        };
      }
    }
  );

  ipcMain.handle("data:importBackup", async (): Promise<BackupResult> => {
    const parent = ctx.windows.getMainWindow() ?? undefined;
    const openOpts: OpenDialogOptions = {
      title: "选择 BayDesk JSON 备份文件恢复",
      properties: ["openFile"],
      filters: [{ name: "JSON 备份文件", extensions: ["json"] }],
    };
    const { canceled, filePaths } = parent
      ? await dialog.showOpenDialog(parent, openOpts)
      : await dialog.showOpenDialog(openOpts);
    if (canceled || filePaths.length === 0) return { ok: false, canceled: true };

    try {
      const raw = readFileSync(filePaths[0], "utf-8");
      const data = parseBackupPayload(raw);
      ctx.store.replaceAllUserData(data);
      ctx.reminders.refresh();
      ctx.windows.broadcastState();
      return {
        ok: true,
        filePath: filePaths[0],
        summary: `已恢复 ${data.tasks.length} 条日程、${data.archives.length} 条归档与 ${data.timetable.length} 节课程`,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  });

  ipcMain.handle("app:checkUpdate", async (): Promise<UpdateCheckResult> => {
    return checkLatestGithubRelease(app.getVersion());
  });
}
