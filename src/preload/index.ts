import { contextBridge, ipcRenderer, webUtils } from "electron";
import type {
  AiConfigDraft,
  AiSettingsUpdatePatch,
  AppSettings,
  AppStateSnapshot,
  BackupResult,
  CommitBatchResult,
  CommitNoticeDecision,
  CommitPendingCandidateDecision,
  ConnectionTestResult,
  CourseMeta,
  CourseScheduleItem,
  CreateTaskPayload,
  EventTag,
  FetchAiModelsResult,
  FileCategory,
  FileIngestResult,
  InboxWatchSettings,
  NoticeAttachmentPickResult,
  NoticeImageInput,
  NoticeIngestResult,
  OcrResult,
  PluginActionInvokeResult,
  PluginOperationResult,
  PluginPanelState,
  PluginSummary,
  ScheduleImportResult,
  ScratchpadNote,
  TaskItem,
  ThemeMode,
  UndoArchiveResult,
  UpdateAssetInfo,
  UpdateCheckResult,
  UpdateDownloadStatus,
  UpsertNotePayload,
} from "../shared/types";

export interface BayDeskApi {
  getState: () => Promise<AppStateSnapshot>;
  onStateChanged: (cb: (snapshot: AppStateSnapshot) => void) => () => void;
  onLauncherOpened: (cb: () => void) => () => void;
  onLauncherClosing: (cb: () => void) => () => void;
  onFocusTask: (cb: (taskId: string) => void) => () => void;
  onFocusNav: (cb: (nav: string) => void) => () => void;
  onWindowMaximizedChanged: (cb: (maximized: boolean) => void) => () => void;
  readClipboard: () => Promise<string>;
  readClipboardImage: () => Promise<NoticeImageInput | null>;
  writeClipboard: (text: string) => Promise<{ ok: boolean }>;
  openExternalUrl: (url: string) => Promise<{ ok: boolean; error?: string }>;
  getPathForFile: (file: File) => string;
  /** BUG-001：告知主进程当前是否有文件正被拖到悬浮窗上 */
  setLauncherDragState: (active: boolean) => void;

  analyzeNotice: (
    text: string,
    image?: NoticeImageInput,
    sourceLabel?: string
  ) => Promise<NoticeIngestResult>;
  analyzeNoticeFile: (
    filePath: string,
    extraNote?: string
  ) => Promise<NoticeIngestResult>;
  commitNoticeBatch: (decisions: CommitNoticeDecision[]) => Promise<CommitBatchResult>;
  commitPendingNoticeCandidates: (
    decisions: CommitPendingCandidateDecision[]
  ) => Promise<CommitBatchResult>;
  dismissPendingNoticeCandidates: (
    candidateIds: string[]
  ) => Promise<{ ok: boolean; removed: number }>;
  createTask: (payload: CreateTaskPayload) => Promise<TaskItem>;
  ocrImage: (dataUrl: string) => Promise<OcrResult>;
  pickNoticeImage: () => Promise<NoticeImageInput | null>;
  pickNoticeAttachment: () => Promise<NoticeAttachmentPickResult | null>;
  updateTask: (id: string, patch: Partial<TaskItem>) => Promise<TaskItem | null>;
  deleteTask: (id: string) => Promise<{ ok: boolean }>;
  restoreTask: (task: TaskItem) => Promise<TaskItem>;
  clearCompletedTasks: () => Promise<{ ok: boolean; removed: number }>;
  exportIcs: (
    taskId?: string
  ) => Promise<{ ok: boolean; filePath?: string; count?: number; canceled?: boolean; error?: string }>;

  ingestFiles: (filePaths: string[]) => Promise<FileIngestResult[]>;
  pickAndIngestFiles: () => Promise<FileIngestResult[]>;
  confirmArchive: (payload: {
    id: string;
    course: string;
    fileType: FileCategory;
    suggestedName: string;
  }) => Promise<FileIngestResult>;
  rearchiveFile: (payload: {
    id: string;
    course: string;
    fileType: FileCategory;
    suggestedName: string;
  }) => Promise<FileIngestResult>;
  undoArchive: (id?: string) => Promise<UndoArchiveResult>;
  deleteArchiveRecord: (id: string) => Promise<{ ok: boolean }>;
  revealInFolder: (targetPath: string) => Promise<{ ok: boolean; error?: string }>;
  openFile: (targetPath: string) => Promise<{ ok: boolean; error?: string }>;
  dismissInboxItem: (id: string) => Promise<{ ok: boolean }>;
  clearInboxItems: () => Promise<{ ok: boolean }>;

