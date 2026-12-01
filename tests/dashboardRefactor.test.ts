import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { extractLocalFileContext } from "../src/main/fileParser.ts";
import {
  buildDayTimeBlocks,
  formatTaskTimeDisplay,
  getTaskSourceLabel,
  groupTasksByTimeSection,
  postponeTaskDatetime,
} from "../src/renderer/src/lib/overview.ts";
import type { CourseScheduleItem, TaskItem } from "../src/shared/types.ts";

function makeTask(id: string, patch: Partial<TaskItem> = {}): TaskItem {
  return {
    id,
    intent: "ddl",
    tags: ["作业"],
    title: `任务 ${id}`,
    courseOrOrg: "线性代数",
    dueDatetime: "2026-12-02 21:00",
    locationOrLink: null,
    confidence: 0.92,
    status: "active",
    missingFields: [],
    validationWarnings: [],
    reason: "AI 解析提取",
    rawSourceText: "线性代数作业今晚21:00提交",
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...patch,
  };
}

test("groupTasksByTimeSection partitions overdue, today, next3days, and later accurately", () => {
  const nowMs = new Date(2026, 11, 2, 12, 0).getTime(); // 2026-12-02 12:00 (Wed)
  const tasks: TaskItem[] = [
    makeTask("later", { dueDatetime: "2026-12-10 23:59" }),
    makeTask("overdue", { dueDatetime: "2026-12-01 23:59" }),
    makeTask("today-late", { dueDatetime: "2026-12-02 23:59" }),
    makeTask("today-early", { dueDatetime: "2026-12-02 15:00" }),
    makeTask("day3", { dueDatetime: "2026-12-05 18:00" }),
    makeTask("unscheduled", { dueDatetime: null }),
  ];

  const sections = groupTasksByTimeSection(tasks, nowMs);
  assert.deepEqual(
    sections.map((s) => s.key),
    ["overdue", "today", "next3days", "later"]
  );
  assert.deepEqual(
    sections.map((s) => s.label),
    ["已逾期", "今天", "未来 3 天", "后续日程"]
  );
  assert.deepEqual(
    sections[1].tasks.map((t) => t.id),
    ["today-early", "today-late"]
  );
  assert.deepEqual(
    sections[2].tasks.map((t) => t.id),
    ["day3"]
  );
  assert.deepEqual(
    sections[3].tasks.map((t) => t.id),
    ["later", "unscheduled"]
  );
});

test("formatTaskTimeDisplay formats time ranges, single times, all-day, and unscheduled cleanly", () => {
  const nowMs = new Date(2026, 11, 2, 10, 0).getTime(); // 2026-12-02

  assert.deepEqual(
    formatTaskTimeDisplay(
      {
        dueDatetime: "2026-12-02 14:00",
        startDatetime: "2026-12-02 14:00",
        endDatetime: "2026-12-02 15:30",
      },
      nowMs
    ),
    { primary: "14:00-15:30", secondary: null, isRange: true }
  );

  assert.deepEqual(
    formatTaskTimeDisplay(
      {
        dueDatetime: "2026-12-04 23:59",
      },
      nowMs
    ),
    { primary: "23:59", secondary: "12/04", isRange: false }
  );

  assert.deepEqual(
    formatTaskTimeDisplay({ dueDatetime: "2026-12-05" }, nowMs),
    { primary: "全天", secondary: "12/05", isRange: false }
  );

  assert.deepEqual(
    formatTaskTimeDisplay({ dueDatetime: null }, nowMs),
    { primary: "待定", secondary: null, isRange: false }
  );
});

test("getTaskSourceLabel resolves file source, ics import, and omits generic text/manual tasks", () => {
  assert.equal(
    getTaskSourceLabel({
      sourceLabel: "课程大纲.pdf",
      reason: "AI 提取",
      rawSourceText: "syllabus",
    }),
    "源自: 课程大纲.pdf"
  );
  assert.equal(
    getTaskSourceLabel({
      reason: "导入 .ics 日历",
      rawSourceText: "",
    }),
    "源自: .ics 日历"
  );
  assert.equal(
    getTaskSourceLabel({
      reason: "手动新建",
      rawSourceText: "",
    }),
    null
  );
  assert.equal(
    getTaskSourceLabel({
      reason: "明确截稿时间",
      rawSourceText: "请今晚提交实验报告",
    }),
    null
  );
});

