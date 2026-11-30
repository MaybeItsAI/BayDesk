import React, { useMemo, useState } from "react";
import {
  FileArchive,
  FileText,
  FileUp,
  FolderOpen,
  Presentation,
  RotateCcw,
  Trash2,
} from "lucide-react";
import type { ArchiveRecord, FileCategory } from "../../../shared/types";
import { getCourseTone } from "../lib/palette";

interface FilesViewProps {
  archives: ArchiveRecord[];
  courses: string[];
  selectedCourse: string | null;
  searchQuery: string;
  onSelectCourse: (course: string | null) => void;
  onToast: (msg: string, tone?: "success" | "warn" | "error") => void;
}

const FILE_TYPE_LABELS: Record<FileCategory, string> = {
  Slides: "课件",
  Assignment: "作业",
  Ref: "资料",
  Unknown: "其他",
};

const FILE_TYPE_OPTIONS: Array<{ value: FileCategory; label: string }> = [
  { value: "Slides", label: "课件" },
  { value: "Assignment", label: "作业" },
  { value: "Ref", label: "资料" },
];

function renderFileGlyph(fileType: FileCategory, filename: string) {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".zip") || lower.endsWith(".rar") || lower.endsWith(".7z")) {
    return <FileArchive className="h-5 w-5" strokeWidth={1.8} />;
  }
  if (fileType === "Slides" || lower.endsWith(".pptx") || lower.endsWith(".ppt")) {
    return <Presentation className="h-5 w-5" strokeWidth={1.8} />;
  }
  return <FileText className="h-5 w-5" strokeWidth={1.8} />;
}

