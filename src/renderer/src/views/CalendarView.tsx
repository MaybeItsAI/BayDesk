import React, { useMemo, useState } from "react";
import {
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  X,
} from "lucide-react";
import type { EventTag, TaskItem } from "../../../shared/types";
import {
  formatYmd,
  getMonthGridDays,
  getWeekDays,
  splitDueDatetime,
} from "../lib/datetime";
import { getCourseTone, getTagTone } from "../lib/palette";

interface CalendarViewProps {
  tasks: TaskItem[];
  courses: string[];
  eventTags: EventTag[];
  selectedCourse: string | null;
  searchQuery: string;
  selectedTaskId: string | null;
  onSelectTask: (taskId: string) => void;
  onClearCourseFilter: () => void;
  onToast: (msg: string, tone?: "success" | "warn" | "error") => void;
}

type CalendarMode = "month" | "week";

const WEEKDAY_LABELS = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];

export const CalendarView: React.FC<CalendarViewProps> = ({
  tasks,
  courses,
  eventTags,
  selectedCourse,
  searchQuery,
  selectedTaskId,
  onSelectTask,
  onClearCourseFilter,
  onToast,
}) => {
  const [mode, setMode] = useState<CalendarMode>("month");
  const [cursor, setCursor] = useState<Date>(() => new Date());
  const [expandedDay, setExpandedDay] = useState<string | null>(null);

  const todayKey = formatYmd(new Date());
  const q = searchQuery.trim().toLowerCase();

  const tasksByDate = useMemo(() => {
    const map = new Map<string, TaskItem[]>();
    for (const t of tasks) {
      if (!t.dueDatetime) continue;
      if (selectedCourse && t.courseOrOrg !== selectedCourse) continue;
      if (
        q &&
        !t.title.toLowerCase().includes(q) &&
        !(t.courseOrOrg ?? "").toLowerCase().includes(q) &&
        !(t.tags ?? []).some((tag) => tag.toLowerCase().includes(q))
      ) {
        continue;
      }
      const { date } = splitDueDatetime(t.dueDatetime);
      if (!date) continue;
      const list = map.get(date) ?? [];
      list.push(t);
      map.set(date, list);
    }

    for (const list of map.values()) {
      list.sort((a, b) => (a.dueDatetime ?? "").localeCompare(b.dueDatetime ?? ""));
    }
    return map;
  }, [tasks, selectedCourse, q]);

  const monthDays = useMemo(
    () => getMonthGridDays(cursor.getFullYear(), cursor.getMonth()),
    [cursor]
  );

  const weekDays = useMemo(() => getWeekDays(cursor), [cursor]);

  function stepCursor(delta: number) {
    setCursor((prev) => {
      if (mode === "month") {
        return new Date(prev.getFullYear(), prev.getMonth() + delta, 1);
      }
      return new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() + delta * 7);
    });
  }

  function jumpToday() {
    setCursor(new Date());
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

        <div className="flex items-center gap-2">
          <div className="ui-segmented">
            {(["month", "week"] as CalendarMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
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

      {/* Calendar Grid */}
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
              const isExpanded = expandedDay === key;
              const visible = isExpanded ? dayTasks : dayTasks.slice(0, 3);
              const hiddenCount = dayTasks.length - visible.length;

              return (
                <div
                  key={key}
                  className={`flex min-h-[100px] flex-col p-1.5 ${
                    idx % 7 !== 6 ? "border-r border-[var(--border-subtle)]" : ""
                  } ${idx < 35 ? "border-b border-[var(--border-subtle)]" : ""} ${
                    inMonth
                      ? "bg-[var(--surface-canvas)]"
                      : "bg-[var(--surface-subtle)]/55"
                  }`}
                >
                  <div className="mb-1 flex items-center justify-end px-0.5">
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
                        onClick={() => setExpandedDay(key)}
                        className="w-full rounded-[6px] px-1.5 py-0.5 text-left text-[11.5px] font-[500] text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] cursor-pointer"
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
                }`}
              >
                <div className="flex flex-col items-center gap-1 border-b border-[var(--border-subtle)] bg-[var(--surface-subtle)] py-2.5">
                  <span className="text-[11.5px] font-[500] text-[var(--ink-muted)]">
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
                  {dayTasks.map((t) => {
                    const tone = getCourseTone(t.courseOrOrg, courses);
                    const { time } = splitDueDatetime(t.dueDatetime);
                    const done = t.status === "completed";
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
                        {(time || (t.tags ?? []).length > 0) && (
                          <div className="flex flex-wrap items-center gap-1">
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
  );
};
