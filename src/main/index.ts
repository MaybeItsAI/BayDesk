import { app, globalShortcut, safeStorage, type Tray } from "electron";
import { registerAllIpcHandlers } from "./ipc";
import { registerAppShortcut } from "./shortcuts";
import { BayDeskStore, type SecretCipher } from "./store";
import { setupTray } from "./tray";
import { createAppIcon, createTrayIcon, createWindowManager, type WindowManager } from "./windows";

let tray: Tray | null = null;
let windows: WindowManager | null = null;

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

    const store = new BayDeskStore(
      app.getPath("userData"),
      createSafeStorageCipher(),
      app.getVersion()
    );
    const winManager = createWindowManager(store);
    windows = winManager;

    const registerShortcut = (accelerator: string) =>
      registerAppShortcut(store, accelerator, () => winManager.toggleLauncherWindow());

    registerAllIpcHandlers({ store, windows: winManager, registerShortcut });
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

    app.on("activate", () => {
      winManager.showMainWindow();
    });
  });

  app.on("before-quit", () => {
    windows?.markQuitting();
  });

  app.on("will-quit", () => {
    globalShortcut.unregisterAll();
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      app.quit();
    }
  });
}
