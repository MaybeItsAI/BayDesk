import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import appIconPath from "../../build/icon.png?asset";
import {
  BrowserWindow,
  nativeImage,
  nativeTheme,
  screen,
  type WebContents,
} from "electron";
import type { ThemeMode, UpdateDownloadStatus } from "../shared/types";
import type { BayDeskStore } from "./store";
import {
  getInitialWindowBackground,
  MIN_MAIN_HEIGHT,
  MIN_MAIN_WIDTH,
  resolveSafeWindowBounds,
  type WindowBounds,
} from "./windowBounds";

let cachedAppIcon: Electron.NativeImage | null = null;

export function createAppIcon(): Electron.NativeImage {
  if (cachedAppIcon && !cachedAppIcon.isEmpty()) return cachedAppIcon;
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
    return;
  }
  const htmlPath = join(__dirname, "../renderer/index.html");
  if (query) {
    win.loadFile(htmlPath, { search: query.replace(/^\?/, "") });
  } else {
    win.loadFile(htmlPath);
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
  isMainWindowMaximized: () => boolean;
  showMainWindow: (focusTaskId?: string, focusNav?: string) => void;
  showLauncherSmooth: () => void;
  hideLauncherSmooth: () => void;
  toggleLauncherWindow: () => void;
  minimizeMainWindow: () => void;
  toggleMaximizeMainWindow: () => void;
  closeMainWindow: () => void;
  applyTheme: (theme: ThemeMode) => void;
  broadcastState: () => void;
  broadcastUpdateStatus: (status: UpdateDownloadStatus) => void;
  withLauncherPickerGuard: <T>(
    sender: WebContents,
    fn: () => Promise<T>
  ) => Promise<T>;
  /** BUG-001：渲染层告知当前是否有文件被拖到悬浮窗上 */
  setLauncherDragState: (active: boolean) => void;
}

