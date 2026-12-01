import type { TaskItem } from "../shared/types";

export interface DueReminder {
  task: TaskItem;
  minutesBefore: number;
  reminderKey: string;
  title: string;
  body: string;
}

export interface ReminderPlan {
  dueNow: DueReminder[];
  nextTriggerDelayMs: number | null;
  trayTooltip: string;
}

const MINUTE_MS = 60_000;
const FIRE_GRACE_MS = 15 * MINUTE_MS;
const MAX_SCHEDULE_DELAY_MS = 60 * MINUTE_MS;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function localYmd(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function parseTaskDueMs(dueDatetime: string | null | undefined): number | null {
  if (!dueDatetime) return null;
  const m = dueDatetime
    .trim()
    .match(/^(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{2}):(\d{2}))?$/);
  if (!m) return null;
  const [, y, mo, d, hh, mm] = m;
  return new Date(
    Number(y),
    Number(mo) - 1,
    Number(d),
    hh ? Number(hh) : 23,
    mm ? Number(mm) : 59
  ).getTime();
}

export function buildReminderKey(dueDatetime: string, minutesBefore: number): string {
  return `${dueDatetime.trim()}#${minutesBefore}`;
}

export function formatReminderLead(minutesBefore: number): string {
  if (minutesBefore >= 1440 && minutesBefore % 1440 === 0) {
    return `距离截止还有 ${minutesBefore / 1440} 天`;
  }
  if (minutesBefore >= 60 && minutesBefore % 60 === 0) {
    return `距离截止还有 ${minutesBefore / 60} 小时`;
  }
  return `距离截止还有 ${minutesBefore} 分钟`;
}

export function buildTrayTooltip(
  tasks: readonly TaskItem[],
  nowMs = Date.now()
): string {
  const todayStr = localYmd(new Date(nowMs));
  let overdue = 0;
  let dueToday = 0;
  let needsReview = 0;

  for (const task of tasks) {
    if (task.status === "completed") continue;
    if (task.status === "needs_review") {
      needsReview += 1;
      continue;
    }
    const dueMs = parseTaskDueMs(task.dueDatetime);
    if (dueMs === null) continue;
    if (dueMs < nowMs) {
      overdue += 1;
    } else if (task.dueDatetime?.startsWith(todayStr)) {
      dueToday += 1;
    }
  }

  const parts: string[] = [];
  if (overdue > 0) parts.push(`${overdue} 项已逾期`);
  if (dueToday > 0) parts.push(`今日到期 ${dueToday} 项`);
  if (needsReview > 0) parts.push(`待确认 ${needsReview} 项`);

  return parts.length > 0
    ? `BayDesk · ${parts.join(" · ")}`
    : "BayDesk — 校园智能效率看板";
}

export function computeReminderPlan(
  tasks: readonly TaskItem[],
  defaultRemindMinutes: readonly number[],
  nowMs = Date.now()
): ReminderPlan {
  const dueNow: DueReminder[] = [];
  let earliestFutureMs: number | null = null;

  for (const task of tasks) {
    if (task.status !== "active" || !task.dueDatetime) continue;
    const dueMs = parseTaskDueMs(task.dueDatetime);
    if (dueMs === null || dueMs <= nowMs) continue;

    const leadList =
      task.remindBeforeMinutes !== undefined
        ? task.remindBeforeMinutes
        : defaultRemindMinutes;
    if (leadList.length === 0) continue;

    const alreadySent = new Set(task.remindedAt ?? []);

    for (const minutesBefore of leadList) {
      if (!Number.isFinite(minutesBefore) || minutesBefore <= 0) continue;
      const key = buildReminderKey(task.dueDatetime, minutesBefore);
      if (alreadySent.has(key)) continue;

      const triggerMs = dueMs - minutesBefore * MINUTE_MS;
      if (triggerMs <= nowMs) {
        // Only fire reminders within grace window (avoids notification storm for old tasks)
        if (nowMs - triggerMs <= FIRE_GRACE_MS) {
          const coursePrefix = task.courseOrOrg ? `[${task.courseOrOrg}] ` : "";
          dueNow.push({
            task,
            minutesBefore,
            reminderKey: key,
            title: `${coursePrefix}${task.title}`,
            body: `${formatReminderLead(minutesBefore)}（${task.dueDatetime}）`,
          });
        }
      } else if (earliestFutureMs === null || triggerMs < earliestFutureMs) {
        earliestFutureMs = triggerMs;
      }
    }
  }

  const nextTriggerDelayMs =
    earliestFutureMs === null
      ? null
      : Math.max(1000, Math.min(earliestFutureMs - nowMs, MAX_SCHEDULE_DELAY_MS));

  return {
    dueNow,
    nextTriggerDelayMs,
    trayTooltip: buildTrayTooltip(tasks, nowMs),
  };
}
