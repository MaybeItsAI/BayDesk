import React, { useEffect, useRef, useState } from "react";
import {
  CalendarClock,
  Check,
  ExternalLink,
  MapPin,
  Pencil,
  Trash2,
} from "lucide-react";
import type { EventTag, TaskItem } from "../../../../shared/types";
import { getCountdownSummary } from "../../lib/datetime";
import {
  extractOpenableUrl,
  formatTaskTimeDisplay,
  getTaskSourceLabel,
  type PostponePreset,
} from "../../lib/overview";
import { getCourseTone, getTagTone } from "../../lib/palette";

interface TaskActionCardProps {
  task: TaskItem;
  courses: string[];
  eventTags: EventTag[];
  nowMs: number;
  selected: boolean;
  hideCourseName?: boolean;
  onSelect: (taskId: string) => void;
  onToggleComplete: (task: TaskItem) => void;
  onPostpone: (task: TaskItem, preset: PostponePreset) => void;
  onDelete: (task: TaskItem) => void;
  onOpenUrl: (url: string) => void;
}

const POSTPONE_OPTIONS: Array<{ preset: PostponePreset; label: string }> = [
  { preset: "plus1d", label: "推迟 1 天" },
  { preset: "tomorrow_night", label: "明晚 23:59" },
  { preset: "plus7d", label: "推迟 1 周" },
];

