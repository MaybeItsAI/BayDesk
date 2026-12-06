import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import AdmZip from "adm-zip";

import { parseNoticeModelResponse } from "../src/main/aiEngine.ts";
import { createBackupPayload, parseBackupPayload } from "../src/main/backup.ts";
import { extractLocalFileContext } from "../src/main/fileParser.ts";
import { generateIcsContent } from "../src/main/icsExporter.ts";
import {
  buildReminderKey,
  computeReminderPlan,
} from "../src/main/reminderCalc.ts";
import { parseIcsContent, parseTextSchedule } from "../src/main/scheduleParser.ts";
import { BayDeskStore, type SecretCipher } from "../src/main/store.ts";
import { matchExistingTask } from "../src/main/taskMatcher.ts";
import {
  checkLatestGithubRelease,
  compareSemver,
  isTrustedReleaseDownloadUrl,
  selectReleaseAsset,
} from "../src/main/updateChecker.ts";
import {
  buildDailyWorkload,
  buildTimelineBuckets,
} from "../src/renderer/src/lib/timeline.ts";
import type { TaskItem } from "../src/shared/types.ts";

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
    courseOrOrg: "计算机系统基础",
    dueDatetime: "2026-12-05 23:59",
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

test("reminderCalc triggers due reminders within grace window, avoids duplicates, and computes tray tooltip", () => {
  const nowMs = new Date(2026, 11, 5, 22, 0).getTime();
  const tasks: TaskItem[] = [
    makeTask("due-in-2h", {
      title: "Lab3 提交",
      dueDatetime: "2026-12-05 23:55",
      remindBeforeMinutes: [120, 30],
    }),
    makeTask("already-reminded", {
      title: "已提醒任务",
      dueDatetime: "2026-12-05 23:55",
      remindBeforeMinutes: [120],
      remindedAt: [buildReminderKey("2026-12-05 23:55", 120)],
    }),
    makeTask("overdue", {
      title: "逾期作业",
      dueDatetime: "2026-12-04 20:00",
    }),
  ];

  const plan = computeReminderPlan(tasks, [1440, 120, 30], nowMs);
  assert.equal(plan.dueNow.length, 1);
  assert.equal(plan.dueNow[0].task.id, "due-in-2h");
  assert.equal(plan.dueNow[0].minutesBefore, 120);
  assert.ok(plan.nextTriggerDelayMs !== null && plan.nextTriggerDelayMs > 0);
  assert.match(plan.trayTooltip, /1 项已逾期/);
  assert.match(plan.trayTooltip, /今日到期 2 项/);
});

test("parseNoticeModelResponse handles multi-item JSON arrays and single objects with anti-hallucination validation", () => {
  const multiJson = JSON.stringify({
    items: [
      {
        intent: "ddl",
        tags: ["作业", "非法自创标签"],
        title: "Lab3 实验报告",
        course_or_org: "计算机系统基础",
        time_quote: "12月5日23:59",
        due_datetime: "2026-12-05 23:59",
        location_or_link: null,
        confidence: 0.94,
        needs_review: false,
        missing_fields: [],
        reason: "原文给出明确时间",
      },
      {
        intent: "event",
        tags: ["讲座"],
        title: "AI 前沿讲座",
        course_or_org: "信息学院",
        time_quote: "12月6日14:00",
        due_datetime: "2026-12-06 14:00",
        start_datetime: "2026-12-06 14:00",
        end_datetime: "2026-12-06 16:00",
        location_or_link: "学术报告厅",
        confidence: 0.91,
        needs_review: false,
        missing_fields: [],
        reason: "明确讲座时间段",
      },
    ],
  });

  const res = parseNoticeModelResponse(
    multiJson,
    "Lab3 实验报告12月5日23:59前提交；AI 前沿讲座12月6日14:00-16:00在学术报告厅举行",
    "2026-12-01",
    ["作业", "讲座"]
  );
  assert.equal(res.items.length, 2);
  assert.deepEqual(res.items[0].parsed.tags, ["作业"]);
  assert.equal(res.items[1].parsed.end_datetime, "2026-12-06 16:00");
});

