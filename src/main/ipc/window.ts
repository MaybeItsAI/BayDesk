import { clipboard, ipcMain, shell } from "electron";
import type { NoticeImageInput } from "../../shared/types";
import type { IpcContext } from "./context";

export function parseSafeExternalUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return null;
  } catch {
    // 非法 URL 格式时拒绝打开外部浏览器
    return null;
  }
}

export function registerWindowIpcHandlers(
  ctx: Pick<IpcContext, "store" | "windows">
): void {
  ipcMain.handle("state:get", () => ctx.store.getSnapshot());

  ipcMain.handle("clipboard:read", async () => {
    try {
      return await clipboard.readText();
    } catch {
      // 剪贴板不可用或无文本内容时安全返回空字符串
      return "";
    }
  });

  ipcMain.handle("clipboard:readImage", async (): Promise<NoticeImageInput | null> => {
    try {
      const items = await clipboard.read();
      for (const item of items) {
        const imgType = item.types.find((t) => t.startsWith("image/"));
        if (!imgType) continue;
        const blob = await item.getType(imgType);
        if (!("arrayBuffer" in blob)) continue;
        const buf = Buffer.from(await blob.arrayBuffer());
        if (buf.length === 0) continue;
        return {
          dataUrl: `data:${imgType};base64,${buf.toString("base64")}`,
          name: imgType.includes("jpeg") ? "剪贴板截图.jpg" : "剪贴板截图.png",
        };
      }
    } catch {
      // 剪贴板为空或不含支持的图片格式时安全忽略
    }
    return null;
  });

  ipcMain.handle("clipboard:write", async (_e, text: string) => {
    await clipboard.writeText(String(text ?? ""));
    return { ok: true };
  });

  ipcMain.handle("shell:openExternal", async (_e, rawUrl: string) => {
    const safeUrl = parseSafeExternalUrl(rawUrl);
    if (!safeUrl) {
      return { ok: false, error: "仅支持打开 http/https 链接。" };
    }
    await shell.openExternal(safeUrl);
    return { ok: true };
  });

  ipcMain.handle("window:openMain", (_e, focusTaskId?: string) => {
    ctx.windows.showMainWindow(focusTaskId);
    return { ok: true };
  });

  ipcMain.handle("window:toggleLauncher", () => {
    ctx.windows.toggleLauncherWindow();
    return { ok: true };
  });

  ipcMain.handle("window:hideLauncher", () => {
    ctx.windows.hideLauncherSmooth();
    return { ok: true };
  });

  ipcMain.handle("window:minimize", () => {
    ctx.windows.minimizeMainWindow();
    return { ok: true };
  });

  ipcMain.handle("window:toggleMaximize", () => {
    ctx.windows.toggleMaximizeMainWindow();
    return { ok: true };
  });

  ipcMain.handle("window:isMaximized", () => {
    return ctx.windows.isMainWindowMaximized();
  });

  ipcMain.handle("window:close", () => {
    ctx.windows.closeMainWindow();
    return { ok: true };
  });
}
