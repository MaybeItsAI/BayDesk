import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  MoreHorizontal,
  Plus,
  Upload,
} from "lucide-react";
import type {
  CourseScheduleItem,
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

export type ScheduleMatrixMode = "week" | "day" | "month";

interface ScheduleMatrixWidgetProps {
  tasks: TaskItem[];
  timetable: CourseScheduleItem[];
  courses: string[];
  eventTags: EventTag[];
  nowMs: number;
  selectedTaskId: string | null;
  initialMode?: ScheduleMatrixMode;
  compactCols?: boolean;
  standalone?: boolean;
  headerLeftExtra?: React.ReactNode;
  onSelectTask: (taskId: string) => void;
  onQuickCreateForDate: (dateYmd: string) => void;
  onNavigateToSchedule?: () => void;
  onToast: (msg: string, tone?: "success" | "warn" | "error") => void;
}

interface PositionedBlock {
  id: string;
  kind: "course" | "task";
  taskId?: string;
  dateKey: string;
  title: string;
  location: string | null;
  startMinutes: number;
  endMinutes: number;
  timeLabel: string;
  done: boolean;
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
  tonal: TonalSurface;
}

const WEEKDAY_SHORT = ["一", "二", "三", "四", "五", "六", "日"];
const START_HOUR = 8;
const END_HOUR = 22;
const PX_PER_HOUR = 52;
const GRID_START_MIN = START_HOUR * 60;
const GRID_END_MIN = END_HOUR * 60;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function parseClockMinutes(clock: string | null | undefined): number | null {
  if (!clock) return null;
  const m = clock.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

function assignOverlapLanes(
  blocks: Omit<PositionedBlock, "lane" | "laneCount">[]
): PositionedBlock[] {
  if (blocks.length === 0) return [];
  const sorted = [...blocks].sort(
    (a, b) => a.startMinutes - b.startMinutes || b.endMinutes - a.endMinutes
  );

  const clusters: Array<typeof sorted> = [];
  let current: typeof sorted = [];
  let clusterEnd = -1;

  for (const item of sorted) {
    if (current.length === 0 || item.startMinutes < clusterEnd) {
      current.push(item);
      clusterEnd = Math.max(clusterEnd, item.endMinutes);
    } else {
      clusters.push(current);
      current = [item];
      clusterEnd = item.endMinutes;
    }
  }
  if (current.length > 0) clusters.push(current);

  const result: PositionedBlock[] = [];
  for (const cluster of clusters) {
    const laneEnds: number[] = [];
    const placed: Array<{ item: (typeof sorted)[number]; lane: number }> = [];
    for (const item of cluster) {
      let lane = laneEnds.findIndex((end) => end <= item.startMinutes);
      if (lane === -1) {
        lane = laneEnds.length;
        laneEnds.push(item.endMinutes);
      } else {
        laneEnds[lane] = item.endMinutes;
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
  initialMode = "week",
  compactCols = false,
  standalone = false,
  headerLeftExtra,
  onSelectTask,
  onQuickCreateForDate,
  onNavigateToSchedule,
  onToast,
}) => {
  const todayDate = useMemo(() => new Date(nowMs), [nowMs]);
  const todayKey = formatYmd(todayDate);

  const [mode, setMode] = useState<ScheduleMatrixMode>(initialMode);
  const [cursor, setCursor] = useState<Date>(() => new Date(nowMs));
  const [showTimetable, setShowTimetable] = useState(true);
  const [moreOpen, setMoreOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);

  const moreRef = useRef<HTMLDivElement>(null);
  const scrollBodyRef = useRef<HTMLDivElement>(null);
  const hasAutoScrolledRef = useRef(false);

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

  const weekDays = useMemo(() => {
    if (compactCols) {
      return [0, 1, 2].map(
        (offset) =>
          new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + offset)
      );
    }
    return getWeekDays(cursor);
  }, [cursor, compactCols]);

  const monthDays = useMemo(
    () => getMonthGridDays(cursor.getFullYear(), cursor.getMonth()),
    [cursor]
  );

  const visibleDays = useMemo(() => {
    if (mode === "day") return [cursor];
    if (mode === "week") return weekDays;
    return monthDays;
  }, [mode, cursor, weekDays, monthDays]);

  const visibleDateKeys = useMemo(() => visibleDays.map(formatYmd), [visibleDays]);
  const visibleKeySet = useMemo(() => new Set(visibleDateKeys), [visibleDateKeys]);

  const { timedByDate, allDayByDate, monthPillsByDate } = useMemo(() => {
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
        tonal: TonalSurface;
      }>
    >();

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
          const sMin = parseClockMinutes(cls.startTime) ?? 8 * 60 + 30;
          const eMin = Math.max(sMin + 45, parseClockMinutes(cls.endTime) ?? sMin + 90);
          const tonal = getTonalSurface(cls.course, courses, idx);
          const clampedStart = Math.max(GRID_START_MIN, Math.min(GRID_END_MIN - 45, sMin));
          const clampedEnd = Math.max(clampedStart + 45, Math.min(GRID_END_MIN, eMin));

          if (mode !== "month") {
            pushTimed(key, {
              id: `course-${key}-${cls.id}`,
              kind: "course",
              dateKey: key,
              title: cls.course,
              location: cls.location ?? null,
              startMinutes: clampedStart,
              endMinutes: clampedEnd,
              timeLabel: cls.startTime,
              done: false,
              tonal,
            });
          } else {
            pushMonthPill(key, {
              id: `m-course-${key}-${cls.id}`,
              title: cls.course,
              time: cls.startTime,
              done: false,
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

      const tonal = getTonalSurface(task.courseOrOrg, courses, i);
      const isDone = task.status === "completed";

      if (mode === "month") {
        pushMonthPill(date, {
          id: `m-task-${task.id}`,
          title: task.title,
          taskId: task.id,
          time: time || undefined,
          done: isDone,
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
        const sMin = Math.max(GRID_START_MIN, Math.min(GRID_END_MIN - 45, startParsed));
        const rawEnd =
          endParsed !== null && endParsed > startParsed ? endParsed : startParsed + 60;
        const eMin = Math.max(sMin + 45, Math.min(GRID_END_MIN, rawEnd));
        pushTimed(date, {
          id: `task-${task.id}`,
          kind: "task",
          taskId: task.id,
          dateKey: date,
          title: task.title,
          location: task.locationOrLink,
          startMinutes: sMin,
          endMinutes: eMin,
          timeLabel: startClock || time,
          done: isDone,
          tonal,
        });
      } else if (
        dueParsed !== null &&
        dueParsed >= GRID_START_MIN &&
        dueParsed <= 21 * 60 + 30
      ) {
        const sMin = Math.max(GRID_START_MIN, Math.min(GRID_END_MIN - 50, dueParsed - 30));
        const eMin = Math.min(GRID_END_MIN, sMin + 60);
        pushTimed(date, {
          id: `task-${task.id}`,
          kind: "task",
          taskId: task.id,
          dateKey: date,
          title: task.title,
          location: task.locationOrLink,
          startMinutes: sMin,
          endMinutes: eMin,
          timeLabel: time,
          done: isDone,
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
          tonal,
        });
      }
    }

    const laidOut = new Map<string, PositionedBlock[]>();
    for (const [k, list] of rawTimed.entries()) {
      laidOut.set(k, assignOverlapLanes(list));
    }

    return { timedByDate: laidOut, allDayByDate: allDay, monthPillsByDate: monthPills };
  }, [tasks, timetable, courses, showTimetable, mode, visibleDays, visibleKeySet]);

  useEffect(() => {
    if (mode === "month" || hasAutoScrolledRef.current) return;
    const el = scrollBodyRef.current;
    if (!el) return;
    hasAutoScrolledRef.current = true;
    const firstEventMin = Array.from(timedByDate.values())
      .flat()
      .reduce((min, b) => Math.min(min, b.startMinutes), Infinity);
    const nowMin = todayDate.getHours() * 60 + todayDate.getMinutes();
    const targetMin =
      firstEventMin < Infinity
        ? Math.max(GRID_START_MIN, firstEventMin - 30)
        : nowMin >= GRID_START_MIN && nowMin <= GRID_END_MIN
          ? Math.max(GRID_START_MIN, nowMin - 90)
          : GRID_START_MIN;
    el.scrollTop = ((targetMin - GRID_START_MIN) / 60) * PX_PER_HOUR;
  }, [mode, timedByDate, todayDate]);

  const nowMinutes = todayDate.getHours() * 60 + todayDate.getMinutes();
  const showNowLine =
    nowMinutes >= GRID_START_MIN &&
    nowMinutes <= GRID_END_MIN &&
    visibleKeySet.has(todayKey);
  const nowLineTopPx = ((nowMinutes - GRID_START_MIN) / 60) * PX_PER_HOUR;

  const hasAnyAllDay = useMemo(() => {
    if (mode === "month") return false;
    return visibleDateKeys.some((k) => (allDayByDate.get(k)?.length ?? 0) > 0);
  }, [mode, visibleDateKeys, allDayByDate]);

  function stepCursor(delta: -1 | 1) {
    setCursor((prev) => {
      if (mode === "month") {
        return new Date(prev.getFullYear(), prev.getMonth() + delta, 1);
      }
      const days = mode === "week" ? (compactCols ? 3 : 7) : 1;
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
    if (mode === "day") {
      return `${cursor.getMonth() + 1}月${cursor.getDate()}日`;
    }
    const start = weekDays[0];
    const end = weekDays[weekDays.length - 1];
    return `${start.getMonth() + 1}/${start.getDate()} – ${end.getMonth() + 1}/${end.getDate()}`;
  }, [mode, cursor, weekDays]);

  const hours = useMemo(
    () => Array.from({ length: END_HOUR - START_HOUR }, (_, i) => START_HOUR + i),
    []
  );
  const totalGridHeight = hours.length * PX_PER_HOUR;
  const colGridClass =
    mode === "day" ? "grid-cols-1" : compactCols ? "grid-cols-3" : "grid-cols-7";

  const modeOptions: Array<{ key: ScheduleMatrixMode; label: string }> = [
    { key: "week", label: compactCols ? "3日" : "周" },
    { key: "day", label: "日" },
    { key: "month", label: "月" },
  ];
  const activeModeIdx = Math.max(
    0,
    modeOptions.findIndex((o) => o.key === mode)
  );

  return (
    <div
      className={`flex h-full min-h-0 flex-col ${
        standalone ? "native-widget p-5" : "native-widget p-4"
      }`}
    >
      {/* Minimal Header */}
      <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="text-[14.5px] font-semibold tracking-[-0.01em] text-[var(--ink-primary)]">
            日程
          </span>
          {headerLeftExtra}

          <div className="flex items-center gap-0.5 rounded-full bg-[var(--surface-tonal)] px-1 py-0.5">
            <button
              type="button"
              onClick={() => stepCursor(-1)}
              aria-label="上一周期"
              className="apple-press flex h-6 w-6 items-center justify-center rounded-full text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
            <button
              type="button"
              onClick={() => setCursor(new Date(nowMs))}
              className="apple-press tabular-nums px-1.5 text-[11.5px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              {periodLabel}
            </button>
            <button
              type="button"
              onClick={() => stepCursor(1)}
              aria-label="下一周期"
              className="apple-press flex h-6 w-6 items-center justify-center rounded-full text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              <ChevronRight className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <div className="ui-segmented relative grid grid-cols-3">
            <span
              aria-hidden="true"
              style={{
                transform: `translate3d(${activeModeIdx * 100}%, 0, 0)`,
                transition: "transform 280ms var(--ease-apple-out)",
              }}
              className="pointer-events-none absolute top-[3px] bottom-[3px] left-[3px] w-[calc((100%-6px)/3)] rounded-full bg-[var(--surface-card)] shadow-[var(--shadow-xs)] will-change-transform"
            />
            {modeOptions.map((opt) => {
              const active = mode === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setMode(opt.key)}
                  className={`relative z-10 h-[24px] min-w-[38px] rounded-full px-2.5 text-[11.5px] font-medium transition-colors cursor-pointer ${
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
              className="apple-press flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-tonal)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              <MoreHorizontal className="h-4 w-4" strokeWidth={2} />
            </button>

            {moreOpen && (
              <div className="ui-dialog ui-popover-enter absolute top-full right-0 z-30 mt-1.5 w-[156px] rounded-[16px] p-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowTimetable((v) => !v);
                    setMoreOpen(false);
                  }}
                  className="flex w-full items-center justify-between rounded-[10px] px-2.5 py-1.5 text-[12px] font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-tonal)] cursor-pointer"
                >
                  <span>显示课表</span>
                  {showTimetable && (
                    <Check className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={2.4} />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onQuickCreateForDate(formatYmd(cursor));
                  }}
                  className="flex w-full items-center gap-2 rounded-[10px] px-2.5 py-1.5 text-[12px] font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-tonal)] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                  <span>新建</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    setImportModalOpen(true);
                  }}
                  className="flex w-full items-center gap-2 rounded-[10px] px-2.5 py-1.5 text-[12px] font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-tonal)] cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                  <span>导入课表</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportIcs}
                  className="flex w-full items-center gap-2 rounded-[10px] px-2.5 py-1.5 text-[12px] font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-tonal)] cursor-pointer"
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
                    className="flex w-full items-center gap-2 rounded-[10px] px-2.5 py-1.5 text-[12px] font-medium text-[var(--accent-ink)] hover:bg-[var(--surface-tonal)] cursor-pointer"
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

      {/* Body with Smooth Mode Cross-Fade */}
      {mode === "month" ? (
        <div key="month" className="ui-tab-enter flex min-h-0 flex-1 flex-col overflow-y-auto">
          <div className="mb-1 grid grid-cols-7 text-center text-[11px] font-medium text-[var(--ink-faint)]">
            {WEEKDAY_SHORT.map((w) => (
              <div key={w} className="py-1">
                {w}
              </div>
            ))}
          </div>
          <div className="grid flex-1 grid-cols-7 gap-1">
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
                    setMode("day");
                  }}
                  className={`flex min-h-[68px] flex-col rounded-[12px] p-1.5 transition-colors cursor-pointer ${
                    isToday
                      ? "bg-[var(--accent-soft)]/55"
                      : inMonth
                        ? "bg-[var(--surface-tonal)]/55 hover:bg-[var(--surface-tonal)]"
                        : "opacity-35"
                  }`}
                >
                  <span
                    className={`tabular-nums mb-1 inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-semibold ${
                      isToday
                        ? "bg-[var(--accent)] text-white"
                        : "text-[var(--ink-secondary)]"
                    }`}
                  >
                    {day.getDate()}
                  </span>
                  <div className="space-y-0.5">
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
                        className={`block w-full truncate rounded-[6px] px-1.5 py-0.5 text-left text-[10px] font-medium cursor-pointer ${
                          pill.done ? "opacity-50 line-through" : ""
                        }`}
                      >
                        {pill.title}
                      </button>
                    ))}
                    {pills.length > 2 && (
                      <div className="px-1 text-[9.5px] tabular-nums text-[var(--ink-faint)]">
                        +{pills.length - 2}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div key={mode} className="ui-tab-enter flex min-h-0 flex-1 flex-col overflow-hidden">
          {/* Day Headers */}
          <div className="flex shrink-0 pb-2">
            <div className="w-[44px] shrink-0" />
            <div className={`grid flex-1 ${colGridClass}`}>
              {visibleDays.map((day) => {
                const key = formatYmd(day);
                const isToday = key === todayKey;
                const wIdx = day.getDay() === 0 ? 6 : day.getDay() - 1;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setCursor(day);
                      if (mode === "week") setMode("day");
                    }}
                    className="flex flex-col items-center gap-0.5 py-0.5 cursor-pointer"
                  >
                    <span className="text-[11px] font-medium text-[var(--ink-faint)]">
                      周{WEEKDAY_SHORT[wIdx]}
                    </span>
                    <span
                      className={`tabular-nums flex h-6 w-6 items-center justify-center rounded-full text-[12px] font-semibold transition-colors ${
                        isToday
                          ? "bg-[var(--accent)] text-white"
                          : "text-[var(--ink-primary)] hover:bg-[var(--surface-tonal)]"
                      }`}
                    >
                      {day.getDate()}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* All-Day / Late DDL Row */}
          {hasAnyAllDay && (
            <div className="flex shrink-0 border-b border-[var(--border-subtle)] pb-2">
              <div className="flex w-[44px] shrink-0 items-center justify-center text-[10px] font-medium text-[var(--ink-faint)]">
                全天
              </div>
              <div className={`grid flex-1 gap-1 ${colGridClass}`}>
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
                          className={`flex w-full items-center justify-between gap-1 rounded-[8px] px-2 py-0.5 text-left text-[10.5px] font-medium cursor-pointer ${
                            item.done ? "opacity-50 line-through" : ""
                          }`}
                        >
                          <span className="truncate">{item.title}</span>
                          <span
                            className="tabular-nums shrink-0 text-[9.5px]"
                            style={{ color: item.tonal.muted }}
                          >
                            {item.timeHint}
                          </span>
                        </button>
                      ))}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Time Grid */}
          <div
            ref={scrollBodyRef}
            data-no-drag="true"
            className="relative min-h-0 flex-1 overflow-y-auto"
          >
            <div className="relative flex" style={{ height: `${totalGridHeight}px` }}>
              {/* Time Gutter */}
              <div className="relative w-[44px] shrink-0 select-none">
                {hours.map((hr, idx) => (
                  <div
                    key={hr}
                    style={{ top: `${idx * PX_PER_HOUR}px` }}
                    className="absolute inset-x-0 flex justify-center"
                  >
                    <span className="tabular-nums -mt-1.5 text-[10.5px] font-medium text-[var(--ink-faint)]">
                      {pad2(hr)}:00
                    </span>
                  </div>
                ))}
              </div>

              {/* Columns */}
              <div className={`relative grid flex-1 ${colGridClass}`}>
                {hours.map((hr, idx) => (
                  <div
                    key={`h-${hr}`}
                    style={{ top: `${idx * PX_PER_HOUR}px` }}
                    className="pointer-events-none absolute inset-x-0 border-t border-[var(--border-subtle)]"
                  />
                ))}

                {/* Single Restrained Accent Current-Time Line */}
                {showNowLine && (
                  <div
                    style={{ top: `${nowLineTopPx}px` }}
                    className="pointer-events-none absolute inset-x-0 z-30 flex items-center"
                  >
                    <span className="-ml-[3px] h-[6px] w-[6px] shrink-0 rounded-full bg-[var(--accent)]" />
                    <span className="h-[1.5px] flex-1 bg-[var(--accent)]/85" />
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
                      className="relative h-full border-l border-[var(--border-subtle)]/70 first:border-l-0"
                    >
                      {blocks.map((block) => {
                        const topPx =
                          ((block.startMinutes - GRID_START_MIN) / 60) * PX_PER_HOUR;
                        const heightPx = Math.max(
                          38,
                          ((block.endMinutes - block.startMinutes) / 60) * PX_PER_HOUR - 3
                        );
                        const widthPct = 100 / block.laneCount;
                        const leftPct = block.lane * widthPct;
                        const isSelected = Boolean(
                          block.taskId && selectedTaskId === block.taskId
                        );

                        return (
                          <button
                            key={block.id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (block.kind === "task" && block.taskId) {
                                onSelectTask(block.taskId);
                              } else {
                                onToast(
                                  `${block.title} ${block.timeLabel}${block.location ? ` · ${block.location}` : ""}`,
                                  "success"
                                );
                              }
                            }}
                            style={{
                              top: `${topPx + 1.5}px`,
                              height: `${heightPx}px`,
                              left: `calc(${leftPct}% + 3px)`,
                              width: `calc(${widthPct}% - 6px)`,
                              backgroundColor: block.tonal.bg,
                            }}
                            className={`absolute z-10 flex flex-col justify-between overflow-hidden rounded-[11px] py-1.5 pr-2 pl-2.5 text-left transition-opacity hover:opacity-90 cursor-pointer ${
                              block.done ? "opacity-50" : ""
                            } ${isSelected ? "ring-1.5 ring-[var(--accent)]" : ""}`}
                          >
                            {/* Subtle 3px Left Tonal Accent Bar */}
                            <span
                              aria-hidden="true"
                              style={{ backgroundColor: block.tonal.bar }}
                              className="pointer-events-none absolute inset-y-1.5 left-1 w-[2.5px] rounded-full"
                            />
                            <div
                              style={{ color: block.tonal.ink }}
                              className={`truncate pl-1 text-[11.5px] leading-tight font-semibold ${
                                block.done ? "line-through" : ""
                              }`}
                            >
                              {block.title}
                            </div>
                            {heightPx >= 46 && (
                              <div
                                style={{ color: block.tonal.muted }}
                                className="tabular-nums truncate pl-1 text-[10px] font-medium"
                              >
                                {block.timeLabel}
                                {mode === "day" && block.location ? ` · ${block.location}` : ""}
                              </div>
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
