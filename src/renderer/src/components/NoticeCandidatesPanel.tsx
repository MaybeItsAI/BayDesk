import React, { useMemo, useState } from "react";
import { AlertTriangle, Check, GitMerge, Plus } from "lucide-react";
import type {
  CommitNoticeDecision,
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
  const [submitting, setSubmitting] = useState(false);

  const selectedCount = useMemo(
    () => candidates.filter((c) => (choices[c.tempId] ?? "create") !== "skip").length,
    [candidates, choices]
  );

  async function handleSubmit() {
    if (submitting || selectedCount === 0) return;
    setSubmitting(true);
    try {
      const decisions: CommitNoticeDecision[] = candidates.map((c) => {
        const action = choices[c.tempId] ?? "create";
        return {
          action,
          draft: c.draft,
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
          const matched = c.matchedExisting;
          const included = action !== "skip";

          return (
            <div
              key={c.tempId}
              className={`rounded-[9px] border p-3 transition-colors ${
                included
                  ? "border-[var(--border-default)] bg-[var(--surface-canvas)]"
                  : "border-[var(--border-subtle)] bg-[var(--surface-subtle)] opacity-60"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-[540] text-[var(--ink-primary)]">
                    {c.draft.title}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11.5px] text-[var(--ink-muted)] tabular-nums">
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