test("matchExistingTask detects rescheduled and duplicate tasks accurately", () => {
  const existing = [
    makeTask("t1", {
      title: "Lab3 流水线实验报告",
      courseOrOrg: "计算机系统基础",
      dueDatetime: "2026-12-05 23:59",
    }),
    makeTask("t2", {
      title: "已完成旧实验",
      courseOrOrg: "计算机系统基础",
      status: "completed",
    }),
  ];

  const rescheduled = matchExistingTask(
    {
      title: "Lab3 流水线实验报告提交",
      courseOrOrg: "计算机系统基础",
      dueDatetime: "2026-12-08 23:59",
    },
    existing
  );
  assert.ok(rescheduled);
  assert.equal(rescheduled.taskId, "t1");
  assert.equal(rescheduled.isDateChanged, true);

  const unrelated = matchExistingTask(
    {
      title: "体育体测报名",
      courseOrOrg: "体育部",
      dueDatetime: "2026-12-09 18:00",
    },
    existing
  );
  assert.equal(unrelated, undefined);
});

test("fileParser extracts .xlsx sharedStrings and .ipynb notebook cells with zero new deps", async () => {
  const sandbox = mkdtempSync(join(tmpdir(), "baydesk-ext-"));
  try {
    const xlsxPath = join(sandbox, "grades.xlsx");
    const zip = new AdmZip();
    zip.addFile(
      "xl/sharedStrings.xml",
      Buffer.from(
        '<sst><si><t>线性代数期末成绩统计</t></si><si><t>特征值与矩阵分解</t></si></sst>',
        "utf-8"
      )
    );
    zip.writeZip(xlsxPath);

    const xlsxCtx = await extractLocalFileContext(xlsxPath);
    assert.match(xlsxCtx.snippet, /线性代数期末成绩统计/);
    assert.match(xlsxCtx.extractorNote, /\.xlsx/);

    const ipynbPath = join(sandbox, "lab4.ipynb");
    writeFileSync(
      ipynbPath,
      JSON.stringify({
        cells: [
          { cell_type: "markdown", source: ["# Deep Learning Lab 4\n", "CNN Classifier"] },
          { cell_type: "code", source: ["import torch\n", "print('ok')"] },
        ],
      }),
      "utf-8"
    );
    const nbCtx = await extractLocalFileContext(ipynbPath);
    assert.match(nbCtx.snippet, /Deep Learning Lab 4/);
    assert.match(nbCtx.snippet, /import torch/);
  } finally {
    rmSync(sandbox, { recursive: true, force: true });
  }
});

