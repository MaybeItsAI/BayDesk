import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  BarChart3,
  BookOpen,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileText,
  FolderOpen,
  FolderUp,
  Inbox,
  KeyRound,
  Paperclip,
  Plus,
  Send,
  Sparkles,
  StickyNote,
  Trash2,
  X,
} from "lucide-react";
import type {
  ArchiveRecord,
  CommitNoticeDecision,
  CourseScheduleItem,
  EventTag,
  InboxCandidate,
  LocalTemplate,
  NoticeCandidate,
  ProfileField,
  ScratchpadNote,
  TaskItem,
} from "../../../../shared/types";
import { formatYmd, getCountdownSummary } from "../../lib/datetime";
import type { GridWidgetItem } from "../../lib/gridLayout";
import {
  classifyNoticeIngestResult,
  summarizeFileIngestResults,
} from "../../lib/noticeComposer";
import {
  buildDayTimeBlocks,
  groupTasksByTimeSection,
  type PostponePreset,
} from "../../lib/overview";
import { getTonalByIndex, getTonalSurface } from "../../lib/palette";
import { renderLocalTemplate } from "../../lib/templates";
import { buildDailyWorkload } from "../../lib/timeline";
import { isImageFile, useNoticeComposer } from "../../lib/useNoticeComposer";
import { NoticeCandidatesPanel } from "../NoticeCandidatesPanel";
import { TaskActionCard } from "./TaskActionCard";

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

