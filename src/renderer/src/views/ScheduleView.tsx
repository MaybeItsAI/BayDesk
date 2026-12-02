import React, { useEffect, useMemo, useState } from "react";
import { Calendar as CalendarIcon, GitCommitHorizontal, Plus } from "lucide-react";
import type {
  CourseScheduleItem,
  EventTag,
  TaskItem,
} from "../../../shared/types";
import { ScheduleMatrixWidget } from "../components/dashboard/ScheduleMatrixWidget";
import { TimelineView } from "./TimelineView";

export type ScheduleViewMode = "calendar" | "timeline";

interface ScheduleViewProps {
  tasks: TaskItem[];
  timetable: CourseScheduleItem[];
  courses: string[];
  eventTags: EventTag[];
  searchQuery: string;
  selectedTaskId: string | null;
  initialMode?: ScheduleViewMode;
  initialDayKey?: string | null;
  onSelectTask: (taskId: string) => void;
  onQuickCreateForDate: (dateYmd: string) => void;
  onToast: (msg: string, tone?: "success" | "warn" | "error") => void;
}

export const ScheduleView: React.FC<ScheduleViewProps> = ({
  tasks,
  timetable,
  courses,
  eventTags,
  searchQuery,
  selectedTaskId,
  initialMode = "calendar",
  initialDayKey = null,
  onSelectTask,
  onQuickCreateForDate,
  onToast,
}) => {
  const [mode, setMode] = useState<ScheduleViewMode>(initialMode);
  const [modeDir, setModeDir] = useState<"initial" | "next" | "prev">("initial");
  const [nowMs, setNowMs] = useState(() => Date.now());

  function handleSelectMode(next: ScheduleViewMode) {
    if (next === mode) return;
    setModeDir(next === "timeline" ? "next" : "prev");
    setMode(next);
  }

  const modeMotionClass =
    modeDir === "next"
      ? "ui-axis-next"
      : modeDir === "prev"
        ? "ui-axis-prev"
        : "";

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (initialDayKey) {
      setMode("timeline");
    }
  }, [initialDayKey]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((t) => {
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        (t.courseOrOrg ?? "").toLowerCase().includes(q) ||
        (t.tags ?? []).some((tag) => tag.toLowerCase().includes(q))
      );
    });
  }, [tasks, searchQuery]);

  const todayYmd = useMemo(() => {
    const d = new Date(nowMs);
    const pad2 = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }, [nowMs]);

  return (
    <div className="mx-auto flex max-w-[1460px] flex-col gap-4 px-7 pt-1 pb-10">
      {/* Persistent, Stable Top Bar — Switching Calendar / Timeline Never Shifts UI */}
      <div className="flex h-10 shrink-0 items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <div
            className="ui-segmented relative grid grid-cols-2"
            role="tablist"
            aria-label="日程视图"
          >
            <span
              aria-hidden="true"
              style={{
                transform: `translate3d(${mode === "timeline" ? 100 : 0}%, 0, 0)`,
                transition: "transform 300ms var(--motion-spring-crisp)",
              }}
              className="pointer-events-none absolute top-[3px] bottom-[3px] left-[3px] w-[calc((100%-6px)/2)] rounded-full bg-[var(--surface-card)] shadow-[var(--shadow-xs)] will-change-transform"
            />
            <button
              type="button"
              role="tab"
              aria-selected={mode === "calendar"}
              onClick={() => handleSelectMode("calendar")}
              className={`relative z-10 flex h-[30px] min-w-[86px] items-center justify-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-semibold transition-colors cursor-pointer ${
                mode === "calendar"
                  ? "text-[var(--ink-primary)]"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <CalendarIcon className="h-3.5 w-3.5" strokeWidth={2} />
              <span>日历</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "timeline"}
              onClick={() => handleSelectMode("timeline")}
              className={`relative z-10 flex h-[30px] min-w-[86px] items-center justify-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-semibold transition-colors cursor-pointer ${
                mode === "timeline"
                  ? "text-[var(--ink-primary)]"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <GitCommitHorizontal className="h-3.5 w-3.5" strokeWidth={2} />
              <span>时间线</span>
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onQuickCreateForDate(todayYmd)}
          className="btn-secondary btn-sm m3-press"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={2.1} />
          <span>新建事项</span>
        </button>
      </div>

      {/* Consistent Full-Width Content Container */}
      <div key={mode} className={`${modeMotionClass} min-w-0`}>
        {mode === "calendar" ? (
          <ScheduleMatrixWidget
            standalone
            initialMode="week"
            tasks={filteredTasks}
            timetable={timetable}
            courses={courses}
            eventTags={eventTags}
            nowMs={nowMs}
            selectedTaskId={selectedTaskId}
            onSelectTask={onSelectTask}
            onQuickCreateForDate={onQuickCreateForDate}
            onToast={onToast}
          />
        ) : (
          <TimelineView
            embedded
            tasks={tasks}
            courses={courses}
            eventTags={eventTags}
            searchQuery={searchQuery}
            selectedTaskId={selectedTaskId}
            initialDayKey={initialDayKey}
            onSelectTask={onSelectTask}
          />
        )}
      </div>
    </div>
  );
};
