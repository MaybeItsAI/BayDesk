import { randomUUID } from "node:crypto";
import { existsSync, statSync, watch, type FSWatcher } from "node:fs";
import { extname, join } from "node:path";
import { Notification } from "electron";
import type { InboxCandidate } from "../shared/types";
import type { BayDeskStore } from "./store";

const WATCHABLE_EXTENSIONS = new Set([
  ".pdf",
  ".docx",
  ".pptx",
  ".xlsx",
  ".ipynb",
  ".zip",
  ".md",
  ".txt",
  ".tex",
]);

export function isWatchableLearningFilename(filename: string): boolean {
  const clean = filename.trim();
  if (!clean || clean.startsWith(".") || clean.startsWith("~$")) return false;
  const lower = clean.toLowerCase();
  if (
    lower.endsWith(".tmp") ||
    lower.endsWith(".part") ||
    lower.endsWith(".crdownload")
  ) {
    return false;
  }
  return WATCHABLE_EXTENSIONS.has(extname(lower));
}

export interface InboxWatcher {
  syncWatchers: () => void;
  dismissItem: (id: string) => void;
  removeByPaths: (paths: readonly string[]) => void;
  clearItems: () => void;
  stop: () => void;
}

export function createInboxWatcher(params: {
  store: BayDeskStore;
  onInboxChanged: () => void;
  onOpenFilesView: () => void;
}): InboxWatcher {
  const watchers = new Map<string, FSWatcher>();
  const pendingTimers = new Map<string, ReturnType<typeof setTimeout>>();

  function closeAllWatchers(): void {
    for (const w of watchers.values()) {
      try {
        w.close();
      } catch {
        // 关闭文件系统监听器异常时安全忽略
      }
    }
    watchers.clear();
    for (const t of pendingTimers.values()) {
      clearTimeout(t);
    }
    pendingTimers.clear();
  }

  function handleCandidatePath(fullPath: string, filename: string): void {
    if (!existsSync(fullPath)) return;
    let stat;
    try {
      stat = statSync(fullPath);
    } catch {
      // 文件被临时移走或无权限读取时安全跳过
      return;
    }
    if (!stat.isFile() || stat.size === 0) return;

    const current = params.store.getInboxItems();
    if (current.some((item) => item.filePath === fullPath)) return;

    // Never silently move — only enqueue into inbox for user confirmation
    const candidate: InboxCandidate = {
      id: randomUUID(),
      filePath: fullPath,
      fileName: filename,
      ext: extname(filename).toLowerCase(),
      sizeBytes: stat.size,
      detectedAt: new Date().toISOString(),
    };
    params.store.setInboxItems([candidate, ...current].slice(0, 30));
    params.onInboxChanged();

    if (params.store.getRemindersEnabled() && Notification.isSupported()) {
      try {
        const notif = new Notification({
          title: "BayDesk 发现新学习文件",
          body: `${filename} · 点击前往一键归档`,
        });
        notif.on("click", params.onOpenFilesView);
        notif.show();
      } catch {
        // 通知权限受限时不影响收件箱入队
      }
    }
  }

  function syncWatchers(): void {
    closeAllWatchers();
    const cfg = params.store.getInboxWatchSettings();
    if (!cfg.enabled) return;

    for (const dir of cfg.directories) {
      if (!existsSync(dir)) continue;
      try {
        const watcher = watch(dir, (_eventType, rawName) => {
          if (!rawName) return;
          const filename = String(rawName);
          if (!isWatchableLearningFilename(filename)) return;
          const fullPath = join(dir, filename);

          const prevTimer = pendingTimers.get(fullPath);
          if (prevTimer) clearTimeout(prevTimer);
          const timer = setTimeout(() => {
            pendingTimers.delete(fullPath);
            handleCandidatePath(fullPath, filename);
          }, 900);
          pendingTimers.set(fullPath, timer);
        });
        watcher.on("error", () => {
          // 目录被删除或权限变更时静默移除该监听，避免主进程未捕获异常
          watchers.delete(dir);
        });
        watchers.set(dir, watcher);
      } catch {
        // 无权限或系统不支持监听该路径时跳过
      }
    }
  }

  return {
    syncWatchers,
    dismissItem: (id: string) => {
      const next = params.store.getInboxItems().filter((i) => i.id !== id);
      params.store.setInboxItems(next);
      params.onInboxChanged();
    },
    removeByPaths: (paths: readonly string[]) => {
      const set = new Set(paths);
      const before = params.store.getInboxItems();
      const next = before.filter((i) => !set.has(i.filePath));
      if (next.length !== before.length) {
        params.store.setInboxItems(next);
        params.onInboxChanged();
      }
    },
    clearItems: () => {
      params.store.setInboxItems([]);
      params.onInboxChanged();
    },
    stop: closeAllWatchers,
  };
}
