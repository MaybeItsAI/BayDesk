import React, { useMemo, useState } from "react";
import {
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileText,
  Inbox,
  X,
} from "lucide-react";
import type { ArchiveRecord, FileCategory, TaskItem } from "../../../shared/types";
import { getCountdownSummary } from "../lib/datetime";
import { getCourseTone } from "../lib/palette";
import { DateTimePicker } from "../components/DateTimePicker";

interface OverviewViewProps {
  tasks: TaskItem[];
  archives: ArchiveRecord[];
  courses: string[];
  selectedCourse: string | null;
  searchQuery: string;
  selectedTaskId: string | null;
  onSelectTask: (taskId: string) => void;
  onClearCourseFilter: () => void;
  onToast: (msg: string, tone?: "success" | "warn" | "error") => void;
}

const FILE_TYPE_LABELS: Array<{ value: FileCategory; label: string }> = [
  { value: "Slides", label: "课件" },
  { value: "Assignment", label: "作业" },
  { value: "Ref", label: "资料" },
];

export const OverviewView: React.FC<OverviewViewProps> = ({
  tasks,
  archives,
  courses,
  selectedCourse,
  searchQuery,
  selectedTaskId,
  onSelectTask,
  onClearCourseFilter,
  onToast,
}) => {
  const [showCompleted, setShowCompleted] = useState(false);
  const [taskDateDrafts, setTaskDateDrafts] = useState<Record<string, string | null>>({});
  const [fileDrafts, setFileDrafts] = useState<
    Record<string, { course: string; fileType: FileCategory }>
  >({});

  const q = searchQuery.trim().toLowerCase();

  const { urgentTasks, upcomingTasks, completedTasks, reviewTasks } = useMemo(() => {
    const filtered = tasks.filter((t) => {
      if (selectedCourse && t.courseOrOrg !== selectedCourse) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        (t.courseOrOrg ?? "").toLowerCase().includes(q) ||
        (t.locationOrLink ?? "").toLowerCase().includes(q)
      );
    });

    const urgent: TaskItem[] = [];
    const upcoming: TaskItem[] = [];
    const completed: TaskItem[] = [];
    const review: TaskItem[] = [];

    for (const item of filtered) {
      if (item.status === "needs_review") {
        review.push(item);
        continue;
      }
      if (item.status === "completed") {
        completed.push(item);
        continue;
      }
      const cd = getCountdownSummary(item.dueDatetime);
      if (cd.urgency === "overdue" || cd.urgency === "urgent" || cd.urgency === "soon") {
        urgent.push(item);
      } else {
        upcoming.push(item);
      }
    }

    const byDue = (a: TaskItem, b: TaskItem) =>
      getCountdownSummary(a.dueDatetime).sortKey -
      getCountdownSummary(b.dueDatetime).sortKey;

    urgent.sort(byDue);
    upcoming.sort(byDue);

    return {
      urgentTasks: urgent,
      upcomingTasks: upcoming,
      completedTasks: completed,
      reviewTasks: review,
    };
  }, [tasks, selectedCourse, q]);

  const reviewFiles = useMemo(() => {
    return archives.filter((a) => {
      if (a.status !== "needs_review") return false;
      if (selectedCourse && a.course !== selectedCourse) return false;
      if (!q) return true;
      return (
        a.originalName.toLowerCase().includes(q) ||
        a.suggestedName.toLowerCase().includes(q) ||
        (a.course ?? "").toLowerCase().includes(q)
      );
    });
  }, [archives, selectedCourse, q]);

  const totalPendingReview = reviewTasks.length + reviewFiles.length;
  const totalBoardTasks =
    urgentTasks.length + upcomingTasks.length + completedTasks.length;

  async function handleExportAll() {
    const res = await window.baydesk.exportIcs();
    if (res.canceled) return;
    if (res.ok) {
      onToast(`已导出 ${res.count ?? 0} 条日程`, "success");
    } else {
      onToast(res.error ?? "导出失败", "warn");
    }
  }

  async function handleToggleComplete(e: React.MouseEvent, task: TaskItem) {
    e.stopPropagation();
    const nextStatus = task.status === "completed" ? "active" : "completed";
    await window.baydesk.updateTask(task.id, { status: nextStatus });
  }

  async function handleApproveTask(task: TaskItem) {
    const due =
      task.id in taskDateDrafts ? taskDateDrafts[task.id] : task.dueDatetime;
    await window.baydesk.updateTask(task.id, {
      dueDatetime: due,
      status: "active",
      missingFields: due ? [] : task.missingFields,
      validationWarnings: [],
    });
    onToast(`已确认：${task.title}`, "success");
  }

  function getFileDraft(rec: ArchiveRecord) {
    return (
      fileDrafts[rec.id] ?? {
        course: rec.course ?? courses[0] ?? "未分类课程",
        fileType: rec.fileType === "Unknown" ? "Ref" : rec.fileType,
      }
    );
  }

  async function handleApproveFile(rec: ArchiveRecord) {
    const draft = getFileDraft(rec);
    const res = await window.baydesk.confirmArchive({
      id: rec.id,
      course: draft.course,
      fileType: draft.fileType,
      suggestedName: rec.suggestedName,
    });
    if (res.ok) {
      onToast(`已归档：${res.record?.suggestedName ?? rec.suggestedName}`, "success");
    } else {
      onToast(res.error ?? "归档失败", "warn");
    }
  }

  function renderTaskRow(task: TaskItem) {
    const cd = getCountdownSummary(task.dueDatetime);
    const done = task.status === "completed";
    const selected = selectedTaskId === task.id;
    const tone = getCourseTone(task.courseOrOrg, courses);
    const isUrgent = !done && (cd.urgency === "overdue" || cd.urgency === "urgent");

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
        className={`group flex items-center gap-3.5 rounded-2xl px-4 py-3.5 transition-colors cursor-pointer ${
          selected
            ? "bg-[var(--m3-primary-soft)]/55"
            : "hover:bg-[var(--m3-surface-subtle)]"
        }`}
      >
        {/* Checkbox */}
        <button
          type="button"
          onClick={(e) => handleToggleComplete(e, task)}
          aria-label={done ? "标为未完成" : "标为已完成"}
          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-[1.5px] transition-colors cursor-pointer ${
            done
              ? "border-[var(--m3-primary)] bg-[var(--m3-primary)] text-white dark:text-[#062e6f]"
              : "border-[var(--m3-outline)] hover:border-[var(--m3-primary)]"
          }`}
        >
          {done && <Check className="h-3 w-3" strokeWidth={2.6} />}
        </button>

        {/* Info Point 1: Title */}
        <span
          className={`min-w-0 flex-1 truncate text-[14px] ${
            done
              ? "text-[var(--m3-on-surface-muted)] line-through"
              : "font-medium text-[var(--m3-on-surface)]"
          }`}
        >
          {task.title}
        </span>

        {/* Info Point 2: Course Color Badge */}
        {task.courseOrOrg && (
          <span
            className="hidden shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium sm:inline-flex"
            style={{ backgroundColor: tone.bg, color: tone.ink }}
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: tone.ink }}
            />
            <span className="max-w-[128px] truncate">{task.courseOrOrg}</span>
          </span>
        )}

        {/* Info Point 3: Countdown / Due Time */}
        <span
          className={`tabular-nums shrink-0 rounded-full px-2.5 py-1 text-[12px] font-medium ${
            done
              ? "text-[var(--m3-on-surface-muted)]"
              : isUrgent
                ? "bg-[var(--m3-urgent-bg)] text-[var(--m3-urgent-ink)]"
                : cd.urgency === "soon"
                  ? "bg-[var(--m3-review-bg)] text-[var(--m3-review-ink)]"
                  : "text-[var(--m3-on-surface-variant)]"
          }`}
        >
          {cd.label}
        </span>
      </div>
    );
  }

  return (
    <div className="mx-auto flex h-full max-w-[1200px] flex-col p-6 lg:p-7">
      {/* Canvas Header */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-[24px] font-medium tracking-[-0.01em] text-[var(--m3-on-surface)]">
            仪表盘
          </h1>
          {selectedCourse && (
            <button
              type="button"
              onClick={onClearCourseFilter}
              className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12px] font-medium cursor-pointer"
              style={{
                backgroundColor: getCourseTone(selectedCourse, courses).bg,
                color: getCourseTone(selectedCourse, courses).ink,
              }}
            >
              <span>{selectedCourse}</span>
              <X className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={handleExportAll}
          className="m3-btn-tonal m3-btn-sm"
        >
          <CalendarPlus className="h-4 w-4" strokeWidth={1.8} />
          <span>导出 .ics</span>
        </button>
      </div>

      {/* Main Split Body */}
      <div className="flex min-h-0 flex-1 flex-col gap-6 xl:flex-row xl:items-start">
        {/* Left Main Stream (Directly floating on pure white canvas) */}
        <div className="min-w-0 flex-1 space-y-6">
          {totalBoardTasks === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--m3-surface-subtle)] text-[var(--m3-on-surface-muted)]">
                <Inbox className="h-6 w-6" strokeWidth={1.6} />
              </div>
              <div className="mt-4 text-[16px] font-medium text-[var(--m3-on-surface)]">
                暂无日程
              </div>
            </div>
          ) : (
            <>
              {urgentTasks.length > 0 && (
                <section className="space-y-1.5">
                  <div className="flex items-center gap-2 px-4 pb-1">
                    <h2 className="text-[16px] font-medium text-[var(--m3-on-surface)]">
                      近期紧急
                    </h2>
                    <span className="tabular-nums rounded-full bg-[var(--m3-urgent-bg)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--m3-urgent-ink)]">
                      {urgentTasks.length}
                    </span>
                  </div>
                  <div className="space-y-1">{urgentTasks.map(renderTaskRow)}</div>
                </section>
              )}

              {upcomingTasks.length > 0 && (
                <section className="space-y-1.5">
                  <div className="flex items-center gap-2 px-4 pb-1">
                    <h2 className="text-[16px] font-medium text-[var(--m3-on-surface)]">
                      后续日程
                    </h2>
                    <span className="tabular-nums rounded-full bg-[var(--m3-surface-container)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--m3-on-surface-variant)]">
                      {upcomingTasks.length}
                    </span>
                  </div>
                  <div className="space-y-1">{upcomingTasks.map(renderTaskRow)}</div>
                </section>
              )}

              {completedTasks.length > 0 && (
                <section className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => setShowCompleted((v) => !v)}
                    className="flex items-center gap-2 rounded-full px-4 py-1.5 text-[14px] font-medium text-[var(--m3-on-surface-variant)] transition-colors hover:bg-[var(--m3-surface-subtle)] cursor-pointer"
                  >
                    {showCompleted ? (
                      <ChevronDown className="h-4 w-4" strokeWidth={1.8} />
                    ) : (
                      <ChevronRight className="h-4 w-4" strokeWidth={1.8} />
                    )}
                    <span>已完成</span>
                    <span className="tabular-nums text-[12px] text-[var(--m3-on-surface-muted)]">
                      {completedTasks.length}
                    </span>
                  </button>
                  {showCompleted && (
                    <div className="space-y-1">{completedTasks.map(renderTaskRow)}</div>
                  )}
                </section>
              )}
            </>
          )}
        </div>

        {/* Right Narrow Cream-Yellow "Needs Review" Column */}
        <aside className="w-full shrink-0 xl:w-[336px]">
          <div className="rounded-[24px] bg-[var(--m3-review-bg)] p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-[16px] font-medium text-[var(--m3-review-ink)]">
                待确认
              </h2>
              <span className="tabular-nums rounded-full bg-[var(--m3-surface-canvas)]/80 px-2.5 py-0.5 text-[12px] font-medium text-[var(--m3-review-ink)]">
                {totalPendingReview}
              </span>
            </div>

            {totalPendingReview === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl bg-[var(--m3-surface-canvas)]/70 py-10 text-center">
                <CheckCircle2
                  className="h-7 w-7 text-[var(--m3-review-ink)]/70"
                  strokeWidth={1.6}
                />
                <div className="mt-2.5 text-[14px] font-medium text-[var(--m3-review-ink)]">
                  全部已确认
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {reviewTasks.map((task) => {
                  const currentDue =
                    task.id in taskDateDrafts
                      ? taskDateDrafts[task.id]
                      : task.dueDatetime;
                  const tone = getCourseTone(task.courseOrOrg, courses);

                  return (
                    <div
                      key={task.id}
                      className="space-y-3 rounded-2xl bg-[var(--m3-surface-canvas)] p-4"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectTask(task.id)}
                          className="min-w-0 flex-1 text-left cursor-pointer"
                        >
                          {task.courseOrOrg && (
                            <span
                              className="mb-1 inline-flex items-center gap-1.5 text-[12px] font-medium"
                              style={{ color: tone.ink }}
                            >
                              <span
                                className="h-1.5 w-1.5 rounded-full"
                                style={{ backgroundColor: tone.ink }}
                              />
                              <span className="truncate">{task.courseOrOrg}</span>
                            </span>
                          )}
                          <div className="text-[14px] font-medium text-[var(--m3-on-surface)]">
                            {task.title}
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => window.baydesk.deleteTask(task.id)}
                          aria-label="忽略"
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--m3-on-surface-muted)] transition-colors hover:bg-[var(--m3-hover)] hover:text-[var(--m3-on-surface)] cursor-pointer"
                        >
                          <X className="h-4 w-4" strokeWidth={1.8} />
                        </button>
                      </div>

                      <DateTimePicker
                        compact
                        value={currentDue}
                        onChange={(next) =>
                          setTaskDateDrafts((prev) => ({ ...prev, [task.id]: next }))
                        }
                      />

                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => handleApproveTask(task)}
                          className="m3-btn-filled m3-btn-sm"
                        >
                          确认
                        </button>
                      </div>
                    </div>
                  );
                })}

                {reviewFiles.map((rec) => {
                  const draft = getFileDraft(rec);
                  return (
                    <div
                      key={rec.id}
                      className="space-y-3 rounded-2xl bg-[var(--m3-surface-canvas)] p-4"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--m3-surface-container)] text-[var(--m3-on-surface-variant)]">
                            <FileText className="h-4 w-4" strokeWidth={1.8} />
                          </div>
                          <div className="min-w-0 truncate text-[14px] font-medium text-[var(--m3-on-surface)]">
                            {rec.suggestedName}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => window.baydesk.deleteArchiveRecord(rec.id)}
                          aria-label="忽略"
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--m3-on-surface-muted)] transition-colors hover:bg-[var(--m3-hover)] hover:text-[var(--m3-on-surface)] cursor-pointer"
                        >
                          <X className="h-4 w-4" strokeWidth={1.8} />
                        </button>
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        <select
                          value={draft.course}
                          onChange={(e) =>
                            setFileDrafts((prev) => ({
                              ...prev,
                              [rec.id]: { ...draft, course: e.target.value },
                            }))
                          }
                          className="m3-input col-span-2 !h-9 !rounded-xl !px-2.5 !text-[12px] cursor-pointer"
                        >
                          {courses.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                          <option value="未分类课程">未分类课程</option>
                        </select>

                        <select
                          value={draft.fileType}
                          onChange={(e) =>
                            setFileDrafts((prev) => ({
                              ...prev,
                              [rec.id]: {
                                ...draft,
                                fileType: e.target.value as FileCategory,
                              },
                            }))
                          }
                          className="m3-input col-span-1 !h-9 !rounded-xl !px-2.5 !text-[12px] cursor-pointer"
                        >
                          {FILE_TYPE_LABELS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => handleApproveFile(rec)}
                          className="m3-btn-filled m3-btn-sm"
                        >
                          归档
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