export function createWindowManager(store: BayDeskStore): WindowManager {
  let mainWindow: BrowserWindow | null = null;
  let launcherWindow: BrowserWindow | null = null;
  let hasTray = false;
  let isQuitting = false;
  let launcherHideTimer: ReturnType<typeof setTimeout> | null = null;
  let boundsSaveTimer: ReturnType<typeof setTimeout> | null = null;
  let launcherVisibleIntent = false;
  let isPickingLauncherFile = false;
  // BUG-001：从其他应用拖文件时，鼠标按下的瞬间就会失焦；
  // 若立即隐藏，文件根本拖不进来。改为延迟隐藏 + 拖拽期间取消。
  let launcherDragActive = false;
  let launcherBlurTimer: ReturnType<typeof setTimeout> | null = null;
  const LAUNCHER_BLUR_HIDE_MS = 1200;
  let lastNormalBounds: WindowBounds | null = null;

  function persistMainBounds(win: BrowserWindow): void {
    if (win.isDestroyed()) return;
    const isMaximized = win.isMaximized();
    const raw = isMaximized ? (lastNormalBounds ?? win.getNormalBounds()) : win.getBounds();
    store.updateWindowBounds({
      x: raw.x,
      y: raw.y,
      width: raw.width,
      height: raw.height,
      isMaximized,
    });
  }

  function scheduleBoundsSave(win: BrowserWindow): void {
    if (!win.isDestroyed() && !win.isMaximized() && !win.isMinimized()) {
      lastNormalBounds = win.getBounds();
    }
    if (boundsSaveTimer) clearTimeout(boundsSaveTimer);
    boundsSaveTimer = setTimeout(() => {
      boundsSaveTimer = null;
      persistMainBounds(win);
    }, 320);
  }

  function emitMaximizedState(win: BrowserWindow): void {
    if (!win.isDestroyed()) {
      win.webContents.send("baydesk:window-maximized", win.isMaximized());
    }
  }

  function applyTheme(theme: ThemeMode): void {
    nativeTheme.themeSource = theme;
    if (mainWindow && !mainWindow.isDestroyed() && process.platform !== "darwin") {
      const bg = getInitialWindowBackground(
        theme,
        nativeTheme.shouldUseDarkColors,
        process.platform
      );
      mainWindow.setBackgroundColor(bg);
    }
  }

  function createMainWindow(): BrowserWindow {
    const isMac = process.platform === "darwin";
    const theme = store.getThemePreference();
    nativeTheme.themeSource = theme;
    const workAreas = screen.getAllDisplays().map((d) => d.workArea);
    const initial = resolveSafeWindowBounds(store.getWindowBounds(), workAreas);

    const win = new BrowserWindow({
      width: initial.width,
      height: initial.height,
      ...(initial.x !== undefined && initial.y !== undefined
        ? { x: initial.x, y: initial.y }
        : {}),
      minWidth: MIN_MAIN_WIDTH,
      minHeight: MIN_MAIN_HEIGHT,
      title: "BayDesk",
      icon: createAppIcon(),
      backgroundColor: getInitialWindowBackground(
        theme,
        nativeTheme.shouldUseDarkColors,
        process.platform
      ),
      ...(isMac
        ? {
            titleBarStyle: "hiddenInset" as const,
            trafficLightPosition: { x: 16, y: 18 },
            vibrancy: "sidebar" as const,
            visualEffectState: "active" as const,
          }
        : { frame: false }),
      webPreferences: {
        preload: join(__dirname, "../preload/index.js"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false,
      },
    });

    if (!isMac) win.setMenuBarVisibility(false);
    lastNormalBounds = {
      x: initial.x,
      y: initial.y,
      width: initial.width,
      height: initial.height,
    };

    loadWindowUrl(win);
    if (initial.isMaximized) win.maximize();

    win.on("resize", () => scheduleBoundsSave(win));
    win.on("move", () => scheduleBoundsSave(win));
    win.on("maximize", () => {
      emitMaximizedState(win);
      scheduleBoundsSave(win);
    });
    win.on("unmaximize", () => {
      emitMaximizedState(win);
      scheduleBoundsSave(win);
    });

    win.on("close", (e) => {
      persistMainBounds(win);
      if (!isQuitting && hasTray) {
        e.preventDefault();
        win.hide();
      }
    });

    win.on("closed", () => {
      if (boundsSaveTimer) {
        clearTimeout(boundsSaveTimer);
        boundsSaveTimer = null;
      }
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
        ? { vibrancy: "popover" as const, visualEffectState: "active" as const }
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
      if (win.isDestroyed() || !launcherVisibleIntent) return;
      if (launcherBlurTimer) {
        clearTimeout(launcherBlurTimer);
        launcherBlurTimer = null;
      }
      launcherBlurTimer = setTimeout(() => {
        launcherBlurTimer = null;
        if (launcherDragActive) return;
        if (launcherVisibleIntent && launcherWindow && !launcherWindow.isDestroyed()) {
          hideLauncherSmooth();
        }
      }, LAUNCHER_BLUR_HIDE_MS);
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

  function showMainWindow(focusTaskId?: string, focusNav?: string): void {
    const createdFresh = !mainWindow || mainWindow.isDestroyed();
    if (createdFresh) {
      mainWindow = createMainWindow();
    }
    const win = mainWindow!;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();

    const dispatchFocus = () => {
      if (win.isDestroyed()) return;
      if (focusNav) win.webContents.send("baydesk:focus-nav", focusNav);
      if (focusTaskId) win.webContents.send("baydesk:focus-task", focusTaskId);
    };

    if (focusTaskId || focusNav) {
      if (win.webContents.isLoading()) {
        win.webContents.once("did-finish-load", dispatchFocus);
      } else {
        dispatchFocus();
      }
    }
  }

  function showLauncherSmooth(): void {
    if (!launcherWindow || launcherWindow.isDestroyed()) {
      launcherWindow = createLauncherWindow();
    }
    if (launcherHideTimer) {
      clearTimeout(launcherHideTimer);
      launcherHideTimer = null;
    }
    if (launcherBlurTimer) {
      clearTimeout(launcherBlurTimer);
      launcherBlurTimer = null;
    }
    launcherDragActive = false;
    launcherVisibleIntent = true;
    positionLauncherOnActiveDisplay(launcherWindow);
    if (!launcherWindow.isVisible()) launcherWindow.show();
    launcherWindow.focus();
    launcherWindow.webContents.send("baydesk:launcher-opened");
  }

  function hideLauncherSmooth(): void {
    if (!launcherWindow || launcherWindow.isDestroyed()) return;
    if (!launcherVisibleIntent && !launcherWindow.isVisible()) return;
    if (launcherBlurTimer) {
      clearTimeout(launcherBlurTimer);
      launcherBlurTimer = null;
    }
    launcherDragActive = false;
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

  function broadcastUpdateStatus(status: UpdateDownloadStatus): void {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("baydesk:update-status", status);
    }
  }

  return {
    setLauncherDragState: (active: boolean) => {
      launcherDragActive = Boolean(active);
      if (launcherDragActive && launcherBlurTimer) {
        clearTimeout(launcherBlurTimer);
        launcherBlurTimer = null;
      }
    },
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
    isMainWindowMaximized: () =>
      Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isMaximized()),
    showMainWindow,
    showLauncherSmooth,
    hideLauncherSmooth,
    toggleLauncherWindow,
    minimizeMainWindow: () => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.minimize();
    },
    toggleMaximizeMainWindow: () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (mainWindow.isMaximized()) mainWindow.unmaximize();
        else mainWindow.maximize();
      }
    },
    closeMainWindow: () => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close();
    },
    applyTheme,
    broadcastState,
    broadcastUpdateStatus,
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
