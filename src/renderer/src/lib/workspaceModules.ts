import type {
  ArchiveRecord,
  CourseMeta,
  CourseScheduleItem,
  InboxCandidate,
  PersistedNoticeCandidate,
  PluginTonalKey,
  ScratchpadNote,
  TaskItem,
} from "../../../shared/types";
import {
  dashboardRegistry,
  getDashboardRegistrySnapshot,
  registerCustomDashboardCard,
  subscribeDashboardRegistry,
  type RegisteredDashboardCard,
  type WorkspaceModuleCategory,
  type WorkspaceModuleMetric,
} from "./dashboardRegistry.ts";

export type { WorkspaceModuleCategory, WorkspaceModuleMetric };
export type WorkspaceTonalKey = PluginTonalKey;

export interface WorkspaceModuleContext {
  tasks: TaskItem[];
  archives: ArchiveRecord[];
  inboxItems: InboxCandidate[];
  pendingNoticeCandidates?: PersistedNoticeCandidate[];
  notes: ScratchpadNote[];
  courses: string[];
  courseMetas?: Record<string, CourseMeta>;
  timetable: CourseScheduleItem[];
  nowMs: number;
  hasApiKey: boolean;
  onOpenApiSettings: () => void;
  onSelectTask: (taskId: string) => void;
  onToggleComplete: (task: TaskItem) => void;
  onToggleInProgress: (task: TaskItem, nextInProgress: boolean) => void;
  onApproveTask: (task: TaskItem) => void;
  onQuickCreate: (dateYmd?: string | null) => void;
  onOpenCourse: (courseName: string) => void;
  onNavigateToCourses: () => void;
  onNavigateToSchedule: () => void;
  onNavigateToScheduleDay: (dateKey: string) => void;
  onNavigateToFiles: () => void;
  onOpenModule: (moduleId: string | null) => void;
  onToast: (msg: string, tone?: "success" | "warn" | "error") => void;
}

export interface WorkspaceModuleManifest {
  id: string;
  pluginId?: string;
  source: "core" | "builtin" | "local";
  title: string;
  category: WorkspaceModuleCategory;
  tonal: WorkspaceTonalKey;
  defaultEnabled: boolean;
  card: RegisteredDashboardCard;
  getMetric: (ctx: WorkspaceModuleContext) => WorkspaceModuleMetric | null;
}

export const WORKSPACE_TONAL_TOKENS: Record<
  WorkspaceTonalKey,
  { bg: string; ink: string; muted: string; bar: string }
> = {
  mist: {
    bg: "var(--tonal-mist-bg)",
    ink: "var(--tonal-mist-ink)",
    muted: "var(--tonal-mist-muted)",
    bar: "var(--tonal-mist-bar)",
  },
  sage: {
    bg: "var(--tonal-sage-bg)",
    ink: "var(--tonal-sage-ink)",
    muted: "var(--tonal-sage-muted)",
    bar: "var(--tonal-sage-bar)",
  },
  sand: {
    bg: "var(--tonal-sand-bg)",
    ink: "var(--tonal-sand-ink)",
    muted: "var(--tonal-sand-muted)",
    bar: "var(--tonal-sand-bar)",
  },
  mauve: {
    bg: "var(--tonal-mauve-bg)",
    ink: "var(--tonal-mauve-ink)",
    muted: "var(--tonal-mauve-muted)",
    bar: "var(--tonal-mauve-bar)",
  },
  clay: {
    bg: "var(--tonal-clay-bg)",
    ink: "var(--tonal-clay-ink)",
    muted: "var(--tonal-clay-muted)",
    bar: "var(--tonal-clay-bar)",
  },
  primary: {
    bg: "var(--surface-primary-container)",
    ink: "var(--surface-primary-on-container)",
    muted: "var(--surface-primary-muted)",
    bar: "var(--accent)",
  },
};

