import {
  dashboardRegistry,
  getDashboardRegistrySnapshot,
} from "./dashboardRegistry.ts";

export type DefaultNavPreference = "overview" | "courses" | "schedule" | "files";

const VALID_DEFAULT_NAVS: readonly DefaultNavPreference[] = [
  "overview",
  "courses",
  "schedule",
  "files",
];

export function normalizeDefaultNav(raw: unknown): DefaultNavPreference {
  if (raw === "timeline" || raw === "calendar") return "schedule";
  if (
    typeof raw === "string" &&
    VALID_DEFAULT_NAVS.includes(raw as DefaultNavPreference)
  ) {
    return raw as DefaultNavPreference;
  }
  return "overview";
}

export type WidgetSize = "sm" | "md" | "lg" | "xl";

export type DashboardWidgetCategory = "focus" | "kanban" | "schedule" | "tools" | "plugin";

export type LegacyDashboardWidgetId =
  | "course_spotlight"
  | "review_inbox"
  | "tasks"
  | "today_flow"
  | "completed_feed"
  | "schedule_matrix"
  | "files_hub"
  | "scratchpad"
  | "workload"
  | "quick_vault"
  | "ai_intake"
  | "today_schedule";

export type DashboardWidgetId = LegacyDashboardWidgetId | (string & {});

export interface DashboardWidgetMeta {
  id: DashboardWidgetId;
  pluginId?: string;
  label: string;
  shortLabel: string;
  description: string;
  category: DashboardWidgetCategory;
  defaultSize: WidgetSize;
  allowedSizes: readonly WidgetSize[];
  defaultEnabled: boolean;
  accentSwatch: string;
}

export interface DashboardWidgetConfig {
  id: DashboardWidgetId;
  enabled: boolean;
  size?: WidgetSize;
  pinned?: boolean;
}

export type DashboardPresetId = "panorama" | "minimal_three_tier" | "focus_ddl";

export interface DashboardPreset {
  id: DashboardPresetId;
  name: string;
  description: string;
  widgets: readonly DashboardWidgetConfig[];
}

const VALID_SIZES: readonly WidgetSize[] = ["sm", "md", "lg", "xl"];

export const WIDGET_SIZE_LABELS: Record<WidgetSize, string> = {
  sm: "S · 1/4",
  md: "M · 1/2",
  lg: "L · 3/4",
  xl: "XL · 通栏",
};

export const WIDGET_SIZE_SHORT: Record<WidgetSize, string> = {
  sm: "S",
  md: "M",
  lg: "L",
  xl: "XL",
};

export const WIDGET_SIZE_COL_CLASS: Record<WidgetSize, string> = {
  sm: "col-span-12 sm:col-span-6 xl:col-span-3",
  md: "col-span-12 lg:col-span-6 xl:col-span-6",
  lg: "col-span-12 xl:col-span-9",
  xl: "col-span-12",
};

/**
 * Legacy Bento card descriptors (kept strictly for backwards-compatible user preferences).
 * Note: "workload" is NOT duplicated here — it is resolved live from the unified
 * dashboardRegistry (contributed by the builtin `baydesk.workload` plugin).
 */
