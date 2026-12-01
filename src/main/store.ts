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
  EventTag,
  LocalTemplate,
  ProfileField,
  TaskItem,
  ThemeMode,
} from "../shared/types";
import type { AiRuntimeConfig } from "./aiEngine";
import {
  DEFAULT_EVENT_TAGS,
  DEFAULT_PROFILE_FIELDS,
} from "./defaults.ts";
import type { WindowBounds } from "./windowBounds.ts";

export interface SecretCipher {
  isAvailable(): boolean;
  encrypt(plaintext: string): string;
  decrypt(encoded: string): string;
}

interface PersistedProfileField extends ProfileField {
  valueEncrypted?: string;
}

interface PersistedData {
  version: number;
  tasks: TaskItem[];
  archives: ArchiveRecord[];
  profileFields: PersistedProfileField[];
  templates: LocalTemplate[];
  courses: string[];
  eventTags: EventTag[];
  archiveRoot: string;
  shortcut: string;
  themePreference?: ThemeMode;
  windowBounds?: WindowBounds;
  ai: {
    baseUrl: string;
    model: string;
    apiKeyEncrypted: string;
    apiKeyPlainFallback: string;
  };
}

const CURRENT_DATA_VERSION = 2;

function maskApiKey(key: string): string {
  const trimmed = key.trim();
  if (!trimmed) return "";
  if (trimmed.length <= 8) return "****";
  return `${trimmed.slice(0, 5)}••••${trimmed.slice(-4)}`;
}

function cloneDefaultProfileFields(): ProfileField[] {
  return DEFAULT_PROFILE_FIELDS.map((f) => ({ ...f }));
}

function cloneDefaultEventTags(): EventTag[] {
  return DEFAULT_EVENT_TAGS.map((t) => ({ ...t }));
}

export class BayDeskStore {
  private dataFile: string;
  private data: PersistedData;
  private cipher: SecretCipher;
  private shortcutRegistered = false;
  private shortcutFallbackMessage?: string;
  private appVersion = "0.1.0";

  constructor(userDataDir: string, cipher: SecretCipher, appVersion?: string) {
    mkdirSync(userDataDir, { recursive: true });
    this.dataFile = join(userDataDir, "baydesk-data.json");
    this.cipher = cipher;
    if (appVersion) this.appVersion = appVersion;
    this.data = this.loadOrInit();
  }

  private defaultData(): PersistedData {
    return {
      version: CURRENT_DATA_VERSION,
      tasks: [],
      archives: [],
      profileFields: cloneDefaultProfileFields(),
      templates: [],
      courses: [],
      eventTags: cloneDefaultEventTags(),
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

      const tasks: TaskItem[] = (Array.isArray(raw.tasks) ? raw.tasks : defaults.tasks).map(
        (t) => ({
          ...t,
          tags: Array.isArray(t.tags) ? t.tags : [],
        })
      );
      const archives: ArchiveRecord[] = Array.isArray(raw.archives)
        ? raw.archives
        : defaults.archives;
      const profileFields: PersistedProfileField[] = Array.isArray(raw.profileFields)
        ? raw.profileFields
        : defaults.profileFields;
      const templates: LocalTemplate[] = Array.isArray(raw.templates)
        ? raw.templates
        : defaults.templates;
      const courses: string[] = Array.isArray(raw.courses) ? raw.courses : defaults.courses;
      const eventTags: EventTag[] = Array.isArray(raw.eventTags)
        ? raw.eventTags
        : defaults.eventTags;

      return {
        ...defaults,
        ...raw,
        version: CURRENT_DATA_VERSION,
        ai: {
          ...defaults.ai,
          ...(raw.ai ?? {}),
        },
        tasks,
        archives,
        profileFields,
        templates,
        courses,
        eventTags,
      };
    } catch {
      const fresh = this.defaultData();
      this.writeAtomic(fresh);
      return fresh;
    }
  }