export const FilesView: React.FC<FilesViewProps> = ({
  archives,
  courses,
  selectedCourse,
  searchQuery,
  onSelectCourse,
  onToast,
}) => {
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [drafts, setDrafts] = useState<
    Record<string, { course: string; fileType: FileCategory; suggestedName: string }>
  >({});

  const q = searchQuery.trim().toLowerCase();

  const courseCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const rec of archives) {
      if (rec.status === "archived" && rec.course) {
        map.set(rec.course, (map.get(rec.course) ?? 0) + 1);
      }
    }
    return map;
  }, [archives]);

  const filtered = useMemo(() => {
    return archives.filter((a) => {
      if (selectedCourse && a.course !== selectedCourse) return false;
      if (!q) return true;
      return (
        a.originalName.toLowerCase().includes(q) ||
        a.suggestedName.toLowerCase().includes(q) ||
        (a.course ?? "").toLowerCase().includes(q)
      );
    });
  }, [archives, selectedCourse, q]);

  const pendingReviews = useMemo(
    () => filtered.filter((a) => a.status === "needs_review"),
    [filtered]
  );

  const historyList = useMemo(
    () => filtered.filter((a) => a.status !== "needs_review"),
    [filtered]
  );

  function getDraft(rec: ArchiveRecord) {
    return (
      drafts[rec.id] ?? {
        course: rec.course ?? courses[0] ?? "未分类课程",
        fileType: rec.fileType === "Unknown" ? "Ref" : rec.fileType,
        suggestedName: rec.suggestedName,
      }
    );
  }

  function updateDraft(
    rec: ArchiveRecord,
    patch: Partial<{ course: string; fileType: FileCategory; suggestedName: string }>
  ) {
    setDrafts((prev) => ({
      ...prev,
      [rec.id]: { ...getDraft(rec), ...patch },
    }));
  }

  async function ingestPaths(paths: string[]) {
    const valid = paths.filter(Boolean);
    if (valid.length === 0) return;
    setBusy(true);
    try {
      const results = await window.baydesk.ingestFiles(valid);
      const archived = results.filter((r) => r.record?.status === "archived").length;
      const review = results.filter((r) => r.record?.status === "needs_review").length;
      const firstErr = results.find((r) => !r.ok);

      if (archived > 0) onToast(`已归档 ${archived} 个文件`, "success");
      if (review > 0) onToast(`${review} 个文件进入待确认`, "warn");
      if (firstErr) {
        onToast(
          firstErr.blockedByPrivacy
            ? (firstErr.privacyReason ?? "已拦截敏感文件")
            : (firstErr.error ?? "归档失败"),
          "error"
        );
      }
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

  async function handlePick() {
    setBusy(true);
    try {
      const results = await window.baydesk.pickAndIngestFiles();
      if (results.length === 0) return;
      const archived = results.filter((r) => r.record?.status === "archived").length;
      const review = results.filter((r) => r.record?.status === "needs_review").length;
      const firstErr = results.find((r) => !r.ok);

      if (archived > 0) onToast(`已归档 ${archived} 个文件`, "success");
      if (review > 0) onToast(`${review} 个文件进入待确认`, "warn");
      if (firstErr) onToast(firstErr.error ?? "归档失败", "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirm(rec: ArchiveRecord) {
    const draft = getDraft(rec);
    const res = await window.baydesk.confirmArchive({
      id: rec.id,
      course: draft.course,
      fileType: draft.fileType,
      suggestedName: draft.suggestedName,
    });
    if (res.ok) onToast(`已归档：${res.record?.suggestedName ?? draft.suggestedName}`, "success");
    else onToast(res.error ?? "归档失败", "warn");
  }

  async function handleUndo(id: string) {
    const res = await window.baydesk.undoArchive(id);
    if (res.ok) onToast("已撤销归档", "success");
    else onToast(res.error ?? "撤销失败", "warn");
  }

  return (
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
      className="relative mx-auto flex min-h-full max-w-[1200px] flex-col p-6 lg:p-7"
    >
      {/* Header */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[24px] font-medium tracking-[-0.01em] text-[var(--m3-on-surface)]">
          课程文件
        </h1>

        <button
          type="button"
          disabled={busy}
          onClick={handlePick}
          className="m3-btn-filled m3-btn-sm"
        >
          <FileUp className="h-4 w-4" strokeWidth={1.8} />
          <span>{busy ? "归档中…" : "导入文件"}</span>
        </button>
      </div>

      {/* Course Filter Pills (Modern Flat M3 Chips) */}
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onSelectCourse(null)}
          className={`h-9 rounded-full px-4 text-[14px] font-medium transition-colors cursor-pointer ${
            selectedCourse === null
              ? "bg-[var(--m3-nav-active-bg)] text-[var(--m3-nav-active-ink)]"
              : "bg-[var(--m3-surface-subtle)] text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-container)]"
          }`}
        >
          全部
        </button>

        {courses.map((course) => {
          const active = selectedCourse === course;
          const tone = getCourseTone(course, courses);
          const count = courseCounts.get(course) ?? 0;

          return (
            <button
              key={course}
              type="button"
              onClick={() => onSelectCourse(active ? null : course)}
              className={`inline-flex h-9 items-center gap-2 rounded-full px-4 text-[14px] font-medium transition-colors cursor-pointer ${
                active
                  ? ""
                  : "bg-[var(--m3-surface-subtle)] text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-container)]"
              }`}
              style={active ? { backgroundColor: tone.bg, color: tone.ink } : undefined}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: tone.ink }}
              />
              <span>{course}</span>
              <span className="tabular-nums text-[12px] opacity-75">{count}</span>
            </button>
          );
        })}
      </div>

      {/* Pending Review Queue */}
      {pendingReviews.length > 0 && (
        <section className="mb-6 rounded-[20px] bg-[var(--m3-review-bg)] p-5">
          <div className="mb-4 flex items-center gap-2">
            <h2 className="text-[16px] font-medium text-[var(--m3-review-ink)]">
              待确认归档
            </h2>
            <span className="tabular-nums rounded-full bg-[var(--m3-surface-canvas)]/80 px-2.5 py-0.5 text-[12px] font-medium text-[var(--m3-review-ink)]">
              {pendingReviews.length}
            </span>
          </div>

          <div className="space-y-3">
            {pendingReviews.map((rec) => {
              const draft = getDraft(rec);
              return (
                <div
                  key={rec.id}
                  className="grid grid-cols-1 items-center gap-3 rounded-2xl bg-[var(--m3-surface-canvas)] p-4 lg:grid-cols-12"
                >
                  <input
                    value={draft.suggestedName}
                    onChange={(e) =>
                      updateDraft(rec, { suggestedName: e.target.value })
                    }
                    className="m3-input lg:col-span-5"
                  />

                  <select
                    value={draft.course}
                    onChange={(e) => updateDraft(rec, { course: e.target.value })}
                    className="m3-input lg:col-span-3 cursor-pointer"
                  >
                    {courses.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                    <option value="未分类课程">未分类课程</option>
                  </select>

                  <select
                    value={draft.fileType}
                    onChange={(e) =>
                      updateDraft(rec, { fileType: e.target.value as FileCategory })
                    }
                    className="m3-input lg:col-span-2 cursor-pointer"
                  >
                    {FILE_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>

                  <div className="flex items-center justify-end gap-1.5 lg:col-span-2">
                    <button
                      type="button"
                      onClick={() => handleConfirm(rec)}
                      className="m3-btn-filled m3-btn-sm"
                    >
                      归档
                    </button>
                    <button
                      type="button"
                      onClick={() => window.baydesk.deleteArchiveRecord(rec.id)}
                      aria-label="删除"
                      className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--m3-on-surface-muted)] transition-colors hover:bg-[var(--m3-urgent-bg)] hover:text-[var(--m3-urgent-ink)] cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" strokeWidth={1.8} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Drive-style File List */}
      <section className="flex-1">
        {historyList.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--m3-surface-subtle)] text-[var(--m3-on-surface-muted)]">
              <FolderOpen className="h-6 w-6" strokeWidth={1.6} />
            </div>
            <div className="mt-4 text-[16px] font-medium text-[var(--m3-on-surface)]">
              暂无文件
            </div>
          </div>
        ) : (
          <div className="space-y-1">
            <div className="grid grid-cols-12 items-center px-4 pb-2 text-[12px] font-medium text-[var(--m3-on-surface-muted)]">
              <span className="col-span-6">名称</span>
              <span className="col-span-3">课程与分类</span>
              <span className="col-span-3 text-right">状态与操作</span>
            </div>

            {historyList.map((rec) => {
              const archived = rec.status === "archived";
              const tone = getCourseTone(rec.course, courses);

              return (
                <div
                  key={rec.id}
                  className="group grid grid-cols-12 items-center gap-3 rounded-2xl px-4 py-3 transition-colors hover:bg-[var(--m3-surface-subtle)]"
                >
                  <div className="col-span-6 flex min-w-0 items-center gap-3">
                    <div
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                      style={{ backgroundColor: tone.bg, color: tone.ink }}
                    >
                      {renderFileGlyph(rec.fileType, rec.suggestedName)}
                    </div>
                    <span className="truncate text-[14px] font-medium text-[var(--m3-on-surface)]">
                      {rec.suggestedName}
                    </span>
                  </div>

                  <div className="col-span-3 flex min-w-0 items-center gap-1.5">
                    {rec.course && (
                      <span
                        className="truncate rounded-full px-2.5 py-1 text-[12px] font-medium"
                        style={{ backgroundColor: tone.bg, color: tone.ink }}
                      >
                        {rec.course}
                      </span>
                    )}
                    <span className="shrink-0 rounded-full bg-[var(--m3-surface-container)] px-2.5 py-1 text-[12px] text-[var(--m3-on-surface-variant)]">
                      {FILE_TYPE_LABELS[rec.fileType]}
                    </span>
                  </div>

                  <div className="col-span-3 flex items-center justify-end gap-1.5">
                    <span
                      className={`mr-1 rounded-full px-2.5 py-1 text-[12px] font-medium ${
                        archived
                          ? "bg-[var(--m3-success-bg)] text-[var(--m3-success-ink)]"
                          : "bg-[var(--m3-surface-container)] text-[var(--m3-on-surface-muted)]"
                      }`}
                    >
                      {archived ? "已归档" : "已撤销"}
                    </span>

                    {archived && rec.targetPath && (
                      <>
                        <button
                          type="button"
                          onClick={() => window.baydesk.revealInFolder(rec.targetPath!)}
                          title="打开所在目录"
                          aria-label="打开所在目录"
                          className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--m3-on-surface-variant)] transition-colors hover:bg-[var(--m3-surface-container)] cursor-pointer"
                        >
                          <FolderOpen className="h-4 w-4" strokeWidth={1.8} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUndo(rec.id)}
                          title="撤销归档"
                          aria-label="撤销归档"
                          className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--m3-on-surface-variant)] transition-colors hover:bg-[var(--m3-surface-container)] cursor-pointer"
                        >
                          <RotateCcw className="h-4 w-4" strokeWidth={1.8} />
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => window.baydesk.deleteArchiveRecord(rec.id)}
                      title="删除记录"
                      aria-label="删除记录"
                      className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--m3-on-surface-muted)] transition-colors hover:bg-[var(--m3-urgent-bg)] hover:text-[var(--m3-urgent-ink)] cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" strokeWidth={1.8} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Drag Drop Overlay */}
      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-[var(--m3-primary-soft)]/75">
          <div className="m3-dialog flex flex-col items-center rounded-[28px] px-12 py-10">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--m3-primary)] text-white dark:text-[#062e6f]">
              <FileUp className="h-6 w-6" strokeWidth={1.8} />
            </div>
            <div className="mt-4 text-[16px] font-medium text-[var(--m3-on-surface)]">
              松开归档文件
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
