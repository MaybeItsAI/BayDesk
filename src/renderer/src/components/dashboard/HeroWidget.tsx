import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowUp,
  FileText,
  ImageIcon,
  KeyRound,
  Loader2,
  Paperclip,
  Sparkles,
  X,
} from "lucide-react";
import { getEventLifecycle, resolveEventKind } from "../../../../shared/eventModel";
import type {
  ArchiveRecord,
  CommitNoticeDecision,
  CourseScheduleItem,
  TaskItem,
} from "../../../../shared/types";
import { formatYmd, getCountdownSummary } from "../../lib/datetime";
import type { GridWidgetItem } from "../../lib/gridLayout";
import { classifyNoticeIngestResult } from "../../lib/noticeComposer";
import { buildDayTimeBlocks } from "../../lib/overview";
import { isImageFile, useNoticeComposer } from "../../lib/useNoticeComposer";
import { NoticeCandidatesPanel } from "../NoticeCandidatesPanel";

const WEEKDAY_CN = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function greetingFor(hour: number): string {
  if (hour < 5) return "夜深了";
  if (hour < 11) return "早上好";
  if (hour < 13) return "中午好";
  if (hour < 18) return "下午好";
  return "晚上好";
}

interface HeroWidgetProps {
  item?: GridWidgetItem;
  userName?: string;
  activeTasks: TaskItem[];
  scheduleTasks: TaskItem[];
  timetable: CourseScheduleItem[];
  reviewTasks: TaskItem[];
  reviewFiles: ArchiveRecord[];
  nowMs: number;
  hasApiKey: boolean;
  onOpenApiSettings: () => void;
  onSelectTask: (id: string) => void;
  onOpenFilesView: () => void;
  onToast: (msg: string, tone?: "success" | "warn" | "error") => void;
}

type SummaryPart = {
  key: string;
  text: string;
  tone: "default" | "danger" | "accent";
  onClick?: () => void;
};

/* -------------------------------------------------------------------------- */
/* HeroWidget — greeting, one-line situation summary and the AI capture bar   */
/* -------------------------------------------------------------------------- */