  upsertNote: (payload: UpsertNotePayload) => Promise<ScratchpadNote>;
  deleteNote: (id: string) => Promise<{ ok: boolean }>;

  importIcsSchedule: (options?: { importTasks?: boolean }) => Promise<ScheduleImportResult>;
  importTextSchedule: (rawText: string) => Promise<ScheduleImportResult>;
  saveTimetable: (items: CourseScheduleItem[]) => Promise<{ ok: boolean }>;
  exportBackup: () => Promise<BackupResult>;
  importBackup: () => Promise<BackupResult>;
  checkUpdate: () => Promise<UpdateCheckResult>;
  downloadUpdate: (payload: {
    version: string;
    asset: UpdateAssetInfo;
    canAutoInstall?: boolean;
  }) => Promise<UpdateDownloadStatus>;
  installUpdate: () => Promise<{
    ok: boolean;
    launchedInstaller?: boolean;
    error?: string;
  }>;
  onUpdateStatus: (cb: (status: UpdateDownloadStatus) => void) => () => void;
  setAutoCheckUpdates: (enabled: boolean) => Promise<AppSettings>;

  updateAiSettings: (patch: AiSettingsUpdatePatch) => Promise<AppSettings>;
  testAiConnection: (draft?: AiConfigDraft) => Promise<ConnectionTestResult>;
  fetchAiModels: (draft?: AiConfigDraft) => Promise<FetchAiModelsResult>;
  updateCourses: (courses: string[]) => Promise<AppSettings>;
  updateCourseMetas: (metas: Record<string, CourseMeta>) => Promise<AppSettings>;
  updateEventTags: (tags: EventTag[]) => Promise<AppSettings>;
  pickArchiveRoot: () => Promise<{ ok: boolean; archiveRoot?: string; canceled?: boolean }>;
  updateShortcut: (accelerator: string) => Promise<{ ok: boolean; message?: string }>;
  updateReminders: (patch: {
    enabled?: boolean;
    defaultRemindMinutes?: number[];
  }) => Promise<AppSettings>;
  setOpenAtLogin: (
    enabled: boolean
  ) => Promise<{ ok: boolean; openAtLogin?: boolean; error?: string }>;
  updateInboxWatch: (patch: Partial<InboxWatchSettings>) => Promise<AppSettings>;
  pickInboxDirectory: () => Promise<{ ok: boolean; directory?: string; canceled?: boolean }>;
  clearAllData: () => Promise<AppStateSnapshot>;
  syncTheme: (theme: ThemeMode) => Promise<{ ok: boolean }>;

  listPlugins: () => Promise<PluginSummary[]>;
  installPluginFromPath: (sourcePath: string) => Promise<PluginOperationResult>;
  pickAndInstallPlugin: () => Promise<PluginOperationResult>;
  enablePlugin: (pluginId: string) => Promise<PluginOperationResult>;
  disablePlugin: (pluginId: string) => Promise<PluginOperationResult>;
  updatePluginFromPath: (
    pluginId: string,
    sourcePath: string
  ) => Promise<PluginOperationResult>;
  pickAndUpdatePlugin: (pluginId: string) => Promise<PluginOperationResult>;
  uninstallPlugin: (pluginId: string) => Promise<PluginOperationResult>;
  getPluginPanelState: (pluginId: string) => Promise<PluginPanelState | null>;
  savePluginConfig: (
    pluginId: string,
    configPatch: Record<string, unknown>,
    secretPatch?: Record<string, string>
  ) => Promise<PluginActionInvokeResult>;
  clearPluginSecret: (pluginId: string, key: string) => Promise<PluginActionInvokeResult>;
  invokePluginAction: (
    pluginId: string,
    action: string,
    payload?: Record<string, unknown>
  ) => Promise<PluginActionInvokeResult>;

  openMainWindow: (focusTaskId?: string) => Promise<{ ok: boolean }>;
  toggleLauncher: () => Promise<{ ok: boolean }>;
  hideLauncher: () => Promise<{ ok: boolean }>;
  minimizeWindow: () => Promise<{ ok: boolean }>;
  toggleMaximizeWindow: () => Promise<{ ok: boolean }>;
  isWindowMaximized: () => Promise<boolean>;
  closeWindow: () => Promise<{ ok: boolean }>;
  platform: string;
}

