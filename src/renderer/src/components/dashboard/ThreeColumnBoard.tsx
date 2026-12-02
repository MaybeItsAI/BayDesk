import React, { useMemo } from "react";
import {
  CalendarClock,
  Check,
  Clock,
  Kanban,
  Pause,
  Play,
  Plus,
} from "lucide-react";
import {
  formatRemainingLabel,
  formatStartsInLabel,
  getEventLifecycle,
  getTaskTimeWindow,
  resolveEventKind,
} from "../../../../shared/eventModel";
import type {
  CourseScheduleItem,
  EventKind,
  TaskItem,
} from "../../../../shared/types";
import { formatYmd } from "../../lib/datetime";
import { getTonalSurface } from "../../lib/palette";
import { WidgetHeader, WidgetIconButton } from "./WidgetChrome";

interface ThreeColumnBoardProps {
  tasks: TaskItem[];
  timetable: CourseScheduleItem[];
  courses: string[];
  nowMs: number;
  selectedTaskId: string | null;
  onSelectTask: (taskId: string) => void;
  onToggleComplete: (task: TaskItem) => void;
  onToggleInProgress: (task: TaskItem, nextInProgress: boolean) => void;
  onQuickCreate: () => void;
}

interface BoardEntry {
  id: string;
  eventKind: EventKind;
  task?: TaskItem;
  title: string;
  course: string | null;
  timeLabel: string;
  sortKey: number;
  progressPct?: number;
  tone: "normal" | "urgent" | "ongoing" | "completed" | "overdue" | "ended";
  canComplete: boolean;
}

function compactTimeLabel(label: string): string {
  return label
    .replace(/\s+/g, "")
    .replace(/^已逾期/, "逾")
    .replace(/小时/g, "h")
    .replace(/分钟/g, "m")
    .replace(/(\d+)h(\d+)m/, "$1h$2m")
    .replace(/(\d+)天(\d+)h/, "$1天$2h");
}

function parseClockMinutes(clock: string): number {
  const m = clock.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return 8 * 60;
  return Number(m[1]) * 60 + Number(m[2]);
}

function todayClockMs(today: Date, clockMin: number): number {
  return new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
    Math.floor(clockMin / 60),
    clockMin % 60,
    0,
    0
  ).getTime();
}