function toWorkspaceManifest(card: RegisteredDashboardCard): WorkspaceModuleManifest {
  return {
    id: card.id,
    pluginId: card.pluginId,
    source: card.source,
    title: card.title,
    category: card.workspaceCategory ?? "plugin",
    tonal: card.tonal,
    defaultEnabled: card.defaultWorkspaceEnabled,
    card,
    getMetric: (ctx) => (card.getWorkspaceMetric ? card.getWorkspaceMetric(ctx) : null),
  };
}

/**
 * Registers a dynamic workspace module directly into the single unified dashboard registry.
 */
export function registerWorkspacePlugin(
  manifest: Pick<
    WorkspaceModuleManifest,
    "id" | "title" | "category" | "tonal" | "defaultEnabled" | "getMetric"
  >
): () => void {
  return registerCustomDashboardCard({
    id: manifest.id,
    pluginId: `dynamic.${manifest.id}`,
    source: "local",
    title: manifest.title,
    shortLabel: manifest.title,
    description: manifest.title,
    category: "plugin",
    workspaceCategory: manifest.category,
    tonal: manifest.tonal,
    accentSwatch: "#3b7bf8",
    defaultSize: "md",
    allowedSizes: ["sm", "md"],
    grid: {
      minW: 3,
      minH: 2,
      maxW: 6,
      maxH: 5,
      defaultW: 4,
      defaultH: 3,
      multiInstance: false,
    },
    surfaces: ["workspace"],
    defaultEnabled: false,
    defaultWorkspaceEnabled: manifest.defaultEnabled,
    requiredData: [],
    actions: [],
    getWorkspaceMetric: (ctx) =>
      manifest.getMetric(ctx as unknown as WorkspaceModuleContext),
  });
}

export function getRegisteredWorkspaceModules(): WorkspaceModuleManifest[] {
  return getDashboardRegistrySnapshot().workspaceCards.map(toWorkspaceManifest);
}

export { subscribeDashboardRegistry, getDashboardRegistrySnapshot };

/**
 * Resolves currently visible workspace module IDs from persisted user preferences.
 * Newly installed plugins with defaultEnabled=true appear automatically unless explicitly
 * hidden, while inactive/disabled plugin IDs are preserved in storage by
 * `togglePersistedWorkspaceModule`.
 */
export function resolveEnabledWorkspaceModuleIds(
  savedIds?: readonly string[]
): string[] {
  const all = getRegisteredWorkspaceModules();
  const validSet = new Set(all.map((m) => m.id));
  if (!Array.isArray(savedIds)) {
    return all.filter((m) => m.defaultEnabled).map((m) => m.id);
  }
  const visible = savedIds.filter((id) => validSet.has(id));
  // Auto-surface newly enabled local plugin workspace cards if they weren't in an older saved list
  for (const mod of all) {
    if (mod.source === "local" && mod.defaultEnabled && !savedIds.includes(mod.id)) {
      visible.push(mod.id);
    }
  }
  if (visible.length === 0) {
    return all.filter((m) => m.defaultEnabled).map((m) => m.id);
  }
  return Array.from(new Set(visible));
}

/**
 * Toggles a workspace module while preserving any saved IDs belonging to temporarily
 * disabled/unloaded plugins so re-enabling restores user preferences.
 */
export function togglePersistedWorkspaceModule(
  savedIds: readonly string[] | undefined,
  targetId: string
): string[] | null {
  const all = getRegisteredWorkspaceModules();
  const activeSet = new Set(all.map((m) => m.id));
  const preservedInactive = Array.isArray(savedIds)
    ? savedIds.filter((id) => !activeSet.has(id))
    : [];
  const currentVisible = resolveEnabledWorkspaceModuleIds(savedIds);
  const isEnabled = currentVisible.includes(targetId);
  if (isEnabled && currentVisible.length <= 1) {
    return null;
  }
  const nextVisible = isEnabled
    ? currentVisible.filter((id) => id !== targetId)
    : [...currentVisible, targetId];
  return Array.from(new Set([...nextVisible, ...preservedInactive]));
}

export function isWorkspaceModuleRegistered(id: string): boolean {
  return Boolean(dashboardRegistry.getCard(id)?.surfaces.includes("workspace"));
}
