import type {
  EventKind,
  NoticeCandidate,
  NoticeIntent,
  TaskItem,
  TaskStatus,
} from "./types";

export const HOST_PLUGIN_API_VERSION = "1.0.0";

export type PluginSource = "builtin" | "local";
export type PluginRuntimeKind = "renderer" | "worker";
export type PluginStatus = "active" | "disabled" | "starting" | "stopping" | "error";
export type PluginWidgetSize = "sm" | "md" | "lg" | "xl";
export type PluginTonalKey = "mist" | "sage" | "sand" | "mauve" | "clay" | "primary";
export type PluginCardSurface = "grid" | "workspace";
export type PluginSecretStorageMode = "encrypted" | "session-only" | "none";

export type PluginPermission =
  | "data:tasks-workload"
  | "ui:navigate-schedule"
  | "ui:select-task"
  | "notice:submit"
  | "network:imap"
  | "network:http"
  | "storage:state"
  | "secrets:credential"
  | "ai:notice-parse";

export const ALL_PLUGIN_PERMISSIONS: readonly PluginPermission[] = [
  "data:tasks-workload",
  "ui:navigate-schedule",
  "ui:select-task",
  "notice:submit",
  "network:imap",
  "network:http",
  "storage:state",
  "secrets:credential",
  "ai:notice-parse",
];

export interface PluginCardGridBounds {
  minW: number;
  minH: number;
  maxW: number;
  maxH: number;
  defaultW: number;
  defaultH: number;
  multiInstance?: boolean;
}

export interface DashboardCardContribution {
  id: string;
  title: string;
  shortLabel?: string;
  description: string;
  category?: "focus" | "kanban" | "schedule" | "tools" | "plugin";
  tonal?: PluginTonalKey;
  accentSwatch?: string;
  defaultSize: PluginWidgetSize;
  allowedSizes: PluginWidgetSize[];
  grid?: PluginCardGridBounds;
  surfaces?: PluginCardSurface[];
  defaultEnabled?: boolean;
  requiredData: string[];
  actions: string[];
}

export interface NoticeSourceContribution {
  id: string;
  name: string;
  description?: string;
}

export interface PluginContributions {
  dashboardCards?: DashboardCardContribution[];
  noticeSources?: NoticeSourceContribution[];
}

export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  description: string;
  author?: string;
  hostApiVersion: string;
  runtime: PluginRuntimeKind;
  main?: string;
  permissions: PluginPermission[];
  contributions?: PluginContributions;
}

export interface PluginCapabilities {
  canEnable: boolean;
  canDisable: boolean;
  canUpdate: boolean;
  canUninstall: boolean;
  canConfigure: boolean;
}

export interface PluginCardMetricItem {
  label: string;
  value: string;
  tone?: "default" | "accent" | "urgent" | "danger" | "success";
}

export interface PluginCardListItem {
  id: string;
  title: string;
  subtitle?: string;
  meta?: string;
  actionId?: string;
  actionLabel?: string;
  actionPayload?: Record<string, unknown>;
}

export interface PluginCardActionButton {
  id: string;
  label: string;
  tone?: "primary" | "secondary" | "danger";
  disabled?: boolean;
  payload?: Record<string, unknown>;
}

export interface PluginCardViewModel {
  cardId: string;
  title?: string;
  subtitle?: string;
  badge?: string;
  badgeTone?: "default" | "accent" | "urgent" | "danger" | "success";
  metrics?: PluginCardMetricItem[];
  items?: PluginCardListItem[];
  actions?: PluginCardActionButton[];
  footerText?: string;
  updatedAt?: string;
}

export interface PluginUiFieldOption {
  value: string;
  label: string;
  hint?: string;
}

export interface PluginUiField {
  key: string;
  label: string;
  type:
    | "text"
    | "number"
    | "secret"
    | "select"
    | "multiselect"
    | "string-list"
    | "toggle"
    | "info";
  description?: string;
  placeholder?: string;
  required?: boolean;
  options?: PluginUiFieldOption[];
  section?: string;
}

