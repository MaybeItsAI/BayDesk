import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  Compass,
  FileText,
  FolderUp,
  Loader2,
  Pause,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Wand2,
} from "lucide-react";
import { isHomeworkTask } from "../../../../shared/courseFilter";
import { getEventLifecycle, isTaskMarkedInProgress } from "../../../../shared/eventModel";
import type {
  ArchiveRecord,
  CommitNoticeDecision,
  InboxCandidate,
  NoticeCandidate,
  ScratchpadNote,
  TaskItem,
} from "../../../../shared/types";
import {
  classifyNoticeIngestResult,
  summarizeFileIngestResults,
} from "../../lib/noticeComposer";
import { getTonalSurface } from "../../lib/palette";
import { NoticeCandidatesPanel } from "../NoticeCandidatesPanel";
import { CandidatesDialog } from "./HeroWidget";
import { WidgetHeader, WidgetIconButton } from "./WidgetChrome";

type WorkspaceMode = "homework" | "plan" | "files";

interface WorkspacePanelProps {
  tasks: TaskItem[];
  archives: ArchiveRecord[];
  inboxItems: InboxCandidate[];
  notes: ScratchpadNote[];
  courses: string[];
  selectedCourse: string | null;
  nowMs: number;
  hasApiKey: boolean;
  onOpenApiSettings: () => void;
  onSelectTask: (taskId: string) => void;
  onToggleInProgress: (task: TaskItem, nextInProgress: boolean) => void;
  onOpenFilesView: () => void;
  onToast: (msg: string, tone?: "success" | "warn" | "error") => void;
}

const TABS: ReadonlyArray<{ key: WorkspaceMode; label: string }> = [
  { key: "homework", label: "做作业" },
  { key: "plan", label: "写计划" },
  { key: "files", label: "文件" },
];

