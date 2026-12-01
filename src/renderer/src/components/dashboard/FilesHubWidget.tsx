import React, { useMemo, useState } from "react";
import {
  ArrowRight,
  ExternalLink,
  FileArchive,
  FileText,
  FileUp,
  FolderOpen,
  Inbox,
  Presentation,
  X,
} from "lucide-react";
import type {
  ArchiveRecord,
  FileCategory,
  InboxCandidate,
} from "../../../../shared/types";
import { summarizeFileIngestResults } from "../../lib/noticeComposer";
import { getCourseTone } from "../../lib/palette";

interface FilesHubWidgetProps {
  archives: ArchiveRecord[];
  inboxItems: InboxCandidate[];
  courses: string[];
  selectedCourse: string | null;
  embedded?: boolean;
  onOpenFilesView: () => void;
  onToast: (msg: string, tone?: "success" | "warn" | "error") => void;
}

const FILE_TYPE_LABELS: Record<FileCategory, string> = {
  Slides: "课件",
  Assignment: "作业",
  Ref: "资料",
  Unknown: "其他",
};

function renderFileGlyph(fileType: FileCategory, filename: string) {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".zip") || lower.endsWith(".rar") || lower.endsWith(".7z")) {
    return <FileArchive className="h-3.5 w-3.5" strokeWidth={1.85} />;
  }
  if (fileType === "Slides" || lower.endsWith(".pptx") || lower.endsWith(".ppt")) {
    return <Presentation className="h-3.5 w-3.5" strokeWidth={1.85} />;
  }
  return <FileText className="h-3.5 w-3.5" strokeWidth={1.85} />;
}

