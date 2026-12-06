import type { AiProviderId } from "./aiEndpoint";
import type { PersistedNoticeCandidate, PluginSummary } from "./pluginTypes";

export type { AiProviderId };

export type {
  CommitPendingCandidateDecision,
  DashboardCardContribution,
  NoticeSourceContribution,
  PersistedNoticeCandidate,
  PluginActionInvokeResult,
  PluginCapabilities,
  PluginCardActionButton,
  PluginCardGridBounds,
  PluginCardListItem,
  PluginCardMetricItem,
  PluginCardSurface,
  PluginCardViewModel,
  PluginContributions,
  PluginManifest,
  PluginNoticeItemInput,
  PluginNoticeSubmission,
  PluginNoticeSubmitAck,
  PluginOperationResult,
  PluginPanelState,
  PluginPermission,
  PluginRuntimeKind,
  PluginSecretFieldStatus,
  PluginSecretStorageMode,
  PluginSource,
  PluginStatus,
  PluginSummary,
  PluginTonalKey,
  PluginUiAction,
  PluginUiField,
  PluginUiFieldOption,
  PluginUiStatusBanner,
  PluginWidgetSize,
  WorkloadCardActions,
  WorkloadCardData,
  WorkloadTaskSummary,
} from "./pluginTypes";

export type NoticeIntent = "ddl" | "event" | "admin" | "ignore";
export type EventKind = "task" | "event";
export type FileCategory = "Slides" | "Assignment" | "Ref" | "Unknown";
export type TaskStatus = "active" | "needs_review" | "completed";
export type ArchiveStatus = "archived" | "needs_review" | "undone";
export type ThemeMode = "light" | "dark" | "system";

export type TagColorKey =
  | "blue"
  | "purple"
  | "emerald"
  | "amber"
  | "cyan"
  | "rose"
  | "slate";

export interface EventTag {
  id: string;
  name: string;
  examples: string;
  color: TagColorKey;
}

