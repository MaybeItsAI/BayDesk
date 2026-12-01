import React, { useMemo, useState } from "react";
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  Plus,
} from "lucide-react";
import type { CourseScheduleItem, TaskItem } from "../../../../shared/types";
import {
  formatYmd,
  getMonthGridDays,
  getWeekDays,
  splitDueDatetime,
} from "../../lib/datetime";
import { buildDayTimeBlocks, type DayTimeBlock } from "../../lib/overview";
import { getCourseTone } from "../../lib/palette";

interface TodaySchedulePanelProps {
  tasks: TaskItem[];
  timetable: CourseScheduleItem[];
  courses: string[];
  nowMs: number;
  selectedTaskId: string | null;
  embedded?: boolean;
  onSelectTask: (taskId: string) => void;
  onQuickCreateManual: (dateYmd: string) => void;
}

const WEEKDAY_SHORT = ["一", "二", "三", "四", "五", "六", "日"];
const WEEKDAY_FULL = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

function parseYmdToDate(ymd: string): Date {
  const m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return new Date();
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export const TodaySchedulePanel: React.FC<TodaySchedulePanelProps> = ({
  tasks,
  timetable,
  courses,
  nowMs,
  selectedTaskId,
  embedded = false,
  onSelectTask,
  onQuickCreateManual,
}) => {
  const todayDate = useMemo(() => new Date(nowMs), [nowMs]);
  const todayYmd = formatYmd(todayDate);

  const [mode, setMode] = useState<"timeline" | "calendar">("timeline");
  const [selectedYmd, setSelectedYmd] = useState<string>(todayYmd);
  const [monthCursor, setMonthCursor] = useState<Date>(
    () => new Date(todayDate.getFullYear(), todayDate.getMonth(), 1)
  );

  const selectedDate = useMemo(() => parseYmdToDate(selectedYmd), [selectedYmd]);
  const isTodaySelected = selectedYmd === todayYmd;

  const weekDays = useMemo(() => getWeekDays(selectedDate), [selectedDate]);
  const monthDays = useMemo(
    () => getMonthGridDays(monthCursor.getFullYear(), monthCursor.getMonth()),
    [monthCursor]
  );

  // Quick lookup for day indicators (task/course presence & overdue flag)
  const dayIndicators = useMemo(() => {
    const taskCountByDate = new Map<string, number>();
    const overdueDates = new Set<string>();
    const courseWeekdays = new Set<number>(timetable.map((c) => c.weekday));

    for (const task of tasks) {
      if (task.status === "completed") continue;
      const anchor = task.startDatetime ?? task.dueDatetime;
      const { date } = splitDueDatetime(anchor);
      if (!date) continue;
      taskCountByDate.set(date, (taskCountByDate.get(date) ?? 0) + 1);

      if (task.dueDatetime) {
        const dueDate = parseYmdToDate(date);
        const [hh, mm] = (splitDueDatetime(task.dueDatetime).time || "23:59")
          .split(":")
          .map(Number);
        dueDate.setHours(hh, mm, 0, 0);
        if (dueDate.getTime() < nowMs) {
          overdueDates.add(date);
        }
      }
    }

    return { taskCountByDate, overdueDates, courseWeekdays };
  }, [tasks, timetable, nowMs]);

  const blocks = useMemo(
    () => buildDayTimeBlocks(tasks, timetable, selectedYmd, nowMs),
    [tasks, timetable, selectedYmd, nowMs]
  );

  const nowMinutes = todayDate.getHours() * 60 + todayDate.getMinutes();
  const nowClockLabel = `${pad2(todayDate.getHours())}:${pad2(todayDate.getMinutes())}`;

  // Index in blocks where the live "now" marker should be inserted
  const nowInsertIndex = useMemo(() => {
    if (!isTodaySelected || blocks.length === 0) return -1;
    const idx = blocks.findIndex(
      (b) => !b.allDay && b.startMinutes > nowMinutes
    );
    return idx === -1 ? blocks.length : idx;
  }, [isTodaySelected, blocks, nowMinutes]);

  function getBlockBarColor(block: DayTimeBlock): string {
    if (block.done) return "var(--border-strong)";
    if (block.statusTone === "overdue") return "var(--tone-danger-bar)";
    if (block.statusTone === "urgent" || block.statusTone === "review") {
      return "var(--tone-urgent-bar)";
    }
    if (block.course) return getCourseTone(block.course, courses).ink;
    return "var(--accent)";
  }

  function renderBlock(block: DayTimeBlock) {
    const barColor = getBlockBarColor(block);
    const isTask = block.kind === "task" && Boolean(block.taskId);
    const isSelected = Boolean(block.taskId && selectedTaskId === block.taskId);

    const content = (
      <>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-2 left-0 w-[3px] rounded-r-full"
          style={{ backgroundColor: barColor }}
        />

        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span
                className={`truncate text-[12.5px] font-[520] ${
                  block.done
                    ? "text-[var(--ink-faint)] line-through"
                    : "text-[var(--ink-primary)]"
                }`}
              >
                {block.title}
              </span>
              {block.kind === "course" && (
                <span className="shrink-0 rounded-[4px] bg-[var(--surface-muted)] px-1 py-[0.5px] text-[10px] font-[500] text-[var(--ink-muted)]">
                  课程
                </span>
              )}
              {block.statusTone === "review" && (
                <span className="shrink-0 rounded-[4px] bg-[var(--tone-urgent-bg)] px-1 py-[0.5px] text-[10px] font-[520] text-[var(--tone-urgent-ink)]">
                  待确认
                </span>
              )}
            </div>

            {block.location && (
              <div className="mt-0.5 flex items-center gap-1 text-[11px] text-[var(--ink-muted)]">
                <MapPin className="h-3 w-3 shrink-0 text-[var(--ink-faint)]" strokeWidth={1.85} />
                <span className="truncate">{block.location}</span>
              </div>
            )}
          </div>

          <span
            className={`shrink-0 tabular-nums text-[11.5px] font-[540] ${
              block.done
                ? "text-[var(--ink-faint)]"
                : block.statusTone === "overdue"
                  ? "text-[var(--tone-danger-ink)]"
                  : block.statusTone === "urgent"
                    ? "text-[var(--tone-urgent-ink)]"
                    : "text-[var(--ink-secondary)]"
            }`}
          >
            {block.timeRange}
          </span>
        </div>
      </>
    );

    if (isTask) {
      return (
        <button
          key={block.id}
          type="button"
          onClick={() => onSelectTask(block.taskId!)}
          className={`relative block w-full rounded-[9px] border bg-[var(--surface-subtle)]/70 py-2 pr-2.5 pl-3.5 text-left transition-all hover:bg-[var(--surface-subtle)] cursor-pointer ${
            isSelected
              ? "border-[var(--accent)]/60 bg-[var(--accent-soft)]/35"
              : "border-[var(--border-subtle)] hover:border-[var(--border-default)]"
          }`}
        >
          {content}
        </button>
      );
    }

    return (
      <div
        key={block.id}
        className="relative rounded-[9px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)]/55 py-2 pr-2.5 pl-3.5"
      >
        {content}
      </div>
    );
  }

  return (
    <section className={embedded ? "" : "widget-card p-4.5"}>
      {/* Header */}
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="truncate text-[13.5px] font-[560] text-[var(--ink-primary)]">
            {isTodaySelected
              ? `今日 · ${selectedDate.getMonth() + 1}月${selectedDate.getDate()}日`
              : `${selectedDate.getMonth() + 1}月${selectedDate.getDate()}日 ${WEEKDAY_FULL[selectedDate.getDay()]}`}
          </h2>
          {!isTodaySelected && (
            <button
              type="button"
              onClick={() => {
                setSelectedYmd(todayYmd);
                setMonthCursor(
                  new Date(todayDate.getFullYear(), todayDate.getMonth(), 1)
                );
              }}
              className="shrink-0 rounded-[5px] bg-[var(--accent-soft)] px-1.5 py-0.5 text-[11px] font-[520] text-[var(--accent-ink)] hover:bg-[var(--accent-soft-strong)] cursor-pointer"
            >
              回今天
            </button>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <div className="ui-segmented">
            <button
              type="button"
              onClick={() => setMode("timeline")}
              title="今日时间轴"
              className={`flex h-[22px] items-center gap-1 rounded-[5px] px-2 text-[11px] font-[520] transition-all cursor-pointer ${
                mode === "timeline"
                  ? "bg-[var(--surface-card)] text-[var(--ink-primary)] shadow-[var(--shadow-xs)]"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <Clock className="h-3 w-3" strokeWidth={1.9} />
              <span>时间轴</span>
            </button>
            <button
              type="button"
              onClick={() => setMode("calendar")}
              title="迷你月历"
              className={`flex h-[22px] items-center gap-1 rounded-[5px] px-2 text-[11px] font-[520] transition-all cursor-pointer ${
                mode === "calendar"
                  ? "bg-[var(--surface-card)] text-[var(--ink-primary)] shadow-[var(--shadow-xs)]"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <CalendarIcon className="h-3 w-3" strokeWidth={1.9} />
              <span>月历</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => onQuickCreateManual(selectedYmd)}
            title={`在 ${selectedYmd} 新建日程`}
            aria-label="添加当日日程"
            className="flex h-[26px] w-[26px] items-center justify-center rounded-[7px] text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2} />
          </button>
        </div>
      </div>

      {/* Mode: Compact Week Strip or Mini Month Grid */}
      {mode === "timeline" ? (
        <div className="mb-3 grid grid-cols-7 gap-1">
          {weekDays.map((day, idx) => {
            const key = formatYmd(day);
            const active = key === selectedYmd;
            const isToday = key === todayYmd;
            const isoWeekday = day.getDay() === 0 ? 7 : day.getDay();
            const hasOverdue = dayIndicators.overdueDates.has(key);
            const hasEvents =
              (dayIndicators.taskCountByDate.get(key) ?? 0) > 0 ||
              dayIndicators.courseWeekdays.has(isoWeekday);

            return (
              <button
                key={key}
                type="button"
                onClick={() => setSelectedYmd(key)}
                className={`flex flex-col items-center rounded-[8px] border py-1.5 transition-all cursor-pointer ${
                  active
                    ? "border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                    : isToday
                      ? "border-[var(--border-default)] bg-[var(--surface-subtle)] text-[var(--ink-primary)]"
                      : "border-transparent text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <span
                  className={`text-[10px] font-[500] ${
                    active ? "text-[var(--accent-ink)]/80" : "text-[var(--ink-muted)]"
                  }`}
                >
                  {WEEKDAY_SHORT[idx]}
                </span>
                <span className="mt-0.5 tabular-nums text-[12.5px] leading-none font-[560]">
                  {day.getDate()}
                </span>
                <span
                  className={`mt-1 h-[3px] w-3 rounded-full ${
                    !hasEvents
                      ? "bg-transparent"
                      : hasOverdue
                        ? "bg-[var(--tone-danger-bar)]/80"
                        : "bg-[var(--accent)]/70"
                  }`}
                />
              </button>
            );
          })}
        </div>
      ) : (
        <div className="mb-3">
          <div className="mb-2 flex items-center justify-between px-0.5">
            <span className="tabular-nums text-[12px] font-[560] text-[var(--ink-primary)]">
              {monthCursor.getFullYear()}年{monthCursor.getMonth() + 1}月
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  setMonthCursor(
                    (d) => new Date(d.getFullYear(), d.getMonth() - 1, 1)
                  )
                }
                aria-label="上个月"
                className="flex h-6 w-6 items-center justify-center rounded-[5px] text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.9} />
              </button>
              <button
                type="button"
                onClick={() =>
                  setMonthCursor(
                    (d) => new Date(d.getFullYear(), d.getMonth() + 1, 1)
                  )
                }
                aria-label="下个月"
                className="flex h-6 w-6 items-center justify-center rounded-[5px] text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
              >
                <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.9} />
              </button>
            </div>
          </div>

          <div className="mb-1 grid grid-cols-7 text-center text-[10.5px] font-[500] text-[var(--ink-muted)]">
            {WEEKDAY_SHORT.map((w) => (
              <div key={w} className="py-0.5">
                {w}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-0.5">
            {monthDays.map((day) => {
              const key = formatYmd(day);
              const inMonth = day.getMonth() === monthCursor.getMonth();
              const active = key === selectedYmd;
              const isToday = key === todayYmd;
              const hasOverdue = dayIndicators.overdueDates.has(key);
              const hasTasks = (dayIndicators.taskCountByDate.get(key) ?? 0) > 0;

              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelectedYmd(key)}
                  className={`flex h-8 flex-col items-center justify-center rounded-[7px] border transition-colors cursor-pointer ${
                    active
                      ? "border-[var(--accent)]/45 bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                      : isToday
                        ? "border-[var(--border-default)] bg-[var(--surface-subtle)] text-[var(--accent-ink)]"
                        : inMonth
                          ? "border-transparent text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)]"
                          : "border-transparent text-[var(--ink-faint)] hover:bg-[var(--surface-subtle)]"
                  }`}
                >
                  <span className="tabular-nums text-[11.5px] leading-none font-[520]">
                    {day.getDate()}
                  </span>
                  <span
                    className={`mt-1 h-[2.5px] w-2.5 rounded-full ${
                      !hasTasks
                        ? "bg-transparent"
                        : hasOverdue
                          ? "bg-[var(--tone-danger-bar)]/80"
                          : "bg-[var(--accent)]/70"
                    }`}
                  />
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Time Block Stream for Selected Day */}
      <div className="border-t border-[var(--border-subtle)] pt-3">
        {blocks.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-[9px] border border-dashed border-[var(--border-default)] bg-[var(--surface-subtle)]/50 py-7 text-center">
            <span className="text-[12.5px] font-[480] text-[var(--ink-muted)]">
              当日暂无时间块
            </span>
          </div>
        ) : (
          <div className="space-y-2">
            {blocks.map((block, index) => (
              <React.Fragment key={block.id}>
                {nowInsertIndex === index && (
                  <div className="flex items-center gap-2 py-0.5">
                    <span className="tabular-nums text-[10.5px] font-[560] text-[var(--accent-ink)]">
                      {nowClockLabel}
                    </span>
                    <span className="h-px flex-1 bg-[var(--accent)]/35" />
                  </div>
                )}
                {renderBlock(block)}
              </React.Fragment>
            ))}
            {nowInsertIndex === blocks.length && (
              <div className="flex items-center gap-2 py-0.5">
                <span className="tabular-nums text-[10.5px] font-[560] text-[var(--accent-ink)]">
                  {nowClockLabel}
                </span>
                <span className="h-px flex-1 bg-[var(--accent)]/35" />
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
