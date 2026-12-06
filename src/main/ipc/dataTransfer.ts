import { spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  app,
  dialog,
  ipcMain,
  shell,
  type OpenDialogOptions,
  type SaveDialogOptions,
} from "electron";
import type {
  BackupResult,
  UpdateAssetInfo,
  UpdateCheckResult,
  UpdateDownloadStatus,
} from "../../shared/types";
import { createBackupPayload, parseBackupPayload } from "../backup";
import {
  checkLatestGithubRelease,
  DEFAULT_GITHUB_REPO,
  downloadReleaseAsset,
  isPortableBuild,
} from "../updateChecker";
import type { IpcContext } from "./context";

export function registerDataTransferIpcHandlers(ctx: IpcContext): void {
  ipcMain.handle("data:exportBackup", async (): Promise<BackupResult> => {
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
        const payload = createBackupPayload(ctx.store.getSnapshot());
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

  let activeDownloadAbort: AbortController | null = null;
  let downloadedUpdate: {
    filePath: string;
    fileName: string;
    version: string;
    canAutoInstall: boolean;
  } | null = null;

  ipcMain.handle("app:checkUpdate", async (): Promise<UpdateCheckResult> => {
    return checkLatestGithubRelease(app.getVersion(), DEFAULT_GITHUB_REPO, {
      platform: process.platform,
      arch: process.arch,
      isPortable: isPortableBuild(),
    });
  });

  ipcMain.handle(
    "app:downloadUpdate",
    async (
      _e,
      payload: { version: string; asset: UpdateAssetInfo; canAutoInstall?: boolean }
    ): Promise<UpdateDownloadStatus> => {
      if (!payload?.asset?.downloadUrl || !payload?.asset?.name) {
        return { phase: "error", error: "缺少可用的更新安装包信息。" };
      }
      if (activeDownloadAbort) {
        activeDownloadAbort.abort();
      }
      const controller = new AbortController();
      activeDownloadAbort = controller;
      const canAutoInstall = Boolean(payload.canAutoInstall && process.platform === "win32" && !isPortableBuild());

      const initial: UpdateDownloadStatus = {
        phase: "downloading",
        version: payload.version,
        fileName: payload.asset.name,
        receivedBytes: 0,
        totalBytes: payload.asset.sizeBytes,
        percent: 0,
        canAutoInstall,
      };
      ctx.windows.broadcastUpdateStatus(initial);

      try {
        const targetDir = join(app.getPath("temp"), "baydesk-updates");
        const { filePath, fileName } = await downloadReleaseAsset({
          asset: payload.asset,
          version: payload.version,
          targetDir,
          canAutoInstall,
          signal: controller.signal,
          onProgress: (status) => ctx.windows.broadcastUpdateStatus(status),
        });
        downloadedUpdate = {
          filePath,
          fileName,
          version: payload.version,
          canAutoInstall,
        };
        const doneStatus: UpdateDownloadStatus = {
          phase: "downloaded",
          version: payload.version,
          fileName,
          filePath,
          percent: 100,
          canAutoInstall,
        };
        ctx.windows.broadcastUpdateStatus(doneStatus);
        return doneStatus;
      } catch (err) {
        const errStatus: UpdateDownloadStatus = {
          phase: "error",
          version: payload.version,
          fileName: payload.asset.name,
          error:
            err instanceof Error && err.name === "AbortError"
              ? "已取消下载更新。"
              : err instanceof Error
                ? err.message
                : String(err),
        };
        ctx.windows.broadcastUpdateStatus(errStatus);
        return errStatus;
      } finally {
        if (activeDownloadAbort === controller) {
          activeDownloadAbort = null;
        }
      }
    }
  );

  ipcMain.handle(
    "app:installUpdate",
    async (): Promise<{ ok: boolean; launchedInstaller?: boolean; error?: string }> => {
      if (!downloadedUpdate || !existsSync(downloadedUpdate.filePath)) {
        return { ok: false, error: "未找到已下载的更新安装包，请重新下载。" };
      }
      const { filePath, fileName, version, canAutoInstall } = downloadedUpdate;
      ctx.windows.broadcastUpdateStatus({
        phase: "installing",
        version,
        fileName,
        filePath,
        percent: 100,
        canAutoInstall,
      });

      try {
        if (canAutoInstall && process.platform === "win32") {
          const child = spawn(filePath, [], {
            detached: true,
            stdio: "ignore",
          });
          child.unref();
          ctx.windows.markQuitting();
          setTimeout(() => app.quit(), 250);
          return { ok: true, launchedInstaller: true };
        }
        const openErr = await shell.openPath(filePath);
        if (openErr) {
          shell.showItemInFolder(filePath);
        }
        return { ok: true, launchedInstaller: false };
      } catch (err) {
        return {
          ok: false,
          error: `启动安装包失败：${err instanceof Error ? err.message : String(err)}`,
        };
      }
    }
  );
}
