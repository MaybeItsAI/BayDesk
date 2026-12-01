import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createBackupPayload, parseBackupPayload } from "../src/main/backup.ts";
import { BayDeskStore, type SecretCipher } from "../src/main/store.ts";
import {
  applyDashboardPreset,
  DEFAULT_DASHBOARD_WIDGETS,
  moveDashboardWidget,
  normalizeDashboardWidgets,
  normalizeDefaultNav,
  reorderDashboardWidgets,
  resizeDashboardWidget,
  resolveWidgetSize,
  toggleDashboardWidget,
  togglePinDashboardWidget,
} from "../src/renderer/src/lib/dashboardWidgets.ts";
import {
  computeGridMetrics,
  computeResizedRect,
  createDefaultGridLayout,
  createGridWidgetInstance,
  findOpenSlot,
  getFreeWidgetSpec,
  normalizeGridLayout,
  pixelsToGridPos,
  projectLayoutToCols,
  rectsOverlap,
  resolveCollisions,
  type GridWidgetItem,
} from "../src/renderer/src/lib/gridLayout.ts";

const NOOP_CIPHER: SecretCipher = {
  isAvailable: () => false,
  encrypt: (v) => v,
  decrypt: (v) => v,
};

test("normalizeDashboardWidgets preserves valid custom layout, strips invalid IDs, and appends new widgets", () => {
  const normalized = normalizeDashboardWidgets([
    { id: "course_spotlight", enabled: true, size: "lg" },
    { id: "scratchpad", enabled: false },
    { id: "unknown_widget", enabled: true },
    { id: "scratchpad", enabled: true }, // duplicate should be ignored
    { id: "tasks", enabled: true, size: "md", pinned: true },
  ]);

  assert.equal(normalized.length, DEFAULT_DASHBOARD_WIDGETS.length);
  assert.deepEqual(normalized[0], {
    id: "course_spotlight",
    enabled: true,
    size: "lg",
  });
  assert.deepEqual(normalized[1], { id: "scratchpad", enabled: false });
  assert.deepEqual(normalized[2], {
    id: "tasks",
    enabled: true,
    size: "md",
    pinned: true,
  });
  assert.equal(
    normalized.some((w) => w.id === "files_hub" && w.enabled === true),
    true
  );
  assert.equal(
    normalized.some((w) => w.id === "schedule_matrix" && w.enabled === true),
    true
  );
});

test("normalizeDashboardWidgets smoothly migrates legacy 6-widget layout to three-tier defaults", () => {
  const migrated = normalizeDashboardWidgets([
    { id: "workload", enabled: true },
    { id: "tasks", enabled: true },
    { id: "files_hub", enabled: false },
    { id: "scratchpad", enabled: true },
  ]);

  assert.equal(migrated.length, DEFAULT_DASHBOARD_WIDGETS.length);
  assert.equal(migrated[0].id, "course_spotlight");
  assert.equal(migrated[0].enabled, true);
  assert.equal(
    migrated.find((w) => w.id === "files_hub")?.enabled,
    false
  );
});

test("toggleDashboardWidget prevents disabling the last enabled widget", () => {
  let state = DEFAULT_DASHBOARD_WIDGETS.map((w) => ({
    ...w,
    enabled: w.id === "tasks",
  }));

  state = toggleDashboardWidget(state, "tasks");
  assert.equal(state.find((w) => w.id === "tasks")?.enabled, true);

  state = toggleDashboardWidget(state, "files_hub");
  assert.equal(state.find((w) => w.id === "files_hub")?.enabled, true);

  state = toggleDashboardWidget(state, "tasks");
  assert.equal(state.find((w) => w.id === "tasks")?.enabled, false);
});

test("moveDashboardWidget, reorderDashboardWidgets, resizeDashboardWidget, pin, and presets work deterministically", () => {
  const initial = DEFAULT_DASHBOARD_WIDGETS.map((w) => ({ ...w }));

  // Move widget up one position
  const movedUp = moveDashboardWidget(initial, "tasks", -1);
  assert.equal(
    movedUp.findIndex((w) => w.id === "tasks"),
    initial.findIndex((w) => w.id === "tasks") - 1
  );

  // Drag-and-drop reorder to front
  const reordered = reorderDashboardWidgets(initial, "schedule_matrix", "course_spotlight");
  assert.equal(reordered[0].id, "schedule_matrix");
  assert.equal(reordered[1].id, "course_spotlight");

  // Resize within allowed sizes & reject disallowed size
  const resized = resizeDashboardWidget(initial, "tasks", "lg");
  assert.equal(resolveWidgetSize(resized.find((w) => w.id === "tasks")!), "lg");
  const rejected = resizeDashboardWidget(initial, "schedule_matrix", "sm");
  assert.equal(resolveWidgetSize(rejected.find((w) => w.id === "schedule_matrix")!), "xl");

  // Pin toggle
  const pinned = togglePinDashboardWidget(initial, "tasks");
  assert.equal(pinned.find((w) => w.id === "tasks")?.pinned, true);
  const unpinned = togglePinDashboardWidget(pinned, "tasks");
  assert.equal(unpinned.find((w) => w.id === "tasks")?.pinned, undefined);

  // Presets
  const minimal = applyDashboardPreset("minimal_three_tier");
  assert.equal(minimal.filter((w) => w.enabled).length, 6);
  assert.equal(minimal.find((w) => w.id === "files_hub")?.enabled, false);
});

test("normalizeDefaultNav migrates legacy timeline/calendar preferences to schedule", () => {
  assert.equal(normalizeDefaultNav("timeline"), "schedule");
  assert.equal(normalizeDefaultNav("calendar"), "schedule");
  assert.equal(normalizeDefaultNav("courses"), "courses");
  assert.equal(normalizeDefaultNav("files"), "files");
  assert.equal(normalizeDefaultNav("invalid"), "overview");
});

