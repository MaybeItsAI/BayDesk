import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  MoreHorizontal,
  Plus,
  Upload,
} from "lucide-react";
import { getEventLifecycle, resolveEventKind } from "../../../../shared/eventModel";
import type {
  CourseScheduleItem,
  EventKind,
  EventTag,
  TaskItem,
} from "../../../../shared/types";
import {
  formatYmd,
  getMonthGridDays,
  getWeekDays,
  splitDueDatetime,
} from "../../lib/datetime";
import { getTonalSurface, type TonalSurface } from "../../lib/palette";
import { ScheduleImportModal } from "../ScheduleImportModal";

export type ScheduleMatrixMode = "3day" | "week" | "month";

interface ScheduleMatrixWidgetProps {
  tasks: TaskItem[];
  timetable: CourseScheduleItem[];
  courses: string[];
  eventTags: EventTag[];
  nowMs: number;
  selectedTaskId: string | null;
  initialMode?: ScheduleMatrixMode;
  standalone?: boolean;
  compact?: boolean;
  headerLeftExtra?: React.ReactNode;
  onSelectTask: (taskId: string) => void;
  onQuickCreateForDate: (dateYmd: string) => void;
  onNavigateToSchedule?: () => void;
  onToast: (msg: string, tone?: "success" | "warn" | "error") => void;
}

interface PositionedBlock {
  id: string;
  source: "course" | "item";
  eventKind: EventKind;
  taskId?: string;
  dateKey: string;
  title: string;
  location: string | null;
  /** Offset minutes from 05:00 (0 .. 1440) */
  startOffsetMin: number;
  endOffsetMin: number;
  timeLabel: string;
  done: boolean;
  ended: boolean;
  overdue: boolean;
  tonal: TonalSurface;
  lane: number;
  laneCount: number;
}

interface AllDayItem {
  id: string;
  taskId: string;
  dateKey: string;
  title: string;
  timeHint: string;
  done: boolean;
  ended: boolean;
  tonal: TonalSurface;
}

const WEEKDAY_SHORT = ["一", "二", "三", "四", "五", "六", "日"];
/** Full 24h mode starts at 05:00 and spans 24 hours (05:00 -> 04:00). */
export const CALENDAR_DAY_START_HOUR = 5;
const DAY_START_MIN = CALENDAR_DAY_START_HOUR * 60; // 300
const TOTAL_DAY_MIN = 24 * 60; // 1440
const HOURS_ORDER = Array.from(
  { length: 24 },
  (_, i) => (CALENDAR_DAY_START_HOUR + i) % 24
);
const MIDNIGHT_ROW_INDEX = 24 - CALENDAR_DAY_START_HOUR; // 19 -> 00:00

/** Golden Hours default window: 07:00 -> 24:00 (17h, covers morning classes through 23:59 DDLs). */
const GOLDEN_START_HOUR = 7;
const GOLDEN_START_MIN = GOLDEN_START_HOUR * 60; // 420
const GOLDEN_HOURS_COUNT = 17; // 07:00 .. 23:59
const GOLDEN_SPAN_MIN = GOLDEN_HOURS_COUNT * 60; // 1020
const GOLDEN_HOURS_ORDER = Array.from(
  { length: GOLDEN_HOURS_COUNT },
  (_, i) => GOLDEN_START_HOUR + i
);

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function parseClockMinutes(clock: string | null | undefined): number | null {
  if (!clock) return null;
  const m = clock.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

/** Maps a standard clock minute (0..1439) to an offset from 05:00 (0..1439). */
export function clockMinutesToDayOffset(clockMin: number): number {
  const normalized = ((clockMin % TOTAL_DAY_MIN) + TOTAL_DAY_MIN) % TOTAL_DAY_MIN;
  return normalized >= DAY_START_MIN
    ? normalized - DAY_START_MIN
    : normalized + (TOTAL_DAY_MIN - DAY_START_MIN);
}

function dateWithClockMs(dateKey: string, clockMin: number): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  const h = Math.floor(clockMin / 60);
  const min = clockMin % 60;
  return new Date(y, m - 1, d, h, min, 0, 0).getTime();
}

