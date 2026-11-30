import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import type {
  AppStateSnapshot,
  ArchiveRecord,
  LocalTemplate,
  ProfileField,
  TaskItem,
} from "../shared/types";
import type { AiRuntimeConfig } from "./aiEngine";
import {
  createDemoArchives,
  createDemoTasks,
  DEFAULT_COURSES,
  DEFAULT_PROFILE_FIELDS,
  DEFAULT_TEMPLATES,
} from "./demoData.ts";

export interface SecretCipher {
  isAvailable(): boolean;
  encrypt(plaintext: string): string;
  decrypt(encoded: string): string;
}

interface PersistedData {
  version: number;
  tasks: TaskItem[];
  archives: ArchiveRecord[];
  profileFields: ProfileField[];
  templates: LocalTemplate[];
  courses: string[];
  archiveRoot: string;
  shortcut: string;
  ai: {
    baseUrl: string;
    model: string;
    apiKeyEncrypted: string;
    apiKeyPlainFallback: string;
  };
}

function maskApiKey(key: string): string {
  const trimmed = key.trim();
  if (!trimmed) return "";
  if (trimmed.length <= 8) return "****";
  return `${trimmed.slice(0, 5)}••••${trimmed.slice(-4)}`;
}

export class BayDeskStore {
  private dataFile: string;
  private data: PersistedData;
  private cipher: SecretCipher;
  private shortcutRegistered = false;
  private shortcutFallbackMessage?: string;

  constructor(userDataDir: string, cipher: SecretCipher) {
    mkdirSync(userDataDir, { recursive: true });
    this.dataFile = join(userDataDir, "baydesk-data.json");
    this.cipher = cipher;
    this.data = this.loadOrInit();
  }

  private defaultData(): PersistedData {
    return {
      version: 1,
      tasks: createDemoTasks(),
      archives: createDemoArchives(),
      profileFields: DEFAULT_PROFILE_FIELDS,
      templates: DEFAULT_TEMPLATES,
      courses: [...DEFAULT_COURSES],
      archiveRoot: join(homedir(), "Documents", "BayDesk_Archive"),
      shortcut: "CommandOrControl+Shift+B",
      ai: {
        baseUrl: "https://api.deepseek.com/v1",
        model: "deepseek-chat",
        apiKeyEncrypted: "",
        apiKeyPlainFallback: "",
      },
    };
  }

  private loadOrInit(): PersistedData {
    if (!existsSync(this.dataFile)) {
      const fresh = this.defaultData();
      this.writeAtomic(fresh);
      return fresh;
    }
    try {
      const raw = JSON.parse(readFileSync(this.dataFile, "utf-8")) as Partial<PersistedData>;
      const defaults = this.defaultData();
      return {
        ...defaults,
        ...raw,
        ai: {
          ...defaults.ai,
          ...(raw.ai ?? {}),
        },
        tasks: Array.isArray(raw.tasks) ? raw.tasks : defaults.tasks,
        archives: Array.isArray(raw.archives) ? raw.archives : defaults.archives,
        profileFields: Array.isArray(raw.profileFields)
          ? raw.profileFields
          : defaults.profileFields,
        templates: Array.isArray(raw.templates) ? raw.templates : defaults.templates,
        courses: Array.isArray(raw.courses) ? raw.courses : defaults.courses,
      };
    } catch {
      const fresh = this.defaultData();
      this.writeAtomic(fresh);
      return fresh;
    }
  }

  private writeAtomic(payload: PersistedData): void {
    const tmp = `${this.dataFile}.tmp`;
    writeFileSync(tmp, JSON.stringify(payload, null, 2), "utf-8");
    renameSync(tmp, this.dataFile);
  }

  private save(): void {
    this.writeAtomic(this.data);
  }

  setShortcutStatus(registered: boolean, fallbackMessage?: string): void {
    this.shortcutRegistered = registered;
    this.shortcutFallbackMessage = fallbackMessage;
  }

  getShortcut(): string {
    return this.data.shortcut;
  }

  getCourses(): string[] {
    return [...this.data.courses];
  }

  getArchiveRoot(): string {
    return this.data.archiveRoot;
  }

  getAiRuntimeConfig(): AiRuntimeConfig {
    let apiKey = "";
    if (this.data.ai.apiKeyEncrypted && this.cipher.isAvailable()) {
      try {
        apiKey = this.cipher.decrypt(this.data.ai.apiKeyEncrypted);
      } catch {
        apiKey = "";
      }
    } else if (this.data.ai.apiKeyPlainFallback) {
      apiKey = this.data.ai.apiKeyPlainFallback;
    } else if (process.env.DEEPSEEK_API_KEY) {
      apiKey = process.env.DEEPSEEK_API_KEY;
    }

    return {
      baseUrl: this.data.ai.baseUrl,
      model: this.data.ai.model,
      apiKey,
    };
  }

