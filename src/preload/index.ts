import { contextBridge, ipcRenderer, webUtils } from "electron";
import type {
  AppSettings,
  AppStateSnapshot,
  ConnectionTestResult,
  FileCategory,
  FileIngestResult,
  LocalTemplate,
  NoticeIngestResult,
  ProfileField,
  TaskItem,
  UndoArchiveResult,
} from "../shared/types";

export interface BayDeskApi {
  getState: () => Promise<AppStateSnapshot>;
  onStateChanged: (cb: (snapshot: AppStateSnapshot) => void) => () => void;
  onLauncherOpened: (cb: () => void) => () => void;
  readClipboard: () => Promise<string>;
  writeClipboard: (text: string) => Promise<{ ok: boolean }>;
  getPathForFile: (file: File) => string;

  // Chain A
  analyzeNotice: (text: string) => Promise<NoticeIngestResult>;
  updateTask: (id: string, patch: Partial<TaskItem>) => Promise<TaskItem | null>;
  deleteTask: (id: string) => Promise<{ ok: boolean }>;
  exportIcs: (
    taskId?: string
  ) => Promise<{ ok: boolean; filePath?: string; count?: number; canceled?: boolean; error?: string }>;

  // Chain B
  ingestFiles: (filePaths: string[]) => Promise<FileIngestResult[]>;
  pickAndIngestFiles: () => Promise<FileIngestResult[]>;
  confirmArchive: (payload: {
    id: string;
    course: string;
    fileType: FileCategory;
    suggestedName: string;
  }) => Promise<FileIngestResult>;
  undoArchive: (id?: string) => Promise<UndoArchiveResult>;
  deleteArchiveRecord: (id: string) => Promise<{ ok: boolean }>;
  revealInFolder: (targetPath: string) => Promise<{ ok: boolean; error?: string }>;

  // Chain C (100% local)
  saveProfileFields: (fields: ProfileField[]) => Promise<{ ok: boolean }>;
  saveTemplates: (templates: LocalTemplate[]) => Promise<{ ok: boolean }>;

  // Settings
  updateAiSettings: (patch: {
    baseUrl?: string;
    model?: string;
    apiKey?: string;
  }) => Promise<AppSettings>;
  testAiConnection: () => Promise<ConnectionTestResult>;
  updateCourses: (courses: string[]) => Promise<AppSettings>;
  pickArchiveRoot: () => Promise<{ ok: boolean; archiveRoot?: string; canceled?: boolean }>;
  updateShortcut: (accelerator: string) => Promise<{ ok: boolean; message?: string }>;
  resetDemoData: () => Promise<AppStateSnapshot>;

  // Window control
  openMainWindow: () => Promise<{ ok: boolean }>;
  toggleLauncher: () => Promise<{ ok: boolean }>;
  hideLauncher: () => Promise<{ ok: boolean }>;
  minimizeWindow: () => Promise<{ ok: boolean }>;
  toggleMaximizeWindow: () => Promise<{ ok: boolean }>;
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
  readClipboard: () => ipcRenderer.invoke("clipboard:read"),
  writeClipboard: (text) => ipcRenderer.invoke("clipboard:write", text),
  getPathForFile: (file: File) => webUtils.getPathForFile(file),

  analyzeNotice: (text) => ipcRenderer.invoke("notice:analyze", text),
  updateTask: (id, patch) => ipcRenderer.invoke("task:update", id, patch),
  deleteTask: (id) => ipcRenderer.invoke("task:delete", id),
  exportIcs: (taskId) => ipcRenderer.invoke("task:exportIcs", taskId),

  ingestFiles: (filePaths) => ipcRenderer.invoke("file:ingest", filePaths),
  pickAndIngestFiles: () => ipcRenderer.invoke("file:pickAndIngest"),
  confirmArchive: (payload) => ipcRenderer.invoke("file:confirmArchive", payload),
  undoArchive: (id) => ipcRenderer.invoke("file:undo", id),
  deleteArchiveRecord: (id) => ipcRenderer.invoke("file:deleteRecord", id),
  revealInFolder: (targetPath) => ipcRenderer.invoke("file:reveal", targetPath),

  saveProfileFields: (fields) => ipcRenderer.invoke("profile:saveFields", fields),
  saveTemplates: (templates) => ipcRenderer.invoke("profile:saveTemplates", templates),

  updateAiSettings: (patch) => ipcRenderer.invoke("settings:updateAi", patch),
  testAiConnection: () => ipcRenderer.invoke("settings:testAi"),
  updateCourses: (courses) => ipcRenderer.invoke("settings:updateCourses", courses),
  pickArchiveRoot: () => ipcRenderer.invoke("settings:pickArchiveRoot"),
  updateShortcut: (accelerator) => ipcRenderer.invoke("settings:updateShortcut", accelerator),
  resetDemoData: () => ipcRenderer.invoke("settings:resetDemo"),

  openMainWindow: () => ipcRenderer.invoke("window:openMain"),
  toggleLauncher: () => ipcRenderer.invoke("window:toggleLauncher"),
  hideLauncher: () => ipcRenderer.invoke("window:hideLauncher"),
  minimizeWindow: () => ipcRenderer.invoke("window:minimize"),
  toggleMaximizeWindow: () => ipcRenderer.invoke("window:toggleMaximize"),
  closeWindow: () => ipcRenderer.invoke("window:close"),
  platform: process.platform,
};

contextBridge.exposeInMainWorld("baydesk", api);
