import React, { useEffect, useRef, useState } from "react";
import {
  ClipboardPaste,
  FileUp,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import type { NoticeIngestResult } from "../../../shared/types";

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
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: "warn" | "error" | "info";
    text: string;
  } | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!open) return;
    setFeedback(null);
    if (tab === "notice") {
      setTimeout(() => textareaRef.current?.focus(), 40);
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, tab, onClose]);

  if (!open) return null;

  async function handleAnalyzeNotice(raw: string) {
    const clean = raw.trim();
    if (!clean) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res: NoticeIngestResult = await window.baydesk.analyzeNotice(clean);
      if (res.blockedByPrivacy) {
        setFeedback({
          tone: "error",
          text: res.privacyReason ?? "检测到敏感信息，已拦截",
        });
        return;
      }
      if (!res.ok) {
        setFeedback({ tone: "error", text: res.error ?? "解析失败" });
        return;
      }
      if (res.ignored) {
        setFeedback({
          tone: "info",
          text: res.ignoreReason ?? "非待办通知，已忽略",
        });
        setText("");
        return;
      }
      if (res.task) {
        setText("");
        onToast(
          res.task.status === "needs_review"
            ? `已加入待确认：${res.task.title}`
            : `已添加日程：${res.task.title}`,
          res.task.status === "needs_review" ? "warn" : "success"
        );
        onClose();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleClipboard() {
    const clip = await window.baydesk.readClipboard();
    if (!clip.trim()) {
      setFeedback({ tone: "warn", text: "剪贴板为空" });
      return;
    }
    setText(clip);
    await handleAnalyzeNotice(clip);
  }

  async function processFilePaths(paths: string[]) {
    const valid = paths.filter(Boolean);
    if (valid.length === 0) return;
    setBusy(true);
    setFeedback(null);
    try {
      const results = await window.baydesk.ingestFiles(valid);
      const archived = results.filter((r) => r.record?.status === "archived").length;
      const review = results.filter((r) => r.record?.status === "needs_review").length;
      const firstErr = results.find((r) => !r.ok);

      if (firstErr) {
        setFeedback({
          tone: "error",
          text: firstErr.blockedByPrivacy
            ? (firstErr.privacyReason ?? "已拦截敏感文件")
            : (firstErr.error ?? "归档失败"),
        });
        return;
      }
      if (archived > 0) {
        onToast(`已归档 ${archived} 个文件`, "success");
      }
      if (review > 0) {
        onToast(`${review} 个文件进入待确认`, "warn");
      }
      onClose();
    } finally {
      setBusy(false);
    }
  }

  async function handlePickFiles() {
    setBusy(true);
    setFeedback(null);
    try {
      const results = await window.baydesk.pickAndIngestFiles();
      if (results.length === 0) return;
      const archived = results.filter((r) => r.record?.status === "archived").length;
      const review = results.filter((r) => r.record?.status === "needs_review").length;
      const firstErr = results.find((r) => !r.ok);

      if (firstErr) {
        setFeedback({
          tone: "error",
          text: firstErr.blockedByPrivacy
            ? (firstErr.privacyReason ?? "已拦截敏感文件")
            : (firstErr.error ?? "归档失败"),
        });
        return;
      }
      if (archived > 0) onToast(`已归档 ${archived} 个文件`, "success");
      if (review > 0) onToast(`${review} 个文件进入待确认`, "warn");
      onClose();
    } finally {
      setBusy(false);
    }
  }

  async function handleDrop(e: React.DragEvent) {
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-5"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="m3-dialog w-full max-w-[540px] overflow-hidden rounded-[28px] p-6"
      >
        {/* Top Row */}
        <div className="flex items-center justify-between gap-4">
          <div className="inline-flex rounded-full bg-[var(--m3-surface-container)] p-1">
            <button
              type="button"
              onClick={() => {
                setTab("notice");
                setFeedback(null);
              }}
              className={`h-9 rounded-full px-4 text-[14px] font-medium transition-colors cursor-pointer ${
                tab === "notice"
                  ? "bg-[var(--m3-surface-canvas)] text-[var(--m3-on-surface)] shadow-xs"
                  : "text-[var(--m3-on-surface-variant)] hover:text-[var(--m3-on-surface)]"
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
              className={`h-9 rounded-full px-4 text-[14px] font-medium transition-colors cursor-pointer ${
                tab === "file"
                  ? "bg-[var(--m3-surface-canvas)] text-[var(--m3-on-surface)] shadow-xs"
                  : "text-[var(--m3-on-surface-variant)] hover:text-[var(--m3-on-surface)]"
              }`}
            >
              归档文件
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--m3-on-surface-variant)] transition-colors hover:bg-[var(--m3-hover)] cursor-pointer"
          >
            <X className="h-5 w-5" strokeWidth={1.8} />
          </button>
        </div>

        {/* Missing API Key Banner */}
        {!hasApiKey && (
          <div className="mt-4 flex items-center justify-between rounded-2xl bg-[var(--m3-review-bg)] px-4 py-3 text-[14px] text-[var(--m3-review-ink)]">
            <span>未配置 API Key</span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSettings();
              }}
              className="rounded-full bg-[var(--m3-surface-canvas)] px-3.5 py-1 text-[12px] font-medium text-[var(--m3-on-surface)] cursor-pointer"
            >
              前往设置
            </button>
          </div>
        )}

        {/* Body */}
        {tab === "notice" ? (
          <div className="mt-5 space-y-4">
            <textarea
              ref={textareaRef}
              rows={5}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                  e.preventDefault();
                  handleAnalyzeNotice(text);
                }
              }}
              placeholder="粘贴通知内容"
              className="w-full resize-none rounded-2xl border border-[var(--m3-outline-subtle)] bg-[var(--m3-surface-subtle)] p-4 text-[14px] leading-relaxed text-[var(--m3-on-surface)] placeholder:text-[var(--m3-on-surface-muted)] focus:border-[var(--m3-primary)] focus:bg-[var(--m3-surface-canvas)] focus:outline-none"
            />

            {feedback && (
              <div
                className={`flex items-center gap-2 rounded-2xl px-4 py-3 text-[14px] ${
                  feedback.tone === "error"
                    ? "bg-[var(--m3-urgent-bg)] text-[var(--m3-urgent-ink)]"
                    : feedback.tone === "warn"
                      ? "bg-[var(--m3-review-bg)] text-[var(--m3-review-ink)]"
                      : "bg-[var(--m3-surface-container)] text-[var(--m3-on-surface-variant)]"
                }`}
              >
                {feedback.tone === "error" && (
                  <ShieldAlert className="h-4 w-4 shrink-0" strokeWidth={1.8} />
                )}
                <span>{feedback.text}</span>
              </div>
            )}

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={handleClipboard}
                className="m3-btn-tonal"
              >
                <ClipboardPaste className="h-4 w-4" strokeWidth={1.8} />
                <span>读取剪贴板</span>
              </button>

              <button
                type="button"
                disabled={busy || !text.trim()}
                onClick={() => handleAnalyzeNotice(text)}
                className="m3-btn-filled"
              >
                <Sparkles className="h-4 w-4" strokeWidth={1.8} />
                <span>{busy ? "解析中…" : "开始解析"}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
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
              onDrop={handleDrop}
              className={`flex flex-col items-center justify-center rounded-2xl px-6 py-12 text-center transition-colors ${
                dragging
                  ? "bg-[var(--m3-primary-soft)] text-[var(--m3-primary-on-soft)]"
                  : "bg-[var(--m3-surface-subtle)] text-[var(--m3-on-surface-variant)]"
              }`}
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--m3-primary-soft)] text-[var(--m3-primary)]">
                <FileUp className="h-6 w-6" strokeWidth={1.8} />
              </div>
              <div className="mt-4 text-[16px] font-medium text-[var(--m3-on-surface)]">
                {busy ? "正在归档…" : "拖入文件至此"}
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handlePickFiles}
                className="m3-btn-filled mt-5"
              >
                选择文件
              </button>
            </div>

            {feedback && (
              <div className="flex items-center gap-2 rounded-2xl bg-[var(--m3-urgent-bg)] px-4 py-3 text-[14px] text-[var(--m3-urgent-ink)]">
                <ShieldAlert className="h-4 w-4 shrink-0" strokeWidth={1.8} />
                <span>{feedback.text}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
