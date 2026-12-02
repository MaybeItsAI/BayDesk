import type { EventKind, TaskItem } from "./types";

const TASK_TAG_HINTS = new Set(["作业", "实验", "问卷", "DDL", "任务"]);
const EVENT_TAG_HINTS = new Set(["讲座", "课程", "活动", "会议", "组会", "考试", "答辩"]);
const TASK_TITLE_RE = /(?:作业|实验|lab|报告|论文|问卷|填报|评教|申请|提交|报名|ddl|截稿|打卡)/i;
const EVENT_TITLE_RE = /(?:讲座|seminar|上课|补课|调课|考试|测验|答辩|组会|会议|宣讲|分享会|工作坊|活动|比赛)/i;
const DATE_TIME_RE = /^(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{2}):(\d{2}))?$/;

/**
 * Resolves an item's primary classification into one of the two canonical kinds:
 * - "task": has a deadline and can be completed early (e.g. homework, survey)
 * - "event": happens at a scheduled time and ends automatically (e.g. lecture, class)
 */
export function resolveEventKind(
  item: Pick<TaskItem, "kind" | "intent" | "tags" | "title" | "startDatetime" | "endDatetime">
): EventKind {
  if (item.kind === "task" || item.kind === "event") {
    return item.kind;
  }

  const tags = Array.isArray(item.tags) ? item.tags.map((t) => t.trim()) : [];
  if (tags.some((t) => TASK_TAG_HINTS.has(t))) return "task";
  if (tags.some((t) => EVENT_TAG_HINTS.has(t))) return "event";

  if (item.intent === "event") return "event";
  if (item.intent === "ddl") return "task";

  const title = item.title ?? "";
  if (TASK_TITLE_RE.test(title)) return "task";
  if (EVENT_TITLE_RE.test(title)) return "event";

  if (item.startDatetime && item.endDatetime) return "event";
  return "task";
}

export function isTaskMarkedInProgress(task: Pick<TaskItem, "meta">): boolean {
  return Boolean(task.meta && task.meta.inProgress === true);
}

export interface ParsedDateTime {
  dateKey: string;
  hasTime: boolean;
  hour: number;
  minute: number;
  ms: number;
}

export function parseDateTimeString(raw: string | null | undefined): ParsedDateTime | null {
  if (!raw) return null;
  const m = raw.trim().match(DATE_TIME_RE);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const hasTime = Boolean(m[4] && m[5]);
  const hour = hasTime ? Number(m[4]) : 23;
  const minute = hasTime ? Number(m[5]) : 59;
  const dt = new Date(y, mo - 1, d, hour, minute, 0, 0);
  return {
    dateKey: `${m[1]}-${m[2]}-${m[3]}`,
    hasTime,
    hour,
    minute,
    ms: dt.getTime(),
  };
}

export interface TaskTimeWindow {
  startMs: number | null;
  endMs: number | null;
  dueMs: number | null;
  dateKey: string | null;
  allDay: boolean;
}

/**
 * Computes concrete timestamps for lifecycle calculations.
 * For scheduled events without an explicit end time, assumes a default 60-minute duration.
 */
export function getTaskTimeWindow(
  item: Pick<TaskItem, "kind" | "intent" | "tags" | "title" | "dueDatetime" | "startDatetime" | "endDatetime">
): TaskTimeWindow {
  const kind = resolveEventKind(item);
  const start = parseDateTimeString(item.startDatetime);
  const end = parseDateTimeString(item.endDatetime);
  const due = parseDateTimeString(item.dueDatetime);

  if (kind === "event") {
    const anchor = start ?? due;
    if (!anchor) {
      return { startMs: null, endMs: null, dueMs: null, dateKey: null, allDay: true };
    }
    if (!anchor.hasTime) {
      const dayStart = new Date(
        Number(anchor.dateKey.slice(0, 4)),
        Number(anchor.dateKey.slice(5, 7)) - 1,
        Number(anchor.dateKey.slice(8, 10)),
        0,
        0,
        0,
        0
      ).getTime();
      return {
        startMs: dayStart,
        endMs: anchor.ms,
        dueMs: anchor.ms,
        dateKey: anchor.dateKey,
        allDay: true,
      };
    }
    const startMs = anchor.ms;
    const endMs =
      end && end.ms > startMs
        ? end.ms
        : due && due.ms > startMs
          ? due.ms
          : startMs + 60 * 60 * 1000;
    return {
      startMs,
      endMs,
      dueMs: endMs,
      dateKey: anchor.dateKey,
      allDay: false,
    };
  }

  // Task type: deadline driven; optional working range if startDatetime/endDatetime present
  const dueMs = due?.ms ?? end?.ms ?? start?.ms ?? null;
  const startMs = start?.hasTime ? start.ms : null;
  const endMs =
    end?.hasTime && startMs !== null && end.ms > startMs ? end.ms : null;
  const dateKey = (due ?? start ?? end)?.dateKey ?? null;
  const allDay = due ? !due.hasTime : start ? !start.hasTime : true;
  return { startMs, endMs, dueMs, dateKey, allDay };
}

