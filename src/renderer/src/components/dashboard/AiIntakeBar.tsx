import React, { useCallback, useState } from "react";
import {
  ClipboardPaste,
  FileText,
  Paperclip,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import type { CommitNoticeDecision } from "../../../../shared/types";
import { classifyNoticeIngestResult } from "../../lib/noticeComposer";
import {
  isImageFile,
  useNoticeComposer,
  type NoticeFeedback,
} from "../../lib/useNoticeComposer";
import { AttachedImageBanner } from "../AttachedImageBanner";
import { NoticeCandidatesPanel } from "../NoticeCandidatesPanel";

interface AttachedDocument {
  filePath: string;
  name: string;
}

interface AiIntakeBarProps {
  hasApiKey: boolean;
  embedded?: boolean;
  onOpenApiSettings: () => void;
  onToast: (msg: string, tone?: "success" | "warn" | "error") => void;
}

export const AiIntakeBar: React.FC<AiIntakeBarProps> = ({
  hasApiKey,
  embedded = false,
  onOpenApiSettings,
  onToast,
}) => {
  const [attachedDoc, setAttachedDoc] = useState<AttachedDocument | null>(null);
  const [docBusy, setDocBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [feedback, setFeedback] = useState<NoticeFeedback | null>(null);

  const handleTaskCreated = useCallback(
    ({ tone, message }: { tone: "ok" | "warn"; message: string }) => {
      onToast(message, tone === "warn" ? "warn" : "success");
      setFeedback(null);
    },
    [onToast]
  );

  const composer = useNoticeComposer({
    style: "modal",
    onFeedback: setFeedback,
    onTaskCreated: handleTaskCreated,
  });

  const busy = composer.busy || composer.ocrBusy || docBusy;
  const canParse =
    !busy &&
    (composer.text.trim().length > 0 ||
      Boolean(composer.attachedImage) ||
      Boolean(attachedDoc));

  async function handleSubmit() {
    if (!canParse) return;
    if (attachedDoc) {
      setDocBusy(true);
      setFeedback(null);
      try {
        const res = await window.baydesk.analyzeNoticeFile(
          attachedDoc.filePath,
          composer.text.trim() || undefined
        );
        const outcome = classifyNoticeIngestResult(res, "modal");
        if (outcome.shouldClear) {
          composer.clearComposer();
          setAttachedDoc(null);
        }
        if (outcome.kind === "confirm" && outcome.candidates) {
          composer.setPendingCandidates(outcome.candidates);
          setFeedback({ tone: "info", message: outcome.message });
          return;
        }
        if (outcome.kind === "task" && outcome.task) {
          onToast(outcome.message, outcome.tone === "warn" ? "warn" : "success");
          setFeedback(null);
          return;
        }
        setFeedback({ tone: outcome.tone, message: outcome.message });
      } finally {
        setDocBusy(false);
      }
      return;
    }

    await composer.submitNotice(composer.text);
  }

  async function handlePickAttachment() {
    if (busy) return;
    const picked = await window.baydesk.pickNoticeAttachment();
    if (!picked) return;
    setFeedback(null);
    if (picked.kind === "image") {
      setAttachedDoc(null);
      composer.setAttachedImage(picked.image);
    } else {
      composer.setAttachedImage(null);
      setAttachedDoc({ filePath: picked.filePath, name: picked.name });
    }
    composer.focusTextarea();
  }

  async function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length === 0) return;

    const first = files[0];
    if (isImageFile(first)) {
      setAttachedDoc(null);
      await composer.attachImageFile(first, "通知截图.png", "读取拖入图片失败");
      return;
    }

    const filePath = window.baydesk.getPathForFile(first);
    if (!filePath) {
      setFeedback({ tone: "err", message: "无法读取拖入文件路径" });
      return;
    }
    composer.setAttachedImage(null);
    setAttachedDoc({ filePath, name: first.name });
    setFeedback(null);
    composer.focusTextarea();
  }

  async function handleConfirmCandidates(decisions: CommitNoticeDecision[]) {
    const res = await window.baydesk.commitNoticeBatch(decisions);
    composer.clearComposer();
    setAttachedDoc(null);
    setFeedback(null);
    const parts: string[] = [];
    if (res.createdCount > 0) parts.push(`新增 ${res.createdCount} 条`);
    if (res.updatedCount > 0) parts.push(`更新 ${res.updatedCount} 条`);
    if (parts.length > 0) {
      onToast(`已完成：${parts.join("，")}`, "success");
    }
  }

  return (
    <section
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setDragging(false);
        }
      }}
      onDrop={handleDrop}
      className={
        embedded
          ? `rounded-[12px] border px-3 py-2 transition-all ${
              dragging
                ? "border-[var(--accent)] ring-2 ring-[var(--accent-soft-strong)]"
                : "border-[var(--border-subtle)] bg-[var(--surface-subtle)]/70 focus-within:border-[var(--accent)]/60 focus-within:bg-[var(--surface-card)] focus-within:ring-2 focus-within:ring-[var(--accent-soft)]"
            }`
          : `widget-card px-4 py-3 transition-all ${
              dragging
                ? "ring-2 ring-[var(--accent)]"
                : "focus-within:ring-2 focus-within:ring-[var(--accent-soft-strong)]"
            }`
      }
    >
      {composer.pendingCandidates ? (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-[550] text-[var(--ink-primary)]">
              核对解析结果
            </span>
            <span className="tabular-nums text-[11.5px] font-medium text-[var(--ink-muted)]">
              {composer.pendingCandidates.length} 项
            </span>
          </div>
          <NoticeCandidatesPanel
            compact
            candidates={composer.pendingCandidates}
            onCancel={() => {
              composer.setPendingCandidates(null);
              setFeedback(null);
            }}
            onConfirm={handleConfirmCandidates}
          />
        </div>
      ) : (
        <div className="space-y-2">
          {/* Attached Image or Document Preview */}
          {composer.attachedImage && (
            <AttachedImageBanner
              compact
              image={composer.attachedImage}
              ocrBusy={composer.ocrBusy}
              disabled={busy}
              onExtractOcr={composer.handleExtractOcr}
              onRemove={() => composer.setAttachedImage(null)}
            />
          )}

          {attachedDoc && (
            <div className="flex items-center justify-between gap-2 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-2.5 py-1.5">
              <div className="flex min-w-0 items-center gap-2">
                <FileText
                  className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]"
                  strokeWidth={1.9}
                />
                <span className="truncate text-[12.5px] font-[520] text-[var(--ink-primary)]">
                  {attachedDoc.name}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setAttachedDoc(null)}
                aria-label="移除附件"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" strokeWidth={2} />
              </button>
            </div>
          )}

          {/* Main Input Row (Clean & Quiet, No Decorative Icon Box) */}
          <div className="flex items-center gap-2">
            <textarea
              ref={composer.textareaRef}
              rows={1}
              value={composer.text}
              onChange={(e) => composer.setText(e.target.value)}
              onPaste={composer.handlePaste}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && canParse) {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              placeholder="粘贴通知文本、Ctrl+V 截图，或拖入 PDF / 图片提取日程…"
              className="min-h-[34px] max-h-[108px] flex-1 resize-none bg-transparent py-1.5 text-[13.5px] leading-relaxed text-[var(--ink-primary)] placeholder:text-[var(--ink-faint)] focus:outline-none"
            />

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                disabled={busy}
                onClick={handlePickAttachment}
                title="上传 PDF、文档或图片"
                aria-label="上传 PDF、文档或图片"
                className="flex h-8 w-8 items-center justify-center rounded-[7px] text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] disabled:opacity-40 cursor-pointer"
              >
                <Paperclip className="h-[15px] w-[15px]" strokeWidth={1.85} />
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={composer.handleReadClipboard}
                title="读取剪贴板"
                aria-label="读取剪贴板"
                className="flex h-8 w-8 items-center justify-center rounded-[7px] text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] disabled:opacity-40 cursor-pointer"
              >
                <ClipboardPaste className="h-[15px] w-[15px]" strokeWidth={1.85} />
              </button>

              {!hasApiKey ? (
                <button
                  type="button"
                  onClick={onOpenApiSettings}
                  className="btn-secondary !h-8 !rounded-[7px] !px-2.5 !text-[12px]"
                >
                  配置接口
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!canParse}
                  onClick={handleSubmit}
                  className="btn-primary !h-8 !rounded-[7px] !px-3 !text-[12.5px] font-[540]"
                >
                  <Sparkles className="h-3.5 w-3.5" strokeWidth={1.9} />
                  <span>{busy ? "解析中…" : "解析"}</span>
                </button>
              )}
            </div>
          </div>

          {feedback && (
            <div
              className={`flex items-center justify-between gap-2 rounded-[8px] border px-3 py-2 text-[12.5px] ${
                feedback.tone === "err"
                  ? "border-[var(--tone-danger-border)] bg-[var(--tone-danger-bg)] text-[var(--tone-danger-ink)]"
                  : feedback.tone === "warn"
                    ? "border-[var(--tone-urgent-border)] bg-[var(--tone-urgent-bg)] text-[var(--tone-urgent-ink)]"
                    : "border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)]"
              }`}
            >
              <div className="flex min-w-0 items-center gap-2">
                {feedback.tone === "err" && (
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                )}
                <span className="truncate">{feedback.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                aria-label="关闭提示"
                className="shrink-0 opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" strokeWidth={2} />
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
