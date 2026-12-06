import React, { useEffect, useMemo, useState } from "react";
import { BookOpen, Check, X } from "lucide-react";
import { isHomeworkTask } from "../../../../shared/courseFilter";
import type { TaskItem } from "../../../../shared/types";

interface CourseSetupBannerProps {
  tasks: TaskItem[];
  courses: string[];
  onToast: (msg: string, tone?: "success" | "warn" | "error") => void;
  className?: string;
}

/**
 * Surfaces homework tasks that are not bound to any configured course yet,
 * pre-filling the AI-detected course name so the user can confirm and bind in one click.
 */
export const CourseSetupBanner: React.FC<CourseSetupBannerProps> = ({
  tasks,
  courses,
  onToast,
  className = "",
}) => {
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(() => new Set());
  const [draftName, setDraftName] = useState("");
  const [busy, setBusy] = useState(false);

  const unboundHomeworks = useMemo(
    () =>
      tasks.filter(
        (t) =>
          t.status !== "completed" &&
          !t.courseOrOrg &&
          isHomeworkTask(t) &&
          !dismissedIds.has(t.id)
      ),
    [tasks, dismissedIds]
  );

  // Prioritize homework with an AI-suggested course name first
  const primary = useMemo(
    () =>
      unboundHomeworks.find((t) => Boolean(t.suggestedCourse?.trim())) ??
      unboundHomeworks[0] ??
      null,
    [unboundHomeworks]
  );

  useEffect(() => {
    if (!primary) return;
    setDraftName(primary.suggestedCourse?.trim() ?? "");
  }, [primary?.id, primary?.suggestedCourse]);

  if (!primary) return null;

  async function handleConfirm() {
    if (!primary || busy) return;
    const clean = draftName.trim();
    if (!clean) {
      onToast("请先填写课程名称", "warn");
      return;
    }
    setBusy(true);
    try {
      if (!courses.includes(clean)) {
        await window.baydesk.updateCourses([...courses, clean]);
      }

      // Bind primary task + any sibling unbound homework sharing the same suggestedCourse
      const targets = unboundHomeworks.filter(
        (t) =>
          t.id === primary.id ||
          (primary.suggestedCourse &&
            t.suggestedCourse?.trim().toLowerCase() ===
              primary.suggestedCourse.trim().toLowerCase())
      );
      await Promise.all(
        targets.map((t) =>
          window.baydesk.updateTask(t.id, {
            courseOrOrg: clean,
            suggestedCourse: null,
          })
        )
      );

      onToast(
        targets.length > 1
          ? `已添加课程「${clean}」并绑定 ${targets.length} 项作业`
          : `已添加课程「${clean}」并绑定到「${primary.title}」`,
        "success"
      );
    } finally {
      setBusy(false);
    }
  }

  function handleDismiss() {
    if (!primary) return;
    setDismissedIds((prev) => new Set(prev).add(primary.id));
  }

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] bg-[var(--surface-secondary-container)] px-4 py-2.5 text-[var(--surface-secondary-on-container)] ${className}`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5 text-[13px]">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--surface-card)]/80 text-[var(--accent)]">
          <BookOpen className="h-3.5 w-3.5" strokeWidth={2.1} />
        </span>
        <span className="shrink-0 font-semibold">绑定作业课程</span>
        <span className="truncate opacity-80">「{primary.title}」</span>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <input
          value={draftName}
          onChange={(e) => setDraftName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void handleConfirm();
            }
          }}
          placeholder="输入课程名称"
          className="h-8 w-[168px] rounded-full bg-[var(--surface-card)] px-3.5 text-[12.5px] font-medium text-[var(--ink-primary)] placeholder:text-[var(--ink-faint)] focus:ring-2 focus:ring-[var(--accent)] focus:outline-none"
        />
        <button
          type="button"
          disabled={busy || !draftName.trim()}
          onClick={() => void handleConfirm()}
          className="btn-primary m3-press !h-8 !px-3.5 !text-[12px]"
        >
          <Check className="h-3.5 w-3.5" strokeWidth={2.4} />
          <span>确认</span>
        </button>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="关闭"
          className="m3-icon-btn h-7 w-7 opacity-75 hover:opacity-100"
        >
          <X className="h-3.5 w-3.5" strokeWidth={2.1} />
        </button>
      </div>
    </div>
  );
};
