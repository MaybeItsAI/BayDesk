import test from "node:test";
import assert from "node:assert/strict";

import {
  BUILTIN_WORKLOAD_PLUGIN_ID,
  getDashboardRegistrySnapshot,
  projectWorkloadTasks,
  subscribeDashboardRegistry,
  syncPluginsToDashboardRegistry,
} from "../src/renderer/src/lib/dashboardRegistry.ts";
import {
  getDashboardWidgetMeta,
  normalizeDashboardWidgets,
} from "../src/renderer/src/lib/dashboardWidgets.ts";
import {
  mergeVisibleGridLayoutUpdate,
  normalizeGridLayout,
  partitionGridLayout,
  type GridWidgetItem,
} from "../src/renderer/src/lib/gridLayout.ts";
import {
  getRegisteredWorkspaceModules,
  resolveEnabledWorkspaceModuleIds,
  togglePersistedWorkspaceModule,
} from "../src/renderer/src/lib/workspaceModules.ts";
import type { PluginSummary, TaskItem } from "../src/shared/types.ts";

function makeExternalPluginSummary(enabled: boolean): PluginSummary {
  return {
    id: "edu.gbu.campus-mail",
    name: "校园邮箱",
    version: "1.0.0",
    description: "校园邮箱插件",
    hostApiVersion: "^1.0.0",
    runtime: "worker",
    source: "local",
    status: enabled ? "active" : "disabled",
    enabled,
    permissions: ["notice:submit"],
    contributions: {
      dashboardCards: [
        {
          id: "campus-mail-status",
          title: "校园邮箱",
          shortLabel: "校园邮箱",
          description: "邮箱连接状态",
          category: "tools",
          tonal: "mist",
          defaultSize: "sm",
          allowedSizes: ["sm", "md"],
          grid: {
            minW: 3,
            minH: 2,
            maxW: 6,
            maxH: 4,
            defaultW: 4,
            defaultH: 2,
          },
          surfaces: ["grid", "workspace"],
          defaultEnabled: false,
          requiredData: ["plugin.cardState"],
          actions: ["plugin.invokeAction"],
        },
      ],
    },
    capabilities: {
      canEnable: !enabled,
      canDisable: enabled,
      canUpdate: true,
      canUninstall: true,
      canConfigure: true,
    },
  };
}

test("legacy user layout retains Workload card position, size, and hide/restore preferences via builtin plugin", () => {
  // Legacy v8 user who placed Workload card at custom coordinates (x: 1, y: 8, w: 8, h: 3)
  const legacyGrid: GridWidgetItem[] = [
    { instanceId: "hero-main", type: "hero", x: 0, y: 0, w: 6, h: 2 },
    { instanceId: "workload-legacy", type: "workload", x: 1, y: 8, w: 8, h: 3 },
  ];

  const normalized = normalizeGridLayout(legacyGrid);
  const workloadItem = normalized.find((i) => i.type === "workload");
  assert.ok(workloadItem, "Legacy workload widget must be preserved");
  assert.equal(workloadItem.instanceId, "workload-legacy");
  assert.equal(workloadItem.x, 1);
  assert.equal(workloadItem.y, 8);
  assert.equal(workloadItem.w, 8);
  assert.equal(workloadItem.h, 3);

  // Legacy dashboardWidgets size & visibility preserved
  const legacyBento = normalizeDashboardWidgets([
    { id: "course_spotlight", enabled: true, size: "xl" },
    { id: "workload", enabled: false, size: "lg" },
  ]);
  const bentoWorkload = legacyBento.find((w) => w.id === "workload");
  assert.equal(bentoWorkload?.enabled, false);
  assert.equal(bentoWorkload?.size, "lg");
  assert.equal(getDashboardWidgetMeta("workload").pluginId, BUILTIN_WORKLOAD_PLUGIN_ID);

  // WorkspacePanel hide & restore of workload works cleanly
  const hidden = togglePersistedWorkspaceModule(["homework", "workload", "files"], "workload");
  assert.deepEqual(hidden, ["homework", "files"]);
  const restored = togglePersistedWorkspaceModule(hidden!, "workload");
  assert.equal(restored?.includes("workload"), true);

  // Narrow projection exposes ONLY id, title, dueDatetime, status (no rawSourceText/meta/etc.)
  const projected = projectWorkloadTasks([
    {
      id: "t1",
      intent: "ddl",
      tags: ["作业"],
      title: "实验报告",
      courseOrOrg: "OS",
      dueDatetime: "2026-12-05 23:59",
      locationOrLink: "secret-link",
      confidence: 0.9,
      status: "active",
      missingFields: [],
      validationWarnings: [],
      reason: "test",
      rawSourceText: "PRIVATE_TEXT",
      createdAt: "",
      updatedAt: "",
    } as TaskItem,
  ]);
  assert.deepEqual(Object.keys(projected[0]).sort(), ["dueDatetime", "id", "status", "title"]);
});

