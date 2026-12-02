import React, { useMemo, useState } from "react";
import {
  CalendarClock,
  Check,
  Clock,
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
import type { GridWidgetItem } from "../../lib/gridLayout";
import { getTonalSurface } from "../../lib/palette";
import { WidgetHeader, WidgetIconButton } from "./WidgetChrome";

interface ThreeColumnBoardProps {
  item?: GridWidgetItem;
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

type LaneKey = "todo" | "ongoing" | "done";

function cleanTimeLabel(label: string): string {
  return label
    .replace(/\s+/g, " ")
    .replace(/^已逾期\s*/, "逾期 ")
    .replace(/小时/g, "时")
    .replace(/分钟/g, "分")
    .trim();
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
  item,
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
  const [narrowLane, setNarrowLane] = useState<LaneKey>("todo");
  const todayDate = useMemo(() => new Date(nowMs), [nowMs]);
  const todayYmd = formatYmd(todayDate);
  const isoWeekday = todayDate.getDay() === 0 ? 7 : todayDate.getDay();
  const isNarrow = (item?.w ?? 7) <= 5;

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
        className={`group flex items-center justify-between gap-2 rounded-[14px] px-2.5 py-2 transition-colors ${
          selected
            ? "bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)]"
            : "bg-[var(--surface-card)] shadow-[var(--shadow-xs)] hover:bg-[var(--surface-card)]/85"
        }`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {entry.canComplete && entry.task ? (
            <button
              type="button"
              onClick={() => onToggleComplete(entry.task!)}
              aria-label={`完成 ${entry.title}`}
              className="m3-press flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-[1.75px] border-[var(--border-strong)] text-transparent transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] cursor-pointer"
            >
              <Check className="h-3 w-3" strokeWidth={2.8} />
            </button>
          ) : (
            <span
              style={{
                backgroundColor: tonal ? tonal.bg : "var(--surface-secondary-container)",
                color: tonal ? tonal.ink : "var(--accent)",
              }}
              className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full"
            >
              <CalendarClock className="h-2.5 w-2.5" strokeWidth={2.3} />
            </span>
          )}

          <button
            type="button"
            disabled={!entry.task}
            onClick={() => entry.task && onSelectTask(entry.task.id)}
            title={entry.title}
            className={`min-w-0 flex-1 truncate text-left text-[13px] font-medium text-[var(--ink-primary)] ${
              entry.task ? "cursor-pointer" : "cursor-default"
            }`}
          >
            {entry.title}
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {entry.canComplete && entry.task && (
            <button
              type="button"
              onClick={() => onToggleInProgress(entry.task!, true)}
              title="开始专注"
              aria-label={`开始 ${entry.title}`}
              className="m3-press hidden h-6 w-6 items-center justify-center rounded-full bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)] hover:bg-[var(--accent)] hover:text-white group-hover:flex cursor-pointer"
            >
              <Play className="h-2.5 w-2.5 fill-current" />
            </button>
          )}
          <span
            title={entry.timeLabel}
            className={`tabular-nums text-[11px] font-medium ${
              entry.tone === "urgent"
                ? "rounded-full bg-[var(--tone-amber-bg)] px-1.5 py-0.5 font-semibold text-[var(--tone-amber-ink)]"
                : "text-[var(--ink-muted)]"
            }`}
          >
            {cleanTimeLabel(entry.timeLabel)}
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
        className={`group rounded-[14px] px-3 py-2 transition-colors ${
          selected
            ? "bg-[var(--accent-soft-strong)] ring-1.5 ring-[var(--accent)]"
            : "bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)]"
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            {entry.canComplete && entry.task ? (
              <button
                type="button"
                onClick={() => onToggleComplete(entry.task!)}
                aria-label={`完成 ${entry.title}`}
                className="m3-press flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-[1.75px] border-[var(--accent)] bg-[var(--surface-card)]/70 text-transparent hover:bg-[var(--accent)] hover:text-white cursor-pointer"
              >
                <Check className="h-3 w-3" strokeWidth={2.8} />
              </button>
            ) : (
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--accent)] ring-3 ring-[var(--accent)]/20" />
            )}

            <button
              type="button"
              disabled={!entry.task}
              onClick={() => entry.task && onSelectTask(entry.task.id)}
              title={entry.title}
              className={`min-w-0 flex-1 truncate text-left text-[13px] font-semibold text-[var(--surface-primary-on-container)] ${
                entry.task ? "cursor-pointer" : "cursor-default"
              }`}
            >
              {entry.title}
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {entry.canComplete && entry.task && (
              <button
                type="button"
                onClick={() => onToggleInProgress(entry.task!, false)}
                title="暂停"
                aria-label="暂停"
                className="m3-press hidden h-6 w-6 items-center justify-center rounded-full bg-[var(--surface-card)]/75 text-[var(--surface-primary-on-container)] hover:bg-[var(--surface-card)] group-hover:flex cursor-pointer"
              >
                <Pause className="h-2.5 w-2.5" strokeWidth={2.4} />
              </button>
            )}
            <span
              title={entry.timeLabel}
              className="tabular-nums text-[11px] font-semibold text-[var(--surface-primary-muted)]"
            >
              {cleanTimeLabel(entry.timeLabel)}
            </span>
          </div>
        </div>

        {typeof entry.progressPct === "number" && (
          <div className="mt-2 h-[4px] w-full overflow-hidden rounded-full bg-[var(--surface-card)]/55">
            <div
              style={{ width: `${entry.progressPct}%` }}
              className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-500"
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
        className={`flex items-center justify-between gap-2 rounded-[14px] px-2.5 py-2 transition-colors ${
          isOverdue
            ? "bg-[var(--tone-danger-bg)] text-[var(--tone-danger-ink)]"
            : "hover:bg-[var(--surface-tonal)]/60"
        }`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {isOverdue && entry.task ? (
            <button
              type="button"
              onClick={() => onToggleComplete(entry.task!)}
              aria-label={`完成 ${entry.title}`}
              className="m3-press flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-[1.75px] border-[var(--tone-danger-bar)] text-transparent hover:bg-[var(--tone-danger-bar)] hover:text-white cursor-pointer"
            >
              <Check className="h-3 w-3" strokeWidth={2.8} />
            </button>
          ) : isEnded ? (
            <Clock
              className="h-4 w-4 shrink-0 text-[var(--ink-faint)]"
              strokeWidth={2}
            />
          ) : entry.task ? (
            <button
              type="button"
              onClick={() => onToggleComplete(entry.task!)}
              aria-label={`撤销 ${entry.title}`}
              className="m3-press flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full bg-[var(--tone-success-bg)] text-[var(--tone-success-ink)] cursor-pointer"
            >
              <Check className="h-3 w-3" strokeWidth={2.8} />
            </button>
          ) : null}

          <button
            type="button"
            disabled={!entry.task}
            onClick={() => entry.task && onSelectTask(entry.task.id)}
            title={entry.title}
            className={`min-w-0 flex-1 truncate text-left text-[13px] ${
              entry.task ? "cursor-pointer" : "cursor-default"
            } ${
              isOverdue
                ? "font-medium text-[var(--tone-danger-ink)]"
                : isEnded
                  ? "text-[var(--ink-muted)]"
                  : "text-[var(--ink-muted)] line-through opacity-75"
            }`}
          >
            {entry.title}
          </button>
        </div>

        <span
          title={entry.timeLabel}
          className={`tabular-nums shrink-0 text-[11px] font-medium ${
            isOverdue
              ? "font-semibold text-[var(--tone-danger-ink)]"
              : isEnded
                ? "text-[var(--ink-faint)]"
                : "text-[var(--tone-success-ink)]"
          }`}
        >
          {cleanTimeLabel(entry.timeLabel)}
        </span>
      </div>
    );
  }

  const lanes: Array<{
    key: LaneKey;
    label: string;
    dotColor: string;
    items: BoardEntry[];
    render: (entry: BoardEntry) => React.ReactNode;
    emptyText: string;
  }> = [
    {
      key: "todo",
      label: "今日待做",
      dotColor: "var(--ink-muted)",
      items: todoItems,
      render: renderTodoRow,
      emptyText: "今日清闲",
    },
    {
      key: "ongoing",
      label: "正在进行",
      dotColor: "var(--accent)",
      items: ongoingItems,
      render: renderOngoingRow,
      emptyText: "暂无进行项",
    },
    {
      key: "done",
      label: "已完成",
      dotColor: "var(--tone-success-ink)",
      items: doneItems,
      render: renderDoneRow,
      emptyText: "暂无记录",
    },
  ];

  const activeLaneIdx = lanes.findIndex((l) => l.key === narrowLane);
  const currentNarrowLane = lanes[Math.max(0, activeLaneIdx)];

  return (
    <div className="native-widget flex h-full min-h-0 flex-col p-5">
      <WidgetHeader
        title="今日看板"
        count={todoItems.length + ongoingItems.length}
        className={isNarrow ? "mb-2.5" : "mb-3"}
        actions={
          <WidgetIconButton label="新建待办" onClick={onQuickCreate}>
            <Plus className="h-[17px] w-[17px]" strokeWidth={2.1} />
          </WidgetIconButton>
        }
      />

      {isNarrow && (
        <div
          data-widget-control="true"
          className="ui-segmented relative mb-3 grid w-full shrink-0 grid-cols-3"
        >
          <span
            aria-hidden="true"
            style={{
              transform: `translate3d(${Math.max(0, activeLaneIdx) * 100}%, 0, 0)`,
              transition: "transform 280ms var(--motion-spatial)",
            }}
            className="pointer-events-none absolute top-[3px] bottom-[3px] left-[3px] w-[calc((100%-6px)/3)] rounded-full bg-[var(--surface-card)] shadow-[var(--shadow-xs)] will-change-transform"
          />
          {lanes.map((lane) => (
            <button
              key={lane.key}
              type="button"
              onClick={() => setNarrowLane(lane.key)}
              className={`relative z-10 flex h-[28px] items-center justify-center gap-1.5 rounded-full px-2 text-[12px] font-semibold transition-colors cursor-pointer ${
                narrowLane === lane.key
                  ? "text-[var(--ink-primary)]"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <span>
                {lane.key === "todo"
                  ? "待做"
                  : lane.key === "ongoing"
                    ? "进行中"
                    : "已完成"}
              </span>
              <span className="tabular-nums text-[11px] opacity-70">
                {lane.items.length}
              </span>
            </button>
          ))}
        </div>
      )}

      {isNarrow ? (
        <div
          data-no-drag="true"
          className="flex min-h-0 flex-1 flex-col rounded-[20px] bg-[var(--surface-subtle)] p-2.5"
        >
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto">
            {currentNarrowLane.items.length === 0 ? (
              <div className="flex h-full items-center justify-center text-[12.5px] text-[var(--ink-faint)]">
                {currentNarrowLane.emptyText}
              </div>
            ) : (
              currentNarrowLane.items.map(currentNarrowLane.render)
            )}
          </div>
        </div>
      ) : (
        <div data-no-drag="true" className="grid min-h-0 flex-1 grid-cols-3 gap-2.5">
          {lanes.map((lane) => (
            <div
              key={lane.key}
              className="flex min-h-0 flex-col rounded-[20px] bg-[var(--surface-subtle)] p-2.5"
            >
              <div className="mb-2 flex shrink-0 items-center justify-between px-1">
                <span className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--ink-secondary)]">
                  <span
                    style={{ backgroundColor: lane.dotColor }}
                    className="h-2 w-2 rounded-full"
                  />
                  <span>{lane.label}</span>
                </span>
                <span className="tabular-nums rounded-full bg-[var(--surface-tonal)] px-1.5 py-px text-[11px] font-semibold text-[var(--ink-muted)]">
                  {lane.items.length}
                </span>
              </div>
              <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto">
                {lane.items.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-[12px] text-[var(--ink-faint)]">
                    {lane.emptyText}
                  </div>
                ) : (
                  lane.items.map(lane.render)
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
