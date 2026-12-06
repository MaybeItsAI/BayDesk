import React, { useState } from "react";
import { BellRing, Check, GitMerge, Layers, MapPin, X } from "lucide-react";
import { resolveEventKind } from "../../../../shared/eventModel";
import type {
  CommitNoticeDecision,
  CommitPendingCandidateDecision,
  PersistedNoticeCandidate,
} from "../../../../shared/types";
import { NoticeCandidatesPanel } from "../NoticeCandidatesPanel";
import { CandidatesDialog } from "./HeroWidget";

interface PendingNoticeBannerProps {
  candidates: PersistedNoticeCandidate[];
  onToast: (msg: string, tone?: "success" | "warn" | "error") => void;
  className?: string;
}

/**
 * Displays persisted background notice candidates on the homepage.
 * Clean header + actionable cards, zero redundant helper text.
 */
export const PendingNoticeBanner: React.FC<PendingNoticeBannerProps> = ({
  candidates,
  onToast,
  className = "",
}) => {
  const [batchOpen, setBatchOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  if (candidates.length === 0) return null;

  async function handleSingleAction(
    candidate: PersistedNoticeCandidate,
    action: "create" | "update" | "skip"
  ) {
    if (busyId) return;
    setBusyId(candidate.id);
    try {
      if (action === "skip") {
        await window.baydesk.dismissPendingNoticeCandidates([candidate.id]);
        onToast("已忽略", "warn");
        return;
      }
      const decision: CommitPendingCandidateDecision = {
        candidateId: candidate.id,
        action,
        draft: candidate.draft,
        targetTaskId: action === "update" ? candidate.matchedExisting?.taskId : undefined,
      };
      const res = await window.baydesk.commitPendingNoticeCandidates([decision]);
      if (res.updatedCount > 0) {
        onToast(`已更新：${candidate.draft.title}`, "success");
      } else if (res.createdCount > 0) {
        onToast(`已入库：${candidate.draft.title}`, "success");
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleDismissAll() {
    if (busyId) return;
    setBusyId("__all__");
    try {
      await window.baydesk.dismissPendingNoticeCandidates(candidates.map((c) => c.id));
      onToast(`已忽略 ${candidates.length} 条通知`, "warn");
    } finally {
      setBusyId(null);
    }
  }

  async function handleBatchConfirm(decisions: CommitNoticeDecision[]) {
    const mapped: CommitPendingCandidateDecision[] = candidates.map((c, idx) => {
      const d = decisions[idx];
      return {
        candidateId: c.id,
        action: d?.action ?? "skip",
        draft: d?.draft ?? c.draft,
        targetTaskId: d?.targetTaskId,
      };
    });
    const res = await window.baydesk.commitPendingNoticeCandidates(mapped);
    setBatchOpen(false);
    const total = res.createdCount + res.updatedCount;
    onToast(total > 0 ? `已处理 ${total} 条日程` : "已忽略所选通知", total > 0 ? "success" : "warn");
  }

  const visible = candidates.slice(0, 4);

  return (
    <section
      data-testid="pending-notice-banner"
      className={`native-widget border border-[var(--border-subtle)] p-4.5 ${className}`}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)]">
            <BellRing className="h-4 w-4" strokeWidth={2.1} />
          </span>
          <h2 className="text-[15px] font-semibold text-[var(--ink-primary)]">
            待确认通知
          </h2>
          <span className="rounded-full bg-[var(--tone-amber-bg)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--tone-amber-ink)] tabular-nums">
            {candidates.length}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={busyId !== null}
            onClick={() => setBatchOpen(true)}
            className="btn-secondary btn-sm m3-press"
          >
            <Layers className="h-3.5 w-3.5" strokeWidth={2} />
            <span>批量核对</span>
          </button>
          <button
            type="button"
            disabled={busyId !== null}
            onClick={() => void handleDismissAll()}
            className="m3-press h-8 rounded-full px-3 text-[12.5px] font-medium text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            全部忽略
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
        {visible.map((c) => {
          const kind = resolveEventKind(c.draft);
          const matched = c.matchedExisting;
          const isBusy = busyId === c.id || busyId === "__all__";
          return (
            <div
              key={c.id}
              data-testid="pending-notice-item"
              className="flex flex-col justify-between gap-2.5 rounded-[var(--radius-lg)] bg-[var(--surface-subtle)] p-3.5"
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full bg-[var(--surface-card)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--ink-secondary)]">
                    {c.sourceLabel}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${
                      kind === "task"
                        ? "bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)]"
                        : "bg-[var(--tonal-mauve-bg)] text-[var(--tonal-mauve-ink)]"
                    }`}
                  >
                    {kind === "task" ? "任务" : "日程"}
                  </span>
                </div>

                <div className="text-[14px] font-semibold text-[var(--ink-primary)]">
                  {c.draft.title}
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-[var(--ink-muted)] tabular-nums">
                  <span>
                    {c.draft.startDatetime && c.draft.endDatetime
                      ? `${c.draft.startDatetime} ~ ${c.draft.endDatetime.slice(11)}`
                      : c.draft.dueDatetime || "时间待补充"}
                  </span>
                  {c.draft.locationOrLink && (
                    <span className="inline-flex items-center gap-1 truncate">
                      <MapPin className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{c.draft.locationOrLink}</span>
                    </span>
                  )}
                </div>

                {matched && (
                  <div className="flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--tone-amber-bg)] px-2.5 py-1.5 text-[12px] text-[var(--tone-amber-ink)]">
                    <GitMerge className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                    <span className="truncate">{matched.reason}</span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-1.5 pt-0.5">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleSingleAction(c, "skip")}
                  className="inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-[12.5px] font-medium text-[var(--ink-muted)] hover:bg-[var(--tone-danger-bg)] hover:text-[var(--tone-danger-ink)] cursor-pointer disabled:opacity-50"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={2} />
                  <span>忽略</span>
                </button>
                {matched ? (
                  <>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleSingleAction(c, "create")}
                      className="btn-secondary !h-8 !px-3 !text-[12.5px]"
                    >
                      新建
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleSingleAction(c, "update")}
                      className="btn-primary !h-8 !px-3 !text-[12.5px]"
                    >
                      <GitMerge className="h-3.5 w-3.5" strokeWidth={2} />
                      <span>更新原日程</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleSingleAction(c, "create")}
                    className="btn-primary !h-8 !px-3 !text-[12.5px]"
                  >
                    <Check className="h-3.5 w-3.5" strokeWidth={2.3} />
                    <span>确认入库</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {batchOpen && (
        <CandidatesDialog count={candidates.length} onClose={() => setBatchOpen(false)}>
          <NoticeCandidatesPanel
            candidates={candidates}
            onCancel={() => setBatchOpen(false)}
            onConfirm={handleBatchConfirm}
          />
        </CandidatesDialog>
      )}
    </section>
  );
};
