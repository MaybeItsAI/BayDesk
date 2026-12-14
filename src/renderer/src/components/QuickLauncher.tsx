import React, { useEffect, useState } from "react";
import {
  ClipboardPaste,
  ExternalLink,
  FileUp,
  ImagePlus,
  Sparkles,
  X,
} from "lucide-react";
import type {
  AppStateSnapshot,
  CommitNoticeDecision,
} from "../../../shared/types";
import appIcon from "../assets/app-icon.png";
import { summarizeFileIngestResults } from "../lib/noticeComposer";
import {
  isImageFile,
  useNoticeComposer,
  type NoticeFeedback,
} from "../lib/useNoticeComposer";
import { AttachedImageBanner } from "./AttachedImageBanner";
import { LauncherSearchPane } from "./launcher/LauncherSearchPane";
import { NoticeCandidatesPanel } from "./NoticeCandidatesPanel";

type LauncherMode = "capture" | "search";

export const QuickLauncher: React.FC = () => {
  const [visible, setVisible] = useState(false);
  const [mode, setMode] = useState<LauncherMode>("capture");
  const [snapshot, setSnapshot] = useState<AppStateSnapshot | null>(null);
  const [fileBusy, setFileBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [status, setStatus] = useState<NoticeFeedback | null>(null);

  const composer = useNoticeComposer({
    style: "launcher",
    onFeedback: setStatus,
  });
  const { focusTextarea, setPendingCandidates, clearComposer } = composer;

  useEffect(() => {
    window.baydesk.getState().then(setSnapshot);
    const unsubState = window.baydesk.onStateChanged(setSnapshot);
    return unsubState;
  }, []);

  useEffect(() => {
    let raf1 = 0;
    let raf2 = 0;

    const triggerEnter = () => {
      setMode("capture");
      setStatus(null);
      setVisible(false);
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          setVisible(true);
          focusTextarea();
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
      } else if (e.altKey && e.key === "1") {
        e.preventDefault();
        setMode("capture");
      } else if (e.altKey && e.key === "2") {
        e.preventDefault();
        setMode("search");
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
  }, [focusTextarea]);

  const anyBusy = composer.busy || composer.ocrBusy || fileBusy;
  const canSubmit = !fileBusy && composer.canSubmit;

  async function handleConfirmCandidates(decisions: CommitNoticeDecision[]) {
    const res = await window.baydesk.commitNoticeBatch(decisions);
    clearComposer();
    const parts: string[] = [];
    if (res.createdCount > 0) parts.push(`新增 ${res.createdCount} 条`);
    if (res.updatedCount > 0) parts.push(`更新 ${res.updatedCount} 条`);
    setStatus({
      tone: "ok",
      message: parts.length > 0 ? `已完成：${parts.join("，")}` : "已跳过全部条目",
      taskId: res.tasks[0]?.id,
    });
  }

  async function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    window.baydesk.setLauncherDragState(false);
    setDragging(false);
    setMode("capture");
    const files = Array.from(e.dataTransfer.files);
    if (files.length === 0) return;

    const firstImage = files.find(isImageFile);
    if (firstImage && files.every(isImageFile)) {
      await composer.attachImageFile(firstImage, "图片通知.png", "读取图片文件失败");
      return;
    }

    const paths = files
      .map((f) => window.baydesk.getPathForFile(f))
      .filter(Boolean);
    if (paths.length === 0) return;

    setFileBusy(true);
    setStatus(null);
    try {
      const results = await window.baydesk.ingestFiles(paths);
      const { archivedCount, reviewCount, firstError } =
        summarizeFileIngestResults(results);

      if (firstError) {
        setStatus({ tone: "err", message: firstError });
      } else if (archivedCount > 0) {
        setStatus({ tone: "ok", message: `已归档 ${archivedCount} 个文件` });
      } else if (reviewCount > 0) {
        setStatus({ tone: "warn", message: `${reviewCount} 个文件进入待确认` });
      }
    } finally {
      setFileBusy(false);
    }
  }

  return (
    <div className="h-full w-full p-3.5">
      <div
        data-visible={visible ? "true" : "false"}
        onDragOver={(e) => {
          e.preventDefault();
          window.baydesk.setLauncherDragState(true);
          setDragging(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setDragging(false);
          }
        }}
        onDrop={handleDrop}
        className="launcher-panel relative flex h-full flex-col overflow-hidden rounded-[var(--radius-xl)]"
      >
        <div className="drag-region flex h-13 shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 select-none">
          <div className="flex items-center gap-2.5">
            <img
              src={appIcon}
              alt="BayDesk"
              draggable={false}
              className="h-5.5 w-5.5 shrink-0 object-contain"
            />
            <div className="no-drag ui-segmented relative grid grid-cols-2" role="tablist" aria-label="悬浮框模式">
              <span
                aria-hidden="true"
                style={{
                  transform: `translate3d(${mode === "search" ? 100 : 0}%, 0, 0)`,
                  transition: "transform 280ms var(--motion-spatial)",
                }}
                className="pointer-events-none absolute top-[3px] bottom-[3px] left-[3px] w-[calc((100%-6px)/2)] rounded-full bg-[var(--surface-canvas)] shadow-[var(--shadow-xs)] will-change-transform"
              />
              {(
                [
                  { key: "capture", label: "AI 解析" },
                  { key: "search", label: "速搜" },
                ] as Array<{ key: LauncherMode; label: string }>
              ).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  aria-selected={mode === item.key}
                  onClick={() => {
                    setMode(item.key);
                    setStatus(null);
                  }}
                  className={`relative z-10 h-[26px] min-w-[66px] rounded-full px-3 text-[12px] font-semibold transition-colors cursor-pointer ${
                    mode === item.key
                      ? "text-[var(--ink-primary)]"
                      : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="no-drag flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                window.baydesk.openMainWindow();
                window.baydesk.hideLauncher();
              }}
              className="btn-secondary !h-8 !px-3 !text-[12px]"
            >
              <ExternalLink className="h-3.5 w-3.5 text-[var(--ink-muted)]" strokeWidth={1.9} />
              <span>主窗口</span>
            </button>
            <button
              type="button"
              onClick={() => window.baydesk.hideLauncher()}
              aria-label="关闭"
              className="m3-icon-btn h-8 w-8"
            >
              <X className="h-4 w-4" strokeWidth={2} />
            </button>
          </div>
        </div>

        {mode === "capture" && (
          <>
            <div className="flex min-h-0 flex-1 flex-col gap-2.5 p-3.5 pb-2.5">
              {composer.pendingCandidates ? (
                <NoticeCandidatesPanel
                  compact
                  candidates={composer.pendingCandidates}
                  onCancel={() => {
                    setPendingCandidates(null);
                    setStatus(null);
                  }}
                  onConfirm={handleConfirmCandidates}
                />
              ) : (
                <>
                  {composer.attachedImage && (
                    <AttachedImageBanner
                      compact
                      image={composer.attachedImage}
                      ocrBusy={composer.ocrBusy}
                      disabled={anyBusy}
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
                      if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && canSubmit) {
                        e.preventDefault();
                        composer.submitNotice(composer.text);
                      }
                    }}
                    placeholder="粘贴通知文本（支持多条 DDL 提取）、Ctrl+V 粘贴截图，或拖入图片 / 课程文件…"
                    className="min-h-0 flex-1 w-full resize-none rounded-[var(--radius-lg)] border-2 border-transparent bg-[var(--surface-tonal)]/80 p-4 text-[13.5px] leading-relaxed text-[var(--ink-primary)] placeholder:text-[var(--ink-faint)] transition-all focus:border-[var(--accent)] focus:bg-[var(--surface-canvas)] focus:outline-none"
                  />
                </>
              )}
            </div>

            {status && !composer.pendingCandidates && (
              <div
                className={`mx-3.5 mb-2.5 flex items-center justify-between gap-2 rounded-[var(--radius-md)] px-3.5 py-2 text-[12.5px] font-medium ${
                  status.tone === "ok"
                    ? "bg-[var(--tone-success-bg)] text-[var(--tone-success-ink)]"
                    : status.tone === "warn"
                      ? "bg-[var(--tone-amber-bg)] text-[var(--tone-amber-ink)]"
                      : status.tone === "info"
                        ? "bg-[var(--surface-subtle)] text-[var(--ink-secondary)]"
                        : "bg-[var(--tone-danger-bg)] text-[var(--tone-danger-ink)]"
                }`}
              >
                <span className="min-w-0 truncate">{status.message}</span>
                {status.taskId && (
                  <button
                    type="button"
                    onClick={() => {
                      window.baydesk.openMainWindow(status.taskId);
                      window.baydesk.hideLauncher();
                    }}
                    className="shrink-0 rounded-full bg-black/6 px-2.5 py-0.5 text-[11.5px] font-semibold transition-colors hover:bg-black/12 dark:bg-white/10 dark:hover:bg-white/16 cursor-pointer"
                  >
                    查看详情
                  </button>
                )}
              </div>
            )}

            {!composer.pendingCandidates && (
              <div className="flex items-center justify-between gap-2 px-3.5 pb-3.5 select-none">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={anyBusy}
                    onClick={composer.handlePickImage}
                    className="btn-secondary btn-sm"
                  >
                    <ImagePlus className="h-3.5 w-3.5 text-[var(--ink-muted)]" strokeWidth={1.9} />
                    <span>图片</span>
                  </button>
                  <button
                    type="button"
                    disabled={anyBusy}
                    onClick={composer.handleReadClipboard}
                    className="btn-secondary btn-sm"
                  >
                    <ClipboardPaste className="h-3.5 w-3.5 text-[var(--ink-muted)]" strokeWidth={1.9} />
                    <span>剪贴板</span>
                  </button>
                </div>

                <button
                  type="button"
                  disabled={!canSubmit}
                  onClick={() => composer.submitNotice(composer.text)}
                  className="btn-primary btn-sm"
                >
                  <Sparkles className="h-3.5 w-3.5" strokeWidth={2} />
                  <span>{composer.busy || fileBusy ? "解析中…" : "解析"}</span>
                </button>
              </div>
            )}
          </>
        )}

        {mode === "search" && (
          <LauncherSearchPane
            tasks={snapshot?.tasks ?? []}
            archives={snapshot?.archives ?? []}
            onOpenTask={(taskId) => {
              window.baydesk.openMainWindow(taskId);
              window.baydesk.hideLauncher();
            }}
            onOpenFile={async (targetPath) => {
              await window.baydesk.openFile(targetPath);
              window.baydesk.hideLauncher();
            }}
          />
        )}

        {dragging && (
          <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center rounded-[var(--radius-xl)] bg-[var(--surface-canvas)]/92 backdrop-blur-[4px]">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)]">
              <FileUp className="h-5.5 w-5.5" strokeWidth={2} />
            </div>
            <div className="mt-3 text-[15px] font-semibold text-[var(--ink-primary)]">
              松开识别图片或归档文件
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
