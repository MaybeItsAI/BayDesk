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
import { getCourseTone } from "../lib/palette";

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
    return <FileArchive className="h-4 w-4" strokeWidth={1.85} />;
  }
  if (fileType === "Slides" || lower.endsWith(".pptx") || lower.endsWith(".ppt")) {
    return <Presentation className="h-4 w-4" strokeWidth={1.85} />;
  }
  return <FileText className="h-4 w-4" strokeWidth={1.85} />;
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
    const list: SelectOption[] = courses.map((c) => ({
      value: c,
      label: c,
      dotColor: getCourseTone(c, courses).ink,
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
      onToast(`已重新归档：${res.record?.suggestedName ?? draft.suggestedName}`, "success");
    } else {
      onToast(res.error ?? "重新归档失败", "warn");
    }
  }

  async function handleOpenFile(targetPath: string) {
    const res = await window.baydesk.openFile(targetPath);
    if (!res.ok) onToast(res.error ?? "打开文件失败", "warn");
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
      className="relative mx-auto flex min-h-full max-w-[1160px] flex-col px-6 py-5 lg:px-7 lg:py-6"
    >
      {/* Header */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-[var(--ink-primary)]">
          文件中心
        </h1>

        <button
          type="button"
          disabled={busy}
          onClick={handlePick}
          className="btn-primary btn-sm"
        >
          <FileUp className="h-3.5 w-3.5" strokeWidth={2} />
          <span>{busy ? "归档中…" : "导入文件"}</span>
        </button>
      </div>

      {/* Watched Inbox Queue */}
      {inboxItems.length > 0 && (
        <section className="mb-5 rounded-[12px] border border-[var(--accent)]/30 bg-[var(--accent-soft)]/45 p-4">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Inbox className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.9} />
              <h2 className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
                监听收件箱发现 {inboxItems.length} 个新学习文件
              </h2>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => ingestPaths(inboxItems.map((i) => i.filePath))}
                className="btn-primary !h-7 !px-2.5 !text-[12px]"
              >
                全部归档
              </button>
              <button
                type="button"
                onClick={() => window.baydesk.clearInboxItems()}
                className="btn-secondary !h-7 !px-2.5 !text-[12px]"
              >
                全部忽略
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            {inboxItems.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 rounded-[9px] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-3 py-2"
              >
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-[520] text-[var(--ink-primary)]">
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
                    className="btn-secondary !h-7 !px-2.5 !text-[11.5px]"
                  >
                    智能归档
                  </button>
                  <button
                    type="button"
                    onClick={() => window.baydesk.dismissInboxItem(item.id)}
                    aria-label="忽略"
                    className="flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={2} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Course Filter Tabs */}
      <div className="mb-5 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => onSelectCourse(null)}
          className={`h-8 rounded-[8px] border px-3 text-[12.5px] transition-colors cursor-pointer ${
            selectedCourse === null
              ? "border-transparent bg-[var(--sidebar-active-bg)] font-[550] text-[var(--sidebar-ink-active)]"
              : "border-[var(--border-subtle)] bg-[var(--surface-canvas)] font-[480] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)]"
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
              className={`inline-flex h-8 items-center gap-1.5 rounded-[8px] border px-3 text-[12.5px] transition-colors cursor-pointer ${
                active
                  ? "border-transparent font-[550]"
                  : "border-[var(--border-subtle)] bg-[var(--surface-canvas)] font-[480] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)]"
              }`}
              style={active ? { backgroundColor: tone.bg, color: tone.ink } : undefined}
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: tone.ink }}
              />
              <span>{course}</span>
              <span className="tabular-nums text-[11.5px] opacity-65">{count}</span>
            </button>
          );
        })}
      </div>

      {/* Pending Review Queue */}
      {pendingReviews.length > 0 && (
        <section className="mb-5 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-4">
          <div className="mb-3 flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-[var(--tone-amber-dot)]" />
            <h2 className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
              待确认归档
            </h2>
            <span className="tabular-nums rounded-[6px] border border-[var(--tone-amber-border)] bg-[var(--tone-amber-bg)] px-1.5 py-0.5 text-[11.5px] leading-none font-medium text-[var(--tone-amber-ink)]">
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
                  className="space-y-2 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-3 shadow-[var(--shadow-xs)]"
                >
                  <div className="grid grid-cols-1 items-center gap-2.5 lg:grid-cols-12">
                    <input
                      value={draft.suggestedName}
                      onChange={(e) =>
                        updateDraft(rec, { suggestedName: e.target.value })
                      }
                      className="ui-input !h-8.5 !text-[13px] lg:col-span-5"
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
                        className="btn-primary btn-sm"
                      >
                        归档
                      </button>
                      <button
                        type="button"
                        onClick={() => window.baydesk.deleteArchiveRecord(rec.id)}
                        aria-label="删除"
                        className="flex h-8 w-8 items-center justify-center rounded-[7px] text-[var(--ink-muted)] transition-colors hover:bg-[var(--tone-danger-bg)] hover:text-[var(--tone-danger-ink)] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.85} />
                      </button>
                    </div>
                  </div>

                  {(rec.validationWarnings.length > 0 || rec.snippetPreview) && (
                    <div className="space-y-1 pt-0.5 text-[11.5px]">
                      {rec.validationWarnings.map((w, i) => (
                        <div
                          key={i}
                          className="inline-flex items-center gap-1.5 rounded-[6px] bg-[var(--tone-amber-bg)] px-2 py-0.5 text-[var(--tone-amber-ink)] mr-1.5"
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
                            className="font-[500] text-[var(--accent-ink)] hover:underline cursor-pointer"
                          >
                            {snippetOpen ? "收起摘要" : "查看摘要"}
                          </button>
                          {snippetOpen && (
                            <div className="mt-1 max-h-24 overflow-y-auto rounded-[6px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-2 text-[11px] leading-relaxed text-[var(--ink-secondary)] whitespace-pre-wrap">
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

      {/* Structured File Table */}
      <section className="flex-1">
        {historyList.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-[12px] border border-dashed border-[var(--border-default)] bg-[var(--surface-subtle)]/50 py-16 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] text-[var(--ink-muted)] shadow-[var(--shadow-xs)]">
              <FolderOpen className="h-5 w-5" strokeWidth={1.7} />
            </div>
            <div className="mt-3 text-[14px] font-[520] text-[var(--ink-primary)]">
              暂无文件
            </div>
          </div>
        ) : (
          <div className="overflow-hidden rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] shadow-[var(--shadow-xs)]">
            <div className="grid grid-cols-12 items-center border-b border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-4 py-2 text-[12px] font-[520] text-[var(--ink-muted)]">
              <span className="col-span-6">名称</span>
              <span className="col-span-3">课程与分类</span>
              <span className="col-span-3 text-right">状态与操作</span>
            </div>

            <div className="divide-y divide-[var(--border-subtle)]">
              {historyList.map((rec) => {
                const archived = rec.status === "archived";
                const tone = getCourseTone(rec.course, courses);
                const isEditing = editingId === rec.id;

                if (isEditing) {
                  const draft = getDraft(rec);
                  return (
                    <div
                      key={rec.id}
                      className="grid grid-cols-1 items-center gap-2 bg-[var(--surface-subtle)]/60 px-4 py-2.5 lg:grid-cols-12"
                    >
                      <input
                        value={draft.suggestedName}
                        onChange={(e) =>
                          updateDraft(rec, { suggestedName: e.target.value })
                        }
                        className="ui-input !h-8 !text-[12.5px] lg:col-span-5"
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
                          title="保存并移动"
                          className="btn-primary !h-8 !px-2.5 !text-[12px]"
                        >
                          <Check className="h-3.5 w-3.5" strokeWidth={2.3} />
                          <span>保存</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          aria-label="取消"
                          className="flex h-8 w-8 items-center justify-center rounded-[7px] text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] cursor-pointer"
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
                    className="group grid grid-cols-12 items-center gap-3 px-4 py-[var(--row-py)] transition-colors hover:bg-[var(--surface-subtle)]/70"
                  >
                    <div className="col-span-6 flex min-w-0 items-center gap-3">
                      <div
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px]"
                        style={{ backgroundColor: tone.bg, color: tone.ink }}
                      >
                        {renderFileGlyph(rec.fileType, rec.suggestedName)}
                      </div>
                      {archived && rec.targetPath ? (
                        <button
                          type="button"
                          onClick={() => handleOpenFile(rec.targetPath!)}
                          title="点击打开文件"
                          className="min-w-0 truncate text-left text-[13.5px] font-[500] text-[var(--ink-primary)] hover:text-[var(--accent)] hover:underline cursor-pointer"
                        >
                          {rec.suggestedName}
                        </button>
                      ) : (
                        <span className="truncate text-[13.5px] font-[500] text-[var(--ink-primary)]">
                          {rec.suggestedName}
                        </span>
                      )}
                    </div>

                    <div className="col-span-3 flex min-w-0 items-center gap-1.5">
                      {rec.course && (
                        <span
                          className="truncate rounded-[6px] px-2 py-0.5 text-[11.5px] font-[500]"
                          style={{ backgroundColor: tone.bg, color: tone.ink }}
                        >
                          {rec.course}
                        </span>
                      )}
                      <span className="shrink-0 rounded-[6px] bg-[var(--surface-muted)] px-2 py-0.5 text-[11.5px] text-[var(--ink-secondary)]">
                        {FILE_TYPE_LABELS[rec.fileType]}
                      </span>
                    </div>

                    <div className="col-span-3 flex items-center justify-end gap-1">
                      <span
                        className={`mr-1 rounded-[6px] px-2 py-0.5 text-[11.5px] font-[500] ${
                          archived
                            ? "bg-[var(--tone-success-bg)] text-[var(--tone-success-ink)]"
                            : "bg-[var(--surface-muted)] text-[var(--ink-muted)]"
                        }`}
                      >
                        {archived ? "已归档" : "已撤销"}
                      </span>

                      {archived && rec.targetPath && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleOpenFile(rec.targetPath!)}
                            title="直接打开文件"
                            aria-label="直接打开文件"
                            className="flex h-7 w-7 items-center justify-center rounded-[7px] text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                          >
                            <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.85} />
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
                            title="重新分类或重命名"
                            aria-label="重新分类或重命名"
                            className="flex h-7 w-7 items-center justify-center rounded-[7px] text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                          >
                            <Pencil className="h-3.5 w-3.5" strokeWidth={1.85} />
                          </button>
                          <button
                            type="button"
                            onClick={() => window.baydesk.revealInFolder(rec.targetPath!)}
                            title="打开所在目录"
                            aria-label="打开所在目录"
                            className="flex h-7 w-7 items-center justify-center rounded-[7px] text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                          >
                            <FolderOpen className="h-3.5 w-3.5" strokeWidth={1.85} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUndo(rec.id)}
                            title="撤销归档"
                            aria-label="撤销归档"
                            className="flex h-7 w-7 items-center justify-center rounded-[7px] text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                          >
                            <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.85} />
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => window.baydesk.deleteArchiveRecord(rec.id)}
                        title="删除记录"
                        aria-label="删除记录"
                        className="flex h-7 w-7 items-center justify-center rounded-[7px] text-[var(--ink-faint)] transition-colors hover:bg-[var(--tone-danger-bg)] hover:text-[var(--tone-danger-ink)] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.85} />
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
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-slate-950/20 backdrop-blur-[2px]">
          <div className="ui-dialog flex flex-col items-center rounded-[14px] px-10 py-8">
            <div className="flex h-12 w-12 items-center justify-center rounded-[10px] bg-[var(--accent-soft)] text-[var(--accent)]">
              <FileUp className="h-6 w-6" strokeWidth={1.9} />
            </div>
            <div className="mt-3 text-[15px] font-semibold text-[var(--ink-primary)]">
              松开归档文件
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
