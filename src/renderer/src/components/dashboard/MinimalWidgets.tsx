import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  CalendarClock,
  Check,
  ChevronDown,
  Coffee,
  FileText,
  FolderOpen,
  FolderUp,
  Inbox,
  ListTodo,
  Loader2,
  Paperclip,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type {
  ArchiveRecord,
  CommitNoticeDecision,
  CourseScheduleItem,
  EventTag,
  InboxCandidate,
  NoticeCandidate,
  ScratchpadNote,
  TaskItem,
} from "../../../../shared/types";
import { formatYmd, getCountdownSummary } from "../../lib/datetime";
import { deriveCourseNames, isCourseTask } from "../../../../shared/courseFilter";
import { resolveEventKind } from "../../../../shared/eventModel";
import type { GridWidgetItem } from "../../lib/gridLayout";
import {
  classifyNoticeIngestResult,
  summarizeFileIngestResults,
} from "../../lib/noticeComposer";
import {
  buildDayTimeBlocks,
  groupTasksByTimeSection,
  matchesQuickFilter,
  type OverviewQuickFilter,
  type PostponePreset,
} from "../../lib/overview";
import { getTonalByIndex, getTonalSurface } from "../../lib/palette";
import { buildDailyWorkload } from "../../lib/timeline";
import { isImageFile, useNoticeComposer } from "../../lib/useNoticeComposer";
import { NoticeCandidatesPanel } from "../NoticeCandidatesPanel";
import { CandidatesDialog } from "./HeroWidget";
import { TaskActionCard } from "./TaskActionCard";
import {
  WidgetChipButton,
  WidgetEmpty,
  WidgetHeader,
  WidgetIconButton,
} from "./WidgetChrome";

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

const WEEKDAY_SHORT = ["", "周一", "周二", "周三", "周四", "周五", "周六", "周日"];

/* -------------------------------------------------------------------------- */
/* Minimalist SVG Hairline Progress Ring (for Course Tiles)                   */
/* -------------------------------------------------------------------------- */

const ProgressRing: React.FC<{
  percent: number;
  strokeColor: string;
  size?: number;
}> = ({ percent, strokeColor, size = 30 }) => {
  const strokeWidth = 2.6;
  const r = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, percent));
  const offset = circumference * (1 - clamped / 100);

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      aria-hidden="true"
      className="-rotate-90 shrink-0"
    >
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="currentColor"
        strokeOpacity={0.12}
        strokeWidth={strokeWidth}
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={strokeColor}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        className="transition-[stroke-dashoffset] duration-500"
      />
    </svg>
  );
};

/* -------------------------------------------------------------------------- */
/* 1. CourseTileWidget (Sculptural Numeral + SVG Ring + Morandi Tonal Matte)  */
/* -------------------------------------------------------------------------- */

interface CourseTileProps {
  item: GridWidgetItem;
  courses: string[];
  tasks: TaskItem[];
  archives: ArchiveRecord[];
  timetable: CourseScheduleItem[];
  selectedCourse: string | null;
  nowMs: number;
  onSelectCourse: (course: string) => void;
  onNavigateToCourses: () => void;
  onNavigateToFiles: () => void;
  onNavigateToSchedule: () => void;
  onQuickCreate: () => void;
}