function assignOverlapLanes(
  blocks: Omit<PositionedBlock, "lane" | "laneCount">[]
): PositionedBlock[] {
  if (blocks.length === 0) return [];
  const sorted = [...blocks].sort(
    (a, b) => a.startOffsetMin - b.startOffsetMin || b.endOffsetMin - a.endOffsetMin
  );

  const clusters: Array<typeof sorted> = [];
  let current: typeof sorted = [];
  let clusterEnd = -1;

  for (const item of sorted) {
    if (current.length === 0 || item.startOffsetMin < clusterEnd) {
      current.push(item);
      clusterEnd = Math.max(clusterEnd, item.endOffsetMin);
    } else {
      clusters.push(current);
      current = [item];
      clusterEnd = item.endOffsetMin;
    }
  }
  if (current.length > 0) clusters.push(current);

  const result: PositionedBlock[] = [];
  for (const cluster of clusters) {
    const laneEnds: number[] = [];
    const placed: Array<{ item: (typeof sorted)[number]; lane: number }> = [];
    for (const item of cluster) {
      let lane = laneEnds.findIndex((end) => end <= item.startOffsetMin);
      if (lane === -1) {
        lane = laneEnds.length;
        laneEnds.push(item.endOffsetMin);
      } else {
        laneEnds[lane] = item.endOffsetMin;
      }
      placed.push({ item, lane });
    }
    const laneCount = Math.max(1, laneEnds.length);
    for (const p of placed) {
      result.push({ ...p.item, lane: p.lane, laneCount });
    }
  }
  return result;
}

