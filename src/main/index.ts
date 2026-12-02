import { app, globalShortcut, safeStorage, type Tray } from "electron";
import { createInboxWatcher, type InboxWatcher } from "./inboxWatcher";
import { registerAllIpcHandlers } from "./ipc";
import { PluginManager } from "./plugins/pluginManager";
import { createReminderService, type ReminderService } from "./reminder";
import { registerAppShortcut } from "./shortcuts";
import { BayDeskStore, type SecretCipher } from "./store";
import { setupTray } from "./tray";
import {
  createAppIcon,
  createTrayIcon,
  createWindowManager,
  type WindowManager,
} from "./windows";

let tray: Tray | null = null;
let windows: WindowManager | null = null;
let reminders: ReminderService | null = null;
let inboxWatcher: InboxWatcher | null = null;
let pluginManager: PluginManager | null = null;

function createSafeStorageCipher(): SecretCipher {
  return {
    isAvailable: () => {
      try {
        return safeStorage.isEncryptionAvailable();
      } catch {
        // 系统密钥环不可用时安全回退，由 BayDeskStore 走降级策略
        return false;
      }
    },
    encrypt: (plaintext: string) =>
      safeStorage.encryptString(plaintext).toString("base64"),
    decrypt: (encoded: string) =>
      safeStorage.decryptString(Buffer.from(encoded, "base64")),
  };
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (app.isReady()) {
      windows?.showMainWindow();
    }
  });

  app.whenReady().then(() => {
    if (process.platform === "darwin") {
      const dockIcon = createAppIcon();
      if (!dockIcon.isEmpty()) {
        app.dock?.setIcon(dockIcon);
      }
    }

    const cipher = createSafeStorageCipher();
    const store = new BayDeskStore(
      app.getPath("userData"),
      cipher,
      app.getVersion()
    );
    try {
      store.setOpenAtLoginStatus(app.getLoginItemSettings().openAtLogin);
    } catch {
      // 部分 Linux 桌面环境不支持读取登录启动项状态
    }

    const winManager = createWindowManager(store);
    windows = winManager;

    const reminderSvc = createReminderService({
      store,
      onOpenTask: (taskId) => winManager.showMainWindow(taskId),
      onUpdateTrayTooltip: (tooltip) => {
        if (tray && !tray.isDestroyed()) {
          tray.setToolTip(tooltip);
        }
      },
    });
    reminders = reminderSvc;

    const watcher = createInboxWatcher({
      store,
      onInboxChanged: () => winManager.broadcastState(),
      onOpenFilesView: () => winManager.showMainWindow(undefined, "files"),
    });
    inboxWatcher = watcher;

    const plugins = new PluginManager({
      userDataDir: app.getPath("userData"),
      cipher,
      store,
      onChanged: () => winManager.broadcastState(),
    });
    pluginManager = plugins;

    const registerShortcut = (accelerator: string) =>
      registerAppShortcut(store, accelerator, () => winManager.toggleLauncherWindow());

    registerAllIpcHandlers({
      store,
      windows: winManager,
      reminders: reminderSvc,
      inboxWatcher: watcher,
      plugins,
      registerShortcut,
    });
    winManager.initWindows();

    tray = setupTray({
      icon: createTrayIcon(),
      onShowMain: () => winManager.showMainWindow(),
      onToggleLauncher: () => winManager.toggleLauncherWindow(),
      onQuit: () => {
        winManager.markQuitting();
        app.quit();
      },
    });
    winManager.setHasTray(Boolean(tray));
    registerShortcut(store.getShortcut());
    reminderSvc.refresh();
    watcher.syncWatchers();
    void plugins.startEnabledPlugins();

    app.on("activate", () => {
      winManager.showMainWindow();
    });
  });

  let pluginsShutdownCompleted = false;
  let pluginsShutdownInProgress = false;

  app.on("before-quit", (event) => {
    windows?.markQuitting();
    if (!pluginManager || pluginsShutdownCompleted) return;
    event.preventDefault();
    if (pluginsShutdownInProgress) return;
    pluginsShutdownInProgress = true;
    const pm = pluginManager;
    void Promise.race([
      pm.stopAllPlugins().catch(() => {
        // 退出阶段忽略单个插件关闭异常，避免阻塞主程序退出
      }),
      new Promise<void>((resolve) => setTimeout(resolve, 2500)),
    ]).finally(() => {
      pluginsShutdownCompleted = true;
      app.quit();
    });
  });

  app.on("will-quit", () => {
    reminders?.stop();
    inboxWatcher?.stop();
    globalShortcut.unregisterAll();
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      app.quit();
    }
  });
}