export const CourseTileWidget: React.FC<CourseTileProps> = ({
  item,
  courses,
  tasks,
  archives,
  timetable,
  selectedCourse,
  nowMs,
  onSelectCourse,
  onNavigateToCourses,
  onNavigateToFiles,
  onNavigateToSchedule,
  onQuickCreate,
}) => {
  const allCourses = useMemo(
    () => deriveCourseNames(courses, tasks, archives, timetable),
    [courses, tasks, archives, timetable]
  );

  const boundCourse = useMemo(() => {
    if (item.config?.course) return item.config.course;
    if (typeof item.config?.courseIndex === "number") {
      return allCourses[item.config.courseIndex] ?? null;
    }
    return allCourses[0] ?? null;
  }, [item.config, allCourses]);

  const isExpanded = item.w >= 4 || item.h >= 3;
  const isCompactSquare = item.w <= 2;

  if (!boundCourse) {
    const idx = item.config?.courseIndex ?? 0;
    const tonal = getTonalByIndex(idx);

    return (
      <button
        type="button"
        onClick={onNavigateToCourses}
        style={{ backgroundColor: tonal.bg, color: tonal.ink }}
        className="native-widget-tonal m3-press flex h-full w-full flex-col justify-between p-5 text-left cursor-pointer"
      >
        <div className="flex items-start justify-between">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/60 dark:bg-white/10">
            <BookOpen className="h-4.5 w-4.5" strokeWidth={2.1} />
          </span>
          <ArrowUpRight className="h-4.5 w-4.5 opacity-60" strokeWidth={2.1} />
        </div>
        <div className="min-w-0 space-y-0.5">
          <div className="truncate text-[15px] font-bold tracking-[-0.015em]">
            添加课程
          </div>
          <div style={{ color: tonal.muted }} className="truncate text-[12px] font-medium">
            点击进入课程空间
          </div>
        </div>
      </button>
    );
  }

  const tonal = getTonalSurface(boundCourse, courses, item.config?.courseIndex ?? 0);
  const courseTasks = tasks.filter(
    (t) => t.courseOrOrg === boundCourse && isCourseTask(t)
  );
  const active = courseTasks
    .filter((t) => t.status !== "completed")
    .sort(
      (a, b) =>
        getCountdownSummary(a.dueDatetime, nowMs).sortKey -
        getCountdownSummary(b.dueDatetime, nowMs).sortKey
    );
  const completedCount = courseTasks.length - active.length;
  const progress =
    courseTasks.length > 0
      ? Math.round((completedCount / courseTasks.length) * 100)
      : 0;
  const nextTask = active[0] ?? null;
  const nextClass = timetable.find((c) => c.course === boundCourse) ?? null;
  const isSelected = selectedCourse === boundCourse;

  return (
    <button
      type="button"
      onClick={() => onSelectCourse(boundCourse)}
      style={{ backgroundColor: tonal.bg, color: tonal.ink }}
      className={`native-widget-tonal m3-press flex h-full w-full flex-col justify-between p-5 text-left cursor-pointer ${
        isSelected ? "ring-2 ring-[var(--accent)] ring-inset" : ""
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-baseline gap-1.5">
          <span className="tabular-nums text-[36px] leading-none font-bold tracking-[-0.045em]">
            {active.length}
          </span>
          {active.length > 0 && (
            <span style={{ color: tonal.muted }} className="text-[12px] font-semibold">
              待办
            </span>
          )}
        </div>
        <ProgressRing
          percent={progress > 0 ? progress : active.length > 0 ? 12 : 100}
          strokeColor={tonal.bar}
          size={isCompactSquare ? 28 : 34}
        />
      </div>

      <div className="min-w-0 space-y-1">
        <div className="truncate text-[15.5px] font-bold tracking-[-0.02em]">
          {boundCourse}
        </div>
        {isExpanded && (nextTask || nextClass) && (
          <div
            style={{ color: tonal.muted }}
            className="truncate text-[12px] font-medium"
          >
            {nextTask
              ? `${getCountdownSummary(nextTask.dueDatetime, nowMs).label} · ${nextTask.title}`
              : `${WEEKDAY_SHORT[nextClass!.weekday]} ${nextClass!.startTime}`}
          </div>
        )}
      </div>
    </button>
  );
};

/* -------------------------------------------------------------------------- */
/* 2. TodayWidget (Calm white card + vertical day rail + live "now" marker)   */
/* -------------------------------------------------------------------------- */

interface TodayWidgetProps {
  item: GridWidgetItem;
  tasks: TaskItem[];
  timetable: CourseScheduleItem[];
  courses: string[];
  nowMs: number;
  onSelectTask: (id: string) => void;
  onQuickCreateToday: (ymd: string) => void;
  onNavigateToSchedule: () => void;
}

function blockTone(
  block: { kind: "course" | "task"; course: string | null; statusTone: string; done: boolean },
  courses: string[]
): { bg: string; ink: string; bar: string } {
  if (block.done) {
    return { bg: "var(--surface-subtle)", ink: "var(--ink-faint)", bar: "var(--border-strong)" };
  }
  if (block.kind === "course") {
    const t = getTonalSurface(block.course, courses);
    return { bg: t.bg, ink: t.ink, bar: t.bar };
  }
  switch (block.statusTone) {
    case "overdue":
      return {
        bg: "var(--tone-danger-bg)",
        ink: "var(--tone-danger-ink)",
        bar: "var(--tone-danger-bar)",
      };
    case "urgent":
      return {
        bg: "var(--tone-amber-bg)",
        ink: "var(--tone-amber-ink)",
        bar: "var(--tone-amber-dot)",
      };
    case "review":
      return { bg: "var(--accent-soft)", ink: "var(--accent-ink)", bar: "var(--accent)" };
    default:
      return { bg: "var(--surface-tonal)", ink: "var(--ink-primary)", bar: "var(--ink-faint)" };
  }
}

export const TodayWidget: React.FC<TodayWidgetProps> = ({
  item,
  tasks,
  timetable,
  courses,
  nowMs,
  onSelectTask,
  onQuickCreateToday,
  onNavigateToSchedule,
}) => {
  const nowDate = useMemo(() => new Date(nowMs), [nowMs]);
  const todayYmd = formatYmd(nowDate);
  const nowMin = nowDate.getHours() * 60 + nowDate.getMinutes();
  const liveClock = `${pad2(nowDate.getHours())}:${pad2(nowDate.getMinutes())}`;

  const blocks = useMemo(
    () => buildDayTimeBlocks(tasks, timetable, todayYmd, nowMs),
    [tasks, timetable, todayYmd, nowMs]
  );

  const remaining = blocks.filter(
    (b) => !b.done && (b.allDay || b.endMinutes >= nowMin)
  ).length;

  const nextBlock = useMemo(
    () => blocks.find((b) => !b.done && (b.allDay || b.endMinutes >= nowMin)) ?? null,
    [blocks, nowMin]
  );

  const addButton = (
    <WidgetIconButton label="新建今日日程" onClick={() => onQuickCreateToday(todayYmd)}>
      <Plus className="h-4 w-4" strokeWidth={2.1} />
    </WidgetIconButton>
  );

  /* ---------- Compact (h <= 2): a single "up next" glance ---------- */
  if (item.h <= 2) {
    const tone = nextBlock ? blockTone(nextBlock, courses) : null;
    return (
      <div className="native-widget flex h-full flex-col justify-between p-5">
        <WidgetHeader
          title="接下来"
          count={remaining}
          actions={addButton}
        />
        {nextBlock && tone ? (
          <button
            type="button"
            onClick={() => nextBlock.taskId && onSelectTask(nextBlock.taskId)}
            className="flex min-w-0 items-center gap-2.5 text-left cursor-pointer"
          >
            <span style={{ backgroundColor: tone.bar }} className="h-8 w-[3px] shrink-0 rounded-full" />
            <div className="min-w-0">
              <div className="truncate text-[13.5px] font-semibold text-[var(--ink-primary)]">
                {nextBlock.title}
              </div>
              <div className="tabular-nums truncate text-[11.5px] text-[var(--ink-muted)]">
                {nextBlock.timeRange}
                {nextBlock.location ? ` · ${nextBlock.location}` : ""}
              </div>
            </div>
          </button>
        ) : (
          <div className="text-[12.5px] font-medium text-[var(--ink-faint)]">今天没有更多安排</div>
        )}
      </div>
    );
  }

  /* ---------- Full: vertical rail with live "now" marker ---------- */
  const timed = blocks.filter((b) => !b.allDay);
  const allDay = blocks.filter((b) => b.allDay);
  const currentId =
    timed.find((b) => !b.done && nowMin >= b.startMinutes && nowMin <= b.endMinutes)?.id ?? null;
  // Where to drop the "now" line: before the first timed block that hasn't started yet.
  const nowInsertIdx = currentId ? -1 : timed.findIndex((b) => b.startMinutes > nowMin);
  const showNowAtEnd = !currentId && timed.length > 0 && nowInsertIdx === -1;

  const nowMarker = (
    <div key="__now__" className="flex items-center gap-2 py-0.5">
      <span className="tabular-nums w-[38px] shrink-0 text-right text-[10.5px] font-bold text-[var(--accent)]">
        {liveClock}
      </span>
      <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--accent)] ring-[3px] ring-[var(--accent-soft)]" />
      <span className="h-[1.5px] flex-1 rounded-full bg-[var(--accent)]/45" />
    </div>
  );

  function renderBlock(block: (typeof blocks)[number]) {
    const tone = blockTone(block, courses);
    const isCurrent = block.id === currentId;
    const isPast = !block.allDay && !block.done && block.endMinutes < nowMin;
    const [start, end] = block.allDay ? ["全天", ""] : block.timeRange.split("-");

    const body = (
      <div className="flex w-full items-stretch gap-2">
        <div className="tabular-nums flex w-[38px] shrink-0 flex-col items-end pt-1.5 leading-tight">
          <span
            className={`text-[12px] font-semibold ${
              isCurrent ? "text-[var(--accent)]" : "text-[var(--ink-secondary)]"
            }`}
          >
            {start}
          </span>
          {end && <span className="text-[10.5px] text-[var(--ink-faint)]">{end}</span>}
        </div>
        <div
          style={{ backgroundColor: tone.bg }}
          className={`relative flex min-w-0 flex-1 items-center gap-2.5 overflow-hidden rounded-[var(--radius-sm)] py-2 pr-2.5 pl-3 transition-opacity ${
            isPast || block.done ? "opacity-55" : ""
          } ${isCurrent ? "ring-[1.5px] ring-[var(--accent)]/60" : ""}`}
        >
          <span
            style={{ backgroundColor: tone.bar }}
            className="absolute top-2 bottom-2 left-1.5 w-[3px] rounded-full"
          />
          <div className="min-w-0 flex-1 pl-1">
            <div
              style={{ color: tone.ink }}
              className={`truncate text-[13px] font-semibold ${block.done ? "line-through" : ""}`}
            >
              {block.title}
            </div>
            {(block.location || (block.kind === "task" && block.course)) && (
              <div className="truncate text-[11px] text-[var(--ink-muted)]">
                {block.location ?? block.course}
              </div>
            )}
          </div>
          {isCurrent && (
            <span className="shrink-0 rounded-full bg-[var(--accent)] px-1.5 py-px text-[11px] font-semibold text-[var(--on-accent)]">
              进行中
            </span>
          )}
          {!isCurrent && block.kind === "course" && !isPast && (
            <span style={{ color: tone.ink }} className="shrink-0 text-[11px] font-medium opacity-75">
              课程
            </span>
          )}
        </div>
      </div>
    );

    if (block.taskId) {
      return (
        <button
          key={block.id}
          type="button"
          onClick={() => onSelectTask(block.taskId!)}
          className="m3-press block w-full text-left cursor-pointer"
        >
          {body}
        </button>
      );
    }
    return <div key={block.id}>{body}</div>;
  }

  return (
    <div className="native-widget flex h-full flex-col p-5">
      <WidgetHeader
        title="今日安排"
        count={remaining}
        actions={addButton}
        className="mb-3"
      />

      <div data-no-drag="true" className="min-h-0 flex-1 overflow-y-auto pr-0.5">
        {blocks.length === 0 ? (
          <WidgetEmpty
            icon={<Coffee className="h-4 w-4" strokeWidth={1.9} />}
            title="暂无安排"
            compact
          />
        ) : (
          <div className="space-y-1.5">
            {allDay.map(renderBlock)}
            {timed.map((b, i) => (
              <React.Fragment key={b.id}>
                {i === nowInsertIdx && nowMarker}
                {renderBlock(b)}
              </React.Fragment>
            ))}
            {showNowAtEnd && nowMarker}
          </div>
        )}
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 3. TodoWidget (Grouped DDL Action List + Smooth 240ms Check-Pop)           */
/* -------------------------------------------------------------------------- */

interface TodoWidgetProps {
  item: GridWidgetItem;
  activeTasks: TaskItem[];
  completedTasks: TaskItem[];
  courses: string[];
  eventTags: EventTag[];
  nowMs: number;
  selectedTaskId: string | null;
  onSelectTask: (id: string) => void;
  onToggleComplete: (task: TaskItem) => void;
  onPostpone: (task: TaskItem, preset: PostponePreset) => void;
  onDelete: (task: TaskItem) => void;
  onOpenUrl: (url: string) => void;
  onQuickCreate: () => void;
}

const TODO_QUICK_FILTERS: ReadonlyArray<{ key: OverviewQuickFilter; label: string }> = [
  { key: "all", label: "全部" },
  { key: "today", label: "今日" },
  { key: "soon3d", label: "3日内" },
];

export const TodoWidget: React.FC<TodoWidgetProps> = ({
  item,
  activeTasks,
  completedTasks,
  courses,
  eventTags,
  nowMs,
  selectedTaskId,
  onSelectTask,
  onToggleComplete,
  onPostpone,
  onDelete,
  onOpenUrl,
  onQuickCreate,
}) => {
  const [quickFilter, setQuickFilter] = useState<OverviewQuickFilter>("all");
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [completingIds, setCompletingIds] = useState<Set<string>>(() => new Set());
  const [collapsingIds, setCollapsingIds] = useState<Set<string>>(() => new Set());
  const timersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);

  useEffect(
    () => () => {
      timersRef.current.forEach(clearTimeout);
    },
    []
  );

  const isWide = item.w >= 6 && item.h >= 4;
  const filtered = useMemo(() => {
    return activeTasks.filter((t) => {
      if (quickFilter !== "all" && !matchesQuickFilter(t.dueDatetime, quickFilter, nowMs)) {
        return false;
      }
      if (selectedTag && !(t.tags ?? []).includes(selectedTag)) {
        return false;
      }
      return true;
    });
  }, [activeTasks, quickFilter, selectedTag, nowMs]);

  const sections = useMemo(
    () => groupTasksByTimeSection(filtered, nowMs),
    [filtered, nowMs]
  );

  const hasFilterActive = quickFilter !== "all" || selectedTag !== null;
  const showSectionHeadings =
    sections.length > 1 || (sections.length === 1 && sections[0].key === "overdue");

  function triggerSmoothComplete(task: TaskItem) {
    if (resolveEventKind(task) === "event") return;
    if (task.status === "completed") {
      onToggleComplete(task);
      return;
    }
    if (completingIds.has(task.id)) return;

    // Phase 1 (0ms -> 240ms): Check circle pops & title fades/strikes
    setCompletingIds((prev) => new Set(prev).add(task.id));

    // Phase 2 (240ms -> 450ms): Row height glides smoothly to 0fr
    const t1 = setTimeout(() => {
      setCollapsingIds((prev) => new Set(prev).add(task.id));
    }, 240);

    // Phase 3 (450ms): Commit state update & clear animation keys
    const t2 = setTimeout(() => {
      onToggleComplete(task);
      setCompletingIds((prev) => {
        const next = new Set(prev);
        next.delete(task.id);
        return next;
      });
      setCollapsingIds((prev) => {
        const next = new Set(prev);
        next.delete(task.id);
        return next;
      });
    }, 450);

    timersRef.current.push(t1, t2);
  }

  function renderCompactTaskRow(task: TaskItem) {
    const summary = getCountdownSummary(task.dueDatetime, nowMs);
    const overdue = summary.urgency === "overdue";
    const urgent = summary.urgency === "urgent";
    const isCompleting = completingIds.has(task.id);
    const isCollapsing = collapsingIds.has(task.id);
    const isSelected = selectedTaskId === task.id;
    const courseTonal = task.courseOrOrg
      ? getTonalSurface(task.courseOrOrg, courses)
      : null;

    return (
      <div
        key={task.id}
        data-exiting={isCollapsing ? "true" : "false"}
        className="todo-collapse-wrap"
      >
        <div className="todo-collapse-inner">
          <div
            className={`m3-list-row-sm group flex items-center justify-between gap-2.5 rounded-[var(--radius-md)] px-2 transition-colors ${
              isSelected
                ? "bg-[var(--accent-soft)]/70"
                : "hover:bg-[var(--surface-tonal)]"
            }`}
          >
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              {resolveEventKind(task) === "task" ? (
                <button
                  type="button"
                  onClick={() => triggerSmoothComplete(task)}
                  aria-label={`完成 ${task.title}`}
                  className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-[1.5px] transition-all cursor-pointer ${
                    isCompleting
                      ? "todo-check-pop border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]"
                      : overdue
                        ? "border-[var(--tone-danger-bar)]/70 text-transparent hover:border-[var(--tone-danger-bar)] hover:bg-[var(--tone-danger-bg)] hover:text-[var(--tone-danger-ink)]"
                        : "border-[var(--border-strong)] text-transparent hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
                  }`}
                >
                  <Check className="h-2.5 w-2.5" strokeWidth={2.9} />
                </button>
              ) : (
                <span className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] bg-[var(--accent-soft)] text-[var(--accent)]">
                  <CalendarClock className="h-3 w-3" strokeWidth={2.2} />
                </span>
              )}
              <button
                type="button"
                onClick={() => onSelectTask(task.id)}
                className="min-w-0 flex-1 text-left cursor-pointer"
              >
                <div
                  className={`truncate text-[13px] font-medium transition-all duration-200 ${
                    isCompleting
                      ? "text-[var(--ink-faint)] line-through opacity-55"
                      : "text-[var(--ink-primary)]"
                  }`}
                >
                  {task.title}
                </div>
                {courseTonal && task.courseOrOrg && item.w >= 4 && (
                  <div className="mt-0.5 flex items-center gap-1.5">
                    <span
                      style={{ backgroundColor: courseTonal.bar }}
                      className="h-1.5 w-1.5 shrink-0 rounded-full"
                    />
                    <span className="truncate text-[11px] text-[var(--ink-muted)]">
                      {task.courseOrOrg}
                    </span>
                  </div>
                )}
              </button>
            </div>

            {task.dueDatetime && (
              <span
                className={`tabular-nums shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium transition-opacity ${
                  isCompleting
                    ? "opacity-30"
                    : overdue
                      ? "bg-[var(--tone-danger-bg)] text-[var(--tone-danger-ink)]"
                      : urgent
                        ? "bg-[var(--tone-amber-bg)] text-[var(--tone-amber-ink)]"
                        : "text-[var(--ink-muted)]"
                }`}
              >
                {summary.label}
              </span>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="native-widget flex h-full flex-col p-5">
      <WidgetHeader
        title="待办"
        count={filtered.length}
        className="mb-3"
        actions={
          <>
            {activeTasks.length > 0 && item.w >= 4 && (
              <div
                data-widget-control="true"
                className="flex items-center rounded-full bg-[var(--surface-tonal)] p-0.5"
              >
                {TODO_QUICK_FILTERS.map((f) => {
                  const active = quickFilter === f.key;
                  return (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => setQuickFilter(f.key)}
                      className={`h-[22px] rounded-full px-2 text-[11px] font-medium transition-colors cursor-pointer ${
                        active
                          ? "bg-[var(--surface-card)] text-[var(--ink-primary)] shadow-[var(--shadow-xs)]"
                          : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                      }`}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>
            )}
            <WidgetIconButton label="新建待办" onClick={onQuickCreate}>
              <Plus className="h-4 w-4" strokeWidth={2.1} />
            </WidgetIconButton>
          </>
        }
      />

      {isWide && eventTags.length > 0 && activeTasks.length > 0 && (
        <div className="mb-2.5 flex shrink-0 flex-wrap items-center gap-1.5">
          <button
            type="button"
            aria-pressed={selectedTag === null}
            onClick={() => setSelectedTag(null)}
            className={`m3-press h-6.5 rounded-full px-2.5 text-[11px] transition-colors cursor-pointer ${
              selectedTag === null
                ? "bg-[var(--surface-primary-container)] font-semibold text-[var(--surface-primary-on-container)]"
                : "bg-[var(--surface-tonal)] font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-tonal-hover)] hover:text-[var(--ink-primary)]"
            }`}
          >
            全部标签
          </button>
          {eventTags.map((tag) => {
            const active = selectedTag === tag.name;
            return (
              <button
                key={tag.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedTag((c) => (c === tag.name ? null : tag.name))}
                className={`m3-press h-6.5 rounded-full px-2.5 text-[11px] transition-colors cursor-pointer ${
                  active
                    ? "bg-[var(--surface-primary-container)] font-semibold text-[var(--surface-primary-on-container)]"
                    : "bg-[var(--surface-tonal)] font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-tonal-hover)] hover:text-[var(--ink-primary)]"
                }`}
              >
                {tag.name}
              </button>
            );
          })}
        </div>
      )}

      {/* Body */}
      <div data-no-drag="true" className="min-h-0 flex-1 overflow-y-auto pr-0.5">
        {filtered.length === 0 ? (
          hasFilterActive ? (
            <WidgetEmpty
              icon={<Check className="h-4 w-4" strokeWidth={2} />}
              title="该筛选下没有待办"
              compact={item.h <= 2}
              actions={
                <WidgetChipButton
                  onClick={() => {
                    setQuickFilter("all");
                    setSelectedTag(null);
                  }}
                >
                  查看全部待办
                </WidgetChipButton>
              }
            />
          ) : (
            <WidgetEmpty
              icon={<ListTodo className="h-4 w-4" strokeWidth={1.9} />}
              title="暂无待办"
              compact
            />
          )
        ) : isWide ? (
          <div className="space-y-3">
            {sections.map((sec) => (
              <div key={sec.key} className="space-y-1.5">
                {showSectionHeadings && (
                  <div className="flex items-center gap-1.5 px-1 text-[11px] font-semibold text-[var(--ink-muted)]">
                    <span
                      className={
                        sec.key === "overdue" ? "text-[var(--tone-danger-ink)]" : ""
                      }
                    >
                      {sec.label}
                    </span>
                    <span className="tabular-nums text-[var(--ink-faint)]">
                      {sec.tasks.length}
                    </span>
                  </div>
                )}
                <div className="space-y-1.5">
                  {sec.tasks.map((task) => (
                    <TaskActionCard
                      key={task.id}
                      task={task}
                      courses={courses}
                      eventTags={eventTags}
                      nowMs={nowMs}
                      selected={selectedTaskId === task.id}
                      onSelect={onSelectTask}
                      onToggleComplete={onToggleComplete}
                      onPostpone={onPostpone}
                      onDelete={onDelete}
                      onOpenUrl={onOpenUrl}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-2.5">
            {sections.map((sec) => (
              <div key={sec.key}>
                {showSectionHeadings && (
                  <div className="mb-1 flex items-center gap-1.5 px-2 text-[11px] font-semibold text-[var(--ink-muted)]">
                    <span
                      className={
                        sec.key === "overdue" ? "text-[var(--tone-danger-ink)]" : ""
                      }
                    >
                      {sec.label}
                    </span>
                    <span className="tabular-nums text-[var(--ink-faint)]">
                      {sec.tasks.length}
                    </span>
                  </div>
                )}
                <div className="space-y-0.5">
                  {sec.tasks.map(renderCompactTaskRow)}
                </div>
              </div>
            ))}
          </div>
        )}

        {completedTasks.length > 0 && (filtered.length > 0 || showDone) && (
          <div className="mt-2.5 border-t border-[var(--border-subtle)] pt-2">
            <button
              type="button"
              onClick={() => setShowDone((v) => !v)}
              className="flex items-center gap-1 px-1 text-[11.5px] font-medium text-[var(--ink-faint)] hover:text-[var(--ink-secondary)] cursor-pointer"
            >
              <ChevronDown
                className={`h-3 w-3 transition-transform duration-200 ${
                  showDone ? "rotate-0" : "-rotate-90"
                }`}
                strokeWidth={2.2}
              />
              <span>已完成 {completedTasks.length}</span>
            </button>
            {showDone && (
              <div className="mt-1 space-y-0.5">
                {completedTasks.slice(0, 6).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onToggleComplete(t)}
                    className="flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1 text-left text-[12px] text-[var(--ink-faint)] line-through hover:bg-[var(--surface-tonal)] cursor-pointer"
                  >
                    <Check className="h-3 w-3 shrink-0 text-[var(--tone-success-ink)]" />
                    <span className="truncate">{t.title}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 4. NoteWidget (Warm Cream Paper Material Surface — Multi-Instance)         */
/* -------------------------------------------------------------------------- */

interface NoteWidgetProps {
  item: GridWidgetItem;
  notes: ScratchpadNote[];
  selectedCourse: string | null;
  hasApiKey: boolean;
  onOpenApiSettings: () => void;
  onToast: (msg: string, tone?: "success" | "warn" | "error") => void;
}

export const NoteWidget: React.FC<NoteWidgetProps> = ({
  item,
  notes,
  selectedCourse,
  hasApiKey,
  onOpenApiSettings,
  onToast,
}) => {
  const [activeId, setActiveId] = useState<string | null>(
    () => item.config?.noteId ?? notes[0]?.id ?? null
  );
  const activeNote = useMemo(
    () => notes.find((n) => n.id === activeId) ?? null,
    [notes, activeId]
  );
  const [content, setContent] = useState(() => activeNote?.content ?? "");
  const [dirty, setDirty] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [candidates, setCandidates] = useState<NoticeCandidate[] | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (dirty) return;
    if (activeNote) {
      setContent(activeNote.content);
    } else if (notes.length > 0 && activeId !== "__new__") {
      setActiveId(notes[0].id);
      setContent(notes[0].content);
    }
  }, [activeNote, activeId, notes, dirty]);

  useEffect(
    () => () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    },
    []
  );

  async function saveNow(nextText: string, noteId: string | null) {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (!nextText.trim()) {
      setDirty(false);
      return;
    }
    const saved = await window.baydesk.upsertNote({
      id: noteId && noteId !== "__new__" ? noteId : undefined,
      content: nextText,
      course: activeNote?.course ?? selectedCourse ?? null,
      pinned: activeNote?.pinned ?? false,
    });
    setActiveId(saved.id);
    setDirty(false);
  }

  function handleChange(nextText: string) {
    setContent(nextText);
    setDirty(true);
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    const idSnap = activeId;
    saveTimerRef.current = setTimeout(() => {
      saveNow(nextText, idSnap);
    }, 650);
  }

  async function handleExtract() {
    if (!content.trim()) return;
    if (!hasApiKey) {
      onOpenApiSettings();
      return;
    }
    if (dirty) await saveNow(content, activeId);
    setExtracting(true);
    try {
      const res = await window.baydesk.analyzeNotice(content.trim(), undefined, "便签");
      const out = classifyNoticeIngestResult(res, "modal");
      if (out.kind === "confirm" && out.candidates) {
        setCandidates(out.candidates);
      } else {
        onToast(
          out.message,
          out.tone === "err" ? "error" : out.tone === "warn" ? "warn" : "success"
        );
      }
    } finally {
      setExtracting(false);
    }
  }

  async function handleConfirmCandidates(decisions: CommitNoticeDecision[]) {
    const res = await window.baydesk.commitNoticeBatch(decisions);
    setCandidates(null);
    if (res.createdCount + res.updatedCount > 0) {
      onToast(`已提取 ${res.createdCount + res.updatedCount} 条`, "success");
    }
  }

  return (
    <div
      style={{
        backgroundColor: "var(--surface-note-bg)",
        color: "var(--surface-note-ink)",
      }}
      className="native-widget-tonal flex h-full flex-col p-5"
    >
      <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-[16px] font-semibold tracking-[-0.018em]">便签</span>
          {dirty && (
            <span
              style={{ color: "var(--surface-note-muted)" }}
              className="shrink-0 text-[11px] font-medium"
            >
              保存中
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {content.trim().length > 0 && (
            <button
              type="button"
              data-widget-control="true"
              disabled={extracting}
              onClick={handleExtract}
              title="AI 提取日程"
              aria-label="AI 提取日程"
              className="m3-press inline-flex h-7 items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2 text-[11px] font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-soft-strong)] disabled:opacity-50 cursor-pointer"
            >
              {extracting ? (
                <Loader2 className="h-3 w-3 animate-spin" strokeWidth={2.2} />
              ) : (
                <Sparkles className="h-3 w-3" strokeWidth={2.2} />
              )}
              {item.w >= 4 && <span>提取</span>}
            </button>
          )}
          <button
            type="button"
            data-widget-control="true"
            onClick={() => {
              setActiveId("__new__");
              setContent("");
              setDirty(false);
            }}
            aria-label="新建便签"
            title="新建便签"
            className="m3-press flex h-7 w-7 items-center justify-center rounded-full opacity-70 transition-colors hover:bg-black/6 hover:opacity-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <Plus className="h-4 w-4" strokeWidth={2.1} />
          </button>
          {activeNote && (
            <button
              type="button"
              data-widget-control="true"
              onClick={async () => {
                await window.baydesk.deleteNote(activeNote.id);
                setActiveId("__new__");
                setContent("");
              }}
              aria-label="删除便签"
              title="删除便签"
              className="m3-press flex h-7 w-7 items-center justify-center rounded-full opacity-55 hover:bg-[var(--tone-danger-bg)] hover:text-[var(--tone-danger-ink)] hover:opacity-100 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.9} />
            </button>
          )}
        </div>
      </div>

      {item.h >= 3 && notes.length > 1 && (
        <div
          data-no-drag="true"
          className="mb-2 flex shrink-0 gap-1 overflow-x-auto pb-0.5"
        >
          {notes.slice(0, 5).map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => {
                setActiveId(n.id);
                setContent(n.content);
                setDirty(false);
              }}
              style={{
                backgroundColor:
                  n.id === activeId ? "var(--surface-note-tonal)" : "transparent",
              }}
              className={`max-w-[92px] shrink-0 truncate rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                n.id === activeId ? "opacity-100" : "opacity-55 hover:opacity-85"
              }`}
            >
              {n.title || "便签"}
            </button>
          ))}
        </div>
      )}

      <textarea
        data-no-drag="true"
        value={content}
        onChange={(e) => handleChange(e.target.value)}
        onBlur={() => {
          if (dirty) saveNow(content, activeId);
        }}
        placeholder="记点什么…"
        style={{ color: "var(--surface-note-ink)" }}
        className="min-h-0 flex-1 resize-none bg-transparent text-[13px] leading-relaxed placeholder:opacity-45 focus:outline-none"
      />

      {candidates && (
        <CandidatesDialog
          count={candidates.length}
          onClose={() => setCandidates(null)}
        >
          <NoticeCandidatesPanel
            candidates={candidates}
            onCancel={() => setCandidates(null)}
            onConfirm={handleConfirmCandidates}
          />
        </CandidatesDialog>
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 5. ReviewWidget (Minimal Pending Confirmations)                            */
/* -------------------------------------------------------------------------- */

interface ReviewWidgetProps {
  reviewTasks: TaskItem[];
  reviewFiles: ArchiveRecord[];
  onSelectTask: (id: string) => void;
  onApproveTask: (task: TaskItem) => void;
  onOpenFilesView: () => void;
}

export const ReviewWidget: React.FC<ReviewWidgetProps> = ({
  reviewTasks,
  reviewFiles,
  onSelectTask,
  onApproveTask,
  onOpenFilesView,
}) => {
  const total = reviewTasks.length + reviewFiles.length;

  return (
    <div className="native-widget flex h-full flex-col p-5">
      <WidgetHeader
        title="待确认"
        count={total}
        className="mb-3"
      />

      <div data-no-drag="true" className="min-h-0 flex-1 overflow-y-auto pr-0.5">
        {total === 0 ? (
          <WidgetEmpty
            icon={<Check className="h-4 w-4" strokeWidth={2} />}
            title="已核对"
            compact
          />
        ) : (
          <div className="m3-list-stack">
            {reviewTasks.map((task) => (
              <div
                key={task.id}
                className="tonal-tile m3-list-row-sm flex items-center justify-between gap-2 px-3"
              >
                <button
                  type="button"
                  onClick={() => onSelectTask(task.id)}
                  className="min-w-0 flex-1 truncate text-left text-[12.5px] font-medium text-[var(--ink-primary)] cursor-pointer"
                >
                  {task.title}
                </button>
                <button
                  type="button"
                  onClick={() => onApproveTask(task)}
                  aria-label={`采纳 ${task.title}`}
                  className="m3-press flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--surface-card)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--on-accent)] cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" strokeWidth={2.4} />
                </button>
              </div>
            ))}

            {reviewFiles.map((file) => (
              <button
                key={file.id}
                type="button"
                onClick={onOpenFilesView}
                className="tonal-tile m3-list-row-sm flex w-full items-center justify-between gap-2 px-3 text-left cursor-pointer"
              >
                <span className="truncate text-[12.5px] font-medium text-[var(--ink-primary)]">
                  {file.suggestedName || file.originalName}
                </span>
                <FileText
                  className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]"
                  strokeWidth={1.9}
                />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 6. FilesWidget (Duotone Emblem + Tonal Drop Zone + Recent Files)           */
/* -------------------------------------------------------------------------- */

interface FilesWidgetProps {
  item: GridWidgetItem;
  archives: ArchiveRecord[];
  inboxItems: InboxCandidate[];
  selectedCourse: string | null;
  onOpenFilesView: () => void;
  onToast: (msg: string, tone?: "success" | "warn" | "error") => void;
}

export const FilesWidget: React.FC<FilesWidgetProps> = ({
  item,
  archives,
  inboxItems,
  selectedCourse,
  onOpenFilesView,
  onToast,
}) => {
  const [draggingFile, setDraggingFile] = useState(false);
  const [busy, setBusy] = useState(false);

  const recentArchives = useMemo(
    () =>
      archives
        .filter((a) => {
          if (a.status !== "archived") return false;
          if (selectedCourse && a.course !== selectedCourse) return false;
          return true;
        })
        .slice(0, Math.max(2, item.h * 2 - 2)),
    [archives, selectedCourse, item.h]
  );

  async function ingestPaths(paths: string[]) {
    const valid = paths.filter(Boolean);
    if (valid.length === 0 || busy) return;
    setBusy(true);
    try {
      const results = await window.baydesk.ingestFiles(valid);
      const { archivedCount, reviewCount, firstError } =
        summarizeFileIngestResults(results);
      if (archivedCount > 0) onToast(`已归档 ${archivedCount} 个`, "success");
      if (reviewCount > 0) onToast(`${reviewCount} 个待确认`, "warn");
      if (firstError) onToast(firstError, "error");
    } finally {
      setBusy(false);
    }
  }

  async function handlePick() {
    if (busy) return;
    setBusy(true);
    try {
      const results = await window.baydesk.pickAndIngestFiles();
      if (results.length > 0) {
        const { archivedCount, reviewCount, firstError } =
          summarizeFileIngestResults(results);
        if (archivedCount > 0) onToast(`已归档 ${archivedCount} 个`, "success");
        if (reviewCount > 0) onToast(`${reviewCount} 个待确认`, "warn");
        if (firstError) onToast(firstError, "error");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDraggingFile(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length === 0) return;
    const paths = files.map((f) => window.baydesk.getPathForFile(f)).filter(Boolean);
    await ingestPaths(paths);
  }

  return (
    <div
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDraggingFile(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setDraggingFile(false);
        }
      }}
      onDrop={handleDrop}
      className={`native-widget flex h-full flex-col p-5 transition-all ${
        draggingFile ? "ring-2 ring-[var(--accent)]" : ""
      }`}
    >
      <WidgetHeader
        title="文件"
        count={inboxItems.length}
        className="mb-3"
        actions={
          <>
            <WidgetIconButton label="导入文件" disabled={busy} onClick={handlePick}>
              <Plus className="h-4 w-4" strokeWidth={2.1} />
            </WidgetIconButton>
            <WidgetIconButton label="文件中心" onClick={onOpenFilesView}>
              <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2} />
            </WidgetIconButton>
          </>
        }
      />

      <div data-no-drag="true" className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5">
        {inboxItems.slice(0, 2).map((cand) => (
          <div
            key={cand.id}
            className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] bg-[var(--accent-soft)]/60 px-3 py-1.5"
          >
            <span className="truncate text-[12px] font-medium text-[var(--accent-ink)]">
              {cand.fileName}
            </span>
            <button
              type="button"
              disabled={busy}
              onClick={() => ingestPaths([cand.filePath])}
              className="shrink-0 text-[11px] font-semibold text-[var(--accent)] hover:underline cursor-pointer"
            >
              归档
            </button>
          </div>
        ))}

        {recentArchives.length === 0 && inboxItems.length === 0 ? (
          <button
            type="button"
            onClick={handlePick}
            className="tonal-tile flex h-full min-h-[72px] w-full flex-col items-center justify-center gap-1.5 text-[var(--ink-muted)] cursor-pointer"
          >
            <FolderUp className="h-4.5 w-4.5" strokeWidth={1.85} />
            <span className="text-[12px] font-medium">
              {busy ? "归档中" : "拖入文件"}
            </span>
          </button>
        ) : (
          recentArchives.map((rec) => (
            <button
              key={rec.id}
              type="button"
              onClick={() => rec.targetPath && window.baydesk.openFile(rec.targetPath)}
              className="tonal-tile m3-list-row-sm flex w-full items-center justify-between gap-2 px-3 text-left cursor-pointer"
            >
              <span className="truncate text-[12.5px] font-medium text-[var(--ink-primary)]">
                {rec.suggestedName}
              </span>
              {rec.course && (
                <span className="shrink-0 text-[11px] text-[var(--ink-faint)]">
                  {rec.course}
                </span>
              )}
            </button>
          ))
        )}
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 7. WorkloadWidget (Calm 7/14-Day DDL Rhythm Pulse)                         */
/* -------------------------------------------------------------------------- */

interface WorkloadWidgetProps {
  item: GridWidgetItem;
  tasks: TaskItem[];
  nowMs: number;
  onSelectDay: (dateKey: string) => void;
}

export const WorkloadWidget: React.FC<WorkloadWidgetProps> = ({
  item,
  tasks,
  nowMs,
  onSelectDay,
}) => {
  const spanDays = item.w >= 7 ? 14 : 7;
  const days = useMemo(
    () => buildDailyWorkload(tasks, nowMs, spanDays),
    [tasks, nowMs, spanDays]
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
                onClick={() => onSelectDay(cell.dateKey)}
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
              onClick={() => onSelectDay(cell.dateKey)}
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

/* -------------------------------------------------------------------------- */
/* 9. IntakeWidget (Minimal Single-Row AI Capture Capsule)                    */
/* -------------------------------------------------------------------------- */

interface IntakeWidgetProps {
  hasApiKey: boolean;
  onOpenApiSettings: () => void;
  onToast: (msg: string, tone?: "success" | "warn" | "error") => void;
}

export const IntakeWidget: React.FC<IntakeWidgetProps> = ({
  hasApiKey,
  onOpenApiSettings,
  onToast,
}) => {
  const [attachedDoc, setAttachedDoc] = useState<{ filePath: string; name: string } | null>(
    null
  );
  const [docBusy, setDocBusy] = useState(false);

  const composer = useNoticeComposer({
    style: "modal",
    onFeedback: (fb) => {
      if (fb) {
        onToast(
          fb.message,
          fb.tone === "err" ? "error" : fb.tone === "warn" ? "warn" : "success"
        );
      }
    },
    onTaskCreated: ({ tone, message }) => {
      onToast(message, tone === "warn" ? "warn" : "success");
    },
  });

  const busy = composer.busy || composer.ocrBusy || docBusy;
  const canSend =
    !busy &&
    (composer.text.trim().length > 0 ||
      Boolean(composer.attachedImage) ||
      Boolean(attachedDoc));

  async function handleSubmit() {
    if (!canSend) return;
    if (!hasApiKey) {
      onOpenApiSettings();
      return;
    }
    if (attachedDoc) {
      setDocBusy(true);
      try {
        const res = await window.baydesk.analyzeNoticeFile(
          attachedDoc.filePath,
          composer.text.trim() || undefined
        );
        const out = classifyNoticeIngestResult(res, "modal");
        if (out.shouldClear) {
          composer.clearComposer();
          setAttachedDoc(null);
        }
        if (out.kind === "confirm" && out.candidates) {
          composer.setPendingCandidates(out.candidates);
        } else {
          onToast(
            out.message,
            out.tone === "err" ? "error" : out.tone === "warn" ? "warn" : "success"
          );
        }
      } finally {
        setDocBusy(false);
      }
      return;
    }
    await composer.submitNotice(composer.text);
  }

  async function handlePick() {
    if (busy) return;
    const picked = await window.baydesk.pickNoticeAttachment();
    if (!picked) return;
    if (picked.kind === "image") {
      setAttachedDoc(null);
      composer.setAttachedImage(picked.image);
    } else {
      composer.setAttachedImage(null);
      setAttachedDoc({ filePath: picked.filePath, name: picked.name });
    }
  }

  async function handleDrop(e: React.DragEvent) {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    const first = e.dataTransfer.files[0];
    if (!first) return;
    if (isImageFile(first)) {
      setAttachedDoc(null);
      await composer.attachImageFile(first, "截图.png", "读取失败");
    } else {
      const filePath = window.baydesk.getPathForFile(first);
      if (filePath) {
        composer.setAttachedImage(null);
        setAttachedDoc({ filePath, name: first.name });
      }
    }
  }

  async function handleConfirm(decisions: CommitNoticeDecision[]) {
    const res = await window.baydesk.commitNoticeBatch(decisions);
    composer.clearComposer();
    setAttachedDoc(null);
    if (res.createdCount + res.updatedCount > 0) {
      onToast(`已入库 ${res.createdCount + res.updatedCount} 条`, "success");
    }
  }

  return (
    <div
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) e.preventDefault();
      }}
      onDrop={handleDrop}
      className="hero-widget native-widget-tonal flex h-full flex-col justify-between p-5"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[15.5px] font-bold tracking-[-0.02em] text-[var(--surface-primary-on-container)]">
          AI 速录
        </span>
        {(attachedDoc || composer.attachedImage) && (
          <button
            type="button"
            data-widget-control="true"
            onClick={() => {
              setAttachedDoc(null);
              composer.setAttachedImage(null);
            }}
            className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-card)]/80 px-2.5 py-0.5 text-[11.5px] font-semibold text-[var(--surface-primary-on-container)] cursor-pointer"
          >
            <span className="max-w-[120px] truncate">
              {attachedDoc?.name ?? composer.attachedImage?.name ?? "截图"}
            </span>
            <X className="h-3 w-3" />
          </button>
        )}
      </div>

      <div
        data-no-drag="true"
        className="mt-2.5 flex min-h-[44px] flex-1 items-center gap-2 rounded-full bg-[var(--surface-card)] py-1.5 pr-1.5 pl-4 shadow-[var(--shadow-xs)]"
      >
        <Sparkles className="h-4 w-4 shrink-0 text-[var(--accent)]" strokeWidth={2.1} />
        <textarea
          rows={1}
          value={composer.text}
          onChange={(e) => composer.setText(e.target.value)}
          onPaste={composer.handlePaste}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && canSend) {
              e.preventDefault();
              handleSubmit();
            }
          }}
          placeholder="粘贴通知、截图或拖入文档…"
          className="h-6 min-w-0 flex-1 resize-none overflow-hidden bg-transparent py-0.5 text-[13px] leading-5 text-[var(--ink-primary)] placeholder:text-[var(--ink-faint)] focus:outline-none"
        />
        <button
          type="button"
          disabled={busy}
          onClick={handlePick}
          aria-label="附件"
          className="m3-icon-btn h-8 w-8 shrink-0"
        >
          <Paperclip className="h-4 w-4" strokeWidth={2} />
        </button>
        <button
          type="button"
          disabled={!canSend}
          onClick={handleSubmit}
          aria-label="解析"
          className="m3-press flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--on-accent)] disabled:bg-[var(--surface-muted)] disabled:text-[var(--ink-faint)] cursor-pointer disabled:cursor-default"
        >
          {busy ? (
            <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2.2} />
          ) : (
            <ArrowUp className="h-4 w-4" strokeWidth={2.4} />
          )}
        </button>
      </div>

      {composer.pendingCandidates && (
        <CandidatesDialog
          count={composer.pendingCandidates.length}
          onClose={() => composer.setPendingCandidates(null)}
        >
          <NoticeCandidatesPanel
            candidates={composer.pendingCandidates}
            onCancel={() => composer.setPendingCandidates(null)}
            onConfirm={handleConfirm}
          />
        </CandidatesDialog>
      )}
    </div>
  );
};
