import React, { useEffect, useMemo, useRef, useState } from "react";
import { CalendarClock, Check, Clock, Inbox, X } from "lucide-react";
import { getEventLifecycle, resolveEventKind } from "../../../shared/eventModel";
import type { EventTag, TaskItem } from "../../../shared/types";
import { getCountdownSummary, splitDueDatetime } from "../lib/datetime";
import { getTagTone, getTonalSurface } from "../lib/palette";
import {
  buildDailyWorkload,
  buildTimelineBuckets,
} from "../lib/timeline";

interface TimelineViewProps {
  tasks: TaskItem[];
  courses: string[];
  eventTags: EventTag[];
  selectedCourse: string | null;
  searchQuery: string;
  selectedTaskId: string | null;
  initialDayKey?: string | null;
  headerSwitcher?: React.ReactNode;
  embedded?: boolean;
  onSelectTask: (taskId: string) => void;
  onClearCourseFilter: () => void;
}

export const TimelineView: React.FC<TimelineViewProps> = ({
  tasks,
  courses,
  eventTags,
  selectedCourse,
  searchQuery,
  selectedTaskId,
  initialDayKey = null,
  headerSwitcher,
  embedded = false,
  onSelectTask,
  onClearCourseFilter,
}) => {
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(initialDayKey);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [exitingIds, setExitingIds] = useState<Record<string, "checking" | "collapsing">>({});
  const exitTimersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      for (const t of exitTimersRef.current) window.clearTimeout(t);
    };
  }, []);

  useEffect(() => {
    setSelectedDayKey(initialDayKey ?? null);
  }, [initialDayKey]);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const q = searchQuery.trim().toLowerCase();

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (selectedCourse && t.courseOrOrg !== selectedCourse) return false;
      if (selectedDayKey) {
        const { date } = splitDueDatetime(t.dueDatetime);
        if (date !== selectedDayKey) return false;
      }
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        (t.courseOrOrg ?? "").toLowerCase().includes(q) ||
        (t.tags ?? []).some((tag) => tag.toLowerCase().includes(q))
      );
    });
  }, [tasks, selectedCourse, selectedDayKey, q]);

  const workloadSource = useMemo(() => {
    return tasks.filter((t) => !selectedCourse || t.courseOrOrg === selectedCourse);
  }, [tasks, selectedCourse]);

  const dailyWorkload = useMemo(
    () => buildDailyWorkload(workloadSource, nowMs, 14),
    [workloadSource, nowMs]
  );

  const buckets = useMemo(
    () => buildTimelineBuckets(filteredTasks, nowMs),
    [filteredTasks, nowMs]
  );

  function handleToggleComplete(e: React.MouseEvent, task: TaskItem) {
    e.stopPropagation();
    if (resolveEventKind(task) === "event") return;
    if (task.status === "completed") {
      void window.baydesk.updateTask(task.id, { status: "active" });
      return;
    }
    if (exitingIds[task.id]) return;

    setExitingIds((prev) => ({ ...prev, [task.id]: "checking" }));
    const t1 = window.setTimeout(() => {
      setExitingIds((prev) => ({ ...prev, [task.id]: "collapsing" }));
    }, 240);
    const t2 = window.setTimeout(() => {
      void window.baydesk.updateTask(task.id, { status: "completed" });
      setExitingIds((prev) => {
        const next = { ...prev };
        delete next[task.id];
        return next;
      });
    }, 450);
    exitTimersRef.current.push(t1, t2);
  }

  return (
    <div
      className={
        embedded
          ? "flex flex-col gap-4"
          : "mx-auto flex min-h-full max-w-[1440px] flex-col gap-4 px-6 pt-1 pb-10"
      }
    >
      {/* Compact Filter Chips (only when not embedded or when a day filter is active) */}
      {((!embedded && (selectedCourse || headerSwitcher)) || selectedDayKey) && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {!embedded && selectedCourse && (
              <button
                type="button"
                onClick={onClearCourseFilter}
                className="apple-press inline-flex h-7.5 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold transition-opacity hover:opacity-85 cursor-pointer"
                style={{
                  backgroundColor: getTonalSurface(selectedCourse, courses).bg,
                  color: getTonalSurface(selectedCourse, courses).ink,
                }}
              >
                <span>{selectedCourse}</span>
                <X className="h-3.5 w-3.5" strokeWidth={2.2} />
              </button>
            )}
            {selectedDayKey && (
              <button
                type="button"
                onClick={() => setSelectedDayKey(null)}
                className="apple-press inline-flex h-7.5 items-center gap-1 rounded-full bg-[var(--surface-primary-container)] px-3 text-[12px] font-semibold text-[var(--surface-primary-on-container)] cursor-pointer"
              >
                <span className="tabular-nums">筛选日期：{selectedDayKey}</span>
                <X className="h-3.5 w-3.5" strokeWidth={2.2} />
              </button>
            )}
          </div>

          {!embedded && headerSwitcher && <div className="shrink-0">{headerSwitcher}</div>}
        </div>
      )}

      {/* 14-Day DDL Density Strip */}
      <section className="native-widget p-5">
        <div className="grid grid-cols-7 gap-2 sm:grid-cols-14">
          {dailyWorkload.map((cell) => {
            const picked = selectedDayKey === cell.dateKey;
            const barColor =
              cell.intensity === 0
                ? "bg-[var(--surface-muted)]"
                : cell.intensity === 1
                  ? "bg-[var(--accent)]/50"
                  : cell.intensity === 2
                    ? "bg-[var(--tone-amber-dot)]/90"
                    : "bg-[var(--tone-danger-bar)]";
            const barHeight =
              cell.intensity === 0
                ? "h-1.5"
                : cell.intensity === 1
                  ? "h-4"
                  : cell.intensity === 2
                    ? "h-6"
                    : "h-8";

            return (
              <button
                key={cell.dateKey}
                type="button"
                onClick={() =>
                  setSelectedDayKey((cur) => (cur === cell.dateKey ? null : cell.dateKey))
                }
                title={`${cell.dateKey}（周${cell.weekdayLabel}）：${cell.count} 项`}
                className={`m3-press flex flex-col items-center justify-between rounded-[18px] px-1 py-2.5 transition-all cursor-pointer ${
                  picked
                    ? "bg-[var(--surface-primary-container)] ring-2 ring-[var(--accent)]"
                    : cell.isToday
                      ? "bg-[var(--surface-primary-container)]/65"
                      : "bg-[var(--surface-subtle)] hover:bg-[var(--surface-tonal)]"
                }`}
              >
                <span
                  className={`text-[11px] font-semibold ${
                    cell.isToday || picked
                      ? "text-[var(--surface-primary-on-container)]"
                      : "text-[var(--ink-muted)]"
                  }`}
                >
                  {cell.isToday ? "今" : cell.weekdayLabel}
                </span>
                <div className="my-1.5 flex h-8 items-end">
                  <span className={`w-3 rounded-full transition-all ${barHeight} ${barColor}`} />
                </div>
                <span className="tabular-nums text-[11px] text-[var(--ink-muted)]">
                  {cell.shortDate}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Vertical Timeline Stream */}
      {buckets.length === 0 ? (
        <div className="native-widget flex flex-col items-center justify-center py-20 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--surface-tonal)] text-[var(--ink-muted)]">
            <Inbox className="h-5 w-5" strokeWidth={1.8} />
          </div>
          <div className="mt-3 text-[14.5px] font-semibold text-[var(--ink-primary)]">
            暂无待办
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {buckets.map((bucket) => (
            <section key={bucket.id} className="relative pl-6">
              <div
                aria-hidden="true"
                className="absolute top-2.5 bottom-2.5 left-[6px] w-[1.5px] rounded-full bg-[var(--border-default)]"
              />
              <div className="mb-3 flex items-center gap-2.5">
                <span
                  className={`absolute left-[1.5px] h-2.5 w-2.5 rounded-full ring-4 ring-[var(--surface-app)] ${
                    bucket.id === "overdue"
                      ? "bg-[var(--tone-danger-bar)]"
                      : bucket.id === "today"
                        ? "bg-[var(--accent)]"
                        : bucket.id === "this_week"
                          ? "bg-[var(--tone-amber-dot)]"
                          : "bg-[var(--border-strong)]"
                  }`}
                />
                <h2 className="text-[14px] font-semibold text-[var(--ink-primary)]">
                  {bucket.label}
                </h2>
                <span className="tabular-nums rounded-full bg-[var(--surface-tonal)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ink-secondary)]">
                  {bucket.tasks.length}
                </span>
              </div>

              <div className="space-y-2">
                {bucket.tasks.map((task) => {
                  const cd = getCountdownSummary(task.dueDatetime, nowMs);
                  const kind = resolveEventKind(task);
                  const lifecycle = getEventLifecycle(task, nowMs);
                  const tonal = getTonalSurface(task.courseOrOrg, courses);
                  const selected = selectedTaskId === task.id;
                  const phase = exitingIds[task.id];
                  const visuallyChecked =
                    kind === "task" && (task.status === "completed" || Boolean(phase));
                  const isEndedEvent = kind === "event" && lifecycle.stage === "ended";
                  const startSplit = splitDueDatetime(task.startDatetime ?? null);
                  const endSplit = splitDueDatetime(task.endDatetime ?? null);
                  const hasRange = Boolean(startSplit.time && endSplit.time);

                  return (
                    <div
                      key={task.id}
                      className="todo-collapse-wrap"
                      data-exiting={phase === "collapsing" ? "true" : "false"}
                    >
                      <div className="todo-collapse-inner">
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => onSelectTask(task.id)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              onSelectTask(task.id);
                            }
                          }}
                          className={`native-widget apple-press flex items-center gap-3 !rounded-[20px] px-4 py-3 cursor-pointer ${
                            selected
                              ? "ring-2 ring-[var(--accent)]/45"
                              : "hover:shadow-[var(--shadow-card-hover)]"
                          } ${phase === "checking" || isEndedEvent ? "opacity-65" : ""}`}
                        >
                          {kind === "task" ? (
                            <button
                              type="button"
                              onClick={(e) => handleToggleComplete(e, task)}
                              aria-label={visuallyChecked ? "标为未完成" : "标为已完成"}
                              className={`apple-press flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-full border-[1.75px] transition-colors cursor-pointer ${
                                visuallyChecked
                                  ? "todo-check-pop border-[var(--accent)] bg-[var(--accent)] text-white"
                                  : "border-[var(--border-strong)] bg-[var(--surface-card)] hover:border-[var(--accent)]"
                              }`}
                            >
                              {visuallyChecked && (
                                <Check className="h-3 w-3" strokeWidth={2.8} />
                              )}
                            </button>
                          ) : (
                            <span
                              title="日程类型：到点进行，过时间自动结束"
                              className="flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-[6px] bg-[var(--tonal-mauve-bg)] text-[var(--tonal-mauve-ink)]"
                            >
                              <CalendarClock className="h-3 w-3" strokeWidth={2.1} />
                            </span>
                          )}

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`truncate text-[13.5px] font-[550] transition-all ${
                                  visuallyChecked
                                    ? "text-[var(--ink-faint)] line-through"
                                    : "text-[var(--ink-primary)]"
                                }`}
                              >
                                {task.title}
                              </span>
                              {task.status === "needs_review" && (
                                <span className="rounded-full bg-[var(--tone-amber-bg)] px-2 py-[1px] text-[10.5px] font-semibold text-[var(--tone-amber-ink)]">
                                  待确认
                                </span>
                              )}
                              {(task.tags ?? []).map((tagName) => {
                                const tagTone = getTagTone(tagName, eventTags);
                                return (
                                  <span
                                    key={tagName}
                                    className="rounded-full px-2 py-[1px] text-[10.5px] font-[540]"
                                    style={{ backgroundColor: tagTone.bg, color: tagTone.ink }}
                                  >
                                    {tagName}
                                  </span>
                                );
                              })}
                            </div>

                            <div className="mt-0.5 flex flex-wrap items-center gap-2.5 text-[11.5px] text-[var(--ink-muted)]">
                              {task.courseOrOrg && (
                                <span
                                  className="inline-flex items-center gap-1 font-medium"
                                  style={{ color: tonal.ink }}
                                >
                                  <span
                                    className="h-1.5 w-1.5 rounded-full"
                                    style={{ backgroundColor: tonal.bar }}
                                  />
                                  <span>{task.courseOrOrg}</span>
                                </span>
                              )}
                              {hasRange && (
                                <span className="tabular-nums inline-flex items-center gap-1">
                                  <Clock className="h-3 w-3" strokeWidth={1.9} />
                                  <span>
                                    {startSplit.time}–{endSplit.time}
                                  </span>
                                </span>
                              )}
                              {task.locationOrLink && (
                                <span className="max-w-[240px] truncate">
                                  {task.locationOrLink}
                                </span>
                              )}
                            </div>
                          </div>

                          <span
                            className={`tabular-nums shrink-0 rounded-full px-2.5 py-0.5 text-[11.5px] font-[540] ${
                              isEndedEvent
                                ? "bg-[var(--surface-tonal)] text-[var(--ink-muted)]"
                                : lifecycle.stage === "ongoing"
                                  ? "bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                                  : cd.urgency === "overdue" || cd.urgency === "urgent"
                                    ? "bg-[var(--tone-danger-bg)] text-[var(--tone-danger-ink)]"
                                    : cd.urgency === "soon"
                                      ? "bg-[var(--tone-amber-bg)] text-[var(--tone-amber-ink)]"
                                      : "text-[var(--ink-muted)]"
                            }`}
                          >
                            {isEndedEvent
                              ? "已结束"
                              : lifecycle.stage === "ongoing"
                                ? `进行中 · ${lifecycle.timeLabel}`
                                : cd.label}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
};
