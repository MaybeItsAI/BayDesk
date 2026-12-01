import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ClipboardPaste,
  FileUp,
  ImagePlus,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import type { FileIngestResult } from "../../../shared/types";
import { summarizeFileIngestResults } from "../lib/noticeComposer";
import {
  isImageFile,
  useNoticeComposer,
  type NoticeFeedback,
} from "../lib/useNoticeComposer";
import { AttachedImageBanner } from "./AttachedImageBanner";

interface CreateModalProps {
  open: boolean;
  hasApiKey: boolean;
  onClose: () => void;
  onOpenSettings: () => void;
  onToast: (msg: string, tone?: "success" | "warn" | "error") => void;
}

type ModalTab = "notice" | "file";

export const CreateModal: React.FC<CreateModalProps> = ({
  open,
  hasApiKey,
  onClose,
  onOpenSettings,
  onToast,
}) => {
  const [tab, setTab] = useState<ModalTab>("notice");
  const [fileBusy, setFileBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [feedback, setFeedback] = useState<NoticeFeedback | null>(null);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const handleTaskCreated = useCallback(
    ({ tone, message }: { tone: "ok" | "warn"; message: string }) => {
      onToast(message, tone === "warn" ? "warn" : "success");
      onCloseRef.current();
    },
    [onToast]
  );

  const composer = useNoticeComposer({
    style: "modal",
    onFeedback: setFeedback,
    onTaskCreated: handleTaskCreated,
  });
  const { focusTextarea } = composer;

  useEffect(() => {
    if (!open) return;
    setFeedback(null);
    if (tab === "notice") {
      const timer = setTimeout(() => focusTextarea(), 40);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [open, tab, focusTextarea]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  if (!open) return null;

  const noticeBusy = composer.busy || composer.ocrBusy;
  const isMac =
    typeof window !== "undefined" && window.baydesk?.platform === "darwin";

  async function handleNoticeDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    const imgFile = Array.from(e.dataTransfer.files).find(isImageFile);
    if (!imgFile) return;
    await composer.attachImageFile(imgFile, "图片通知.png", "读取拖入图片失败");
  }

  function finishFileIngest(results: FileIngestResult[]) {
    const { archivedCount, reviewCount, firstError } =
      summarizeFileIngestResults(results);
    if (firstError) {
      setFeedback({ tone: "err", message: firstError });
      return;
    }
    if (archivedCount > 0) onToast(`已归档 ${archivedCount} 个文件`, "success");
    if (reviewCount > 0) onToast(`${reviewCount} 个文件进入待确认`, "warn");
    onClose();
  }

  async function processFilePaths(paths: string[]) {
    const valid = paths.filter(Boolean);
    if (valid.length === 0) return;
    setFileBusy(true);
    setFeedback(null);
    try {
      const results = await window.baydesk.ingestFiles(valid);
      finishFileIngest(results);
    } finally {
      setFileBusy(false);
    }
  }

  async function handlePickFiles() {
    setFileBusy(true);
    setFeedback(null);
    try {
      const results = await window.baydesk.pickAndIngestFiles();
      if (results.length === 0) return;
      finishFileIngest(results);
    } finally {
      setFileBusy(false);
    }
  }

  async function handleFileDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    const paths = Array.from(e.dataTransfer.files)
      .map((f) => window.baydesk.getPathForFile(f))
      .filter(Boolean);
    await processFilePaths(paths);
  }

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/30 p-5 backdrop-blur-[2px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="ui-dialog w-full max-w-[520px] overflow-hidden rounded-[14px] p-5"
      >
        {/* Top Row */}
        <div className="flex items-center justify-between gap-4">
          <div className="ui-segmented">
            <button
              type="button"
              onClick={() => {
                setTab("notice");
                setFeedback(null);
              }}
              className={`h-[28px] rounded-[6px] px-3.5 text-[13px] font-[520] transition-all cursor-pointer ${
                tab === "notice"
                  ? "bg-[var(--surface-canvas)] text-[var(--ink-primary)] shadow-[var(--shadow-xs)]"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              }`}
            >
              解析通知
            </button>
            <button
              type="button"
              onClick={() => {
                setTab("file");
                setFeedback(null);
              }}
              className={`h-[28px] rounded-[6px] px-3.5 text-[13px] font-[520] transition-all cursor-pointer ${
                tab === "file"
                  ? "bg-[var(--surface-canvas)] text-[var(--ink-primary)] shadow-[var(--shadow-xs)]"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              }`}
            >
              归档文件
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="flex h-7 w-7 items-center justify-center rounded-[7px] text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" strokeWidth={1.9} />
          </button>
        </div>

        {/* Missing API Key Banner */}
        {!hasApiKey && (
          <div className="mt-4 flex items-center justify-between rounded-[9px] border border-[var(--tone-amber-border)] bg-[var(--tone-amber-bg)] px-3.5 py-2.5 text-[13px] text-[var(--tone-amber-ink)]">
            <span>未配置 API Key</span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSettings();
              }}
              className="btn-secondary !h-7 !rounded-[6px] !px-2.5 !text-[12px]"
            >
              前往设置
            </button>
          </div>
        )}

        {/* Body */}
        {tab === "notice" ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setDragging(false);
              }
            }}
            onDrop={handleNoticeDrop}
            className="mt-4 space-y-3"
          >
            {composer.attachedImage && (
              <AttachedImageBanner
                image={composer.attachedImage}
                subtitle="可直接解析，或先提取文字核对"
                ocrBusy={composer.ocrBusy}
                disabled={noticeBusy}
                onExtractOcr={composer.handleExtractOcr}
                onRemove={() => composer.setAttachedImage(null)}
              />
            )}

            <textarea
              ref={composer.textareaRef}
              rows={5}
              value={composer.text}
              onChange={(e) => composer.setText(e.target.value)}
              onPaste={composer.handlePaste}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && composer.canSubmit) {
                  e.preventDefault();
                  composer.submitNotice(composer.text);
                }
              }}
              placeholder="粘贴课程群通知文本、Ctrl+V 粘贴截图，或拖入通知图片…"
              className={`w-full resize-none rounded-[9px] border p-3.5 text-[13.5px] leading-relaxed text-[var(--ink-primary)] placeholder:text-[var(--ink-faint)] transition-all focus:border-[var(--accent)] focus:bg-[var(--surface-canvas)] focus:shadow-[0_0_0_3px_var(--accent-soft)] focus:outline-none ${
                dragging
                  ? "border-[var(--accent)] bg-[var(--accent-soft)]/50"
                  : "border-[var(--border-default)] bg-[var(--surface-subtle)]"
              }`}
            />

            {feedback && (
              <div
                className={`flex items-center gap-2 rounded-[9px] border px-3.5 py-2.5 text-[13px] ${
                  feedback.tone === "err"
                    ? "border-[var(--tone-danger-border)] bg-[var(--tone-danger-bg)] text-[var(--tone-danger-ink)]"
                    : feedback.tone === "warn"
                      ? "border-[var(--tone-amber-border)] bg-[var(--tone-amber-bg)] text-[var(--tone-amber-ink)]"
                      : "border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)]"
                }`}
              >
                {feedback.tone === "err" && (
                  <ShieldAlert className="h-4 w-4 shrink-0" strokeWidth={1.9} />
                )}
                <span>{feedback.message}</span>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-0.5">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={noticeBusy}
                  onClick={composer.handlePickImage}
                  className="btn-secondary btn-sm"
                >
                  <ImagePlus className="h-3.5 w-3.5 text-[var(--ink-muted)]" strokeWidth={1.9} />
                  <span>图片</span>
                </button>
                <button
                  type="button"
                  disabled={noticeBusy}
                  onClick={composer.handleReadClipboard}
                  className="btn-secondary btn-sm"
                >
                  <ClipboardPaste className="h-3.5 w-3.5 text-[var(--ink-muted)]" strokeWidth={1.9} />
                  <span>剪贴板</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <span className="hidden text-[11px] text-[var(--ink-faint)] sm:inline">
                  {isMac ? "⌘+Enter" : "Ctrl+Enter"}
                </span>
                <button
                  type="button"
                  disabled={!composer.canSubmit}
                  onClick={() => composer.submitNotice(composer.text)}
                  className="btn-primary btn-sm"
                >
                  <Sparkles className="h-3.5 w-3.5" strokeWidth={2} />
                  <span>{composer.busy ? "解析中…" : "开始解析"}</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-3.5">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  setDragging(false);
                }
              }}
              onDrop={handleFileDrop}
              className={`flex flex-col items-center justify-center rounded-[10px] border border-dashed px-6 py-10 text-center transition-colors ${
                dragging
                  ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                  : "border-[var(--border-strong)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)]"
              }`}
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-[10px] bg-[var(--accent-soft)] text-[var(--accent)]">
                <FileUp className="h-5 w-5" strokeWidth={1.9} />
              </div>
              <div className="mt-3 text-[14px] font-semibold text-[var(--ink-primary)]">
                {fileBusy ? "正在归档…" : "拖入文件至此"}
              </div>
              <div className="mt-1 text-[12px] text-[var(--ink-muted)]">
                支持 PDF、Word、PPT、压缩包及代码文档
              </div>
              <button
                type="button"
                disabled={fileBusy}
                onClick={handlePickFiles}
                className="btn-primary btn-sm mt-4"
              >
                选择文件
              </button>
            </div>

            {feedback && (
              <div className="flex items-center gap-2 rounded-[9px] border border-[var(--tone-danger-border)] bg-[var(--tone-danger-bg)] px-3.5 py-2.5 text-[13px] text-[var(--tone-danger-ink)]">
                <ShieldAlert className="h-4 w-4 shrink-0" strokeWidth={1.9} />
                <span>{feedback.message}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
