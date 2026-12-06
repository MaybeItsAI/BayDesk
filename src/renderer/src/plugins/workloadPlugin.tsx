import React, { useMemo, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import type {
  TaskItem,
  WorkloadCardActions,
  WorkloadCardData,
} from "../../../shared/types";
import { splitDueDatetime } from "../lib/datetime";
import { buildDailyWorkload } from "../lib/timeline";

export interface WorkloadGridCardProps {
  widthCols: number;
  data: WorkloadCardData;
  actions: WorkloadCardActions;
}

/**
 * Builtin plugin "baydesk.workload" — FreeformGrid card surface.
 * Consumes ONLY the narrow WorkloadCardData projection (task id, title, dueDatetime, status)
 * and explicit WorkloadCardActions; never accesses BayDeskStore or AppStateSnapshot.
 */
export const WorkloadPluginGridCard: React.FC<WorkloadGridCardProps> = ({
  widthCols,
  data,
  actions,
}) => {
  const spanDays = widthCols >= 7 ? 14 : 7;
  const days = useMemo(
    () => buildDailyWorkload(data.tasks as unknown as TaskItem[], data.nowMs, spanDays),
    [data.tasks, data.nowMs, spanDays]
  );
  const total = useMemo(() => days.reduce((s, d) => s + d.count, 0), [days]);
  const maxCount = useMemo(
    () => days.reduce((m, d) => Math.max(m, d.count), 0),
    [days]
  );

  return (
    <div className="m3-card-tertiary native-widget-tonal flex h-full flex-col justify-between p-5">
      <div className="flex items-baseline justify-between gap-2">
        <div className="flex min-w-0 items-baseline gap-2">
          <span className="truncate text-[15px] font-semibold tracking-[-0.015em]">
            本周负载
          </span>
          <span
            style={{ color: "var(--surface-tertiary-muted)" }}
            className="text-[11.5px] font-medium"
          >
            未来 {spanDays} 天
          </span>
        </div>
        <div className="flex shrink-0 items-baseline gap-1">
          <span className="tabular-nums text-[28px] leading-none font-bold tracking-[-0.04em]">
            {total}
          </span>
          <span
            style={{ color: "var(--surface-tertiary-muted)" }}
            className="text-[11.5px] font-semibold"
          >
            项
          </span>
        </div>
      </div>

      <div data-no-drag="true" className="flex min-h-0 flex-1 flex-col justify-end pt-1">
        <div
          className="grid items-end gap-2 pb-1.5"
          style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}
        >
          {days.map((cell) => {
            const denom = Math.max(2, maxCount);
            const pct =
              cell.count === 0
                ? 0
                : Math.max(36, Math.round((cell.count / denom) * 100));
            return (
              <button
                key={cell.dateKey}
                type="button"
                onClick={() => actions.openScheduleDay(cell.dateKey)}
                title={`${cell.shortDate} · ${cell.count} 项截止`}
                className="m3-press group flex flex-col items-center justify-end gap-1 cursor-pointer"
              >
                {spanDays <= 7 && (
                  <span
                    style={{ color: "var(--surface-tertiary-muted)" }}
                    className={`tabular-nums h-3.5 text-[11px] leading-none font-bold transition-opacity ${
                      cell.count > 0
                        ? "opacity-90"
                        : "opacity-0 group-hover:opacity-65"
                    }`}
                  >
                    {cell.count}
                  </span>
                )}
                <div className="flex h-11 w-full items-end justify-center">
                  <span
                    style={{
                      height: cell.count === 0 ? "5px" : `${pct}%`,
                      backgroundColor:
                        cell.count === 0
                          ? "color-mix(in srgb, var(--surface-tertiary-on-container) 14%, transparent)"
                          : cell.count >= 3
                            ? "var(--surface-tertiary-accent)"
                            : cell.count === 2
                              ? "color-mix(in srgb, var(--surface-tertiary-accent) 78%, transparent)"
                              : "color-mix(in srgb, var(--surface-tertiary-accent) 48%, transparent)",
                    }}
                    className="w-[13px] rounded-full transition-all duration-300 group-hover:brightness-95"
                  />
                </div>
              </button>
            );
          })}
        </div>

        <div
          className="mt-1 grid gap-2"
          style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}
        >
          {days.map((cell) => (
            <button
              key={`lbl-${cell.dateKey}`}
              type="button"
              onClick={() => actions.openScheduleDay(cell.dateKey)}
              className="flex justify-center cursor-pointer"
            >
              <span
                className={`tabular-nums flex h-5 min-w-[20px] items-center justify-center rounded-full px-1 text-[11px] leading-none font-semibold transition-colors ${
                  cell.isToday
                    ? "bg-[var(--surface-tertiary-accent)] text-[var(--on-tertiary-accent)]"
                    : "opacity-70 hover:opacity-100"
                }`}
              >
                {cell.isToday ? "今" : cell.weekdayLabel}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

export interface WorkloadWorkspaceViewProps {
  data: WorkloadCardData;
  actions: WorkloadCardActions;
  enterClassName?: string;
}

/**
 * Builtin plugin "baydesk.workload" — WorkspacePanel detail surface.
 * Preserves the exact visual design and interactive behavior of the original Module 4.
 */
export const WorkloadPluginWorkspaceView: React.FC<WorkloadWorkspaceViewProps> = ({
  data,
  actions,
  enterClassName = "",
}) => {
  const [workloadSpan, setWorkloadSpan] = useState<7 | 14>(7);
  const [pickedDayKey, setPickedDayKey] = useState<string | null>(null);

  const workloadDays = useMemo(
    () => buildDailyWorkload(data.tasks as unknown as TaskItem[], data.nowMs, workloadSpan),
    [data.tasks, data.nowMs, workloadSpan]
  );
  const workloadTotal = useMemo(
    () => workloadDays.reduce((s, d) => s + d.count, 0),
    [workloadDays]
  );
  const pickedDayTasks = useMemo(() => {
    const targetKey = pickedDayKey ?? workloadDays[0]?.dateKey;
    if (!targetKey) return [];
    return data.tasks.filter((t) => {
      if (t.status === "completed") return false;
      const { date } = splitDueDatetime(t.dueDatetime);
      return date === targetKey;
    });
  }, [data.tasks, pickedDayKey, workloadDays]);

  return (
    <div key="workload" className={`${enterClassName} flex min-h-0 flex-1 flex-col gap-4`}>
      <div className="m3-card-tertiary shrink-0 rounded-[var(--radius-lg)] p-4.5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-2">
            <span className="tabular-nums text-[28px] leading-none font-bold tracking-[-0.04em]">
              {workloadTotal}
            </span>
            <span className="text-[12.5px] font-semibold opacity-75">
              未来 {workloadSpan} 天待办
            </span>
          </div>
          <div className="flex items-center gap-1 rounded-full bg-white/45 p-0.5 dark:bg-black/25">
            {([7, 14] as const).map((span) => (
              <button
                key={span}
                type="button"
                onClick={() => setWorkloadSpan(span)}
                className={`h-6.5 rounded-full px-2.5 text-[11.5px] font-semibold cursor-pointer ${
                  workloadSpan === span
                    ? "bg-[var(--surface-card)] text-[var(--ink-primary)] shadow-[var(--shadow-xs)]"
                    : "opacity-75 hover:opacity-100"
                }`}
              >
                {span}天
              </button>
            ))}
          </div>
        </div>

        <div
          className={`grid gap-1.5 ${
            workloadSpan === 7 ? "grid-cols-7" : "grid-cols-7 sm:grid-cols-14"
          }`}
        >
          {workloadDays.map((day) => {
            const selected = (pickedDayKey ?? workloadDays[0]?.dateKey) === day.dateKey;
            const barH =
              day.intensity === 0
                ? "h-2"
                : day.intensity === 1
                  ? "h-6"
                  : day.intensity === 2
                    ? "h-10"
                    : "h-14";
            return (
              <button
                key={day.dateKey}
                type="button"
                onClick={() => setPickedDayKey(day.dateKey)}
                onDoubleClick={() => actions.openScheduleDay(day.dateKey)}
                title={`${day.dateKey}（周${day.weekdayLabel}）：${day.count} 项`}
                className={`m3-press flex flex-col items-center justify-end gap-1.5 rounded-[var(--radius-md)] px-1 py-2 cursor-pointer ${
                  selected
                    ? "bg-white/65 ring-1.5 ring-[var(--surface-tertiary-accent)] dark:bg-black/30"
                    : "hover:bg-white/35 dark:hover:bg-black/20"
                }`}
              >
                <div className="flex h-14 items-end">
                  <span
                    style={{
                      backgroundColor:
                        day.intensity === 0
                          ? "color-mix(in srgb, var(--surface-tertiary-on-container) 18%, transparent)"
                          : day.intensity >= 3
                            ? "var(--tone-danger-bar)"
                            : "var(--surface-tertiary-accent)",
                    }}
                    className={`w-3 rounded-full transition-all ${barH}`}
                  />
                </div>
                <span className="tabular-nums text-[11px] font-semibold">
                  {day.isToday ? "今" : day.weekdayLabel}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col rounded-[var(--radius-lg)] bg-[var(--surface-subtle)] p-4">
        <div className="mb-2.5 flex shrink-0 items-center justify-between gap-2">
          <span className="tabular-nums text-[13px] font-semibold text-[var(--ink-primary)]">
            {pickedDayKey ?? workloadDays[0]?.dateKey} 截止事项（{pickedDayTasks.length}）
          </span>
          <button
            type="button"
            onClick={() =>
              actions.openScheduleDay(pickedDayKey ?? workloadDays[0]?.dateKey ?? "")
            }
            className="m3-press inline-flex items-center gap-1 rounded-full bg-[var(--surface-card)] px-3 py-1 text-[11.5px] font-semibold text-[var(--accent-ink)] shadow-[var(--shadow-xs)] cursor-pointer"
          >
            <span>在日程查看</span>
            <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2.1} />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto">
          {pickedDayTasks.length === 0 ? (
            <div className="flex h-full items-center justify-center text-[12.5px] text-[var(--ink-faint)]">
              这一天没有截止事项
            </div>
          ) : (
            pickedDayTasks.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => actions.openTask(t.id)}
                className="m3-list-row flex w-full items-center justify-between gap-2 rounded-[var(--radius-md)] bg-[var(--surface-card)] px-3.5 text-left shadow-[var(--shadow-xs)] hover:bg-[var(--surface-tonal)] cursor-pointer"
              >
                <span className="truncate text-[13px] font-medium text-[var(--ink-primary)]">
                  {t.title}
                </span>
                <span className="tabular-nums shrink-0 text-[11.5px] text-[var(--ink-muted)]">
                  {splitDueDatetime(t.dueDatetime).time || "全天"}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