export interface PluginUiAction {
  id: string;
  label: string;
  tone?: "primary" | "secondary" | "danger";
  disabled?: boolean;
  description?: string;
  payload?: Record<string, unknown>;
}

export interface PluginUiStatusBanner {
  tone: "neutral" | "success" | "warn" | "error";
  label: string;
  detail?: string;
}

export interface PluginSecretFieldStatus {
  present: boolean;
  storageMode: PluginSecretStorageMode;
}

export interface PluginPanelState {
  pluginId: string;
  title: string;
  subtitle?: string;
  statusBanner?: PluginUiStatusBanner;
  stats?: PluginCardMetricItem[];
  fields: PluginUiField[];
  values: Record<string, unknown>;
  secretStatus: Record<string, PluginSecretFieldStatus>;
  actions: PluginUiAction[];
  notices?: string[];
}

export interface PluginSummary {
  id: string;
  name: string;
  version: string;
  description: string;
  author?: string;
  hostApiVersion: string;
  runtime: PluginRuntimeKind;
  source: PluginSource;
  status: PluginStatus;
  enabled: boolean;
  permissions: PluginPermission[];
  contributions: PluginContributions;
  capabilities: PluginCapabilities;
  lastError?: string | null;
  statusDetail?: string | null;
  lastSyncedAt?: string | null;
  cardStates?: Record<string, PluginCardViewModel>;
  installedAt?: string;
  updatedAt?: string;
  previousVersion?: string | null;
}

/** Narrow read-only projection supplied to the builtin Workload dashboard plugin. */
export interface WorkloadTaskSummary {
  id: string;
  title: string;
  dueDatetime: string | null;
  status: TaskStatus;
}

export interface WorkloadCardData {
  tasks: readonly WorkloadTaskSummary[];
  nowMs: number;
}

export interface WorkloadCardActions {
  openScheduleDay: (dateKey: string) => void;
  openTask: (taskId: string) => void;
}

export interface PluginNoticeItemInput {
  title: string;
  intent?: NoticeIntent;
  kind?: EventKind;
  tags?: string[];
  courseOrOrg?: string | null;
  dueDatetime?: string | null;
  startDatetime?: string | null;
  endDatetime?: string | null;
  locationOrLink?: string | null;
  confidence?: number;
  needsReview?: boolean;
  reason?: string;
  subKey?: string;
}

export interface PluginNoticeSubmission {
  sourceId: string;
  sourceLabel: string;
  sentAt?: string;
  contentFingerprint?: string;
  rawText: string;
  allowCloudAi?: boolean;
  items?: PluginNoticeItemInput[];
}

export interface PluginNoticeSubmitAck {
  ok: boolean;
  persisted: boolean;
  acceptedCount: number;
  deduplicatedCount: number;
  ignored?: boolean;
  blockedByPrivacy?: boolean;
  candidateIds: string[];
  error?: string;
  code?: string;
}

export interface PersistedNoticeCandidate extends NoticeCandidate {
  id: string;
  pluginId: string;
  sourceId: string;
  sourceKey: string;
  sourceLabel: string;
  contentFingerprint?: string;
  sentAt?: string;
  receivedAt: string;
}

export interface CommitPendingCandidateDecision {
  candidateId: string;
  action: "create" | "update" | "skip";
  draft: Omit<TaskItem, "id" | "createdAt" | "updatedAt">;
  targetTaskId?: string;
}

export interface PluginOperationResult {
  ok: boolean;
  canceled?: boolean;
  plugin?: PluginSummary;
  rolledBack?: boolean;
  restoredVersion?: string;
  message?: string;
  error?: string;
}

export interface PluginActionInvokeResult {
  ok: boolean;
  message?: string;
  data?: unknown;
  panelState?: PluginPanelState;
  error?: string;
}