export const TaskActionCard: React.FC<TaskActionCardProps> = ({
  task,
  courses,
  eventTags,
  nowMs,
  selected,
  hideCourseName = false,
  onSelect,
  onToggleComplete,
  onPostpone,
  onDelete,
  onOpenUrl,
}) => {
  const [postponeOpen, setPostponeOpen] = useState(false);
  const [exitPhase, setExitPhase] = useState<"idle" | "checking" | "collapsing">("idle");
  const postponeRef = useRef<HTMLDivElement>(null);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      for (const t of timersRef.current) window.clearTimeout(t);
    };
  }, []);

  useEffect(() => {
    if (task.status === "completed") {
      setExitPhase("idle");
    }
  }, [task.status]);

  useEffect(() => {
    if (!postponeOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        postponeRef.current &&
        !postponeRef.current.contains(e.target as Node)
      ) {
        setPostponeOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setPostponeOpen(false);
      }
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [postponeOpen]);

  const cd = getCountdownSummary(task.dueDatetime, nowMs);
  const done = task.status === "completed";
  const visuallyChecked = done || exitPhase !== "idle";
  const isOverdue = !visuallyChecked && cd.urgency === "overdue";
  const isUrgent = !visuallyChecked && cd.urgency === "urgent";
  const timeDisplay = formatTaskTimeDisplay(task, nowMs);
  const courseTone = getCourseTone(task.courseOrOrg, courses);
  const openableUrl = extractOpenableUrl(task.locationOrLink);
  const sourceBadge = getTaskSourceLabel(task);

  const statusBarClass = isOverdue
    ? "bg-[var(--tone-danger-bar)]"
    : isUrgent
      ? "bg-[var(--tone-urgent-bar)]"
      : null;

  function handleCheckClick(e: React.MouseEvent) {
    e.stopPropagation();
    if (done) {
      onToggleComplete(task);
      return;
    }
    if (exitPhase !== "idle") return;

    setPostponeOpen(false);
    setExitPhase("checking");
    const t1 = window.setTimeout(() => {
      setExitPhase("collapsing");
    }, 240);
    const t2 = window.setTimeout(() => {
      onToggleComplete(task);
    }, 450);
    timersRef.current.push(t1, t2);
  }

  return (
    <div
      className="todo-collapse-wrap"
      data-exiting={exitPhase === "collapsing" ? "true" : "false"}
    >
      <div className="todo-collapse-inner">
        <div
          role="button"
          tabIndex={0}
          onClick={() => onSelect(task.id)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onSelect(task.id);
            }
          }}
          className={`m3-list-row group relative flex items-center gap-3 rounded-[var(--radius-md)] px-3.5 transition-all cursor-pointer ${
            statusBarClass ? "pl-4" : ""
          } ${postponeOpen ? "z-20" : ""} ${
            selected
              ? "bg-[var(--accent-soft)] ring-1 ring-[var(--accent)]/40"
              : "bg-[var(--surface-tonal)]/75 hover:bg-[var(--surface-tonal)]"
          } ${exitPhase === "checking" ? "opacity-65" : ""}`}
        >
          {/* Subtle Inset 3px Status Indicator for Overdue / Urgent */}
          {statusBarClass && (
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute inset-y-3 left-1 w-[3px] rounded-full ${statusBarClass}`}
            />
          )}

          {/* Left Cluster: Native Circular Checkbox + Crisp Tabular Time */}
          <div className="flex shrink-0 items-center gap-3">
            <button
              type="button"
              onClick={handleCheckClick}
              aria-label={visuallyChecked ? "标为未完成" : "标为已完成"}
              className={`m3-press flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-full border-[1.75px] transition-colors cursor-pointer ${
                visuallyChecked
                  ? "todo-check-pop border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]"
                  : "border-[var(--border-strong)] bg-[var(--surface-card)] hover:border-[var(--accent)]"
              }`}
            >
              {visuallyChecked && <Check className="h-3 w-3" strokeWidth={2.8} />}
            </button>

            <div className="w-[82px] shrink-0">
              <div
                className={`tabular-nums text-[12.5px] leading-tight font-[580] transition-colors ${
                  visuallyChecked
                    ? "text-[var(--ink-faint)]"
                    : isOverdue
                      ? "text-[var(--tone-danger-ink)]"
                      : isUrgent
                        ? "text-[var(--tone-urgent-ink)]"
                        : "text-[var(--ink-primary)]"
                }`}
              >
                {timeDisplay.primary}
              </div>
              {timeDisplay.secondary && (
                <div className="mt-0.5 tabular-nums text-[11px] leading-tight text-[var(--ink-muted)]">
                  {timeDisplay.secondary}
                </div>
              )}
            </div>
          </div>

          {/* Middle Cluster: Two Structured Rows */}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`truncate text-[13.5px] leading-snug transition-all duration-200 ${
                  visuallyChecked
                    ? "font-[450] text-[var(--ink-faint)] line-through"
                    : "font-[550] text-[var(--ink-primary)]"
                }`}
              >
                {task.title}
              </span>

              {(task.tags ?? []).map((tagName) => {
                const tagTone = getTagTone(tagName, eventTags);
                return (
                  <span
                    key={tagName}
                    className={`shrink-0 rounded-full px-2 py-[1.5px] text-[11px] leading-tight font-medium ${
                      visuallyChecked ? "opacity-55" : ""
                    }`}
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

            {((!hideCourseName && task.courseOrOrg) ||
              task.locationOrLink ||
              sourceBadge) && (
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11.5px] text-[var(--ink-muted)]">
                {!hideCourseName && task.courseOrOrg && (
                  <span
                    className="font-[520]"
                    style={{ color: visuallyChecked ? "var(--ink-faint)" : courseTone.ink }}
                  >
                    {task.courseOrOrg}
                  </span>
                )}

                {task.locationOrLink &&
                  (openableUrl ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenUrl(openableUrl);
                      }}
                      title={`打开链接：${openableUrl}`}
                      className="inline-flex max-w-[240px] items-center gap-1 text-[var(--accent-ink)] hover:underline cursor-pointer"
                    >
                      <ExternalLink className="h-3 w-3 shrink-0" strokeWidth={1.9} />
                      <span className="truncate">{task.locationOrLink}</span>
                    </button>
                  ) : (
                    <span className="inline-flex max-w-[220px] items-center gap-1 text-[var(--ink-muted)]">
                      <MapPin className="h-3 w-3 shrink-0 text-[var(--ink-faint)]" strokeWidth={1.9} />
                      <span className="truncate">{task.locationOrLink}</span>
                    </span>
                  ))}

                {sourceBadge && (
                  <span className="max-w-[180px] truncate text-[11px] text-[var(--ink-faint)]">
                    {sourceBadge}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Right Cluster: Clean Countdown Pill + Floating Hover Quick Actions */}
          <div className="relative flex shrink-0 items-center justify-end">
            <span
              className={`tabular-nums rounded-full px-2.5 py-0.5 text-[11.5px] font-[540] transition-opacity ${
                postponeOpen
                  ? "opacity-0"
                  : "group-hover:opacity-0 group-focus-within:opacity-0"
              } ${
                visuallyChecked
                  ? "text-[var(--ink-faint)]"
                  : isOverdue
                    ? "bg-[var(--tone-danger-bg)] text-[var(--tone-danger-ink)]"
                    : isUrgent
                      ? "bg-[var(--tone-urgent-bg)] text-[var(--tone-urgent-ink)]"
                      : "text-[var(--ink-muted)]"
              }`}
            >
              {cd.label}
            </span>

            {/* Floating Hover Capsule */}
            <div
              ref={postponeRef}
              onClick={(e) => e.stopPropagation()}
              className={`absolute right-0 flex items-center gap-0.5 rounded-full border border-[var(--widget-edge)] bg-[var(--surface-card)]/95 p-0.5 shadow-[var(--shadow-pill)] backdrop-blur-md transition-opacity ${
                postponeOpen
                  ? "pointer-events-auto opacity-100"
                  : "pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100"
              }`}
            >
              <button
                type="button"
                onClick={() => onSelect(task.id)}
                title="编辑"
                aria-label="编辑"
                className="m3-press flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-tonal)] hover:text-[var(--ink-primary)] cursor-pointer"
              >
                <Pencil className="h-3.5 w-3.5" strokeWidth={1.85} />
              </button>

              {!done && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setPostponeOpen((v) => !v)}
                    title="延期"
                    aria-label="延期"
                    aria-expanded={postponeOpen}
                    className={`m3-press flex h-7 w-7 items-center justify-center rounded-full cursor-pointer ${
                      postponeOpen
                        ? "bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                        : "text-[var(--ink-muted)] hover:bg-[var(--surface-tonal)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    <CalendarClock className="h-3.5 w-3.5" strokeWidth={1.85} />
                  </button>

                  {postponeOpen && (
                    <div className="ui-popover-enter absolute top-full right-0 z-30 mt-1.5 w-[118px] rounded-[var(--radius-md)] border border-[var(--widget-edge)] bg-[var(--surface-card)] p-1.5 shadow-[var(--shadow-dialog)]">
                      {POSTPONE_OPTIONS.map((opt) => (
                        <button
                          key={opt.preset}
                          type="button"
                          onClick={() => {
                            setPostponeOpen(false);
                            onPostpone(task, opt.preset);
                          }}
                          className="m3-press flex w-full items-center rounded-[var(--radius-sm)] px-2.5 py-1.5 text-left text-[12px] font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-tonal)] hover:text-[var(--accent-ink)] cursor-pointer"
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => onDelete(task)}
                title="删除"
                aria-label="删除"
                className="m3-press flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--tone-danger-bg)] hover:text-[var(--tone-danger-ink)] cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.85} />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