const LEGACY_CORE_BENTO_WIDGETS: readonly DashboardWidgetMeta[] = [
  {
    id: "course_spotlight",
    label: "课程渐变聚焦条",
    shortLabel: "课程聚焦",
    description: "4 张柔彩渐变课程进度卡，含底部完成进度条与待办数",
    category: "focus",
    defaultSize: "xl",
    allowedSizes: ["md", "lg", "xl"],
    defaultEnabled: true,
    accentSwatch: "#9b7bf6",
  },
  {
    id: "review_inbox",
    label: "待确认草稿",
    shortLabel: "待确认",
    description: "AI 解析待确认日程与待归档文件，一键采纳或修改",
    category: "kanban",
    defaultSize: "sm",
    allowedSizes: ["sm", "md", "lg", "xl"],
    defaultEnabled: true,
    accentSwatch: "#8b5cf6",
  },
  {
    id: "tasks",
    label: "进行中待办",
    shortLabel: "进行中",
    description: "近期活跃 DDL 与作战待办，切换 M/XL 自动展开筛选分组",
    category: "kanban",
    defaultSize: "sm",
    allowedSizes: ["sm", "md", "lg", "xl"],
    defaultEnabled: true,
    accentSwatch: "#3b7bf8",
  },
  {
    id: "today_flow",
    label: "今日时间节点",
    shortLabel: "今日节点",
    description: "垂直虚线步进轴呈现当日课表与日程，底部展示今日进度",
    category: "kanban",
    defaultSize: "sm",
    allowedSizes: ["sm", "md", "lg"],
    defaultEnabled: true,
    accentSwatch: "#f59e0b",
  },
  {
    id: "completed_feed",
    label: "近期已完成",
    shortLabel: "已完成",
    description: "展示近期已完成任务与绿色达成徽章，支持撤销或清理",
    category: "kanban",
    defaultSize: "sm",
    allowedSizes: ["sm", "md", "lg"],
    defaultEnabled: true,
    accentSwatch: "#10b981",
  },
  {
    id: "schedule_matrix",
    label: "周/日/月日程时间块",
    shortLabel: "日程管理",
    description: "7 天可视化时间网格、柔彩渐变时间块与实时当前时间线",
    category: "schedule",
    defaultSize: "xl",
    allowedSizes: ["lg", "xl"],
    defaultEnabled: true,
    accentSwatch: "#4f7df9",
  },
  {
    id: "files_hub",
    label: "文件收件箱与课件",
    shortLabel: "文件中心",
    description: "监听目录新文件提醒、拖拽快速归档与最近归档资料",
    category: "tools",
    defaultSize: "md",
    allowedSizes: ["sm", "md", "lg", "xl"],
    defaultEnabled: true,
    accentSwatch: "#06b6d4",
  },
  {
    id: "scratchpad",
    label: "课堂随手便签",
    shortLabel: "随手便签",
    description: "随时记录课堂要点，支持一键 AI 提取为待办日程",
    category: "tools",
    defaultSize: "md",
    allowedSizes: ["sm", "md", "lg", "xl"],
    defaultEnabled: true,
    accentSwatch: "#ec4899",
  },
  {
    id: "quick_vault",
    label: "个人速取卡",
    shortLabel: "速取卡",
    description: "100% 本地学号/邮箱与常用校园文本模板一键复制",
    category: "tools",
    defaultSize: "md",
    allowedSizes: ["sm", "md", "lg"],
    defaultEnabled: true,
    accentSwatch: "#6366f1",
  },
  {
    id: "ai_intake",
    label: "AI 通知速录卡",
    shortLabel: "AI 速录",
    description: "直接粘贴通知、截图或拖入 PDF/文档自动提取日程",
    category: "tools",
    defaultSize: "xl",
    allowedSizes: ["md", "lg", "xl"],
    defaultEnabled: false,
    accentSwatch: "#8b5cf6",
  },
  {
    id: "today_schedule",
    label: "迷你月历与日清单",
    shortLabel: "迷你月历",
    description: "紧凑月历视图配合单日课表和待办列表",
    category: "schedule",
    defaultSize: "sm",
    allowedSizes: ["sm", "md"],
    defaultEnabled: false,
    accentSwatch: "#3b7bf8",
  },
];

/**
 * Dynamically builds the complete dashboard widget catalog by merging legacy core widgets
 * with plugin-contributed cards (including builtin `baydesk.workload`) from the unified registry.
 */
export function getDashboardWidgetRegistry(): DashboardWidgetMeta[] {
  const result: DashboardWidgetMeta[] = [];
  const workloadCard = dashboardRegistry.getCard("workload");

  for (const legacy of LEGACY_CORE_BENTO_WIDGETS) {
    result.push(legacy);
    if (legacy.id === "scratchpad" && workloadCard) {
      result.push({
        id: workloadCard.id,
        pluginId: workloadCard.pluginId,
        label: workloadCard.title,
        shortLabel: workloadCard.shortLabel,
        description: workloadCard.description,
        category: workloadCard.category,
        defaultSize: workloadCard.defaultSize,
        allowedSizes: workloadCard.allowedSizes,
        defaultEnabled: workloadCard.defaultEnabled,
        accentSwatch: workloadCard.accentSwatch,
      });
    }
  }

  // Append active external plugin dashboard cards from the unified registry
  for (const card of getDashboardRegistrySnapshot().gridCards) {
    if (card.source !== "local") continue;
    if (result.some((r) => r.id === card.id)) continue;
    result.push({
      id: card.id,
      pluginId: card.pluginId,
      label: card.title,
      shortLabel: card.shortLabel,
      description: card.description,
      category: card.category,
      defaultSize: card.defaultSize,
      allowedSizes: card.allowedSizes,
      defaultEnabled: card.defaultEnabled,
      accentSwatch: card.accentSwatch,
    });
  }

  return result;
}