export const WorkspacePanel: React.FC<WorkspacePanelProps> = ({
  tasks,
  archives,
  inboxItems,
  notes,
  courses,
  selectedCourse,
  nowMs,
  hasApiKey,
  onOpenApiSettings,
  onSelectTask,
  onToggleInProgress,
  onOpenFilesView,
  onToast,
}) => {
  const [mode, setMode] = useState<WorkspaceMode>("homework");

  /* -------------------- Mode 1: 做作业 -------------------- */
  const homeworkTasks = useMemo(
    () =>
      tasks.filter(
        (t) => t.status !== "completed" && t.status !== "needs_review" && isHomeworkTask(t)
      ),
    [tasks]
  );
  const [pickedHwId, setPickedHwId] = useState<string | null>(null);
  const activeHomework = useMemo(
    () => homeworkTasks.find((t) => t.id === pickedHwId) ?? homeworkTasks[0] ?? null,
    [homeworkTasks, pickedHwId]
  );

  /* -------------------- Mode 2: 写计划 -------------------- */
  const [activeNoteId, setActiveNoteId] = useState<string | null>(
    () => notes[0]?.id ?? null
  );
  const activeNote = useMemo(
    () => notes.find((n) => n.id === activeNoteId) ?? null,
    [notes, activeNoteId]
  );
  const [noteContent, setNoteContent] = useState(() => activeNote?.content ?? "");
  const [noteDirty, setNoteDirty] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [candidates, setCandidates] = useState<NoticeCandidate[] | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (noteDirty) return;
    if (activeNote) {
      setNoteContent(activeNote.content);
    } else if (notes.length > 0 && activeNoteId !== "__new__") {
      setActiveNoteId(notes[0].id);
      setNoteContent(notes[0].content);
    }
  }, [activeNote, activeNoteId, notes, noteDirty]);

  useEffect(
    () => () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    },
    []
  );

  async function saveNoteNow(nextText: string, noteId: string | null) {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (!nextText.trim()) {
      setNoteDirty(false);
      return;
    }
    const saved = await window.baydesk.upsertNote({
      id: noteId && noteId !== "__new__" ? noteId : undefined,
      content: nextText,
      course: activeNote?.course ?? selectedCourse ?? null,
      pinned: activeNote?.pinned ?? false,
    });
    setActiveNoteId(saved.id);
    setNoteDirty(false);
  }

  function handleNoteChange(nextText: string) {
    setNoteContent(nextText);
    setNoteDirty(true);
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    const idSnap = activeNoteId;
    saveTimerRef.current = setTimeout(() => {
      void saveNoteNow(nextText, idSnap);
    }, 650);
  }

  async function handleExtractPlan() {
    if (!noteContent.trim()) return;
    if (!hasApiKey) {
      onOpenApiSettings();
      return;
    }
    if (noteDirty) await saveNoteNow(noteContent, activeNoteId);
    setExtracting(true);
    try {
      const res = await window.baydesk.analyzeNotice(
        noteContent.trim(),
        undefined,
        "计划"
      );
      const out = classifyNoticeIngestResult(res, "modal");
      if (out.kind === "confirm" && out.candidates) {
        setCandidates(out.candidates);
      } else {
        onToast(
          out.message,
          out.tone === "err" ? "error" : out.tone === "warn" ? "warn" : "success"
        );
      }
    } finally {
      setExtracting(false);
    }
  }

  async function handleConfirmCandidates(decisions: CommitNoticeDecision[]) {
    const res = await window.baydesk.commitNoticeBatch(decisions);
    setCandidates(null);
    if (res.createdCount + res.updatedCount > 0) {
      onToast(`已入库 ${res.createdCount + res.updatedCount} 条`, "success");
    }
  }

  /* -------------------- Mode 3: 文件 -------------------- */
  const [draggingFile, setDraggingFile] = useState(false);
  const [fileBusy, setFileBusy] = useState(false);

  const recentArchives = useMemo(
    () =>
      archives
        .filter((a) => {
          if (a.status !== "archived") return false;
          if (selectedCourse && a.course !== selectedCourse) return false;
          return true;
        })
        .slice(0, 10),
    [archives, selectedCourse]
  );

  async function ingestPaths(paths: string[]) {
    const valid = paths.filter(Boolean);
    if (valid.length === 0 || fileBusy) return;
    setFileBusy(true);
    try {
      const results = await window.baydesk.ingestFiles(valid);
      const { archivedCount, reviewCount, firstError } =
        summarizeFileIngestResults(results);
      if (archivedCount > 0) onToast(`已归档 ${archivedCount} 个`, "success");
      if (reviewCount > 0) onToast(`${reviewCount} 个待确认`, "warn");
      if (firstError) onToast(firstError, "error");
    } finally {
      setFileBusy(false);
    }
  }

  async function handlePickFiles() {
    if (fileBusy) return;
    setFileBusy(true);
    try {
      const results = await window.baydesk.pickAndIngestFiles();
      if (results.length > 0) {
        const { archivedCount, reviewCount, firstError } =
          summarizeFileIngestResults(results);
        if (archivedCount > 0) onToast(`已归档 ${archivedCount} 个`, "success");
        if (reviewCount > 0) onToast(`${reviewCount} 个待确认`, "warn");
        if (firstError) onToast(firstError, "error");
      }
    } finally {
      setFileBusy(false);
    }
  }

  async function handleFileDrop(e: React.DragEvent) {
    e.preventDefault();
    setDraggingFile(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length === 0) return;
    const paths = files.map((f) => window.baydesk.getPathForFile(f)).filter(Boolean);
    await ingestPaths(paths);
  }

  const activeIdx = Math.max(
    0,
    TABS.findIndex((t) => t.key === mode)
  );

  return (
    <div
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setMode("files");
          setDraggingFile(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setDraggingFile(false);
        }
      }}
      onDrop={handleFileDrop}
      className={`native-widget flex h-full min-h-0 flex-col p-4 ${
        draggingFile ? "ring-2 ring-[var(--accent)]" : ""
      }`}
    >
      <WidgetHeader
        icon={<Compass className="h-3.5 w-3.5" strokeWidth={2.1} />}
        title="工作区"
        className="mb-3"
        actions={
          <div data-widget-control="true" className="ui-segmented relative grid grid-cols-3">
            <span
              aria-hidden="true"
              style={{
                transform: `translate3d(${activeIdx * 100}%, 0, 0)`,
                transition: "transform 260ms var(--ease-apple-out)",
              }}
              className="pointer-events-none absolute top-[3px] bottom-[3px] left-[3px] w-[calc((100%-6px)/3)] rounded-full bg-[var(--surface-card)] shadow-[var(--shadow-xs)] will-change-transform"
            />
            {TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setMode(t.key)}
                className={`relative z-10 h-[24px] min-w-[52px] rounded-full px-2.5 text-[11.5px] font-medium transition-colors cursor-pointer ${
                  mode === t.key
                    ? "text-[var(--ink-primary)]"
                    : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        }
      />

      <div data-no-drag="true" className="flex min-h-0 flex-1 flex-col">
        {mode === "homework" && (
          <div className="flex min-h-0 flex-1 flex-col gap-2.5">
            <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5">
              {homeworkTasks.length === 0 ? (
                <div className="flex h-full items-center justify-center rounded-[14px] bg-[var(--surface-subtle)] text-[12px] text-[var(--ink-faint)]">
                  暂无作业
                </div>
              ) : (
                homeworkTasks.map((hw) => {
                  const picked = activeHomework?.id === hw.id;
                  const lc = getEventLifecycle(hw, nowMs);
                  const tonal = hw.courseOrOrg
                    ? getTonalSurface(hw.courseOrOrg, courses)
                    : null;
                  const inProg = isTaskMarkedInProgress(hw);

                      return (
                    <div
                      key={hw.id}
                      onClick={() => setPickedHwId(hw.id)}
                      className={`group flex items-center justify-between gap-2 rounded-[12px] border px-3 py-2 transition-colors cursor-pointer ${
                        picked
                          ? "border-[var(--accent)]/40 bg-[var(--accent-soft)]/45"
                          : "border-transparent bg-[var(--surface-subtle)] hover:bg-[var(--surface-tonal)]"
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        {tonal && (
                          <span
                            style={{ backgroundColor: tonal.bar }}
                            className="h-2 w-2 shrink-0 rounded-full"
                          />
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectTask(hw.id);
                          }}
                          className="min-w-0 flex-1 truncate text-left text-[12.5px] font-medium text-[var(--ink-primary)] hover:underline cursor-pointer"
                        >
                          {hw.title}
                        </button>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <span
                          className={`tabular-nums text-[11px] font-medium ${
                            lc.stage === "overdue"
                              ? "text-[var(--tone-danger-ink)]"
                              : "text-[var(--ink-muted)]"
                          }`}
                        >
                          {lc.timeLabel}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleInProgress(hw, !inProg);
                          }}
                          aria-label={inProg ? "暂停" : "开始"}
                          title={inProg ? "暂停" : "开始"}
                          className={`apple-press h-6 w-6 items-center justify-center rounded-full cursor-pointer ${
                            inProg
                              ? "flex bg-[var(--accent)] text-white"
                              : "hidden bg-[var(--surface-card)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white group-hover:flex"
                          }`}
                        >
                          {inProg ? (
                            <Pause className="h-2.5 w-2.5" strokeWidth={2.5} />
                          ) : (
                            <Play className="h-2.5 w-2.5 fill-current" />
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Minimal Automated Workflow Placeholder */}
            <div className="flex shrink-0 items-center justify-between rounded-[13px] border border-dashed border-[var(--border-default)] bg-[var(--surface-subtle)] px-3.5 py-2.5">
              <div className="flex items-center gap-2 text-[12.5px] font-medium text-[var(--ink-secondary)]">
                <Wand2 className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={2} />
                <span>自动工作流</span>
              </div>
              <span className="rounded-full bg-[var(--surface-card)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--ink-faint)]">
                待定
              </span>
            </div>
          </div>
        )}

        {mode === "plan" && (
          <div
            style={{
              backgroundColor: "var(--surface-note-bg)",
              color: "var(--surface-note-ink)",
            }}
            className="flex min-h-0 flex-1 flex-col rounded-[14px] border border-[var(--widget-tonal-edge)] p-3"
          >
            <div className="mb-2 flex shrink-0 items-center justify-between gap-1.5">
              <div className="flex min-w-0 items-center gap-1 overflow-x-auto">
                {notes.slice(0, 4).map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      setActiveNoteId(n.id);
                      setNoteContent(n.content);
                      setNoteDirty(false);
                    }}
                    style={{
                      backgroundColor:
                        n.id === activeNoteId
                          ? "var(--surface-note-tonal)"
                          : "transparent",
                    }}
                    className={`max-w-[90px] shrink-0 truncate rounded-full px-2.5 py-0.5 text-[11px] font-medium cursor-pointer ${
                      n.id === activeNoteId ? "opacity-100" : "opacity-55 hover:opacity-85"
                    }`}
                  >
                    {n.title || "计划"}
                  </button>
                ))}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {noteContent.trim().length > 0 && (
                  <button
                    type="button"
                    disabled={extracting}
                    onClick={() => void handleExtractPlan()}
                    title="AI 提取日程"
                    className="apple-press inline-flex h-6.5 items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2 text-[11px] font-semibold text-[var(--accent-ink)] cursor-pointer"
                  >
                    {extracting ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Sparkles className="h-3 w-3" />
                    )}
                    <span>提取</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setActiveNoteId("__new__");
                    setNoteContent("");
                    setNoteDirty(false);
                  }}
                  aria-label="新建"
                  className="flex h-6.5 w-6.5 items-center justify-center rounded-full opacity-75 hover:bg-black/6 hover:opacity-100 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
                </button>
                {activeNote && (
                  <button
                    type="button"
                    onClick={async () => {
                      await window.baydesk.deleteNote(activeNote.id);
                      setActiveNoteId("__new__");
                      setNoteContent("");
                    }}
                    aria-label="删除"
                    className="flex h-6.5 w-6.5 items-center justify-center rounded-full opacity-55 hover:bg-[var(--tone-danger-bg)] hover:text-[var(--tone-danger-ink)] hover:opacity-100 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.9} />
                  </button>
                )}
              </div>
            </div>

            <textarea
              value={noteContent}
              onChange={(e) => handleNoteChange(e.target.value)}
              onBlur={() => {
                if (noteDirty) void saveNoteNow(noteContent, activeNoteId);
              }}
              placeholder="写计划…"
              style={{ color: "var(--surface-note-ink)" }}
              className="min-h-0 flex-1 resize-none bg-transparent text-[13px] leading-relaxed placeholder:opacity-45 focus:outline-none"
            />
          </div>
        )}

        {mode === "files" && (
          <div className="flex min-h-0 flex-1 flex-col gap-1.5">
            <div className="flex shrink-0 items-center justify-end gap-1">
              <WidgetIconButton label="导入" disabled={fileBusy} onClick={() => void handlePickFiles()}>
                <Plus className="h-4 w-4" strokeWidth={2.1} />
              </WidgetIconButton>
              <WidgetIconButton label="文件中心" onClick={onOpenFilesView}>
                <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2} />
              </WidgetIconButton>
            </div>

            <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5">
              {inboxItems.slice(0, 2).map((cand) => (
                <div
                  key={cand.id}
                  className="flex items-center justify-between gap-2 rounded-[11px] bg-[var(--accent-soft)]/55 px-2.5 py-1.5"
                >
                  <span className="truncate text-[12px] font-medium text-[var(--accent-ink)]">
                    {cand.fileName}
                  </span>
                  <button
                    type="button"
                    disabled={fileBusy}
                    onClick={() => void ingestPaths([cand.filePath])}
                    className="shrink-0 text-[11px] font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    归档
                  </button>
                </div>
              ))}

              {recentArchives.length === 0 && inboxItems.length === 0 ? (
                <button
                  type="button"
                  onClick={() => void handlePickFiles()}
                  className="tonal-tile flex h-full min-h-[120px] w-full flex-col items-center justify-center gap-1.5 text-[var(--ink-muted)] cursor-pointer"
                >
                  <FolderUp className="h-4.5 w-4.5" strokeWidth={1.85} />
                  <span className="text-[12px] font-medium">
                    {fileBusy ? "归档中…" : "拖入文件"}
                  </span>
                </button>
              ) : (
                recentArchives.map((rec) => (
                  <button
                    key={rec.id}
                    type="button"
                    onClick={() =>
                      rec.targetPath && window.baydesk.openFile(rec.targetPath)
                    }
                    className="tonal-tile flex w-full items-center justify-between gap-2 px-3 py-2 text-left cursor-pointer"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <FileText
                        className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]"
                        strokeWidth={1.9}
                      />
                      <span className="truncate text-[12px] font-medium text-[var(--ink-primary)]">
                        {rec.suggestedName}
                      </span>
                    </div>
                    {rec.course && (
                      <span className="shrink-0 text-[10.5px] text-[var(--ink-faint)]">
                        {rec.course}
                      </span>
                    )}
                  </button>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      {candidates && (
        <CandidatesDialog
          count={candidates.length}
          onClose={() => setCandidates(null)}
        >
          <NoticeCandidatesPanel
            candidates={candidates}
            onCancel={() => setCandidates(null)}
            onConfirm={handleConfirmCandidates}
          />
        </CandidatesDialog>
      )}
    </div>
  );
};
