import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import appIconPath from "../../build/icon.png?asset";
import { BrowserWindow, nativeImage, screen, type WebContents } from "electron";
import type { BayDeskStore } from "./store";

let cachedAppIcon: Electron.NativeImage | null = null;

export function createAppIcon(): Electron.NativeImage {
  if (cachedAppIcon && !cachedAppIcon.isEmpty()) {
    return cachedAppIcon;
  }
  let img = nativeImage.createFromPath(appIconPath);
  if (img.isEmpty() && existsSync(appIconPath)) {
    img = nativeImage.createFromBuffer(readFileSync(appIconPath));
  }
  cachedAppIcon = img;
  return img;
}

export function createTrayIcon(): Electron.NativeImage {
  const base = createAppIcon();
  if (base.isEmpty()) return base;
  if (process.platform === "darwin") {
    const trayImg = nativeImage.createEmpty();
    trayImg.addRepresentation({
      scaleFactor: 1,
      width: 18,
      height: 18,
      buffer: base.resize({ width: 18, height: 18, quality: "best" }).toPNG(),
    });
    trayImg.addRepresentation({
      scaleFactor: 2,
      width: 36,
      height: 36,
      buffer: base.resize({ width: 36, height: 36, quality: "best" }).toPNG(),
    });
    return trayImg;
  }
  return base.resize({ width: 32, height: 32, quality: "best" });
}

function loadWindowUrl(win: BrowserWindow, query?: string): void {
  const devUrl = process.env.ELECTRON_RENDERER_URL;
  if (devUrl) {
    win.loadURL(query ? `${devUrl}${query}` : devUrl);
  } else {
    const htmlPath = join(__dirname, "../renderer/index.html");
    if (query) {
      const search = query.replace(/^\?/, "");
      win.loadFile(htmlPath, { search });
    } else {
      win.loadFile(htmlPath);
    }
  }
}

function positionLauncherOnActiveDisplay(win: BrowserWindow): void {
  const cursor = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursor);
  const { x, y, width, height } = display.workArea;
  const [winW, winH] = win.getSize();
  const targetX = Math.round(x + (width - winW) / 2);
  const targetY = Math.round(
    y + Math.max(48, Math.min(height * 0.2, height - winH - 48))
  );
  win.setPosition(targetX, targetY, false);
}

export interface WindowManager {
  initWindows: () => void;
  setHasTray: (enabled: boolean) => void;
  markQuitting: () => void;
  getMainWindow: () => BrowserWindow | null;
  getDialogParent: (sender?: WebContents) => BrowserWindow | undefined;
  showMainWindow: () => void;
  showLauncherSmooth: () => void;
  hideLauncherSmooth: () => void;
  toggleLauncherWindow: () => void;
  minimizeMainWindow: () => void;
  toggleMaximizeMainWindow: () => void;
  closeMainWindow: () => void;
  broadcastState: () => void;
  withLauncherPickerGuard: <T>(
    sender: WebContents,
    fn: () => Promise<T>
  ) => Promise<T>;
}

