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
      className={`flex flex-wrap items-center justify-between gap-2 rounded-[16px] border border-[var(--tone-amber-border)] bg-[var(--tone-amber-bg)]/85 px-3.5 py-2 ${className}`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2 text-[12.5px] text-[var(--tone-amber-ink)]">
        <BookOpen className="h-3.5 w-3.5 shrink-0" strokeWidth={2.1} />
        <span className="shrink-0 font-semibold">未设置课程</span>
        <span className="truncate opacity-85">「{primary.title}」</span>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <input
          value={draftName}
          onChange={(e) => setDraftName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void handleConfirm();
            }
          }}
          placeholder="课程名"
          className="h-7 w-[150px] rounded-full border border-[var(--border-default)] bg-[var(--surface-card)] px-3 text-[12px] font-medium text-[var(--ink-primary)] placeholder:text-[var(--ink-faint)] focus:border-[var(--accent)] focus:outline-none"
        />
        <button
          type="button"
          disabled={busy || !draftName.trim()}
          onClick={() => void handleConfirm()}
          className="apple-press inline-flex h-7 items-center gap-1 rounded-full bg-[var(--accent)] px-3 text-[11.5px] font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-40 cursor-pointer"
        >
          <Check className="h-3 w-3" strokeWidth={2.4} />
          <span>确认</span>
        </button>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="关闭"
          className="apple-press flex h-6.5 w-6.5 items-center justify-center rounded-full text-[var(--tone-amber-ink)]/70 hover:bg-black/6 hover:text-[var(--tone-amber-ink)] cursor-pointer"
        >
          <X className="h-3.5 w-3.5" strokeWidth={2.1} />
        </button>
      </div>
    </div>
  );
};
