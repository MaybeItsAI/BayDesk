import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  ExternalLink,
  FileArchive,
  FileText,
  FileUp,
  FolderOpen,
  Inbox,
  Pencil,
  Presentation,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import type {
  ArchiveRecord,
  FileCategory,
  InboxCandidate,
} from "../../../shared/types";
import { SelectPopover, type SelectOption } from "../components/SelectPopover";
import { summarizeFileIngestResults } from "../lib/noticeComposer";
import { getTonalSurface } from "../lib/palette";

interface FilesViewProps {
  archives: ArchiveRecord[];
  inboxItems: InboxCandidate[];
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

const FILE_TYPE_OPTIONS: SelectOption[] = [
  { value: "Slides", label: "课件" },
  { value: "Assignment", label: "作业" },
  { value: "Ref", label: "资料" },
];

function renderFileGlyph(fileType: FileCategory, filename: string) {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".zip") || lower.endsWith(".rar") || lower.endsWith(".7z")) {
    return <FileArchive className="h-4 w-4" strokeWidth={1.9} />;
  }
  if (fileType === "Slides" || lower.endsWith(".pptx") || lower.endsWith(".ppt")) {
    return <Presentation className="h-4 w-4" strokeWidth={1.9} />;
  }
  return <FileText className="h-4 w-4" strokeWidth={1.9} />;
}