export const ThreeColumnBoard: React.FC<ThreeColumnBoardProps> = ({
  tasks,
  timetable,
  courses,
  nowMs,
  selectedTaskId,
  onSelectTask,
  onToggleComplete,
  onToggleInProgress,
  onQuickCreate,
}) => {
  const todayDate = useMemo(() => new Date(nowMs), [nowMs]);
  const todayYmd = formatYmd(todayDate);
  const isoWeekday = todayDate.getDay() === 0 ? 7 : todayDate.getDay();

  const { todoItems, ongoingItems, doneItems } = useMemo(() => {
    const todo: BoardEntry[] = [];
    const ongoing: BoardEntry[] = [];
    const done: BoardEntry[] = [];

    // 1. Today's timetable classes ("event": auto-starts, auto-ends)
    for (const cls of timetable) {
      if (cls.weekday !== isoWeekday) continue;
      const sMin = parseClockMinutes(cls.startTime);
      const eMin = Math.max(sMin + 30, parseClockMinutes(cls.endTime));
      const startMs = todayClockMs(todayDate, sMin);
      const endMs = todayClockMs(todayDate, eMin);

      if (nowMs >= endMs) {
        done.push({
          id: `cls-${cls.id}`,
          eventKind: "event",
          title: cls.course,
          course: cls.course,
          timeLabel: "已结束",
          sortKey: endMs,
          tone: "ended",
          canComplete: false,
        });
      } else if (nowMs >= startMs && nowMs < endMs) {
        const pct = Math.max(
          5,
          Math.min(100, Math.round(((nowMs - startMs) / Math.max(1, endMs - startMs)) * 100))
        );
        ongoing.push({
          id: `cls-${cls.id}`,
          eventKind: "event",
          title: cls.course,
          course: cls.course,
          timeLabel: formatRemainingLabel(endMs - nowMs),
          sortKey: endMs,
          progressPct: pct,
          tone: "ongoing",
          canComplete: false,
        });
      } else {
        todo.push({
          id: `cls-${cls.id}`,
          eventKind: "event",
          title: cls.course,
          course: cls.course,
          timeLabel: formatStartsInLabel(startMs - nowMs),
          sortKey: startMs,
          tone: startMs - nowMs <= 2 * 3600_000 ? "urgent" : "normal",
          canComplete: false,
        });
      }
    }

    // 2. Tasks & Scheduled Events
    for (const task of tasks) {
      if (task.status === "needs_review") continue;
      const kind = resolveEventKind(task);
      const win = getTaskTimeWindow(task);
      const lifecycle = getEventLifecycle(task, nowMs);

      if (lifecycle.stage === "ended" && win.dateKey && win.dateKey !== todayYmd) {
        continue;
      }

      if (lifecycle.stage === "ongoing") {
        ongoing.push({
          id: task.id,
          eventKind: kind,
          task,
          title: task.title,
          course: task.courseOrOrg,
          timeLabel: lifecycle.timeLabel,
          sortKey: win.endMs ?? win.dueMs ?? Number.MAX_SAFE_INTEGER,
          progressPct: lifecycle.progressPct,
          tone: "ongoing",
          canComplete: lifecycle.canComplete,
        });
      } else if (lifecycle.stage === "todo") {
        const targetMs = kind === "event" ? win.startMs : win.dueMs;
        const isSoon = targetMs !== null && targetMs - nowMs <= 24 * 3600_000;
        todo.push({
          id: task.id,
          eventKind: kind,
          task,
          title: task.title,
          course: task.courseOrOrg,
          timeLabel: lifecycle.timeLabel,
          sortKey: targetMs ?? Number.MAX_SAFE_INTEGER,
          tone: isSoon ? "urgent" : "normal",
          canComplete: lifecycle.canComplete,
        });
      } else if (lifecycle.stage === "overdue") {
        done.push({
          id: task.id,
          eventKind: kind,
          task,
          title: task.title,
          course: task.courseOrOrg,
          timeLabel: lifecycle.timeLabel,
          sortKey: -1_000_000_000_000 + (win.dueMs ?? 0),
          tone: "overdue",
          canComplete: true,
        });
      } else if (lifecycle.stage === "ended") {
        done.push({
          id: task.id,
          eventKind: kind,
          task,
          title: task.title,
          course: task.courseOrOrg,
          timeLabel: "已结束",
          sortKey: win.endMs ?? 0,
          tone: "ended",
          canComplete: false,
        });
      } else {
        done.push({
          id: task.id,
          eventKind: kind,
          task,
          title: task.title,
          course: task.courseOrOrg,
          timeLabel: "已完成",
          sortKey: Date.parse(task.updatedAt) || 0,
          tone: "completed",
          canComplete: true,
        });
      }
    }

    todo.sort((a, b) => a.sortKey - b.sortKey);
    ongoing.sort((a, b) => a.sortKey - b.sortKey);
    done.sort((a, b) => {
      const rank = (t: BoardEntry["tone"]) =>
        t === "overdue" ? 0 : t === "ended" ? 1 : 2;
      if (rank(a.tone) !== rank(b.tone)) return rank(a.tone) - rank(b.tone);
      return b.sortKey - a.sortKey;
    });

    return { todoItems: todo, ongoingItems: ongoing, doneItems: done };
  }, [tasks, timetable, isoWeekday, todayDate, todayYmd, nowMs]);

  function renderTodoRow(entry: BoardEntry) {
    const selected = Boolean(entry.task && selectedTaskId === entry.task.id);
    const tonal = entry.course ? getTonalSurface(entry.course, courses) : null;

    return (
      <div
        key={entry.id}
        className={`group flex items-center justify-between gap-1 rounded-[10px] px-1.5 py-1.5 transition-colors ${
          selected
            ? "bg-[var(--accent-soft)]/65"
            : "bg-[var(--surface-card)] hover:bg-[var(--surface-card)]/90"
        }`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          {entry.canComplete && entry.task ? (
            <button
              type="button"
              onClick={() => onToggleComplete(entry.task!)}
              aria-label={`完成 ${entry.title}`}
              className="flex h-[14px] w-[14px] shrink-0 items-center justify-center rounded-full border-[1.5px] border-[var(--border-strong)] text-transparent transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] cursor-pointer"
            >
              <Check className="h-2.5 w-2.5" strokeWidth={2.9} />
            </button>
          ) : (
            <span
              style={{ backgroundColor: tonal ? tonal.bar : "var(--accent)" }}
              className="flex h-[14px] w-[14px] shrink-0 items-center justify-center rounded-[4px] text-white opacity-85"
            >
              <CalendarClock className="h-2.5 w-2.5" strokeWidth={2.3} />
            </span>
          )}

          <button
            type="button"
            disabled={!entry.task}
            onClick={() => entry.task && onSelectTask(entry.task.id)}
            title={entry.title}
            className={`min-w-0 flex-1 truncate text-left text-[11.5px] font-medium text-[var(--ink-primary)] ${
              entry.task ? "cursor-pointer" : "cursor-default"
            }`}
          >
            {entry.title}
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {entry.canComplete && entry.task && (
            <button
              type="button"
              onClick={() => onToggleInProgress(entry.task!, true)}
              title="开始"
              aria-label={`开始 ${entry.title}`}
              className="hidden h-4.5 w-4.5 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white group-hover:flex cursor-pointer"
            >
              <Play className="h-2.5 w-2.5 fill-current" />
            </button>
          )}
          <span
            title={entry.timeLabel}
            className={`tabular-nums text-[10px] font-medium ${
              entry.tone === "urgent"
                ? "text-[var(--tone-amber-ink)]"
                : "text-[var(--ink-muted)]"
            }`}
          >
            {compactTimeLabel(entry.timeLabel)}
          </span>
        </div>
      </div>
    );
  }

  function renderOngoingRow(entry: BoardEntry) {
    const selected = Boolean(entry.task && selectedTaskId === entry.task.id);

    return (
      <div
        key={entry.id}
        className={`group rounded-[10px] px-1.5 py-1.5 transition-colors ${
          selected
            ? "bg-[var(--accent-soft)]/65"
            : "bg-[var(--surface-card)] ring-1 ring-[var(--accent)]/25"
        }`}
      >
        <div className="flex items-center justify-between gap-1">
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            {entry.canComplete && entry.task ? (
              <button
                type="button"
                onClick={() => onToggleComplete(entry.task!)}
                aria-label={`完成 ${entry.title}`}
                className="flex h-[14px] w-[14px] shrink-0 items-center justify-center rounded-full border-[1.5px] border-[var(--accent)] text-transparent hover:bg-[var(--accent)] hover:text-white cursor-pointer"
              >
                <Check className="h-2.5 w-2.5" strokeWidth={2.9} />
              </button>
            ) : (
              <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--accent)]" />
            )}

            <button
              type="button"
              disabled={!entry.task}
              onClick={() => entry.task && onSelectTask(entry.task.id)}
              title={entry.title}
              className={`min-w-0 flex-1 truncate text-left text-[11.5px] font-semibold text-[var(--ink-primary)] ${
                entry.task ? "cursor-pointer" : "cursor-default"
              }`}
            >
              {entry.title}
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {entry.canComplete && entry.task && (
              <button
                type="button"
                onClick={() => onToggleInProgress(entry.task!, false)}
                title="暂停"
                aria-label="暂停"
                className="hidden h-4.5 w-4.5 items-center justify-center rounded-full bg-[var(--surface-tonal)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] group-hover:flex cursor-pointer"
              >
                <Pause className="h-2.5 w-2.5" strokeWidth={2.4} />
              </button>
            )}
            <span
              title={entry.timeLabel}
              className="tabular-nums text-[10px] font-semibold text-[var(--accent-ink)]"
            >
              {compactTimeLabel(entry.timeLabel)}
            </span>
          </div>
        </div>

        {typeof entry.progressPct === "number" && (
          <div className="mt-1.5 h-[3px] w-full overflow-hidden rounded-full bg-[var(--surface-tonal)]">
            <div
              style={{ width: `${entry.progressPct}%` }}
              className="h-full rounded-full bg-[var(--accent)]"
            />
          </div>
        )}
      </div>
    );
  }

  function renderDoneRow(entry: BoardEntry) {
    const isOverdue = entry.tone === "overdue";
    const isEnded = entry.tone === "ended";

    return (
      <div
        key={entry.id}
        className={`flex items-center justify-between gap-1 rounded-[10px] px-1.5 py-1.5 ${
          isOverdue
            ? "bg-[var(--tone-danger-bg)]/70"
            : "bg-[var(--surface-card)]/75"
        }`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          {isOverdue && entry.task ? (
            <button
              type="button"
              onClick={() => onToggleComplete(entry.task!)}
              aria-label={`完成 ${entry.title}`}
              className="flex h-[14px] w-[14px] shrink-0 items-center justify-center rounded-full border-[1.5px] border-[var(--tone-danger-bar)] text-transparent hover:bg-[var(--tone-danger-bar)] hover:text-white cursor-pointer"
            >
              <Check className="h-2.5 w-2.5" strokeWidth={2.9} />
            </button>
          ) : isEnded ? (
            <Clock
              className="h-3.5 w-3.5 shrink-0 text-[var(--ink-faint)]"
              strokeWidth={2}
            />
          ) : entry.task ? (
            <button
              type="button"
              onClick={() => onToggleComplete(entry.task!)}
              aria-label={`撤销 ${entry.title}`}
              className="flex h-[14px] w-[14px] shrink-0 items-center justify-center rounded-full bg-[var(--tone-success-bg)] text-[var(--tone-success-ink)] cursor-pointer"
            >
              <Check className="h-2.5 w-2.5" strokeWidth={2.9} />
            </button>
          ) : null}

          <button
            type="button"
            disabled={!entry.task}
            onClick={() => entry.task && onSelectTask(entry.task.id)}
            title={entry.title}
            className={`min-w-0 flex-1 truncate text-left text-[11.5px] ${
              entry.task ? "cursor-pointer" : "cursor-default"
            } ${
              isOverdue
                ? "font-medium text-[var(--tone-danger-ink)]"
                : isEnded
                  ? "text-[var(--ink-muted)]"
                  : "text-[var(--ink-faint)] line-through"
            }`}
          >
            {entry.title}
          </button>
        </div>

        <span
          title={entry.timeLabel}
          className={`tabular-nums shrink-0 text-[10px] font-medium ${
            isOverdue
              ? "font-semibold text-[var(--tone-danger-ink)]"
              : isEnded
                ? "text-[var(--ink-faint)]"
                : "text-[var(--tone-success-ink)]"
          }`}
        >
          {compactTimeLabel(entry.timeLabel)}
        </span>
      </div>
    );
  }

  return (
    <div className="native-widget flex h-full min-h-0 flex-col p-3.5">
      <WidgetHeader
        icon={<Kanban className="h-3.5 w-3.5" strokeWidth={2.1} />}
        title="今日看板"
        className="mb-2"
        actions={
          <WidgetIconButton label="新建" onClick={onQuickCreate}>
            <Plus className="h-4 w-4" strokeWidth={2.1} />
          </WidgetIconButton>
        }
      />

      {/* Three Equal Columns: 今日待做 | 正在进行 | 已完成 */}
      <div data-no-drag="true" className="grid min-h-0 flex-1 grid-cols-3 gap-1.5">
        <div className="flex min-h-0 flex-col rounded-[13px] bg-[var(--surface-subtle)] p-1.5">
          <div className="mb-1 flex shrink-0 items-center justify-between px-1">
            <span className="text-[11px] font-semibold text-[var(--ink-secondary)]">
              今日待做
            </span>
            <span className="tabular-nums text-[10.5px] font-semibold text-[var(--ink-faint)]">
              {todoItems.length}
            </span>
          </div>
          <div className="min-h-0 flex-1 space-y-1 overflow-y-auto">
            {todoItems.length === 0 ? (
              <div className="flex h-full items-center justify-center text-[11.5px] text-[var(--ink-faint)]">
                暂无
              </div>
            ) : (
              todoItems.map(renderTodoRow)
            )}
          </div>
        </div>

        <div className="flex min-h-0 flex-col rounded-[13px] bg-[var(--surface-subtle)] p-1.5">
          <div className="mb-1 flex shrink-0 items-center justify-between px-1">
            <span className="text-[11px] font-semibold text-[var(--ink-secondary)]">
              正在进行
            </span>
            <span className="tabular-nums text-[10.5px] font-semibold text-[var(--ink-faint)]">
              {ongoingItems.length}
            </span>
          </div>
          <div className="min-h-0 flex-1 space-y-1 overflow-y-auto">
            {ongoingItems.length === 0 ? (
              <div className="flex h-full items-center justify-center text-[11.5px] text-[var(--ink-faint)]">
                暂无
              </div>
            ) : (
              ongoingItems.map(renderOngoingRow)
            )}
          </div>
        </div>

        <div className="flex min-h-0 flex-col rounded-[13px] bg-[var(--surface-subtle)] p-1.5">
          <div className="mb-1 flex shrink-0 items-center justify-between px-1">
            <span className="text-[11px] font-semibold text-[var(--ink-secondary)]">
              已完成
            </span>
            <span className="tabular-nums text-[10.5px] font-semibold text-[var(--ink-faint)]">
              {doneItems.length}
            </span>
          </div>
          <div className="min-h-0 flex-1 space-y-1 overflow-y-auto">
            {doneItems.length === 0 ? (
              <div className="flex h-full items-center justify-center text-[11.5px] text-[var(--ink-faint)]">
                暂无
              </div>
            ) : (
              doneItems.map(renderDoneRow)
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
