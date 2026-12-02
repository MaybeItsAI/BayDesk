import React, { useMemo, useState } from "react";
import { AlertTriangle, BookOpen, Check, GitMerge, Plus } from "lucide-react";
import { resolveEventKind } from "../../../shared/eventModel";
import type {
  CommitNoticeDecision,
  EventKind,
  NoticeCandidate,
} from "../../../shared/types";

interface NoticeCandidatesPanelProps {
  candidates: NoticeCandidate[];
  compact?: boolean;
  onCancel: () => void;
  onConfirm: (decisions: CommitNoticeDecision[]) => Promise<void>;
}

type ActionChoice = "create" | "update" | "skip";

export const NoticeCandidatesPanel: React.FC<NoticeCandidatesPanelProps> = ({
  candidates,
  compact = false,
  onCancel,
  onConfirm,
}) => {
  const [choices, setChoices] = useState<Record<string, ActionChoice>>(() => {
    const init: Record<string, ActionChoice> = {};
    for (const c of candidates) {
      if (c.matchedExisting) {
        init[c.tempId] = c.matchedExisting.isDateChanged ? "update" : "skip";
      } else {
        init[c.tempId] = "create";
      }
    }
    return init;
  });
  const [kinds, setKinds] = useState<Record<string, EventKind>>(() => {
    const init: Record<string, EventKind> = {};
    for (const c of candidates) {
      init[c.tempId] = resolveEventKind(c.draft);
    }
    return init;
  });
  const [courseDrafts, setCourseDrafts] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const c of candidates) {
      if (c.draft.suggestedCourse) {
        init[c.tempId] = c.draft.suggestedCourse;
      }
    }
    return init;
  });
  const [bindSuggested, setBindSuggested] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    for (const c of candidates) {
      if (c.draft.suggestedCourse) {
        init[c.tempId] = true;
      }
    }
    return init;
  });
  const [submitting, setSubmitting] = useState(false);

  const selectedCount = useMemo(
    () => candidates.filter((c) => (choices[c.tempId] ?? "create") !== "skip").length,
    [candidates, choices]
  );

  async function handleSubmit() {
    if (submitting || selectedCount === 0) return;
    setSubmitting(true);
    try {
      // Collect any newly confirmed courses so IPC binds them seamlessly
      const coursesToAdd = new Set<string>();
      for (const c of candidates) {
        if ((choices[c.tempId] ?? "create") === "skip") continue;
        if (bindSuggested[c.tempId]) {
          const clean = (courseDrafts[c.tempId] ?? "").trim();
          if (clean) coursesToAdd.add(clean);
        }
      }
      if (coursesToAdd.size > 0) {
        const snap = await window.baydesk.getState();
        const merged = Array.from(
          new Set([...snap.settings.courses, ...Array.from(coursesToAdd)])
        );
        await window.baydesk.updateCourses(merged);
      }

      const decisions: CommitNoticeDecision[] = candidates.map((c) => {
        const action = choices[c.tempId] ?? "create";
        const kind = kinds[c.tempId] ?? resolveEventKind(c.draft);
        const wantBind = Boolean(bindSuggested[c.tempId]);
        const suggestedName = (courseDrafts[c.tempId] ?? "").trim();
        return {
          action,
          draft: {
            ...c.draft,
            kind,
            courseOrOrg:
              wantBind && suggestedName ? suggestedName : c.draft.courseOrOrg,
            suggestedCourse:
              wantBind && suggestedName ? null : c.draft.suggestedCourse ?? null,
          },
          targetTaskId: action === "update" ? c.matchedExisting?.taskId : undefined,
        };
      });
      await onConfirm(decisions);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div
        className={`flex-1 space-y-2 overflow-y-auto pr-0.5 ${
          compact ? "max-h-[210px]" : "max-h-[300px]"
        }`}
      >
        {candidates.map((c) => {
          const action = choices[c.tempId] ?? "create";
          const kind = kinds[c.tempId] ?? resolveEventKind(c.draft);
          const matched = c.matchedExisting;
          const included = action !== "skip";
          const hasSuggested = Boolean(c.draft.suggestedCourse);

          return (
            <div
              key={c.tempId}
              className={`rounded-[11px] border p-3 transition-colors ${
                included
                  ? "border-[var(--border-default)] bg-[var(--surface-canvas)]"
                  : "border-[var(--border-subtle)] bg-[var(--surface-subtle)] opacity-60"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setKinds((prev) => ({
                          ...prev,
                          [c.tempId]: kind === "task" ? "event" : "task",
                        }))
                      }
                      title="点击切换任务/日程类型"
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold cursor-pointer ${
                        kind === "task"
                          ? "bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                          : "bg-[var(--tonal-mauve-bg)] text-[var(--tonal-mauve-ink)]"
                      }`}
                    >
                      {kind === "task" ? "任务" : "日程"}
                    </button>
                    <span className="text-[13px] font-[540] text-[var(--ink-primary)]">
                      {c.draft.title}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[11.5px] text-[var(--ink-muted)] tabular-nums">
                    {c.draft.courseOrOrg && <span>{c.draft.courseOrOrg}</span>}
                    <span>{c.draft.dueDatetime ?? "时间待定（入待确认）"}</span>
                  </div>
                </div>

                {!matched && (
                  <button
                    type="button"
                    onClick={() =>
                      setChoices((prev) => ({
                        ...prev,
                        [c.tempId]: included ? "skip" : "create",
                      }))
                    }
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] border transition-colors cursor-pointer ${
                      included
                        ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                        : "border-[var(--border-strong)] bg-[var(--surface-canvas)]"
                    }`}
                    aria-label={included ? "取消勾选" : "勾选加入"}
                  >
                    {included && <Check className="h-3 w-3" strokeWidth={2.7} />}
                  </button>
                )}
              </div>

              {hasSuggested && kind === "task" && (
                <div className="mt-2 space-y-1.5 rounded-[8px] border border-[var(--accent)]/25 bg-[var(--accent-soft)]/45 p-2">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[var(--accent-ink)]">
                    <span className="inline-flex items-center gap-1">
                      <BookOpen className="h-3 w-3 shrink-0" strokeWidth={2} />
                      <span>未设置课程，自动识别到：</span>
                    </span>
                    <label className="inline-flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(bindSuggested[c.tempId])}
                        onChange={(e) =>
                          setBindSuggested((prev) => ({
                            ...prev,
                            [c.tempId]: e.target.checked,
                          }))
                        }
                        className="accent-[var(--accent)]"
                      />
                      <span>添加并绑定</span>
                    </label>
                  </div>
                  {bindSuggested[c.tempId] && (
                    <input
                      value={courseDrafts[c.tempId] ?? ""}
                      onChange={(e) =>
                        setCourseDrafts((prev) => ({
                          ...prev,
                          [c.tempId]: e.target.value,
                        }))
                      }
                      placeholder="确认课程名"
                      className="h-7 w-full rounded-[7px] border border-[var(--border-default)] bg-[var(--surface-card)] px-2 text-[12px] text-[var(--ink-primary)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  )}
                </div>
              )}

              {c.draft.validationWarnings.length > 0 && (
                <div className="mt-2 flex items-start gap-1.5 rounded-[6px] bg-[var(--tone-amber-bg)] px-2 py-1 text-[11px] text-[var(--tone-amber-ink)]">
                  <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" strokeWidth={2} />
                  <span>{c.draft.validationWarnings[0]}</span>
                </div>
              )}

              {matched && (
                <div className="mt-2 space-y-2 rounded-[7px] border border-[var(--tone-amber-border)] bg-[var(--tone-amber-bg)]/70 p-2">
                  <div className="flex items-start gap-1.5 text-[11.5px] text-[var(--tone-amber-ink)]">
                    <GitMerge className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                    <span>{matched.reason}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { value: "update", label: "更新原日程" },
                        { value: "create", label: "作为新日程" },
                        { value: "skip", label: "忽略" },
                      ] as Array<{ value: ActionChoice; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() =>
                          setChoices((prev) => ({ ...prev, [c.tempId]: opt.value }))
                        }
                        className={`h-6 rounded-[6px] border px-2 text-[11px] font-[520] transition-colors cursor-pointer ${
                          action === opt.value
                            ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                            : "border-[var(--border-default)] bg-[var(--surface-canvas)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-2 pt-0.5">
        <button
          type="button"
          onClick={onCancel}
          className="btn-secondary btn-sm"
        >
          返回编辑
        </button>
        <button
          type="button"
          disabled={submitting || selectedCount === 0}
          onClick={handleSubmit}
          className="btn-primary btn-sm"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={2.1} />
          <span>{submitting ? "处理中…" : `确认入库（${selectedCount}）`}</span>
        </button>
      </div>
    </div>
  );
};
