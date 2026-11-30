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
import type {
  ArchiveRecord,
  EventTag,
  FileCategory,
  TaskItem,
} from "../../../shared/types";
import { getCountdownSummary } from "../lib/datetime";
import { getCourseTone, getTagTone } from "../lib/palette";
import { DateTimePicker } from "../components/DateTimePicker";

interface OverviewViewProps {
  tasks: TaskItem[];
  archives: ArchiveRecord[];
  courses: string[];
  eventTags: EventTag[];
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
  eventTags,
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
        (t.locationOrLink ?? "").toLowerCase().includes(q) ||
        (t.tags ?? []).some((tag) => tag.toLowerCase().includes(q))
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
        className={`group flex items-center gap-3 px-3.5 py-[var(--row-py)] transition-colors cursor-pointer ${
          selected
            ? "bg-[var(--accent-soft)]"
            : "hover:bg-[var(--surface-subtle)]"
        }`}
      >
        {/* Crisp Rounded-Square Checkbox */}
        <button
          type="button"
          onClick={(e) => handleToggleComplete(e, task)}
          aria-label={done ? "标为未完成" : "标为已完成"}
          className={`flex h-[17px] w-[17px] shrink-0 items-center justify-center rounded-[5px] border-[1.5px] transition-colors cursor-pointer ${
            done
              ? "border-[var(--accent)] bg-[var(--accent)] text-white"
              : "border-[var(--border-strong)] bg-[var(--surface-canvas)] hover:border-[var(--accent)]"
          }`}
        >
          {done && <Check className="h-3 w-3" strokeWidth={2.7} />}
        </button>

        {/* Event Tags */}
        {(task.tags ?? []).length > 0 && (
          <span className="flex shrink-0 items-center gap-1">
            {task.tags.map((tagName) => {
              const tagTone = getTagTone(tagName, eventTags);
              return (
                <span
                  key={tagName}
                  className={`rounded-[5px] px-1.5 py-[2px] text-[11px] leading-tight font-[540] ${
                    done ? "opacity-55" : ""
                  }`}
                  style={{ backgroundColor: tagTone.bg, color: tagTone.ink }}
                >
                  {tagName}
                </span>
              );
            })}
          </span>
        )}

        {/* Title */}
        <span
          className={`min-w-0 flex-1 truncate text-[13.5px] ${
            done
              ? "font-[450] text-[var(--ink-faint)] line-through"
              : "font-[500] text-[var(--ink-primary)]"
          }`}
        >
          {task.title}
        </span>

