import React, { useEffect, useRef, useState } from "react";
import {
  ClipboardPaste,
  ExternalLink,
  FileUp,
  Sparkles,
  X,
} from "lucide-react";
import appIcon from "../assets/app-icon.png";

export const QuickLauncher: React.FC = () => {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [status, setStatus] = useState<{
    tone: "ok" | "warn" | "err";
    message: string;
  } | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    textareaRef.current?.focus();
    const unsub = window.baydesk.onLauncherOpened(() => {
      setStatus(null);
      setTimeout(() => textareaRef.current?.focus(), 40);
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        window.baydesk.hideLauncher();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      unsub();
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  async function submitNotice(raw: string) {
    const clean = raw.trim();
    if (!clean) return;
    setBusy(true);
    setStatus(null);
    try {
      const res = await window.baydesk.analyzeNotice(clean);
      if (res.blockedByPrivacy) {
        setStatus({ tone: "err", message: res.privacyReason ?? "已拦截敏感内容" });
      } else if (!res.ok) {
        setStatus({ tone: "err", message: res.error ?? "解析失败" });
      } else if (res.ignored) {
        setStatus({ tone: "warn", message: res.ignoreReason ?? "非待办消息，已忽略" });
        setText("");
      } else if (res.task) {
        setText("");
        setStatus({
          tone: res.task.status === "needs_review" ? "warn" : "ok",
          message:
            res.task.status === "needs_review"
              ? `已进入待确认：${res.task.title}`
              : `已添加：${res.task.title}`,
        });
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleReadClipboard() {
    const clip = await window.baydesk.readClipboard();
    if (!clip.trim()) {
      setStatus({ tone: "warn", message: "剪贴板为空" });
      return;
    }
    setText(clip);
    await submitNotice(clip);
  }

  async function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    const paths = Array.from(e.dataTransfer.files)
      .map((f) => window.baydesk.getPathForFile(f))
      .filter(Boolean);
    if (paths.length === 0) return;

    setBusy(true);
    setStatus(null);
    try {
      const results = await window.baydesk.ingestFiles(paths);
      const archived = results.filter((r) => r.record?.status === "archived");
      const review = results.filter((r) => r.record?.status === "needs_review");
      const err = results.find((r) => !r.ok);

      if (err) {
        setStatus({
          tone: "err",
          message: err.blockedByPrivacy
            ? (err.privacyReason ?? "已拦截敏感文件")
            : (err.error ?? "归档失败"),
        });
      } else if (archived.length > 0) {
        setStatus({ tone: "ok", message: `已归档 ${archived.length} 个文件` });
      } else if (review.length > 0) {
        setStatus({ tone: "warn", message: `${review.length} 个文件进入待确认` });
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="h-full w-full p-3">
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
        className="m3-dialog relative flex h-full flex-col overflow-hidden rounded-[24px]"
      >
        <div className="drag-region flex h-12 shrink-0 items-center justify-between px-5 select-none">
          <div className="flex items-center gap-2">
            <img
              src={appIcon}
              alt="BayDesk"
              draggable={false}
              className="h-5 w-5 shrink-0 object-contain drop-shadow-[0_1px_1.5px_rgba(0,0,0,0.12)]"
            />
            <span className="text-[14px] font-medium text-[var(--m3-on-surface)]">
              BayDesk
            </span>
          </div>

          <div className="no-drag flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                window.baydesk.openMainWindow();
                window.baydesk.hideLauncher();
              }}
              className="m3-btn-tonal m3-btn-sm"
            >
              <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.8} />
              <span>主窗口</span>
            </button>
            <button
              type="button"
              onClick={() => window.baydesk.hideLauncher()}
              aria-label="关闭"
              className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-hover)] cursor-pointer"
            >
              <X className="h-4 w-4" strokeWidth={1.8} />
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 px-5 pb-3">
          <textarea
            ref={textareaRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault();
                submitNotice(text);
              }
            }}
            placeholder="粘贴通知或拖入文件"
            className="h-full w-full resize-none rounded-2xl bg-[var(--m3-surface-subtle)] p-4 text-[14px] leading-relaxed text-[var(--m3-on-surface)] placeholder:text-[var(--m3-on-surface-muted)] focus:outline-none"
          />
        </div>

        {status && (
          <div
            className={`mx-5 mb-3 rounded-xl px-4 py-2 text-[12px] font-medium ${
              status.tone === "ok"
                ? "bg-[var(--m3-success-bg)] text-[var(--m3-success-ink)]"
                : status.tone === "warn"
                  ? "bg-[var(--m3-review-bg)] text-[var(--m3-review-ink)]"
                  : "bg-[var(--m3-urgent-bg)] text-[var(--m3-urgent-ink)]"
            }`}
          >
            {status.message}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 px-5 pb-4 select-none">
          <button
            type="button"
            disabled={busy}
            onClick={handleReadClipboard}
            className="m3-btn-tonal m3-btn-sm"
          >
            <ClipboardPaste className="h-4 w-4" strokeWidth={1.8} />
            <span>剪贴板</span>
          </button>
          <button
            type="button"
            disabled={busy || !text.trim()}
            onClick={() => submitNotice(text)}
            className="m3-btn-filled m3-btn-sm"
          >
            <Sparkles className="h-4 w-4" strokeWidth={1.8} />
            <span>{busy ? "处理中…" : "解析"}</span>
          </button>
        </div>

        {dragging && (
          <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center rounded-[24px] bg-[var(--m3-primary-soft)]/90">
            <FileUp className="h-8 w-8 text-[var(--m3-primary)]" strokeWidth={1.8} />
            <div className="mt-3 text-[16px] font-medium text-[var(--m3-primary-on-soft)]">
              松开归档文件
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
