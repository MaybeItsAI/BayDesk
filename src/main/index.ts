import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import appIconPath from "../../build/icon.png?asset";
import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  safeStorage,
  screen,
  shell,
  Tray,
} from "electron";
import type {
  ArchiveRecord,
  EventTag,
  FileCategory,
  FileIngestResult,
  LocalTemplate,
  NoticeImageInput,
  NoticeIngestResult,
  OcrResult,
  ProfileField,
  TaskItem,
  UndoArchiveResult,
} from "../shared/types";
import {
  analyzeFileSnippet,
  analyzeNoticeText,
  analyzeNoticeWithVision,
  isLikelyVisionModel,
  testAiConnection,
} from "./aiEngine";
import { archiveFileToCourseDir, undoArchivedFile } from "./archiver";
import { extractLocalFileContext } from "./fileParser";
import { generateIcsContent } from "./icsExporter";
import { extractTextFromImageDataUrl } from "./ocrEngine";
import { BayDeskStore, type SecretCipher } from "./store";

let mainWindow: BrowserWindow | null = null;
let launcherWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let store: BayDeskStore;
let isQuitting = false;
let launcherHideTimer: ReturnType<typeof setTimeout> | null = null;
let launcherVisibleIntent = false;
let isPickingLauncherFile = false;

let cachedAppIcon: Electron.NativeImage | null = null;

function createAppIcon(): Electron.NativeImage {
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

function createTrayIcon(): Electron.NativeImage {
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

function createSafeStorageCipher(): SecretCipher {
  return {
    isAvailable: () => {
      try {
        return safeStorage.isEncryptionAvailable();
      } catch {
        return false;
      }
    },
    encrypt: (plaintext: string) =>
      safeStorage.encryptString(plaintext).toString("base64"),
    decrypt: (encoded: string) =>
      safeStorage.decryptString(Buffer.from(encoded, "base64")),
  };
}

function broadcastState(): void {
  const snapshot = store.getSnapshot();
  for (const win of [mainWindow, launcherWindow]) {
    if (win && !win.isDestroyed()) {
      win.webContents.send("baydesk:state-changed", snapshot);
    }
  }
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
    if (!isQuitting && tray) {
      e.preventDefault();
      win.hide();
    }
  });

  win.on("closed", () => {
    mainWindow = null;
  });

  return win;
}

function positionLauncherOnActiveDisplay(win: BrowserWindow): void {
  const cursor = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursor);
  const { x, y, width, height } = display.workArea;
  const [winW, winH] = win.getSize();
  const targetX = Math.round(x + (width - winW) / 2);
  const targetY = Math.round(y + Math.max(48, Math.min(height * 0.2, height - winH - 48)));
  win.setPosition(targetX, targetY, false);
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

function toggleLauncherWindow(): void {
  if (launcherWindow && !launcherWindow.isDestroyed() && launcherVisibleIntent) {
    hideLauncherSmooth();
    return;
  }
  showLauncherSmooth();
}

function registerAppShortcut(accelerator: string): { ok: boolean; message?: string } {
  try {
    globalShortcut.unregisterAll();
    const ok = globalShortcut.register(accelerator, () => {
      toggleLauncherWindow();
    });
    if (ok) {
      store.setShortcutStatus(true);
      return { ok: true };
    }
    const msg =
      process.platform === "linux"
        ? `全局快捷键 ${accelerator} 注册失败（Linux Wayland 下系统可能限制应用全局热键），可通过托盘图标或主窗口按钮一键唤出悬浮框。`
        : `全局快捷键 ${accelerator} 与系统或其他应用冲突，请在设置中更换组合键，或使用托盘图标唤出。`;
    store.setShortcutStatus(false, msg);
    return { ok: false, message: msg };
  } catch (err) {
    const msg = `快捷键格式无效或系统不支持：${err instanceof Error ? err.message : String(err)}`;
    store.setShortcutStatus(false, msg);
    return { ok: false, message: msg };
  }
}

