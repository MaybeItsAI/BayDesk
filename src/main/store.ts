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
  AiProviderId,
  AiProviderProfileSnapshot,
  AiSettingsUpdatePatch,
  AppStateSnapshot,
  ArchiveRecord,
  CourseMeta,
  CourseScheduleItem,
  EventTag,
  InboxCandidate,
  InboxWatchSettings,
  LocalTemplate,
  PersistedNoticeCandidate,
  PluginSummary,
  ProfileField,
  ScratchpadNote,
  TaskItem,
  ThemeMode,
} from "../shared/types";
import {
  DEFAULT_PROVIDER_ENDPOINTS,
  detectAiProviderId,
  normalizeAiBaseUrl,
} from "../shared/aiEndpoint.ts";
import type { AiRuntimeConfig } from "./aiEngine";
import {
  DEFAULT_EVENT_TAGS,
  DEFAULT_PROFILE_FIELDS,
  DEFAULT_REMIND_BEFORE_MINUTES,
} from "./defaults.ts";
import { matchExistingTask } from "./taskMatcher.ts";
import type { WindowBounds } from "./windowBounds.ts";

export interface SecretCipher {
  isAvailable(): boolean;
  encrypt(plaintext: string): string;
  decrypt(encoded: string): string;
}

interface PersistedProfileField extends ProfileField {
  valueEncrypted?: string;
}

interface PersistedAiProviderProfile {
  baseUrl: string;
  model: string;
  apiKeyEncrypted: string;
  apiKeyPlainFallback: string;
  availableModels?: string[];
}

interface PersistedData {
  version: number;
  tasks: TaskItem[];
  archives: ArchiveRecord[];
  profileFields: PersistedProfileField[];
  templates: LocalTemplate[];
  timetable?: CourseScheduleItem[];
  notes?: ScratchpadNote[];
  courses: string[];
  courseMetas?: Record<string, CourseMeta>;
  eventTags: EventTag[];
  archiveRoot: string;
  shortcut: string;
  themePreference?: ThemeMode;
  windowBounds?: WindowBounds;
  remindersEnabled?: boolean;
  defaultRemindMinutes?: number[];
  inboxWatch?: InboxWatchSettings;
  pendingNoticeCandidates?: PersistedNoticeCandidate[];
  processedNoticeSources?: Record<string, string>;
  ai: {
    activeProvider?: AiProviderId;
    baseUrl: string;
    model: string;
    apiKeyEncrypted: string;
    apiKeyPlainFallback: string;
    availableModels?: string[];
    profiles?: Partial<Record<AiProviderId, PersistedAiProviderProfile>>;
  };
}

const AI_PROVIDER_IDS: readonly AiProviderId[] = ["openai", "deepseek"];

function sanitizeModelList(models: unknown): string[] {
  if (!Array.isArray(models)) return [];
  return Array.from(
    new Set(
      models
        .filter((m): m is string => typeof m === "string")
        .map((m) => m.trim())
        .filter(Boolean)
    )
  ).slice(0, 500);
}