  getSnapshot(): AppStateSnapshot {
    const runtime = this.getAiRuntimeConfig();
    const latestUndoableArchive =
      this.data.archives.find((a) => a.status === "archived" && a.targetPath) ?? null;

    return {
      tasks: this.data.tasks,
      archives: this.data.archives,
      profileFields: this.data.profileFields,
      templates: this.data.templates,
      canUndoArchive: Boolean(latestUndoableArchive),
      latestUndoableArchive,
      settings: {
        ai: {
          baseUrl: runtime.baseUrl,
          model: runtime.model,
          hasApiKey: Boolean(runtime.apiKey.trim()),
          apiKeyMasked: maskApiKey(runtime.apiKey),
          storageEncrypted: this.cipher.isAvailable(),
        },
        courses: [...this.data.courses],
        archiveRoot: this.data.archiveRoot,
        shortcut: this.data.shortcut,
        shortcutRegistered: this.shortcutRegistered,
        shortcutFallbackMessage: this.shortcutFallbackMessage,
        platform: process.platform,
      },
    };
  }

  // ---- Tasks (Chain A) ----
  addTask(task: TaskItem): TaskItem {
    this.data.tasks.unshift(task);
    this.save();
    return task;
  }

  updateTask(id: string, patch: Partial<TaskItem>): TaskItem | null {
    const idx = this.data.tasks.findIndex((t) => t.id === id);
    if (idx === -1) return null;
    this.data.tasks[idx] = {
      ...this.data.tasks[idx],
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.save();
    return this.data.tasks[idx];
  }

  deleteTask(id: string): boolean {
    const before = this.data.tasks.length;
    this.data.tasks = this.data.tasks.filter((t) => t.id !== id);
    if (this.data.tasks.length !== before) {
      this.save();
      return true;
    }
    return false;
  }

  getTasks(): TaskItem[] {
    return this.data.tasks;
  }

  // ---- Archives (Chain B) ----
  addArchive(record: ArchiveRecord): ArchiveRecord {
    this.data.archives.unshift(record);
    this.save();
    return record;
  }

  updateArchive(id: string, patch: Partial<ArchiveRecord>): ArchiveRecord | null {
    const idx = this.data.archives.findIndex((a) => a.id === id);
    if (idx === -1) return null;
    this.data.archives[idx] = {
      ...this.data.archives[idx],
      ...patch,
    };
    this.save();
    return this.data.archives[idx];
  }

  deleteArchive(id: string): boolean {
    const before = this.data.archives.length;
    this.data.archives = this.data.archives.filter((a) => a.id !== id);
    if (this.data.archives.length !== before) {
      this.save();
      return true;
    }
    return false;
  }

  getArchiveById(id: string): ArchiveRecord | null {
    return this.data.archives.find((a) => a.id === id) ?? null;
  }

  getLatestUndoableArchive(): ArchiveRecord | null {
    return this.data.archives.find((a) => a.status === "archived" && a.targetPath) ?? null;
  }

  // ---- Profile & Local Templates (Chain C) ----
  saveProfileFields(fields: ProfileField[]): void {
    this.data.profileFields = fields;
    this.save();
  }

  saveTemplates(templates: LocalTemplate[]): void {
    this.data.templates = templates;
    this.save();
  }

  // ---- Settings ----
  updateAiSettings(patch: {
    baseUrl?: string;
    model?: string;
    apiKey?: string;
  }): void {
    if (patch.baseUrl !== undefined) this.data.ai.baseUrl = patch.baseUrl.trim();
    if (patch.model !== undefined) this.data.ai.model = patch.model.trim();
    if (patch.apiKey !== undefined) {
      const clean = patch.apiKey.trim();
      if (!clean) {
        this.data.ai.apiKeyEncrypted = "";
        this.data.ai.apiKeyPlainFallback = "";
      } else if (this.cipher.isAvailable()) {
        this.data.ai.apiKeyEncrypted = this.cipher.encrypt(clean);
        this.data.ai.apiKeyPlainFallback = "";
      } else {
        this.data.ai.apiKeyEncrypted = "";
        this.data.ai.apiKeyPlainFallback = clean;
      }
    }
    this.save();
  }

  updateCourses(courses: string[]): void {
    this.data.courses = courses.map((c) => c.trim()).filter(Boolean);
    this.save();
  }

  updateArchiveRoot(dir: string): void {
    this.data.archiveRoot = dir;
    this.save();
  }

  updateShortcut(shortcut: string): void {
    this.data.shortcut = shortcut;
    this.save();
  }

  resetDemoData(): void {
    this.data.tasks = createDemoTasks();
    this.data.archives = createDemoArchives();
    this.data.courses = [...DEFAULT_COURSES];
    this.data.profileFields = DEFAULT_PROFILE_FIELDS;
    this.data.templates = DEFAULT_TEMPLATES;
    this.save();
  }
}
