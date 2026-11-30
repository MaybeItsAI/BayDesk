import React, { useEffect, useRef, useState } from "react";
import {
  ClipboardPaste,
  ExternalLink,
  FileUp,
  ImagePlus,
  ScanText,
  Sparkles,
  X,
} from "lucide-react";
import type { NoticeImageInput } from "../../../shared/types";
import appIcon from "../assets/app-icon.png";

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|bmp)$/i;

function isImageFile(file: File): boolean {
  return file.type.startsWith("image/") || IMAGE_EXT_RE.test(file.name);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("读取图片失败"));
    reader.readAsDataURL(file);
  });
}

export const QuickLauncher: React.FC = () => {
  const [visible, setVisible] = useState(false);
  const [text, setText] = useState("");
  const [attachedImage, setAttachedImage] = useState<NoticeImageInput | null>(null);
  const [busy, setBusy] = useState(false);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [status, setStatus] = useState<{
    tone: "ok" | "warn" | "err";
    message: string;
  } | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    let raf1 = 0;
    let raf2 = 0;

    const triggerEnter = () => {
      setStatus(null);
      setVisible(false);
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          setVisible(true);
          textareaRef.current?.focus();
        });
      });
    };

    const unsubOpen = window.baydesk.onLauncherOpened(triggerEnter);
    const unsubClose = window.baydesk.onLauncherClosing(() => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      setVisible(false);
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        window.baydesk.hideLauncher();
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      unsubOpen();
      unsubClose();
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const canSubmit = !busy && !ocrBusy && (text.trim().length > 0 || Boolean(attachedImage));

  async function submitNotice(rawText: string, img?: NoticeImageInput | null) {
    const clean = rawText.trim();
    const targetImage = img === undefined ? attachedImage : img;
    if (!clean && !targetImage) return;

    setBusy(true);
    setStatus(null);
    try {
      const res = await window.baydesk.analyzeNotice(clean, targetImage ?? undefined);
      if (res.blockedByPrivacy) {
        setStatus({ tone: "err", message: res.privacyReason ?? "已拦截敏感内容" });
      } else if (!res.ok) {
        setStatus({ tone: "err", message: res.error ?? "解析失败" });
      } else if (res.ignored) {
        setStatus({ tone: "warn", message: res.ignoreReason ?? "非待办消息，已忽略" });
        setText("");
        setAttachedImage(null);
      } else if (res.task) {
        setText("");
        setAttachedImage(null);
        const tagPrefix =
          res.task.tags.length > 0 ? `[${res.task.tags.join("·")}] ` : "";
        setStatus({
          tone: res.task.status === "needs_review" ? "warn" : "ok",
          message:
            res.task.status === "needs_review"
              ? `已进入待确认：${tagPrefix}${res.task.title}`
              : `已添加：${tagPrefix}${res.task.title}`,
        });
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleExtractOcr() {
    if (!attachedImage || ocrBusy || busy) return;
    setOcrBusy(true);
    setStatus(null);
    try {
      const res = await window.baydesk.ocrImage(attachedImage.dataUrl);
      if (res.ok && res.text) {
        setText((prev) => (prev.trim() ? `${prev.trim()}\n${res.text}` : res.text!));
        setStatus({ tone: "ok", message: "已提取图片文字，可直接编辑或解析" });
        textareaRef.current?.focus();
      } else {
        setStatus({ tone: "err", message: res.error ?? "图片文字识别失败" });
      }
    } finally {
      setOcrBusy(false);
    }
  }

  async function handlePickImage() {
    const picked = await window.baydesk.pickNoticeImage();
    if (!picked) return;
    setAttachedImage(picked);
    setStatus(null);
    textareaRef.current?.focus();
  }

  async function handleReadClipboard() {
    const clipImg = await window.baydesk.readClipboardImage();
    if (clipImg) {
      setAttachedImage(clipImg);
      setStatus({ tone: "ok", message: "已读取剪贴板图片，点击「解析」或「提取文字」" });
      return;
    }
    const clip = await window.baydesk.readClipboard();
    if (!clip.trim()) {
      setStatus({ tone: "warn", message: "剪贴板为空" });
      return;
    }
    setText(clip);
    await submitNotice(clip, attachedImage);
  }

  async function handlePaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const items = Array.from(e.clipboardData.items);
    const imgItem = items.find((item) => item.type.startsWith("image/"));
    if (!imgItem) return;
    const file = imgItem.getAsFile();
    if (!file) return;
    e.preventDefault();
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setAttachedImage({
        dataUrl,
        name: file.name || "粘贴截图.png",
      });
      setStatus(null);
    } catch {
      setStatus({ tone: "err", message: "读取粘贴图片失败" });
    }
  }

  async function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length === 0) return;

    // Single or first image file -> attach for OCR notice parsing
    const firstImage = files.find(isImageFile);
    if (firstImage && files.every(isImageFile)) {
      try {
        const dataUrl = await readFileAsDataUrl(firstImage);
        setAttachedImage({ dataUrl, name: firstImage.name });
        setStatus(null);
      } catch {
        setStatus({ tone: "err", message: "读取图片文件失败" });
      }
      return;
    }

    // Course documents -> archive directly
    const paths = files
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
    <div className="h-full w-full p-3.5">
      <div
        data-visible={visible ? "true" : "false"}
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
        className="launcher-panel relative flex h-full flex-col overflow-hidden rounded-[14px]"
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

        <div className="flex min-h-0 flex-1 flex-col gap-2.5 p-3.5 pb-2.5">
          {attachedImage && (
            <div className="flex shrink-0 items-center justify-between gap-2.5 rounded-[9px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <img
                  src={attachedImage.dataUrl}
                  alt={attachedImage.name ?? "通知图片"}
                  className="h-10 w-10 shrink-0 rounded-[6px] border border-[var(--border-subtle)] object-cover"
                />
                <div className="min-w-0">
                  <div className="truncate text-[12.5px] font-[520] text-[var(--ink-primary)]">
                    {attachedImage.name ?? "图片通知"}
                  </div>
                  <div className="text-[11px] text-[var(--ink-muted)]">
                    支持直接解析或先提取文字
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  disabled={ocrBusy || busy}
                  onClick={handleExtractOcr}
                  className="btn-secondary !h-7 !rounded-[6px] !px-2 !text-[11.5px]"
                >
                  <ScanText className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.9} />
                  <span>{ocrBusy ? "识别中…" : "提取文字"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAttachedImage(null)}
                  aria-label="移除图片"
                  className="flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={2} />
                </button>
              </div>
            </div>
          )}

          <textarea
            ref={textareaRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onPaste={handlePaste}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && canSubmit) {
                e.preventDefault();
                submitNotice(text);
              }
            }}
            placeholder="粘贴通知文本、Ctrl+V 粘贴截图，或拖入图片 / 课程文件…"
            className="min-h-0 flex-1 w-full resize-none rounded-[9px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3.5 text-[13.5px] leading-relaxed text-[var(--ink-primary)] placeholder:text-[var(--ink-faint)] transition-all focus:border-[var(--accent)] focus:bg-[var(--surface-canvas)] focus:shadow-[0_0_0_3px_var(--accent-soft)] focus:outline-none"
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

        <div className="flex items-center justify-between gap-2 px-3.5 pb-3.5 select-none">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={busy || ocrBusy}
              onClick={handlePickImage}
              className="btn-secondary btn-sm"
            >
              <ImagePlus className="h-3.5 w-3.5 text-[var(--ink-muted)]" strokeWidth={1.9} />
              <span>图片</span>
            </button>
            <button
              type="button"
              disabled={busy || ocrBusy}
              onClick={handleReadClipboard}
              className="btn-secondary btn-sm"
            >
              <ClipboardPaste className="h-3.5 w-3.5 text-[var(--ink-muted)]" strokeWidth={1.9} />
              <span>剪贴板</span>
            </button>
          </div>

          <button
            type="button"
            disabled={!canSubmit}
            onClick={() => submitNotice(text)}
            className="btn-primary btn-sm"
          >
            <Sparkles className="h-3.5 w-3.5" strokeWidth={2} />
            <span>{busy ? "解析中…" : "解析"}</span>
          </button>
        </div>

        {dragging && (
          <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center rounded-[14px] bg-[var(--surface-canvas)]/92 backdrop-blur-[2px]">
            <div className="flex h-11 w-11 items-center justify-center rounded-[10px] bg-[var(--accent-soft)] text-[var(--accent)]">
              <FileUp className="h-5 w-5" strokeWidth={1.9} />
            </div>
            <div className="mt-2.5 text-[14.5px] font-semibold text-[var(--ink-primary)]">
              松开识别图片或归档文件
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
