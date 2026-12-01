import type {
  ArchiveRecord,
  CourseScheduleItem,
  TaskItem,
} from "../../../shared/types";

export type OverviewQuickFilter = "all" | "today" | "soon3d";
export type OverviewGroupBy = "urgency" | "course";
export type TimeSectionKey = "overdue" | "today" | "next3days" | "later";
export type PostponePreset = "plus1d" | "tomorrow_night" | "plus7d";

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

export interface TimeTaskSection {
  key: TimeSectionKey;
  label: string;
  tasks: TaskItem[];
}

export interface TaskTimeDisplay {
  primary: string;
  secondary: string | null;
  isRange: boolean;
}

export interface DayTimeBlock {
  id: string;
  kind: "course" | "task";
  taskId?: string;
  title: string;
  course: string | null;
  location: string | null;
  timeRange: string;
  startMinutes: number;
  endMinutes: number;
  allDay: boolean;
  done: boolean;
  statusTone: "overdue" | "urgent" | "review" | "course" | "normal";
}

const URL_IN_TEXT_RE =
  /https?:\/\/[^\s<>"'`\u3000\u3002\uff0c\uff1b\uff1a\uff09\u3011\u300b\u300d]+/i;
const TRAILING_PUNCT_RE = /[),.;:!?\]}>]+$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_TIME_RE = /^(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{2}):(\d{2}))?$/;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function localYmd(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function parseDateParts(raw: string | null | undefined): {
  date: string;
  year: number;
  month: number;
  day: number;
  time: string | null;
  hour: number;
  minute: number;
  ms: number;
} | null {
  if (!raw) return null;
  const m = raw.trim().match(DATE_TIME_RE);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hasTime = Boolean(m[4] && m[5]);
  const hour = hasTime ? Number(m[4]) : 23;
  const minute = hasTime ? Number(m[5]) : 59;
  const dt = new Date(year, month - 1, day, hour, minute);
  return {
    date: `${m[1]}-${m[2]}-${m[3]}`,
    year,
    month,
    day,
    time: hasTime ? `${m[4]}:${m[5]}` : null,
    hour,
    minute,
    ms: dt.getTime(),
  };
}

function parseClockMinutes(clock: string): number {
  const m = clock.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return 8 * 60;
  return Number(m[1]) * 60 + Number(m[2]);
}

function getMondayStartMs(nowMs: number): number {
  const d = new Date(nowMs);
  const startOfDay = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const offsetToMon = (startOfDay.getDay() + 6) % 7;
  startOfDay.setDate(startOfDay.getDate() - offsetToMon);
  return startOfDay.getTime();
}

function getCalendarDayDiff(targetYmd: string, nowMs: number): number {
  const now = new Date(nowMs);
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const m = targetYmd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return 9999;
  const targetMidnight = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
  return Math.round((targetMidnight - todayMidnight) / DAY_MS);
}

function shiftDateString(raw: string, deltaDays: number): string {
  const parsed = parseDateParts(raw);
  if (!parsed) return raw;
  const shifted = new Date(parsed.year, parsed.month - 1, parsed.day + deltaDays);
  const ymd = localYmd(shifted);
  return parsed.time ? `${ymd} ${parsed.time}` : ymd;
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
  const parsed = parseDateParts(dueDatetime);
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

    const parsed = parseDateParts(task.dueDatetime);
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

export function groupTasksByTimeSection(
  tasks: readonly TaskItem[],
  nowMs = Date.now()
): TimeTaskSection[] {
  const todayStr = localYmd(new Date(nowMs));
  const buckets: Record<TimeSectionKey, TaskItem[]> = {
    overdue: [],
    today: [],
    next3days: [],
    later: [],
  };

  for (const task of tasks) {
    const parsed = parseDateParts(task.dueDatetime);
    if (!parsed) {
      buckets.later.push(task);
      continue;
    }
    const diffMs = parsed.ms - nowMs;
    if (diffMs < 0) {
      buckets.overdue.push(task);
    } else if (parsed.date === todayStr) {
      buckets.today.push(task);
    } else {
      const dayDiff = getCalendarDayDiff(parsed.date, nowMs);
      if (dayDiff >= 1 && dayDiff <= 3) {
        buckets.next3days.push(task);
      } else {
        buckets.later.push(task);
      }
    }
  }

  const byDue = (a: TaskItem, b: TaskItem) => {
    const pa = parseDateParts(a.dueDatetime)?.ms ?? Number.MAX_SAFE_INTEGER;
    const pb = parseDateParts(b.dueDatetime)?.ms ?? Number.MAX_SAFE_INTEGER;
    return pa - pb;
  };

  const orderedDefs: Array<{ key: TimeSectionKey; label: string }> = [
    { key: "overdue", label: "已逾期" },
    { key: "today", label: "今天" },
    { key: "next3days", label: "未来 3 天" },
    { key: "later", label: "后续日程" },
  ];

  const result: TimeTaskSection[] = [];
  for (const def of orderedDefs) {
    const items = buckets[def.key];
    if (items.length === 0) continue;
    items.sort(byDue);
    result.push({ key: def.key, label: def.label, tasks: items });
  }
  return result;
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

export function formatTaskTimeDisplay(
  task: Pick<TaskItem, "dueDatetime" | "startDatetime" | "endDatetime">,
  nowMs = Date.now()
): TaskTimeDisplay {
  const todayStr = localYmd(new Date(nowMs));
  const start = parseDateParts(task.startDatetime);
  const due = parseDateParts(task.dueDatetime);
  const end = parseDateParts(task.endDatetime);
  const anchor = start ?? due;

  if (!anchor) {
    return { primary: "待定", secondary: null, isRange: false };
  }

  const secondary =
    anchor.date !== todayStr ? `${pad2(anchor.month)}/${pad2(anchor.day)}` : null;

  if (anchor.time && end?.time) {
    return {
      primary: `${anchor.time}-${end.time}`,
      secondary,
      isRange: true,
    };
  }
  if (anchor.time) {
    return {
      primary: anchor.time,
      secondary,
      isRange: false,
    };
  }
  return {
    primary: "全天",
    secondary,
    isRange: false,
  };
}

export function getTaskSourceLabel(
  task: Pick<TaskItem, "sourceLabel" | "reason" | "rawSourceText">
): string | null {
  const explicit = task.sourceLabel?.trim();
  if (explicit) return `源自: ${explicit}`;
  if (task.reason === "导入 .ics 日历") return "源自: .ics 日历";
  return null;
}

export function postponeTaskDatetime(
  task: Pick<TaskItem, "dueDatetime" | "startDatetime" | "endDatetime">,
  preset: PostponePreset,
  nowMs = Date.now()
): {
  dueDatetime: string;
  startDatetime?: string | null;
  endDatetime?: string | null;
} {
  const now = new Date(nowMs);
  const todayBase = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  if (preset === "tomorrow_night") {
    const tomorrow = new Date(
      todayBase.getFullYear(),
      todayBase.getMonth(),
      todayBase.getDate() + 1
    );
    return {
      dueDatetime: `${localYmd(tomorrow)} 23:59`,
      startDatetime: null,
      endDatetime: null,
    };
  }

  const deltaDays = preset === "plus7d" ? 7 : 1;
  const parsedDue = parseDateParts(task.dueDatetime);

  if (!parsedDue) {
    const target = new Date(
      todayBase.getFullYear(),
      todayBase.getMonth(),
      todayBase.getDate() + deltaDays
    );
    return { dueDatetime: `${localYmd(target)} 23:59` };
  }

  // If overdue, anchor shift from today so "+1 天" lands on tomorrow while keeping the original clock time
  const dayDiff = getCalendarDayDiff(parsedDue.date, nowMs);
  const effectiveDelta = dayDiff < 0 ? Math.abs(dayDiff) + deltaDays : deltaDays;

  const patch: {
    dueDatetime: string;
    startDatetime?: string | null;
    endDatetime?: string | null;
  } = {
    dueDatetime: shiftDateString(task.dueDatetime!, effectiveDelta),
  };
  if (task.startDatetime) {
    patch.startDatetime = shiftDateString(task.startDatetime, effectiveDelta);
  }
  if (task.endDatetime) {
    patch.endDatetime = shiftDateString(task.endDatetime, effectiveDelta);
  }
  return patch;
}

export function buildDayTimeBlocks(
  tasks: readonly TaskItem[],
  timetable: readonly CourseScheduleItem[],
  dateYmd: string,
  nowMs = Date.now()
): DayTimeBlock[] {
  const m = dateYmd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return [];
  const targetDate = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const isoWeekday = targetDate.getDay() === 0 ? 7 : targetDate.getDay();

  const blocks: DayTimeBlock[] = [];

  for (const item of timetable) {
    if (item.weekday !== isoWeekday) continue;
    const startMinutes = parseClockMinutes(item.startTime);
    const endMinutes = Math.max(startMinutes + 30, parseClockMinutes(item.endTime));
    blocks.push({
      id: `course-${item.id}`,
      kind: "course",
      title: item.course,
      course: item.course,
      location: item.location ?? null,
      timeRange: `${item.startTime}-${item.endTime}`,
      startMinutes,
      endMinutes,
      allDay: false,
      done: false,
      statusTone: "course",
    });
  }

  for (const task of tasks) {
    const start = parseDateParts(task.startDatetime);
    const due = parseDateParts(task.dueDatetime);
    const anchor = start ?? due;
    if (!anchor || anchor.date !== dateYmd) continue;

    const end = parseDateParts(task.endDatetime);
    const allDay = !anchor.time;
    const startMinutes = allDay ? 0 : anchor.hour * 60 + anchor.minute;
    const endMinutes =
      !allDay && end?.time
        ? Math.max(startMinutes + 20, end.hour * 60 + end.minute)
        : startMinutes + 45;
    const timeRange = allDay
      ? "全天"
      : end?.time
        ? `${anchor.time}-${end.time}`
        : anchor.time!;

    const done = task.status === "completed";
    let statusTone: DayTimeBlock["statusTone"] = "normal";
    if (task.status === "needs_review") {
      statusTone = "review";
    } else if (!done && due) {
      const diffMs = due.ms - nowMs;
      if (diffMs < 0) statusTone = "overdue";
      else if (diffMs <= DAY_MS) statusTone = "urgent";
    }

    blocks.push({
      id: `task-${task.id}`,
      kind: "task",
      taskId: task.id,
      title: task.title,
      course: task.courseOrOrg,
      location: task.locationOrLink,
      timeRange,
      startMinutes,
      endMinutes,
      allDay,
      done,
      statusTone,
    });
  }

  blocks.sort((a, b) => {
    if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
    if (a.startMinutes !== b.startMinutes) return a.startMinutes - b.startMinutes;
    if (a.kind !== b.kind) return a.kind === "course" ? -1 : 1;
    return a.title.localeCompare(b.title, "zh-CN");
  });

  return blocks;
}