const WEEKDAY_CN = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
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
  const allCourses = useMemo(() => {
    const set = new Set<string>(courses);
    for (const t of tasks) if (t.courseOrOrg) set.add(t.courseOrOrg);
    for (const c of timetable) if (c.course) set.add(c.course);
    return Array.from(set);
  }, [courses, tasks, timetable]);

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
    const activeCount = tasks.filter((t) => t.status === "active").length;
    const archivedCount = archives.filter((a) => a.status === "archived").length;
    const slots = [
      {
        label: "待办",
        count: activeCount,
        icon: <CheckCircle2 className="h-4 w-4" strokeWidth={2} />,
        action: onQuickCreate,
      },
      {
        label: "课表",
        count: timetable.length,
        icon: <CalendarClock className="h-4 w-4" strokeWidth={2} />,
        action: onNavigateToSchedule,
      },
      {
        label: "文件",
        count: archivedCount,
        icon: <FolderOpen className="h-4 w-4" strokeWidth={2} />,
        action: onNavigateToFiles,
      },
      {
        label: "课程",
        count: allCourses.length,
        icon: <BookOpen className="h-4 w-4" strokeWidth={2} />,
        action: onNavigateToCourses,
      },
    ];
    const slot = slots[idx % slots.length];

    return (
      <button
        type="button"
        onClick={slot.action}
        style={{ backgroundColor: tonal.bg, color: tonal.ink }}
        className="native-widget-tonal apple-press flex h-full w-full flex-col justify-between p-4.5 text-left cursor-pointer"
      >
        <div className="flex items-start justify-between">
          <span className="tabular-nums text-[36px] leading-none font-bold tracking-[-0.04em]">
            {slot.count}
          </span>
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/50 dark:bg-white/8">
            {slot.icon}
          </span>
        </div>
        <div className="truncate text-[13.5px] font-semibold">{slot.label}</div>
      </button>
    );
  }

  const tonal = getTonalSurface(boundCourse, courses, item.config?.courseIndex ?? 0);
  const courseTasks = tasks.filter((t) => t.courseOrOrg === boundCourse);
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
      className={`native-widget-tonal apple-press flex h-full w-full flex-col justify-between p-4.5 text-left cursor-pointer ${
        isSelected ? "ring-2 ring-[var(--accent)] ring-inset" : ""
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="tabular-nums text-[36px] leading-none font-bold tracking-[-0.04em]">
          {active.length}
        </span>
        <ProgressRing
          percent={progress > 0 ? progress : active.length > 0 ? 10 : 100}
          strokeColor={tonal.bar}
          size={isCompactSquare ? 26 : 30}
        />
      </div>

      <div className="min-w-0 space-y-1">
        <div className="truncate text-[14px] font-semibold tracking-[-0.015em]">
          {boundCourse}
        </div>
        {isExpanded && (nextTask || nextClass) && (
          <div
            style={{ color: tonal.muted }}
            className="truncate text-[11.5px] font-medium"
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
/* 2. TodayWidget (M3 Primary Container Anchor + Sculptural Live Clock)       */
/* -------------------------------------------------------------------------- */

interface TodayWidgetProps {
  item: GridWidgetItem;
  tasks: TaskItem[];
  timetable: CourseScheduleItem[];
  nowMs: number;
  onSelectTask: (id: string) => void;
  onQuickCreateToday: (ymd: string) => void;
}

export const TodayWidget: React.FC<TodayWidgetProps> = ({
  item,
  tasks,
  timetable,
  nowMs,
  onSelectTask,
  onQuickCreateToday,
}) => {
  const nowDate = useMemo(() => new Date(nowMs), [nowMs]);
  const todayYmd = formatYmd(nowDate);
  const nowMin = nowDate.getHours() * 60 + nowDate.getMinutes();
  const liveClock = `${pad2(nowDate.getHours())}:${pad2(nowDate.getMinutes())}`;

  const blocks = useMemo(
    () => buildDayTimeBlocks(tasks, timetable, todayYmd, nowMs),
    [tasks, timetable, todayYmd, nowMs]
  );

  const nextBlock = useMemo(
    () =>
      blocks.find((b) => !b.done && (b.allDay || b.endMinutes >= nowMin)) ??
      blocks[0] ??
      null,
    [blocks, nowMin]
  );

  const isCompactHero = item.h <= 2;

  if (isCompactHero) {
    return (
      <div
        style={{
          backgroundColor: "var(--surface-primary-container)",
          color: "var(--surface-primary-on-container)",
        }}
        className="native-widget-tonal flex h-full flex-col justify-between p-5"
      >
        <div className="flex items-center justify-between">
          <span className="text-[12.5px] font-semibold opacity-75">
            {nowDate.getMonth() + 1}月{nowDate.getDate()}日
          </span>
          <span className="text-[11.5px] font-medium opacity-60">
            {WEEKDAY_CN[nowDate.getDay()]}
          </span>
        </div>

        <button
          type="button"
          onClick={() =>
            nextBlock?.taskId
              ? onSelectTask(nextBlock.taskId)
              : onQuickCreateToday(todayYmd)
          }
          className="min-w-0 text-left cursor-pointer"
        >
          <div className="tabular-nums text-[32px] leading-none font-bold tracking-[-0.04em]">
            {nextBlock ? nextBlock.timeRange.split("-")[0] : liveClock}
          </div>
          <div className="mt-1.5 truncate text-[13px] font-semibold opacity-85">
            {nextBlock ? nextBlock.title : "今日空闲"}
          </div>
        </button>
      </div>
    );
  }

  return (
    <div
      style={{
        backgroundColor: "var(--surface-primary-container)",
        color: "var(--surface-primary-on-container)",
      }}
      className="native-widget-tonal flex h-full flex-col p-5"
    >
      {/* Sculptural Clock + Date Header */}
      <div className="mb-4 flex shrink-0 items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2 text-[12px] font-semibold opacity-70">
            <span>
              {nowDate.getMonth() + 1}月{nowDate.getDate()}日
            </span>
            <span>{WEEKDAY_CN[nowDate.getDay()]}</span>
          </div>
          <div className="tabular-nums mt-1 text-[38px] leading-none font-bold tracking-[-0.04em]">
            {liveClock}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onQuickCreateToday(todayYmd)}
          aria-label="新建今日日程"
          className="apple-press flex h-8 w-8 items-center justify-center rounded-full bg-white/55 transition-colors hover:bg-white/80 dark:bg-white/10 dark:hover:bg-white/18 cursor-pointer"
        >
          <Plus className="h-4 w-4" strokeWidth={2.2} />
        </button>
      </div>

      {/* Clean Tonal Day Flow */}
      <div data-no-drag="true" className="min-h-0 flex-1 overflow-y-auto pr-0.5">
        {blocks.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 opacity-65">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/45 dark:bg-white/8">
              <Clock className="h-4.5 w-4.5" strokeWidth={1.9} />
            </span>
            <span className="text-[12.5px] font-medium">今日空闲</span>
          </div>
        ) : (
          <div className="space-y-1.5">
            {blocks.map((block) => {
              const isCurrent =
                !block.allDay &&
                !block.done &&
                nowMin >= block.startMinutes &&
                nowMin <= block.endMinutes;
              const startTime = block.timeRange.split("-")[0];

              const inner = (
                <div className="flex w-full items-center gap-3">
                  <span
                    className={`tabular-nums w-[38px] shrink-0 text-[12px] font-semibold ${
                      block.done ? "opacity-40" : isCurrent ? "opacity-100" : "opacity-70"
                    }`}
                  >
                    {startTime}
                  </span>
                  <span
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                      isCurrent
                        ? "bg-[var(--accent)] ring-3 ring-[var(--accent)]/25"
                        : block.done
                          ? "bg-current opacity-20"
                          : "bg-current opacity-40"
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div
                      className={`truncate text-[13px] font-semibold ${
                        block.done ? "line-through opacity-45" : ""
                      }`}
                    >
                      {block.title}
                    </div>
                    {block.location && (
                      <div className="truncate text-[11px] opacity-60">
                        {block.location}
                      </div>
                    )}
                  </div>
                </div>
              );

              const tileClass = isCurrent
                ? "bg-white/80 dark:bg-white/14 shadow-[var(--shadow-xs)]"
                : "bg-white/42 hover:bg-white/65 dark:bg-white/[0.05] dark:hover:bg-white/10";

              if (block.taskId) {
                return (
                  <button
                    key={block.id}
                    type="button"
                    onClick={() => onSelectTask(block.taskId!)}
                    className={`apple-press block w-full rounded-[14px] px-3 py-2 text-left cursor-pointer ${tileClass}`}
                  >
                    {inner}
                  </button>
                );
              }

              return (
                <div key={block.id} className={`rounded-[14px] px-3 py-2 ${tileClass}`}>
                  {inner}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 3. TodoWidget (Smooth 240ms Check-Pop + Collapse Exit + Duotone Emblem)    */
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
    if (!selectedTag) return activeTasks;
    return activeTasks.filter((t) => (t.tags ?? []).includes(selectedTag));
  }, [activeTasks, selectedTag]);

  const sections = useMemo(
    () => groupTasksByTimeSection(filtered, nowMs),
    [filtered, nowMs]
  );

  function triggerSmoothComplete(task: TaskItem) {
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

  const maxCompactRows = Math.max(2, item.h * 2 - 1);

  return (
    <div className="native-widget flex h-full flex-col p-5">
      {/* Header */}
      <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex h-7.5 w-7.5 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
            <CheckCircle2 className="h-4 w-4" strokeWidth={2.1} />
          </span>
          <span className="text-[14px] font-semibold text-[var(--ink-primary)]">
            待办
          </span>
          <span className="tabular-nums text-[24px] leading-none font-bold tracking-[-0.03em] text-[var(--ink-primary)]">
            {filtered.length}
          </span>
        </div>

        <button
          type="button"
          onClick={onQuickCreate}
          aria-label="新建待办"
          className="apple-press flex h-7.5 w-7.5 items-center justify-center rounded-full bg-[var(--surface-tonal)] text-[var(--ink-secondary)] hover:bg-[var(--surface-tonal-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
        </button>
      </div>

      {isWide && eventTags.length > 0 && (
        <div className="mb-3 flex shrink-0 flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedTag(null)}
            className={`apple-press h-6.5 rounded-full px-3 text-[11.5px] font-medium cursor-pointer ${
              selectedTag === null
                ? "bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                : "bg-[var(--surface-tonal)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
            }`}
          >
            全部
          </button>
          {eventTags.map((tag) => {
            const active = selectedTag === tag.name;
            return (
              <button
                key={tag.id}
                type="button"
                onClick={() => setSelectedTag((c) => (c === tag.name ? null : tag.name))}
                className={`apple-press h-6.5 rounded-full px-3 text-[11.5px] font-medium cursor-pointer ${
                  active
                    ? "bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                    : "bg-[var(--surface-tonal)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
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
          <div className="flex h-full flex-col items-center justify-center gap-2 text-[var(--ink-faint)]">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--surface-tonal)] text-[var(--ink-muted)]">
              <Check className="h-4.5 w-4.5" strokeWidth={2} />
            </span>
            <span className="text-[12.5px] font-medium">暂无待办</span>
          </div>
        ) : isWide ? (
          <div className="space-y-3.5">
            {sections.map((sec) => (
              <div key={sec.key} className="space-y-1.5">
                <div className="flex items-center gap-1.5 px-1 text-[11.5px] font-semibold text-[var(--ink-muted)]">
                  <span>{sec.label}</span>
                  <span className="tabular-nums text-[var(--ink-faint)]">
                    {sec.tasks.length}
                  </span>
                </div>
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

            {completedTasks.length > 0 && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowDone((v) => !v)}
                  className="text-[11.5px] font-medium text-[var(--ink-faint)] hover:text-[var(--ink-secondary)] cursor-pointer"
                >
                  已完成 {completedTasks.length}
                </button>
                {showDone && (
                  <div className="mt-1.5 space-y-1">
                    {completedTasks.slice(0, 6).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => onToggleComplete(t)}
                        className="flex w-full items-center gap-2 rounded-[12px] px-2.5 py-1.5 text-left text-[12px] text-[var(--ink-faint)] line-through hover:bg-[var(--surface-tonal)] cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{t.title}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div>
            {filtered.slice(0, maxCompactRows).map((task) => {
              const summary = getCountdownSummary(task.dueDatetime, nowMs);
              const overdue = summary.urgency === "overdue";
              const isCompleting = completingIds.has(task.id);
              const isCollapsing = collapsingIds.has(task.id);

              return (
                <div
                  key={task.id}
                  data-exiting={isCollapsing ? "true" : "false"}
                  className="todo-collapse-wrap"
                >
                  <div className="todo-collapse-inner">
                    <div className="group flex items-center justify-between gap-2.5 rounded-[13px] px-2 py-2 transition-colors hover:bg-[var(--surface-tonal)]">
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => triggerSmoothComplete(task)}
                          aria-label={`完成 ${task.title}`}
                          className={`flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-full border-[1.5px] transition-all cursor-pointer ${
                            isCompleting
                              ? "todo-check-pop border-[var(--accent)] bg-[var(--accent)] text-white"
                              : "border-[var(--border-strong)] text-transparent hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
                          }`}
                        >
                          <Check className="h-3 w-3" strokeWidth={2.8} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectTask(task.id)}
                          className={`min-w-0 flex-1 truncate text-left text-[13px] font-medium transition-all duration-200 cursor-pointer ${
                            isCompleting
                              ? "text-[var(--ink-faint)] line-through opacity-55"
                              : "text-[var(--ink-primary)]"
                          }`}
                        >
                          {task.title}
                        </button>
                      </div>

                      {task.dueDatetime && (
                        <span
                          className={`tabular-nums shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium transition-opacity ${
                            isCompleting
                              ? "opacity-30"
                              : overdue
                                ? "bg-[var(--tone-danger-bg)] text-[var(--tone-danger-ink)]"
                                : "text-[var(--ink-faint)]"
                          }`}
                        >
                          {summary.label}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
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
      <div className="mb-2.5 flex shrink-0 items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            style={{ backgroundColor: "var(--surface-note-tonal)" }}
            className="flex h-7 w-7 items-center justify-center rounded-full"
          >
            <StickyNote className="h-3.5 w-3.5 opacity-75" strokeWidth={2} />
          </span>
          <span className="text-[14px] font-semibold">便签</span>
        </div>

        <div className="flex items-center gap-1">
          {content.trim().length > 0 && (
            <button
              type="button"
              disabled={extracting}
              onClick={handleExtract}
              title="提取日程"
              aria-label="提取日程"
              className="apple-press flex h-7 w-7 items-center justify-center rounded-full text-[var(--accent)] hover:bg-black/5 dark:hover:bg-white/8 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setActiveId("__new__");
              setContent("");
              setDirty(false);
            }}
            aria-label="新建便签"
            style={{ backgroundColor: "var(--surface-note-tonal)" }}
            className="apple-press flex h-7 w-7 items-center justify-center rounded-full opacity-80 hover:opacity-100 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
          </button>
          {activeNote && item.w >= 4 && (
            <button
              type="button"
              onClick={async () => {
                await window.baydesk.deleteNote(activeNote.id);
                setActiveId("__new__");
                setContent("");
              }}
              aria-label="删除便签"
              className="apple-press flex h-7 w-7 items-center justify-center rounded-full opacity-55 hover:bg-[var(--tone-danger-bg)] hover:text-[var(--tone-danger-ink)] hover:opacity-100 cursor-pointer"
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

      {candidates ? (
        <div data-no-drag="true" className="min-h-0 flex-1 overflow-y-auto">
          <NoticeCandidatesPanel
            compact
            candidates={candidates}
            onCancel={() => setCandidates(null)}
            onConfirm={handleConfirmCandidates}
          />
        </div>
      ) : (
        <textarea
          value={content}
          onChange={(e) => handleChange(e.target.value)}
          onBlur={() => {
            if (dirty) saveNow(content, activeId);
          }}
          placeholder="记点什么…"
          style={{ color: "var(--surface-note-ink)" }}
          className="min-h-0 flex-1 resize-none bg-transparent text-[13px] leading-relaxed placeholder:opacity-45 focus:outline-none"
        />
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
      <div className="mb-3 flex shrink-0 items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span className="flex h-7.5 w-7.5 items-center justify-center rounded-full bg-[var(--tone-amber-bg)] text-[var(--tone-amber-ink)]">
            <Inbox className="h-4 w-4" strokeWidth={2} />
          </span>
          <span className="text-[14px] font-semibold text-[var(--ink-primary)]">
            待确认
          </span>
        </div>
        <span
          className={`tabular-nums text-[24px] leading-none font-bold tracking-[-0.03em] ${
            total > 0 ? "text-[var(--accent)]" : "text-[var(--ink-faint)]"
          }`}
        >
          {total}
        </span>
      </div>

      <div data-no-drag="true" className="min-h-0 flex-1 overflow-y-auto pr-0.5">
        {total === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-[var(--ink-faint)]">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--surface-tonal)] text-[var(--ink-muted)]">
              <Check className="h-4.5 w-4.5" strokeWidth={2} />
            </span>
            <span className="text-[12.5px] font-medium">已核对</span>
          </div>
        ) : (
          <div className="space-y-1.5">
            {reviewTasks.map((task) => (
              <div
                key={task.id}
                className="tonal-tile flex items-center justify-between gap-2 px-3 py-2"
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
                  className="apple-press flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--surface-card)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white cursor-pointer"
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
                className="tonal-tile flex w-full items-center justify-between gap-2 px-3 py-2 text-left cursor-pointer"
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
      <div className="mb-3 flex shrink-0 items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span
            style={{ backgroundColor: "var(--tonal-sage-bg)", color: "var(--tonal-sage-ink)" }}
            className="flex h-7.5 w-7.5 items-center justify-center rounded-full"
          >
            <FolderOpen className="h-4 w-4" strokeWidth={2} />
          </span>
          <span className="text-[14px] font-semibold text-[var(--ink-primary)]">文件</span>
          {inboxItems.length > 0 && (
            <span className="tabular-nums rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-ink)]">
              {inboxItems.length}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={busy}
            onClick={handlePick}
            aria-label="导入文件"
            className="apple-press flex h-7 w-7 items-center justify-center rounded-full bg-[var(--surface-tonal)] text-[var(--ink-secondary)] hover:bg-[var(--surface-tonal-hover)] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
          </button>
          <button
            type="button"
            onClick={onOpenFilesView}
            aria-label="文件中心"
            className="apple-press flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-tonal)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2} />
          </button>
        </div>
      </div>

      <div data-no-drag="true" className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5">
        {inboxItems.slice(0, 2).map((cand) => (
          <div
            key={cand.id}
            className="flex items-center justify-between gap-2 rounded-[12px] bg-[var(--accent-soft)]/60 px-3 py-1.5"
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
              className="tonal-tile flex w-full items-center justify-between gap-2 px-3 py-2 text-left cursor-pointer"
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
/* 7. VaultWidget (Duotone Emblem + Clean Tonal 1-Tap Copy Tiles)             */
/* -------------------------------------------------------------------------- */

interface VaultWidgetProps {
  item: GridWidgetItem;
  profileFields: ProfileField[];
  templates: LocalTemplate[];
  onOpenProfileView: () => void;
  onToast: (msg: string, tone?: "success" | "warn" | "error") => void;
}

export const VaultWidget: React.FC<VaultWidgetProps> = ({
  item,
  profileFields,
  templates,
  onOpenProfileView,
  onToast,
}) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const filled = useMemo(
    () => profileFields.filter((f) => f.value.trim().length > 0).slice(0, 4),
    [profileFields]
  );

  async function copy(key: string, text: string, label: string) {
    await window.baydesk.writeClipboard(text);
    setCopiedKey(key);
    onToast(`已复制 ${label}`, "success");
    setTimeout(() => setCopiedKey((c) => (c === key ? null : c)), 1200);
  }

  return (
    <div className="native-widget flex h-full flex-col p-5">
      <div className="mb-3 flex shrink-0 items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span
            style={{ backgroundColor: "var(--tonal-mauve-bg)", color: "var(--tonal-mauve-ink)" }}
            className="flex h-7.5 w-7.5 items-center justify-center rounded-full"
          >
            <KeyRound className="h-3.5 w-3.5" strokeWidth={2} />
          </span>
          <span className="text-[14px] font-semibold text-[var(--ink-primary)]">速取</span>
        </div>
        <button
          type="button"
          onClick={onOpenProfileView}
          aria-label="资料"
          className="apple-press flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-tonal)] hover:text-[var(--ink-primary)] cursor-pointer"
        >
          <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2} />
        </button>
      </div>

      <div data-no-drag="true" className="min-h-0 flex-1 space-y-2 overflow-y-auto">
        {filled.length === 0 && templates.length === 0 ? (
          <button
            type="button"
            onClick={onOpenProfileView}
            className="tonal-tile flex h-full min-h-[72px] w-full flex-col items-center justify-center gap-1.5 text-[var(--ink-muted)] cursor-pointer"
          >
            <KeyRound className="h-4.5 w-4.5" strokeWidth={1.8} />
            <span className="text-[12px] font-medium">配置资料</span>
          </button>
        ) : (
          <>
            {filled.length > 0 && (
              <div className="grid grid-cols-2 gap-1.5">
                {filled.map((field) => {
                  const key = `f-${field.id}`;
                  const copied = copiedKey === key;
                  return (
                    <button
                      key={field.id}
                      type="button"
                      onClick={() => copy(key, field.value, field.label)}
                      className="tonal-tile flex items-center justify-between gap-1.5 px-3 py-2 text-left cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-[10.5px] font-medium text-[var(--ink-faint)]">
                          {field.label}
                        </div>
                        <div className="tabular-nums truncate text-[12px] font-semibold text-[var(--ink-primary)]">
                          {field.sensitive ? "••••••" : field.value}
                        </div>
                      </div>
                      {copied ? (
                        <Check className="h-3.5 w-3.5 shrink-0 text-[var(--tone-success-ink)]" />
                      ) : (
                        <Copy className="h-3 w-3 shrink-0 text-[var(--ink-faint)]" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {item.h >= 3 && templates.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {templates.slice(0, 4).map((tpl) => {
                  const key = `t-${tpl.id}`;
                  const copied = copiedKey === key;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() =>
                        copy(key, renderLocalTemplate(tpl.body, profileFields), tpl.name)
                      }
                      className={`apple-press h-7 max-w-[140px] truncate rounded-full px-3 text-[11.5px] font-medium cursor-pointer ${
                        copied
                          ? "bg-[var(--tone-success-bg)] text-[var(--tone-success-ink)]"
                          : "bg-[var(--surface-tonal)] text-[var(--ink-secondary)] hover:bg-[var(--surface-tonal-hover)]"
                      }`}
                    >
                      {tpl.name}
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 8. WorkloadWidget (Sculptural Numeral + Calm Pill Sparkline)               */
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

  return (
    <div className="native-widget flex h-full flex-col justify-between p-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span className="flex h-7.5 w-7.5 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
            <BarChart3 className="h-4 w-4" strokeWidth={2} />
          </span>
          <span className="text-[14px] font-semibold text-[var(--ink-primary)]">负载</span>
        </div>
        <span className="tabular-nums text-[28px] leading-none font-bold tracking-[-0.03em] text-[var(--ink-primary)]">
          {total}
        </span>
      </div>

      <div
        className="grid items-end gap-1.5 pt-2"
        style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}
      >
        {days.map((cell) => {
          const pct =
            cell.count === 0
              ? 16
              : cell.count === 1
                ? 44
                : cell.count === 2
                  ? 72
                  : 100;
          return (
            <button
              key={cell.dateKey}
              type="button"
              onClick={() => onSelectDay(cell.dateKey)}
              title={`${cell.shortDate} · ${cell.count}`}
              className="apple-press group flex flex-col items-center gap-1.5 cursor-pointer"
            >
              <div className="flex h-11 w-full items-end justify-center">
                <span
                  style={{ height: `${pct}%` }}
                  className={`w-full max-w-[14px] rounded-full transition-colors ${
                    cell.count >= 2
                      ? "bg-[var(--accent)]"
                      : cell.count === 1
                        ? "bg-[var(--accent)]/45"
                        : "bg-[var(--surface-tonal)] group-hover:bg-[var(--surface-tonal-hover)]"
                  }`}
                />
              </div>
              <span
                className={`tabular-nums text-[10px] font-medium ${
                  cell.isToday ? "text-[var(--accent)]" : "text-[var(--ink-faint)]"
                }`}
              >
                {cell.isToday ? "今" : cell.weekdayLabel}
              </span>
            </button>
          );
        })}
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
      className="native-widget flex h-full flex-col justify-between p-5"
    >
      <div className="flex shrink-0 items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span className="flex h-7.5 w-7.5 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
            <Sparkles className="h-3.5 w-3.5" strokeWidth={2.1} />
          </span>
          <span className="text-[14px] font-semibold text-[var(--ink-primary)]">速录</span>
        </div>
        {(attachedDoc || composer.attachedImage) && (
          <button
            type="button"
            onClick={() => {
              setAttachedDoc(null);
              composer.setAttachedImage(null);
            }}
            className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-ink)] cursor-pointer"
          >
            <span className="max-w-[110px] truncate">
              {attachedDoc?.name ?? composer.attachedImage?.name ?? "截图"}
            </span>
            <X className="h-3 w-3" />
          </button>
        )}
      </div>

      {composer.pendingCandidates ? (
        <div data-no-drag="true" className="mt-2 min-h-0 flex-1 overflow-y-auto">
          <NoticeCandidatesPanel
            compact
            candidates={composer.pendingCandidates}
            onCancel={() => composer.setPendingCandidates(null)}
            onConfirm={handleConfirm}
          />
        </div>
      ) : (
        <div className="mt-2 flex items-center gap-1.5 rounded-full bg-[var(--surface-tonal)] py-1 pr-1.5 pl-3.5">
          <textarea
            rows={1}
            value={composer.text}
            onChange={(e) => composer.setText(e.target.value)}
            onPaste={composer.handlePaste}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && canSend) {
                e.preventDefault();
                handleSubmit();
              }
            }}
            placeholder="粘贴通知或截图…"
            className="h-6 min-w-0 flex-1 resize-none overflow-hidden bg-transparent py-0.5 text-[13px] leading-5 text-[var(--ink-primary)] placeholder:text-[var(--ink-faint)] focus:outline-none"
          />
          <button
            type="button"
            disabled={busy}
            onClick={handlePick}
            aria-label="附件"
            className="apple-press flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            <Paperclip className="h-3.5 w-3.5" strokeWidth={2} />
          </button>
          <button
            type="button"
            disabled={!canSend}
            onClick={handleSubmit}
            aria-label="解析"
            className="apple-press flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-white disabled:opacity-35 cursor-pointer"
          >
            <Send className="h-3.5 w-3.5" strokeWidth={2} />
          </button>
        </div>
      )}
    </div>
  );
};
