import React, { useEffect, useMemo, useState } from "react";
import { Check, Clock, Inbox, X } from "lucide-react";
import type { EventTag, TaskItem } from "../../../shared/types";
import { getCountdownSummary, splitDueDatetime } from "../lib/datetime";
import { getCourseTone, getTagTone } from "../lib/palette";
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
  onSelectTask,
  onClearCourseFilter,
}) => {
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(initialDayKey);
  const [nowMs, setNowMs] = useState(() => Date.now());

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

  async function handleToggleComplete(e: React.MouseEvent, task: TaskItem) {
    e.stopPropagation();
    const nextStatus = task.status === "completed" ? "active" : "completed";
    await window.baydesk.updateTask(task.id, { status: nextStatus });
  }

  return (
    <div className="mx-auto flex h-full max-w-[1040px] flex-col px-6 py-5 lg:px-7 lg:py-6">
      {/* Header */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-[var(--ink-primary)]">
            {headerSwitcher ? "日程中心" : "时间线"}
          </h1>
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
          {selectedDayKey && (
            <button
              type="button"
              onClick={() => setSelectedDayKey(null)}
              className="inline-flex h-7 items-center gap-1 rounded-[7px] bg-[var(--accent-soft)] px-2.5 text-[12px] font-[520] text-[var(--accent-ink)] cursor-pointer"
            >
              <span>仅看 {selectedDayKey}</span>
              <X className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          )}
        </div>

        {headerSwitcher && <div className="shrink-0">{headerSwitcher}</div>}
      </div>

      {/* 14-Day DDL Density Strip */}
      <section className="mb-5 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3">
        <div className="grid grid-cols-7 gap-1.5 sm:grid-cols-14">
          {dailyWorkload.map((cell) => {
            const picked = selectedDayKey === cell.dateKey;
            const barColor =
              cell.intensity === 0
                ? "bg-[var(--surface-muted)]"
                : cell.intensity === 1
                  ? "bg-[var(--accent)]/40"
                  : cell.intensity === 2
                    ? "bg-[var(--tone-amber-dot)]/80"
                    : "bg-[var(--tone-danger-ink)]";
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
                className={`flex flex-col items-center justify-between rounded-[8px] border px-1 py-2 transition-all cursor-pointer ${
                  picked
                    ? "border-[var(--accent)] bg-[var(--accent-soft)] ring-1 ring-[var(--accent)]"
                    : cell.isToday
                      ? "border-[var(--accent)]/40 bg-[var(--surface-canvas)]"
                      : "border-transparent bg-[var(--surface-canvas)]/70 hover:border-[var(--border-default)]"
                }`}
              >
                <span
                  className={`text-[10.5px] font-[520] ${
                    cell.isToday ? "text-[var(--accent-ink)]" : "text-[var(--ink-muted)]"
                  }`}
                >
                  {cell.isToday ? "今" : cell.weekdayLabel}
                </span>
                <div className="my-1.5 flex h-8 items-end">
                  <span className={`w-2.5 rounded-full transition-all ${barHeight} ${barColor}`} />
                </div>
                <span className="tabular-nums text-[10.5px] text-[var(--ink-muted)]">
                  {cell.shortDate}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Vertical Timeline Stream */}
      {buckets.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-[12px] border border-dashed border-[var(--border-default)] bg-[var(--surface-subtle)]/50 py-16 text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] text-[var(--ink-muted)]">
            <Inbox className="h-5 w-5" strokeWidth={1.7} />
          </div>
          <div className="mt-3 text-[14px] font-[520] text-[var(--ink-primary)]">
            当前范围内暂无待办日程
          </div>
        </div>
      ) : (
        <div className="space-y-6 pb-8">
          {buckets.map((bucket) => (
            <section key={bucket.id} className="relative pl-5">
              <div
                aria-hidden="true"
                className="absolute top-2 bottom-2 left-[5px] w-px bg-[var(--border-default)]"
              />
              <div className="mb-2.5 flex items-center gap-2">
                <span
                  className={`absolute left-[1px] h-2.5 w-2.5 rounded-full ring-4 ring-[var(--surface-canvas)] ${
                    bucket.id === "overdue"
                      ? "bg-[var(--tone-danger-ink)]"
                      : bucket.id === "today"
                        ? "bg-[var(--accent)]"
                        : bucket.id === "this_week"
                          ? "bg-[var(--tone-amber-dot)]"
                          : "bg-[var(--border-strong)]"
                  }`}
                />
                <h2 className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
                  {bucket.label}
                </h2>
                <span className="tabular-nums rounded-[6px] bg-[var(--surface-muted)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--ink-muted)]">
                  {bucket.tasks.length}
                </span>
              </div>

              <div className="space-y-2">
                {bucket.tasks.map((task) => {
                  const cd = getCountdownSummary(task.dueDatetime, nowMs);
                  const tone = getCourseTone(task.courseOrOrg, courses);
                  const selected = selectedTaskId === task.id;
                  const startSplit = splitDueDatetime(task.startDatetime ?? null);
                  const endSplit = splitDueDatetime(task.endDatetime ?? null);
                  const hasRange = Boolean(startSplit.time && endSplit.time);

                  return (
                    <div
                      key={task.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => onSelectTask(task.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onSelectTask(task.id);
                        }
                      }}
                      className={`flex items-center gap-3 rounded-[10px] border px-3.5 py-2.5 shadow-[var(--shadow-xs)] transition-all cursor-pointer ${
                        selected
                          ? "border-[var(--accent)] bg-[var(--accent-soft)]/50"
                          : "border-[var(--border-subtle)] bg-[var(--surface-canvas)] hover:border-[var(--border-strong)]"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={(e) => handleToggleComplete(e, task)}
                        aria-label="标为已完成"
                        className="flex h-[17px] w-[17px] shrink-0 items-center justify-center rounded-[5px] border-[1.5px] border-[var(--border-strong)] bg-[var(--surface-canvas)] hover:border-[var(--accent)] cursor-pointer"
                      >
                        {task.status === "completed" && (
                          <Check className="h-3 w-3" strokeWidth={2.7} />
                        )}
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-[13.5px] font-[520] text-[var(--ink-primary)]">
                            {task.title}
                          </span>
                          {task.status === "needs_review" && (
                            <span className="rounded-[5px] bg-[var(--tone-amber-bg)] px-1.5 py-[1px] text-[10.5px] font-[520] text-[var(--tone-amber-ink)]">
                              待确认
                            </span>
                          )}
                          {(task.tags ?? []).map((tagName) => {
                            const tagTone = getTagTone(tagName, eventTags);
                            return (
                              <span
                                key={tagName}
                                className="rounded-[5px] px-1.5 py-[1px] text-[10.5px] font-[540]"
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
                              className="inline-flex items-center gap-1 font-[500]"
                              style={{ color: tone.ink }}
                            >
                              <span
                                className="h-1.5 w-1.5 rounded-full"
                                style={{ backgroundColor: tone.ink }}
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
                        className={`tabular-nums shrink-0 rounded-[6px] px-2 py-0.5 text-[11.5px] font-[520] ${
                          cd.urgency === "overdue" || cd.urgency === "urgent"
                            ? "bg-[var(--tone-danger-bg)] text-[var(--tone-danger-ink)]"
                            : cd.urgency === "soon"
                              ? "bg-[var(--tone-amber-bg)] text-[var(--tone-amber-ink)]"
                              : "text-[var(--ink-muted)]"
                        }`}
                      >
                        {cd.label}
                      </span>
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
