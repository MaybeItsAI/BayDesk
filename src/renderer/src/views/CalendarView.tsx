import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
  Upload,
  X,
} from "lucide-react";
import type {
  CourseScheduleItem,
  EventTag,
  TaskItem,
} from "../../../shared/types";
import { ScheduleImportModal } from "../components/ScheduleImportModal";
import {
  formatYmd,
  getMonthGridDays,
  getWeekDays,
  splitDueDatetime,
} from "../lib/datetime";
import { getCourseTone, getTagTone } from "../lib/palette";

interface CalendarViewProps {
  tasks: TaskItem[];
  timetable: CourseScheduleItem[];
  courses: string[];
  eventTags: EventTag[];
  selectedCourse: string | null;
  searchQuery: string;
  selectedTaskId: string | null;
  headerSwitcher?: React.ReactNode;
  onSelectTask: (taskId: string) => void;
  onQuickCreateForDate: (dateYmd: string) => void;
  onClearCourseFilter: () => void;
  onToast: (msg: string, tone?: "success" | "warn" | "error") => void;
}

type CalendarMode = "month" | "week";

interface DayPopoverState {
  dateKey: string;
  label: string;
  left: number;
  top: number;
}

const WEEKDAY_LABELS = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];

export const CalendarView: React.FC<CalendarViewProps> = ({
  tasks,
  timetable,
  courses,
  eventTags,
  selectedCourse,
  searchQuery,
  selectedTaskId,
  headerSwitcher,
  onSelectTask,
  onQuickCreateForDate,
  onClearCourseFilter,
  onToast,
}) => {
  const [mode, setMode] = useState<CalendarMode>("month");
  const [cursor, setCursor] = useState<Date>(() => new Date());
  const [dayPopover, setDayPopover] = useState<DayPopoverState | null>(null);
  const [unscheduledOpen, setUnscheduledOpen] = useState(false);
  const [showTimetable, setShowTimetable] = useState(true);
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  const timetableByWeekday = useMemo(() => {
    const map = new Map<number, CourseScheduleItem[]>();
    for (const item of timetable) {
      if (selectedCourse && item.course !== selectedCourse) continue;
      const list = map.get(item.weekday) ?? [];
      list.push(item);
      map.set(item.weekday, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.startTime.localeCompare(b.startTime));
    }
    return map;
  }, [timetable, selectedCourse]);

  const todayKey = formatYmd(new Date());
  const q = searchQuery.trim().toLowerCase();

  const { tasksByDate, unscheduledTasks } = useMemo(() => {
    const map = new Map<string, TaskItem[]>();
    const unscheduled: TaskItem[] = [];

    for (const t of tasks) {
      if (selectedCourse && t.courseOrOrg !== selectedCourse) continue;
      if (
        q &&
        !t.title.toLowerCase().includes(q) &&
        !(t.courseOrOrg ?? "").toLowerCase().includes(q) &&
        !(t.tags ?? []).some((tag) => tag.toLowerCase().includes(q))
      ) {
        continue;
      }
      if (!t.dueDatetime) {
        if (t.status !== "completed") unscheduled.push(t);
        continue;
      }
      const { date } = splitDueDatetime(t.dueDatetime);
      if (!date) {
        if (t.status !== "completed") unscheduled.push(t);
        continue;
      }
      const list = map.get(date) ?? [];
      list.push(t);
      map.set(date, list);
    }

    for (const list of map.values()) {
      list.sort((a, b) => (a.dueDatetime ?? "").localeCompare(b.dueDatetime ?? ""));
    }
    return { tasksByDate: map, unscheduledTasks: unscheduled };
  }, [tasks, selectedCourse, q]);

  const monthDays = useMemo(
    () => getMonthGridDays(cursor.getFullYear(), cursor.getMonth()),
    [cursor]
  );

  const weekDays = useMemo(() => getWeekDays(cursor), [cursor]);

  useEffect(() => {
    if (!dayPopover) return;
    const onPointerDown = (e: MouseEvent) => {
      if (!popoverRef.current?.contains(e.target as Node | null)) {
        setDayPopover(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setDayPopover(null);
      }
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [dayPopover]);

  useEffect(() => {
    if (unscheduledTasks.length === 0 && unscheduledOpen) {
      setUnscheduledOpen(false);
    }
  }, [unscheduledTasks.length, unscheduledOpen]);

  function stepCursor(delta: number) {
    setDayPopover(null);
    setCursor((prev) => {
      if (mode === "month") {
        return new Date(prev.getFullYear(), prev.getMonth() + delta, 1);
      }
      return new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() + delta * 7);
    });
  }

  function jumpToday() {
    setDayPopover(null);
    setCursor(new Date());
  }

  function openDayPopover(
    e: React.MouseEvent<HTMLButtonElement>,
    day: Date,
    dateKey: string
  ) {
    const rect = e.currentTarget.getBoundingClientRect();
    const width = 280;
    const height = 290;
    const left = Math.min(
      Math.max(12, rect.left),
      Math.max(12, window.innerWidth - width - 12)
    );
    const top =
      rect.bottom + height + 12 > window.innerHeight
        ? Math.max(12, rect.top - height - 6)
        : rect.bottom + 6;
    const weekday = WEEKDAY_LABELS[(day.getDay() + 6) % 7];
    setDayPopover({
      dateKey,
      label: `${day.getMonth() + 1}月${day.getDate()}日 · ${weekday}`,
      left,
      top,
    });
  }

  async function handleExportIcs() {
    const res = await window.baydesk.exportIcs();
    if (res.canceled) return;
    if (res.ok) onToast(`已导出 ${res.count ?? 0} 条日程`, "success");
    else onToast(res.error ?? "导出失败", "warn");
  }

  const headerTitle =
    mode === "month"
      ? `${cursor.getFullYear()}年 ${cursor.getMonth() + 1}月`
      : `${weekDays[0].getMonth() + 1}月${weekDays[0].getDate()}日 – ${
          weekDays[6].getMonth() + 1
        }月${weekDays[6].getDate()}日`;

  const popoverTasks = dayPopover ? (tasksByDate.get(dayPopover.dateKey) ?? []) : [];

  return (
    <div className="mx-auto flex h-full max-w-[1160px] flex-col px-6 py-5 lg:px-7 lg:py-6">
      {/* Top Toolbar */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="mr-1 text-[20px] font-semibold tracking-[-0.02em] text-[var(--ink-primary)] tabular-nums">
            {headerTitle}
          </h1>

          <div className="inline-flex h-8 items-center overflow-hidden rounded-[8px] border border-[var(--border-default)] bg-[var(--surface-canvas)] divide-x divide-[var(--border-subtle)] shadow-[var(--shadow-xs)]">
            <button
              type="button"
              onClick={() => stepCursor(-1)}
              aria-label="上一周期"
              className="flex h-full w-8 items-center justify-center text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" strokeWidth={1.9} />
            </button>
            <button
              type="button"
              onClick={jumpToday}
              className="flex h-full items-center px-2.5 text-[12.5px] font-[500] text-[var(--ink-primary)] transition-colors hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              今天
            </button>
            <button
              type="button"
              onClick={() => stepCursor(1)}
              aria-label="下一周期"
              className="flex h-full w-8 items-center justify-center text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" strokeWidth={1.9} />
            </button>
          </div>

          {selectedCourse && (
            <button
              type="button"
              onClick={onClearCourseFilter}
              className="inline-flex h-7 items-center gap-1.5 rounded-[7px] px-2.5 text-[12px] font-[500] transition-opacity hover:opacity-85 cursor-pointer"
              style={{
                backgroundColor: getCourseTone(selectedCourse, courses).bg,
                color: getCourseTone(selectedCourse, courses).ink,
              }}
            >
              <span>{selectedCourse}</span>
              <X className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {headerSwitcher}
          {unscheduledTasks.length > 0 && (
            <button
              type="button"
              onClick={() => setUnscheduledOpen((v) => !v)}
              className={`inline-flex h-8 items-center gap-1.5 rounded-[8px] border px-2.5 text-[12.5px] font-[520] transition-colors cursor-pointer ${
                unscheduledOpen
                  ? "border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                  : "border-[var(--tone-amber-border)] bg-[var(--tone-amber-bg)] text-[var(--tone-amber-ink)] hover:opacity-90"
              }`}
            >
              <Clock className="h-3.5 w-3.5" strokeWidth={1.9} />
              <span>未排期</span>
              <span className="tabular-nums font-semibold">{unscheduledTasks.length}</span>
            </button>
          )}

          <div className="ui-segmented">
            {(["month", "week"] as CalendarMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setMode(m);
                  setDayPopover(null);
                }}
                className={`h-[26px] rounded-[6px] px-3 text-[12px] font-[520] transition-all cursor-pointer ${
                  mode === m
                    ? "bg-[var(--surface-canvas)] text-[var(--ink-primary)] shadow-[var(--shadow-xs)]"
                    : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                }`}
              >
                {m === "month" ? "月" : "周"}
              </button>
            ))}
          </div>

          {mode === "week" && timetable.length > 0 && (
            <button
              type="button"
              onClick={() => setShowTimetable((v) => !v)}
              className={`inline-flex h-8 items-center gap-1.5 rounded-[8px] border px-2.5 text-[12px] font-[520] transition-colors cursor-pointer ${
                showTimetable
                  ? "border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                  : "border-[var(--border-default)] bg-[var(--surface-canvas)] text-[var(--ink-secondary)]"
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" strokeWidth={1.9} />
              <span>课表</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setScheduleModalOpen(true)}
            className="btn-secondary btn-sm"
          >
            <Upload className="h-3.5 w-3.5 text-[var(--ink-muted)]" strokeWidth={1.9} />
            <span>导入课表</span>
          </button>

          <button
            type="button"
            onClick={handleExportIcs}
            className="btn-secondary btn-sm"
          >
            <CalendarPlus className="h-3.5 w-3.5 text-[var(--ink-muted)]" strokeWidth={1.9} />
            <span>导出 .ics</span>
          </button>
        </div>
      </div>

      {/* Calendar + Optional Unscheduled Drawer */}
      <div className="flex min-h-0 flex-1 gap-4">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {mode === "month" ? (
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] shadow-[var(--shadow-xs)]">
              {/* Weekday Header */}
              <div className="grid grid-cols-7 border-b border-[var(--border-subtle)] bg-[var(--surface-subtle)]">
                {WEEKDAY_LABELS.map((day) => (
                  <div
                    key={day}
                    className="py-2 text-center text-[12px] font-[520] text-[var(--ink-muted)]"
                  >
                    {day}
                  </div>
                ))}
              </div>

              {/* 6x7 Month Cells */}
              <div className="grid flex-1 grid-cols-7 grid-rows-6">
                {monthDays.map((day, idx) => {
                  const key = formatYmd(day);
                  const inMonth = day.getMonth() === cursor.getMonth();
                  const isToday = key === todayKey;
                  const dayTasks = tasksByDate.get(key) ?? [];
                  const visible = dayTasks.slice(0, 3);
                  const hiddenCount = dayTasks.length - visible.length;

                  return (
                    <div
                      key={key}
                      className={`group/cell flex min-h-[100px] flex-col p-1.5 ${
                        idx % 7 !== 6 ? "border-r border-[var(--border-subtle)]" : ""
                      } ${idx < 35 ? "border-b border-[var(--border-subtle)]" : ""} ${
                        isToday
                          ? "bg-[var(--accent-soft)]/25"
                          : inMonth
                            ? "bg-[var(--surface-canvas)]"
                            : "bg-[var(--surface-subtle)]/55"
                      }`}
                    >
                      <div className="mb-1 flex items-center justify-between px-0.5">
                        <button
                          type="button"
                          onClick={() => onQuickCreateForDate(key)}
                          title={`在 ${key} 新建日程`}
                          aria-label={`在 ${key} 新建日程`}
                          className="flex h-5 w-5 items-center justify-center rounded-[5px] text-[var(--ink-muted)] opacity-0 transition-all group-hover/cell:opacity-100 focus:opacity-100 hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] cursor-pointer"
                        >
                          <Plus className="h-3 w-3" strokeWidth={2.2} />
                        </button>
                        <span
                          className={`tabular-nums flex h-6 w-6 items-center justify-center rounded-full text-[12px] ${
                            isToday
                              ? "bg-[var(--accent)] font-semibold text-white"
                              : inMonth
                                ? "font-[500] text-[var(--ink-primary)]"
                                : "font-[450] text-[var(--ink-faint)]"
                          }`}
                        >
                          {day.getDate()}
                        </span>
                      </div>

                      <div className="space-y-1">
                        {visible.map((t) => {
                          const tone = getCourseTone(t.courseOrOrg, courses);
                          const { time } = splitDueDatetime(t.dueDatetime);
                          const done = t.status === "completed";
                          const isReview = t.status === "needs_review";
                          const active = selectedTaskId === t.id;

                          return (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => onSelectTask(t.id)}
                              className={`flex w-full items-center gap-1 rounded-[6px] px-1.5 py-[3px] text-left text-[11.5px] font-[520] transition-opacity hover:opacity-90 cursor-pointer ${
                                done ? "opacity-50 line-through" : ""
                              } ${active ? "ring-[1.5px] ring-[var(--accent)]" : ""}`}
                              style={{ backgroundColor: tone.bg, color: tone.ink }}
                            >
                              {isReview && (
                                <span
                                  title="待确认"
                                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--tone-amber-dot)]"
                                />
                              )}
                              {time && (
                                <span className="tabular-nums shrink-0 opacity-75">
                                  {time}
                                </span>
                              )}
                              <span className="truncate">{t.title}</span>
                            </button>
                          );
                        })}

                        {hiddenCount > 0 && (
                          <button
                            type="button"
                            onClick={(e) => openDayPopover(e, day, key)}
                            className="w-full rounded-[6px] px-1.5 py-0.5 text-left text-[11.5px] font-[520] text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-soft)] cursor-pointer"
                          >
                            +{hiddenCount} 项
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="grid min-h-0 flex-1 grid-cols-7 overflow-hidden rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] shadow-[var(--shadow-xs)]">
              {weekDays.map((day, idx) => {
                const key = formatYmd(day);
                const isToday = key === todayKey;
                const dayTasks = tasksByDate.get(key) ?? [];

                return (
                  <div
                    key={key}
                    className={`flex min-h-[460px] flex-col ${
                      idx < 6 ? "border-r border-[var(--border-subtle)]" : ""
                    } ${isToday ? "bg-[var(--accent-soft)]/20" : ""}`}
                  >
                    <div
                      className={`flex flex-col items-center gap-1 border-b border-[var(--border-subtle)] py-2.5 ${
                        isToday ? "bg-[var(--accent-soft)]/45" : "bg-[var(--surface-subtle)]"
                      }`}
                    >
                      <span
                        className={`text-[11.5px] font-[500] ${
                          isToday ? "text-[var(--accent-ink)]" : "text-[var(--ink-muted)]"
                        }`}
                      >
                        {WEEKDAY_LABELS[idx]}
                      </span>
                      <span
                        className={`tabular-nums flex h-8 w-8 items-center justify-center rounded-full text-[15px] ${
                          isToday
                            ? "bg-[var(--accent)] font-semibold text-white"
                            : "font-[550] text-[var(--ink-primary)]"
                        }`}
                      >
                        {day.getDate()}
                      </span>
                    </div>

                    <div className="flex-1 space-y-2 overflow-y-auto p-2">
                      {showTimetable &&
                        (timetableByWeekday.get(idx + 1) ?? []).map((cls) => (
                          <div
                            key={cls.id}
                            className="rounded-[8px] border border-dashed border-[var(--border-default)] bg-[var(--surface-subtle)]/80 px-2.5 py-2 text-left"
                          >
                            <div className="tabular-nums text-[10.5px] font-[520] text-[var(--ink-muted)]">
                              {cls.startTime}–{cls.endTime}
                            </div>
                            <div className="mt-0.5 truncate text-[12px] font-[540] text-[var(--ink-secondary)]">
                              {cls.course}
                            </div>
                            {cls.location && (
                              <div className="truncate text-[10.5px] text-[var(--ink-faint)]">
                                {cls.location}
                              </div>
                            )}
                          </div>
                        ))}
                      {dayTasks.map((t) => {
                        const tone = getCourseTone(t.courseOrOrg, courses);
                        const { time } = splitDueDatetime(t.dueDatetime);
                        const done = t.status === "completed";
                        const isReview = t.status === "needs_review";
                        const active = selectedTaskId === t.id;

                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => onSelectTask(t.id)}
                            className={`w-full rounded-[9px] p-2.5 text-left transition-opacity hover:opacity-90 cursor-pointer ${
                              done ? "opacity-50" : ""
                            } ${active ? "ring-[1.5px] ring-[var(--accent)]" : ""}`}
                            style={{ backgroundColor: tone.bg, color: tone.ink }}
                          >
                            {(time || isReview || (t.tags ?? []).length > 0) && (
                              <div className="flex flex-wrap items-center gap-1">
                                {isReview && (
                                  <span
                                    title="待确认"
                                    className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--tone-amber-dot)]"
                                  />
                                )}
                                {time && (
                                  <span className="tabular-nums text-[11px] font-medium opacity-80">
                                    {time}
                                  </span>
                                )}
                                {(t.tags ?? []).slice(0, 1).map((tagName) => {
                                  const tagTone = getTagTone(tagName, eventTags);
                                  return (
                                    <span
                                      key={tagName}
                                      className="rounded-[4px] px-1 py-[1px] text-[10px] font-[540]"
                                      style={{
                                        backgroundColor: tagTone.bg,
                                        color: tagTone.ink,
                                      }}
                                    >
                                      {tagName}
                                    </span>
                                  );
                                })}
                              </div>
                            )}
                            <div
                              className={`mt-0.5 text-[13px] font-[550] leading-snug ${
                                done ? "line-through" : ""
                              }`}
                            >
                              {t.title}
                            </div>
                            {t.courseOrOrg && (
                              <div className="mt-1 truncate text-[11px] opacity-75">
                                {t.courseOrOrg}
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Unscheduled Tasks Side Drawer */}
        {unscheduledOpen && unscheduledTasks.length > 0 && (
          <aside className="flex w-[268px] shrink-0 flex-col overflow-hidden rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)]">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3.5 py-2.5">
              <div className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[var(--tone-amber-dot)]" />
                <span className="text-[13px] font-semibold text-[var(--ink-primary)]">
                  未排期日程
                </span>
                <span className="tabular-nums text-[11.5px] text-[var(--ink-muted)]">
                  {unscheduledTasks.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setUnscheduledOpen(false)}
                aria-label="收起未排期列表"
                className="flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" strokeWidth={2} />
              </button>
            </div>

            <div className="flex-1 space-y-2 overflow-y-auto p-3">
              {unscheduledTasks.map((t) => {
                const tone = getCourseTone(t.courseOrOrg, courses);
                const active = selectedTaskId === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onSelectTask(t.id)}
                    className={`w-full rounded-[9px] border bg-[var(--surface-canvas)] p-2.5 text-left shadow-[var(--shadow-xs)] transition-all hover:border-[var(--border-strong)] cursor-pointer ${
                      active
                        ? "border-[var(--accent)] ring-1 ring-[var(--accent)]"
                        : "border-[var(--border-subtle)]"
                    }`}
                  >
                    {t.courseOrOrg && (
                      <div
                        className="mb-1 inline-flex items-center gap-1 text-[11px] font-[520]"
                        style={{ color: tone.ink }}
                      >
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: tone.ink }}
                        />
                        <span className="truncate">{t.courseOrOrg}</span>
                      </div>
                    )}
                    <div className="text-[13px] leading-snug font-[520] text-[var(--ink-primary)]">
                      {t.title}
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>
        )}
      </div>

      {/* Month Overflow Day Popover */}
      {dayPopover && (
        <div
          ref={popoverRef}
          style={{
            position: "fixed",
            left: dayPopover.left,
            top: dayPopover.top,
          }}
          className="ui-dialog z-[60] flex max-h-[300px] w-[280px] flex-col overflow-hidden rounded-[12px]"
        >
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-3.5 py-2.5">
            <span className="text-[12.5px] font-semibold text-[var(--ink-primary)] tabular-nums">
              {dayPopover.label}
            </span>
            <button
              type="button"
              onClick={() => setDayPopover(null)}
              aria-label="关闭日期列表"
              className="flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          </div>
          <div className="flex-1 space-y-1.5 overflow-y-auto p-2.5">
            {popoverTasks.map((t) => {
              const tone = getCourseTone(t.courseOrOrg, courses);
              const { time } = splitDueDatetime(t.dueDatetime);
              const done = t.status === "completed";
              const isReview = t.status === "needs_review";
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    onSelectTask(t.id);
                    setDayPopover(null);
                  }}
                  className={`flex w-full items-center gap-1.5 rounded-[7px] px-2.5 py-1.5 text-left text-[12px] font-[520] transition-opacity hover:opacity-90 cursor-pointer ${
                    done ? "opacity-50 line-through" : ""
                  }`}
                  style={{ backgroundColor: tone.bg, color: tone.ink }}
                >
                  {isReview && (
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--tone-amber-dot)]" />
                  )}
                  {time && (
                    <span className="tabular-nums shrink-0 opacity-80">{time}</span>
                  )}
                  <span className="truncate">{t.title}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
      <ScheduleImportModal
        open={scheduleModalOpen}
        timetable={timetable}
        onClose={() => setScheduleModalOpen(false)}
        onToast={onToast}
      />
    </div>
  );
};
