import React, { useEffect, useMemo, useState } from "react";
import { Calendar as CalendarIcon, GitCommitHorizontal, Plus, X } from "lucide-react";
import type {
  CourseScheduleItem,
  EventTag,
  TaskItem,
} from "../../../shared/types";
import { ScheduleMatrixWidget } from "../components/dashboard/ScheduleMatrixWidget";
import { getTonalSurface } from "../lib/palette";
import { TimelineView } from "./TimelineView";

export type ScheduleViewMode = "calendar" | "timeline";

interface ScheduleViewProps {
  tasks: TaskItem[];
  timetable: CourseScheduleItem[];
  courses: string[];
  eventTags: EventTag[];
  selectedCourse: string | null;
  searchQuery: string;
  selectedTaskId: string | null;
  initialMode?: ScheduleViewMode;
  initialDayKey?: string | null;
  onSelectTask: (taskId: string) => void;
  onQuickCreateForDate: (dateYmd: string) => void;
  onClearCourseFilter: () => void;
  onToast: (msg: string, tone?: "success" | "warn" | "error") => void;
}

export const ScheduleView: React.FC<ScheduleViewProps> = ({
  tasks,
  timetable,
  courses,
  eventTags,
  selectedCourse,
  searchQuery,
  selectedTaskId,
  initialMode = "calendar",
  initialDayKey = null,
  onSelectTask,
  onQuickCreateForDate,
  onClearCourseFilter,
  onToast,
}) => {
  const [mode, setMode] = useState<ScheduleViewMode>(initialMode);
  const [nowMs, setNowMs] = useState(() => Date.now());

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
      if (selectedCourse && t.courseOrOrg !== selectedCourse) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        (t.courseOrOrg ?? "").toLowerCase().includes(q) ||
        (t.tags ?? []).some((tag) => tag.toLowerCase().includes(q))
      );
    });
  }, [tasks, selectedCourse, searchQuery]);

  const filteredTimetable = useMemo(() => {
    if (!selectedCourse) return timetable;
    return timetable.filter((c) => c.course === selectedCourse);
  }, [timetable, selectedCourse]);

  const courseTonal = selectedCourse ? getTonalSurface(selectedCourse, courses) : null;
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
                transition: "transform 300ms var(--motion-spatial)",
              }}
              className="pointer-events-none absolute top-[3px] bottom-[3px] left-[3px] w-[calc((100%-6px)/2)] rounded-full bg-[var(--surface-card)] shadow-[var(--shadow-xs)] will-change-transform"
            />
            <button
              type="button"
              role="tab"
              aria-selected={mode === "calendar"}
              onClick={() => setMode("calendar")}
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
              onClick={() => setMode("timeline")}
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

          {selectedCourse && courseTonal && (
            <button
              type="button"
              onClick={onClearCourseFilter}
              style={{
                backgroundColor: courseTonal.bg,
                color: courseTonal.ink,
              }}
              className="apple-press inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-semibold cursor-pointer"
            >
              <span className="max-w-[140px] truncate">{selectedCourse}</span>
              <X className="h-3 w-3" strokeWidth={2.4} />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => onQuickCreateForDate(todayYmd)}
          className="btn-secondary btn-sm apple-press"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={2.1} />
          <span>新建事项</span>
        </button>
      </div>

      {/* Consistent Full-Width Content Container */}
      <div className="min-w-0">
        {mode === "calendar" ? (
          <ScheduleMatrixWidget
            standalone
            initialMode="week"
            tasks={filteredTasks}
            timetable={filteredTimetable}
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
            selectedCourse={selectedCourse}
            searchQuery={searchQuery}
            selectedTaskId={selectedTaskId}
            initialDayKey={initialDayKey}
            onSelectTask={onSelectTask}
            onClearCourseFilter={onClearCourseFilter}
          />
        )}
      </div>
    </div>
  );
};