test("scheduleParser parses recurring ICS timetable, one-off events, and pasted text schedule", () => {
  const ics = [
    "BEGIN:VCALENDAR",
    "BEGIN:VEVENT",
    "SUMMARY:高等数学",
    "DTSTART;TZID=Asia/Shanghai:20260907T080000",
    "DTEND;TZID=Asia/Shanghai:20260907T094000",
    "RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=16",
    "LOCATION:教一201",
    "END:VEVENT",
    "BEGIN:VEVENT",
    "SUMMARY:[线性代数] 期中考试",
    "DTSTART;TZID=Asia/Shanghai:20261210T140000",
    "DTEND;TZID=Asia/Shanghai:20261210T160000",
    "LOCATION:主楼108",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");

  const parsedIcs = parseIcsContent(ics);
  assert.equal(parsedIcs.timetable.length, 2);
  assert.equal(parsedIcs.timetable[0].weekday, 1);
  assert.equal(parsedIcs.timetable[1].weekday, 3);
  assert.equal(parsedIcs.tasks.length, 1);
  assert.equal(parsedIcs.tasks[0].courseOrOrg, "线性代数");
  assert.equal(parsedIcs.tasks[0].endDatetime, "2026-12-10 16:00");
  assert.ok(parsedIcs.courses.includes("高等数学"));
  assert.ok(parsedIcs.courses.includes("线性代数"));

  const textParsed = parseTextSchedule(
    "周一 08:00-09:40 大学物理 教二105\n周五 14:00~15:40 计算机网络 实验楼402"
  );
  assert.equal(textParsed.timetable.length, 2);
  assert.equal(textParsed.timetable[0].course, "大学物理");
  assert.equal(textParsed.timetable[1].weekday, 5);
});

test("ICS exporter respects explicit startDatetime/endDatetime range", () => {
  const task = makeTask("range-1", {
    title: "期末答辩",
    dueDatetime: "2026-12-10 14:00",
    startDatetime: "2026-12-10 14:00",
    endDatetime: "2026-12-10 16:30",
  });
  const ics = generateIcsContent([task]);
  assert.match(ics, /DTSTART;TZID=Asia\/Shanghai:20261210T140000/);
  assert.match(ics, /DTEND;TZID=Asia\/Shanghai:20261210T163000/);
});

test("backup never exports API key and round-trips user tasks and courses", () => {
  const dir = mkdtempSync(join(tmpdir(), "baydesk-backup-"));
  try {
    const store = new BayDeskStore(dir, NOOP_CIPHER, "1.0.0");
    store.updateAiSettings({ apiKey: "sk-secret-do-not-export-1234567890" });
    store.updateCourses(["线性代数"]);
    store.addTask(makeTask("t-b1"));

    const backupDefault = createBackupPayload(store.getSnapshot());
    const jsonStr = JSON.stringify(backupDefault);
    assert.equal(jsonStr.includes("sk-secret-do-not-export"), false);

    const restoredData = parseBackupPayload(jsonStr);
    assert.equal(restoredData.tasks.length, 1);
    assert.deepEqual(restoredData.courses, ["线性代数"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("timeline helpers partition buckets and compute 14-day workload intensity", () => {
  const nowMs = new Date(2026, 11, 2, 10, 0).getTime();
  const tasks = [
    makeTask("overdue", { dueDatetime: "2026-12-01 23:59" }),
    makeTask("today1", { dueDatetime: "2026-12-02 18:00" }),
    makeTask("today2", { dueDatetime: "2026-12-02 23:59" }),
    makeTask("thisWeek", { dueDatetime: "2026-12-05 20:00" }),
    makeTask("nextWeek", { dueDatetime: "2026-12-09 20:00" }),
    makeTask("later", { dueDatetime: "2026-12-20 20:00" }),
    makeTask("unscheduled", { dueDatetime: null }),
  ];

  const buckets = buildTimelineBuckets(tasks, nowMs);
  assert.deepEqual(
    buckets.map((b) => b.id),
    ["overdue", "today", "this_week", "next_week", "later", "unscheduled"]
  );
  assert.equal(buckets.find((b) => b.id === "today")?.tasks.length, 2);

  const load = buildDailyWorkload(tasks, nowMs, 14);
  assert.equal(load.length, 14);
  assert.equal(load[0].isToday, true);
  assert.equal(load[0].count, 2);
  assert.equal(load[0].intensity, 2);
});

test("compareSemver accurately compares semantic version strings", () => {
  assert.equal(compareSemver("0.1.0", "0.2.0"), -1);
  assert.equal(compareSemver("v0.4.0", "0.4.0"), 0);
  assert.equal(compareSemver("1.0.0", "0.9.9"), 1);
  assert.equal(compareSemver("0.2.1", "0.2.10"), -1);
});

test("updateChecker selects platform assets accurately and validates trusted GitHub URLs", async () => {
  const assets = [
    {
      name: "BayDesk-1.1.0-win-x64-nsis.exe",
      browser_download_url:
        "https://github.com/MaybeItsAI/BayDesk/releases/download/v1.1.0/BayDesk-1.1.0-win-x64-nsis.exe",
      size: 85_000_000,
    },
    {
      name: "BayDesk-1.1.0-win-x64-portable.exe",
      browser_download_url:
        "https://github.com/MaybeItsAI/BayDesk/releases/download/v1.1.0/BayDesk-1.1.0-win-x64-portable.exe",
      size: 84_000_000,
    },
    {
      name: "BayDesk-1.1.0-mac-arm64.dmg",
      browser_download_url:
        "https://github.com/MaybeItsAI/BayDesk/releases/download/v1.1.0/BayDesk-1.1.0-mac-arm64.dmg",
      size: 92_000_000,
    },
    {
      name: "BayDesk-1.1.0-linux-x64.AppImage",
      browser_download_url:
        "https://github.com/MaybeItsAI/BayDesk/releases/download/v1.1.0/BayDesk-1.1.0-linux-x64.AppImage",
      size: 95_000_000,
    },
  ];

  const winNsis = selectReleaseAsset(assets, "win32", "x64", false);
  assert.equal(winNsis.asset?.name, "BayDesk-1.1.0-win-x64-nsis.exe");
  assert.equal(winNsis.canAutoInstall, true);

  const winPortable = selectReleaseAsset(assets, "win32", "x64", true);
  assert.equal(winPortable.asset?.name, "BayDesk-1.1.0-win-x64-portable.exe");
  assert.equal(winPortable.canAutoInstall, false);

  const macArm = selectReleaseAsset(assets, "darwin", "arm64", false);
  assert.equal(macArm.asset?.name, "BayDesk-1.1.0-mac-arm64.dmg");
  assert.equal(macArm.canAutoInstall, false);

  const linuxPkg = selectReleaseAsset(assets, "linux", "x64", false);
  assert.equal(linuxPkg.asset?.name, "BayDesk-1.1.0-linux-x64.AppImage");
  assert.equal(linuxPkg.canAutoInstall, false);

  assert.equal(
    isTrustedReleaseDownloadUrl(
      "https://github.com/MaybeItsAI/BayDesk/releases/download/v1.1.0/BayDesk-1.1.0-win-x64-nsis.exe"
    ),
    true
  );
  assert.equal(
    isTrustedReleaseDownloadUrl("https://evil.example.com/BayDesk-1.1.0.exe"),
    false
  );

  const mockFetch = (async () =>
    new Response(
      JSON.stringify({
        tag_name: "v1.1.0",
        html_url: "https://github.com/MaybeItsAI/BayDesk/releases/tag/v1.1.0",
        published_at: "2026-12-10T08:00:00Z",
        body: "修复若干问题",
        assets,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    )) as unknown as typeof fetch;

  const res = await checkLatestGithubRelease("1.0.0", "MaybeItsAI/BayDesk", {
    platform: "win32",
    arch: "x64",
    isPortable: false,
    fetchFn: mockFetch,
  });
  assert.equal(res.ok, true);
  assert.equal(res.hasUpdate, true);
  assert.equal(res.latestVersion, "1.1.0");
  assert.equal(res.asset?.name, "BayDesk-1.1.0-win-x64-nsis.exe");
  assert.equal(res.canAutoInstall, true);
});

test("BayDeskStore defaults autoCheckUpdates to true and persists updates", () => {
  const dir = mkdtempSync(join(tmpdir(), "baydesk-update-pref-"));
  const cipher: SecretCipher = {
    isAvailable: () => false,
    encrypt: (v) => v,
    decrypt: (v) => v,
  };
  try {
    const store = new BayDeskStore(dir, cipher, "1.0.0");
    assert.equal(store.getSnapshot().settings.autoCheckUpdates, true);
    store.setAutoCheckUpdates(false);
    assert.equal(store.getSnapshot().settings.autoCheckUpdates, false);

    const reloaded = new BayDeskStore(dir, cipher, "1.0.0");
    assert.equal(reloaded.getSnapshot().settings.autoCheckUpdates, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