export function formatRemainingLabel(diffMs: number): string {
  const totalMin = Math.max(1, Math.ceil(diffMs / 60_000));
  if (totalMin < 60) return `剩 ${totalMin} 分钟`;
  const totalHours = Math.floor(totalMin / 60);
  const remMin = totalMin % 60;
  if (totalHours < 24) {
    return remMin > 0 && totalHours < 6
      ? `剩 ${totalHours}小时${remMin}分`
      : `剩 ${totalHours} 小时`;
  }
  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  return days < 3 && remHours > 0 ? `剩 ${days}天${remHours}小时` : `剩 ${days} 天`;
}

export function formatStartsInLabel(diffMs: number): string {
  const totalMin = Math.max(1, Math.ceil(diffMs / 60_000));
  if (totalMin < 60) return `${totalMin} 分钟后`;
  const totalHours = Math.floor(totalMin / 60);
  const remMin = totalMin % 60;
  if (totalHours < 24) {
    return remMin > 0 && totalHours < 6
      ? `${totalHours}小时${remMin}分后`
      : `${totalHours} 小时后`;
  }
  const days = Math.floor(totalHours / 24);
  return `${days} 天后`;
}

export function formatOverdueLabel(overdueMs: number): string {
  const totalMin = Math.max(1, Math.floor(overdueMs / 60_000));
  if (totalMin < 60) return `已逾期 ${totalMin} 分钟`;
  const totalHours = Math.floor(totalMin / 60);
  if (totalHours < 24) return `已逾期 ${totalHours} 小时`;
  const days = Math.floor(totalHours / 24);
  return `已逾期 ${days} 天`;
}

export type LifecycleStage = "todo" | "ongoing" | "completed" | "overdue" | "ended";

export interface EventLifecycle {
  kind: EventKind;
  stage: LifecycleStage;
  /** Compact right-aligned status / remaining time text */
  timeLabel: string;
  /** 0..100 progress for ongoing scheduled events */
  progressPct?: number;
  /** True only for task items (events cannot be manually checked off) */
  canComplete: boolean;
}

export function getEventLifecycle(task: TaskItem, nowMs = Date.now()): EventLifecycle {
  const kind = resolveEventKind(task);
  const win = getTaskTimeWindow(task);

  if (kind === "event") {
    if (win.startMs !== null && win.endMs !== null) {
      if (nowMs >= win.endMs) {
        return {
          kind,
          stage: "ended",
          timeLabel: "已结束",
          canComplete: false,
        };
      }
      if (nowMs >= win.startMs && nowMs < win.endMs) {
        const span = Math.max(1, win.endMs - win.startMs);
        const progressPct = Math.max(
          4,
          Math.min(100, Math.round(((nowMs - win.startMs) / span) * 100))
        );
        return {
          kind,
          stage: "ongoing",
          timeLabel: formatRemainingLabel(win.endMs - nowMs),
          progressPct,
          canComplete: false,
        };
      }
      return {
        kind,
        stage: "todo",
        timeLabel: formatStartsInLabel(win.startMs - nowMs),
        canComplete: false,
      };
    }

    return {
      kind,
      stage: "todo",
      timeLabel: "待定时间",
      canComplete: false,
    };
  }

  // Task lifecycle
  if (task.status === "completed") {
    return {
      kind,
      stage: "completed",
      timeLabel: "已完成",
      canComplete: true,
    };
  }

  if (win.dueMs !== null && nowMs > win.dueMs) {
    return {
      kind,
      stage: "overdue",
      timeLabel: formatOverdueLabel(nowMs - win.dueMs),
      canComplete: true,
    };
  }

  const inScheduledSlot =
    win.startMs !== null && win.endMs !== null && nowMs >= win.startMs && nowMs < win.endMs;
  if (isTaskMarkedInProgress(task) || inScheduledSlot) {
    return {
      kind,
      stage: "ongoing",
      timeLabel:
        win.dueMs !== null ? formatRemainingLabel(win.dueMs - nowMs) : "进行中",
      canComplete: true,
    };
  }

  return {
    kind,
    stage: "todo",
    timeLabel: win.dueMs !== null ? formatRemainingLabel(win.dueMs - nowMs) : "无截止时间",
    canComplete: true,
  };
}
