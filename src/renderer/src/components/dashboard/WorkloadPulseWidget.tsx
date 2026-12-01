import React, { useMemo } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  FolderOpen,
  StickyNote,
  UserCheck,
} from "lucide-react";
import type { TaskItem } from "../../../../shared/types";
import { buildDailyWorkload } from "../../lib/timeline";

interface WorkloadPulseWidgetProps {
  tasks: TaskItem[];
  coursesCount: number;
  archivedFilesCount: number;
  filledProfileCount: number;
  notesCount: number;
  nowMs: number;
  embedded?: boolean;
  onSelectDay: (dateKey: string) => void;
  onOpenCourses: () => void;
  onOpenFiles: () => void;
  onOpenProfile: () => void;
}

export const WorkloadPulseWidget: React.FC<WorkloadPulseWidgetProps> = ({
  tasks,
  coursesCount,
  archivedFilesCount,
  filledProfileCount,
  notesCount,
  nowMs,
  embedded = false,
  onSelectDay,
  onOpenCourses,
  onOpenFiles,
  onOpenProfile,
}) => {
  const days = useMemo(() => buildDailyWorkload(tasks, nowMs, 14), [tasks, nowMs]);

  const peakDay = useMemo(() => {
    let best = days[0] ?? null;
    for (const cell of days) {
      if (!best || cell.count > best.count) {
        best = cell;
      }
    }
    return best && best.count > 0 ? best : null;
  }, [days]);

  const total14d = useMemo(
    () => days.reduce((sum, cell) => sum + cell.count, 0),
    [days]
  );

  return (
    <section className={embedded ? "" : "widget-card p-4.5"}>
      <div className="grid grid-cols-1 items-center gap-4 xl:grid-cols-[minmax(0,1fr)_auto]">
        {/* Left: 14-Day DDL Heat Strip */}
        <div className="min-w-0">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {!embedded && (
                <h2 className="text-[14px] font-semibold text-[var(--ink-primary)]">
                  未来 14 天学业负载
                </h2>
              )}
              <span className="tabular-nums rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-[11px] font-medium text-[var(--ink-muted)]">
                未来 14 天共 {total14d} 项
              </span>
            </div>

            {peakDay && peakDay.count >= 2 && (
              <button
                type="button"
                onClick={() => onSelectDay(peakDay.dateKey)}
                className={`inline-flex items-center gap-1 rounded-[6px] px-2 py-0.5 text-[11px] font-[540] transition-opacity hover:opacity-85 cursor-pointer ${
                  peakDay.count >= 3
                    ? "bg-[var(--tone-danger-bg)] text-[var(--tone-danger-ink)]"
                    : "bg-[var(--tone-amber-bg)] text-[var(--tone-amber-ink)]"
                }`}
              >
                <AlertTriangle className="h-3 w-3 shrink-0" strokeWidth={2} />
                <span className="tabular-nums">
                  {peakDay.shortDate} 高峰 · {peakDay.count} 项 DDL
                </span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-7 gap-1.5 sm:grid-cols-14">
            {days.map((cell) => {
              const barColor =
                cell.intensity === 0
                  ? "bg-[var(--surface-muted)]"
                  : cell.intensity === 1
                    ? "bg-[var(--accent)]/55"
                    : cell.intensity === 2
                      ? "bg-[var(--tone-amber-dot)]/85"
                      : "bg-[var(--tone-danger-bar)]";
              const barHeight =
                cell.intensity === 0
                  ? "h-1.5"
                  : cell.intensity === 1
                    ? "h-3.5"
                    : cell.intensity === 2
                      ? "h-5.5"
                      : "h-7";

              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  onClick={() => onSelectDay(cell.dateKey)}
                  title={`${cell.dateKey}（周${cell.weekdayLabel}）：${cell.count} 项待办`}
                  className={`group flex flex-col items-center justify-end rounded-[8px] border px-1 py-1.5 transition-all cursor-pointer ${
                    cell.isToday
                      ? "border-[var(--accent)]/40 bg-[var(--accent-soft)]/50"
                      : "border-transparent bg-[var(--surface-subtle)]/75 hover:border-[var(--border-default)] hover:bg-[var(--surface-subtle)]"
                  }`}
                >
                  <div className="flex h-7 w-full items-end justify-center">
                    <span
                      className={`w-2.5 rounded-t-[3px] rounded-b-[2px] transition-all ${barColor} ${barHeight}`}
                    />
                  </div>
                  <span
                    className={`mt-1 tabular-nums text-[10px] leading-none font-[540] ${
                      cell.isToday
                        ? "text-[var(--accent-ink)]"
                        : "text-[var(--ink-muted)]"
                    }`}
                  >
                    {cell.isToday ? "今" : cell.weekdayLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: All-in-One Personal Workspace Quick Counters */}
        <div className="grid grid-cols-2 gap-2 border-t border-[var(--border-subtle)] pt-3 sm:grid-cols-4 xl:w-[320px] xl:grid-cols-2 xl:border-t-0 xl:border-l xl:pt-0 xl:pl-4">
          <button
            type="button"
            onClick={onOpenCourses}
            className="group flex items-center justify-between rounded-[9px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)]/65 px-3 py-2 text-left transition-colors hover:border-[var(--border-default)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <div>
              <div className="flex items-center gap-1 text-[11px] text-[var(--ink-muted)]">
                <BookOpen className="h-3 w-3" strokeWidth={1.9} />
                <span>课程空间</span>
              </div>
              <div className="mt-0.5 tabular-nums text-[15px] font-semibold text-[var(--ink-primary)]">
                {coursesCount}
              </div>
            </div>
            <ArrowUpRight className="h-3.5 w-3.5 text-[var(--ink-faint)] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[var(--accent)]" />
          </button>

          <button
            type="button"
            onClick={onOpenFiles}
            className="group flex items-center justify-between rounded-[9px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)]/65 px-3 py-2 text-left transition-colors hover:border-[var(--border-default)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <div>
              <div className="flex items-center gap-1 text-[11px] text-[var(--ink-muted)]">
                <FolderOpen className="h-3 w-3" strokeWidth={1.9} />
                <span>归档资料</span>
              </div>
              <div className="mt-0.5 tabular-nums text-[15px] font-semibold text-[var(--ink-primary)]">
                {archivedFilesCount}
              </div>
            </div>
            <ArrowUpRight className="h-3.5 w-3.5 text-[var(--ink-faint)] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[var(--accent)]" />
          </button>

          <button
            type="button"
            onClick={onOpenProfile}
            className="group flex items-center justify-between rounded-[9px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)]/65 px-3 py-2 text-left transition-colors hover:border-[var(--border-default)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <div>
              <div className="flex items-center gap-1 text-[11px] text-[var(--ink-muted)]">
                <UserCheck className="h-3 w-3" strokeWidth={1.9} />
                <span>资料卡片</span>
              </div>
              <div className="mt-0.5 tabular-nums text-[15px] font-semibold text-[var(--ink-primary)]">
                {filledProfileCount}
              </div>
            </div>
            <ArrowUpRight className="h-3.5 w-3.5 text-[var(--ink-faint)] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[var(--accent)]" />
          </button>

          <div className="flex items-center justify-between rounded-[9px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)]/65 px-3 py-2">
            <div>
              <div className="flex items-center gap-1 text-[11px] text-[var(--ink-muted)]">
                <StickyNote className="h-3 w-3" strokeWidth={1.9} />
                <span>随手便签</span>
              </div>
              <div className="mt-0.5 tabular-nums text-[15px] font-semibold text-[var(--ink-primary)]">
                {notesCount}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
