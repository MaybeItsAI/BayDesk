import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { BayDeskStore, type SecretCipher } from "../src/main/store.ts";
import {
  DEFAULT_MAIN_HEIGHT,
  DEFAULT_MAIN_WIDTH,
  getInitialWindowBackground,
  MIN_MAIN_HEIGHT,
  MIN_MAIN_WIDTH,
  resolveSafeWindowBounds,
} from "../src/main/windowBounds.ts";
import { getCountdownSummary } from "../src/renderer/src/lib/datetime.ts";
import {
  computeOverviewStats,
  extractOpenableUrl,
  groupTasksByCourse,
  matchesQuickFilter,
} from "../src/renderer/src/lib/overview.ts";
import type { ArchiveRecord, TaskItem } from "../src/shared/types.ts";

const NOOP_CIPHER: SecretCipher = {
  isAvailable: () => false,
  encrypt: (v) => v,
  decrypt: (v) => v,
};

function makeTask(id: string, patch: Partial<TaskItem> = {}): TaskItem {
  return {
    id,
    intent: "ddl",
    tags: ["作业"],
    title: `任务 ${id}`,
    courseOrOrg: "线性代数",
    dueDatetime: "2026-12-01 23:59",
    locationOrLink: null,
    confidence: 0.9,
    status: "active",
    missingFields: [],
    validationWarnings: [],
    reason: "test",
    rawSourceText: "test",
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...patch,
  };
}

function makeArchive(id: string, patch: Partial<ArchiveRecord> = {}): ArchiveRecord {
  return {
    id,
    originalPath: `/tmp/${id}.pdf`,
    originalName: `${id}.pdf`,
    targetPath: `/archive/${id}.pdf`,
    suggestedName: `${id}.pdf`,
    course: "线性代数",
    fileType: "Slides",
    topicSlug: "Ch1",
    confidence: 0.92,
    status: "archived",
    reason: "ok",
    snippetPreview: "",
    validationWarnings: [],
    createdAt: "2026-12-01T08:00:00.000Z",
    ...patch,
  };
}

test("getInitialWindowBackground prevents dark-mode flash on Windows/Linux and keeps macOS transparent", () => {
  assert.equal(getInitialWindowBackground("dark", false, "win32"), "#181c25");
  assert.equal(getInitialWindowBackground("light", true, "win32"), "#ffffff");
  assert.equal(getInitialWindowBackground("system", true, "linux"), "#181c25");
  assert.equal(getInitialWindowBackground("system", false, "linux"), "#ffffff");
  assert.equal(getInitialWindowBackground("dark", true, "darwin"), "#00000000");
});

test("resolveSafeWindowBounds clamps sizes and drops off-screen monitor coordinates", () => {
  const workAreas = [{ x: 0, y: 0, width: 1920, height: 1040 }];

  const fresh = resolveSafeWindowBounds(undefined, workAreas);
  assert.deepEqual(fresh, {
    width: DEFAULT_MAIN_WIDTH,
    height: DEFAULT_MAIN_HEIGHT,
    isMaximized: false,
  });

  const valid = resolveSafeWindowBounds(
    { x: 120, y: 80, width: 800, height: 500, isMaximized: true },
    workAreas
  );
  assert.deepEqual(valid, {
    x: 120,
    y: 80,
    width: MIN_MAIN_WIDTH,
    height: MIN_MAIN_HEIGHT,
    isMaximized: true,
  });

  const offscreen = resolveSafeWindowBounds(
    { x: 3200, y: 100, width: 1200, height: 760, isMaximized: false },
    workAreas
  );
  assert.equal(offscreen.x, undefined);
  assert.equal(offscreen.y, undefined);
  assert.equal(offscreen.width, 1200);
});

test("extractOpenableUrl extracts clean http(s) URLs and rejects unsafe schemes", () => {
  assert.equal(
    extractOpenableUrl("请提交至 https://canvas.gbu.edu.cn/courses/12），谢谢！"),
    "https://canvas.gbu.edu.cn/courses/12"
  );
  assert.equal(
    extractOpenableUrl("Meeting: http://example.edu/room?id=5."),
    "http://example.edu/room?id=5"
  );
  assert.equal(extractOpenableUrl("教一 305 教室"), null);
  assert.equal(extractOpenableUrl("javascript:alert(1)"), null);
  assert.equal(extractOpenableUrl("file:///C:/Windows/win.ini"), null);
});

