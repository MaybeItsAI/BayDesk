export type NoticeIntent = "ddl" | "event" | "admin" | "ignore";
export type FileCategory = "Slides" | "Assignment" | "Ref" | "Unknown";
export type TaskStatus = "active" | "needs_review" | "completed";
export type ArchiveStatus = "archived" | "needs_review" | "undone";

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
  tags: string[];
  title: string;
  courseOrOrg: string | null;
  dueDatetime: string | null; // "YYYY-MM-DD HH:mm" or "YYYY-MM-DD"
  locationOrLink: string | null;
  confidence: number;
  status: TaskStatus;
  missingFields: string[];
  validationWarnings: string[];
  reason: string;
  rawSourceText: string;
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

export interface ProfileField {
  id: string;
  key: string; // e.g. "STUDENT_NAME"
  label: string; // e.g. "姓名"
  value: string;
  sensitive?: boolean;
}

export interface LocalTemplate {
  id: string;
  name: string;
  category: string;
  body: string; // uses {{STUDENT_NAME}}, {{STUDENT_ID}}, etc.
}

export interface AiSettings {
  baseUrl: string;
  model: string;
  hasApiKey: boolean; // renderer never receives plaintext key back
  apiKeyMasked: string;
  storageEncrypted: boolean;
}

export type ThemeMode = "light" | "dark" | "system";

export interface AppSettings {
  ai: AiSettings;
  courses: string[];
  eventTags: EventTag[];
  archiveRoot: string;
  shortcut: string;
  shortcutRegistered: boolean;
  shortcutFallbackMessage?: string;
  platform: string;
  appVersion?: string;
  themePreference?: ThemeMode;
}

export interface AppStateSnapshot {
  tasks: TaskItem[];
  archives: ArchiveRecord[];
  profileFields: ProfileField[];
  templates: LocalTemplate[];
  settings: AppSettings;
  canUndoArchive: boolean;
  latestUndoableArchive: ArchiveRecord | null;
}

export interface NoticeImageInput {
  dataUrl: string; // data:image/png;base64,...
  name?: string;
}

export interface OcrResult {
  ok: boolean;
  text?: string;
  engine?: "windows-ocr" | "macos-vision" | "tesseract";
  error?: string;
}

export interface NoticeIngestResult {
  ok: boolean;
  blockedByPrivacy?: boolean;
  privacyReason?: string;
  ignored?: boolean;
  ignoreReason?: string;
  task?: TaskItem;
  ocrText?: string;
  latencyMs?: number;
  error?: string;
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
  message: string;
}
