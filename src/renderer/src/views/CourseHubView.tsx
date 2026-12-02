import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  Check,
  Clock,
  ExternalLink,
  FileText,
  FileUp,
  FolderOpen,
  MapPin,
  Pencil,
  Plus,
  SlidersHorizontal,
  StickyNote,
  Trash2,
} from "lucide-react";
import type {
  ArchiveRecord,
  CourseMeta,
  CourseScheduleItem,
  EventTag,
  FileCategory,
  ScratchpadNote,
  TaskItem,
} from "../../../shared/types";
import { isCourseTask } from "../../../shared/courseFilter";
import {
  CourseEditorModal,
  type CourseEditorSavePayload,
} from "../components/CourseEditorModal";
import { CourseSetupBanner } from "../components/dashboard/CourseSetupBanner";
import { CourseIconGlyph, resolveCourseIconKey } from "../lib/courseMeta";
import { getCountdownSummary } from "../lib/datetime";
import { summarizeFileIngestResults } from "../lib/noticeComposer";
import { getTagTone, getTonalSurface } from "../lib/palette";

interface CourseHubViewProps {
  courses: string[];
  courseMetas?: Record<string, CourseMeta>;
  tasks: TaskItem[];
  archives: ArchiveRecord[];
  timetable: CourseScheduleItem[];
  notes: ScratchpadNote[];
  eventTags: EventTag[];
  initialCourse?: string | null;
  searchQuery: string;
  selectedTaskId: string | null;
  onClearInitialCourse?: () => void;
  onSelectTask: (taskId: string) => void;
  onQuickCreateManual: () => void;
  onToast: (msg: string, tone?: "success" | "warn" | "error") => void;
}

const WEEKDAY_NAMES = ["", "周一", "周二", "周三", "周四", "周五", "周六", "周日"];

const FILE_TYPE_LABELS: Record<FileCategory, string> = {
  Slides: "课件",
  Assignment: "作业",
  Ref: "资料",
  Unknown: "其他",
};