test("computeOverviewStats and matchesQuickFilter accurately bucket tasks and weekly archives", () => {
  const nowMs = new Date(2026, 11, 2, 12, 0).getTime(); // 2026-12-02 12:00 (Wed)
  const tasks: TaskItem[] = [
    makeTask("overdue", { dueDatetime: "2026-12-01 23:59" }),
    makeTask("today", { dueDatetime: "2026-12-02 22:00" }),
    makeTask("in2days", { dueDatetime: "2026-12-04 18:00" }),
    makeTask("nextWeek", { dueDatetime: "2026-12-10 23:59" }),
    makeTask("review", { status: "needs_review", dueDatetime: null }),
    makeTask("done", { status: "completed", dueDatetime: "2026-12-02 10:00" }),
  ];
  const archives: ArchiveRecord[] = [
    makeArchive("thisWeek", { createdAt: "2026-12-01T10:00:00.000Z" }),
    makeArchive("lastWeek", { createdAt: "2026-11-25T10:00:00.000Z" }),
    makeArchive("pendingFile", { status: "needs_review" }),
  ];

  const stats = computeOverviewStats(tasks, archives, nowMs);
  assert.equal(stats.overdueCount, 1);
  assert.equal(stats.todayOrOverdueCount, 2);
  assert.equal(stats.within3DaysCount, 2); // today + in2days
  assert.equal(stats.pendingReviewCount, 2); // 1 review task + 1 review file
  assert.equal(stats.archivedThisWeekCount, 1);

  assert.equal(matchesQuickFilter("2026-12-01 23:59", "today", nowMs), true);
  assert.equal(matchesQuickFilter("2026-12-02 22:00", "today", nowMs), true);
  assert.equal(matchesQuickFilter("2026-12-04 18:00", "today", nowMs), false);
  assert.equal(matchesQuickFilter("2026-12-04 18:00", "soon3d", nowMs), true);
  assert.equal(matchesQuickFilter("2026-12-10 23:59", "soon3d", nowMs), false);
});

test("groupTasksByCourse preserves configured course order and places unassigned last", () => {
  const tasks = [
    makeTask("1", { courseOrOrg: null }),
    makeTask("2", { courseOrOrg: "物理实验" }),
    makeTask("3", { courseOrOrg: "线性代数" }),
    makeTask("4", { courseOrOrg: "临时讲座" }),
  ];
  const groups = groupTasksByCourse(tasks, ["线性代数", "物理实验"]);
  assert.deepEqual(
    groups.map((g) => g.label),
    ["线性代数", "物理实验", "临时讲座", "未分类"]
  );
});

test("getCountdownSummary reacts deterministically to explicit nowMs ticks", () => {
  const t1 = new Date(2026, 11, 1, 21, 0).getTime();
  const t2 = new Date(2026, 11, 2, 1, 0).getTime();
  const beforeDue = getCountdownSummary("2026-12-01 23:59", t1);
  const afterDue = getCountdownSummary("2026-12-01 23:59", t2);
  assert.equal(beforeDue.urgency, "urgent");
  assert.equal(afterDue.urgency, "overdue");
});

test("BayDeskStore persists theme, windowBounds, appVersion, and clears completed tasks cleanly", () => {
  const dir = mkdtempSync(join(tmpdir(), "baydesk-ui-store-"));
  try {
    const store = new BayDeskStore(dir, NOOP_CIPHER, "0.2.0");
    store.updateThemePreference("dark");
    store.updateWindowBounds({ x: 50, y: 60, width: 1280, height: 800, isMaximized: false });
    store.addTask(makeTask("a", { status: "active" }));
    store.addTask(makeTask("b", { status: "completed" }));
    store.addTask(makeTask("c", { status: "completed" }));

    const removed = store.clearCompletedTasks();
    assert.equal(removed, 2);
    assert.equal(store.getTasks().length, 1);

    const reloaded = new BayDeskStore(dir, NOOP_CIPHER, "0.2.0");
    assert.equal(reloaded.getThemePreference(), "dark");
    assert.deepEqual(reloaded.getWindowBounds(), {
      x: 50,
      y: 60,
      width: 1280,
      height: 800,
      isMaximized: false,
    });
    assert.equal(reloaded.getSnapshot().settings.appVersion, "0.2.0");
    assert.equal(reloaded.getTasks().length, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