function setupTray(): void {
  try {
    const icon = createTrayIcon();
    tray = new Tray(icon);
    tray.setToolTip("BayDesk — 校园智能效率看板");
    const menu = Menu.buildFromTemplate([
      { label: "打开主看板", click: () => showMainWindow() },
      { label: "唤出快捷悬浮框", click: () => toggleLauncherWindow() },
      { type: "separator" },
      {
        label: "退出 BayDesk",
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]);
    tray.setContextMenu(menu);
    tray.on("click", () => showMainWindow());
  } catch {
    tray = null;
  }
}

async function handleNoticeIngest(
  text: string,
  image?: NoticeImageInput
): Promise<NoticeIngestResult> {
  const trimmed = (text ?? "").trim();
  const hasImage = Boolean(image?.dataUrl);
  if (!trimmed && !hasImage) {
    return { ok: false, error: "请输入通知文本，或粘贴/上传一张通知图片。" };
  }

  const aiConfig = store.getAiRuntimeConfig();
  const courses = store.getCourses();
  const eventTags = store.getEventTags();

  let result;
  let ocrText: string | undefined;
  let rawSourceText = trimmed;

  if (hasImage && image) {
    if (isLikelyVisionModel(aiConfig.model)) {
      result = await analyzeNoticeWithVision(
        aiConfig,
        image.dataUrl,
        trimmed,
        courses,
        eventTags
      );
      if (result.parsed?.ocr_text) {
        ocrText = result.parsed.ocr_text.trim();
        rawSourceText = [ocrText, trimmed].filter(Boolean).join("\n\n");
      }
      // Graceful fallback to local OS OCR if provider/relay rejects multimodal payload
      if (!result.blockedByPrivacy && (!result.parsed || result.error)) {
        const ocr = await extractTextFromImageDataUrl(image.dataUrl);
        if (ocr.ok && ocr.text) {
          ocrText = ocr.text;
          rawSourceText = [ocr.text, trimmed].filter(Boolean).join("\n\n");
          result = await analyzeNoticeText(aiConfig, rawSourceText, courses, eventTags);
        }
      }
    } else {
      const ocr = await extractTextFromImageDataUrl(image.dataUrl);
      if (!ocr.ok || !ocr.text) {
        return {
          ok: false,
          error: ocr.error ?? "图片文字识别失败，请确认图片清晰或改用视觉模型。",
          latencyMs: 0,
        };
      }
      ocrText = ocr.text;
      rawSourceText = [ocr.text, trimmed].filter(Boolean).join("\n\n");
      result = await analyzeNoticeText(aiConfig, rawSourceText, courses, eventTags);
    }
  } else {
    result = await analyzeNoticeText(aiConfig, trimmed, courses, eventTags);
  }

  if (result.blockedByPrivacy) {
    return {
      ok: false,
      blockedByPrivacy: true,
      privacyReason: result.privacyReason,
      ocrText,
      latencyMs: 0,
    };
  }

  if (result.error || !result.parsed) {
    return {
      ok: false,
      error: result.error ?? "解析失败，请稍后重试。",
      ocrText,
      latencyMs: result.latencyMs,
    };
  }

  const p = result.parsed;
  if (p.intent === "ignore") {
    return {
      ok: true,
      ignored: true,
      ignoreReason: p.reason || "识别为日常闲聊或非校园事务消息，已自动忽略。",
      ocrText,
      latencyMs: result.latencyMs,
    };
  }

  const nowIso = new Date().toISOString();
  const task: TaskItem = {
    id: randomUUID(),
    intent: p.intent,
    tags: Array.isArray(p.tags) ? p.tags : [],
    title: p.title || "未命名校园事项",
    courseOrOrg: p.course_or_org,
    dueDatetime: p.due_datetime,
    locationOrLink: p.location_or_link,
    confidence: p.confidence,
    status: p.needs_review ? "needs_review" : "active",
    missingFields: p.missing_fields,
    validationWarnings: result.validationWarnings,
    reason: p.reason,
    rawSourceText: rawSourceText || image?.name || "图片通知",
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  store.addTask(task);
  broadcastState();
  return {
    ok: true,
    task,
    ocrText,
    latencyMs: result.latencyMs,
  };
}

async function handleSingleFileIngest(filePath: string): Promise<FileIngestResult> {
  if (!filePath || !existsSync(filePath)) {
    return { ok: false, error: `找不到本地文件：${filePath}` };
  }

  const extracted = await extractLocalFileContext(filePath);
  const aiConfig = store.getAiRuntimeConfig();
  const courses = store.getCourses();
  const result = await analyzeFileSnippet(
    aiConfig,
    extracted.originalName,
    extracted.snippet,
    courses
  );

  if (result.blockedByPrivacy) {
    return {
      ok: false,
      blockedByPrivacy: true,
      privacyReason: result.privacyReason,
      latencyMs: 0,
    };
  }

  if (result.error || !result.parsed) {
    return {
      ok: false,
      error: result.error ?? "文件分类解析失败",
      latencyMs: result.latencyMs,
    };
  }

  const p = result.parsed;
  const nowIso = new Date().toISOString();
  const warnings = [...result.validationWarnings];
  if (extracted.extractorNote) {
    warnings.unshift(extracted.extractorNote);
  }

  // Low-confidence / unknown course => NEVER move blindly, push into Needs Review queue!
  if (p.needs_review || !p.course) {
    const record: ArchiveRecord = {
      id: randomUUID(),
      originalPath: extracted.originalPath,
      originalName: extracted.originalName,
      targetPath: null,
      suggestedName: p.suggested_filename || extracted.originalName,
      course: p.course,
      fileType: p.file_type,
      topicSlug: p.topic_slug || "待确认",
      confidence: p.confidence,
      status: "needs_review",
      reason: p.reason,
      snippetPreview: extracted.snippet.slice(0, 260),
      validationWarnings: warnings,
      createdAt: nowIso,
    };
    store.addArchive(record);
    broadcastState();
    return { ok: true, record, latencyMs: result.latencyMs };
  }

  // High confidence => archive immediately with transaction log for One-Click Undo
  try {
    const moved = archiveFileToCourseDir({
      sourcePath: extracted.originalPath,
      archiveRoot: store.getArchiveRoot(),
      course: p.course,
      fileType: p.file_type,
      suggestedFilename: p.suggested_filename,
    });

    const record: ArchiveRecord = {
      id: randomUUID(),
      originalPath: extracted.originalPath,
      originalName: extracted.originalName,
      targetPath: moved.targetPath,
      suggestedName: moved.finalFilename,
      course: p.course,
      fileType: p.file_type,
      topicSlug: p.topic_slug,
      confidence: p.confidence,
      status: "archived",
      reason: p.reason,
      snippetPreview: extracted.snippet.slice(0, 260),
      validationWarnings: warnings,
      createdAt: nowIso,
    };
    store.addArchive(record);
    broadcastState();
    return { ok: true, record, latencyMs: result.latencyMs };
  } catch (err) {
    return {
      ok: false,
      error: `移动文件失败：${err instanceof Error ? err.message : String(err)}`,
      latencyMs: result.latencyMs,
    };
  }
}

function registerIpcHandlers(): void {
  ipcMain.handle("state:get", () => store.getSnapshot());

  ipcMain.handle("clipboard:read", async () => {
    try {
      return await clipboard.readText();
    } catch {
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
      // ignore empty or unsupported clipboard content
    }
    return null;
  });
  ipcMain.handle("clipboard:write", async (_e, text: string) => {
    await clipboard.writeText(String(text ?? ""));
    return { ok: true };
  });

  // Chain A (Text + Image OCR)
  ipcMain.handle(
    "notice:analyze",
    (_e, text: string, image?: NoticeImageInput) => handleNoticeIngest(text, image)
  );
  ipcMain.handle(
    "notice:ocrImage",
    (_e, dataUrl: string): Promise<OcrResult> => extractTextFromImageDataUrl(dataUrl)
  );
  ipcMain.handle(
    "notice:pickImage",
    async (e): Promise<NoticeImageInput | null> => {
      const senderWin = BrowserWindow.fromWebContents(e.sender);
      const isLauncherSender = senderWin === launcherWindow;
      if (isLauncherSender) isPickingLauncherFile = true;
      try {
        const { canceled, filePaths } = await dialog.showOpenDialog(senderWin ?? mainWindow!, {
          title: "选择通知图片或截图",
          properties: ["openFile"],
          filters: [
            { name: "图片文件", extensions: ["png", "jpg", "jpeg", "webp", "bmp"] },
          ],
        });
        if (canceled || filePaths.length === 0) return null;
        const fp = filePaths[0];
        const lower = fp.toLowerCase();
        const mime = lower.endsWith(".jpg") || lower.endsWith(".jpeg")
          ? "image/jpeg"
          : lower.endsWith(".webp")
            ? "image/webp"
            : lower.endsWith(".bmp")
              ? "image/bmp"
              : "image/png";
        const b64 = readFileSync(fp).toString("base64");
        return {
          dataUrl: `data:${mime};base64,${b64}`,
          name: basename(fp),
        };
      } finally {
        if (isLauncherSender) {
          setTimeout(() => {
            isPickingLauncherFile = false;
            if (launcherWindow && !launcherWindow.isDestroyed() && launcherVisibleIntent) {
              launcherWindow.focus();
            }
          }, 80);
        }
      }
    }
  );
  ipcMain.handle("task:update", (_e, id: string, patch: Partial<TaskItem>) => {
    const updated = store.updateTask(id, patch);
    broadcastState();
    return updated;
  });
  ipcMain.handle("task:delete", (_e, id: string) => {
    const ok = store.deleteTask(id);
    broadcastState();
    return { ok };
  });
  ipcMain.handle("task:exportIcs", async (_e, taskId?: string) => {
    const allTasks = store.getTasks();
    const targetTasks = taskId
      ? allTasks.filter((t) => t.id === taskId)
      : allTasks.filter((t) => t.status !== "completed" && t.dueDatetime);

    if (targetTasks.length === 0) {
      return { ok: false, error: "没有可导出的带明确日期的任务卡片。" };
    }

    const defaultName = taskId
      ? `BayDesk_${targetTasks[0].title.slice(0, 20).replace(/[<>:"/\\|?*]/g, "_")}.ics`
      : "BayDesk_DDL_Schedule.ics";

    const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
    const { canceled, filePath } = await dialog.showSaveDialog(parent!, {
      title: "导出标准 .ics 日历文件",
      defaultPath: join(app.getPath("downloads"), defaultName),
      filters: [{ name: "iCalendar 日历文件", extensions: ["ics"] }],
    });
    if (canceled || !filePath) return { ok: false, canceled: true };

    writeFileSync(filePath, generateIcsContent(targetTasks), "utf-8");
    return { ok: true, filePath, count: targetTasks.length };
  });

  // Chain B
  ipcMain.handle("file:ingest", async (_e, filePaths: string[]) => {
    const results: FileIngestResult[] = [];
    for (const fp of filePaths) {
      results.push(await handleSingleFileIngest(fp));
    }
    return results;
  });

  ipcMain.handle("file:pickAndIngest", async () => {
    const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
    const { canceled, filePaths } = await dialog.showOpenDialog(parent!, {
      title: "选择要智能重命名并归档的学习资料",
      properties: ["openFile", "multiSelections"],
      filters: [
        {
          name: "支持的学习文件",
          extensions: ["pdf", "docx", "pptx", "zip", "md", "txt", "tex", "py", "c", "cpp"],
        },
        { name: "所有文件", extensions: ["*"] },
      ],
    });
    if (canceled || filePaths.length === 0) return [];
    const results: FileIngestResult[] = [];
    for (const fp of filePaths) {
      results.push(await handleSingleFileIngest(fp));
    }
    return results;
  });

  ipcMain.handle(
    "file:confirmArchive",
    (
      _e,
      payload: {
        id: string;
        course: string;
        fileType: FileCategory;
        suggestedName: string;
      }
    ): FileIngestResult => {
      const existing = store.getArchiveById(payload.id);
      if (!existing) return { ok: false, error: "找不到该待确认记录。" };
      if (!existsSync(existing.originalPath)) {
        return {
          ok: false,
          error: `原文件路径不存在：${existing.originalPath}`,
        };
      }
      try {
        const moved = archiveFileToCourseDir({
          sourcePath: existing.originalPath,
          archiveRoot: store.getArchiveRoot(),
          course: payload.course,
          fileType: payload.fileType,
          suggestedFilename: payload.suggestedName,
        });
        const updated = store.updateArchive(payload.id, {
          course: payload.course,
          fileType: payload.fileType,
          suggestedName: moved.finalFilename,
          targetPath: moved.targetPath,
          status: "archived",
          reason: "人工确认并完成归档",
        });
        broadcastState();
        return { ok: true, record: updated ?? undefined };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }
  );

  ipcMain.handle("file:undo", (_e, id?: string): UndoArchiveResult => {
    const target = id ? store.getArchiveById(id) : store.getLatestUndoableArchive();
    if (!target || target.status !== "archived" || !target.targetPath) {
      return { ok: false, error: "当前没有可撤销的归档记录。" };
    }
    try {
      const { restoredPath } = undoArchivedFile({
        originalPath: target.originalPath,
        targetPath: target.targetPath,
      });
      const updated = store.updateArchive(target.id, {
        status: "undone",
        undoneAt: new Date().toISOString(),
        originalPath: restoredPath,
        originalName: basename(restoredPath),
        reason: `已一键撤销并还原至 ${restoredPath}`,
      });
      broadcastState();
      return { ok: true, record: updated ?? undefined };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  });

  ipcMain.handle("file:deleteRecord", (_e, id: string) => {
    const ok = store.deleteArchive(id);
    broadcastState();
    return { ok };
  });

  ipcMain.handle("file:reveal", (_e, targetPath: string) => {
    if (targetPath && existsSync(targetPath)) {
      shell.showItemInFolder(targetPath);
      return { ok: true };
    }
    return { ok: false, error: "文件或目录不存在。" };
  });

  // Chain C (100% local)
  ipcMain.handle("profile:saveFields", (_e, fields: ProfileField[]) => {
    store.saveProfileFields(fields);
    broadcastState();
    return { ok: true };
  });
  ipcMain.handle("profile:saveTemplates", (_e, templates: LocalTemplate[]) => {
    store.saveTemplates(templates);
    broadcastState();
    return { ok: true };
  });

  // Settings
  ipcMain.handle(
    "settings:updateAi",
    (
      _e,
      patch: {
        baseUrl?: string;
        model?: string;
        apiKey?: string;
      }
    ) => {
      store.updateAiSettings(patch);
      broadcastState();
      return store.getSnapshot().settings;
    }
  );
  ipcMain.handle("settings:testAi", async () => {
    return testAiConnection(store.getAiRuntimeConfig());
  });
  ipcMain.handle("settings:updateCourses", (_e, courses: string[]) => {
    store.updateCourses(courses);
    broadcastState();
    return store.getSnapshot().settings;
  });
  ipcMain.handle("settings:updateEventTags", (_e, tags: EventTag[]) => {
    store.updateEventTags(tags);
    broadcastState();
    return store.getSnapshot().settings;
  });
  ipcMain.handle("settings:pickArchiveRoot", async () => {
    const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
    const { canceled, filePaths } = await dialog.showOpenDialog(parent!, {
      title: "选择课程文件归档根目录",
      defaultPath: store.getArchiveRoot(),
      properties: ["openDirectory", "createDirectory"],
    });
    if (canceled || filePaths.length === 0) return { ok: false, canceled: true };
    store.updateArchiveRoot(filePaths[0]);
    broadcastState();
    return { ok: true, archiveRoot: filePaths[0] };
  });
  ipcMain.handle("settings:updateShortcut", (_e, accelerator: string) => {
    store.updateShortcut(accelerator);
    const res = registerAppShortcut(accelerator);
    broadcastState();
    return res;
  });
  ipcMain.handle("settings:clearData", () => {
    store.clearAllData();
    broadcastState();
    return store.getSnapshot();
  });

  // Windows
  ipcMain.handle("window:openMain", () => {
    showMainWindow();
    return { ok: true };
  });
  ipcMain.handle("window:toggleLauncher", () => {
    toggleLauncherWindow();
    return { ok: true };
  });
  ipcMain.handle("window:hideLauncher", () => {
    hideLauncherSmooth();
    return { ok: true };
  });
  ipcMain.handle("window:minimize", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.minimize();
    }
    return { ok: true };
  });
  ipcMain.handle("window:toggleMaximize", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMaximized()) {
        mainWindow.unmaximize();
      } else {
        mainWindow.maximize();
      }
    }
    return { ok: true };
  });
  ipcMain.handle("window:close", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.close();
    }
    return { ok: true };
  });
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (app.isReady()) {
      showMainWindow();
    }
  });

  app.whenReady().then(() => {
    if (process.platform === "darwin") {
      const dockIcon = createAppIcon();
      if (!dockIcon.isEmpty()) {
        app.dock?.setIcon(dockIcon);
      }
    }
    store = new BayDeskStore(app.getPath("userData"), createSafeStorageCipher());
    registerIpcHandlers();
    mainWindow = createMainWindow();
    launcherWindow = createLauncherWindow();
    setupTray();
    registerAppShortcut(store.getShortcut());

    app.on("activate", () => {
      showMainWindow();
    });
  });

  app.on("before-quit", () => {
    isQuitting = true;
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