export const HeroWidget: React.FC<HeroWidgetProps> = ({
  item,
  userName,
  activeTasks,
  scheduleTasks,
  timetable,
  reviewTasks,
  reviewFiles,
  nowMs,
  hasApiKey,
  onOpenApiSettings,
  onSelectTask,
  onOpenFilesView,
  onToast,
}) => {
  const now = useMemo(() => new Date(nowMs), [nowMs]);
  const todayYmd = formatYmd(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();

  /* ----------------------------- situation summary ----------------------------- */

  const summary = useMemo(() => {
    const blocks = buildDayTimeBlocks(scheduleTasks, timetable, todayYmd, nowMs);
    const classesLeft = blocks.filter(
      (b) => b.kind === "course" && b.endMinutes > nowMin
    ).length;

    let overdue = 0;
    let dueToday = 0;
    for (const t of activeTasks) {
      if (resolveEventKind(t) !== "task") continue;
      const lc = getEventLifecycle(t, nowMs);
      if (lc.stage === "overdue") overdue += 1;
      else if (t.dueDatetime?.startsWith(todayYmd)) dueToday += 1;
    }

    const nextTask =
      activeTasks.find((t) => {
        if (resolveEventKind(t) !== "task" || !t.dueDatetime) return false;
        const lc = getEventLifecycle(t, nowMs);
        return lc.stage === "todo" || lc.stage === "ongoing";
      }) ?? null;

    return {
      classesLeft,
      overdue,
      dueToday,
      reviewCount: reviewTasks.length + reviewFiles.length,
      nextTask,
    };
  }, [scheduleTasks, timetable, todayYmd, nowMs, nowMin, activeTasks, reviewTasks, reviewFiles]);

  const parts: SummaryPart[] = [];
  if (summary.classesLeft > 0) {
    parts.push({ key: "cls", text: `还有 ${summary.classesLeft} 节课`, tone: "default" });
  }
  if (summary.dueToday > 0) {
    parts.push({ key: "due", text: `${summary.dueToday} 项今天截止`, tone: "default" });
  }
  if (summary.overdue > 0) {
    parts.push({
      key: "overdue",
      text: `${summary.overdue} 项已逾期`,
      tone: "danger",
      onClick: () => {
        const first = activeTasks.find(
          (t) => getCountdownSummary(t.dueDatetime, nowMs).urgency === "overdue"
        );
        if (first) onSelectTask(first.id);
      },
    });
  }
  if (summary.reviewCount > 0) {
    parts.push({
      key: "review",
      text: `${summary.reviewCount} 条 AI 草稿待确认`,
      tone: "accent",
      onClick: () => {
        if (reviewTasks[0]) onSelectTask(reviewTasks[0].id);
        else onOpenFilesView();
      },
    });
  }

  const nextLine =
    summary.nextTask && parts.length < 3
      ? `下一个截止：${summary.nextTask.title} · ${getCountdownSummary(summary.nextTask.dueDatetime, nowMs).label}`
      : null;

  /* ------------------------------- AI capture bar ------------------------------ */

  const [attachedDoc, setAttachedDoc] = useState<{ filePath: string; name: string } | null>(
    null
  );
  const [docBusy, setDocBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const composer = useNoticeComposer({
    style: "modal",
    onFeedback: (fb) => {
      if (fb) {
        onToast(
          fb.message,
          fb.tone === "err" ? "error" : fb.tone === "warn" ? "warn" : "success"
        );
      }
    },
    onTaskCreated: ({ tone, message }) => {
      onToast(message, tone === "warn" ? "warn" : "success");
    },
  });

  const busy = composer.busy || composer.ocrBusy || docBusy;
  const hasAttachment = Boolean(attachedDoc || composer.attachedImage);
  const canSend = !busy && (composer.text.trim().length > 0 || hasAttachment);

  async function handleSubmit() {
    if (!canSend) return;
    if (!hasApiKey) {
      onOpenApiSettings();
      return;
    }
    if (attachedDoc) {
      setDocBusy(true);
      try {
        const res = await window.baydesk.analyzeNoticeFile(
          attachedDoc.filePath,
          composer.text.trim() || undefined
        );
        const out = classifyNoticeIngestResult(res, "modal");
        if (out.shouldClear) {
          composer.clearComposer();
          setAttachedDoc(null);
        }
        if (out.kind === "confirm" && out.candidates) {
          composer.setPendingCandidates(out.candidates);
        } else {
          onToast(
            out.message,
            out.tone === "err" ? "error" : out.tone === "warn" ? "warn" : "success"
          );
        }
      } finally {
        setDocBusy(false);
      }
      return;
    }
    await composer.submitNotice(composer.text);
  }

  async function handlePick() {
    if (busy) return;
    const picked = await window.baydesk.pickNoticeAttachment();
    if (!picked) return;
    if (picked.kind === "image") {
      setAttachedDoc(null);
      composer.setAttachedImage(picked.image);
    } else {
      composer.setAttachedImage(null);
      setAttachedDoc({ filePath: picked.filePath, name: picked.name });
    }
    inputRef.current?.focus();
  }

  async function handleDrop(e: React.DragEvent) {
    setDragOver(false);
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    const first = e.dataTransfer.files[0];
    if (!first) return;
    if (isImageFile(first)) {
      setAttachedDoc(null);
      await composer.attachImageFile(first, "截图.png", "读取失败");
    } else {
      const filePath = window.baydesk.getPathForFile(first);
      if (filePath) {
        composer.setAttachedImage(null);
        setAttachedDoc({ filePath, name: first.name });
      }
    }
  }

  async function handleConfirm(decisions: CommitNoticeDecision[]) {
    const res = await window.baydesk.commitNoticeBatch(decisions);
    composer.clearComposer();
    setAttachedDoc(null);
    if (res.createdCount + res.updatedCount > 0) {
      onToast(`已入库 ${res.createdCount + res.updatedCount} 条`, "success");
    }
  }

  const isTall = (item?.h ?? 2) >= 3;
  const isCompactWidth = (item?.w ?? 7) <= 5;
  const attachmentName = attachedDoc?.name ?? composer.attachedImage?.name ?? "截图";
  const liveClock = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;

  return (
    <div
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOver(false);
      }}
      onDrop={handleDrop}
      className={`hero-widget native-widget-tonal relative flex flex-col justify-between gap-3 overflow-hidden px-5 py-4.5 ${
        item ? "h-full" : ""
      } ${dragOver ? "ring-2 ring-[var(--accent)] ring-inset" : ""}`}
    >
      {/* Greeting + At-a-Glance Summary */}
      <div className="relative min-w-0">
        <div className="flex items-baseline justify-between gap-3">
          <div className="flex min-w-0 items-baseline gap-2.5">
            <h2
              className={`truncate leading-tight font-bold tracking-[-0.03em] text-[var(--surface-primary-on-container)] ${
                isCompactWidth ? "text-[19px]" : "text-[21px]"
              }`}
            >
              {greetingFor(now.getHours())}
              {userName ? `，${userName}` : ""}
            </h2>
            <span className="tabular-nums shrink-0 text-[12.5px] font-medium text-[var(--surface-primary-muted)]">
              {now.getMonth() + 1}月{now.getDate()}日 {WEEKDAY_CN[now.getDay()]}
            </span>
          </div>
          <span className="tabular-nums shrink-0 rounded-full bg-[var(--surface-card)]/55 px-2.5 py-0.5 text-[12.5px] font-semibold tracking-[-0.01em] text-[var(--surface-primary-on-container)]">
            {liveClock}
          </span>
        </div>

        {(parts.length > 0 || nextLine) && (
          <div
            className={`mt-1.5 flex min-w-0 items-center gap-x-2 gap-y-0.5 text-[13px] text-[var(--surface-primary-muted)] ${
              isTall ? "flex-wrap" : "flex-nowrap overflow-hidden"
            }`}
          >
            {parts.map((p, i) => (
              <React.Fragment key={p.key}>
                {i > 0 && <span className="shrink-0 opacity-45">·</span>}
                {p.onClick ? (
                  <button
                    type="button"
                    data-widget-control="true"
                    onClick={p.onClick}
                    className={`shrink-0 font-semibold underline-offset-2 hover:underline cursor-pointer ${
                      p.tone === "danger"
                        ? "text-[var(--tone-danger-ink)]"
                        : p.tone === "accent"
                          ? "text-[var(--accent-ink)]"
                          : "text-[var(--surface-primary-on-container)]"
                    }`}
                  >
                    {p.text}
                  </button>
                ) : (
                  <span className="shrink-0 font-semibold text-[var(--surface-primary-on-container)]">
                    {p.text}
                  </span>
                )}
              </React.Fragment>
            ))}
            {nextLine && (
              <>
                {parts.length > 0 && <span className="shrink-0 opacity-45">·</span>}
                <span className="min-w-0 truncate">{nextLine}</span>
              </>
            )}
          </div>
        )}
      </div>

      {/* Google Gemini / Pixel Search Pill Bar */}
      <div className={`relative ${isTall ? "space-y-2" : ""}`}>
        <div
          data-no-drag="true"
          className={`flex h-[46px] items-center gap-2 rounded-full bg-[var(--surface-card)] py-1.5 pr-1.5 pl-4 transition-[box-shadow] duration-200 ${
            focused || dragOver
              ? "shadow-[var(--shadow-sm)] ring-2 ring-[var(--accent)]"
              : "shadow-[var(--shadow-xs)]"
          }`}
        >
          <Sparkles
            className={`h-[17px] w-[17px] shrink-0 text-[var(--accent)] ${busy ? "animate-pulse" : ""}`}
            strokeWidth={2.1}
          />

          {hasAttachment && (
            <button
              type="button"
              onClick={() => {
                setAttachedDoc(null);
                composer.setAttachedImage(null);
              }}
              title="移除附件"
              className="inline-flex max-w-[160px] shrink-0 items-center gap-1 rounded-full bg-[var(--accent-soft)] py-1 pr-2 pl-2.5 text-[12px] font-semibold text-[var(--accent-ink)] cursor-pointer"
            >
              {attachedDoc ? (
                <FileText className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
              ) : (
                <ImageIcon className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
              )}
              <span className="truncate">{attachmentName}</span>
              <X className="h-3 w-3 shrink-0" strokeWidth={2.2} />
            </button>
          )}

          <textarea
            ref={inputRef}
            rows={1}
            value={composer.text}
            onChange={(e) => composer.setText(e.target.value)}
            onPaste={composer.handlePaste}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                handleSubmit();
              }
            }}
            placeholder={
              dragOver
                ? "松开立即 AI 解析…"
                : isCompactWidth
                  ? "粘贴通知、截图或拖入文档…"
                  : "粘贴通知、截图或拖入文档，AI 自动录入日程…"
            }
            className="h-6 min-w-0 flex-1 resize-none overflow-hidden bg-transparent py-0.5 text-[13.5px] leading-5 text-[var(--ink-primary)] placeholder:text-[var(--ink-faint)] focus:outline-none"
          />

          {!hasApiKey && (
            <button
              type="button"
              onClick={onOpenApiSettings}
              className="hidden shrink-0 items-center gap-1 rounded-full bg-[var(--tone-amber-bg)] px-2.5 py-1 text-[11.5px] font-semibold text-[var(--tone-amber-ink)] cursor-pointer sm:inline-flex"
            >
              <KeyRound className="h-3 w-3" strokeWidth={2} />
              配置 AI
            </button>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={handlePick}
            aria-label="添加附件"
            title="添加截图或文档"
            className="m3-icon-btn h-[34px] w-[34px] shrink-0 disabled:opacity-40"
          >
            <Paperclip className="h-4 w-4" strokeWidth={2} />
          </button>
          <button
            type="button"
            disabled={!canSend}
            onClick={handleSubmit}
            aria-label="AI 解析"
            title="AI 解析 (Enter)"
            className="m3-press flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] disabled:bg-[var(--surface-tonal)] disabled:text-[var(--ink-faint)] dark:text-[#0b1830] dark:disabled:text-[var(--ink-faint)] cursor-pointer disabled:cursor-default"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2.2} />
            ) : (
              <ArrowUp className="h-4 w-4" strokeWidth={2.4} />
            )}
          </button>
        </div>
      </div>

      {composer.pendingCandidates && (
        <CandidatesDialog
          count={composer.pendingCandidates.length}
          onClose={() => composer.setPendingCandidates(null)}
        >
          <NoticeCandidatesPanel
            candidates={composer.pendingCandidates}
            onCancel={() => composer.setPendingCandidates(null)}
            onConfirm={handleConfirm}
          />
        </CandidatesDialog>
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Portal dialog so AI results are never clipped by the grid cell             */
/* -------------------------------------------------------------------------- */

export const CandidatesDialog: React.FC<{
  count: number;
  onClose: () => void;
  children: React.ReactNode;
}> = ({ count, onClose, children }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return createPortal(
    <div
      data-no-drag="true"
      className="no-drag fixed inset-0 z-[60] flex items-center justify-center bg-[rgba(15,20,35,0.28)] p-6 backdrop-blur-[4px]"
      onPointerDown={(e) => {
        // React bubbles portal events to the grid cell; keep them from arming widget drag.
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-label="AI 识别结果"
        className="ui-dialog flex max-h-[82vh] w-full max-w-[500px] flex-col rounded-[28px] p-6"
      >
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)]">
              <Sparkles className="h-4 w-4" strokeWidth={2.1} />
            </span>
            <span className="text-[16px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
              AI 识别到 {count} 条日程
            </span>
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
        {children}
      </div>
    </div>,
    document.body
  );
};