test("2D freeform grid engine preserves whitespace, resolves collisions without overlap, and supports multi-instance", () => {
  const layout: GridWidgetItem[] = [
    { instanceId: "c1", type: "course", x: 0, y: 0, w: 3, h: 2, config: { course: "线性代数" } },
    { instanceId: "c2", type: "course", x: 6, y: 0, w: 3, h: 2, config: { course: "数据结构" } }, // intentional whitespace x=3..5
    { instanceId: "todo", type: "todo", x: 0, y: 4, w: 4, h: 3 }, // intentional whitespace y=2..3
  ];

  // Whitespace preserved through normalization
  const normalized = normalizeGridLayout(layout);
  assert.equal(normalized.find((i) => i.instanceId === "c2")?.x, 6);
  assert.equal(normalized.find((i) => i.instanceId === "todo")?.y, 4);

  // Moving c1 onto c2 swaps cleanly without compacting todo upward
  const swapped = resolveCollisions(normalized, "c1", { x: 6, y: 0, w: 3, h: 2 });
  assert.equal(swapped.find((i) => i.instanceId === "c1")?.x, 6);
  assert.equal(swapped.find((i) => i.instanceId === "c2")?.x, 0);
  assert.equal(swapped.find((i) => i.instanceId === "todo")?.y, 4);

  // Pushing into a differently sized widget leaves zero pairwise overlaps and never jumps upward
  const pushed = resolveCollisions(normalized, "c1", { x: 1, y: 4, w: 3, h: 2 });
  for (let i = 0; i < pushed.length; i++) {
    for (let j = i + 1; j < pushed.length; j++) {
      assert.equal(rectsOverlap(pushed[i], pushed[j]), false);
    }
  }
  assert.ok((pushed.find((i) => i.instanceId === "todo")?.y ?? 0) >= 4);

  // Hysteresis dead-zone prevents twitchy flipping near cell midpoints
  const metrics = computeGridMetrics(1200, 12);
  const stayed = pixelsToGridPos(metrics.stepX * 1.55, 0, 3, metrics, { x: 1, y: 0 });
  assert.equal(stayed.x, 1);
  const crossed = pixelsToGridPos(metrics.stepX * 1.7, 0, 3, metrics, { x: 1, y: 0 });
  assert.equal(crossed.x, 2);

  // Edge resize clamps strictly within spec bounds
  const todoSpec = getFreeWidgetSpec("todo");
  const shrunk = computeResizedRect({ x: 0, y: 4, w: 4, h: 3 }, "e", -5, 0, todoSpec);
  assert.equal(shrunk.w, todoSpec.minW);
  const stretchedWest = computeResizedRect({ x: 3, y: 4, w: 4, h: 3 }, "w", -2, 0, todoSpec);
  assert.equal(stretchedWest.x, 1);
  assert.equal(stretchedWest.w, 6);

  // Multi-instance course creation + open slot search
  const added = createGridWidgetInstance("course", normalized, undefined, { course: "机器学习" });
  assert.equal(added.type, "course");
  assert.equal(normalized.some((it) => rectsOverlap(it, added)), false);

  // Default layout is overlap-free & narrow projection is overlap-free
  const defaults = createDefaultGridLayout();
  for (let i = 0; i < defaults.length; i++) {
    for (let j = i + 1; j < defaults.length; j++) {
      assert.equal(rectsOverlap(defaults[i], defaults[j]), false);
    }
  }
  const narrow = projectLayoutToCols(defaults, 6);
  for (let i = 0; i < narrow.length; i++) {
    for (let j = i + 1; j < narrow.length; j++) {
      assert.equal(rectsOverlap(narrow[i], narrow[j]), false);
    }
  }
  assert.ok(findOpenSlot(defaults, 3, 2).y >= 0);
});

test("BayDeskStore persists scratchpad notes with pin-first ordering and backup round-trip", () => {
  const dir = mkdtempSync(join(tmpdir(), "baydesk-notes-store-"));
  try {
    const store = new BayDeskStore(dir, NOOP_CIPHER, "0.5.0");
    store.upsertNote({
      id: "n1",
      title: "普通笔记",
      content: "明天记得带实验指导书",
      course: "计算机系统基础",
      pinned: false,
      updatedAt: "2026-12-01T12:00:00.000Z",
    });
    store.upsertNote({
      id: "n2",
      title: "置顶笔记",
      content: "周五前提交小组分工表",
      course: null,
      pinned: true,
      updatedAt: "2026-12-01T10:00:00.000Z",
    });

    const notes = store.getNotes();
    assert.deepEqual(
      notes.map((n) => n.id),
      ["n2", "n1"]
    );

    const backupJson = JSON.stringify(createBackupPayload(store.getSnapshot()));
    const restored = parseBackupPayload(backupJson);
    assert.equal(restored.notes?.length, 2);
    assert.equal(restored.notes?.[0].id, "n2");

    // Reload from disk
    const reloaded = new BayDeskStore(dir, NOOP_CIPHER, "0.5.0");
    assert.equal(reloaded.getNotes().length, 2);
    assert.equal(reloaded.deleteNote("n1"), true);
    assert.equal(reloaded.getNotes().length, 1);

    // Backward compatibility with legacy backup lacking notes field
    const legacy = parseBackupPayload(
      JSON.stringify({
        format: "baydesk-backup",
        version: 1,
        data: { tasks: [], archives: [], courses: [], eventTags: [], templates: [], timetable: [], profileFields: [] },
      })
    );
    assert.deepEqual(legacy.notes, []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