        {/* Course Tag */}
        {task.courseOrOrg && (
          <span
            className="hidden shrink-0 items-center gap-1.5 rounded-[6px] px-2 py-0.5 text-[11.5px] font-[500] sm:inline-flex"
            style={{ backgroundColor: tone.bg, color: tone.ink }}
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: tone.ink }}
            />
            <span className="max-w-[128px] truncate">{task.courseOrOrg}</span>
          </span>
        )}

        {/* Due Countdown */}
        <span
          className={`tabular-nums shrink-0 rounded-[6px] px-2 py-0.5 text-[11.5px] font-[520] ${
            done
              ? "text-[var(--ink-faint)]"
              : isUrgent
                ? "bg-[var(--tone-danger-bg)] text-[var(--tone-danger-ink)]"
                : cd.urgency === "soon"
                  ? "bg-[var(--tone-amber-bg)] text-[var(--tone-amber-ink)]"
                  : "text-[var(--ink-muted)]"
          }`}
        >
          {cd.label}
        </span>
      </div>
    );
  }

  return (
    <div className="mx-auto flex h-full max-w-[1160px] flex-col px-6 py-5 lg:px-7 lg:py-6">
      {/* View Header */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-[var(--ink-primary)]">
            仪表盘
          </h1>
          {selectedCourse && (
            <button
              type="button"
              onClick={onClearCourseFilter}
              className="inline-flex h-7 items-center gap-1.5 rounded-[7px] px-2.5 text-[12px] font-[500] transition-opacity hover:opacity-85 cursor-pointer"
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
          className="btn-secondary btn-sm"
        >
          <CalendarPlus className="h-3.5 w-3.5 text-[var(--ink-muted)]" strokeWidth={1.9} />
          <span>导出 .ics</span>
        </button>
      </div>

      {/* Main Split Workspace */}
      <div className="flex min-h-0 flex-1 flex-col gap-6 xl:flex-row xl:items-start">
        {/* Left Schedule Stream */}
        <div className="min-w-0 flex-1 space-y-5">
          {totalBoardTasks === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-[12px] border border-dashed border-[var(--border-default)] bg-[var(--surface-subtle)]/50 py-16 text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] text-[var(--ink-muted)] shadow-[var(--shadow-xs)]">
                <Inbox className="h-5 w-5" strokeWidth={1.7} />
              </div>
              <div className="mt-3 text-[14px] font-[520] text-[var(--ink-primary)]">
                暂无日程
              </div>
              <div className="mt-1 text-[12.5px] text-[var(--ink-muted)]">
                点击左侧「新建」粘贴通知或拖入文件
              </div>
            </div>
          ) : (
            <>
              {urgentTasks.length > 0 && (
                <section>
                  <div className="mb-2 flex items-center gap-2 px-0.5">
                    <h2 className="text-[13px] font-semibold text-[var(--ink-secondary)]">
                      近期紧急
                    </h2>
                    <span className="tabular-nums rounded-[6px] bg-[var(--tone-danger-bg)] px-1.5 py-0.5 text-[11px] leading-none font-semibold text-[var(--tone-danger-ink)]">
                      {urgentTasks.length}
                    </span>
                  </div>
                  <div className="overflow-hidden rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] divide-y divide-[var(--border-subtle)] shadow-[var(--shadow-xs)]">
                    {urgentTasks.map(renderTaskRow)}
                  </div>
                </section>
              )}

              {upcomingTasks.length > 0 && (
                <section>
                  <div className="mb-2 flex items-center gap-2 px-0.5">
                    <h2 className="text-[13px] font-semibold text-[var(--ink-secondary)]">
                      后续日程
                    </h2>
                    <span className="tabular-nums rounded-[6px] bg-[var(--surface-muted)] px-1.5 py-0.5 text-[11px] leading-none font-medium text-[var(--ink-muted)]">
                      {upcomingTasks.length}
                    </span>
                  </div>
                  <div className="overflow-hidden rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] divide-y divide-[var(--border-subtle)] shadow-[var(--shadow-xs)]">
                    {upcomingTasks.map(renderTaskRow)}
                  </div>
                </section>
              )}

              {completedTasks.length > 0 && (
                <section>
                  <button
                    type="button"
                    onClick={() => setShowCompleted((v) => !v)}
                    className="mb-2 inline-flex items-center gap-1.5 rounded-[7px] px-1.5 py-1 text-[13px] font-[520] text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
                  >
                    {showCompleted ? (
                      <ChevronDown className="h-3.5 w-3.5" strokeWidth={2} />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5" strokeWidth={2} />
                    )}
                    <span>已完成</span>
                    <span className="tabular-nums text-[11.5px] text-[var(--ink-faint)]">
                      {completedTasks.length}
                    </span>
                  </button>
                  {showCompleted && (
                    <div className="overflow-hidden rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] divide-y divide-[var(--border-subtle)]">
                      {completedTasks.map(renderTaskRow)}
                    </div>
                  )}
                </section>
              )}
            </>
          )}
        </div>

        {/* Right Calm Neutral "Needs Review" Panel */}
        <aside className="w-full shrink-0 xl:w-[324px]">
          <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-4">
            <div className="mb-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span
                  className={`h-2 w-2 rounded-full ${
                    totalPendingReview > 0
                      ? "bg-[var(--tone-amber-dot)]"
                      : "bg-[var(--tone-success-ink)]"
                  }`}
                />
                <h2 className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
                  待确认
                </h2>
              </div>
              <span
                className={`tabular-nums rounded-[6px] px-1.5 py-0.5 text-[11.5px] leading-none font-medium ${
                  totalPendingReview > 0
                    ? "border border-[var(--tone-amber-border)] bg-[var(--tone-amber-bg)] text-[var(--tone-amber-ink)]"
                    : "bg-[var(--surface-muted)] text-[var(--ink-muted)]"
                }`}
              >
                {totalPendingReview}
              </span>
            </div>

            {totalPendingReview === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-[10px] border border-dashed border-[var(--border-default)] bg-[var(--surface-canvas)]/70 py-9 text-center">
                <CheckCircle2
                  className="h-6 w-6 text-[var(--tone-success-ink)]/80"
                  strokeWidth={1.7}
                />
                <div className="mt-2 text-[13px] font-[500] text-[var(--ink-secondary)]">
                  全部已确认
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {reviewTasks.map((task) => {
                  const currentDue =
                    task.id in taskDateDrafts
                      ? taskDateDrafts[task.id]
                      : task.dueDatetime;
                  const tone = getCourseTone(task.courseOrOrg, courses);

                  return (
                    <div
                      key={task.id}
                      className="space-y-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-3.5 shadow-[var(--shadow-xs)]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectTask(task.id)}
                          className="min-w-0 flex-1 text-left cursor-pointer"
                        >
                          {((task.tags ?? []).length > 0 || task.courseOrOrg) && (
                            <div className="mb-1 flex flex-wrap items-center gap-1.5">
                              {(task.tags ?? []).map((tagName) => {
                                const tagTone = getTagTone(tagName, eventTags);
                                return (
                                  <span
                                    key={tagName}
                                    className="rounded-[5px] px-1.5 py-[1px] text-[10.5px] font-[540]"
                                    style={{
                                      backgroundColor: tagTone.bg,
                                      color: tagTone.ink,
                                    }}
                                  >
                                    {tagName}
                                  </span>
                                );
                              })}
                              {task.courseOrOrg && (
                                <span
                                  className="inline-flex items-center gap-1 text-[11.5px] font-[520]"
                                  style={{ color: tone.ink }}
                                >
                                  <span
                                    className="h-1.5 w-1.5 rounded-full"
                                    style={{ backgroundColor: tone.ink }}
                                  />
                                  <span className="truncate">{task.courseOrOrg}</span>
                                </span>
                              )}
                            </div>
                          )}
                          <div className="text-[13.5px] leading-snug font-[520] text-[var(--ink-primary)]">
                            {task.title}
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => window.baydesk.deleteTask(task.id)}
                          aria-label="忽略"
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] text-[var(--ink-faint)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" strokeWidth={2} />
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
                          className="btn-primary btn-sm"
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
                      className="space-y-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-3.5 shadow-[var(--shadow-xs)]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] bg-[var(--surface-muted)] text-[var(--ink-secondary)]">
                            <FileText className="h-3.5 w-3.5" strokeWidth={1.85} />
                          </div>
                          <div className="min-w-0 truncate text-[13px] font-[520] text-[var(--ink-primary)]">
                            {rec.suggestedName}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => window.baydesk.deleteArchiveRecord(rec.id)}
                          aria-label="忽略"
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] text-[var(--ink-faint)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" strokeWidth={2} />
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
                          className="ui-input col-span-2 !h-8 !rounded-[7px] !px-2 !text-[12px] cursor-pointer"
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
                          className="ui-input col-span-1 !h-8 !rounded-[7px] !px-2 !text-[12px] cursor-pointer"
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
                          className="btn-primary btn-sm"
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
