import type {
  ArchiveRecord,
  CourseMeta,
  CourseScheduleItem,
  InboxCandidate,
  ScratchpadNote,
  TaskItem,
} from "../../../shared/types";
import { isHomeworkTask } from "../../../shared/courseFilter";
import { isTaskMarkedInProgress } from "../../../shared/eventModel";
import { buildDailyWorkload } from "./timeline";

export type WorkspaceModuleCategory = "focus" | "capture" | "insight" | "hub" | "plugin";

export type WorkspaceTonalKey = "mist" | "sage" | "sand" | "mauve" | "clay" | "primary";

export interface WorkspaceModuleMetric {
  badge: string;
  tone?: "default" | "accent" | "urgent" | "danger";
}

export interface WorkspaceModuleContext {
  tasks: TaskItem[];
  archives: ArchiveRecord[];
  inboxItems: InboxCandidate[];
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
  title: string;
  subtitle: string;
  category: WorkspaceModuleCategory;
  tonal: WorkspaceTonalKey;
  defaultEnabled: boolean;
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

export const BUILTIN_WORKSPACE_MODULES: readonly WorkspaceModuleManifest[] = [
  {
    id: "homework",
    title: "作业聚焦",
    subtitle: "专注待做作业，联动左侧今日看板进度",
    category: "focus",
    tonal: "mist",
    defaultEnabled: true,
    getMetric: (ctx) => {
      const pending = ctx.tasks.filter(
        (t) => t.status !== "completed" && t.status !== "needs_review" && isHomeworkTask(t)
      );
      const running = pending.filter((t) => isTaskMarkedInProgress(t)).length;
      if (running > 0) return { badge: `专注中 ${running}`, tone: "accent" };
      return { badge: pending.length > 0 ? `${pending.length} 项待做` : "已清零" };
    },
  },
  {
    id: "plan",
    title: "灵感与计划",
    subtitle: "随手记下思路，AI 一键拆解入日程",
    category: "capture",
    tonal: "sand",
    defaultEnabled: true,
    getMetric: (ctx) => ({
      badge: ctx.notes.length > 0 ? `${ctx.notes.length} 篇便签` : "空白便签",
    }),
  },
  {
    id: "files",
    title: "文件快归",
    subtitle: "拖入课件与资料，自动归类并随时直达",
    category: "capture",
    tonal: "sage",
    defaultEnabled: true,
    getMetric: (ctx) => {
      const reviewFiles = ctx.archives.filter((a) => a.status === "needs_review").length;
      const inboxCount = ctx.inboxItems.length;
      if (reviewFiles + inboxCount > 0) {
        return { badge: `${reviewFiles + inboxCount} 待处理`, tone: "urgent" };
      }
      const archived = ctx.archives.filter((a) => a.status === "archived").length;
      return { badge: archived > 0 ? `${archived} 已归档` : "拖入即归档" };
    },
  },
  {
    id: "workload",
    title: "时间负载",
    subtitle: "未来 7/14 日节律热力，点击直达当天日程",
    category: "insight",
    tonal: "primary",
    defaultEnabled: true,
    getMetric: (ctx) => {
      const days = buildDailyWorkload(ctx.tasks, ctx.nowMs, 7);
      const total = days.reduce((sum, d) => sum + d.count, 0);
      const peak = days.some((d) => d.intensity >= 3);
      return {
        badge: total > 0 ? `7日 ${total} 项` : "节奏平稳",
        tone: peak ? "urgent" : "default",
      };
    },
  },
  {
    id: "review",
    title: "AI 待确认",
    subtitle: "集中核对 AI 提取草稿，一键采纳入看板",
    category: "insight",
    tonal: "clay",
    defaultEnabled: true,
    getMetric: (ctx) => {
      const count =
        ctx.tasks.filter((t) => t.status === "needs_review").length +
        ctx.archives.filter((a) => a.status === "needs_review").length;
      return count > 0
        ? { badge: `${count} 待核对`, tone: "urgent" }
        : { badge: "全部已核对" };
    },
  },
  {
    id: "courses",
    title: "课程速览",
    subtitle: "快速切换课程空间、待办与排课时间",
    category: "hub",
    tonal: "mauve",
    defaultEnabled: true,
    getMetric: (ctx) => ({
      badge: ctx.courses.length > 0 ? `${ctx.courses.length} 门课程` : "去添加",
    }),
  },
];

// Extensible plugin registry hook for future dynamic modules
const dynamicPluginModules: WorkspaceModuleManifest[] = [];

export function registerWorkspacePlugin(manifest: WorkspaceModuleManifest): () => void {
  const idx = dynamicPluginModules.findIndex((m) => m.id === manifest.id);
  if (idx >= 0) {
    dynamicPluginModules[idx] = manifest;
  } else {
    dynamicPluginModules.push(manifest);
  }
  return () => {
    const removeIdx = dynamicPluginModules.findIndex((m) => m.id === manifest.id);
    if (removeIdx >= 0) dynamicPluginModules.splice(removeIdx, 1);
  };
}

export function getRegisteredWorkspaceModules(): WorkspaceModuleManifest[] {
  return [...BUILTIN_WORKSPACE_MODULES, ...dynamicPluginModules];
}

export function resolveEnabledWorkspaceModuleIds(
  savedIds?: readonly string[]
): string[] {
  const all = getRegisteredWorkspaceModules();
  const validSet = new Set(all.map((m) => m.id));
  if (!Array.isArray(savedIds)) {
    return all.filter((m) => m.defaultEnabled).map((m) => m.id);
  }
  const filtered = savedIds.filter((id) => validSet.has(id));
  if (filtered.length === 0) {
    return all.filter((m) => m.defaultEnabled).map((m) => m.id);
  }
  return filtered;
}