export interface TaskItem {
  id: string;
  intent: NoticeIntent;
  kind?: EventKind;
  tags: string[];
  title: string;
  courseOrOrg: string | null;
  suggestedCourse?: string | null;
  dueDatetime: string | null;
  startDatetime?: string | null;
  endDatetime?: string | null;
  locationOrLink: string | null;
  confidence: number;
  status: TaskStatus;
  missingFields: string[];
  validationWarnings: string[];
  reason: string;
  rawSourceText: string;
  sourceLabel?: string;
  remindBeforeMinutes?: number[];
  remindedAt?: string[];
  meta?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface ArchiveRecord {
  id: string;
  originalPath: string;
  originalName: string;
  targetPath: string | null;
  suggestedName: string;
  course: string | null;
  fileType: FileCategory;
  topicSlug: string;
  confidence: number;
  status: ArchiveStatus;
  reason: string;
  snippetPreview: string;
  validationWarnings: string[];
  createdAt: string;
  undoneAt?: string;
}

export interface CourseScheduleItem {
  id: string;
  course: string;
  weekday: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  startTime: string;
  endTime: string;
  location?: string;
  weeks?: string;
}

export interface ScratchpadNote {
  id: string;
  title: string;
  content: string;
  course?: string | null;
  pinned?: boolean;
  updatedAt: string;
}

export interface UpsertNotePayload {
  id?: string;
  title?: string;
  content: string;
  course?: string | null;
  pinned?: boolean;
}

export interface InboxCandidate {
  id: string;
  filePath: string;
  fileName: string;
  ext: string;
  sizeBytes: number;
  detectedAt: string;
}

export interface InboxWatchSettings {
  enabled: boolean;
  directories: string[];
}

export interface AiProviderProfileSnapshot {
  baseUrl: string;
  model: string;
  hasApiKey: boolean;
  apiKeyMasked: string;
  availableModels?: string[];
}

export interface AiSettings {
  activeProvider?: AiProviderId;
  baseUrl: string;
  model: string;
  hasApiKey: boolean;
  apiKeyMasked: string;
  storageEncrypted: boolean;
  availableModels?: string[];
  profiles?: Partial<Record<AiProviderId, AiProviderProfileSnapshot>>;
}

export interface AiConfigDraft {
  providerId?: AiProviderId;
  baseUrl?: string;
  model?: string;
  apiKey?: string;
}

export interface AiSettingsUpdatePatch {
  providerId?: AiProviderId;
  baseUrl?: string;
  model?: string;
  apiKey?: string;
  availableModels?: string[];
  activate?: boolean;
}

export interface AiModelInfo {
  id: string;
  ownedBy?: string;
}

export interface FetchAiModelsResult {
  ok: boolean;
  models: AiModelInfo[];
  endpoint?: string;
  latencyMs?: number;
  message?: string;
}

export interface CourseMeta {
  icon?: string;
  semester?: string;
}

export interface AppSettings {
  ai: AiSettings;
  courses: string[];
  courseMetas?: Record<string, CourseMeta>;
  eventTags: EventTag[];
  archiveRoot: string;
  shortcut: string;
  shortcutRegistered: boolean;
  shortcutFallbackMessage?: string;
  platform: string;
  appVersion?: string;
  themePreference?: ThemeMode;
  remindersEnabled?: boolean;
  defaultRemindMinutes?: number[];
  openAtLogin?: boolean;
  autoCheckUpdates?: boolean;
  inboxWatch?: InboxWatchSettings;
}

export interface AppStateSnapshot {
  tasks: TaskItem[];
  archives: ArchiveRecord[];
  timetable?: CourseScheduleItem[];
  notes?: ScratchpadNote[];
  inboxItems?: InboxCandidate[];
  pendingNoticeCandidates?: PersistedNoticeCandidate[];
  plugins?: PluginSummary[];
  settings: AppSettings;
  canUndoArchive: boolean;
  latestUndoableArchive: ArchiveRecord | null;
}

export interface NoticeImageInput {
  dataUrl: string;
  name?: string;
}

export type NoticeAttachmentPickResult =
  | { kind: "image"; image: NoticeImageInput }
  | { kind: "document"; filePath: string; name: string };

export interface OcrResult {
  ok: boolean;
  text?: string;
  engine?: "windows-ocr" | "macos-vision" | "tesseract";
  error?: string;
}

export interface NoticeCandidateMatch {
  taskId: string;
  title: string;
  courseOrOrg: string | null;
  dueDatetime: string | null;
  score: number;
  isDateChanged: boolean;
  reason: string;
}

export interface NoticeCandidate {
  tempId: string;
  draft: Omit<TaskItem, "id" | "createdAt" | "updatedAt">;
  matchedExisting?: NoticeCandidateMatch;
}

export interface NoticeIngestResult {
  ok: boolean;
  blockedByPrivacy?: boolean;
  privacyReason?: string;
  ignored?: boolean;
  ignoreReason?: string;
  task?: TaskItem;
  pendingConfirmation?: boolean;
  candidates?: NoticeCandidate[];
  ocrText?: string;
  latencyMs?: number;
  error?: string;
}

export interface CreateTaskPayload {
  title: string;
  intent?: NoticeIntent;
  kind?: EventKind;
  tags?: string[];
  courseOrOrg?: string | null;
  suggestedCourse?: string | null;
  dueDatetime?: string | null;
  startDatetime?: string | null;
  endDatetime?: string | null;
  locationOrLink?: string | null;
  remindBeforeMinutes?: number[];
  rawSourceText?: string;
  reason?: string;
}

export interface CommitNoticeDecision {
  action: "create" | "update" | "skip";
  draft: Omit<TaskItem, "id" | "createdAt" | "updatedAt">;
  targetTaskId?: string;
}

export interface CommitBatchResult {
  ok: boolean;
  createdCount: number;
  updatedCount: number;
  tasks: TaskItem[];
}

export interface FileIngestResult {
  ok: boolean;
  blockedByPrivacy?: boolean;
  privacyReason?: string;
  record?: ArchiveRecord;
  latencyMs?: number;
  error?: string;
}

export interface UndoArchiveResult {
  ok: boolean;
  record?: ArchiveRecord;
  error?: string;
}

export interface ConnectionTestResult {
  ok: boolean;
  latencyMs?: number;
  endpoint?: string;
  model?: string;
  message: string;
}

export interface ScheduleImportResult {
  ok: boolean;
  canceled?: boolean;
  scheduleCount?: number;
  addedCourses?: string[];
  importedTasksCount?: number;
  error?: string;
}

export interface BackupResult {
  ok: boolean;
  canceled?: boolean;
  filePath?: string;
  summary?: string;
  error?: string;
}

export interface UpdateAssetInfo {
  name: string;
  downloadUrl: string;
  sizeBytes: number;
}

export interface UpdateCheckResult {
  ok: boolean;
  currentVersion: string;
  latestVersion?: string;
  hasUpdate?: boolean;
  releaseUrl?: string;
  releaseNotes?: string;
  publishedAt?: string;
  asset?: UpdateAssetInfo | null;
  canAutoInstall?: boolean;
  message: string;
}

export type UpdateDownloadPhase =
  | "idle"
  | "downloading"
  | "downloaded"
  | "installing"
  | "error";

export interface UpdateDownloadStatus {
  phase: UpdateDownloadPhase;
  version?: string;
  fileName?: string;
  filePath?: string;
  receivedBytes?: number;
  totalBytes?: number;
  percent?: number;
  canAutoInstall?: boolean;
  error?: string;
}