export const CourseHubView: React.FC<CourseHubViewProps> = ({
  courses,
  courseMetas,
  tasks,
  archives,
  timetable,
  notes,
  eventTags,
  initialCourse = null,
  searchQuery,
  selectedTaskId,
  onClearInitialCourse,
  onSelectTask,
  onQuickCreateManual,
  onToast,
}) => {
  const [activeCourse, setActiveCourse] = useState<string | null>(initialCourse);
  const [manageMode, setManageMode] = useState(false);
  const [confirmDeleteCourse, setConfirmDeleteCourse] = useState<string | null>(null);
  const [editorState, setEditorState] = useState<{
    open: boolean;
    mode: "create" | "edit";
    course: string | null;
  }>({ open: false, mode: "create", course: null });

  const [dragging, setDragging] = useState(false);
  const [noteDraft, setNoteDraft] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [exitingIds, setExitingIds] = useState<Record<string, "checking" | "collapsing">>({});
  const exitTimersRef = useRef<number[]>([]);
  const nowMs = Date.now();
  const q = searchQuery.trim().toLowerCase();

  useEffect(() => {
    if (initialCourse) {
      setActiveCourse(initialCourse);
      setManageMode(false);
      onClearInitialCourse?.();
    }
  }, [initialCourse, onClearInitialCourse]);

  useEffect(() => {
    return () => {
      for (const t of exitTimersRef.current) window.clearTimeout(t);
    };
  }, []);

  // If the currently viewed course was deleted, return gracefully to the list
  useEffect(() => {
    if (activeCourse && !courses.includes(activeCourse)) {
      setActiveCourse(null);
    }
  }, [activeCourse, courses]);

  const courseSummaries = useMemo(() => {
    return courses
      .filter((c) => {
        if (!q) return true;
        const sem = courseMetas?.[c]?.semester ?? "";
        return c.toLowerCase().includes(q) || sem.toLowerCase().includes(q);
      })
      .map((course) => {
        const courseTasks = tasks.filter(
          (t) =>
            t.courseOrOrg === course &&
            t.status !== "completed" &&
            isCourseTask(t)
        );
        const overdueCount = courseTasks.filter(
          (t) => getCountdownSummary(t.dueDatetime, nowMs).urgency === "overdue"
        ).length;
        const nextTask = [...courseTasks].sort(
          (a, b) =>
            getCountdownSummary(a.dueDatetime, nowMs).sortKey -
            getCountdownSummary(b.dueDatetime, nowMs).sortKey
        )[0];
        const fileCount = archives.filter(
          (a) => a.course === course && a.status === "archived"
        ).length;
        const slots = timetable
          .filter((s) => s.course === course)
          .sort((a, b) => a.weekday - b.weekday || a.startTime.localeCompare(b.startTime));
        const noteCount = notes.filter((n) => n.course === course).length;
        const meta = courseMetas?.[course];

        return {
          course,
          iconKey: resolveCourseIconKey(course, courseMetas),
          semester: meta?.semester,
          activeTaskCount: courseTasks.length,
          overdueCount,
          nextTask,
          fileCount,
          slots,
          noteCount,
        };
      });
  }, [courses, courseMetas, tasks, archives, timetable, notes, q, nowMs]);

  async function handleSaveCourse(payload: CourseEditorSavePayload) {
    const { originalName, name, icon, semester, slots } = payload;

    // 1. Update configured course list
    let nextCourses: string[];
    if (originalName) {
      nextCourses = courses.map((c) => (c === originalName ? name : c));
      if (!nextCourses.includes(name)) nextCourses.push(name);
    } else {
      nextCourses = courses.includes(name) ? courses : [...courses, name];
    }
    await window.baydesk.updateCourses(nextCourses);

    // 2. Update course metadata (icon + semester)
    const nextMetas: Record<string, CourseMeta> = { ...(courseMetas ?? {}) };
    if (originalName && originalName !== name) {
      delete nextMetas[originalName];
    }
    nextMetas[name] = {
      icon,
      ...(semester ? { semester } : {}),
    };
    await window.baydesk.updateCourseMetas(nextMetas);

    // 3. Sync linked timetable slots
    const unaffectedSlots = timetable.filter(
      (s) => s.course !== name && (originalName ? s.course !== originalName : true)
    );
    await window.baydesk.saveTimetable([...unaffectedSlots, ...slots]);

    // 4. Migrate existing tasks & notes if course was renamed
    if (originalName && originalName !== name) {
      const boundTasks = tasks.filter((t) => t.courseOrOrg === originalName);
      for (const task of boundTasks) {
        await window.baydesk.updateTask(task.id, { courseOrOrg: name });
      }
      const boundNotes = notes.filter((n) => n.course === originalName);
      for (const note of boundNotes) {
        await window.baydesk.upsertNote({
          id: note.id,
          title: note.title,
          content: note.content,
          course: name,
          pinned: note.pinned,
        });
      }
      if (activeCourse === originalName) {
        setActiveCourse(name);
      }
      onToast(`已更新课程「${name}」`, "success");
    } else if (originalName) {
      onToast(`已保存「${name}」`, "success");
    } else {
      onToast(`已创建课程「${name}」`, "success");
    }
  }

  async function handleDeleteCourse(courseName: string) {
    // 1. Remove from courses list
    const nextCourses = courses.filter((c) => c !== courseName);
    await window.baydesk.updateCourses(nextCourses);

    // 2. Clean course metadata
    const nextMetas: Record<string, CourseMeta> = { ...(courseMetas ?? {}) };
    delete nextMetas[courseName];
    await window.baydesk.updateCourseMetas(nextMetas);

    // 3. Remove timetable slots belonging to this course
    const nextTimetable = timetable.filter((s) => s.course !== courseName);
    if (nextTimetable.length !== timetable.length) {
      await window.baydesk.saveTimetable(nextTimetable);
    }

    // 4. Safely unlink course reference from tasks (preserve user's tasks!)
    const boundTasks = tasks.filter((t) => t.courseOrOrg === courseName);
    for (const task of boundTasks) {
      await window.baydesk.updateTask(task.id, { courseOrOrg: null });
    }

    setConfirmDeleteCourse(null);
    if (activeCourse === courseName) {
      setActiveCourse(null);
    }
    if (nextCourses.length === 0) {
      setManageMode(false);
    }
    onToast(`已删除课程「${courseName}」`, "warn");
  }

  function handleToggleComplete(e: React.MouseEvent, task: TaskItem) {
    e.stopPropagation();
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

  async function handleDropFiles(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    const paths = Array.from(e.dataTransfer.files)
      .map((f) => window.baydesk.getPathForFile(f))
      .filter(Boolean);
    if (paths.length === 0) return;
    const results = await window.baydesk.ingestFiles(paths);
    const { archivedCount, reviewCount, firstError } =
      summarizeFileIngestResults(results);
    if (archivedCount > 0) onToast(`已归档 ${archivedCount} 个文件`, "success");
    if (reviewCount > 0) onToast(`${reviewCount} 个待确认`, "warn");
    if (firstError) onToast(firstError, "error");
  }

  async function handleAddCourseNote(e: React.FormEvent) {
    e.preventDefault();
    if (!activeCourse || !noteDraft.trim()) return;
    setSavingNote(true);
    try {
      await window.baydesk.upsertNote({
        content: noteDraft.trim(),
        course: activeCourse,
      });
      setNoteDraft("");
      onToast("已保存", "success");
    } finally {
      setSavingNote(false);
    }
  }

  const editorModal = (
    <CourseEditorModal
      open={editorState.open}
      mode={editorState.mode}
      initialCourseName={editorState.course}
      existingCourses={courses}
      courseMetas={courseMetas}
      timetable={timetable}
      onClose={() => setEditorState((prev) => ({ ...prev, open: false }))}
      onSave={handleSaveCourse}
      onDelete={handleDeleteCourse}
    />
  );

  // ---- Mode 1: All Courses Overview Grid ----
  if (!activeCourse) {
    return (
      <div className="mx-auto flex min-h-full max-w-[1220px] flex-col gap-5 px-6 pt-2 pb-8 lg:px-7">
        <CourseSetupBanner tasks={tasks} courses={courses} onToast={onToast} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="tabular-nums rounded-full bg-[var(--surface-tonal)] px-3 py-1 text-[12px] font-medium text-[var(--ink-secondary)]">
              {courseSummaries.length} 门课程
            </span>
            {manageMode && (
              <span className="rounded-full bg-[var(--surface-primary-container)] px-3 py-1 text-[12px] font-semibold text-[var(--surface-primary-on-container)]">
                管理模式 · 可编辑或删除课程
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setEditorState({ open: true, mode: "create", course: null })
              }
              className="btn-primary btn-sm m3-press"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
              <span>新建课程</span>
            </button>

            {courses.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setManageMode((v) => !v);
                  setConfirmDeleteCourse(null);
                }}
                className={`btn-sm m3-press ${
                  manageMode ? "btn-primary" : "btn-secondary"
                }`}
              >
                {manageMode ? (
                  <>
                    <Check className="h-3.5 w-3.5" strokeWidth={2.4} />
                    <span>完成管理</span>
                  </>
                ) : (
                  <>
                    <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={2} />
                    <span>管理</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {courseSummaries.length === 0 ? (
          <div className="native-widget flex flex-col items-center justify-center py-20 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)]">
              <BookOpen className="h-5 w-5" strokeWidth={1.85} />
            </div>
            <div className="mt-3 text-[14.5px] font-semibold text-[var(--ink-primary)]">
              {courses.length === 0 ? "暂无课程" : "没有匹配的课程"}
            </div>
            {courses.length === 0 && (
              <button
                type="button"
                onClick={() =>
                  setEditorState({ open: true, mode: "create", course: null })
                }
                className="btn-primary btn-sm m3-press mt-4"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
                <span>新建课程</span>
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {courseSummaries.map((item, idx) => {
              const tonal = getTonalSurface(item.course, courses, idx);
              const nextCountdown = item.nextTask
                ? getCountdownSummary(item.nextTask.dueDatetime, nowMs)
                : null;
              const confirmingDelete = confirmDeleteCourse === item.course;

              return (
                <div
                  key={item.course}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    if (manageMode) {
                      setEditorState({
                        open: true,
                        mode: "edit",
                        course: item.course,
                      });
                    } else {
                      setActiveCourse(item.course);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      if (manageMode) {
                        setEditorState({
                          open: true,
                          mode: "edit",
                          course: item.course,
                        });
                      } else {
                        setActiveCourse(item.course);
                      }
                    }
                  }}
                  className={`native-widget m3-press group flex flex-col justify-between p-6 text-left cursor-pointer ${
                    manageMode
                      ? "ring-1.5 ring-[var(--accent)]/35 hover:ring-[var(--accent)]"
                      : "hover:shadow-[var(--shadow-card-hover)]"
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3.5">
                        <span
                          style={{ backgroundColor: tonal.bg, color: tonal.ink }}
                          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[16px]"
                        >
                          <CourseIconGlyph
                            iconKey={item.iconKey}
                            className="h-5.5 w-5.5"
                            strokeWidth={2}
                          />
                        </span>
                        <div className="min-w-0">
                          <h2 className="truncate text-[16px] font-bold tracking-[-0.02em] text-[var(--ink-primary)] group-hover:text-[var(--accent)]">
                            {item.course}
                          </h2>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            {item.semester && (
                              <span className="rounded-full bg-[var(--surface-tonal)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)]">
                                {item.semester}
                              </span>
                            )}
                            {item.overdueCount > 0 && (
                              <span className="tabular-nums rounded-full bg-[var(--tone-danger-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--tone-danger-ink)]">
                                {item.overdueCount} 逾期
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {!manageMode && (
                        <div className="shrink-0 text-right">
                          <div
                            style={{
                              color:
                                item.activeTaskCount > 0
                                  ? tonal.ink
                                  : "var(--ink-faint)",
                            }}
                            className="tabular-nums text-[32px] leading-none font-bold tracking-[-0.04em]"
                          >
                            {item.activeTaskCount}
                          </div>
                          <div className="mt-1 text-[11px] font-medium text-[var(--ink-muted)]">
                            待办
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Class schedule pills */}
                    {item.slots.length > 0 && (
                      <div className="mt-3.5 flex flex-wrap gap-1.5">
                        {item.slots.slice(0, 2).map((slot) => (
                          <span
                            key={slot.id}
                            className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-tonal)] px-2.5 py-1 text-[11.5px] text-[var(--ink-secondary)]"
                          >
                            <Clock className="h-3 w-3 text-[var(--ink-faint)]" strokeWidth={1.9} />
                            <span className="tabular-nums">
                              {WEEKDAY_NAMES[slot.weekday]} {slot.startTime}
                            </span>
                            {slot.location && (
                              <span className="max-w-[90px] truncate text-[var(--ink-muted)]">
                                · {slot.location}
                              </span>
                            )}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Next upcoming task */}
                    {!manageMode && item.nextTask && nextCountdown && (
                      <div className="mt-3.5 rounded-[16px] bg-[var(--surface-tonal)]/75 px-3.5 py-2.5">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-[var(--ink-muted)]">近期</span>
                          <span
                            className={`tabular-nums font-semibold ${
                              nextCountdown.urgency === "overdue"
                                ? "text-[var(--tone-danger-ink)]"
                                : nextCountdown.urgency === "urgent"
                                  ? "text-[var(--tone-urgent-ink)]"
                                  : "text-[var(--accent-ink)]"
                            }`}
                          >
                            {nextCountdown.label}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-[13px] font-[540] text-[var(--ink-primary)]">
                          {item.nextTask.title}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Footer: Metrics OR Manage Actions */}
                  {manageMode ? (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3.5"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setEditorState({
                            open: true,
                            mode: "edit",
                            course: item.course,
                          })
                        }
                        className="btn-secondary !h-8 !px-3.5 !text-[12px]"
                      >
                        <Pencil className="h-3.5 w-3.5" strokeWidth={2} />
                        <span>编辑</span>
                      </button>

                      {confirmingDelete ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteCourse(null)}
                            className="btn-secondary !h-8 !px-3 !text-[12px]"
                          >
                            取消
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteCourse(item.course)}
                            className="m3-press h-8 rounded-full bg-[var(--tone-danger-bg)] px-3.5 text-[12px] font-semibold text-[var(--tone-danger-ink)] cursor-pointer"
                          >
                            确认删除
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteCourse(item.course)}
                          className="m3-press inline-flex h-8 items-center gap-1.5 rounded-full bg-[var(--tone-danger-bg)]/70 px-3.5 text-[12px] font-semibold text-[var(--tone-danger-ink)] hover:bg-[var(--tone-danger-bg)] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={2} />
                          <span>删除</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="mt-4 flex items-center gap-4 text-[11.5px] text-[var(--ink-muted)]">
                      <span className="tabular-nums">
                        文件{" "}
                        <strong className="font-semibold text-[var(--ink-primary)]">
                          {item.fileCount}
                        </strong>
                      </span>
                      <span className="tabular-nums">
                        便签{" "}
                        <strong className="font-semibold text-[var(--ink-primary)]">
                          {item.noteCount}
                        </strong>
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {editorModal}
      </div>
    );
  }

  // ---- Mode 2: Single Course Panoramic Workspace ----
  const tonal = getTonalSurface(activeCourse, courses);
  const activeIconKey = resolveCourseIconKey(activeCourse, courseMetas);
  const activeSemester = courseMetas?.[activeCourse]?.semester;

  const courseTasks = tasks
    .filter((t) => {
      if (t.courseOrOrg !== activeCourse || !isCourseTask(t)) return false;
      if (!q) return true;
      return t.title.toLowerCase().includes(q);
    })
    .sort((a, b) => {
      if (a.status === "completed" && b.status !== "completed") return 1;
      if (a.status !== "completed" && b.status === "completed") return -1;
      return (
        getCountdownSummary(a.dueDatetime, nowMs).sortKey -
        getCountdownSummary(b.dueDatetime, nowMs).sortKey
      );
    });

  const courseFiles = archives.filter((a) => {
    if (a.course !== activeCourse || a.status !== "archived") return false;
    if (!q) return true;
    return (
      a.suggestedName.toLowerCase().includes(q) ||
      a.originalName.toLowerCase().includes(q)
    );
  });

  const courseSlots = timetable
    .filter((s) => s.course === activeCourse)
    .sort((a, b) => a.weekday - b.weekday || a.startTime.localeCompare(b.startTime));

  const courseNotes = notes.filter((n) => n.course === activeCourse);
  const activeTaskCount = courseTasks.filter((t) => t.status !== "completed").length;

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setDragging(false);
        }
      }}
      onDrop={handleDropFiles}
      className="relative mx-auto flex min-h-full max-w-[1260px] flex-col gap-5 px-6 pt-2 pb-8 lg:px-7"
    >
      {/* Tonal Course Header Banner */}
      <div
        style={{ backgroundColor: tonal.bg, color: tonal.ink }}
        className="native-widget-tonal p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setActiveCourse(null)}
              className="m3-press flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-white/60 text-current transition-colors hover:bg-white/85 dark:bg-black/20 dark:hover:bg-black/35"
              title="返回全部课程"
              aria-label="返回全部课程"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={2.2} />
            </button>

            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] bg-white/65 text-current dark:bg-black/25">
              <CourseIconGlyph iconKey={activeIconKey} className="h-5 w-5" strokeWidth={2} />
            </span>

            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[20px] font-bold tracking-[-0.025em]">
                  {activeCourse}
                </h2>
                {activeSemester && (
                  <span className="rounded-full bg-white/60 px-2.5 py-0.5 text-[11.5px] font-semibold dark:bg-black/20">
                    {activeSemester}
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {courseSlots.map((slot) => (
                <span
                  key={slot.id}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white/60 px-3 py-1 text-[12px] font-medium dark:bg-black/20"
                >
                  <Calendar className="h-3.5 w-3.5 opacity-75" strokeWidth={1.9} />
                  <span className="tabular-nums">
                    {WEEKDAY_NAMES[slot.weekday]} {slot.startTime}-{slot.endTime}
                  </span>
                  {slot.location && (
                    <span className="inline-flex items-center gap-0.5 opacity-80">
                      <MapPin className="h-3 w-3" strokeWidth={1.9} />
                      {slot.location}
                    </span>
                  )}
                </span>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setEditorState({ open: true, mode: "edit", course: activeCourse })
              }
              title="编辑课程"
              className="m3-press inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full bg-white/65 px-3.5 text-[12.5px] font-semibold text-current hover:bg-white/90 dark:bg-black/20 dark:hover:bg-black/35"
            >
              <Pencil className="h-3.5 w-3.5" strokeWidth={2} />
              <span>编辑</span>
            </button>
            <button
              type="button"
              onClick={onQuickCreateManual}
              className="m3-press inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full bg-white/70 px-3.5 text-[12.5px] font-semibold text-current hover:bg-white/90 dark:bg-black/25 dark:hover:bg-black/40"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
              <span>新建待办</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                const results = await window.baydesk.pickAndIngestFiles();
                if (results.length === 0) return;
                const { archivedCount, reviewCount, firstError } =
                  summarizeFileIngestResults(results);
                if (archivedCount > 0) onToast(`已归档 ${archivedCount} 个文件`, "success");
                if (reviewCount > 0) onToast(`${reviewCount} 个待确认`, "warn");
                if (firstError) onToast(firstError, "error");
              }}
              className="btn-primary btn-sm m3-press"
            >
              <FileUp className="h-3.5 w-3.5" strokeWidth={2} />
              <span>归档课件</span>
            </button>
          </div>
        </div>
      </div>

      {/* Two-Column Course Hub Workspace */}
      <div className="grid flex-1 grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {/* Left: Course Tasks */}
        <section className="native-widget p-5 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <h3 className="text-[15px] font-semibold text-[var(--ink-primary)]">
                待办
              </h3>
              <span className="tabular-nums rounded-full bg-[var(--surface-tonal)] px-2.5 py-0.5 text-[11.5px] font-semibold text-[var(--ink-secondary)]">
                {activeTaskCount}
              </span>
            </div>
          </div>

          {courseTasks.length === 0 ? (
            <div className="rounded-[18px] bg-[var(--surface-tonal)]/55 py-12 text-center text-[13px] text-[var(--ink-muted)]">
              暂无待办
            </div>
          ) : (
            <div className="space-y-2">
              {courseTasks.map((task) => {
                const done = task.status === "completed";
                const phase = exitingIds[task.id];
                const visuallyChecked = done || Boolean(phase);
                const countdown = getCountdownSummary(task.dueDatetime, nowMs);
                const selected = selectedTaskId === task.id;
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
                        className={`flex items-center justify-between gap-3 rounded-[16px] px-3.5 py-2.5 transition-all cursor-pointer ${
                          selected
                            ? "bg-[var(--accent-soft)] ring-1 ring-[var(--accent)]/40"
                            : "bg-[var(--surface-tonal)]/75 hover:bg-[var(--surface-tonal)]"
                        } ${phase === "checking" ? "opacity-65" : ""}`}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <button
                            type="button"
                            onClick={(e) => handleToggleComplete(e, task)}
                            aria-label={visuallyChecked ? "标为未完成" : "标为已完成"}
                            className={`m3-press flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-full border-[1.75px] transition-colors cursor-pointer ${
                              visuallyChecked
                                ? "todo-check-pop border-[var(--accent)] bg-[var(--accent)] text-white"
                                : "border-[var(--border-strong)] bg-[var(--surface-card)] hover:border-[var(--accent)]"
                            }`}
                          >
                            {visuallyChecked && <Check className="h-3 w-3" strokeWidth={2.8} />}
                          </button>

                          <div className="min-w-0">
                            <div
                              className={`truncate text-[13.5px] font-[540] transition-all ${
                                visuallyChecked
                                  ? "text-[var(--ink-faint)] line-through"
                                  : "text-[var(--ink-primary)]"
                              }`}
                            >
                              {task.title}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11.5px] text-[var(--ink-muted)]">
                              {task.dueDatetime && (
                                <span className="tabular-nums">{task.dueDatetime}</span>
                              )}
                              {(task.tags ?? []).map((tagName) => {
                                const tagTone = getTagTone(tagName, eventTags);
                                return (
                                  <span
                                    key={tagName}
                                    className="rounded-full px-2 py-[0.5px] text-[10.5px] font-[540]"
                                    style={{ backgroundColor: tagTone.bg, color: tagTone.ink }}
                                  >
                                    {tagName}
                                  </span>
                                );
                              })}
                            </div>
                          </div>
                        </div>

                        {!visuallyChecked && (
                          <span
                            className={`shrink-0 tabular-nums rounded-full px-2.5 py-0.5 text-[11.5px] font-[550] ${
                              countdown.urgency === "overdue"
                                ? "bg-[var(--tone-danger-bg)] text-[var(--tone-danger-ink)]"
                                : countdown.urgency === "urgent"
                                  ? "bg-[var(--tone-urgent-bg)] text-[var(--tone-urgent-ink)]"
                                  : "bg-[var(--surface-card)] text-[var(--ink-secondary)]"
                            }`}
                          >
                            {countdown.label}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right: Course Files + Warm Paper Course Notes */}
        <div className="space-y-4 lg:col-span-5">
          {/* Course Files */}
          <section className="native-widget p-5">
            <div className="mb-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)]">
                  <FolderOpen className="h-4 w-4" strokeWidth={2} />
                </span>
                <h3 className="text-[15px] font-semibold text-[var(--ink-primary)]">
                  课件与文件
                </h3>
              </div>
              <span className="tabular-nums rounded-full bg-[var(--surface-tonal)] px-2.5 py-0.5 text-[11.5px] font-semibold text-[var(--ink-secondary)]">
                {courseFiles.length}
              </span>
            </div>

            {courseFiles.length === 0 ? (
              <div className="rounded-[18px] bg-[var(--surface-tonal)]/55 py-8 text-center text-[12.5px] text-[var(--ink-muted)]">
                拖入文件
              </div>
            ) : (
              <div className="space-y-1.5">
                {courseFiles.map((file) => (
                  <div
                    key={file.id}
                    className="tonal-tile group flex items-center justify-between gap-2 px-3 py-2"
                  >
                    <button
                      type="button"
                      onClick={() => file.targetPath && window.baydesk.openFile(file.targetPath)}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
                    >
                      <span
                        style={{ backgroundColor: tonal.bg, color: tonal.ink }}
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[10px]"
                      >
                        <FileText className="h-3.5 w-3.5" strokeWidth={1.9} />
                      </span>
                      <span className="truncate text-[13px] font-[520] text-[var(--ink-primary)] group-hover:text-[var(--accent)]">
                        {file.suggestedName}
                      </span>
                    </button>

                    <div className="flex shrink-0 items-center gap-1">
                      <span className="rounded-full bg-[var(--surface-card)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--ink-muted)]">
                        {FILE_TYPE_LABELS[file.fileType]}
                      </span>
                      {file.targetPath && (
                        <button
                          type="button"
                          onClick={() => window.baydesk.openFile(file.targetPath!)}
                          title="打开"
                          className="m3-press flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-card)] hover:text-[var(--ink-primary)] cursor-pointer"
                        >
                          <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.9} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Warm Paper Course Notes */}
          <section
            style={{
              backgroundColor: "var(--surface-note-bg)",
              color: "var(--surface-note-ink)",
            }}
            className="native-widget-tonal p-5"
          >
            <div className="mb-3.5 flex items-center gap-2.5">
              <span
                style={{
                  backgroundColor: "var(--surface-note-tonal)",
                  color: "var(--surface-note-ink)",
                }}
                className="flex h-8 w-8 items-center justify-center rounded-full"
              >
                <StickyNote className="h-4 w-4" strokeWidth={2} />
              </span>
              <h3 className="text-[15px] font-semibold">便签</h3>
            </div>

            <form onSubmit={handleAddCourseNote} className="mb-3 flex gap-2">
              <input
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder="记一条…"
                style={{
                  backgroundColor: "var(--surface-note-tonal)",
                  color: "var(--surface-note-ink)",
                }}
                className="h-9 min-w-0 flex-1 rounded-full px-3.5 text-[12.5px] placeholder:opacity-55 focus:ring-2 focus:ring-[var(--accent)]/40 focus:outline-none"
              />
              <button
                type="submit"
                disabled={savingNote || !noteDraft.trim()}
                className="btn-primary m3-press !h-9 !px-3.5 !text-[12px]"
              >
                保存
              </button>
            </form>

            {courseNotes.length === 0 ? (
              <div
                style={{ color: "var(--surface-note-muted)" }}
                className="py-3 text-center text-[12.5px]"
              >
                暂无便签
              </div>
            ) : (
              <div className="space-y-1.5">
                {courseNotes.map((note) => (
                  <div
                    key={note.id}
                    style={{ backgroundColor: "var(--surface-note-tonal)" }}
                    className="group flex items-start justify-between gap-2 rounded-[14px] px-3.5 py-2.5"
                  >
                    <p className="min-w-0 flex-1 whitespace-pre-wrap text-[12.5px] leading-relaxed opacity-90">
                      {note.content}
                    </p>
                    <button
                      type="button"
                      onClick={() => window.baydesk.deleteNote(note.id)}
                      aria-label="删除"
                      className="m3-press flex h-6 w-6 shrink-0 items-center justify-center rounded-full opacity-0 transition-opacity hover:bg-[var(--tone-danger-bg)] hover:text-[var(--tone-danger-ink)] group-hover:opacity-100 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.85} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-slate-950/20 backdrop-blur-[3px]">
          <div className="ui-sheet-dialog flex flex-col items-center rounded-[28px] px-10 py-8" data-visible="true">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)]">
              <FileUp className="h-6 w-6" strokeWidth={1.9} />
            </div>
            <div className="mt-3 text-[15px] font-semibold text-[var(--ink-primary)]">
              松开归档
            </div>
          </div>
        </div>
      )}

      {editorModal}
    </div>
  );
};
