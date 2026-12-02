import { getEventLifecycle, resolveEventKind } from "../../../shared/eventModel.ts";
import type { TaskItem } from "../../../shared/types";

export type TimelineBucketId =
  | "overdue"
  | "today"
  | "this_week"
  | "next_week"
  | "later"
  | "unscheduled";

export interface TimelineBucket {
  id: TimelineBucketId;
  label: string;
  tasks: TaskItem[];
}

export interface DailyWorkloadCell {
  dateKey: string;
  weekdayLabel: string;
  shortDate: string;
  count: number;
  isToday: boolean;
  intensity: 0 | 1 | 2 | 3;
}

const WEEKDAY_SHORT = ["日", "一", "二", "三", "四", "五", "六"];
const DAY_MS = 24 * 60 * 60 * 1000;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function toYmd(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function parseDue(dueDatetime: string | null): { dateKey: string; ms: number } | null {
  if (!dueDatetime) return null;
  const m = dueDatetime
    .trim()
    .match(/^(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{2}):(\d{2}))?$/);
  if (!m) return null;
  const [, y, mo, d, hh, mm] = m;
  const dt = new Date(
    Number(y),
    Number(mo) - 1,
    Number(d),
    hh ? Number(hh) : 23,
    mm ? Number(mm) : 59
  );
  return { dateKey: `${y}-${mo}-${d}`, ms: dt.getTime() };
}

function getMondayStart(d: Date): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const offset = (copy.getDay() + 6) % 7;
  copy.setDate(copy.getDate() - offset);
  return copy;
}

export function buildTimelineBuckets(
  tasks: readonly TaskItem[],
  nowMs = Date.now()
): TimelineBucket[] {
  const now = new Date(nowMs);
  const todayKey = toYmd(now);
  const thisMon = getMondayStart(now);
  const nextMon = new Date(thisMon.getTime() + 7 * DAY_MS);
  const followingMon = new Date(thisMon.getTime() + 14 * DAY_MS);

  const buckets: Record<TimelineBucketId, TaskItem[]> = {
    overdue: [],
    today: [],
    this_week: [],
    next_week: [],
    later: [],
    unscheduled: [],
  };

  for (const task of tasks) {
    if (task.status === "completed") continue;
    const parsed = parseDue(task.dueDatetime);
    if (!parsed) {
      buckets.unscheduled.push(task);
      continue;
    }
    const kind = resolveEventKind(task);
    if (kind === "event") {
      const lc = getEventLifecycle(task, nowMs);
      if (lc.stage === "ended") {
        if (parsed.dateKey === todayKey) buckets.today.push(task);
        continue;
      }
      if (lc.stage === "ongoing" || parsed.dateKey === todayKey) {
        buckets.today.push(task);
        continue;
      }
    }
    if (parsed.ms < nowMs) {
      buckets.overdue.push(task);
      continue;
    }
    if (parsed.dateKey === todayKey) {
      buckets.today.push(task);
      continue;
    }
    const dayStart = new Date(
      Number(parsed.dateKey.slice(0, 4)),
      Number(parsed.dateKey.slice(5, 7)) - 1,
      Number(parsed.dateKey.slice(8, 10))
    ).getTime();
    if (dayStart < nextMon.getTime()) {
      buckets.this_week.push(task);
    } else if (dayStart < followingMon.getTime()) {
      buckets.next_week.push(task);
    } else {
      buckets.later.push(task);
    }
  }

  const sortAsc = (a: TaskItem, b: TaskItem) =>
    (parseDue(a.dueDatetime)?.ms ?? Number.MAX_SAFE_INTEGER) -
    (parseDue(b.dueDatetime)?.ms ?? Number.MAX_SAFE_INTEGER);

  for (const list of Object.values(buckets)) {
    list.sort(sortAsc);
  }

  const order: Array<{ id: TimelineBucketId; label: string }> = [
    { id: "overdue", label: "已逾期" },
    { id: "today", label: "今日" },
    { id: "this_week", label: "本周剩余" },
    { id: "next_week", label: "下周" },
    { id: "later", label: "更晚" },
    { id: "unscheduled", label: "未排期" },
  ];

  return order
    .map((meta) => ({ ...meta, tasks: buckets[meta.id] }))
    .filter((b) => b.tasks.length > 0);
}

export function buildDailyWorkload(
  tasks: readonly TaskItem[],
  nowMs = Date.now(),
  days = 14
): DailyWorkloadCell[] {
  const now = new Date(nowMs);
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const counts = new Map<string, number>();

  for (const task of tasks) {
    if (task.status === "completed") continue;
    const parsed = parseDue(task.dueDatetime);
    if (!parsed) continue;
    counts.set(parsed.dateKey, (counts.get(parsed.dateKey) ?? 0) + 1);
  }

  const result: DailyWorkloadCell[] = [];
  for (let i = 0; i < days; i += 1) {
    const cur = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const dateKey = toYmd(cur);
    const count = counts.get(dateKey) ?? 0;
    const intensity: 0 | 1 | 2 | 3 =
      count === 0 ? 0 : count === 1 ? 1 : count <= 3 ? 2 : 3;

    result.push({
      dateKey,
      weekdayLabel: WEEKDAY_SHORT[cur.getDay()],
      shortDate: `${cur.getMonth() + 1}/${cur.getDate()}`,
      count,
      isToday: i === 0,
      intensity,
    });
  }
  return result;
}
