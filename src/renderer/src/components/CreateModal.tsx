import React, { useEffect, useRef, useState } from "react";
import {
  ClipboardPaste,
  FileUp,
  ImagePlus,
  ScanText,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import type { NoticeImageInput, NoticeIngestResult } from "../../../shared/types";

interface CreateModalProps {
  open: boolean;
  hasApiKey: boolean;
  onClose: () => void;
  onOpenSettings: () => void;
  onToast: (msg: string, tone?: "success" | "warn" | "error") => void;
}

type ModalTab = "notice" | "file";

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

export const CreateModal: React.FC<CreateModalProps> = ({
  open,
  hasApiKey,
  onClose,
  onOpenSettings,
  onToast,
}) => {
  const [tab, setTab] = useState<ModalTab>("notice");
  const [text, setText] = useState("");
  const [attachedImage, setAttachedImage] = useState<NoticeImageInput | null>(null);
  const [busy, setBusy] = useState(false);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: "warn" | "error" | "info";
    text: string;
  } | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    setFeedback(null);
    if (tab === "notice") {
      setTimeout(() => textareaRef.current?.focus(), 40);
    }
  }, [open, tab]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  if (!open) return null;

  const canAnalyze = !busy && !ocrBusy && (text.trim().length > 0 || Boolean(attachedImage));

  async function handleAnalyzeNotice(raw: string, img?: NoticeImageInput | null) {
    const clean = raw.trim();
    const targetImg = img === undefined ? attachedImage : img;
    if (!clean && !targetImg) return;

    setBusy(true);
    setFeedback(null);
    try {
      const res: NoticeIngestResult = await window.baydesk.analyzeNotice(
        clean,
        targetImg ?? undefined
      );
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
        setAttachedImage(null);
        return;
      }
      if (res.task) {
        setText("");
        setAttachedImage(null);
        const tagPrefix =
          res.task.tags.length > 0 ? `[${res.task.tags.join("·")}] ` : "";
        onToast(
          res.task.status === "needs_review"
            ? `已加入待确认：${tagPrefix}${res.task.title}`
            : `已添加日程：${tagPrefix}${res.task.title}`,
          res.task.status === "needs_review" ? "warn" : "success"
        );
        onClose();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleExtractOcr() {
    if (!attachedImage || ocrBusy || busy) return;
    setOcrBusy(true);
    setFeedback(null);
    try {
      const res = await window.baydesk.ocrImage(attachedImage.dataUrl);
      if (res.ok && res.text) {
        setText((prev) => (prev.trim() ? `${prev.trim()}\n${res.text}` : res.text!));
        setFeedback({ tone: "info", text: "已识别图片文字，可直接编辑或开始解析" });
        textareaRef.current?.focus();
      } else {
        setFeedback({ tone: "error", text: res.error ?? "图片文字识别失败" });
      }
    } finally {
      setOcrBusy(false);
    }
  }

  async function handlePickImage() {
    const picked = await window.baydesk.pickNoticeImage();
    if (!picked) return;
    setAttachedImage(picked);
    setFeedback(null);
    textareaRef.current?.focus();
  }

  async function handleClipboard() {
    const clipImg = await window.baydesk.readClipboardImage();
    if (clipImg) {
      setAttachedImage(clipImg);
      setFeedback({ tone: "info", text: "已读取剪贴板图片，可点击「提取文字」或直接解析" });
      return;
    }
    const clip = await window.baydesk.readClipboard();
    if (!clip.trim()) {
      setFeedback({ tone: "warn", text: "剪贴板为空" });
      return;
    }
    setText(clip);
    await handleAnalyzeNotice(clip, attachedImage);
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
      setFeedback(null);
    } catch {
      setFeedback({ tone: "error", text: "读取粘贴图片失败" });
    }
  }

  async function handleNoticeDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    const imgFile = Array.from(e.dataTransfer.files).find(isImageFile);
    if (!imgFile) return;
    try {
      const dataUrl = await readFileAsDataUrl(imgFile);
      setAttachedImage({ dataUrl, name: imgFile.name });
      setFeedback(null);
    } catch {
      setFeedback({ tone: "error", text: "读取拖入图片失败" });
    }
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
            {attachedImage && (
              <div className="flex items-center justify-between gap-2.5 rounded-[9px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <img
                    src={attachedImage.dataUrl}
                    alt={attachedImage.name ?? "通知图片"}
                    className="h-11 w-11 shrink-0 rounded-[6px] border border-[var(--border-subtle)] object-cover"
                  />
                  <div className="min-w-0">
                    <div className="truncate text-[12.5px] font-[520] text-[var(--ink-primary)]">
                      {attachedImage.name ?? "图片通知"}
                    </div>
                    <div className="text-[11px] text-[var(--ink-muted)]">
                      可直接解析，或先提取文字核对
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
              rows={5}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onPaste={handlePaste}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && canAnalyze) {
                  e.preventDefault();
                  handleAnalyzeNotice(text);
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
                  feedback.tone === "error"
                    ? "border-[var(--tone-danger-border)] bg-[var(--tone-danger-bg)] text-[var(--tone-danger-ink)]"
                    : feedback.tone === "warn"
                      ? "border-[var(--tone-amber-border)] bg-[var(--tone-amber-bg)] text-[var(--tone-amber-ink)]"
                      : "border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)]"
                }`}
              >
                {feedback.tone === "error" && (
                  <ShieldAlert className="h-4 w-4 shrink-0" strokeWidth={1.9} />
                )}
                <span>{feedback.text}</span>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-0.5">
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
                  onClick={handleClipboard}
                  className="btn-secondary btn-sm"
                >
                  <ClipboardPaste className="h-3.5 w-3.5 text-[var(--ink-muted)]" strokeWidth={1.9} />
                  <span>剪贴板</span>
                </button>
              </div>

              <button
                type="button"
                disabled={!canAnalyze}
                onClick={() => handleAnalyzeNotice(text)}
                className="btn-primary btn-sm"
              >
                <Sparkles className="h-3.5 w-3.5" strokeWidth={2} />
                <span>{busy ? "解析中…" : "开始解析"}</span>
              </button>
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
              onDrop={handleDrop}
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
                {busy ? "正在归档…" : "拖入文件至此"}
              </div>
              <div className="mt-1 text-[12px] text-[var(--ink-muted)]">
                支持 PDF、Word、PPT、压缩包及代码文档
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handlePickFiles}
                className="btn-primary btn-sm mt-4"
              >
                选择文件
              </button>
            </div>

            {feedback && (
              <div className="flex items-center gap-2 rounded-[9px] border border-[var(--tone-danger-border)] bg-[var(--tone-danger-bg)] px-3.5 py-2.5 text-[13px] text-[var(--tone-danger-ink)]">
                <ShieldAlert className="h-4 w-4 shrink-0" strokeWidth={1.9} />
                <span>{feedback.text}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