const api: BayDeskApi = {
  getState: () => ipcRenderer.invoke("state:get"),
  onStateChanged: (cb) => {
    const handler = (_event: Electron.IpcRendererEvent, snapshot: AppStateSnapshot) =>
      cb(snapshot);
    ipcRenderer.on("baydesk:state-changed", handler);
    return () => ipcRenderer.removeListener("baydesk:state-changed", handler);
  },
  onLauncherOpened: (cb) => {
    const handler = () => cb();
    ipcRenderer.on("baydesk:launcher-opened", handler);
    return () => ipcRenderer.removeListener("baydesk:launcher-opened", handler);
  },
  onLauncherClosing: (cb) => {
    const handler = () => cb();
    ipcRenderer.on("baydesk:launcher-closing", handler);
    return () => ipcRenderer.removeListener("baydesk:launcher-closing", handler);
  },
  onFocusTask: (cb) => {
    const handler = (_event: Electron.IpcRendererEvent, taskId: string) => cb(taskId);
    ipcRenderer.on("baydesk:focus-task", handler);
    return () => ipcRenderer.removeListener("baydesk:focus-task", handler);
  },
  onFocusNav: (cb) => {
    const handler = (_event: Electron.IpcRendererEvent, nav: string) => cb(nav);
    ipcRenderer.on("baydesk:focus-nav", handler);
    return () => ipcRenderer.removeListener("baydesk:focus-nav", handler);
  },
  onWindowMaximizedChanged: (cb) => {
    const handler = (_event: Electron.IpcRendererEvent, maximized: boolean) =>
      cb(maximized);
    ipcRenderer.on("baydesk:window-maximized", handler);
    return () => ipcRenderer.removeListener("baydesk:window-maximized", handler);
  },
  readClipboard: () => ipcRenderer.invoke("clipboard:read"),
  readClipboardImage: () => ipcRenderer.invoke("clipboard:readImage"),
  writeClipboard: (text) => ipcRenderer.invoke("clipboard:write", text),
  openExternalUrl: (url) => ipcRenderer.invoke("shell:openExternal", url),
  getPathForFile: (file: File) => webUtils.getPathForFile(file),
  setLauncherDragState: (active) => {
    ipcRenderer.send("launcher:dragState", active);
  },

  analyzeNotice: (text, image, sourceLabel) =>
    ipcRenderer.invoke("notice:analyze", text, image, sourceLabel),
  analyzeNoticeFile: (filePath, extraNote) =>
    ipcRenderer.invoke("notice:analyzeFile", filePath, extraNote),
  commitNoticeBatch: (decisions) => ipcRenderer.invoke("task:commitBatch", decisions),
  commitPendingNoticeCandidates: (decisions) =>
    ipcRenderer.invoke("notice:commitPending", decisions),
  dismissPendingNoticeCandidates: (candidateIds) =>
    ipcRenderer.invoke("notice:dismissPending", candidateIds),
  createTask: (payload) => ipcRenderer.invoke("task:create", payload),
  ocrImage: (dataUrl) => ipcRenderer.invoke("notice:ocrImage", dataUrl),
  pickNoticeImage: () => ipcRenderer.invoke("notice:pickImage"),
  pickNoticeAttachment: () => ipcRenderer.invoke("notice:pickAttachment"),
  updateTask: (id, patch) => ipcRenderer.invoke("task:update", id, patch),
  deleteTask: (id) => ipcRenderer.invoke("task:delete", id),
  restoreTask: (task) => ipcRenderer.invoke("task:restore", task),
  clearCompletedTasks: () => ipcRenderer.invoke("task:clearCompleted"),
  exportIcs: (taskId) => ipcRenderer.invoke("task:exportIcs", taskId),

  ingestFiles: (filePaths) => ipcRenderer.invoke("file:ingest", filePaths),
  pickAndIngestFiles: () => ipcRenderer.invoke("file:pickAndIngest"),
  confirmArchive: (payload) => ipcRenderer.invoke("file:confirmArchive", payload),
  rearchiveFile: (payload) => ipcRenderer.invoke("file:rearchive", payload),
  undoArchive: (id) => ipcRenderer.invoke("file:undo", id),
  deleteArchiveRecord: (id) => ipcRenderer.invoke("file:deleteRecord", id),
  revealInFolder: (targetPath) => ipcRenderer.invoke("file:reveal", targetPath),
  openFile: (targetPath) => ipcRenderer.invoke("file:open", targetPath),
  dismissInboxItem: (id) => ipcRenderer.invoke("inbox:dismiss", id),
  clearInboxItems: () => ipcRenderer.invoke("inbox:clear"),

  upsertNote: (payload) => ipcRenderer.invoke("notes:upsert", payload),
  deleteNote: (id) => ipcRenderer.invoke("notes:delete", id),

  importIcsSchedule: (options) => ipcRenderer.invoke("schedule:importIcs", options),
  importTextSchedule: (rawText) => ipcRenderer.invoke("schedule:importText", rawText),
  saveTimetable: (items) => ipcRenderer.invoke("schedule:saveTimetable", items),
  exportBackup: () => ipcRenderer.invoke("data:exportBackup"),
  importBackup: () => ipcRenderer.invoke("data:importBackup"),
  checkUpdate: () => ipcRenderer.invoke("app:checkUpdate"),
  downloadUpdate: (payload) => ipcRenderer.invoke("app:downloadUpdate", payload),
  installUpdate: () => ipcRenderer.invoke("app:installUpdate"),
  onUpdateStatus: (cb) => {
    const handler = (_event: Electron.IpcRendererEvent, status: UpdateDownloadStatus) =>
      cb(status);
    ipcRenderer.on("baydesk:update-status", handler);
    return () => ipcRenderer.removeListener("baydesk:update-status", handler);
  },
  setAutoCheckUpdates: (enabled) =>
    ipcRenderer.invoke("settings:setAutoCheckUpdates", enabled),

  updateAiSettings: (patch) => ipcRenderer.invoke("settings:updateAi", patch),
  testAiConnection: (draft) => ipcRenderer.invoke("settings:testAi", draft),
  fetchAiModels: (draft) => ipcRenderer.invoke("settings:fetchAiModels", draft),
  updateCourses: (courses) => ipcRenderer.invoke("settings:updateCourses", courses),
  updateCourseMetas: (metas) =>
    ipcRenderer.invoke("settings:updateCourseMetas", metas),
  updateEventTags: (tags) => ipcRenderer.invoke("settings:updateEventTags", tags),
  pickArchiveRoot: () => ipcRenderer.invoke("settings:pickArchiveRoot"),
  updateShortcut: (accelerator) => ipcRenderer.invoke("settings:updateShortcut", accelerator),
  updateReminders: (patch) => ipcRenderer.invoke("settings:updateReminders", patch),
  setOpenAtLogin: (enabled) => ipcRenderer.invoke("settings:setOpenAtLogin", enabled),
  updateInboxWatch: (patch) => ipcRenderer.invoke("settings:updateInboxWatch", patch),
  pickInboxDirectory: () => ipcRenderer.invoke("settings:pickInboxDirectory"),
  clearAllData: () => ipcRenderer.invoke("settings:clearData"),
  syncTheme: (theme) => ipcRenderer.invoke("settings:updateTheme", theme),

  listPlugins: () => ipcRenderer.invoke("plugins:list"),
  installPluginFromPath: (sourcePath) =>
    ipcRenderer.invoke("plugins:installFromPath", sourcePath),
  pickAndInstallPlugin: () => ipcRenderer.invoke("plugins:pickAndInstall"),
  enablePlugin: (pluginId) => ipcRenderer.invoke("plugins:enable", pluginId),
  disablePlugin: (pluginId) => ipcRenderer.invoke("plugins:disable", pluginId),
  updatePluginFromPath: (pluginId, sourcePath) =>
    ipcRenderer.invoke("plugins:updateFromPath", pluginId, sourcePath),
  pickAndUpdatePlugin: (pluginId) => ipcRenderer.invoke("plugins:pickAndUpdate", pluginId),
  uninstallPlugin: (pluginId) => ipcRenderer.invoke("plugins:uninstall", pluginId),
  getPluginPanelState: (pluginId) => ipcRenderer.invoke("plugins:getPanelState", pluginId),
  savePluginConfig: (pluginId, configPatch, secretPatch) =>
    ipcRenderer.invoke("plugins:saveConfig", pluginId, configPatch, secretPatch),
  clearPluginSecret: (pluginId, key) =>
    ipcRenderer.invoke("plugins:clearSecret", pluginId, key),
  invokePluginAction: (pluginId, action, payload) =>
    ipcRenderer.invoke("plugins:invokeAction", pluginId, action, payload),

  openMainWindow: (focusTaskId) => ipcRenderer.invoke("window:openMain", focusTaskId),
  toggleLauncher: () => ipcRenderer.invoke("window:toggleLauncher"),
  hideLauncher: () => ipcRenderer.invoke("window:hideLauncher"),
  minimizeWindow: () => ipcRenderer.invoke("window:minimize"),
  toggleMaximizeWindow: () => ipcRenderer.invoke("window:toggleMaximize"),
  isWindowMaximized: () => ipcRenderer.invoke("window:isMaximized"),
  closeWindow: () => ipcRenderer.invoke("window:close"),
  platform: process.platform,
};

contextBridge.exposeInMainWorld("baydesk", api);
