import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createBackupPayload, parseBackupPayload } from "../src/main/backup.ts";
import { BayDeskStore, type SecretCipher } from "../src/main/store.ts";
import {
  applyCourseBindingPolicy,
  deriveCourseNames,
  isCourseTask,
  isHomeworkTask,
  isNonCourseTask,
} from "../src/shared/courseFilter.ts";
import {
  getEventLifecycle,
  resolveEventKind,
} from "../src/shared/eventModel.ts";
import {
  addMinutesToParts,
  clampDateParts,
  formatPartsToString,
  getDefaultDeadlineParts,
  getDefaultRangeParts,
  getDaysInMonth,
} from "../src/renderer/src/lib/wheelTime.ts";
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

  // Default layout is overlap-free, 6:6 equal-width flush-aligned, & narrow projection is overlap-free
  const defaults = createDefaultGridLayout();
  assert.deepEqual(
    defaults.map((w) => [w.type, w.x, w.y, w.w, w.h]),
    [
      ["hero", 0, 0, 6, 2],
      ["board", 0, 2, 6, 4],
      ["schedule", 0, 6, 6, 6],
      ["workspace", 6, 0, 6, 12],
    ]
  );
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

    // Course metadata (icon & semester) persists and round-trips through backup
    reloaded.updateCourses(["线性代数"]);
    reloaded.updateCourseMetas({
      线性代数: { icon: "sigma", semester: "2026 秋" },
    });
    const reloaded2 = new BayDeskStore(dir, NOOP_CIPHER, "0.5.0");
    assert.deepEqual(reloaded2.getSnapshot().settings.courseMetas, {
      线性代数: { icon: "sigma", semester: "2026 秋" },
    });
    const metaBackup = parseBackupPayload(
      JSON.stringify(createBackupPayload(reloaded2.getSnapshot()))
    );
    assert.deepEqual(metaBackup.courseMetas, {
      线性代数: { icon: "sigma", semester: "2026 秋" },
    });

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

test("courseFilter binds courses only to homework and enforces unconfigured course policy", () => {
  const activityTask = { intent: "event" as const, tags: ["活动"], title: "社团招新", courseOrOrg: "校学生会" };
  const activityWithCourseName = { intent: "ddl" as const, tags: ["活动"], title: "校园跑", courseOrOrg: "高等数学" };
  const lectureTask = { intent: "event" as const, tags: ["讲座"], title: "AI 前沿讲座", courseOrOrg: "计算机学院" };
  const adminTask = { intent: "admin" as const, tags: ["行政"], title: "期末评教问卷", courseOrOrg: "教务处" };
  const hwTask = { intent: "ddl" as const, tags: ["作业"], title: "红黑树实验", courseOrOrg: "数据结构" };
  const courseEventTask = { intent: "event" as const, tags: ["课程"], title: "线性代数补课", courseOrOrg: "线性代数" };

  assert.equal(isNonCourseTask(activityTask), true);
  assert.equal(isCourseTask(activityTask), false);
  assert.equal(isCourseTask(activityWithCourseName), false);
  assert.equal(isCourseTask(lectureTask), false);
  assert.equal(isCourseTask(adminTask), false);
  assert.equal(isHomeworkTask(hwTask), true);
  assert.equal(isCourseTask(hwTask), true);
  // Courses only bind to homework, NOT scheduled course events
  assert.equal(isHomeworkTask(courseEventTask), false);
  assert.equal(isCourseTask(courseEventTask), false);

  // Unconfigured course on homework defaults courseOrOrg to null and preserves suggestedCourse
  const unboundHw = applyCourseBindingPolicy(
    {
      kind: "task" as const,
      intent: "ddl" as const,
      tags: ["作业"],
      title: "红黑树实验",
      courseOrOrg: "数据结构",
      suggestedCourse: null,
    },
    []
  );
  assert.equal(unboundHw.courseOrOrg, null);
  assert.equal(unboundHw.suggestedCourse, "数据结构");

  // Configured course binds directly
  const boundHw = applyCourseBindingPolicy(
    {
      kind: "task" as const,
      intent: "ddl" as const,
      tags: ["作业"],
      title: "红黑树实验",
      courseOrOrg: "数据结构",
      suggestedCourse: null,
    },
    ["数据结构"]
  );
  assert.equal(boundHw.courseOrOrg, "数据结构");
  assert.equal(boundHw.suggestedCourse, null);

  // Non-homework survey clears courseOrOrg & suggestedCourse
  const survey = applyCourseBindingPolicy(
    {
      kind: "task" as const,
      intent: "admin" as const,
      tags: ["行政"],
      title: "教学满意度问卷",
      courseOrOrg: "教务处",
      suggestedCourse: null,
    },
    ["教务处"]
  );
  assert.equal(survey.courseOrOrg, null);
  assert.equal(survey.suggestedCourse, null);

  const derived = deriveCourseNames(
    ["高等数学"],
    [activityTask, activityWithCourseName, lectureTask, adminTask, hwTask, courseEventTask]
  );
  assert.deepEqual(derived, ["高等数学", "数据结构"]);
});