export const FilesView: React.FC<FilesViewProps> = ({
  archives,
  inboxItems,
  courses,
  selectedCourse,
  searchQuery,
  onSelectCourse,
  onToast,
}) => {
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [expandedSnippets, setExpandedSnippets] = useState<Record<string, boolean>>({});
  const [drafts, setDrafts] = useState<
    Record<string, { course: string; fileType: FileCategory; suggestedName: string }>
  >({});

  const q = searchQuery.trim().toLowerCase();

  const courseSelectOptions = useMemo<SelectOption[]>(() => {
    const list: SelectOption[] = courses.map((c, i) => ({
      value: c,
      label: c,
      dotColor: getTonalSurface(c, courses, i).bar,
    }));
    list.push({ value: "未分类课程", label: "未分类课程" });
    return list;
  }, [courses]);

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

  function notifyIngestResults(
    results: Awaited<ReturnType<typeof window.baydesk.ingestFiles>>
  ) {
    const { archivedCount, reviewCount, firstError } =
      summarizeFileIngestResults(results);
    if (archivedCount > 0) onToast(`已归档 ${archivedCount} 个文件`, "success");
    if (reviewCount > 0) onToast(`${reviewCount} 个待确认`, "warn");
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

  async function handlePick() {
    setBusy(true);
    try {
      const results = await window.baydesk.pickAndIngestFiles();
      if (results.length === 0) return;
      notifyIngestResults(results);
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
    if (res.ok)
      onToast(`已归档：${res.record?.suggestedName ?? draft.suggestedName}`, "success");
    else onToast(res.error ?? "归档失败", "warn");
  }

  async function handleRearchive(rec: ArchiveRecord) {
    const draft = getDraft(rec);
    const res = await window.baydesk.rearchiveFile({
      id: rec.id,
      course: draft.course,
      fileType: draft.fileType,
      suggestedName: draft.suggestedName,
    });
    if (res.ok) {
      setEditingId(null);
      onToast(`已更新：${res.record?.suggestedName ?? draft.suggestedName}`, "success");
    } else {
      onToast(res.error ?? "更新失败", "warn");
    }
  }

  async function handleOpenFile(targetPath: string) {
    const res = await window.baydesk.openFile(targetPath);
    if (!res.ok) onToast(res.error ?? "打开失败", "warn");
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
      className="relative mx-auto flex min-h-full max-w-[1180px] flex-col gap-5 px-6 pt-2 pb-8 lg:px-7"
    >
      {/* Clean Filter Pill Bar + Import Button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onSelectCourse(null)}
            className={`apple-press h-8.5 rounded-full px-3.5 text-[12.5px] transition-colors cursor-pointer ${
              selectedCourse === null
                ? "bg-[var(--surface-primary-container)] font-semibold text-[var(--surface-primary-on-container)]"
                : "bg-[var(--surface-card)] border border-[var(--widget-edge)] font-medium text-[var(--ink-secondary)] shadow-[var(--shadow-pill)] hover:text-[var(--ink-primary)]"
            }`}
          >
            全部
          </button>

          {courses.map((course, idx) => {
            const active = selectedCourse === course;
            const tonal = getTonalSurface(course, courses, idx);
            const count = courseCounts.get(course) ?? 0;

            return (
              <button
                key={course}
                type="button"
                onClick={() => onSelectCourse(active ? null : course)}
                className={`apple-press inline-flex h-8.5 items-center gap-1.5 rounded-full px-3.5 text-[12.5px] transition-colors cursor-pointer ${
                  active
                    ? "font-semibold"
                    : "border border-[var(--widget-edge)] bg-[var(--surface-card)] font-medium text-[var(--ink-secondary)] shadow-[var(--shadow-pill)] hover:text-[var(--ink-primary)]"
                }`}
                style={active ? { backgroundColor: tonal.bg, color: tonal.ink } : undefined}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: tonal.bar }}
                />
                <span>{course}</span>
                <span className="tabular-nums text-[11px] opacity-65">{count}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={handlePick}
          className="btn-primary btn-sm apple-press shrink-0"
        >
          <FileUp className="h-3.5 w-3.5" strokeWidth={2.1} />
          <span>{busy ? "归档中…" : "导入文件"}</span>
        </button>
      </div>

      {/* Watched Inbox Queue */}
      {inboxItems.length > 0 && (
        <section
          style={{
            backgroundColor: "var(--surface-primary-container)",
            color: "var(--surface-primary-on-container)",
          }}
          className="native-widget-tonal p-5"
        >
          <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/65 dark:bg-black/25">
                <Inbox className="h-4 w-4" strokeWidth={2} />
              </span>
              <h2 className="text-[15px] font-semibold">收件箱</h2>
              <span className="tabular-nums rounded-full bg-white/65 px-2.5 py-0.5 text-[11.5px] font-semibold dark:bg-black/25">
                {inboxItems.length}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => ingestPaths(inboxItems.map((i) => i.filePath))}
                className="btn-primary apple-press !h-8 !px-3.5 !text-[12px]"
              >
                全部归档
              </button>
              <button
                type="button"
                onClick={() => window.baydesk.clearInboxItems()}
                className="apple-press h-8 cursor-pointer rounded-full bg-white/65 px-3 text-[12px] font-medium text-current hover:bg-white/85 dark:bg-black/25 dark:hover:bg-black/40"
              >
                忽略
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {inboxItems.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 rounded-[16px] bg-[var(--surface-card)]/90 px-3.5 py-2.5 text-[var(--ink-primary)]"
              >
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-[540]">
                    {item.fileName}
                  </div>
                  <div className="truncate text-[11px] text-[var(--ink-muted)]">
                    {item.filePath}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => ingestPaths([item.filePath])}
                    className="btn-secondary apple-press !h-7.5 !px-3 !text-[11.5px]"
                  >
                    归档
                  </button>
                  <button
                    type="button"
                    onClick={() => window.baydesk.dismissInboxItem(item.id)}
                    aria-label="忽略"
                    className="apple-press flex h-7.5 w-7.5 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-tonal)] hover:text-[var(--ink-primary)] cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={2} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Pending Review Queue */}
      {pendingReviews.length > 0 && (
        <section className="native-widget p-5">
          <div className="mb-3.5 flex items-center gap-2.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--tone-amber-dot)]" />
            <h2 className="text-[15px] font-semibold text-[var(--ink-primary)]">
              待确认
            </h2>
            <span className="tabular-nums rounded-full bg-[var(--tone-amber-bg)] px-2.5 py-0.5 text-[11.5px] font-semibold text-[var(--tone-amber-ink)]">
              {pendingReviews.length}
            </span>
          </div>

          <div className="space-y-2.5">
            {pendingReviews.map((rec) => {
              const draft = getDraft(rec);
              const snippetOpen = Boolean(expandedSnippets[rec.id]);
              return (
                <div
                  key={rec.id}
                  className="space-y-2.5 rounded-[18px] bg-[var(--surface-tonal)]/75 p-3.5"
                >
                  <div className="grid grid-cols-1 items-center gap-2.5 lg:grid-cols-12">
                    <input
                      value={draft.suggestedName}
                      onChange={(e) =>
                        updateDraft(rec, { suggestedName: e.target.value })
                      }
                      className="ui-input !h-9 !rounded-[12px] !text-[13px] lg:col-span-5"
                    />

                    <SelectPopover
                      ariaLabel="选择归档课程"
                      value={draft.course}
                      options={courseSelectOptions}
                      onChange={(next) => updateDraft(rec, { course: next })}
                      className="lg:col-span-3"
                    />

                    <SelectPopover
                      ariaLabel="选择文件分类"
                      value={draft.fileType}
                      options={FILE_TYPE_OPTIONS}
                      onChange={(next) =>
                        updateDraft(rec, { fileType: next as FileCategory })
                      }
                      className="lg:col-span-2"
                    />

                    <div className="flex items-center justify-end gap-1.5 lg:col-span-2">
                      <button
                        type="button"
                        onClick={() => handleConfirm(rec)}
                        className="btn-primary btn-sm apple-press"
                      >
                        归档
                      </button>
                      <button
                        type="button"
                        onClick={() => window.baydesk.deleteArchiveRecord(rec.id)}
                        aria-label="删除"
                        className="apple-press flex h-8 w-8 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--tone-danger-bg)] hover:text-[var(--tone-danger-ink)] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.85} />
                      </button>
                    </div>
                  </div>

                  {(rec.validationWarnings.length > 0 || rec.snippetPreview) && (
                    <div className="space-y-1.5 pt-0.5 text-[11.5px]">
                      {rec.validationWarnings.map((w, i) => (
                        <div
                          key={i}
                          className="mr-1.5 inline-flex items-center gap-1.5 rounded-full bg-[var(--tone-amber-bg)] px-2.5 py-0.5 text-[var(--tone-amber-ink)]"
                        >
                          <AlertTriangle className="h-3 w-3 shrink-0" strokeWidth={2} />
                          <span>{w}</span>
                        </div>
                      ))}
                      {rec.snippetPreview && (
                        <div>
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedSnippets((p) => ({
                                ...p,
                                [rec.id]: !p[rec.id],
                              }))
                            }
                            className="font-medium text-[var(--accent-ink)] hover:underline cursor-pointer"
                          >
                            {snippetOpen ? "收起摘要" : "摘要"}
                          </button>
                          {snippetOpen && (
                            <div className="mt-1.5 max-h-24 overflow-y-auto rounded-[12px] bg-[var(--surface-card)] p-2.5 text-[11.5px] leading-relaxed text-[var(--ink-secondary)] whitespace-pre-wrap">
                              {rec.snippetPreview}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Clean Native File List */}
      <section className="flex-1">
        {historyList.length === 0 ? (
          <div className="native-widget flex flex-col items-center justify-center py-20 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--surface-tonal)] text-[var(--ink-muted)]">
              <FolderOpen className="h-5 w-5" strokeWidth={1.8} />
            </div>
            <div className="mt-3 text-[14.5px] font-semibold text-[var(--ink-primary)]">
              暂无文件
            </div>
          </div>
        ) : (
          <div className="native-widget p-3">
            <div className="space-y-1">
              {historyList.map((rec) => {
                const archived = rec.status === "archived";
                const tonal = getTonalSurface(rec.course, courses);
                const isEditing = editingId === rec.id;

                if (isEditing) {
                  const draft = getDraft(rec);
                  return (
                    <div
                      key={rec.id}
                      className="grid grid-cols-1 items-center gap-2 rounded-[16px] bg-[var(--surface-tonal)] p-3 lg:grid-cols-12"
                    >
                      <input
                        value={draft.suggestedName}
                        onChange={(e) =>
                          updateDraft(rec, { suggestedName: e.target.value })
                        }
                        className="ui-input !h-8.5 !rounded-[12px] !text-[12.5px] lg:col-span-5"
                      />
                      <SelectPopover
                        compact
                        ariaLabel="修改课程"
                        value={draft.course}
                        options={courseSelectOptions}
                        onChange={(next) => updateDraft(rec, { course: next })}
                        className="lg:col-span-3"
                      />
                      <SelectPopover
                        compact
                        ariaLabel="修改分类"
                        value={draft.fileType}
                        options={FILE_TYPE_OPTIONS}
                        onChange={(next) =>
                          updateDraft(rec, { fileType: next as FileCategory })
                        }
                        className="lg:col-span-2"
                      />
                      <div className="flex items-center justify-end gap-1 lg:col-span-2">
                        <button
                          type="button"
                          onClick={() => handleRearchive(rec)}
                          title="保存"
                          className="btn-primary apple-press !h-8 !px-3 !text-[12px]"
                        >
                          <Check className="h-3.5 w-3.5" strokeWidth={2.3} />
                          <span>保存</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          aria-label="取消"
                          className="apple-press flex h-8 w-8 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-card)] cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" strokeWidth={2} />
                        </button>
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={rec.id}
                    onDoubleClick={() => {
                      if (archived && rec.targetPath) handleOpenFile(rec.targetPath);
                    }}
                    className="group grid grid-cols-12 items-center gap-3 rounded-[16px] px-3.5 py-2.5 transition-colors hover:bg-[var(--surface-tonal)]/75"
                  >
                    <div className="col-span-6 flex min-w-0 items-center gap-3">
                      <div
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px]"
                        style={{ backgroundColor: tonal.bg, color: tonal.ink }}
                      >
                        {renderFileGlyph(rec.fileType, rec.suggestedName)}
                      </div>
                      {archived && rec.targetPath ? (
                        <button
                          type="button"
                          onClick={() => handleOpenFile(rec.targetPath!)}
                          title="打开文件"
                          className="min-w-0 truncate text-left text-[13.5px] font-[540] text-[var(--ink-primary)] hover:text-[var(--accent)] cursor-pointer"
                        >
                          {rec.suggestedName}
                        </button>
                      ) : (
                        <span className="truncate text-[13.5px] font-[520] text-[var(--ink-muted)]">
                          {rec.suggestedName}
                        </span>
                      )}
                    </div>

                    <div className="col-span-3 flex min-w-0 items-center gap-1.5">
                      {rec.course && (
                        <span
                          className="truncate rounded-full px-2.5 py-0.5 text-[11.5px] font-medium"
                          style={{ backgroundColor: tonal.bg, color: tonal.ink }}
                        >
                          {rec.course}
                        </span>
                      )}
                      <span className="shrink-0 rounded-full bg-[var(--surface-tonal)] px-2.5 py-0.5 text-[11.5px] text-[var(--ink-secondary)]">
                        {FILE_TYPE_LABELS[rec.fileType]}
                      </span>
                    </div>

                    <div className="col-span-3 flex items-center justify-end gap-1">
                      <span
                        className={`mr-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                          archived
                            ? "bg-[var(--tone-success-bg)] text-[var(--tone-success-ink)]"
                            : "bg-[var(--surface-tonal)] text-[var(--ink-muted)]"
                        }`}
                      >
                        {archived ? "已归档" : "已撤销"}
                      </span>

                      {archived && rec.targetPath && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleOpenFile(rec.targetPath!)}
                            title="打开"
                            aria-label="打开"
                            className="apple-press flex h-7.5 w-7.5 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-card)] hover:text-[var(--ink-primary)] cursor-pointer"
                          >
                            <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.9} />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDrafts((prev) => ({
                                ...prev,
                                [rec.id]: getDraft(rec),
                              }));
                              setEditingId(rec.id);
                            }}
                            title="重命名"
                            aria-label="重命名"
                            className="apple-press flex h-7.5 w-7.5 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-card)] hover:text-[var(--ink-primary)] cursor-pointer"
                          >
                            <Pencil className="h-3.5 w-3.5" strokeWidth={1.9} />
                          </button>
                          <button
                            type="button"
                            onClick={() => window.baydesk.revealInFolder(rec.targetPath!)}
                            title="所在目录"
                            aria-label="所在目录"
                            className="apple-press flex h-7.5 w-7.5 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-card)] hover:text-[var(--ink-primary)] cursor-pointer"
                          >
                            <FolderOpen className="h-3.5 w-3.5" strokeWidth={1.9} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUndo(rec.id)}
                            title="撤销归档"
                            aria-label="撤销归档"
                            className="apple-press flex h-7.5 w-7.5 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-card)] hover:text-[var(--ink-primary)] cursor-pointer"
                          >
                            <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.9} />
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => window.baydesk.deleteArchiveRecord(rec.id)}
                        title="删除"
                        aria-label="删除"
                        className="apple-press flex h-7.5 w-7.5 items-center justify-center rounded-full text-[var(--ink-faint)] hover:bg-[var(--tone-danger-bg)] hover:text-[var(--tone-danger-ink)] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.9} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Drag Drop Overlay */}
      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-slate-950/20 backdrop-blur-[3px]">
          <div className="ui-sheet-dialog flex flex-col items-center rounded-[28px] px-10 py-8" data-visible="true">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)]">
              <FileUp className="h-6 w-6" strokeWidth={1.9} />
            </div>
            <div className="mt-3 text-[15px] font-semibold text-[var(--ink-primary)]">
              松开归档
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
