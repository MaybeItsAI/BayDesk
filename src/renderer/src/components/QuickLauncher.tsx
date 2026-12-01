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
import { LauncherAutofillPane } from "./launcher/LauncherAutofillPane";
import { LauncherSearchPane } from "./launcher/LauncherSearchPane";
import { NoticeCandidatesPanel } from "./NoticeCandidatesPanel";

type LauncherMode = "capture" | "autofill" | "search";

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
      setStatus(null);
      setVisible(false);
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          setVisible(true);
          if (mode === "capture") focusTextarea();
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
        setMode("autofill");
      } else if (e.altKey && e.key === "3") {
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
  }, [focusTextarea, mode]);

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
        <div className="drag-region flex h-11 shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3.5 select-none">
          <div className="flex items-center gap-2">
            <img
              src={appIcon}
              alt="BayDesk"
              draggable={false}
              className="h-5 w-5 shrink-0 object-contain drop-shadow-[0_1px_1.5px_rgba(15,23,42,0.12)]"
            />
            <div className="no-drag ui-segmented">
              {(
                [
                  { key: "capture", label: "速录" },
                  { key: "autofill", label: "本地速填" },
                  { key: "search", label: "速搜" },
                ] as Array<{ key: LauncherMode; label: string }>
              ).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    setMode(item.key);
                    setStatus(null);
                  }}
                  className={`h-[24px] rounded-[5px] px-2.5 text-[11.5px] font-[520] transition-all cursor-pointer ${
                    mode === item.key
                      ? "bg-[var(--surface-canvas)] text-[var(--ink-primary)] shadow-[var(--shadow-xs)]"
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
                    className="min-h-0 flex-1 w-full resize-none rounded-[9px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3.5 text-[13.5px] leading-relaxed text-[var(--ink-primary)] placeholder:text-[var(--ink-faint)] transition-all focus:border-[var(--accent)] focus:bg-[var(--surface-canvas)] focus:shadow-[0_0_0_3px_var(--accent-soft)] focus:outline-none"
                  />
                </>
              )}
            </div>

            {status && !composer.pendingCandidates && (
              <div
                className={`mx-3.5 mb-2.5 flex items-center justify-between gap-2 rounded-[8px] border px-3 py-1.5 text-[12px] font-[500] ${
                  status.tone === "ok"
                    ? "border-[var(--tone-success-border)] bg-[var(--tone-success-bg)] text-[var(--tone-success-ink)]"
                    : status.tone === "warn"
                      ? "border-[var(--tone-amber-border)] bg-[var(--tone-amber-bg)] text-[var(--tone-amber-ink)]"
                      : status.tone === "info"
                        ? "border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)]"
                        : "border-[var(--tone-danger-border)] bg-[var(--tone-danger-bg)] text-[var(--tone-danger-ink)]"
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
                    className="shrink-0 rounded-[5px] bg-black/5 px-2 py-0.5 text-[11px] font-[540] transition-colors hover:bg-black/10 dark:bg-white/10 dark:hover:bg-white/15 cursor-pointer"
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

        {mode === "autofill" && (
          <LauncherAutofillPane
            fields={snapshot?.profileFields ?? []}
            templates={snapshot?.templates ?? []}
            onCopied={(label) => {
              setStatus({ tone: "ok", message: `已复制到剪贴板：${label}` });
              setTimeout(() => window.baydesk.hideLauncher(), 420);
            }}
          />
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
