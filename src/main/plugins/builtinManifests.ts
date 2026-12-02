import {
  HOST_PLUGIN_API_VERSION,
  type PluginManifest,
} from "../../shared/pluginTypes.ts";

export const BUILTIN_WORKLOAD_PLUGIN_ID = "baydesk.workload";

export const BUILTIN_PLUGIN_MANIFESTS: readonly PluginManifest[] = [
  {
    id: BUILTIN_WORKLOAD_PLUGIN_ID,
    name: "时间负载",
    version: "1.0.0",
    description: "展示未来 7/14 天学业 DDL 密度热力柱与按日截止事项速览。",
    author: "BayDesk Builtin",
    hostApiVersion: `^${HOST_PLUGIN_API_VERSION}`,
    runtime: "renderer",
    permissions: [
      "data:tasks-workload",
      "ui:navigate-schedule",
      "ui:select-task",
    ],
    contributions: {
      dashboardCards: [
        {
          id: "workload",
          title: "时间负载",
          shortLabel: "负载",
          description: "未来 7/14 天 DDL 密度热力柱与按日截止速览",
          category: "focus",
          tonal: "primary",
          accentSwatch: "#f59e0b",
          defaultSize: "md",
          allowedSizes: ["md", "lg", "xl"],
          grid: {
            minW: 3,
            minH: 2,
            maxW: 12,
            maxH: 3,
            defaultW: 5,
            defaultH: 2,
            multiInstance: false,
          },
          surfaces: ["grid", "workspace"],
          defaultEnabled: true,
          requiredData: ["tasks.workload"],
          actions: ["navigateToScheduleDay", "selectTask"],
        },
      ],
    },
  },
];

export const BUILTIN_PLUGIN_IDS = new Set<string>(
  BUILTIN_PLUGIN_MANIFESTS.map((m) => m.id)
);

/**
 * Core dashboard & workspace card IDs owned by the BayDesk host or builtin plugins.
 * External packages are strictly prohibited from claiming any of these IDs.
 */
export const RESERVED_CARD_IDS = new Set<string>([
  "board",
  "workspace",
  "schedule",
  "intake",
  "course",
  "note",
  "files",
  "workload",
  "review",
  "hero",
  "todo",
  "today",
  "homework",
  "plan",
  "courses",
  "course_spotlight",
  "review_inbox",
  "tasks",
  "today_flow",
  "completed_feed",
  "schedule_matrix",
  "files_hub",
  "scratchpad",
  "quick_vault",
  "ai_intake",
  "today_schedule",
]);