function defaultAiProfile(providerId: AiProviderId): PersistedAiProviderProfile {
  const def = DEFAULT_PROVIDER_ENDPOINTS[providerId];
  return {
    baseUrl: def.baseUrl,
    model: def.model,
    apiKeyEncrypted: "",
    apiKeyPlainFallback: "",
    availableModels: [],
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
  private openAtLogin = false;
  private inboxItems: InboxCandidate[] = [];
  private pluginsProvider: (() => PluginSummary[]) | null = null;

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
      timetable: [],
      notes: [],
      courses: [],
      courseMetas: {},
      eventTags: cloneDefaultEventTags(),
      archiveRoot: join(homedir(), "Documents", "BayDesk_Archive"),
      shortcut: "CommandOrControl+Shift+B",
      remindersEnabled: true,
      defaultRemindMinutes: [...DEFAULT_REMIND_BEFORE_MINUTES],
      inboxWatch: { enabled: false, directories: [] },
      pendingNoticeCandidates: [],
      processedNoticeSources: {},
      ai: {
        activeProvider: "deepseek",
        baseUrl: DEFAULT_PROVIDER_ENDPOINTS.deepseek.baseUrl,
        model: DEFAULT_PROVIDER_ENDPOINTS.deepseek.model,
        apiKeyEncrypted: "",
        apiKeyPlainFallback: "",
        availableModels: [],
        profiles: {
          openai: defaultAiProfile("openai"),
          deepseek: defaultAiProfile("deepseek"),
        },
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
      const courseMetas: Record<string, CourseMeta> = {};
      if (raw.courseMetas && typeof raw.courseMetas === "object") {
        for (const [k, v] of Object.entries(raw.courseMetas)) {
          if (!k.trim() || !v || typeof v !== "object") continue;
          const icon = typeof v.icon === "string" && v.icon.trim() ? v.icon.trim() : undefined;
          const semester =
            typeof v.semester === "string" && v.semester.trim() ? v.semester.trim() : undefined;
          if (icon || semester) {
            courseMetas[k] = { ...(icon ? { icon } : {}), ...(semester ? { semester } : {}) };
          }
        }
      }
      const eventTags: EventTag[] = Array.isArray(raw.eventTags)
        ? raw.eventTags
        : defaults.eventTags;
      const timetable: CourseScheduleItem[] = Array.isArray(raw.timetable)
        ? raw.timetable
        : [];
      const notes: ScratchpadNote[] = Array.isArray(raw.notes)
        ? raw.notes.filter(
            (n): n is ScratchpadNote =>
              Boolean(n && typeof n === "object" && typeof n.id === "string")
          )
        : [];
      const inboxWatch: InboxWatchSettings = {
        enabled: Boolean(raw.inboxWatch?.enabled),
        directories: Array.isArray(raw.inboxWatch?.directories)
          ? raw.inboxWatch.directories.filter((d): d is string => typeof d === "string" && d.trim().length > 0)
          : [],
      };
      const pendingNoticeCandidates: PersistedNoticeCandidate[] = Array.isArray(
        raw.pendingNoticeCandidates
      )
        ? raw.pendingNoticeCandidates.filter(
            (c): c is PersistedNoticeCandidate =>
              Boolean(
                c &&
                  typeof c === "object" &&
                  typeof c.id === "string" &&
                  typeof c.sourceKey === "string" &&
                  c.draft &&
                  typeof c.draft === "object"
              )
          )
        : [];
      const processedNoticeSources: Record<string, string> = {};
      if (
        raw.processedNoticeSources &&
        typeof raw.processedNoticeSources === "object" &&
        !Array.isArray(raw.processedNoticeSources)
      ) {
        for (const [k, v] of Object.entries(raw.processedNoticeSources)) {
          if (typeof k === "string" && k && typeof v === "string") {
            processedNoticeSources[k] = v;
          }
        }
      }

      const rawAi = raw.ai;
      const legacyBaseUrl =
        typeof rawAi?.baseUrl === "string" && rawAi.baseUrl.trim()
          ? rawAi.baseUrl.trim()
          : defaults.ai.baseUrl;
      const legacyProvider = detectAiProviderId(legacyBaseUrl);
      const activeProvider: AiProviderId =
        rawAi?.activeProvider === "openai" || rawAi?.activeProvider === "deepseek"
          ? rawAi.activeProvider
          : legacyProvider;

      const profiles: Record<AiProviderId, PersistedAiProviderProfile> = {
        openai: defaultAiProfile("openai"),
        deepseek: defaultAiProfile("deepseek"),
      };
      for (const pid of AI_PROVIDER_IDS) {
        const savedProf = rawAi?.profiles?.[pid];
        if (savedProf && typeof savedProf === "object") {
          const def = defaultAiProfile(pid);
          profiles[pid] = {
            baseUrl:
              typeof savedProf.baseUrl === "string" && savedProf.baseUrl.trim()
                ? savedProf.baseUrl.trim()
                : def.baseUrl,
            model:
              typeof savedProf.model === "string" && savedProf.model.trim()
                ? savedProf.model.trim()
                : def.model,
            apiKeyEncrypted:
              typeof savedProf.apiKeyEncrypted === "string"
                ? savedProf.apiKeyEncrypted
                : "",
            apiKeyPlainFallback:
              typeof savedProf.apiKeyPlainFallback === "string"
                ? savedProf.apiKeyPlainFallback
                : "",
            availableModels: sanitizeModelList(savedProf.availableModels),
          };
        }
      }
      // Migrate legacy top-level single-slot AI config into its matching provider profile
      if (!rawAi?.profiles?.[legacyProvider] && rawAi) {
        profiles[legacyProvider] = {
          baseUrl: legacyBaseUrl,
          model:
            typeof rawAi.model === "string" && rawAi.model.trim()
              ? rawAi.model.trim()
              : profiles[legacyProvider].model,
          apiKeyEncrypted:
            typeof rawAi.apiKeyEncrypted === "string" ? rawAi.apiKeyEncrypted : "",
          apiKeyPlainFallback:
            typeof rawAi.apiKeyPlainFallback === "string"
              ? rawAi.apiKeyPlainFallback
              : "",
          availableModels: sanitizeModelList(rawAi.availableModels),
        };
      }
      const activeProf = profiles[activeProvider];

      return {
        ...defaults,
        ...raw,
        version: CURRENT_DATA_VERSION,
        ai: {
          activeProvider,
          baseUrl: activeProf.baseUrl,
          model: activeProf.model,
          apiKeyEncrypted: activeProf.apiKeyEncrypted,
          apiKeyPlainFallback: activeProf.apiKeyPlainFallback,
          availableModels: [...(activeProf.availableModels ?? [])],
          profiles,
        },
        tasks,
        archives,
        profileFields,
        templates,
        timetable,
        notes,
        courses,
        courseMetas,
        eventTags,
        remindersEnabled:
          typeof raw.remindersEnabled === "boolean" ? raw.remindersEnabled : true,
        defaultRemindMinutes: Array.isArray(raw.defaultRemindMinutes)
          ? raw.defaultRemindMinutes.filter((n): n is number => typeof n === "number" && n > 0)
          : [...DEFAULT_REMIND_BEFORE_MINUTES],
        inboxWatch,
        pendingNoticeCandidates,
        processedNoticeSources,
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

  getRemindersEnabled(): boolean {
    return this.data.remindersEnabled !== false;
  }

  getDefaultRemindMinutes(): number[] {
    return [...(this.data.defaultRemindMinutes ?? DEFAULT_REMIND_BEFORE_MINUTES)];
  }

  updateReminderSettings(patch: {
    enabled?: boolean;
    defaultRemindMinutes?: number[];
  }): void {
    if (typeof patch.enabled === "boolean") {
      this.data.remindersEnabled = patch.enabled;
    }
    if (Array.isArray(patch.defaultRemindMinutes)) {
      this.data.defaultRemindMinutes = Array.from(
        new Set(
          patch.defaultRemindMinutes.filter((m) => Number.isFinite(m) && m > 0)
        )
      ).sort((a, b) => b - a);
    }
    this.save();
  }

  setOpenAtLoginStatus(enabled: boolean): void {
    this.openAtLogin = enabled;
  }

  getInboxWatchSettings(): InboxWatchSettings {
    return {
      enabled: Boolean(this.data.inboxWatch?.enabled),
      directories: [...(this.data.inboxWatch?.directories ?? [])],
    };
  }

  updateInboxWatchSettings(patch: Partial<InboxWatchSettings>): void {
    const current = this.getInboxWatchSettings();
    this.data.inboxWatch = {
      enabled: patch.enabled !== undefined ? patch.enabled : current.enabled,
      directories:
        patch.directories !== undefined
          ? Array.from(new Set(patch.directories.map((d) => d.trim()).filter(Boolean)))
          : current.directories,
    };
    this.save();
  }

  getInboxItems(): InboxCandidate[] {
    return [...this.inboxItems];
  }

  setInboxItems(items: InboxCandidate[]): void {
    this.inboxItems = [...items];
  }

  getTimetable(): CourseScheduleItem[] {
    return (this.data.timetable ?? []).map((item) => ({ ...item }));
  }

  saveTimetable(items: CourseScheduleItem[]): void {
    this.data.timetable = items.map((item) => ({ ...item }));
    this.save();
  }

  getNotes(): ScratchpadNote[] {
    return [...(this.data.notes ?? [])]
      .map((n) => ({ ...n }))
      .sort((a, b) => {
        const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
        if (pinDiff !== 0) return pinDiff;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }

  upsertNote(note: ScratchpadNote): ScratchpadNote {
    const list = this.data.notes ?? [];
    const idx = list.findIndex((n) => n.id === note.id);
    const copy: ScratchpadNote = { ...note };
    if (idx === -1) {
      list.unshift(copy);
    } else {
      list[idx] = copy;
    }
    this.data.notes = list;
    this.save();
    return copy;
  }

  deleteNote(id: string): boolean {
    const list = this.data.notes ?? [];
    const next = list.filter((n) => n.id !== id);
    if (next.length !== list.length) {
      this.data.notes = next;
      this.save();
      return true;
    }
    return false;
  }

  mergeCourses(incoming: readonly string[]): string[] {
    const existing = new Set(this.data.courses);
    const added: string[] = [];
    for (const raw of incoming) {
      const clean = raw.trim();
      if (!clean || existing.has(clean)) continue;
      existing.add(clean);
      this.data.courses.push(clean);
      added.push(clean);
    }
    if (added.length > 0) this.save();
    return added;
  }

  private decryptApiKey(profile: {
    apiKeyEncrypted: string;
    apiKeyPlainFallback: string;
  }): string {
    if (profile.apiKeyEncrypted && this.cipher.isAvailable()) {
      try {
        return this.cipher.decrypt(profile.apiKeyEncrypted);
      } catch {
        return "";
      }
    }
    return profile.apiKeyPlainFallback || "";
  }

  private getActiveAiProviderId(): AiProviderId {
    if (
      this.data.ai.activeProvider === "openai" ||
      this.data.ai.activeProvider === "deepseek"
    ) {
      return this.data.ai.activeProvider;
    }
    return detectAiProviderId(this.data.ai.baseUrl);
  }

  private ensureAiProfile(providerId: AiProviderId): PersistedAiProviderProfile {
    if (!this.data.ai.profiles) {
      this.data.ai.profiles = {};
    }
    if (!this.data.ai.profiles[providerId]) {
      this.data.ai.profiles[providerId] = defaultAiProfile(providerId);
    }
    return this.data.ai.profiles[providerId]!;
  }

  getAiRuntimeConfig(providerId?: AiProviderId): AiRuntimeConfig {
    if (providerId) {
      const profile = this.data.ai.profiles?.[providerId] ?? defaultAiProfile(providerId);
      return {
        baseUrl: profile.baseUrl,
        model: profile.model,
        apiKey: this.decryptApiKey(profile),
      };
    }

    const activeId = this.getActiveAiProviderId();
    const activeProfile = this.data.ai.profiles?.[activeId];
    const source = activeProfile ?? this.data.ai;
    return {
      baseUrl: source.baseUrl,
      model: source.model,
      apiKey: this.decryptApiKey(source),
    };
  }

  setPluginsProvider(provider: (() => PluginSummary[]) | null): void {
    this.pluginsProvider = provider;
  }

  getPendingNoticeCandidates(): PersistedNoticeCandidate[] {
    const existingTasks = this.data.tasks;
    return (this.data.pendingNoticeCandidates ?? []).map((c) => ({
      ...c,
      matchedExisting: matchExistingTask(c.draft, existingTasks),
    }));
  }

  upsertPendingNoticeCandidates(
    incoming: readonly PersistedNoticeCandidate[]
  ): { accepted: PersistedNoticeCandidate[]; deduplicatedCount: number } {
    const list = this.data.pendingNoticeCandidates ?? [];
    const processed = this.data.processedNoticeSources ?? {};
    const existingKeys = new Set<string>(list.map((c) => c.sourceKey));
    const existingFingerprints = new Set<string>(
      list
        .map((c) => c.contentFingerprint)
        .filter((fp): fp is string => typeof fp === "string" && fp.length > 0)
    );

    const accepted: PersistedNoticeCandidate[] = [];
    let deduplicatedCount = 0;

    for (const item of incoming) {
      const seenByKey =
        existingKeys.has(item.sourceKey) || Boolean(processed[item.sourceKey]);
      const seenByFp =
        Boolean(item.contentFingerprint) &&
        (existingFingerprints.has(item.contentFingerprint!) ||
          Boolean(processed[item.contentFingerprint!]));

      if (seenByKey || seenByFp) {
        deduplicatedCount += 1;
        continue;
      }
      existingKeys.add(item.sourceKey);
      if (item.contentFingerprint) {
        existingFingerprints.add(item.contentFingerprint);
      }
      list.unshift(item);
      accepted.push(item);
    }

    if (accepted.length > 0) {
      this.data.pendingNoticeCandidates = list;
      this.save();
    }

    return { accepted, deduplicatedCount };
  }

  removePendingNoticeCandidates(ids: readonly string[], markProcessed: boolean): number {
    const idSet = new Set(ids);
    const list = this.data.pendingNoticeCandidates ?? [];
    const processed = this.data.processedNoticeSources ?? {};
    const nowIso = new Date().toISOString();
    const kept: PersistedNoticeCandidate[] = [];
    let removed = 0;

    for (const item of list) {
      if (idSet.has(item.id)) {
        removed += 1;
        if (markProcessed) {
          processed[item.sourceKey] = nowIso;
          if (item.contentFingerprint) {
            processed[item.contentFingerprint] = nowIso;
          }
        }
      } else {
        kept.push(item);
      }
    }

    if (removed > 0) {
      // Bound processed source history to 2000 most recent keys
      const entries = Object.entries(processed);
      if (entries.length > 2000) {
        entries.sort((a, b) => b[1].localeCompare(a[1]));
        const trimmed: Record<string, string> = {};
        for (const [k, v] of entries.slice(0, 2000)) {
          trimmed[k] = v;
        }
        this.data.processedNoticeSources = trimmed;
      } else {
        this.data.processedNoticeSources = processed;
      }
      this.data.pendingNoticeCandidates = kept;
      this.save();
    }
    return removed;
  }

  /**
   * Removes pending unconfirmed candidates & dedup keys owned by an uninstalled plugin.
   * Never touches confirmed tasks in `this.data.tasks`.
   */
  clearPluginPendingNoticeData(pluginId: string): void {
    const prefix = `${pluginId}::`;
    const list = this.data.pendingNoticeCandidates ?? [];
    const nextList = list.filter((c) => c.pluginId !== pluginId);
    const processed = this.data.processedNoticeSources ?? {};
    let changed = nextList.length !== list.length;

    const nextProcessed: Record<string, string> = {};
    for (const [k, v] of Object.entries(processed)) {
      if (k.startsWith(prefix)) {
        changed = true;
      } else {
        nextProcessed[k] = v;
      }
    }

    if (changed) {
      this.data.pendingNoticeCandidates = nextList;
      this.data.processedNoticeSources = nextProcessed;
      this.save();
    }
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
      timetable: this.getTimetable(),
      notes: this.getNotes(),
      inboxItems: this.getInboxItems(),
      pendingNoticeCandidates: this.getPendingNoticeCandidates(),
      plugins: this.pluginsProvider ? this.pluginsProvider() : [],
      canUndoArchive: Boolean(latestUndoableArchive),
      latestUndoableArchive,
      settings: {
        ai: {
          activeProvider: this.getActiveAiProviderId(),
          baseUrl: runtime.baseUrl,
          model: runtime.model,
          hasApiKey: Boolean(runtime.apiKey.trim()),
          apiKeyMasked: maskApiKey(runtime.apiKey),
          storageEncrypted: this.cipher.isAvailable(),
          availableModels: [...(this.data.ai.availableModels ?? [])],
          profiles: AI_PROVIDER_IDS.reduce<
            Partial<Record<AiProviderId, AiProviderProfileSnapshot>>
          >((acc, pid) => {
            const prof = this.data.ai.profiles?.[pid] ?? defaultAiProfile(pid);
            const decryptedKey = this.decryptApiKey(prof);
            acc[pid] = {
              baseUrl: prof.baseUrl,
              model: prof.model,
              hasApiKey: Boolean(decryptedKey.trim()),
              apiKeyMasked: maskApiKey(decryptedKey),
              availableModels: [...(prof.availableModels ?? [])],
            };
            return acc;
          }, {}),
        },
        courses: [...this.data.courses],
        courseMetas: { ...(this.data.courseMetas ?? {}) },
        eventTags: this.getEventTags(),
        archiveRoot: this.data.archiveRoot,
        shortcut: this.data.shortcut,
        shortcutRegistered: this.shortcutRegistered,
        shortcutFallbackMessage: this.shortcutFallbackMessage,
        platform: process.platform,
        appVersion: this.appVersion,
        themePreference: this.data.themePreference,
        remindersEnabled: this.getRemindersEnabled(),
        defaultRemindMinutes: this.getDefaultRemindMinutes(),
        openAtLogin: this.openAtLogin,
        inboxWatch: this.getInboxWatchSettings(),
      },
    };
  }

  // ---- Tasks (Chain A) ----
  addTask(task: TaskItem): TaskItem {
    this.data.tasks.unshift(task);
    this.save();
    return task;
  }

  restoreTask(task: TaskItem): TaskItem {
    if (!this.data.tasks.some((t) => t.id === task.id)) {
      this.data.tasks.unshift(task);
      this.save();
    }
    return task;
  }

  markTaskReminded(id: string, keys: readonly string[]): void {
    const idx = this.data.tasks.findIndex((t) => t.id === id);
    if (idx === -1 || keys.length === 0) return;
    const existing = new Set(this.data.tasks[idx].remindedAt ?? []);
    let changed = false;
    for (const k of keys) {
      if (!existing.has(k)) {
        existing.add(k);
        changed = true;
      }
    }
    if (changed) {
      this.data.tasks[idx] = {
        ...this.data.tasks[idx],
        remindedAt: Array.from(existing),
      };
      this.save();
    }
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
  updateAiSettings(patch: AiSettingsUpdatePatch): void {
    const targetProvider: AiProviderId =
      patch.providerId ??
      (patch.baseUrl !== undefined
        ? detectAiProviderId(patch.baseUrl)
        : this.getActiveAiProviderId());

    const profile = this.ensureAiProfile(targetProvider);
    const prevNormalized = normalizeAiBaseUrl(profile.baseUrl);
    let endpointChanged = false;

    if (patch.baseUrl !== undefined) {
      const nextUrl = patch.baseUrl.trim();
      endpointChanged = normalizeAiBaseUrl(nextUrl) !== prevNormalized;
      profile.baseUrl = nextUrl;
    }
    if (patch.model !== undefined) {
      profile.model = patch.model.trim();
    }
    if (patch.availableModels !== undefined) {
      profile.availableModels = sanitizeModelList(patch.availableModels);
    } else if (endpointChanged) {
      profile.availableModels = [];
    }
    if (patch.apiKey !== undefined) {
      const clean = patch.apiKey.trim();
      if (!clean) {
        profile.apiKeyEncrypted = "";
        profile.apiKeyPlainFallback = "";
      } else if (this.cipher.isAvailable()) {
        profile.apiKeyEncrypted = this.cipher.encrypt(clean);
        profile.apiKeyPlainFallback = "";
      } else {
        profile.apiKeyEncrypted = "";
        profile.apiKeyPlainFallback = clean;
      }
    }

    const shouldActivate =
      patch.activate !== false || targetProvider === this.getActiveAiProviderId();
    if (shouldActivate) {
      this.data.ai.activeProvider = targetProvider;
      this.data.ai.baseUrl = profile.baseUrl;
      this.data.ai.model = profile.model;
      this.data.ai.apiKeyEncrypted = profile.apiKeyEncrypted;
      this.data.ai.apiKeyPlainFallback = profile.apiKeyPlainFallback;
      this.data.ai.availableModels = [...(profile.availableModels ?? [])];
    }

    this.save();
  }

  updateCourses(courses: string[]): void {
    this.data.courses = courses.map((c) => c.trim()).filter(Boolean);
    this.save();
  }

  updateCourseMetas(metas: Record<string, CourseMeta>): void {
    const cleaned: Record<string, CourseMeta> = {};
    for (const [key, val] of Object.entries(metas ?? {})) {
      const name = key.trim();
      if (!name || !val || typeof val !== "object") continue;
      const icon = typeof val.icon === "string" && val.icon.trim() ? val.icon.trim() : undefined;
      const semester =
        typeof val.semester === "string" && val.semester.trim() ? val.semester.trim() : undefined;
      if (icon || semester) {
        cleaned[name] = { ...(icon ? { icon } : {}), ...(semester ? { semester } : {}) };
      }
    }
    this.data.courseMetas = cleaned;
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
    this.data.courseMetas = {};
    this.data.timetable = [];
    this.data.notes = [];
    this.data.pendingNoticeCandidates = [];
    this.data.processedNoticeSources = {};
    this.data.profileFields = cloneDefaultProfileFields();
    this.data.templates = [];
    this.data.eventTags = cloneDefaultEventTags();
    this.save();
  }

  replaceAllUserData(payload: {
    tasks: TaskItem[];
    archives: ArchiveRecord[];
    courses: string[];
    courseMetas?: Record<string, CourseMeta>;
    eventTags: EventTag[];
    templates: LocalTemplate[];
    timetable: CourseScheduleItem[];
    notes?: ScratchpadNote[];
    profileFields?: ProfileField[];
  }): void {
    this.data.tasks = payload.tasks;
    this.data.archives = payload.archives;
    this.data.courses = payload.courses;
    this.data.courseMetas = payload.courseMetas ? { ...payload.courseMetas } : {};
    this.data.eventTags = payload.eventTags;
    this.data.templates = payload.templates;
    this.data.timetable = payload.timetable;
    this.data.notes = Array.isArray(payload.notes) ? payload.notes : [];
    if (payload.profileFields) {
      this.data.profileFields = payload.profileFields.map((f) => ({ ...f }));
    }
    this.save();
  }
}