  private encodeProfileField(field: PersistedProfileField): PersistedProfileField {
    const { valueEncrypted, ...base } = field;
    const rawValue = typeof base.value === "string" ? base.value : "";
    if (base.sensitive) {
      if (rawValue && this.cipher.isAvailable()) {
        try {
          return {
            ...base,
            value: "",
            valueEncrypted: this.cipher.encrypt(rawValue),
          };
        } catch {
          // 加密异常时平稳降级为明文落盘，避免保存失败丢失用户资料
          return { ...base, value: rawValue };
        }
      }
      if (!rawValue && valueEncrypted) {
        return {
          ...base,
          value: "",
          valueEncrypted,
        };
      }
      return { ...base, value: rawValue };
    }
    return { ...base, value: rawValue };
  }

  private decodeProfileField(field: PersistedProfileField): ProfileField {
    const { valueEncrypted, ...clean } = field;
    const fallbackValue = typeof clean.value === "string" ? clean.value : "";
    if (valueEncrypted && this.cipher.isAvailable()) {
      try {
        return {
          ...clean,
          value: this.cipher.decrypt(valueEncrypted),
        };
      } catch {
        // 密文损坏或系统密钥环变更导致解密失败时安全降级，避免阻断应用启动
        return {
          ...clean,
          value: fallbackValue,
        };
      }
    }
    return {
      ...clean,
      value: fallbackValue,
    };
  }

  private writeAtomic(payload: PersistedData): void {
    const tmp = `${this.dataFile}.tmp`;
    writeFileSync(tmp, JSON.stringify(payload, null, 2), "utf-8");
    renameSync(tmp, this.dataFile);
  }

  private save(): void {
    this.data.profileFields = this.data.profileFields.map((f) =>
      this.encodeProfileField(f)
    );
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

  getEventTags(): EventTag[] {
    return this.data.eventTags.map((t) => ({ ...t }));
  }

  getArchiveRoot(): string {
    return this.data.archiveRoot;
  }

  getThemePreference(): ThemeMode {
    return this.data.themePreference ?? "system";
  }

  updateThemePreference(theme: ThemeMode): void {
    this.data.themePreference = theme;
    this.save();
  }

  getWindowBounds(): WindowBounds | undefined {
    return this.data.windowBounds ? { ...this.data.windowBounds } : undefined;
  }

  updateWindowBounds(bounds: WindowBounds): void {
    this.data.windowBounds = { ...bounds };
    this.save();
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
      profileFields: this.data.profileFields.map((f) => this.decodeProfileField(f)),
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
        eventTags: this.getEventTags(),
        archiveRoot: this.data.archiveRoot,
        shortcut: this.data.shortcut,
        shortcutRegistered: this.shortcutRegistered,
        shortcutFallbackMessage: this.shortcutFallbackMessage,
        platform: process.platform,
        appVersion: this.appVersion,
        themePreference: this.data.themePreference,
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

  clearCompletedTasks(): number {
    const before = this.data.tasks.length;
    this.data.tasks = this.data.tasks.filter((t) => t.status !== "completed");
    const removed = before - this.data.tasks.length;
    if (removed > 0) {
      this.save();
    }
    return removed;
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
    this.data.profileFields = fields.map((f) => ({ ...f }));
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

  updateEventTags(tags: EventTag[]): void {
    const seen = new Set<string>();
    const cleaned: EventTag[] = [];
    for (const tag of tags) {
      const name = tag.name.trim();
      if (!name || seen.has(name)) continue;
      seen.add(name);
      cleaned.push({
        id: tag.id || `tag-${Date.now()}-${cleaned.length}`,
        name,
        examples: tag.examples.trim(),
        color: tag.color || "blue",
      });
    }
    this.data.eventTags = cleaned;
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

  clearAllData(): void {
    this.data.tasks = [];
    this.data.archives = [];
    this.data.courses = [];
    this.data.profileFields = cloneDefaultProfileFields();
    this.data.templates = [];
    this.data.eventTags = cloneDefaultEventTags();
    this.save();
  }
}