test("eventModel separates tasks (completable, overdue) from scheduled events (time-bound, auto-ended)", () => {
  const nowMs = new Date(2026, 11, 2, 15, 0, 0).getTime(); // 2026-12-02 15:00

  const baseTask = {
    id: "t1",
    intent: "ddl" as const,
    kind: "task" as const,
    tags: ["作业"],
    title: "作业一",
    courseOrOrg: "数据结构",
    dueDatetime: "2026-12-02 12:00",
    locationOrLink: null,
    confidence: 0.95,
    status: "active" as const,
    missingFields: [],
    validationWarnings: [],
    reason: "",
    rawSourceText: "",
    createdAt: "",
    updatedAt: "",
  };

  // Missed task enters overdue with overdue hours
  const overdueLc = getEventLifecycle(baseTask, nowMs);
  assert.equal(overdueLc.kind, "task");
  assert.equal(overdueLc.stage, "overdue");
  assert.equal(overdueLc.canComplete, true);
  assert.match(overdueLc.timeLabel, /已逾期 3 小时/);

  // Manually started future task enters ongoing
  const ongoingTaskLc = getEventLifecycle(
    { ...baseTask, dueDatetime: "2026-12-02 22:00", meta: { inProgress: true } },
    nowMs
  );
  assert.equal(ongoingTaskLc.stage, "ongoing");
  assert.equal(ongoingTaskLc.canComplete, true);

  // Scheduled event auto-transitions: upcoming -> ongoing -> ended ("已结束"), never completable
  const lecture = {
    ...baseTask,
    id: "e1",
    intent: "event" as const,
    kind: "event" as const,
    tags: ["讲座"],
    title: "系统讲座",
    startDatetime: "2026-12-02 14:00",
    endDatetime: "2026-12-02 16:00",
    dueDatetime: "2026-12-02 14:00",
  };
  assert.equal(resolveEventKind(lecture), "event");

  const beforeLc = getEventLifecycle(lecture, new Date(2026, 11, 2, 13, 0).getTime());
  assert.equal(beforeLc.stage, "todo");
  assert.equal(beforeLc.canComplete, false);

  const duringLc = getEventLifecycle(lecture, nowMs);
  assert.equal(duringLc.stage, "ongoing");
  assert.equal(duringLc.canComplete, false);
  assert.equal(duringLc.progressPct, 50);

  const afterLc = getEventLifecycle(lecture, new Date(2026, 11, 2, 16, 5).getTime());
  assert.equal(afterLc.stage, "ended");
  assert.equal(afterLc.timeLabel, "已结束");
  assert.equal(afterLc.canComplete, false);
});

test("wheelTime clamps leap-year dates and computes current-time defaults cleanly", () => {
  assert.equal(getDaysInMonth(2024, 2), 29);
  assert.equal(getDaysInMonth(2026, 2), 28);
  assert.deepEqual(clampDateParts(2026, 2, 31), { year: 2026, month: 2, day: 28 });

  const fakeNow = new Date(2026, 11, 2, 14, 35, 0); // 2026-12-02 14:35
  const ddl = getDefaultDeadlineParts(null, fakeNow);
  assert.equal(formatPartsToString(ddl), "2026-12-02 23:59");

  const range = getDefaultRangeParts(null, 90, fakeNow);
  assert.equal(formatPartsToString(range.start), "2026-12-02 15:00");
  assert.equal(formatPartsToString(range.end), "2026-12-02 16:30");

  const midnightCross = addMinutesToParts(
    { year: 2026, month: 12, day: 31, hour: 23, minute: 30 },
    90
  );
  assert.equal(formatPartsToString(midnightCross), "2027-01-01 01:00");
});
