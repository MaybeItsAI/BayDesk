import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ClipboardPaste,
  FileUp,
  ImagePlus,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import type {
  CommitNoticeDecision,
  EventTag,
  FileIngestResult,
} from "../../../shared/types";
import { summarizeFileIngestResults } from "../lib/noticeComposer";
import {
  isImageFile,
  useNoticeComposer,
  type NoticeFeedback,
} from "../lib/useNoticeComposer";
import { usePresence } from "../lib/usePresence";
import { AttachedImageBanner } from "./AttachedImageBanner";
import { ManualTaskForm } from "./ManualTaskForm";
import { NoticeCandidatesPanel } from "./NoticeCandidatesPanel";

export type CreateModalTab = "notice" | "manual" | "file";

interface CreateModalProps {
  open: boolean;
  initialTab?: CreateModalTab;
  initialDate?: string | null;
  hasApiKey: boolean;
  courses: string[];
  eventTags: EventTag[];
  defaultRemindMinutes?: number[];
  onClose: () => void;
  onOpenSettings: () => void;
  onToast: (msg: string, tone?: "success" | "warn" | "error") => void;
}

export const CreateModal: React.FC<CreateModalProps> = ({
  open,
  initialTab = "notice",
  initialDate = null,
  hasApiKey,
  courses,
  eventTags,
  defaultRemindMinutes,
  onClose,
  onOpenSettings,
  onToast,
}) => {
  const [tab, setTab] = useState<CreateModalTab>(initialTab);
  const [tabDir, setTabDir] = useState<"initial" | "next" | "prev">("initial");
  const [fileBusy, setFileBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [feedback, setFeedback] = useState<NoticeFeedback | null>(null);

  const prevOpenRef = useRef(false);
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
  const { focusTextarea, setPendingCandidates, clearComposer } = composer;

  useEffect(() => {
    const justOpened = open && !prevOpenRef.current;
    prevOpenRef.current = open;
    if (justOpened) {
      setTab(initialTab);
      setTabDir("initial");
      setFeedback(null);
      setPendingCandidates(null);
    }
  }, [open, initialTab, setPendingCandidates]);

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

  const presence = usePresence(open, 250);

  if (!presence.mounted) return null;

  const noticeBusy = composer.busy || composer.ocrBusy;

  async function handleConfirmCandidates(decisions: CommitNoticeDecision[]) {
    const res = await window.baydesk.commitNoticeBatch(decisions);
    clearComposer();
    const parts: string[] = [];
    if (res.createdCount > 0) parts.push(`新增 ${res.createdCount} 条`);
    if (res.updatedCount > 0) parts.push(`更新 ${res.updatedCount} 条`);
    if (parts.length > 0) {
      onToast(`已完成：${parts.join("，")}`, "success");
    }
    onClose();
  }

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

  const tabs: Array<{ key: CreateModalTab; label: string }> = [
    { key: "notice", label: "AI 解析" },
    { key: "manual", label: "手动新建" },
    { key: "file", label: "归档文件" },
  ];

  const tabIdx = Math.max(0, tabs.findIndex((t) => t.key === tab));

  function handleSelectTab(nextKey: CreateModalTab) {
    if (nextKey === tab) return;
    const nextIdx = tabs.findIndex((t) => t.key === nextKey);
    setTabDir(nextIdx >= tabIdx ? "next" : "prev");
    setTab(nextKey);
    setFeedback(null);
    setPendingCandidates(null);
  }

  const tabMotionClass =
    tabDir === "next"
      ? "ui-axis-next"
      : tabDir === "prev"
        ? "ui-axis-prev"
        : "";

  return (
    <div
      onClick={onClose}
      data-visible={presence.visible ? "true" : "false"}
      className="ui-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-950/25 p-5"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="新建"
        onClick={(e) => e.stopPropagation()}
        data-visible={presence.visible ? "true" : "false"}
        className="ui-sheet-dialog flex h-[548px] max-h-[88vh] w-full max-w-[540px] flex-col overflow-hidden rounded-[var(--radius-xl)]"
      >
        {/* Fixed Top Row — Locked Position Across All Tabs */}
        <div className="flex shrink-0 items-center justify-between gap-4 px-6 pt-6 pb-4">
          <div className="ui-segmented relative grid grid-cols-3" role="tablist" aria-label="新建方式">
            <span
              aria-hidden="true"
              style={{
                transform: `translate3d(${tabIdx * 100}%, 0, 0)`,
                transition: "transform 300ms var(--motion-spring-crisp)",
              }}
              className="pointer-events-none absolute top-[3px] bottom-[3px] left-[3px] w-[calc((100%-6px)/3)] rounded-full bg-[var(--surface-canvas)] shadow-[var(--shadow-xs)] will-change-transform"
            />
            {tabs.map((item) => (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={tab === item.key}
                onClick={() => handleSelectTab(item.key)}
                className={`relative z-10 h-[30px] rounded-full px-4 text-[13px] font-semibold transition-colors duration-160 cursor-pointer ${
                  tab === item.key
                    ? "text-[var(--ink-primary)]"
                    : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="m3-icon-btn h-8 w-8"
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>

        {/* Scrollable Fixed-Height Body */}
        <div className="flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto px-6 pb-6">
          <div key={tab} className={`${tabMotionClass} flex min-h-0 flex-1 flex-col`}>
          {/* Missing API Key Banner (only on AI tabs) */}
          {!hasApiKey && tab !== "manual" && (
            <div className="mb-3.5 flex shrink-0 items-center justify-between gap-2 rounded-[var(--radius-md)] bg-[var(--tone-amber-bg)] px-4 py-2.5 text-[13px] text-[var(--tone-amber-ink)]">
              <span className="font-medium">未配置 API Key</span>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSettings();
                }}
                className="btn-secondary !h-7.5 shrink-0 !px-3 !text-[12px]"
              >
                前往设置
              </button>
            </div>
          )}

          {/* Body */}
          {tab === "notice" && (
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
              className="flex min-h-0 flex-1 flex-col gap-3"
            >
              {composer.pendingCandidates ? (
                <NoticeCandidatesPanel
                  candidates={composer.pendingCandidates}
                  onCancel={() => {
                    setPendingCandidates(null);
                    setFeedback(null);
                  }}
                  onConfirm={handleConfirmCandidates}
                />
              ) : (
                <>
                  {composer.attachedImage && (
                    <AttachedImageBanner
                      image={composer.attachedImage}
                      ocrBusy={composer.ocrBusy}
                      disabled={noticeBusy}
                      onExtractOcr={composer.handleExtractOcr}
                      onRemove={() => composer.setAttachedImage(null)}
                    />
                  )}

                  <textarea
                    ref={composer.textareaRef}
                    value={composer.text}
                    onChange={(e) => composer.setText(e.target.value)}
                    onPaste={composer.handlePaste}
                    onKeyDown={(e) => {
                      if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && composer.canSubmit) {
                        e.preventDefault();
                        composer.submitNotice(composer.text);
                      }
                    }}
                    placeholder="粘贴通知文本、Ctrl+V 截图，或拖入图片"
                    className={`min-h-[200px] w-full flex-1 resize-none rounded-[var(--radius-lg)] border p-4 text-[13.5px] leading-relaxed text-[var(--ink-primary)] placeholder:text-[var(--ink-faint)] focus:border-[var(--accent)] focus:bg-[var(--surface-canvas)] focus:shadow-[0_0_0_3px_var(--accent-soft)] focus:outline-none ${
                      dragging
                        ? "border-[var(--accent)] bg-[var(--accent-soft)]/50"
                        : "border-transparent bg-[var(--surface-tonal)]/75"
                    }`}
                  />

                  {feedback && (
                    <div
                      className={`flex shrink-0 items-center gap-2 rounded-[var(--radius-md)] px-4 py-2.5 text-[13px] ${
                        feedback.tone === "err"
                          ? "bg-[var(--tone-danger-bg)] text-[var(--tone-danger-ink)]"
                          : feedback.tone === "warn"
                            ? "bg-[var(--tone-amber-bg)] text-[var(--tone-amber-ink)]"
                            : "bg-[var(--surface-subtle)] text-[var(--ink-secondary)]"
                      }`}
                    >
                      {feedback.tone === "err" && (
                        <ShieldAlert className="h-4 w-4 shrink-0" strokeWidth={1.9} />
                      )}
                      <span>{feedback.message}</span>
                    </div>
                  )}

                  <div className="flex shrink-0 items-center justify-between gap-2 pt-0.5">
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
                </>
              )}
            </div>
          )}

          {tab === "manual" && (
            <ManualTaskForm
              courses={courses}
              eventTags={eventTags}
              initialDate={initialDate}
              defaultRemindMinutes={defaultRemindMinutes}
              onCreated={(title) => {
                onToast(`已添加日程：${title}`, "success");
                onClose();
              }}
            />
          )}

          {tab === "file" && (
            <div className="flex min-h-0 flex-1 flex-col gap-3.5">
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
                className={`flex flex-1 flex-col items-center justify-center rounded-[var(--radius-lg)] border border-dashed px-6 py-10 text-center ${
                  dragging
                    ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                    : "border-[var(--border-strong)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)]"
                }`}
              >
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)]">
                  <FileUp className="h-5.5 w-5.5" strokeWidth={1.9} />
                </div>
                <div className="mt-3 text-[14px] font-semibold text-[var(--ink-primary)]">
                  {fileBusy ? "正在归档…" : "拖入文件至此"}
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
                <div className="flex shrink-0 items-center gap-2 rounded-[var(--radius-md)] bg-[var(--tone-danger-bg)] px-4 py-2.5 text-[13px] text-[var(--tone-danger-ink)]">
                  <ShieldAlert className="h-4 w-4 shrink-0" strokeWidth={1.9} />
                  <span>{feedback.message}</span>
                </div>
              )}
            </div>
          )}
          </div>
        </div>
      </div>
    </div>
  );
};