test("reactive dashboardRegistry notifies live panels on plugin install/disable/re-enable and preserves disabled plugin layouts", () => {
  let notifications = 0;
  const unsub = subscribeDashboardRegistry(() => {
    notifications += 1;
  });

  try {
    // 1. Install & enable Campus Mail plugin -> card immediately registered
    syncPluginsToDashboardRegistry([makeExternalPluginSummary(true)]);
    assert.ok(notifications >= 1);
    assert.equal(
      getDashboardRegistrySnapshot().gridCards.some((c) => c.id === "campus-mail-status"),
      true
    );
    assert.equal(
      getRegisteredWorkspaceModules().some((m) => m.id === "campus-mail-status"),
      true
    );

    // Place external plugin card on homepage grid at custom coordinates
    const userGrid: GridWidgetItem[] = [
      { instanceId: "hero-main", type: "hero", x: 0, y: 0, w: 6, h: 2 },
      {
        instanceId: "mail-card-1",
        type: "campus-mail-status",
        x: 6,
        y: 2,
        w: 4,
        h: 2,
        config: { pluginId: "edu.gbu.campus-mail" },
      },
    ];
    const savedWorkspaceIds = ["homework", "workload", "campus-mail-status"];

    // 2. Disable plugin -> card disappears from active UI, but persisted layout keeps its position!
    syncPluginsToDashboardRegistry([makeExternalPluginSummary(false)]);
    assert.equal(
      getDashboardRegistrySnapshot().gridCards.some((c) => c.id === "campus-mail-status"),
      false
    );

    // Reloading persisted layout while plugin is disabled must NOT strip the plugin card
    const reloadedWhileDisabled = normalizeGridLayout(userGrid);
    const { visible, preservedInactive } = partitionGridLayout(reloadedWhileDisabled);
    assert.equal(visible.some((i) => i.type === "campus-mail-status"), false);
    assert.equal(preservedInactive.length, 1);
    assert.equal(preservedInactive[0].x, 6);
    assert.equal(preservedInactive[0].y, 2);

    // Editing another visible card does NOT wipe the preserved disabled plugin card
    const afterEdit = mergeVisibleGridLayoutUpdate(reloadedWhileDisabled, [
      { instanceId: "hero-main", type: "hero", x: 0, y: 1, w: 6, h: 2 },
    ]);
    assert.equal(afterEdit.some((i) => i.type === "campus-mail-status"), true);

    // Workspace toggle while plugin disabled also preserves the disabled plugin ID
    const wsAfterToggle = togglePersistedWorkspaceModule(savedWorkspaceIds, "homework");
    assert.equal(wsAfterToggle?.includes("campus-mail-status"), true);

    // 3. Re-enable plugin -> card reappears immediately at its original (6, 2) position!
    syncPluginsToDashboardRegistry([makeExternalPluginSummary(true)]);
    const afterReenable = partitionGridLayout(afterEdit);
    const restoredCard = afterReenable.visible.find((i) => i.type === "campus-mail-status");
    assert.ok(restoredCard);
    assert.equal(restoredCard.x, 6);
    assert.equal(restoredCard.y, 2);
    assert.equal(
      resolveEnabledWorkspaceModuleIds(wsAfterToggle!).includes("campus-mail-status"),
      true
    );
  } finally {
    syncPluginsToDashboardRegistry([]);
    unsub();
  }
});