export const DASHBOARD_WIDGET_REGISTRY: readonly DashboardWidgetMeta[] =
  getDashboardWidgetRegistry();

export const DEFAULT_DASHBOARD_WIDGETS: DashboardWidgetConfig[] =
  DASHBOARD_WIDGET_REGISTRY.map((meta) => ({
    id: meta.id,
    enabled: meta.defaultEnabled,
  }));

export const DASHBOARD_PRESETS: readonly DashboardPreset[] = [
  {
    id: "panorama",
    name: "全景小组件（默认）",
    description: "三层经典看板（渐变课程卡 + 4 状态小卡 + 周时间块）与效率工具区",
    widgets: DEFAULT_DASHBOARD_WIDGETS,
  },
  {
    id: "minimal_three_tier",
    name: "极简三层",
    description: "纯净三层布局：顶部 4 渐变卡 + 中间 4 状态白卡 + 底部周日程矩阵",
    widgets: [
      { id: "course_spotlight", enabled: true, size: "xl" },
      { id: "review_inbox", enabled: true, size: "sm" },
      { id: "tasks", enabled: true, size: "sm" },
      { id: "today_flow", enabled: true, size: "sm" },
      { id: "completed_feed", enabled: true, size: "sm" },
      { id: "schedule_matrix", enabled: true, size: "xl" },
      { id: "files_hub", enabled: false },
      { id: "scratchpad", enabled: false },
      { id: "workload", enabled: false },
      { id: "quick_vault", enabled: false },
      { id: "ai_intake", enabled: false },
      { id: "today_schedule", enabled: false },
    ],
  },
  {
    id: "focus_ddl",
    name: "深度 DDL 作战",
    description: "AI 速录置顶 + 宽版待办行动流 + 14 天负载脉搏 + 今日时间节点",
    widgets: [
      { id: "ai_intake", enabled: true, size: "xl" },
      { id: "workload", enabled: true, size: "xl" },
      { id: "tasks", enabled: true, size: "lg" },
      { id: "today_flow", enabled: true, size: "sm" },
      { id: "review_inbox", enabled: true, size: "md" },
      { id: "files_hub", enabled: true, size: "md" },
      { id: "schedule_matrix", enabled: true, size: "xl" },
      { id: "course_spotlight", enabled: false },
      { id: "completed_feed", enabled: false },
      { id: "scratchpad", enabled: false },
      { id: "quick_vault", enabled: false },
      { id: "today_schedule", enabled: false },
    ],
  },
];

export function getDashboardWidgetMeta(id: DashboardWidgetId): DashboardWidgetMeta {
  const registry = getDashboardWidgetRegistry();
  return registry.find((m) => m.id === id) ?? registry[0];
}

export function resolveWidgetSize(widget: DashboardWidgetConfig): WidgetSize {
  const meta = getDashboardWidgetMeta(widget.id);
  if (widget.size && meta.allowedSizes.includes(widget.size)) {
    return widget.size;
  }
  return meta.defaultSize;
}

