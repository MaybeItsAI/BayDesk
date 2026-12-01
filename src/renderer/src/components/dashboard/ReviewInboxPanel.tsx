import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  FileText,
  Pencil,
  X,
} from "lucide-react";
import type {
  ArchiveRecord,
  EventTag,
  FileCategory,
  TaskItem,
} from "../../../../shared/types";
import { getTaskSourceLabel } from "../../lib/overview";
import { getCourseTone, getTagTone } from "../../lib/palette";
import { DateTimePicker } from "../DateTimePicker";
import { SelectPopover, type SelectOption } from "../SelectPopover";

interface ReviewInboxPanelProps {
  reviewTasks: TaskItem[];
  reviewFiles: ArchiveRecord[];
  courses: string[];
  eventTags: EventTag[];
  highlighted: boolean;
  embedded?: boolean;
  onSelectTask: (taskId: string) => void;
  onDeleteTask: (task: TaskItem) => void;
  onToast: (msg: string, tone?: "success" | "warn" | "error") => void;
}

const FILE_TYPE_OPTIONS: SelectOption[] = [
  { value: "Slides", label: "课件" },
  { value: "Assignment", label: "作业" },
  { value: "Ref", label: "资料" },
];

export const ReviewInboxPanel: React.FC<ReviewInboxPanelProps> = ({
  reviewTasks,
  reviewFiles,
  courses,
  eventTags,
  highlighted,
  embedded = false,
  onSelectTask,
  onDeleteTask,
  onToast,
}) => {
  const [taskDateDrafts, setTaskDateDrafts] = useState<
    Record<string, string | null>
  >({});
  const [fileDrafts, setFileDrafts] = useState<
    Record<string, { course: string; fileType: FileCategory }>
  >({});
  const [expandedSnippets, setExpandedSnippets] = useState<
    Record<string, boolean>
  >({});

  const courseSelectOptions = useMemo<SelectOption[]>(() => {
    const list: SelectOption[] = courses.map((c) => ({
      value: c,
      label: c,
      dotColor: getCourseTone(c, courses).ink,
    }));
    list.push({ value: "未分类课程", label: "未分类课程" });
    return list;
  }, [courses]);

  const totalPending = reviewTasks.length + reviewFiles.length;

  async function handleApproveTask(task: TaskItem) {
    const due =
      task.id in taskDateDrafts ? taskDateDrafts[task.id] : task.dueDatetime;
    await window.baydesk.updateTask(task.id, {
      dueDatetime: due,
      status: "active",
      missingFields: due ? [] : task.missingFields,
      validationWarnings: [],
    });
    onToast(`已采纳：${task.title}`, "success");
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
      onToast(
        `已归档：${res.record?.suggestedName ?? rec.suggestedName}`,
        "success"
      );
    } else {
      onToast(res.error ?? "归档失败", "warn");
    }
  }

  // Auto-collapse into a single ultra-compact status strip when 0 items pending
  if (totalPending === 0) {
    return (
      <div
        className={`flex items-center justify-between rounded-[12px] px-3.5 py-2.5 transition-all ${
          embedded
            ? "bg-[var(--surface-subtle)]/75"
            : highlighted
              ? "widget-card ring-2 ring-[var(--accent)]"
              : "widget-card"
        }`}
      >
        <div className="flex items-center gap-2">
          <CheckCircle2
            className="h-4 w-4 text-[var(--tone-success-ink)]/85"
            strokeWidth={1.9}
          />
          <span className="text-[13px] font-[520] text-[var(--ink-primary)]">
            暂无待确认内容
          </span>
        </div>
        <span className="tabular-nums text-[12px] text-[var(--ink-muted)]">
          全部已核对
        </span>
      </div>
    );
  }

  return (
    <section
      className={
        embedded
          ? ""
          : `widget-card p-4 transition-all ${
              highlighted ? "ring-2 ring-[var(--accent)]" : ""
            }`
      }
    >
      {!embedded && (
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[14px] font-semibold text-[var(--ink-primary)]">
            待确认
          </h2>
          <span className="tabular-nums rounded-full bg-[var(--tone-urgent-bg)] px-2 py-0.5 text-[11.5px] leading-none font-semibold text-[var(--tone-urgent-ink)]">
            {totalPending}
          </span>
        </div>
      )}

      <div className="space-y-2.5">
        {reviewTasks.map((task) => {
          const currentDue =
            task.id in taskDateDrafts ? taskDateDrafts[task.id] : task.dueDatetime;
          const courseTone = getCourseTone(task.courseOrOrg, courses);
          const sourceBadge = getTaskSourceLabel(task);

          return (
            <div
              key={task.id}
              className="relative rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)]/55 p-3 pl-4"
            >
              {/* Subtle Inset 3px Amber Indicator */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-2.5 left-0 w-[3px] rounded-r-full bg-[var(--tone-urgent-bar)]"
              />

              <div className="space-y-2.5">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onSelectTask(task.id)}
                      className="text-left text-[13.5px] leading-snug font-[540] text-[var(--ink-primary)] hover:text-[var(--accent)] cursor-pointer"
                    >
                      {task.title}
                    </button>
                    {(task.tags ?? []).map((tagName) => {
                      const tagTone = getTagTone(tagName, eventTags);
                      return (
                        <span
                          key={tagName}
                          className="rounded-[5px] px-1.5 py-[1px] text-[10.5px] font-[520]"
                          style={{
                            backgroundColor: tagTone.bg,
                            color: tagTone.ink,
                          }}
                        >
                          {tagName}
                        </span>
                      );
                    })}
                  </div>

                  {(task.courseOrOrg || sourceBadge) && (
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11.5px]">
                      {task.courseOrOrg && (
                        <span
                          className="font-[500]"
                          style={{ color: courseTone.ink }}
                        >
                          {task.courseOrOrg}
                        </span>
                      )}
                      {sourceBadge && (
                        <span className="text-[11px] text-[var(--ink-faint)]">
                          {sourceBadge}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {task.validationWarnings.length > 0 && (
                  <div className="space-y-1">
                    {task.validationWarnings.map((w, i) => (
                      <div
                        key={i}
                        className="flex items-start gap-1.5 rounded-[6px] bg-[var(--tone-urgent-bg)] px-2 py-1 text-[11px] leading-snug text-[var(--tone-urgent-ink)]"
                      >
                        <AlertTriangle
                          className="mt-0.5 h-3 w-3 shrink-0"
                          strokeWidth={2}
                        />
                        <span>{w}</span>
                      </div>
                    ))}
                  </div>
                )}

                <DateTimePicker
                  compact
                  value={currentDue}
                  onChange={(next) =>
                    setTaskDateDrafts((prev) => ({ ...prev, [task.id]: next }))
                  }
                />

                {/* Direct Actions: 采纳 / 修改 / 忽略 */}
                <div className="flex items-center justify-end gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => onDeleteTask(task)}
                    className="inline-flex h-7 items-center gap-1 rounded-[6px] px-2 text-[12px] font-[480] text-[var(--ink-muted)] transition-colors hover:bg-[var(--tone-danger-bg)] hover:text-[var(--tone-danger-ink)] cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={1.9} />
                    <span>忽略</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectTask(task.id)}
                    className="btn-secondary !h-7 !rounded-[6px] !px-2.5 !text-[12px]"
                  >
                    <Pencil className="h-3 w-3" strokeWidth={1.9} />
                    <span>修改</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApproveTask(task)}
                    className="btn-primary !h-7 !rounded-[6px] !px-2.5 !text-[12px]"
                  >
                    <Check className="h-3.5 w-3.5" strokeWidth={2.3} />
                    <span>采纳</span>
                  </button>
                </div>
              </div>
            </div>
          );
        })}

        {reviewFiles.map((rec) => {
          const draft = getFileDraft(rec);
          return (
            <div
              key={rec.id}
              className="relative rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)]/55 p-3 pl-4"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-2.5 left-0 w-[3px] rounded-r-full bg-[var(--tone-urgent-bar)]"
              />

              <div className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] bg-[var(--surface-muted)] text-[var(--ink-secondary)]">
                    <FileText className="h-3.5 w-3.5" strokeWidth={1.85} />
                  </div>
                  <div className="min-w-0 truncate text-[13px] font-[520] text-[var(--ink-primary)]">
                    {rec.suggestedName}
                  </div>
                </div>

                {(rec.validationWarnings.length > 0 || rec.snippetPreview) && (
                  <div className="space-y-1">
                    {rec.validationWarnings.slice(0, 2).map((w, i) => (
                      <div
                        key={i}
                        className="flex items-start gap-1.5 rounded-[6px] border border-[var(--tone-urgent-border)] bg-[var(--tone-urgent-bg)] px-2 py-1 text-[11px] leading-snug text-[var(--tone-urgent-ink)]"
                      >
                        <AlertTriangle
                          className="mt-0.5 h-3 w-3 shrink-0"
                          strokeWidth={2}
                        />
                        <span>{w}</span>
                      </div>
                    ))}
                    {rec.snippetPreview && (
                      <div>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedSnippets((prev) => ({
                              ...prev,
                              [rec.id]: !prev[rec.id],
                            }))
                          }
                          className="text-[11px] font-semibold text-[var(--accent-ink)] hover:underline cursor-pointer"
                        >
                          {expandedSnippets[rec.id] ? "收起摘要" : "查看摘要"}
                        </button>
                        {expandedSnippets[rec.id] && (
                          <div className="mt-1 max-h-24 overflow-y-auto rounded-[6px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-2 text-[11px] leading-relaxed text-[var(--ink-secondary)] whitespace-pre-wrap">
                            {rec.snippetPreview}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2">
                  <SelectPopover
                    compact
                    ariaLabel="选择归档课程"
                    value={draft.course}
                    options={courseSelectOptions}
                    onChange={(next) =>
                      setFileDrafts((prev) => ({
                        ...prev,
                        [rec.id]: { ...draft, course: next },
                      }))
                    }
                    className="col-span-2"
                  />
                  <SelectPopover
                    compact
                    ariaLabel="选择文件分类"
                    value={draft.fileType}
                    options={FILE_TYPE_OPTIONS}
                    onChange={(next) =>
                      setFileDrafts((prev) => ({
                        ...prev,
                        [rec.id]: {
                          ...draft,
                          fileType: next as FileCategory,
                        },
                      }))
                    }
                    className="col-span-1"
                  />
                </div>

                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => window.baydesk.deleteArchiveRecord(rec.id)}
                    className="inline-flex h-7 items-center gap-1 rounded-[6px] px-2 text-[12px] font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--tone-danger-bg)] hover:text-[var(--tone-danger-ink)] cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={2} />
                    <span>忽略</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApproveFile(rec)}
                    className="btn-primary !h-7 !rounded-[6px] !px-2.5 !text-[12px]"
                  >
                    <Check className="h-3.5 w-3.5" strokeWidth={2.4} />
                    <span>采纳</span>
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
