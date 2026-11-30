import React, { useMemo, useState } from "react";
import {
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  X,
} from "lucide-react";
import type { TaskItem } from "../../../shared/types";
import {
  formatYmd,
  getMonthGridDays,
  getWeekDays,
  splitDueDatetime,
} from "../lib/datetime";
import { getCourseTone } from "../lib/palette";

interface CalendarViewProps {
  tasks: TaskItem[];
  courses: string[];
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
        !(t.courseOrOrg ?? "").toLowerCase().includes(q)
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
    <div className="mx-auto flex h-full max-w-[1200px] flex-col p-6 lg:p-7">
      {/* Top Toolbar */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={jumpToday}
            className="m3-btn-tonal m3-btn-sm"
          >
            今天
          </button>

          <div className="flex items-center">
            <button
              type="button"
              onClick={() => stepCursor(-1)}
              aria-label="上一周期"
              className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--m3-on-surface-variant)] transition-colors hover:bg-[var(--m3-hover)] cursor-pointer"
            >
              <ChevronLeft className="h-5 w-5" strokeWidth={1.8} />
            </button>
            <button
              type="button"
              onClick={() => stepCursor(1)}
              aria-label="下一周期"
              className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--m3-on-surface-variant)] transition-colors hover:bg-[var(--m3-hover)] cursor-pointer"
            >
              <ChevronRight className="h-5 w-5" strokeWidth={1.8} />
            </button>
          </div>

          <h1 className="text-[22px] font-medium tracking-[-0.01em] text-[var(--m3-on-surface)] tabular-nums">
            {headerTitle}
          </h1>

          {selectedCourse && (
            <button
              type="button"
              onClick={onClearCourseFilter}
              className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12px] font-medium cursor-pointer"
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

        <div className="flex items-center gap-2.5">
          <div className="inline-flex rounded-full bg-[var(--m3-surface-container)] p-1">
            {(["month", "week"] as CalendarMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`h-8 rounded-full px-4 text-[12px] font-medium transition-colors cursor-pointer ${
                  mode === m
                    ? "bg-[var(--m3-surface-canvas)] text-[var(--m3-on-surface)] shadow-xs"
                    : "text-[var(--m3-on-surface-variant)] hover:text-[var(--m3-on-surface)]"
                }`}
              >
                {m === "month" ? "月" : "周"}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportIcs}
            className="m3-btn-tonal m3-btn-sm"
          >
            <CalendarPlus className="h-4 w-4" strokeWidth={1.8} />
            <span>导出 .ics</span>
          </button>
        </div>
      </div>

      {/* Calendar Grid */}
      {mode === "month" ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[20px] border border-[var(--m3-outline-subtle)]">
          {/* Weekday Row */}
          <div className="grid grid-cols-7 bg-[var(--m3-surface-subtle)] border-b border-[var(--m3-outline-subtle)]">
            {WEEKDAY_LABELS.map((day) => (
              <div
                key={day}
                className="py-2.5 text-center text-[12px] font-medium text-[var(--m3-on-surface-muted)]"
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
                  className={`flex min-h-[104px] flex-col p-2 ${
                    idx % 7 !== 6 ? "border-r border-[var(--m3-outline-subtle)]" : ""
                  } ${idx < 35 ? "border-b border-[var(--m3-outline-subtle)]" : ""} ${
                    inMonth
                      ? "bg-[var(--m3-surface-canvas)]"
                      : "bg-[var(--m3-surface-subtle)]/55"
                  }`}
                >
                  <div className="mb-1.5 flex items-center justify-center">
                    <span
                      className={`tabular-nums flex h-7 w-7 items-center justify-center rounded-full text-[12px] font-medium ${
                        isToday
                          ? "bg-[var(--m3-primary)] text-white dark:text-[#062e6f]"
                          : inMonth
                            ? "text-[var(--m3-on-surface)]"
                            : "text-[var(--m3-on-surface-muted)]"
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
                          className={`flex w-full items-center gap-1 rounded-lg px-2 py-1 text-left text-[12px] font-medium transition-opacity cursor-pointer ${
                            done ? "opacity-55 line-through" : ""
                          } ${active ? "ring-2 ring-[var(--m3-primary)]" : ""}`}
                          style={{ backgroundColor: tone.bg, color: tone.ink }}
                        >
                          {time && (
                            <span className="tabular-nums shrink-0 opacity-80">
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
                        className="w-full rounded-lg px-2 py-0.5 text-left text-[12px] font-medium text-[var(--m3-on-surface-muted)] hover:bg-[var(--m3-hover)] cursor-pointer"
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
        <div className="grid min-h-0 flex-1 grid-cols-7 overflow-hidden rounded-[20px] border border-[var(--m3-outline-subtle)]">
          {weekDays.map((day, idx) => {
            const key = formatYmd(day);
            const isToday = key === todayKey;
            const dayTasks = tasksByDate.get(key) ?? [];

            return (
              <div
                key={key}
                className={`flex min-h-[460px] flex-col ${
                  idx < 6 ? "border-r border-[var(--m3-outline-subtle)]" : ""
                }`}
              >
                <div className="flex flex-col items-center gap-1 border-b border-[var(--m3-outline-subtle)] bg-[var(--m3-surface-subtle)] py-3">
                  <span className="text-[12px] font-medium text-[var(--m3-on-surface-muted)]">
                    {WEEKDAY_LABELS[idx]}
                  </span>
                  <span
                    className={`tabular-nums flex h-9 w-9 items-center justify-center rounded-full text-[16px] font-medium ${
                      isToday
                        ? "bg-[var(--m3-primary)] text-white dark:text-[#062e6f]"
                        : "text-[var(--m3-on-surface)]"
                    }`}
                  >
                    {day.getDate()}
                  </span>
                </div>

                <div className="flex-1 space-y-2 overflow-y-auto p-2.5">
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
                        className={`w-full rounded-2xl p-3 text-left transition-opacity cursor-pointer ${
                          done ? "opacity-55" : ""
                        } ${active ? "ring-2 ring-[var(--m3-primary)]" : ""}`}
                        style={{ backgroundColor: tone.bg, color: tone.ink }}
                      >
                        {time && (
                          <div className="tabular-nums text-[12px] opacity-85">
                            {time}
                          </div>
                        )}
                        <div
                          className={`mt-0.5 text-[14px] font-medium leading-snug ${
                            done ? "line-through" : ""
                          }`}
                        >
                          {t.title}
                        </div>
                        {t.courseOrOrg && (
                          <div className="mt-1.5 truncate text-[12px] opacity-80">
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
