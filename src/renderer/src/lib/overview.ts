import type { ArchiveRecord, TaskItem } from "../../../shared/types";

export type OverviewQuickFilter = "all" | "today" | "soon3d";
export type OverviewGroupBy = "urgency" | "course";

export interface OverviewStats {
  overdueCount: number;
  todayOrOverdueCount: number;
  within3DaysCount: number;
  pendingReviewCount: number;
  archivedThisWeekCount: number;
}

export interface CourseTaskGroup {
  course: string | null;
  label: string;
  tasks: TaskItem[];
}

const URL_IN_TEXT_RE = /https?:\/\/[^\s<>"'`\u3000\u3002\uff0c\uff1b\uff1a\uff09\u3011\u300b\u300d]+/i;
const TRAILING_PUNCT_RE = /[),.;:!?\]}>]+$/;
const DAY_MS = 24 * 60 * 60 * 1000;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function localYmd(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function parseDueTimeMs(dueDatetime: string | null): { date: string; ms: number } | null {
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
  return { date: `${y}-${mo}-${d}`, ms: dt.getTime() };
}

function getMondayStartMs(nowMs: number): number {
  const d = new Date(nowMs);
  const startOfDay = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const offsetToMon = (startOfDay.getDay() + 6) % 7;
  startOfDay.setDate(startOfDay.getDate() - offsetToMon);
  return startOfDay.getTime();
}

export function extractOpenableUrl(text: string | null | undefined): string | null {
  if (!text) return null;
  const match = text.match(URL_IN_TEXT_RE);
  if (!match) return null;
  const cleaned = match[0].replace(TRAILING_PUNCT_RE, "");
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return null;
  } catch {
    // 非合法链接片段时返回 null，避免误渲染跳转按钮
    return null;
  }
}

export function matchesQuickFilter(
  dueDatetime: string | null,
  filter: OverviewQuickFilter,
  nowMs = Date.now()
): boolean {
  if (filter === "all") return true;
  const parsed = parseDueTimeMs(dueDatetime);
  if (!parsed) return false;
  const todayStr = localYmd(new Date(nowMs));
  const diffMs = parsed.ms - nowMs;

  if (filter === "today") {
    return diffMs < 0 || parsed.date === todayStr;
  }
  return diffMs >= 0 && diffMs <= 3 * DAY_MS;
}

export function computeOverviewStats(
  tasks: readonly TaskItem[],
  archives: readonly ArchiveRecord[],
  nowMs = Date.now()
): OverviewStats {
  const todayStr = localYmd(new Date(nowMs));
  const weekStartMs = getMondayStartMs(nowMs);

  let overdueCount = 0;
  let todayOrOverdueCount = 0;
  let within3DaysCount = 0;
  let pendingReviewTasks = 0;

  for (const task of tasks) {
    if (task.status === "needs_review") {
      pendingReviewTasks += 1;
      continue;
    }
    if (task.status === "completed") continue;

    const parsed = parseDueTimeMs(task.dueDatetime);
    if (!parsed) continue;
    const diffMs = parsed.ms - nowMs;

    if (diffMs < 0) {
      overdueCount += 1;
      todayOrOverdueCount += 1;
    } else {
      if (parsed.date === todayStr) {
        todayOrOverdueCount += 1;
      }
      if (diffMs <= 3 * DAY_MS) {
        within3DaysCount += 1;
      }
    }
  }

  let pendingReviewFiles = 0;
  let archivedThisWeekCount = 0;
  for (const rec of archives) {
    if (rec.status === "needs_review") {
      pendingReviewFiles += 1;
    } else if (rec.status === "archived") {
      const ts = Date.parse(rec.createdAt);
      if (!Number.isNaN(ts) && ts >= weekStartMs) {
        archivedThisWeekCount += 1;
      }
    }
  }

  return {
    overdueCount,
    todayOrOverdueCount,
    within3DaysCount,
    pendingReviewCount: pendingReviewTasks + pendingReviewFiles,
    archivedThisWeekCount,
  };
}

export function groupTasksByCourse(
  tasks: readonly TaskItem[],
  courses: readonly string[]
): CourseTaskGroup[] {
  const buckets = new Map<string, TaskItem[]>();
  const UNASSIGNED = "__UNASSIGNED__";

  for (const task of tasks) {
    const key = task.courseOrOrg?.trim() || UNASSIGNED;
    const list = buckets.get(key) ?? [];
    list.push(task);
    buckets.set(key, list);
  }

  const orderedKeys: string[] = [];
  for (const course of courses) {
    if (buckets.has(course)) orderedKeys.push(course);
  }
  const extraKeys = Array.from(buckets.keys())
    .filter((k) => k !== UNASSIGNED && !orderedKeys.includes(k))
    .sort((a, b) => a.localeCompare(b, "zh-CN"));
  orderedKeys.push(...extraKeys);
  if (buckets.has(UNASSIGNED)) orderedKeys.push(UNASSIGNED);

  return orderedKeys.map((key) => ({
    course: key === UNASSIGNED ? null : key,
    label: key === UNASSIGNED ? "未分类" : key,
    tasks: buckets.get(key) ?? [],
  }));
}