export function createWindowManager(store: BayDeskStore): WindowManager {
  let mainWindow: BrowserWindow | null = null;
  let launcherWindow: BrowserWindow | null = null;
  let hasTray = false;
  let isQuitting = false;
  let launcherHideTimer: ReturnType<typeof setTimeout> | null = null;
  let launcherVisibleIntent = false;
  let isPickingLauncherFile = false;

  function createMainWindow(): BrowserWindow {
    const isMac = process.platform === "darwin";
    const win = new BrowserWindow({
      width: 1220,
      height: 780,
      minWidth: 940,
      minHeight: 620,
      title: "BayDesk",
      icon: createAppIcon(),
      backgroundColor: isMac ? "#00000000" : "#f5f5f7",
      ...(isMac
        ? {
            titleBarStyle: "hiddenInset" as const,
            trafficLightPosition: { x: 16, y: 18 },
            vibrancy: "sidebar" as const,
            visualEffectState: "active" as const,
          }
        : {
            frame: false,
          }),
      webPreferences: {
        preload: join(__dirname, "../preload/index.js"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false,
      },
    });

    if (!isMac) {
      win.setMenuBarVisibility(false);
    }

    loadWindowUrl(win);

    win.on("close", (e) => {
      if (!isQuitting && hasTray) {
        e.preventDefault();
        win.hide();
      }
    });

    win.on("closed", () => {
      mainWindow = null;
    });

    return win;
  }

  function createLauncherWindow(): BrowserWindow {
    const isMac = process.platform === "darwin";
    const win = new BrowserWindow({
      width: 680,
      height: 400,
      frame: false,
      transparent: true,
      hasShadow: false,
      resizable: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      show: false,
      title: "BayDesk 快捷指令框",
      backgroundColor: "#00000000",
      ...(isMac
        ? {
            vibrancy: "popover" as const,
            visualEffectState: "active" as const,
          }
        : {}),
      webPreferences: {
        preload: join(__dirname, "../preload/index.js"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false,
      },
    });

    loadWindowUrl(win, "?mode=launcher");

    win.on("blur", () => {
      if (isPickingLauncherFile) return;
      if (!win.isDestroyed() && launcherVisibleIntent) {
        hideLauncherSmooth();
      }
    });

    win.on("closed", () => {
      if (launcherHideTimer) {
        clearTimeout(launcherHideTimer);
        launcherHideTimer = null;
      }
      launcherVisibleIntent = false;
      launcherWindow = null;
    });

    return win;
  }

  function showMainWindow(): void {
    if (!mainWindow || mainWindow.isDestroyed()) {
      mainWindow = createMainWindow();
    }
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }

  function showLauncherSmooth(): void {
    if (!launcherWindow || launcherWindow.isDestroyed()) {
      launcherWindow = createLauncherWindow();
    }
    if (launcherHideTimer) {
      clearTimeout(launcherHideTimer);
      launcherHideTimer = null;
    }
    launcherVisibleIntent = true;
    positionLauncherOnActiveDisplay(launcherWindow);
    if (!launcherWindow.isVisible()) {
      launcherWindow.show();
    }
    launcherWindow.focus();
    launcherWindow.webContents.send("baydesk:launcher-opened");
  }

  function hideLauncherSmooth(): void {
    if (!launcherWindow || launcherWindow.isDestroyed()) return;
    if (!launcherVisibleIntent && !launcherWindow.isVisible()) return;
    launcherVisibleIntent = false;
    if (launcherHideTimer) {
      clearTimeout(launcherHideTimer);
      launcherHideTimer = null;
    }
    launcherWindow.webContents.send("baydesk:launcher-closing");
    launcherHideTimer = setTimeout(() => {
      launcherHideTimer = null;
      if (!launcherVisibleIntent && launcherWindow && !launcherWindow.isDestroyed()) {
        launcherWindow.hide();
      }
    }, 150);
  }

  function toggleLauncherWindow(): void {
    if (launcherWindow && !launcherWindow.isDestroyed() && launcherVisibleIntent) {
      hideLauncherSmooth();
      return;
    }
    showLauncherSmooth();
  }

  function broadcastState(): void {
    const snapshot = store.getSnapshot();
    for (const win of [mainWindow, launcherWindow]) {
      if (win && !win.isDestroyed()) {
        win.webContents.send("baydesk:state-changed", snapshot);
      }
    }
  }

  return {
    initWindows: () => {
      mainWindow = createMainWindow();
      launcherWindow = createLauncherWindow();
    },
    setHasTray: (enabled: boolean) => {
      hasTray = enabled;
    },
    markQuitting: () => {
      isQuitting = true;
    },
    getMainWindow: () =>
      mainWindow && !mainWindow.isDestroyed() ? mainWindow : null,
    getDialogParent: (sender?: WebContents) => {
      const senderWin = sender ? BrowserWindow.fromWebContents(sender) : null;
      if (senderWin && !senderWin.isDestroyed()) return senderWin;
      return mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
    },
    showMainWindow,
    showLauncherSmooth,
    hideLauncherSmooth,
    toggleLauncherWindow,
    minimizeMainWindow: () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.minimize();
      }
    },
    toggleMaximizeMainWindow: () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (mainWindow.isMaximized()) {
          mainWindow.unmaximize();
        } else {
          mainWindow.maximize();
        }
      }
    },
    closeMainWindow: () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.close();
      }
    },
    broadcastState,
    withLauncherPickerGuard: async <T>(
      sender: WebContents,
      fn: () => Promise<T>
    ): Promise<T> => {
      const senderWin = BrowserWindow.fromWebContents(sender);
      const isLauncherSender = senderWin !== null && senderWin === launcherWindow;
      if (isLauncherSender) isPickingLauncherFile = true;
      try {
        return await fn();
      } finally {
        if (isLauncherSender) {
          setTimeout(() => {
            isPickingLauncherFile = false;
            if (
              launcherWindow &&
              !launcherWindow.isDestroyed() &&
              launcherVisibleIntent
            ) {
              launcherWindow.focus();
            }
          }, 80);
        }
      }
    },
  };
}