export function normalizeDashboardWidgets(raw: unknown): DashboardWidgetConfig[] {
  const registry = getDashboardWidgetRegistry();
  const validById = new Map<string, DashboardWidgetMeta>(
    registry.map((m) => [m.id, m])
  );
  const defaults = registry.map((meta) => ({
    id: meta.id,
    enabled: meta.defaultEnabled,
  }));

  if (!Array.isArray(raw)) {
    return defaults;
  }

  const seen = new Set<string>();
  const normalized: DashboardWidgetConfig[] = [];

  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const candidate = entry as Partial<DashboardWidgetConfig>;
    if (
      typeof candidate.id === "string" &&
      validById.has(candidate.id) &&
      !seen.has(candidate.id)
    ) {
      const id = candidate.id;
      const meta = validById.get(id)!;
      seen.add(id);
      const item: DashboardWidgetConfig = {
        id,
        enabled:
          typeof candidate.enabled === "boolean"
            ? candidate.enabled
            : meta.defaultEnabled,
      };
      if (
        typeof candidate.size === "string" &&
        VALID_SIZES.includes(candidate.size as WidgetSize) &&
        meta.allowedSizes.includes(candidate.size as WidgetSize)
      ) {
        item.size = candidate.size as WidgetSize;
      }
      if (typeof candidate.pinned === "boolean" && candidate.pinned) {
        item.pinned = true;
      }
      normalized.push(item);
    }
  }

  const hasNewTierWidgets =
    seen.has("course_spotlight") ||
    seen.has("schedule_matrix") ||
    seen.has("review_inbox");

  if (!hasNewTierWidgets && normalized.length > 0) {
    const legacyById = new Map(normalized.map((w) => [w.id, w]));
    return defaults.map((fallback) => {
      const legacy = legacyById.get(fallback.id);
      if (legacy) {
        return {
          ...fallback,
          enabled: legacy.enabled,
        };
      }
      return { ...fallback };
    });
  }

  for (const fallback of defaults) {
    if (!seen.has(fallback.id)) {
      normalized.push({ ...fallback });
    }
  }

  return normalized;
}

export function toggleDashboardWidget(
  widgets: readonly DashboardWidgetConfig[],
  id: DashboardWidgetId
): DashboardWidgetConfig[] {
  const list = normalizeDashboardWidgets(widgets);
  const target = list.find((w) => w.id === id);
  if (!target) return list;
  const enabledCount = list.filter((w) => w.enabled).length;
  if (target.enabled && enabledCount <= 1) return list;
  return list.map((w) => (w.id === id ? { ...w, enabled: !w.enabled } : w));
}

export function resizeDashboardWidget(
  widgets: readonly DashboardWidgetConfig[],
  id: DashboardWidgetId,
  size: WidgetSize
): DashboardWidgetConfig[] {
  const list = normalizeDashboardWidgets(widgets);
  const meta = getDashboardWidgetMeta(id);
  if (!meta.allowedSizes.includes(size)) return list;
  return list.map((w) => (w.id === id ? { ...w, size } : w));
}

export function togglePinDashboardWidget(
  widgets: readonly DashboardWidgetConfig[],
  id: DashboardWidgetId
): DashboardWidgetConfig[] {
  const list = normalizeDashboardWidgets(widgets);
  return list.map((w) => {
    if (w.id !== id) return w;
    if (w.pinned) {
      const next = { ...w };
      delete next.pinned;
      return next;
    }
    return { ...w, pinned: true };
  });
}

export function moveDashboardWidget(
  widgets: readonly DashboardWidgetConfig[],
  id: DashboardWidgetId,
  direction: -1 | 1
): DashboardWidgetConfig[] {
  const list = normalizeDashboardWidgets(widgets);
  const fromIdx = list.findIndex((w) => w.id === id);
  const toIdx = fromIdx + direction;
  if (fromIdx === -1 || toIdx < 0 || toIdx >= list.length) {
    return list;
  }
  const next = list.map((w) => ({ ...w }));
  const temp = next[fromIdx];
  next[fromIdx] = next[toIdx];
  next[toIdx] = temp;
  return next;
}

export function reorderDashboardWidgets(
  widgets: readonly DashboardWidgetConfig[],
  sourceId: DashboardWidgetId,
  targetId: DashboardWidgetId
): DashboardWidgetConfig[] {
  if (sourceId === targetId) return normalizeDashboardWidgets(widgets);
  const list = normalizeDashboardWidgets(widgets);
  const fromIdx = list.findIndex((w) => w.id === sourceId);
  const toIdx = list.findIndex((w) => w.id === targetId);
  if (fromIdx === -1 || toIdx === -1) return list;
  const next = list.map((w) => ({ ...w }));
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

export function applyDashboardPreset(presetId: DashboardPresetId): DashboardWidgetConfig[] {
  const preset =
    DASHBOARD_PRESETS.find((p) => p.id === presetId) ?? DASHBOARD_PRESETS[0];
  return normalizeDashboardWidgets(preset.widgets.map((w) => ({ ...w })));
}