export const ScheduleMatrixWidget: React.FC<ScheduleMatrixWidgetProps> = ({
  tasks,
  timetable,
  courses,
  nowMs,
  selectedTaskId,
  initialMode = "3day",
  standalone = false,
  compact = false,
  headerLeftExtra,
  onSelectTask,
  onQuickCreateForDate,
  onNavigateToSchedule,
  onToast,
}) => {
  const todayDate = useMemo(() => new Date(nowMs), [nowMs]);
  const todayKey = formatYmd(todayDate);

  const [mode, setMode] = useState<ScheduleMatrixMode>(initialMode);
  const [modeDir, setModeDir] = useState<"initial" | "next" | "prev">("initial");
  const [cursor, setCursor] = useState<Date>(() => new Date(nowMs));
  const [showTimetable, setShowTimetable] = useState(true);
  const [full24h, setFull24h] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);

  const moreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!moreOpen) return;
    const onDown = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMoreOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [moreOpen]);

  const threeDays = useMemo(
    () =>
      [0, 1, 2].map(
        (offset) =>
          new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + offset)
      ),
    [cursor]
  );

  const weekDays = useMemo(() => getWeekDays(cursor), [cursor]);

  const monthDays = useMemo(
    () => getMonthGridDays(cursor.getFullYear(), cursor.getMonth()),
    [cursor]
  );

  const visibleDays = useMemo(() => {
    if (mode === "3day") return threeDays;
    if (mode === "week") return weekDays;
    return monthDays;
  }, [mode, threeDays, weekDays, monthDays]);

  const visibleDateKeys = useMemo(() => visibleDays.map(formatYmd), [visibleDays]);
  const visibleKeySet = useMemo(() => new Set(visibleDateKeys), [visibleDateKeys]);

  const spanTotalMin = full24h ? TOTAL_DAY_MIN : GOLDEN_SPAN_MIN;
  const activeHours = full24h ? HOURS_ORDER : GOLDEN_HOURS_ORDER;

  const { timedByDate, allDayByDate, monthPillsByDate, offHoursCount } = useMemo(() => {
    const rawTimed = new Map<string, Omit<PositionedBlock, "lane" | "laneCount">[]>();
    const allDay = new Map<string, AllDayItem[]>();
    const monthPills = new Map<
      string,
      Array<{
        id: string;
        title: string;
        taskId?: string;
        time?: string;
        done: boolean;
        ended: boolean;
        tonal: TonalSurface;
      }>
    >();
    let hiddenOffHours = 0;

    const mapClockWindow = (
      sClock: number,
      eClock: number,
      minDuration = 40
    ): { startOff: number; endOff: number } | null => {
      if (full24h) {
        const sOff = clockMinutesToDayOffset(sClock);
        let eOff = clockMinutesToDayOffset(eClock);
        if (eOff <= sOff) eOff = Math.min(TOTAL_DAY_MIN, sOff + 60);
        return {
          startOff: sOff,
          endOff: Math.min(TOTAL_DAY_MIN, Math.max(sOff + minDuration, eOff)),
        };
      }
      const normEnd = eClock > sClock ? eClock : Math.min(TOTAL_DAY_MIN, sClock + 60);
      if (normEnd <= GOLDEN_START_MIN) {
        hiddenOffHours += 1;
        return null;
      }
      if (sClock < GOLDEN_START_MIN) {
        hiddenOffHours += 1;
      }
      const startOff = Math.max(0, sClock - GOLDEN_START_MIN);
      const rawEnd = Math.min(GOLDEN_SPAN_MIN, normEnd - GOLDEN_START_MIN);
      const endOff = Math.min(GOLDEN_SPAN_MIN, Math.max(startOff + minDuration, rawEnd));
      return { startOff, endOff };
    };

    const pushTimed = (
      dateKey: string,
      block: Omit<PositionedBlock, "lane" | "laneCount">
    ) => {
      const list = rawTimed.get(dateKey) ?? [];
      list.push(block);
      rawTimed.set(dateKey, list);
    };

    const pushAllDay = (dateKey: string, item: AllDayItem) => {
      const list = allDay.get(dateKey) ?? [];
      list.push(item);
      allDay.set(dateKey, list);
    };

    const pushMonthPill = (
      dateKey: string,
      pill: {
        id: string;
        title: string;
        taskId?: string;
        time?: string;
        done: boolean;
        ended: boolean;
        tonal: TonalSurface;
      }
    ) => {
      const list = monthPills.get(dateKey) ?? [];
      list.push(pill);
      monthPills.set(dateKey, list);
    };

    if (showTimetable) {
      for (const day of visibleDays) {
        const key = formatYmd(day);
        const isoWeekday = day.getDay() === 0 ? 7 : day.getDay();
        const dayClasses = timetable.filter((c) => c.weekday === isoWeekday);
        dayClasses.forEach((cls, idx) => {
          const sClock = parseClockMinutes(cls.startTime) ?? 8 * 60 + 30;
          const eClock = parseClockMinutes(cls.endTime) ?? sClock + 90;
          const tonal = getTonalSurface(cls.course, courses, idx);
          const endTimestamp = dateWithClockMs(key, eClock);
          const ended = nowMs >= endTimestamp;

          if (mode !== "month") {
            const mapped = mapClockWindow(sClock, eClock, 45);
            if (!mapped) return;
            pushTimed(key, {
              id: `course-${key}-${cls.id}`,
              source: "course",
              eventKind: "event",
              dateKey: key,
              title: cls.course,
              location: cls.location ?? null,
              startOffsetMin: mapped.startOff,
              endOffsetMin: mapped.endOff,
              timeLabel: `${cls.startTime}–${cls.endTime}`,
              done: false,
              ended,
              overdue: false,
              tonal,
            });
          } else {
            pushMonthPill(key, {
              id: `m-course-${key}-${cls.id}`,
              title: cls.course,
              time: cls.startTime,
              done: false,
              ended,
              tonal,
            });
          }
        });
      }
    }

    for (let i = 0; i < tasks.length; i++) {
      const task = tasks[i];
      const anchor = task.startDatetime ?? task.dueDatetime;
      if (!anchor) continue;
      const { date, time } = splitDueDatetime(anchor);
      if (!date || !visibleKeySet.has(date)) continue;

      const eventKind = resolveEventKind(task);
      const lifecycle = getEventLifecycle(task, nowMs);
      const tonal = getTonalSurface(task.courseOrOrg, courses, i);
      const isDone = lifecycle.stage === "completed";
      const isEnded = lifecycle.stage === "ended";
      const isOverdue = lifecycle.stage === "overdue";

      if (mode === "month") {
        pushMonthPill(date, {
          id: `m-task-${task.id}`,
          title: task.title,
          taskId: task.id,
          time: time || undefined,
          done: isDone,
          ended: isEnded,
          tonal,
        });
        continue;
      }

      const startClock = splitDueDatetime(task.startDatetime ?? null).time;
      const endClock = splitDueDatetime(task.endDatetime ?? null).time;
      const startParsed = parseClockMinutes(startClock);
      const endParsed = parseClockMinutes(endClock);
      const dueParsed = parseClockMinutes(splitDueDatetime(task.dueDatetime).time);

      if (startParsed !== null) {
        const mapped = mapClockWindow(
          startParsed,
          endParsed !== null ? endParsed : startParsed + 60,
          45
        );
        if (!mapped) continue;
        pushTimed(date, {
          id: `task-${task.id}`,
          source: "item",
          eventKind,
          taskId: task.id,
          dateKey: date,
          title: task.title,
          location: task.locationOrLink,
          startOffsetMin: mapped.startOff,
          endOffsetMin: mapped.endOff,
          timeLabel: endClock ? `${startClock}–${endClock}` : startClock || time,
          done: isDone,
          ended: isEnded,
          overdue: isOverdue,
          tonal,
        });
      } else if (dueParsed !== null) {
        const sClock = eventKind === "event" ? dueParsed : Math.max(0, dueParsed - 50);
        const eClock =
          eventKind === "event"
            ? Math.min(TOTAL_DAY_MIN, dueParsed + 60)
            : Math.min(TOTAL_DAY_MIN, Math.max(sClock + 50, dueParsed));
        const mapped = mapClockWindow(sClock, eClock, 45);
        if (!mapped) continue;
        pushTimed(date, {
          id: `task-${task.id}`,
          source: "item",
          eventKind,
          taskId: task.id,
          dateKey: date,
          title: task.title,
          location: task.locationOrLink,
          startOffsetMin: mapped.startOff,
          endOffsetMin: mapped.endOff,
          timeLabel: eventKind === "task" ? `${time} 截止` : time,
          done: isDone,
          ended: isEnded,
          overdue: isOverdue,
          tonal,
        });
      } else {
        pushAllDay(date, {
          id: `allday-${task.id}`,
          taskId: task.id,
          dateKey: date,
          title: task.title,
          timeHint: time || "全天",
          done: isDone,
          ended: isEnded,
          tonal,
        });
      }
    }

    const laidOut = new Map<string, PositionedBlock[]>();
    for (const [k, list] of rawTimed.entries()) {
      laidOut.set(k, assignOverlapLanes(list));
    }

    return {
      timedByDate: laidOut,
      allDayByDate: allDay,
      monthPillsByDate: monthPills,
      offHoursCount: hiddenOffHours,
    };
  }, [tasks, timetable, courses, showTimetable, full24h, mode, visibleDays, visibleKeySet, nowMs]);

  const nowClockMin = todayDate.getHours() * 60 + todayDate.getMinutes();
  const nowClockLabel = `${pad2(todayDate.getHours())}:${pad2(todayDate.getMinutes())}`;
  const showNowLine =
    mode !== "month" &&
    visibleKeySet.has(todayKey) &&
    (full24h || nowClockMin >= GOLDEN_START_MIN);
  const nowLineTopPct = full24h
    ? (clockMinutesToDayOffset(nowClockMin) / TOTAL_DAY_MIN) * 100
    : ((nowClockMin - GOLDEN_START_MIN) / GOLDEN_SPAN_MIN) * 100;

  const hasAnyAllDay = useMemo(() => {
    if (mode === "month") return false;
    return visibleDateKeys.some((k) => (allDayByDate.get(k)?.length ?? 0) > 0);
  }, [mode, visibleDateKeys, allDayByDate]);

  function stepCursor(delta: -1 | 1) {
    setCursor((prev) => {
      if (mode === "month") {
        return new Date(prev.getFullYear(), prev.getMonth() + delta, 1);
      }
      const days = mode === "3day" ? 3 : 7;
      return new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() + delta * days);
    });
  }

  async function handleExportIcs() {
    setMoreOpen(false);
    const res = await window.baydesk.exportIcs();
    if (res.canceled) return;
    if (res.ok) onToast(`已导出 ${res.count ?? 0} 条`, "success");
    else onToast(res.error ?? "导出失败", "warn");
  }

  const periodLabel = useMemo(() => {
    if (mode === "month") {
      return `${cursor.getFullYear()}.${pad2(cursor.getMonth() + 1)}`;
    }
    const span = mode === "3day" ? threeDays : weekDays;
    const start = span[0];
    const end = span[span.length - 1];
    return `${start.getMonth() + 1}/${start.getDate()} – ${end.getMonth() + 1}/${end.getDate()}`;
  }, [mode, cursor, threeDays, weekDays]);

  const colGridClass = mode === "3day" ? "grid-cols-3" : "grid-cols-7";

  const modeOptions: Array<{ key: ScheduleMatrixMode; label: string }> = [
    { key: "3day", label: "3日" },
    { key: "week", label: "周" },
    { key: "month", label: "月" },
  ];
  const activeModeIdx = Math.max(
    0,
    modeOptions.findIndex((o) => o.key === mode)
  );

  return (
    <div
      className={`native-widget flex flex-col ${
        standalone
          ? "h-[calc(100vh-140px)] min-h-[560px] p-6"
          : "h-full min-h-0 p-5"
      }`}
    >
      {/* Editorial Google Calendar Header */}
      <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <h3 className="shrink-0 text-[16px] font-semibold tracking-[-0.018em] text-[var(--ink-primary)]">
            日程
          </h3>
          {headerLeftExtra}

          <div
            data-widget-control="true"
            className="flex min-w-0 items-center gap-0.5 rounded-full bg-[var(--surface-tonal)] px-1 py-0.5"
          >
            <button
              type="button"
              onClick={() => stepCursor(-1)}
              aria-label="上一周期"
              className="m3-press flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-card)]/70 hover:text-[var(--ink-primary)] cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" strokeWidth={2.1} />
            </button>
            <button
              type="button"
              onClick={() => setCursor(new Date(nowMs))}
              title="回到今天"
              className="m3-press tabular-nums truncate px-1 text-[11.5px] font-semibold whitespace-nowrap text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              {periodLabel}
            </button>
            <button
              type="button"
              onClick={() => stepCursor(1)}
              aria-label="下一周期"
              className="m3-press flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-card)]/70 hover:text-[var(--ink-primary)] cursor-pointer"
            >
              <ChevronRight className="h-3.5 w-3.5" strokeWidth={2.1} />
            </button>
          </div>
        </div>

        <div data-widget-control="true" className="flex shrink-0 items-center gap-1">
          <div className="ui-segmented relative grid grid-cols-3">
            <span
              aria-hidden="true"
              style={{
                transform: `translate3d(${activeModeIdx * 100}%, 0, 0)`,
                transition: "transform 300ms var(--motion-spring-crisp)",
              }}
              className="pointer-events-none absolute top-[3px] bottom-[3px] left-[3px] w-[calc((100%-6px)/3)] rounded-full bg-[var(--surface-card)] shadow-[var(--shadow-xs)] will-change-transform"
            />
            {modeOptions.map((opt, idx) => {
              const active = mode === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => {
                    if (opt.key === mode) return;
                    setModeDir(idx >= activeModeIdx ? "next" : "prev");
                    setMode(opt.key);
                  }}
                  className={`relative z-10 h-[26px] rounded-full text-[11.5px] font-semibold transition-colors cursor-pointer ${
                    compact ? "min-w-[34px] px-2" : "min-w-[42px] px-3"
                  } ${
                    active
                      ? "text-[var(--ink-primary)]"
                      : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div ref={moreRef} className="relative">
            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              aria-label="更多"
              className="m3-icon-btn h-8 w-8"
            >
              <MoreHorizontal className="h-4 w-4" strokeWidth={2} />
            </button>

            {moreOpen && (
              <div className="ui-dialog ui-popover-enter absolute top-full right-0 z-30 mt-2 w-[176px] rounded-[var(--radius-lg)] p-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowTimetable((v) => !v);
                    setMoreOpen(false);
                  }}
                  className="flex w-full items-center justify-between rounded-[var(--radius-sm)] px-3 py-2 text-[12.5px] font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-tonal)] cursor-pointer"
                >
                  <span>显示课表</span>
                  {showTimetable && (
                    <Check className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={2.4} />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFull24h((v) => !v);
                    setMoreOpen(false);
                  }}
                  className="flex w-full items-center justify-between rounded-[var(--radius-sm)] px-3 py-2 text-[12.5px] font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-tonal)] cursor-pointer"
                >
                  <span>24h 全景时段</span>
                  {full24h && (
                    <Check className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={2.4} />
                  )}
                </button>
                <div className="my-1 h-px bg-[var(--border-subtle)]" />
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onQuickCreateForDate(formatYmd(cursor));
                  }}
                  className="flex w-full items-center gap-2.5 rounded-[var(--radius-sm)] px-3 py-2 text-[12.5px] font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-tonal)] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                  <span>新建日程</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    setImportModalOpen(true);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-[var(--radius-sm)] px-3 py-2 text-[12.5px] font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-tonal)] cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                  <span>导入课表</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportIcs}
                  className="flex w-full items-center gap-2.5 rounded-[var(--radius-sm)] px-3 py-2 text-[12.5px] font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-tonal)] cursor-pointer"
                >
                  <CalendarPlus className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                  <span>导出 .ics</span>
                </button>
                {onNavigateToSchedule && !standalone && (
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      onNavigateToSchedule();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-[var(--radius-sm)] px-3 py-2 text-[12.5px] font-semibold text-[var(--accent-ink)] hover:bg-[var(--surface-tonal)] cursor-pointer"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>日程中心</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Body: Month OR Golden-Hours / 24h Google Calendar Grid */}
      {mode === "month" ? (
        <div
          key="month"
          className={`${
            modeDir === "next"
              ? "ui-axis-next"
              : modeDir === "prev"
                ? "ui-axis-prev"
                : ""
          } flex min-h-0 flex-1 flex-col`}
        >
          <div className="mb-1.5 grid shrink-0 grid-cols-7 text-center text-[11.5px] font-semibold text-[var(--ink-muted)]">
            {WEEKDAY_SHORT.map((w) => (
              <div key={w} className="py-1">
                周{w}
              </div>
            ))}
          </div>
          <div className="grid min-h-0 flex-1 grid-cols-7 gap-1.5">
            {monthDays.map((day) => {
              const key = formatYmd(day);
              const inMonth = day.getMonth() === cursor.getMonth();
              const isToday = key === todayKey;
              const pills = monthPillsByDate.get(key) ?? [];

              return (
                <div
                  key={key}
                  onClick={() => {
                    setCursor(day);
                    setModeDir("prev");
                    setMode("3day");
                  }}
                  className={`flex min-h-0 flex-col overflow-hidden rounded-[var(--radius-md)] p-1.5 transition-colors cursor-pointer ${
                    isToday
                      ? "bg-[var(--surface-primary-container)]/65"
                      : inMonth
                        ? "bg-[var(--surface-subtle)] hover:bg-[var(--surface-tonal)]"
                        : "opacity-35"
                  }`}
                >
                  <span
                    className={`tabular-nums mb-1 inline-flex h-5.5 w-5.5 shrink-0 items-center justify-center rounded-full text-[11.5px] font-bold ${
                      isToday
                        ? "bg-[var(--accent)] text-[var(--on-accent)]"
                        : "text-[var(--ink-secondary)]"
                    }`}
                  >
                    {day.getDate()}
                  </span>
                  <div className="space-y-1 overflow-hidden">
                    {pills.slice(0, 2).map((pill) => (
                      <button
                        key={pill.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (pill.taskId) onSelectTask(pill.taskId);
                        }}
                        style={{
                          backgroundColor: pill.tonal.bg,
                          color: pill.tonal.ink,
                        }}
                        className={`block w-full truncate rounded-[var(--radius-xs)] px-1.5 py-0.5 text-left text-[11px] font-semibold cursor-pointer ${
                          pill.done
                            ? "opacity-45 line-through"
                            : pill.ended
                              ? "opacity-55"
                              : ""
                        }`}
                      >
                        {pill.title}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div
          key={mode}
          className={`${
            modeDir === "next"
              ? "ui-axis-next"
              : modeDir === "prev"
                ? "ui-axis-prev"
                : ""
          } flex min-h-0 flex-1 flex-col`}
        >
          {/* Google Calendar Stacked Day Headers */}
          <div className="flex shrink-0 border-b border-[var(--border-subtle)] pb-2">
            <div className="flex w-[46px] shrink-0 items-end justify-center pb-0.5">
              {full24h && (
                <button
                  type="button"
                  onClick={() => setFull24h(false)}
                  title="切回 07:00–24:00 黄金时段"
                  className="rounded-full bg-[var(--surface-tonal)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  24h
                </button>
              )}
            </div>
            <div className={`grid flex-1 ${colGridClass}`}>
              {visibleDays.map((day) => {
                const key = formatYmd(day);
                const isToday = key === todayKey;
                const wIdx = day.getDay() === 0 ? 6 : day.getDay() - 1;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => onQuickCreateForDate(key)}
                    className="group flex flex-col items-center justify-center gap-0.5 py-0.5 cursor-pointer"
                  >
                    <span
                      className={`text-[11px] font-semibold ${
                        isToday ? "text-[var(--accent)]" : "text-[var(--ink-muted)]"
                      }`}
                    >
                      周{WEEKDAY_SHORT[wIdx]}
                    </span>
                    <span
                      className={`tabular-nums flex h-7 w-7 items-center justify-center rounded-full text-[13px] font-bold transition-colors ${
                        isToday
                          ? "bg-[var(--accent)] text-[var(--on-accent)]"
                          : "text-[var(--ink-primary)] group-hover:bg-[var(--surface-tonal)]"
                      }`}
                    >
                      {day.getDate()}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Early-Morning Off-Hours Prompt Pill (only when Golden Hours hides early items) */}
          {!full24h && offHoursCount > 0 && (
            <button
              type="button"
              onClick={() => setFull24h(true)}
              className="m3-press mt-1.5 flex shrink-0 items-center justify-center gap-1.5 rounded-full bg-[var(--surface-secondary-container)] px-3 py-1 text-[11.5px] font-semibold text-[var(--surface-secondary-on-container)] hover:brightness-97 cursor-pointer"
            >
              <Clock className="h-3 w-3" strokeWidth={2.2} />
              <span>凌晨 00:00–07:00 有 {offHoursCount} 项安排 · 展开 24h</span>
            </button>
          )}

          {/* All-Day (Date-only tasks without clock time) */}
          {hasAnyAllDay && (
            <div className="flex shrink-0 border-b border-[var(--border-subtle)] py-1.5">
              <div className="flex w-[46px] shrink-0 items-center justify-center text-[11px] font-medium text-[var(--ink-muted)]">
                全天
              </div>
              <div className={`grid flex-1 gap-1.5 ${colGridClass}`}>
                {visibleDateKeys.map((key) => {
                  const list = allDayByDate.get(key) ?? [];
                  return (
                    <div key={key} className="space-y-1 px-0.5">
                      {list.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => onSelectTask(item.taskId)}
                          style={{
                            backgroundColor: item.tonal.bg,
                            color: item.tonal.ink,
                          }}
                          className={`flex w-full items-center justify-between gap-1 rounded-[var(--radius-sm)] px-2 py-1 text-left text-[11px] font-semibold cursor-pointer ${
                            item.done
                              ? "opacity-45 line-through"
                              : item.ended
                                ? "opacity-55"
                                : ""
                          }`}
                        >
                          <span className="truncate">{item.title}</span>
                          {item.ended && (
                            <span className="shrink-0 text-[11px] opacity-70">已结束</span>
                          )}
                        </button>
                      ))}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Responsive Time Grid — Golden Hours (07:00–24:00) or Full 24h */}
          <div data-no-drag="true" className="relative mt-1.5 flex min-h-0 flex-1">
            {/* Time Gutter */}
            <div className="relative w-[46px] shrink-0 select-none">
              {activeHours.map((hr, idx) => {
                const showLabel = idx % 2 === 0;
                if (!showLabel) return null;
                return (
                  <div
                    key={`g-${hr}`}
                    style={{ top: `${(idx / activeHours.length) * 100}%` }}
                    className="absolute inset-x-0 flex justify-center"
                  >
                    <span
                      className={`tabular-nums text-[10.5px] leading-none font-medium text-[var(--ink-muted)] ${
                        idx === 0 ? "mt-0.5" : "-mt-1.5"
                      }`}
                    >
                      {pad2(hr)}:00
                    </span>
                  </div>
                );
              })}
              {showNowLine && (
                <div
                  style={{ top: `${nowLineTopPct}%` }}
                  className="pointer-events-none absolute inset-x-0 z-30 -mt-2 flex justify-center"
                >
                  <span className="tabular-nums rounded-full bg-[var(--accent)] px-1.5 py-[1px] text-[10.5px] leading-tight font-bold text-[var(--on-accent)]">
                    {nowClockLabel}
                  </span>
                </div>
              )}
            </div>

            {/* Columns */}
            <div className={`relative grid h-full flex-1 ${colGridClass}`}>
              {/* Subtle Nighttime Wash for 00:00–05:00 in 24h mode */}
              {full24h && (
                <div
                  aria-hidden="true"
                  style={{
                    top: `${(MIDNIGHT_ROW_INDEX / 24) * 100}%`,
                    height: `${((24 - MIDNIGHT_ROW_INDEX) / 24) * 100}%`,
                  }}
                  className="pointer-events-none absolute inset-x-0 rounded-b-[var(--radius-md)] bg-[var(--surface-subtle)]/70"
                />
              )}

              {/* Light Hourly Guide Rules */}
              {activeHours.map((hr, idx) => (
                <div
                  key={`h-${hr}`}
                  style={{ top: `${(idx / activeHours.length) * 100}%` }}
                  className={`pointer-events-none absolute inset-x-0 border-t ${
                    full24h && idx === MIDNIGHT_ROW_INDEX
                      ? "border-dashed border-[var(--border-default)]"
                      : idx % 2 === 0
                        ? "border-[var(--border-subtle)]"
                        : "border-[var(--border-subtle)]/35"
                  }`}
                />
              ))}

              {/* Google Calendar Live Accent Time Line */}
              {showNowLine && (
                <div
                  style={{ top: `${nowLineTopPct}%` }}
                  className="pointer-events-none absolute inset-x-0 z-30 flex items-center"
                >
                  <span className="-ml-[3.5px] h-[7px] w-[7px] shrink-0 rounded-full bg-[var(--accent)]" />
                  <span className="h-[2px] flex-1 bg-[var(--accent)]/85" />
                </div>
              )}

              {visibleDateKeys.map((key) => {
                const isToday = key === todayKey;
                const blocks = timedByDate.get(key) ?? [];
                return (
                  <div
                    key={key}
                    onDoubleClick={() => onQuickCreateForDate(key)}
                    style={
                      isToday
                        ? { backgroundColor: "var(--schedule-today-tint)" }
                        : undefined
                    }
                    className="relative h-full border-l border-[var(--border-subtle)]/55 first:border-l-0"
                  >
                    {blocks.map((block) => {
                      const topPct = (block.startOffsetMin / spanTotalMin) * 100;
                      const durationMin = block.endOffsetMin - block.startOffsetMin;
                      const heightPct = (durationMin / spanTotalMin) * 100;
                      const widthPct = 100 / block.laneCount;
                      const leftPct = block.lane * widthPct;
                      const isSelected = Boolean(
                        block.taskId && selectedTaskId === block.taskId
                      );
                      const showSubtitle =
                        durationMin >= 65 && (standalone || mode === "3day");

                      return (
                        <button
                          key={block.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (block.source === "item" && block.taskId) {
                              onSelectTask(block.taskId);
                            } else {
                              onToast(
                                `${block.title} ${block.timeLabel}${block.location ? ` · ${block.location}` : ""}`,
                                "success"
                              );
                            }
                          }}
                          title={`${block.title} · ${block.timeLabel}${block.location ? ` · ${block.location}` : ""}${block.ended ? " (已结束)" : ""}`}
                          style={{
                            top: `${topPct}%`,
                            height: `max(24px, ${heightPct}%)`,
                            left: `calc(${leftPct}% + 3px)`,
                            width: `calc(${widthPct}% - 6px)`,
                            backgroundColor: block.overdue
                              ? "var(--tone-danger-bg)"
                              : block.tonal.bg,
                          }}
                          className={`m3-press absolute z-10 flex flex-col justify-center overflow-hidden rounded-[var(--radius-sm)] py-1 pr-2 pl-3 text-left transition-all hover:brightness-[0.97] cursor-pointer ${
                            block.done || block.ended ? "opacity-55" : ""
                          } ${isSelected ? "ring-2 ring-[var(--accent)]" : ""}`}
                        >
                          <span
                            aria-hidden="true"
                            style={{
                              backgroundColor: block.overdue
                                ? "var(--tone-danger-bar)"
                                : block.tonal.bar,
                            }}
                            className="pointer-events-none absolute top-1.5 bottom-1.5 left-1.5 w-[3px] rounded-full"
                          />
                          <div className="flex min-w-0 items-center justify-between gap-1">
                            <span
                              style={{
                                color: block.overdue
                                  ? "var(--tone-danger-ink)"
                                  : block.tonal.ink,
                              }}
                              className={`truncate text-[11.5px] leading-tight font-semibold ${
                                block.done ? "line-through" : ""
                              }`}
                            >
                              {block.title}
                            </span>
                            {block.ended && (
                              <span className="shrink-0 text-[9.5px] font-medium text-[var(--ink-muted)]">
                                结束
                              </span>
                            )}
                          </div>
                          {showSubtitle && (
                            <span
                              style={{
                                color: block.overdue
                                  ? "var(--tone-danger-ink)"
                                  : block.tonal.muted,
                              }}
                              className="tabular-nums mt-0.5 truncate text-[10px] leading-tight font-medium opacity-85"
                            >
                              {block.location ? `${block.timeLabel} · ${block.location}` : block.timeLabel}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <ScheduleImportModal
        open={importModalOpen}
        timetable={timetable}
        onClose={() => setImportModalOpen(false)}
        onToast={onToast}
      />
    </div>
  );
};