test("postponeTaskDatetime shifts overdue tasks to tomorrow preserving clock time and ranges", () => {
  const nowMs = new Date(2026, 11, 2, 12, 0).getTime(); // 2026-12-02

  // Overdue task shifted +1d moves to tomorrow (12-03) keeping 14:00-15:00
  const shiftedOverdue = postponeTaskDatetime(
    {
      dueDatetime: "2026-11-30 14:00",
      startDatetime: "2026-11-30 14:00",
      endDatetime: "2026-11-30 15:00",
    },
    "plus1d",
    nowMs
  );
  assert.deepEqual(shiftedOverdue, {
    dueDatetime: "2026-12-03 14:00",
    startDatetime: "2026-12-03 14:00",
    endDatetime: "2026-12-03 15:00",
  });

  // Future task shifted +7d preserves original day delta
  const shiftedFuture = postponeTaskDatetime(
    { dueDatetime: "2026-12-04 20:00" },
    "plus7d",
    nowMs
  );
  assert.equal(shiftedFuture.dueDatetime, "2026-12-11 20:00");

  // Tomorrow night preset
  const tomorrowNight = postponeTaskDatetime(
    { dueDatetime: "2026-12-02 18:00" },
    "tomorrow_night",
    nowMs
  );
  assert.equal(tomorrowNight.dueDatetime, "2026-12-03 23:59");
});

test("buildDayTimeBlocks merges weekly timetable classes and day tasks in chronological order", () => {
  const nowMs = new Date(2026, 11, 2, 11, 0).getTime(); // Wed 2026-12-02 11:00
  const timetable: CourseScheduleItem[] = [
    {
      id: "cs-1",
      course: "高等数学",
      weekday: 3, // Wed
      startTime: "08:00",
      endTime: "09:40",
      location: "教一 201",
    },
    {
      id: "cs-2",
      course: "大学物理",
      weekday: 4, // Thu -> excluded for Wed
      startTime: "10:00",
      endTime: "11:40",
    },
  ];
  const tasks: TaskItem[] = [
    makeTask("meeting", {
      title: "小组讨论",
      dueDatetime: "2026-12-02 14:00",
      startDatetime: "2026-12-02 14:00",
      endDatetime: "2026-12-02 15:00",
      locationOrLink: "产研楼 e306",
    }),
    makeTask("morning-overdue", {
      title: "早间打卡",
      dueDatetime: "2026-12-02 09:00",
    }),
    makeTask("other-day", {
      title: "明日作业",
      dueDatetime: "2026-12-03 23:59",
    }),
  ];

  const blocks = buildDayTimeBlocks(tasks, timetable, "2026-12-02", nowMs);
  assert.deepEqual(
    blocks.map((b) => [b.kind, b.timeRange, b.statusTone]),
    [
      ["course", "08:00-09:40", "course"],
      ["task", "09:00", "overdue"],
      ["task", "14:00-15:00", "urgent"],
    ]
  );
});

test("extractLocalFileContext respects custom maxChars for document notice extraction", async () => {
  const sandbox = mkdtempSync(join(tmpdir(), "baydesk-notice-doc-"));
  try {
    const filePath = join(sandbox, "syllabus.md");
    writeFileSync(filePath, "A".repeat(3500), "utf-8");

    const defaultCtx = await extractLocalFileContext(filePath);
    assert.equal(defaultCtx.snippet.length, 2000);

    const extendedCtx = await extractLocalFileContext(filePath, undefined, 5000);
    assert.equal(extendedCtx.snippet.length, 3500);
  } finally {
    rmSync(sandbox, { recursive: true, force: true });
  }
});
