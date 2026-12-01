import React, { useMemo, useState } from "react";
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
  Plus,
  StickyNote,
  Trash2,
} from "lucide-react";
import type {
  ArchiveRecord,
  CourseScheduleItem,
  EventTag,
  FileCategory,
  ScratchpadNote,
  TaskItem,
} from "../../../shared/types";
import { getCountdownSummary } from "../lib/datetime";
import { summarizeFileIngestResults } from "../lib/noticeComposer";
import { getCourseTone, getTagTone } from "../lib/palette";

interface CourseHubViewProps {
  courses: string[];
  tasks: TaskItem[];
  archives: ArchiveRecord[];
  timetable: CourseScheduleItem[];
  notes: ScratchpadNote[];
  eventTags: EventTag[];
  selectedCourse: string | null;
  searchQuery: string;
  selectedTaskId: string | null;
  onSelectCourse: (course: string | null) => void;
  onSelectTask: (taskId: string) => void;
  onQuickCreateManual: () => void;
  onOpenSettingsCourses: () => void;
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
  tasks,
  archives,
  timetable,
  notes,
  eventTags,
  selectedCourse,
  searchQuery,
  selectedTaskId,
  onSelectCourse,
  onSelectTask,
  onQuickCreateManual,
  onOpenSettingsCourses,
  onToast,
}) => {
  const [newCourseName, setNewCourseName] = useState("");
  const [addingCourse, setAddingCourse] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [noteDraft, setNoteDraft] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const nowMs = Date.now();
  const q = searchQuery.trim().toLowerCase();

  // Merge configured courses with any courses referenced in tasks/archives/timetable
  const allCourses = useMemo(() => {
    const set = new Set<string>(courses);
    for (const t of tasks) if (t.courseOrOrg) set.add(t.courseOrOrg);
    for (const a of archives) if (a.course && a.status === "archived") set.add(a.course);
    for (const s of timetable) if (s.course) set.add(s.course);
    return Array.from(set);
  }, [courses, tasks, archives, timetable]);

  const courseSummaries = useMemo(() => {
    return allCourses
      .filter((c) => !q || c.toLowerCase().includes(q))
      .map((course) => {
        const courseTasks = tasks.filter(
          (t) => t.courseOrOrg === course && t.status !== "completed"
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

        return {
          course,
          activeTaskCount: courseTasks.length,
          overdueCount,
          nextTask,
          fileCount,
          slots,
          noteCount,
        };
      });
  }, [allCourses, tasks, archives, timetable, notes, q, nowMs]);

  async function handleAddCourse(e: React.FormEvent) {
    e.preventDefault();
    const clean = newCourseName.trim();
    if (!clean) return;
    if (courses.includes(clean)) {
      onToast(`课程「${clean}」已存在`, "warn");
      onSelectCourse(clean);
      setNewCourseName("");
      setAddingCourse(false);
      return;
    }
    await window.baydesk.updateCourses([...courses, clean]);
    setNewCourseName("");
    setAddingCourse(false);
    onToast(`已添加课程：${clean}`, "success");
    onSelectCourse(clean);
  }

  async function handleToggleComplete(e: React.MouseEvent, task: TaskItem) {
    e.stopPropagation();
    const nextStatus = task.status === "completed" ? "active" : "completed";
    await window.baydesk.updateTask(task.id, { status: nextStatus });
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
    if (reviewCount > 0) onToast(`${reviewCount} 个文件进入待确认`, "warn");
    if (firstError) onToast(firstError, "error");
  }

  async function handleAddCourseNote(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedCourse || !noteDraft.trim()) return;
    setSavingNote(true);
    try {
      await window.baydesk.upsertNote({
        content: noteDraft.trim(),
        course: selectedCourse,
      });
      setNoteDraft("");
      onToast("已保存到课程便签", "success");
    } finally {
      setSavingNote(false);
    }
  }

  // ---- Mode 1: All Courses Overview Grid ----
  if (!selectedCourse) {
    return (
      <div className="mx-auto flex min-h-full max-w-[1200px] flex-col gap-5 px-5 py-5 lg:px-7 lg:py-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-[var(--ink-primary)]">
              课程空间
            </h1>
            <p className="mt-0.5 text-[12.5px] text-[var(--ink-muted)]">
              按课程聚合课表、待办 DDL、归档课件与课堂便签
            </p>
          </div>

          <div className="flex items-center gap-2">
            {addingCourse ? (
              <form onSubmit={handleAddCourse} className="flex items-center gap-1.5">
                <input
                  autoFocus
                  value={newCourseName}
                  onChange={(e) => setNewCourseName(e.target.value)}
                  placeholder="输入课程名…"
                  className="ui-input !h-8 w-[180px] !text-[12.5px]"
                />
                <button type="submit" className="btn-primary btn-sm">
                  添加
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAddingCourse(false);
                    setNewCourseName("");
                  }}
                  className="btn-secondary btn-sm"
                >
                  取消
                </button>
              </form>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setAddingCourse(true)}
                  className="btn-primary btn-sm"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={2.1} />
                  <span>新建课程</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenSettingsCourses}
                  className="btn-secondary btn-sm"
                >
                  管理分类
                </button>
              </>
            )}
          </div>
        </div>

        {courseSummaries.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-[14px] border border-dashed border-[var(--border-default)] bg-[var(--surface-card)]/70 py-16 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-[11px] border border-[var(--border-subtle)] bg-[var(--surface-card)] text-[var(--ink-muted)] shadow-[var(--shadow-xs)]">
              <BookOpen className="h-5 w-5" strokeWidth={1.7} />
            </div>
            <div className="mt-3 text-[14px] font-[540] text-[var(--ink-primary)]">
              还没有配置课程空间
            </div>
            <p className="mt-1 max-w-sm text-[12.5px] text-[var(--ink-muted)]">
              添加本学期课程或导入课表后，每门课的 DDL、课件与笔记将自动汇聚在这里。
            </p>
            <button
              type="button"
              onClick={() => setAddingCourse(true)}
              className="btn-primary btn-sm mt-4"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2} />
              <span>添加第一门课程</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {courseSummaries.map((item) => {
              const tone = getCourseTone(item.course, courses);
              const nextCountdown = item.nextTask
                ? getCountdownSummary(item.nextTask.dueDatetime, nowMs)
                : null;

              return (
                <button
                  key={item.course}
                  type="button"
                  onClick={() => onSelectCourse(item.course)}
                  className="group relative flex flex-col justify-between overflow-hidden rounded-[13px] border border-[var(--border-card)] bg-[var(--surface-card)] p-4 text-left shadow-[var(--shadow-card)] transition-all hover:border-[var(--border-strong)] hover:shadow-[var(--shadow-card-hover)] cursor-pointer"
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 h-[3px]"
                    style={{ backgroundColor: tone.ink }}
                  />

                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="truncate text-[15px] font-semibold text-[var(--ink-primary)] group-hover:text-[var(--accent)]">
                        {item.course}
                      </h2>
                      {item.overdueCount > 0 && (
                        <span className="shrink-0 tabular-nums rounded-[5px] bg-[var(--tone-danger-bg)] px-1.5 py-0.5 text-[11px] font-[540] text-[var(--tone-danger-ink)]">
                          {item.overdueCount} 逾期
                        </span>
                      )}
                    </div>

                    {/* Class schedule preview */}
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {item.slots.length > 0 ? (
                        item.slots.slice(0, 2).map((slot) => (
                          <span
                            key={slot.id}
                            className="inline-flex items-center gap-1 rounded-[6px] bg-[var(--surface-subtle)] px-2 py-0.5 text-[11.5px] text-[var(--ink-secondary)]"
                          >
                            <Clock className="h-3 w-3 text-[var(--ink-faint)]" strokeWidth={1.85} />
                            <span className="tabular-nums">
                              {WEEKDAY_NAMES[slot.weekday]} {slot.startTime}
                            </span>
                            {slot.location && (
                              <span className="truncate max-w-[90px] text-[var(--ink-muted)]">
                                · {slot.location}
                              </span>
                            )}
                          </span>
                        ))
                      ) : (
                        <span className="text-[11.5px] text-[var(--ink-faint)]">
                          未关联固定课表时段
                        </span>
                      )}
                    </div>

                    {/* Next upcoming task */}
                    {item.nextTask && nextCountdown && (
                      <div className="mt-3 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)]/75 px-2.5 py-2">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-[var(--ink-muted)]">最近待办</span>
                          <span
                            className={`tabular-nums font-[550] ${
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
                        <div className="mt-0.5 truncate text-[12.5px] font-[520] text-[var(--ink-primary)]">
                          {item.nextTask.title}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Asset counts footer */}
                  <div className="mt-3.5 flex items-center gap-3 border-t border-[var(--border-subtle)] pt-2.5 text-[11.5px] text-[var(--ink-muted)]">
                    <span className="tabular-nums">
                      待办 <strong className="font-[560] text-[var(--ink-primary)]">{item.activeTaskCount}</strong>
                    </span>
                    <span className="text-[var(--border-strong)]">·</span>
                    <span className="tabular-nums">
                      资料 <strong className="font-[560] text-[var(--ink-primary)]">{item.fileCount}</strong>
                    </span>
                    <span className="text-[var(--border-strong)]">·</span>
                    <span className="tabular-nums">
                      便签 <strong className="font-[560] text-[var(--ink-primary)]">{item.noteCount}</strong>
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // ---- Mode 2: Single Course Panoramic Workspace ----
  const tone = getCourseTone(selectedCourse, courses);
  const courseTasks = tasks
    .filter((t) => {
      if (t.courseOrOrg !== selectedCourse) return false;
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
    if (a.course !== selectedCourse || a.status !== "archived") return false;
    if (!q) return true;
    return (
      a.suggestedName.toLowerCase().includes(q) ||
      a.originalName.toLowerCase().includes(q)
    );
  });

  const courseSlots = timetable
    .filter((s) => s.course === selectedCourse)
    .sort((a, b) => a.weekday - b.weekday || a.startTime.localeCompare(b.startTime));

  const courseNotes = notes.filter((n) => n.course === selectedCourse);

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
      className="relative mx-auto flex min-h-full max-w-[1260px] flex-col gap-5 px-5 py-5 lg:px-7 lg:py-6"
    >
      {/* Course Header Banner */}
      <div className="rounded-[14px] border border-[var(--border-card)] bg-[var(--surface-card)] p-4 shadow-[var(--shadow-card)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onSelectCourse(null)}
              className="flex h-8 w-8 items-center justify-center rounded-[8px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
              title="返回全部课程"
              aria-label="返回全部课程"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={2} />
            </button>

            <div className="flex items-center gap-2.5">
              <span
                className="h-6 w-[4px] rounded-full"
                style={{ backgroundColor: tone.ink }}
              />
              <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-[var(--ink-primary)]">
                {selectedCourse}
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {courseSlots.map((slot) => (
                <span
                  key={slot.id}
                  className="inline-flex items-center gap-1.5 rounded-[7px] px-2.5 py-1 text-[12px] font-[500]"
                  style={{ backgroundColor: tone.bg, color: tone.ink }}
                >
                  <Calendar className="h-3.5 w-3.5" strokeWidth={1.9} />
                  <span className="tabular-nums">
                    {WEEKDAY_NAMES[slot.weekday]} {slot.startTime}-{slot.endTime}
                  </span>
                  {slot.location && (
                    <span className="inline-flex items-center gap-0.5 opacity-85">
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
              onClick={onQuickCreateManual}
              className="btn-secondary btn-sm"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2} />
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
                if (reviewCount > 0) onToast(`${reviewCount} 个文件进入待确认`, "warn");
                if (firstError) onToast(firstError, "error");
              }}
              className="btn-primary btn-sm"
            >
              <FileUp className="h-3.5 w-3.5" strokeWidth={2} />
              <span>归档课件</span>
            </button>
          </div>
        </div>
      </div>

      {/* Two-Column Course Hub Workspace */}
      <div className="grid flex-1 grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {/* Left: Course Tasks & Deadlines */}
        <section className="rounded-[13px] border border-[var(--border-card)] bg-[var(--surface-card)] p-4 shadow-[var(--shadow-card)] lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h2 className="text-[14px] font-semibold text-[var(--ink-primary)]">
                课程任务与 DDL
              </h2>
              <span className="tabular-nums rounded-[5px] bg-[var(--surface-muted)] px-1.5 py-0.5 text-[11px] font-[540] text-[var(--ink-muted)]">
                {courseTasks.filter((t) => t.status !== "completed").length} 待办
              </span>
            </div>
          </div>

          {courseTasks.length === 0 ? (
            <div className="rounded-[10px] border border-dashed border-[var(--border-default)] bg-[var(--surface-subtle)]/50 py-10 text-center text-[13px] text-[var(--ink-muted)]">
              本课程暂无待办任务
            </div>
          ) : (
            <div className="space-y-2">
              {courseTasks.map((task) => {
                const done = task.status === "completed";
                const countdown = getCountdownSummary(task.dueDatetime, nowMs);
                const selected = selectedTaskId === task.id;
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
                    className={`flex items-center justify-between gap-3 rounded-[10px] border px-3 py-2.5 transition-all cursor-pointer ${
                      selected
                        ? "border-[var(--accent)]/60 bg-[var(--accent-soft)]/35"
                        : "border-[var(--border-subtle)] bg-[var(--surface-subtle)]/40 hover:border-[var(--border-default)] hover:bg-[var(--surface-subtle)]"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <button
                        type="button"
                        onClick={(e) => handleToggleComplete(e, task)}
                        aria-label={done ? "恢复进行中" : "标为完成"}
                        className={`flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full border transition-colors cursor-pointer ${
                          done
                            ? "border-[var(--tone-success-ink)] bg-[var(--tone-success-ink)] text-white"
                            : "border-[var(--border-strong)] bg-[var(--surface-card)] hover:border-[var(--accent)]"
                        }`}
                      >
                        {done && <Check className="h-3 w-3" strokeWidth={2.5} />}
                      </button>

                      <div className="min-w-0">
                        <div
                          className={`truncate text-[13.5px] font-[520] ${
                            done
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
                                className="rounded-[4px] px-1.5 py-[0.5px] text-[10.5px] font-[520]"
                                style={{ backgroundColor: tagTone.bg, color: tagTone.ink }}
                              >
                                {tagName}
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {!done && (
                      <span
                        className={`shrink-0 tabular-nums rounded-[6px] px-2 py-0.5 text-[11.5px] font-[540] ${
                          countdown.urgency === "overdue"
                            ? "bg-[var(--tone-danger-bg)] text-[var(--tone-danger-ink)]"
                            : countdown.urgency === "urgent"
                              ? "bg-[var(--tone-urgent-bg)] text-[var(--tone-urgent-ink)]"
                              : "bg-[var(--surface-muted)] text-[var(--ink-secondary)]"
                        }`}
                      >
                        {countdown.label}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right: Course Files + Course Notes */}
        <div className="space-y-4 lg:col-span-5">
          {/* Course Files */}
          <section className="rounded-[13px] border border-[var(--border-card)] bg-[var(--surface-card)] p-4 shadow-[var(--shadow-card)]">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FolderOpen className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.9} />
                <h2 className="text-[14px] font-semibold text-[var(--ink-primary)]">
                  课程课件与作业文件
                </h2>
              </div>
              <span className="tabular-nums text-[11.5px] text-[var(--ink-muted)]">
                {courseFiles.length} 个文件
              </span>
            </div>

            {courseFiles.length === 0 ? (
              <div className="rounded-[10px] border border-dashed border-[var(--border-default)] bg-[var(--surface-subtle)]/50 py-7 text-center text-[12.5px] text-[var(--ink-muted)]">
                拖入 PDF / PPTX / DOCX 到此页即可归档
              </div>
            ) : (
              <div className="space-y-1.5">
                {courseFiles.map((file) => (
                  <div
                    key={file.id}
                    className="group flex items-center justify-between gap-2 rounded-[9px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)]/55 px-3 py-2 transition-colors hover:bg-[var(--surface-subtle)]"
                  >
                    <button
                      type="button"
                      onClick={() => file.targetPath && window.baydesk.openFile(file.targetPath)}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
                    >
                      <FileText
                        className="h-4 w-4 shrink-0"
                        style={{ color: tone.ink }}
                        strokeWidth={1.85}
                      />
                      <span className="truncate text-[13px] font-[500] text-[var(--ink-primary)] group-hover:text-[var(--accent)]">
                        {file.suggestedName}
                      </span>
                    </button>

                    <div className="flex shrink-0 items-center gap-1">
                      <span className="rounded-[5px] bg-[var(--surface-muted)] px-1.5 py-0.5 text-[10.5px] text-[var(--ink-muted)]">
                        {FILE_TYPE_LABELS[file.fileType]}
                      </span>
                      {file.targetPath && (
                        <button
                          type="button"
                          onClick={() => window.baydesk.openFile(file.targetPath!)}
                          title="打开文件"
                          className="flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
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

          {/* Course Notes */}
          <section className="rounded-[13px] border border-[var(--border-card)] bg-[var(--surface-card)] p-4 shadow-[var(--shadow-card)]">
            <div className="mb-3 flex items-center gap-2">
              <StickyNote className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.9} />
              <h2 className="text-[14px] font-semibold text-[var(--ink-primary)]">
                课堂便签
              </h2>
            </div>

            <form onSubmit={handleAddCourseNote} className="mb-3 flex gap-1.5">
              <input
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder={`记录「${selectedCourse}」课堂要点或老师要求…`}
                className="ui-input min-w-0 flex-1 !h-8.5 !text-[12.5px]"
              />
              <button
                type="submit"
                disabled={savingNote || !noteDraft.trim()}
                className="btn-primary !h-8.5 !px-3 !text-[12px]"
              >
                记一条
              </button>
            </form>

            {courseNotes.length === 0 ? (
              <div className="text-[12px] text-[var(--ink-faint)]">
                暂无关联该课程的便签
              </div>
            ) : (
              <div className="space-y-1.5">
                {courseNotes.map((note) => (
                  <div
                    key={note.id}
                    className="group flex items-start justify-between gap-2 rounded-[9px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)]/55 px-3 py-2"
                  >
                    <p className="min-w-0 flex-1 whitespace-pre-wrap text-[12.5px] leading-relaxed text-[var(--ink-secondary)]">
                      {note.content}
                    </p>
                    <button
                      type="button"
                      onClick={() => window.baydesk.deleteNote(note.id)}
                      aria-label="删除便签"
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] text-[var(--ink-faint)] opacity-0 transition-opacity hover:bg-[var(--tone-danger-bg)] hover:text-[var(--tone-danger-ink)] group-hover:opacity-100 cursor-pointer"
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
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-slate-950/20 backdrop-blur-[2px]">
          <div className="ui-dialog flex flex-col items-center rounded-[14px] px-10 py-8">
            <div className="flex h-12 w-12 items-center justify-center rounded-[10px] bg-[var(--accent-soft)] text-[var(--accent)]">
              <FileUp className="h-6 w-6" strokeWidth={1.9} />
            </div>
            <div className="mt-3 text-[15px] font-semibold text-[var(--ink-primary)]">
              松开归档到课程文件库
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
