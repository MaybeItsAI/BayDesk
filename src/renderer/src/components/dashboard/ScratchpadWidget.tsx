import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Pin,
  Plus,
  Sparkles,
  StickyNote,
  Trash2,
} from "lucide-react";
import type {
  CommitNoticeDecision,
  NoticeCandidate,
  ScratchpadNote,
} from "../../../../shared/types";
import { classifyNoticeIngestResult } from "../../lib/noticeComposer";
import { getCourseTone } from "../../lib/palette";
import { NoticeCandidatesPanel } from "../NoticeCandidatesPanel";
import { SelectPopover, type SelectOption } from "../SelectPopover";

interface ScratchpadWidgetProps {
  notes: ScratchpadNote[];
  courses: string[];
  selectedCourse: string | null;
  hasApiKey: boolean;
  embedded?: boolean;
  onOpenApiSettings: () => void;
  onToast: (msg: string, tone?: "success" | "warn" | "error") => void;
}

export const ScratchpadWidget: React.FC<ScratchpadWidgetProps> = ({
  notes,
  courses,
  selectedCourse,
  hasApiKey,
  embedded = false,
  onOpenApiSettings,
  onToast,
}) => {
  const visibleNotes = useMemo(() => {
    if (!selectedCourse) return notes;
    return notes.filter((n) => n.course === selectedCourse || !n.course);
  }, [notes, selectedCourse]);

  const [activeNoteId, setActiveNoteId] = useState<string | null>(
    () => visibleNotes[0]?.id ?? null
  );
  const [content, setContent] = useState<string>(
    () => visibleNotes[0]?.content ?? ""
  );
  const [course, setCourse] = useState<string>(
    () => visibleNotes[0]?.course ?? selectedCourse ?? ""
  );
  const [dirty, setDirty] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [pendingCandidates, setPendingCandidates] = useState<NoticeCandidate[] | null>(
    null
  );

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeNote = useMemo(
    () => visibleNotes.find((n) => n.id === activeNoteId) ?? null,
    [visibleNotes, activeNoteId]
  );

  // Sync when selected note changes from external state (e.g. CourseHub added/deleted note)
  useEffect(() => {
    if (dirty) return;
    if (activeNote) {
      setContent(activeNote.content);
      setCourse(activeNote.course ?? "");
    } else if (visibleNotes.length > 0 && activeNoteId !== "__new__") {
      setActiveNoteId(visibleNotes[0].id);
      setContent(visibleNotes[0].content);
      setCourse(visibleNotes[0].course ?? "");
    }
  }, [activeNote, activeNoteId, visibleNotes, dirty]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  const courseOptions = useMemo<SelectOption[]>(() => {
    const opts: SelectOption[] = [{ value: "", label: "通用便签" }];
    for (const c of courses) {
      opts.push({
        value: c,
        label: c,
        dotColor: getCourseTone(c, courses).ink,
      });
    }
    return opts;
  }, [courses]);

  async function persistNow(nextContent: string, nextCourse: string, targetId: string | null) {
    if (!nextContent.trim()) {
      setDirty(false);
      return;
    }
    const saved = await window.baydesk.upsertNote({
      id: targetId && targetId !== "__new__" ? targetId : undefined,
      content: nextContent,
      course: nextCourse || null,
    });
    setActiveNoteId(saved.id);
    setDirty(false);
  }

  function scheduleSave(nextContent: string, nextCourse: string) {
    setDirty(true);
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    const idSnapshot = activeNoteId;
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null;
      void persistNow(nextContent, nextCourse, idSnapshot);
    }, 650);
  }

  function handleSwitchNote(note: ScratchpadNote) {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
      if (dirty && content.trim()) {
        void persistNow(content, course, activeNoteId);
      }
    }
    setPendingCandidates(null);
    setActiveNoteId(note.id);
    setContent(note.content);
    setCourse(note.course ?? "");
    setDirty(false);
  }

  function handleCreateBlank() {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
      if (dirty && content.trim()) {
        void persistNow(content, course, activeNoteId);
      }
    }
    setPendingCandidates(null);
    setActiveNoteId("__new__");
    setContent("");
    setCourse(selectedCourse ?? "");
    setDirty(false);
  }

  async function handleTogglePin() {
    if (!activeNote) return;
    await window.baydesk.upsertNote({
      id: activeNote.id,
      title: activeNote.title,
      content,
      course: course || null,
      pinned: !activeNote.pinned,
    });
  }

  async function handleDeleteActive() {
    if (!activeNote) {
      setContent("");
      setDirty(false);
      return;
    }
    const deletedId = activeNote.id;
    await window.baydesk.deleteNote(deletedId);
    const remaining = visibleNotes.filter((n) => n.id !== deletedId);
    if (remaining.length > 0) {
      setActiveNoteId(remaining[0].id);
      setContent(remaining[0].content);
      setCourse(remaining[0].course ?? "");
    } else {
      setActiveNoteId("__new__");
      setContent("");
      setCourse(selectedCourse ?? "");
    }
    setDirty(false);
    onToast("已删除便签", "success");
  }

  async function handleExtractToTasks() {
    const trimmed = content.trim();
    if (!trimmed) return;
    if (!hasApiKey) {
      onOpenApiSettings();
      return;
    }
    if (dirty) {
      await persistNow(content, course, activeNoteId);
    }
    setExtracting(true);
    try {
      const promptText = course ? `【课程：${course}】\n${trimmed}` : trimmed;
      const res = await window.baydesk.analyzeNotice(promptText, undefined, "随手便签");
      const outcome = classifyNoticeIngestResult(res, "modal");
      if (outcome.kind === "confirm" && outcome.candidates) {
        setPendingCandidates(outcome.candidates);
        return;
      }
      if (outcome.kind === "task") {
        onToast(outcome.message, outcome.tone === "warn" ? "warn" : "success");
        return;
      }
      onToast(
        outcome.message,
        outcome.tone === "err" ? "error" : outcome.tone === "warn" ? "warn" : "success"
      );
    } finally {
      setExtracting(false);
    }
  }

  async function handleConfirmCandidates(decisions: CommitNoticeDecision[]) {
    const res = await window.baydesk.commitNoticeBatch(decisions);
    setPendingCandidates(null);
    const parts: string[] = [];
    if (res.createdCount > 0) parts.push(`新增 ${res.createdCount} 条`);
    if (res.updatedCount > 0) parts.push(`更新 ${res.updatedCount} 条`);
    if (parts.length > 0) {
      onToast(`已从便签提取：${parts.join("，")}`, "success");
    }
  }

  return (
    <section className={embedded ? "" : "widget-card p-4.5"}>
      {/* Header */}
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {!embedded && (
            <>
              <StickyNote className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.9} />
              <h2 className="text-[14px] font-semibold text-[var(--ink-primary)]">
                课堂随手便签
              </h2>
            </>
          )}
          {dirty ? (
            <span className="text-[11px] text-[var(--ink-faint)]">保存中…</span>
          ) : embedded ? (
            <span className="text-[11.5px] text-[var(--ink-muted)]">
              随时记下要点，一键 AI 转待办
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleCreateBlank}
            title="新建便签"
            className="btn-secondary !h-7 !px-2 !text-[11.5px]"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2} />
            <span>新建</span>
          </button>
          {activeNote && (
            <>
              <button
                type="button"
                onClick={handleTogglePin}
                title={activeNote.pinned ? "取消置顶" : "置顶便签"}
                aria-label={activeNote.pinned ? "取消置顶" : "置顶便签"}
                className={`flex h-7 w-7 items-center justify-center rounded-[7px] transition-colors cursor-pointer ${
                  activeNote.pinned
                    ? "bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                    : "text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <Pin className="h-3.5 w-3.5" strokeWidth={1.9} />
              </button>
              <button
                type="button"
                onClick={handleDeleteActive}
                title="删除便签"
                aria-label="删除便签"
                className="flex h-7 w-7 items-center justify-center rounded-[7px] text-[var(--ink-muted)] transition-colors hover:bg-[var(--tone-danger-bg)] hover:text-[var(--tone-danger-ink)] cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.85} />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Note Switcher Pills */}
      {visibleNotes.length > 0 && (
        <div className="mb-2.5 flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {visibleNotes.slice(0, 6).map((note) => {
            const active = activeNote?.id === note.id;
            return (
              <button
                key={note.id}
                type="button"
                onClick={() => handleSwitchNote(note)}
                className={`inline-flex h-6 shrink-0 items-center gap-1 rounded-[6px] border px-2 text-[11.5px] transition-colors cursor-pointer ${
                  active
                    ? "border-transparent bg-[var(--accent-soft)] font-[550] text-[var(--accent-ink)]"
                    : "border-[var(--border-subtle)] bg-[var(--surface-subtle)] font-[470] text-[var(--ink-secondary)] hover:border-[var(--border-default)] hover:text-[var(--ink-primary)]"
                }`}
              >
                {note.pinned && <Pin className="h-2.5 w-2.5 shrink-0" strokeWidth={2.1} />}
                <span className="max-w-[120px] truncate">{note.title}</span>
              </button>
            );
          })}
        </div>
      )}

      {pendingCandidates ? (
        <NoticeCandidatesPanel
          compact
          candidates={pendingCandidates}
          onCancel={() => setPendingCandidates(null)}
          onConfirm={handleConfirmCandidates}
        />
      ) : (
        <>
          <textarea
            rows={4}
            value={content}
            onChange={(e) => {
              const nextVal = e.target.value;
              setContent(nextVal);
              scheduleSave(nextVal, course);
            }}
            onBlur={() => {
              if (dirty && content.trim()) {
                if (saveTimerRef.current) {
                  clearTimeout(saveTimerRef.current);
                  saveTimerRef.current = null;
                }
                void persistNow(content, course, activeNoteId);
              }
            }}
            placeholder="随手记下课堂要点、老师口头布置的实验要求或小组分工（自动本地保存）…"
            className="w-full resize-none rounded-[9px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)]/80 p-3 text-[13px] leading-relaxed text-[var(--ink-primary)] placeholder:text-[var(--ink-faint)] transition-all focus:border-[var(--accent)] focus:bg-[var(--surface-card)] focus:shadow-[0_0_0_3px_var(--accent-soft)] focus:outline-none"
          />

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="w-[152px]">
              <SelectPopover
                compact
                ariaLabel="关联课程"
                value={course}
                options={courseOptions}
                onChange={(nextCourse) => {
                  setCourse(nextCourse);
                  if (content.trim()) {
                    scheduleSave(content, nextCourse);
                  }
                }}
              />
            </div>

            <button
              type="button"
              disabled={extracting || !content.trim()}
              onClick={handleExtractToTasks}
              className="btn-secondary !h-8 !px-2.5 !text-[12px]"
            >
              <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.9} />
              <span>{extracting ? "提取中…" : "AI 提取日程"}</span>
            </button>
          </div>
        </>
      )}
    </section>
  );
};
