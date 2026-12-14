import type {
  ArchiveRecord,
  CourseMeta,
  CourseScheduleItem,
  InboxCandidate,
  PersistedNoticeCandidate,
  PluginCardSurface,
  PluginCardViewModel,
  PluginTonalKey,
  PluginWidgetSize,
  ScratchpadNote,
  TaskItem,
  WorkloadTaskSummary,
} from "../../../shared/types";
import { buildDailyWorkload } from "./timeline.ts";

export type WorkspaceModuleCategory = "focus" | "capture" | "insight" | "hub" | "plugin";

export interface WorkspaceModuleMetric {
  badge: string;
  tone?: "default" | "accent" | "urgent" | "danger";
}

export interface WorkspaceMetricContext {
  tasks: TaskItem[];
  archives: ArchiveRecord[];
  inboxItems: InboxCandidate[];
  pendingNoticeCandidates?: PersistedNoticeCandidate[];
  notes: ScratchpadNote[];
  courses: string[];
  courseMetas?: Record<string, CourseMeta>;
  timetable: CourseScheduleItem[];
  nowMs: number;
}

export interface RegisteredCardGridBounds {
  minW: number;
  minH: number;
  maxW: number;
  maxH: number;
  defaultW: number;
  defaultH: number;
  multiInstance: boolean;
}

export interface RegisteredDashboardCard {
  id: string;
  pluginId?: string;
  source: "core" | "builtin" | "local";
  title: string;
  shortLabel: string;
  description: string;
  category: "focus" | "kanban" | "schedule" | "tools" | "plugin";
  workspaceCategory?: WorkspaceModuleCategory;
  tonal: PluginTonalKey;
  accentSwatch: string;
  defaultSize: PluginWidgetSize;
  allowedSizes: readonly PluginWidgetSize[];
  grid: RegisteredCardGridBounds;
  surfaces: readonly PluginCardSurface[];
  defaultEnabled: boolean;
  defaultWorkspaceEnabled: boolean;
  requiredData: readonly string[];
  actions: readonly string[];
  viewModel?: PluginCardViewModel;
  getWorkspaceMetric?: (ctx: WorkspaceMetricContext) => WorkspaceModuleMetric | null;
  /** 无待处理数据时，工作区磁贴降级为中性色（避免 0 条也高饱和） */
  quietWhenEmpty?: boolean;
}

export const BUILTIN_WORKLOAD_PLUGIN_ID = "baydesk.workload";

export const CANONICAL_CARD_ORDER: readonly string[] = [
  "board",
  "workspace",
  "schedule",
  "intake",
  "course",
  "note",
  "homework",
  "plan",
  "files",
  "workload",
  "review",
  "courses",
  "hero",
  "todo",
  "today",
];

export function projectWorkloadTasks(tasks: readonly TaskItem[]): WorkloadTaskSummary[] {
  return tasks.map((t) => ({
    id: t.id,
    title: t.title,
    dueDatetime: t.dueDatetime,
    status: t.status,
  }));
}

export function computeWorkloadMetric(
  tasks: readonly WorkloadTaskSummary[],
  nowMs: number
): WorkspaceModuleMetric | null {
  const days = buildDailyWorkload(tasks as unknown as TaskItem[], nowMs, 7);
  const total = days.reduce((sum, d) => sum + d.count, 0);
  if (total === 0) return null;
  const peak = days.some((d) => d.intensity >= 3);
  return { badge: `${total} 项`, tone: peak ? "urgent" : "default" };
}
