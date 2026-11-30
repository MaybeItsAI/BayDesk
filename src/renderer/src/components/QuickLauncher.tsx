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
    <div className="h-full w-full p-2.5">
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
        className="ui-dialog relative flex h-full flex-col overflow-hidden rounded-[14px]"
      >
        <div className="drag-region flex h-11 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-4 select-none">
          <div className="flex items-center gap-2">
            <img
              src={appIcon}
              alt="BayDesk"
              draggable={false}
              className="h-5 w-5 shrink-0 object-contain drop-shadow-[0_1px_1.5px_rgba(15,23,42,0.12)]"
            />
            <span className="text-[13.5px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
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
              className="btn-secondary !h-7 !rounded-[7px] !px-2.5 !text-[12px]"
            >
              <ExternalLink className="h-3 w-3 text-[var(--ink-muted)]" strokeWidth={1.9} />
              <span>主窗口</span>
            </button>
            <button
              type="button"
              onClick={() => window.baydesk.hideLauncher()}
              aria-label="关闭"
              className="flex h-7 w-7 items-center justify-center rounded-[7px] text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.9} />
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 p-3.5 pb-2.5">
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
            placeholder="粘贴通知或拖入文件…"
            className="h-full w-full resize-none rounded-[9px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3.5 text-[13.5px] leading-relaxed text-[var(--ink-primary)] placeholder:text-[var(--ink-faint)] transition-all focus:border-[var(--accent)] focus:bg-[var(--surface-canvas)] focus:shadow-[0_0_0_3px_var(--accent-soft)] focus:outline-none"
          />
        </div>

        {status && (
          <div
            className={`mx-3.5 mb-2.5 rounded-[8px] border px-3 py-1.5 text-[12px] font-[500] ${
              status.tone === "ok"
                ? "border-[var(--tone-success-border)] bg-[var(--tone-success-bg)] text-[var(--tone-success-ink)]"
                : status.tone === "warn"
                  ? "border-[var(--tone-amber-border)] bg-[var(--tone-amber-bg)] text-[var(--tone-amber-ink)]"
                  : "border-[var(--tone-danger-border)] bg-[var(--tone-danger-bg)] text-[var(--tone-danger-ink)]"
            }`}
          >
            {status.message}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 px-3.5 pb-3.5 select-none">
          <button
            type="button"
            disabled={busy}
            onClick={handleReadClipboard}
            className="btn-secondary btn-sm"
          >
            <ClipboardPaste className="h-3.5 w-3.5 text-[var(--ink-muted)]" strokeWidth={1.9} />
            <span>剪贴板</span>
          </button>
          <button
            type="button"
            disabled={busy || !text.trim()}
            onClick={() => submitNotice(text)}
            className="btn-primary btn-sm"
          >
            <Sparkles className="h-3.5 w-3.5" strokeWidth={2} />
            <span>{busy ? "处理中…" : "解析"}</span>
          </button>
        </div>

        {dragging && (
          <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center rounded-[14px] bg-[var(--surface-canvas)]/92 backdrop-blur-[2px]">
            <div className="flex h-11 w-11 items-center justify-center rounded-[10px] bg-[var(--accent-soft)] text-[var(--accent)]">
              <FileUp className="h-5 w-5" strokeWidth={1.9} />
            </div>
            <div className="mt-2.5 text-[14.5px] font-semibold text-[var(--ink-primary)]">
              松开归档文件
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