export const FilesHubWidget: React.FC<FilesHubWidgetProps> = ({
  archives,
  inboxItems,
  courses,
  selectedCourse,
  embedded = false,
  onOpenFilesView,
  onToast,
}) => {
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);

  const recentArchives = useMemo(() => {
    return archives
      .filter((a) => {
        if (a.status !== "archived") return false;
        if (selectedCourse && a.course !== selectedCourse) return false;
        return true;
      })
      .slice(0, 4);
  }, [archives, selectedCourse]);

  function notifyIngestResults(
    results: Awaited<ReturnType<typeof window.baydesk.ingestFiles>>
  ) {
    const { archivedCount, reviewCount, firstError } =
      summarizeFileIngestResults(results);
    if (archivedCount > 0) onToast(`已归档 ${archivedCount} 个文件`, "success");
    if (reviewCount > 0) onToast(`${reviewCount} 个文件进入待确认`, "warn");
    if (firstError) onToast(firstError, "error");
  }

  async function ingestPaths(paths: string[]) {
    const valid = paths.filter(Boolean);
    if (valid.length === 0) return;
    setBusy(true);
    try {
      const results = await window.baydesk.ingestFiles(valid);
      notifyIngestResults(results);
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
    await ingestPaths(paths);
  }

  async function handlePickFiles() {
    setBusy(true);
    try {
      const results = await window.baydesk.pickAndIngestFiles();
      if (results.length > 0) notifyIngestResults(results);
    } finally {
      setBusy(false);
    }
  }

  async function handleOpenFile(targetPath: string) {
    const res = await window.baydesk.openFile(targetPath);
    if (!res.ok) onToast(res.error ?? "打开文件失败", "warn");
  }

  return (
    <section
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
      className={
        embedded
          ? `relative rounded-[12px] transition-all ${
              dragging ? "ring-2 ring-[var(--accent)]" : ""
            }`
          : `widget-card relative p-4.5 transition-all ${
              dragging ? "ring-2 ring-[var(--accent)]" : ""
            }`
      }
    >
      {/* Header */}
      {!embedded ? (
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FolderOpen className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.9} />
            <h2 className="text-[14px] font-semibold text-[var(--ink-primary)]">
              文件收件箱与最近资料
            </h2>
            {inboxItems.length > 0 && (
              <span className="tabular-nums rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-ink)]">
                {inboxItems.length} 个新文件
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={handlePickFiles}
              className="btn-secondary !h-7 !px-2.5 !text-[11.5px]"
            >
              <FileUp className="h-3 w-3 text-[var(--ink-muted)]" strokeWidth={2} />
              <span>{busy ? "归档中…" : "导入"}</span>
            </button>
            <button
              type="button"
              onClick={onOpenFilesView}
              className="inline-flex h-7 items-center gap-1 rounded-[7px] px-2 text-[12px] font-[500] text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              <span>全部</span>
              <ArrowRight className="h-3 w-3" strokeWidth={2} />
            </button>
          </div>
        </div>
      ) : (
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {inboxItems.length > 0 ? (
              <span className="tabular-nums rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-ink)]">
                {inboxItems.length} 个新文件待归档
              </span>
            ) : (
              <span className="text-[11.5px] text-[var(--ink-muted)]">
                支持直接拖入课件或作业自动归档
              </span>
            )}
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={handlePickFiles}
            className="btn-secondary !h-7 !rounded-full !px-2.5 !text-[11.5px]"
          >
            <FileUp className="h-3 w-3 text-[var(--ink-muted)]" strokeWidth={2} />
            <span>{busy ? "归档中…" : "导入"}</span>
          </button>
        </div>
      )}

      {/* Watched Inbox Items (if any) */}
      {inboxItems.length > 0 && (
        <div className="mb-3 space-y-1.5 rounded-[10px] border border-[var(--accent)]/25 bg-[var(--accent-soft)]/35 p-2.5">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <div className="flex items-center gap-1.5 text-[11.5px] font-[540] text-[var(--accent-ink)]">
              <Inbox className="h-3.5 w-3.5" strokeWidth={2} />
              <span>下载目录检测到新学习文件</span>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => ingestPaths(inboxItems.map((i) => i.filePath))}
              className="text-[11.5px] font-[550] text-[var(--accent-ink)] hover:underline cursor-pointer"
            >
              全部归档
            </button>
          </div>

          {inboxItems.slice(0, 3).map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-2 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2.5 py-1.5"
            >
              <span className="min-w-0 flex-1 truncate text-[12.5px] font-[500] text-[var(--ink-primary)]">
                {item.fileName}
              </span>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => ingestPaths([item.filePath])}
                  className="rounded-[6px] bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-[540] text-[var(--accent-ink)] hover:bg-[var(--accent-soft-strong)] cursor-pointer"
                >
                  归档
                </button>
                <button
                  type="button"
                  onClick={() => window.baydesk.dismissInboxItem(item.id)}
                  aria-label="忽略"
                  className="flex h-6 w-6 items-center justify-center rounded-[5px] text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  <X className="h-3 w-3" strokeWidth={2} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Recent Archived Files */}
      {recentArchives.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-[10px] border border-dashed border-[var(--border-default)] bg-[var(--surface-subtle)]/50 py-7 text-center">
          <p className="text-[12.5px] font-[500] text-[var(--ink-secondary)]">
            直接拖入 PDF / PPTX / DOCX / ZIP 到此卡片
          </p>
          <p className="mt-0.5 text-[11.5px] text-[var(--ink-muted)]">
            AI 自动识别课程与文件类型，规范重命名并归档
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          {recentArchives.map((rec) => {
            const tone = getCourseTone(rec.course, courses);
            return (
              <div
                key={rec.id}
                onClick={() => rec.targetPath && handleOpenFile(rec.targetPath)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if ((e.key === "Enter" || e.key === " ") && rec.targetPath) {
                    e.preventDefault();
                    handleOpenFile(rec.targetPath);
                  }
                }}
                className="group flex items-center justify-between gap-2.5 rounded-[9px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)]/55 px-2.5 py-2 text-left transition-all hover:border-[var(--border-default)] hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <div
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px]"
                    style={{ backgroundColor: tone.bg, color: tone.ink }}
                  >
                    {renderFileGlyph(rec.fileType, rec.suggestedName)}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-[12.5px] font-[520] text-[var(--ink-primary)] group-hover:text-[var(--accent)]">
                      {rec.suggestedName}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[var(--ink-muted)]">
                      {rec.course && <span className="truncate">{rec.course}</span>}
                      <span>·</span>
                      <span className="shrink-0">{FILE_TYPE_LABELS[rec.fileType]}</span>
                    </div>
                  </div>
                </div>
                <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[var(--ink-faint)] opacity-0 transition-opacity group-hover:opacity-100" />
              </div>
            );
          })}
        </div>
      )}

      {dragging && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-[13px] bg-[var(--surface-canvas)]/90 backdrop-blur-[1.5px]">
          <div className="flex items-center gap-2 rounded-[9px] bg-[var(--accent-soft)] px-4 py-2 text-[13px] font-semibold text-[var(--accent-ink)]">
            <FileUp className="h-4 w-4" strokeWidth={2} />
            <span>松开立即智能归档</span>
          </div>
        </div>
      )}
    </section>
  );
};
