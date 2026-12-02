import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  FileText,
  FolderUp,
  GraduationCap,
  Inbox,
  Loader2,
  Pause,
  PenLine,
  Play,
  Plus,
  Puzzle,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from "lucide-react";
import { isCourseTask, isHomeworkTask } from "../../../../shared/courseFilter";
import { getEventLifecycle, isTaskMarkedInProgress } from "../../../../shared/eventModel";
import type {
  ArchiveRecord,
  CommitNoticeDecision,
  CourseMeta,
  CourseScheduleItem,
  InboxCandidate,
  NoticeCandidate,
  ScratchpadNote,
  TaskItem,
} from "../../../../shared/types";
import { CourseIconGlyph, resolveCourseIconKey } from "../../lib/courseMeta";
import { getCountdownSummary, splitDueDatetime } from "../../lib/datetime";
import {
  classifyNoticeIngestResult,
  summarizeFileIngestResults,
} from "../../lib/noticeComposer";
import { getTonalSurface } from "../../lib/palette";
import { buildDailyWorkload } from "../../lib/timeline";
import {
  getRegisteredWorkspaceModules,
  resolveEnabledWorkspaceModuleIds,
  WORKSPACE_TONAL_TOKENS,
  type WorkspaceModuleContext,
} from "../../lib/workspaceModules";
import { NoticeCandidatesPanel } from "../NoticeCandidatesPanel";
import { CandidatesDialog } from "./HeroWidget";
import { WidgetIconButton } from "./WidgetChrome";

interface WorkspacePanelProps {
  tasks: TaskItem[];
  archives: ArchiveRecord[];
  inboxItems: InboxCandidate[];
  notes: ScratchpadNote[];
  courses: string[];
  courseMetas?: Record<string, CourseMeta>;
  timetable: CourseScheduleItem[];
  enabledModuleIds?: string[];
  nowMs: number;
  hasApiKey: boolean;
  onChangeEnabledModules?: (nextIds: string[]) => void;
  onOpenApiSettings: () => void;
  onSelectTask: (taskId: string) => void;
  onToggleComplete: (task: TaskItem) => void;
  onToggleInProgress: (task: TaskItem, nextInProgress: boolean) => void;
  onApproveTask: (task: TaskItem) => void;
  onQuickCreate: (dateYmd?: string | null) => void;
  onOpenCourse: (courseName: string) => void;
  onNavigateToCourses: () => void;
  onNavigateToSchedule: () => void;
  onNavigateToScheduleDay: (dateKey: string) => void;
  onOpenFilesView: () => void;
  onToast: (msg: string, tone?: "success" | "warn" | "error") => void;
}

const WEEKDAY_NAMES = ["", "周一", "周二", "周三", "周四", "周五", "周六", "周日"];

function renderModuleIcon(moduleId: string, className = "h-5 w-5") {
  switch (moduleId) {
    case "homework":
      return <BookOpen className={className} strokeWidth={2} />;
    case "plan":
      return <PenLine className={className} strokeWidth={2} />;
    case "files":
      return <FolderUp className={className} strokeWidth={2} />;
    case "workload":
      return <Activity className={className} strokeWidth={2} />;
    case "review":
      return <Sparkles className={className} strokeWidth={2} />;
    case "courses":
      return <GraduationCap className={className} strokeWidth={2} />;
    default:
      return <Puzzle className={className} strokeWidth={2} />;
  }
}

export const WorkspacePanel: React.FC<WorkspacePanelProps> = ({
  tasks,
  archives,
  inboxItems,
  notes,
  courses,
  courseMetas,
  timetable,
  enabledModuleIds,
  nowMs,
  hasApiKey,
  onChangeEnabledModules,
  onOpenApiSettings,
  onSelectTask,
  onToggleComplete,
  onToggleInProgress,
  onApproveTask,
  onQuickCreate,
  onOpenCourse,
  onNavigateToCourses,
  onNavigateToSchedule,
  onNavigateToScheduleDay,
  onOpenFilesView,
  onToast,
}) => {
  const [activeModuleId, setActiveModuleId] = useState<string | null>(null);
  const [navTransition, setNavTransition] = useState<
    "initial" | "drill-in" | "drill-out" | "axis-next" | "axis-prev"
  >("initial");
  const [configuringModules, setConfiguringModules] = useState(false);

  const allModules = useMemo(() => getRegisteredWorkspaceModules(), []);
  const resolvedEnabledIds = useMemo(
    () => resolveEnabledWorkspaceModuleIds(enabledModuleIds),
    [enabledModuleIds]
  );
  const visibleModules = useMemo(
    () => allModules.filter((m) => resolvedEnabledIds.includes(m.id)),
    [allModules, resolvedEnabledIds]
  );

  const navigateModule = useCallback(
    (nextId: string | null) => {
      setActiveModuleId((cur) => {
        if (nextId === cur) return cur;
        if (nextId === null) {
          setNavTransition("drill-out");
        } else if (cur === null) {
          setNavTransition("drill-in");
        } else {
          const curIdx = visibleModules.findIndex((m) => m.id === cur);
          const nextIdx = visibleModules.findIndex((m) => m.id === nextId);
          setNavTransition(nextIdx >= curIdx ? "axis-next" : "axis-prev");
        }
        return nextId;
      });
    },
    [visibleModules]
  );

  // If the active module gets disabled, return to launcher gracefully
  useEffect(() => {
    if (activeModuleId && !resolvedEnabledIds.includes(activeModuleId)) {
      navigateModule(null);
    }
  }, [activeModuleId, resolvedEnabledIds, navigateModule]);

  const moduleCtx: WorkspaceModuleContext = useMemo(
    () => ({
      tasks,
      archives,
      inboxItems,
      notes,
      courses,
      courseMetas,
      timetable,
      nowMs,
      hasApiKey,
      onOpenApiSettings,
      onSelectTask,
      onToggleComplete,
      onToggleInProgress,
      onApproveTask,
      onQuickCreate,
      onOpenCourse,
      onNavigateToCourses,
      onNavigateToSchedule,
      onNavigateToScheduleDay,
      onNavigateToFiles: onOpenFilesView,
      onOpenModule: navigateModule,
      onToast,
    }),
    [
      tasks,
      archives,
      inboxItems,
      notes,
      courses,
      courseMetas,
      timetable,
      nowMs,
      hasApiKey,
      onOpenApiSettings,
      onSelectTask,
      onToggleComplete,
      onToggleInProgress,
      onApproveTask,
      onQuickCreate,
      onOpenCourse,
      onNavigateToCourses,
      onNavigateToSchedule,
      onNavigateToScheduleDay,
      onOpenFilesView,
      navigateModule,
      onToast,
    ]
  );

  /* -------------------- Module 1: 作业聚焦 -------------------- */
  const homeworkTasks = useMemo(
    () =>
      tasks
        .filter(
          (t) =>
            t.status !== "completed" && t.status !== "needs_review" && isHomeworkTask(t)
        )
        .sort(
          (a, b) =>
            getCountdownSummary(a.dueDatetime, nowMs).sortKey -
            getCountdownSummary(b.dueDatetime, nowMs).sortKey
        ),
    [tasks, nowMs]
  );
  const [pickedHwId, setPickedHwId] = useState<string | null>(null);
  const activeHomework = useMemo(
    () => homeworkTasks.find((t) => t.id === pickedHwId) ?? homeworkTasks[0] ?? null,
    [homeworkTasks, pickedHwId]
  );

  /* -------------------- Module 2: 灵感与计划 -------------------- */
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
      course: activeNote?.course ?? null,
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

  /* -------------------- Module 3: 文件快归 -------------------- */
  const [draggingFile, setDraggingFile] = useState(false);
  const [fileBusy, setFileBusy] = useState(false);

  const recentArchives = useMemo(
    () => archives.filter((a) => a.status === "archived").slice(0, 14),
    [archives]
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
    navigateModule("files");
    const paths = files.map((f) => window.baydesk.getPathForFile(f)).filter(Boolean);
    await ingestPaths(paths);
  }

  /* -------------------- Module 4: 时间负载 -------------------- */
  const [workloadSpan, setWorkloadSpan] = useState<7 | 14>(7);
  const [pickedDayKey, setPickedDayKey] = useState<string | null>(null);
  const workloadDays = useMemo(
    () => buildDailyWorkload(tasks, nowMs, workloadSpan),
    [tasks, nowMs, workloadSpan]
  );
  const workloadTotal = useMemo(
    () => workloadDays.reduce((s, d) => s + d.count, 0),
    [workloadDays]
  );
  const pickedDayTasks = useMemo(() => {
    const targetKey = pickedDayKey ?? workloadDays[0]?.dateKey;
    if (!targetKey) return [];
    return tasks.filter((t) => {
      if (t.status === "completed") return false;
      const { date } = splitDueDatetime(t.dueDatetime);
      return date === targetKey;
    });
  }, [tasks, pickedDayKey, workloadDays]);

  /* -------------------- Module 5: AI 待确认 -------------------- */
  const reviewTasks = useMemo(
    () => tasks.filter((t) => t.status === "needs_review"),
    [tasks]
  );
  const reviewFiles = useMemo(
    () => archives.filter((a) => a.status === "needs_review"),
    [archives]
  );

  /* -------------------- Cross-module Live Context Pulse -------------------- */
  const liveFocusedTask = useMemo(
    () =>
      tasks.find(
        (t) =>
          t.status !== "completed" &&
          t.status !== "needs_review" &&
          isTaskMarkedInProgress(t)
      ) ?? null,
    [tasks]
  );

  const activeModuleDef = activeModuleId
    ? allModules.find((m) => m.id === activeModuleId) ?? null
    : null;

  const moduleEnterClass =
    navTransition === "drill-in"
      ? "ui-drill-in"
      : navTransition === "axis-next"
        ? "ui-axis-next"
        : navTransition === "axis-prev"
          ? "ui-axis-prev"
          : "ui-tab-enter";

  const launcherEnterClass =
    navTransition === "drill-out" ? "ui-drill-out" : "";

  function toggleModuleEnabled(id: string) {
    if (!onChangeEnabledModules) return;
    const isEnabled = resolvedEnabledIds.includes(id);
    if (isEnabled && resolvedEnabledIds.length <= 1) {
      onToast("至少保留一个工作区模块", "warn");
      return;
    }
    const next = isEnabled
      ? resolvedEnabledIds.filter((x) => x !== id)
      : [...resolvedEnabledIds, id];
    onChangeEnabledModules(next);
  }

  const activeHomeworkTonal = activeHomework?.courseOrOrg
    ? getTonalSurface(activeHomework.courseOrOrg, courses)
    : null;
  const activeHomeworkInProgress = activeHomework
    ? isTaskMarkedInProgress(activeHomework)
    : false;
  const activeHomeworkLc = activeHomework
    ? getEventLifecycle(activeHomework, nowMs)
    : null;

  return (
    <div
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDraggingFile(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setDraggingFile(false);
        }
      }}
      onDrop={handleFileDrop}
      className={`native-widget flex h-full min-h-0 flex-col p-5 ${
        draggingFile ? "ring-2 ring-[var(--accent)]" : ""
      }`}
    >
      {/* Dynamic Header: Launcher Mode vs Active Module Mode */}
      {activeModuleDef ? (
        <div className="mb-4 flex shrink-0 items-center justify-between gap-2 select-none">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              data-widget-control="true"
              onClick={() => navigateModule(null)}
              className="m3-press inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-[var(--surface-tonal)] pr-3 pl-2.5 text-[12.5px] font-semibold text-[var(--ink-secondary)] hover:bg-[var(--surface-tonal-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={2.2} />
              <span>工作区</span>
            </button>
            <h3
              key={activeModuleDef.id}
              className="ui-tab-enter truncate text-[15.5px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]"
            >
              {activeModuleDef.title}
            </h3>
          </div>

          {/* Quick-hop icon pills to jump directly between modules */}
          <div
            data-widget-control="true"
            className="flex shrink-0 items-center gap-1 rounded-full bg-[var(--surface-subtle)] p-1"
          >
            {visibleModules.map((mod) => {
              const isCurrent = mod.id === activeModuleDef.id;
              return (
                <button
                  key={mod.id}
                  type="button"
                  title={mod.title}
                  aria-label={mod.title}
                  onClick={() => navigateModule(mod.id)}
                  className={`m3-press flex h-7 w-7 items-center justify-center rounded-full cursor-pointer ${
                    isCurrent
                      ? "bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)]"
                      : "text-[var(--ink-muted)] hover:bg-[var(--surface-tonal)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  <span
                    key={isCurrent ? "on" : "off"}
                    className={isCurrent ? "m3-nav-icon-pop" : ""}
                  >
                    {renderModuleIcon(mod.id, "h-3.5 w-3.5")}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="mb-4 flex shrink-0 items-center justify-between gap-2 select-none">
          <h3 className="text-[16px] font-semibold tracking-[-0.018em] text-[var(--ink-primary)]">
            工作区
          </h3>

          <div data-widget-control="true" className="flex items-center gap-1.5">
            {onChangeEnabledModules && (
              <button
                type="button"
                onClick={() => setConfiguringModules((v) => !v)}
                className={`m3-press inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold cursor-pointer ${
                  configuringModules
                    ? "bg-[var(--accent)] text-white dark:text-[#0b1830]"
                    : "bg-[var(--surface-tonal)] text-[var(--ink-secondary)] hover:bg-[var(--surface-tonal-hover)] hover:text-[var(--ink-primary)]"
                }`}
              >
                {configuringModules ? (
                  <>
                    <Check className="h-3.5 w-3.5" strokeWidth={2.4} />
                    <span>完成</span>
                  </>
                ) : (
                  <>
                    <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={2} />
                    <span>定制模块</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div data-no-drag="true" className="flex min-h-0 flex-1 flex-col overflow-x-hidden">
        {/* ======================== LAUNCHER HUB VIEW ======================== */}
        {!activeModuleDef && (
          <div
            key="launcher"
            className={`${launcherEnterClass} flex min-h-0 flex-1 flex-col gap-3.5`}
          >
            {/* Inline Module Customization Bar */}
            {configuringModules && onChangeEnabledModules && (
              <div className="shrink-0 rounded-[20px] bg-[var(--surface-subtle)] p-3">
                <div className="flex flex-wrap gap-2">
                  {allModules.map((mod) => {
                    const enabled = resolvedEnabledIds.includes(mod.id);
                    return (
                      <button
                        key={mod.id}
                        type="button"
                        onClick={() => toggleModuleEnabled(mod.id)}
                        className={`m3-press inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold cursor-pointer ${
                          enabled
                            ? "bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)]"
                            : "bg-[var(--surface-tonal)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                        }`}
                      >
                        {renderModuleIcon(mod.id, "h-3.5 w-3.5")}
                        <span>{mod.title}</span>
                        {enabled && <Check className="h-3 w-3" strokeWidth={2.5} />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Cross-Module Live Status Banner */}
            {(liveFocusedTask || reviewTasks.length + reviewFiles.length > 0) && (
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {liveFocusedTask && (
                  <button
                    type="button"
                    onClick={() => navigateModule("homework")}
                    className="m3-press inline-flex max-w-full items-center gap-2 rounded-full bg-[var(--surface-primary-container)] py-1.5 pr-3.5 pl-2.5 text-[12px] font-semibold text-[var(--surface-primary-on-container)] cursor-pointer"
                  >
                    <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--accent)]" />
                    <span className="truncate">正在专注：{liveFocusedTask.title}</span>
                  </button>
                )}
                {reviewTasks.length + reviewFiles.length > 0 && (
                  <button
                    type="button"
                    onClick={() => navigateModule("review")}
                    className="m3-press inline-flex items-center gap-1.5 rounded-full bg-[var(--tone-amber-bg)] px-3 py-1.5 text-[12px] font-semibold text-[var(--tone-amber-ink)] cursor-pointer"
                  >
                    <Sparkles className="h-3.5 w-3.5" strokeWidth={2.1} />
                    <span className="tabular-nums">
                      {reviewTasks.length + reviewFiles.length} 条 AI 草稿待核对
                    </span>
                  </button>
                )}
              </div>
            )}

            {/* Modular Material You Tile Buttons Grid */}
            <div className="min-h-0 flex-1 overflow-y-auto px-0.5 pt-1 pb-1.5">
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                {visibleModules.map((mod, idx) => {
                  const tonal = WORKSPACE_TONAL_TOKENS[mod.tonal];
                  const metric = mod.getMetric(moduleCtx);
                  return (
                    <button
                      key={mod.id}
                      type="button"
                      onClick={() => navigateModule(mod.id)}
                      style={
                        {
                          backgroundColor: tonal.bg,
                          color: tonal.ink,
                          "--stagger-i": Math.min(idx, 6),
                        } as React.CSSProperties
                      }
                      className="m3-tile-card ui-stagger-item group relative flex min-h-[112px] flex-col justify-between p-5 text-left cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span
                          style={{
                            transition:
                              "transform 280ms var(--motion-spring-crisp)",
                          }}
                          className="flex h-11 w-11 items-center justify-center rounded-[15px] bg-white/70 text-current shadow-[var(--shadow-xs)] group-hover:scale-[1.08] dark:bg-black/25"
                        >
                          {renderModuleIcon(mod.id, "h-5 w-5")}
                        </span>

                        <div className="flex items-center gap-1.5">
                          {metric && (
                            <span
                              className={`tabular-nums rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                metric.tone === "urgent"
                                  ? "bg-[var(--tone-amber-bg)] text-[var(--tone-amber-ink)]"
                                  : metric.tone === "accent"
                                    ? "bg-[var(--accent)] text-white dark:text-[#0b1830]"
                                    : "bg-white/65 text-current dark:bg-black/25"
                              }`}
                            >
                              {metric.badge}
                            </span>
                          )}
                          <ArrowUpRight
                            style={{
                              transition:
                                "transform 240ms var(--motion-spring-crisp), opacity 180ms ease",
                            }}
                            className="h-4 w-4 opacity-45 group-hover:translate-x-[2px] group-hover:-translate-y-[2px] group-hover:opacity-95"
                            strokeWidth={2.2}
                          />
                        </div>
                      </div>

                      <div className="mt-4 truncate text-[16px] font-bold tracking-[-0.02em]">
                        {mod.title}
                      </div>
                    </button>
                  );
                })}

                {/* Extensible Plugin Slot */}
                <button
                  type="button"
                  onClick={() => setConfiguringModules(true)}
                  style={
                    {
                      "--stagger-i": Math.min(visibleModules.length, 6),
                    } as React.CSSProperties
                  }
                  className="m3-tile-card ui-stagger-item group flex min-h-[112px] flex-col justify-between border border-dashed border-[var(--border-default)] bg-[var(--surface-subtle)] p-5 text-left text-[var(--ink-secondary)] hover:bg-[var(--surface-tonal)] hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  <span
                    style={{
                      transition: "transform 280ms var(--motion-spring-crisp)",
                    }}
                    className="flex h-11 w-11 items-center justify-center rounded-[15px] bg-[var(--surface-card)] text-[var(--accent)] shadow-[var(--shadow-xs)] group-hover:scale-[1.08]"
                  >
                    <Puzzle className="h-5 w-5" strokeWidth={2} />
                  </span>
                  <div className="mt-4 text-[15px] font-bold tracking-[-0.015em] text-[var(--ink-primary)]">
                    扩展与插件
                  </div>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ======================== MODULE 1: 作业聚焦 ======================== */}
        {activeModuleId === "homework" && (
          <div key="homework" className={`${moduleEnterClass} flex min-h-0 flex-1 flex-col gap-3`}>
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-0.5">
              {homeworkTasks.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center gap-2.5 rounded-[22px] bg-[var(--surface-subtle)] px-4 text-center">
                  <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--surface-tonal)] text-[var(--ink-muted)]">
                    <BookOpen className="h-5 w-5" strokeWidth={1.9} />
                  </span>
                  <div className="text-[14px] font-semibold text-[var(--ink-primary)]">
                    当前没有待做作业
                  </div>
                  <button
                    type="button"
                    onClick={() => onQuickCreate(null)}
                    className="btn-secondary btn-sm mt-1"
                  >
                    <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
                    <span>新建待办</span>
                  </button>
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
                      className={`group flex items-center justify-between gap-2.5 rounded-[18px] px-4 py-3 transition-colors cursor-pointer ${
                        picked
                          ? "bg-[var(--surface-secondary-container)] text-[var(--surface-secondary-on-container)]"
                          : "bg-[var(--surface-subtle)] hover:bg-[var(--surface-tonal)]"
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleComplete(hw);
                          }}
                          aria-label={`完成 ${hw.title}`}
                          className="m3-press flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-full border-[1.75px] border-[var(--border-strong)] bg-[var(--surface-card)] text-transparent hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] cursor-pointer"
                        >
                          <Check className="h-3 w-3" strokeWidth={2.8} />
                        </button>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[13.5px] font-semibold text-[var(--ink-primary)]">
                            {hw.title}
                          </div>
                          {hw.courseOrOrg && (
                            <div className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-[var(--ink-muted)]">
                              <span
                                style={{
                                  backgroundColor: tonal ? tonal.bar : "var(--ink-faint)",
                                }}
                                className="h-1.5 w-1.5 shrink-0 rounded-full"
                              />
                              <span className="truncate">{hw.courseOrOrg}</span>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <span
                          className={`tabular-nums rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            lc.stage === "overdue"
                              ? "bg-[var(--tone-danger-bg)] text-[var(--tone-danger-ink)]"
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
                          aria-label={inProg ? "暂停" : "开始专注"}
                          title={inProg ? "暂停" : "开始专注"}
                          className={`m3-press h-7.5 w-7.5 items-center justify-center rounded-full cursor-pointer ${
                            inProg
                              ? "flex bg-[var(--accent)] text-white dark:text-[#0b1830]"
                              : "hidden bg-[var(--surface-card)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white group-hover:flex"
                          }`}
                        >
                          {inProg ? (
                            <Pause className="h-3 w-3" strokeWidth={2.5} />
                          ) : (
                            <Play className="h-3 w-3 fill-current" />
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {activeHomework && activeHomeworkLc && (
              <div className="flex shrink-0 items-center justify-between gap-3 rounded-[20px] bg-[var(--surface-primary-container)] px-4.5 py-3.5 text-[var(--surface-primary-on-container)]">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-[11.5px] font-semibold opacity-75">
                    {activeHomeworkTonal && (
                      <span
                        style={{ backgroundColor: activeHomeworkTonal.bar }}
                        className="h-2 w-2 rounded-full"
                      />
                    )}
                    <span className="truncate">
                      {activeHomework.courseOrOrg ?? "作业聚焦"} · {activeHomeworkLc.timeLabel}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-[14px] font-semibold">
                    {activeHomework.title}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      onToggleInProgress(activeHomework, !activeHomeworkInProgress)
                    }
                    className="btn-primary m3-press !h-8.5 !px-4 !text-[12px]"
                  >
                    {activeHomeworkInProgress ? (
                      <>
                        <Pause className="h-3 w-3" strokeWidth={2.4} />
                        <span>暂停</span>
                      </>
                    ) : (
                      <>
                        <Play className="h-3 w-3 fill-current" />
                        <span>开始做</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectTask(activeHomework.id)}
                    aria-label="查看作业详情"
                    title="查看作业详情"
                    className="m3-press flex h-8.5 w-8.5 items-center justify-center rounded-full bg-[var(--surface-card)]/75 text-[var(--surface-primary-on-container)] hover:bg-[var(--surface-card)] cursor-pointer"
                  >
                    <ArrowUpRight className="h-4 w-4" strokeWidth={2} />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ======================== MODULE 2: 灵感与计划 ======================== */}
        {activeModuleId === "plan" && (
          <div
            key="plan"
            style={{
              backgroundColor: "var(--surface-note-bg)",
              color: "var(--surface-note-ink)",
            }}
            className={`${moduleEnterClass} flex min-h-0 flex-1 flex-col rounded-[22px] p-4.5`}
          >
            <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1 overflow-x-auto">
                {notes.slice(0, 6).map((n) => (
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
                    className={`max-w-[110px] shrink-0 truncate rounded-full px-3 py-1 text-[12px] font-semibold transition-colors cursor-pointer ${
                      n.id === activeNoteId ? "opacity-100" : "opacity-60 hover:opacity-90"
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
                    className="m3-press inline-flex h-7.5 items-center gap-1 rounded-full bg-[var(--surface-primary-container)] px-3 text-[11.5px] font-semibold text-[var(--surface-primary-on-container)] cursor-pointer"
                  >
                    {extracting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    <span>提取日程</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setActiveNoteId("__new__");
                    setNoteContent("");
                    setNoteDirty(false);
                  }}
                  aria-label="新建计划"
                  className="flex h-7.5 w-7.5 items-center justify-center rounded-full opacity-75 hover:bg-black/6 hover:opacity-100 cursor-pointer"
                >
                  <Plus className="h-4 w-4" strokeWidth={2.2} />
                </button>
                {activeNote && (
                  <button
                    type="button"
                    onClick={async () => {
                      await window.baydesk.deleteNote(activeNote.id);
                      setActiveNoteId("__new__");
                      setNoteContent("");
                    }}
                    aria-label="删除计划"
                    className="flex h-7.5 w-7.5 items-center justify-center rounded-full opacity-60 hover:bg-[var(--tone-danger-bg)] hover:text-[var(--tone-danger-ink)] hover:opacity-100 cursor-pointer"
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
              placeholder="写下计划或灵感…"
              style={{ color: "var(--surface-note-ink)" }}
              className="min-h-0 flex-1 resize-none bg-transparent text-[14px] leading-relaxed placeholder:opacity-45 focus:outline-none"
            />
          </div>
        )}

        {/* ======================== MODULE 3: 文件快归 ======================== */}
        {activeModuleId === "files" && (
          <div key="files" className={`${moduleEnterClass} flex min-h-0 flex-1 flex-col gap-3`}>
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-0.5">
              {inboxItems.slice(0, 3).map((cand) => (
                <div
                  key={cand.id}
                  className="flex items-center justify-between gap-2.5 rounded-[16px] bg-[var(--surface-primary-container)]/75 px-3.5 py-2.5 text-[var(--surface-primary-on-container)]"
                >
                  <span className="truncate text-[13px] font-semibold">
                    {cand.fileName}
                  </span>
                  <button
                    type="button"
                    disabled={fileBusy}
                    onClick={() => void ingestPaths([cand.filePath])}
                    className="btn-primary m3-press !h-7.5 !px-3 !text-[11.5px] shrink-0"
                  >
                    归档
                  </button>
                </div>
              ))}

              {recentArchives.length === 0 && inboxItems.length === 0 ? (
                <button
                  type="button"
                  onClick={() => void handlePickFiles()}
                  className="tonal-tile flex h-full min-h-[200px] w-full flex-col items-center justify-center gap-2.5 text-[var(--ink-muted)] cursor-pointer"
                >
                  <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--surface-card)] text-[var(--accent)]">
                    <FolderUp className="h-5.5 w-5.5" strokeWidth={1.9} />
                  </span>
                  <span className="text-[13.5px] font-semibold text-[var(--ink-secondary)]">
                    {fileBusy ? "正在智能归档…" : "拖入或点击导入文件"}
                  </span>
                </button>
              ) : (
                recentArchives.map((rec) => {
                  const tonal = getTonalSurface(rec.course, courses);
                  return (
                    <button
                      key={rec.id}
                      type="button"
                      onClick={() =>
                        rec.targetPath && window.baydesk.openFile(rec.targetPath)
                      }
                      className="tonal-tile flex w-full items-center justify-between gap-2.5 px-3.5 py-2.5 text-left cursor-pointer"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <span
                          style={{ backgroundColor: tonal.bg, color: tonal.ink }}
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[11px]"
                        >
                          <FileText className="h-4 w-4" strokeWidth={2} />
                        </span>
                        <span className="truncate text-[13px] font-medium text-[var(--ink-primary)]">
                          {rec.suggestedName}
                        </span>
                      </div>
                      {rec.course && (
                        <span className="shrink-0 rounded-full bg-[var(--surface-card)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-muted)]">
                          {rec.course}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>

            <div className="flex shrink-0 items-center justify-between gap-2 pt-0.5">
              <button
                type="button"
                disabled={fileBusy}
                onClick={() => void handlePickFiles()}
                className="btn-secondary btn-sm m3-press flex-1"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
                <span>{fileBusy ? "归档中…" : "导入文件"}</span>
              </button>
              <WidgetIconButton
                label="打开文件中心"
                onClick={onOpenFilesView}
                className="bg-[var(--surface-tonal)]"
              >
                <ArrowUpRight className="h-4 w-4" strokeWidth={2} />
              </WidgetIconButton>
            </div>
          </div>
        )}

        {/* ======================== MODULE 4: 时间负载 ======================== */}
        {activeModuleId === "workload" && (
          <div key="workload" className={`${moduleEnterClass} flex min-h-0 flex-1 flex-col gap-4`}>
            <div className="m3-card-tertiary shrink-0 rounded-[22px] p-4.5">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex items-baseline gap-2">
                  <span className="tabular-nums text-[28px] leading-none font-bold tracking-[-0.04em]">
                    {workloadTotal}
                  </span>
                  <span className="text-[12.5px] font-semibold opacity-75">
                    未来 {workloadSpan} 天待办
                  </span>
                </div>
                <div className="flex items-center gap-1 rounded-full bg-white/45 p-0.5 dark:bg-black/25">
                  {([7, 14] as const).map((span) => (
                    <button
                      key={span}
                      type="button"
                      onClick={() => setWorkloadSpan(span)}
                      className={`h-6.5 rounded-full px-2.5 text-[11.5px] font-semibold cursor-pointer ${
                        workloadSpan === span
                          ? "bg-[var(--surface-card)] text-[var(--ink-primary)] shadow-[var(--shadow-xs)]"
                          : "opacity-75 hover:opacity-100"
                      }`}
                    >
                      {span}天
                    </button>
                  ))}
                </div>
              </div>

              <div
                className={`grid gap-1.5 ${
                  workloadSpan === 7 ? "grid-cols-7" : "grid-cols-7 sm:grid-cols-14"
                }`}
              >
                {workloadDays.map((day) => {
                  const selected = (pickedDayKey ?? workloadDays[0]?.dateKey) === day.dateKey;
                  const barH =
                    day.intensity === 0
                      ? "h-2"
                      : day.intensity === 1
                        ? "h-6"
                        : day.intensity === 2
                          ? "h-10"
                          : "h-14";
                  return (
                    <button
                      key={day.dateKey}
                      type="button"
                      onClick={() => setPickedDayKey(day.dateKey)}
                      onDoubleClick={() => onNavigateToScheduleDay(day.dateKey)}
                      title={`${day.dateKey}（周${day.weekdayLabel}）：${day.count} 项`}
                      className={`m3-press flex flex-col items-center justify-end gap-1.5 rounded-[14px] px-1 py-2 cursor-pointer ${
                        selected
                          ? "bg-white/65 ring-1.5 ring-[var(--surface-tertiary-accent)] dark:bg-black/30"
                          : "hover:bg-white/35 dark:hover:bg-black/20"
                      }`}
                    >
                      <div className="flex h-14 items-end">
                        <span
                          style={{
                            backgroundColor:
                              day.intensity === 0
                                ? "color-mix(in srgb, var(--surface-tertiary-on-container) 18%, transparent)"
                                : day.intensity >= 3
                                  ? "var(--tone-danger-bar)"
                                  : "var(--surface-tertiary-accent)",
                          }}
                          className={`w-3 rounded-full transition-all ${barH}`}
                        />
                      </div>
                      <span className="tabular-nums text-[11px] font-semibold">
                        {day.isToday ? "今" : day.weekdayLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex min-h-0 flex-1 flex-col rounded-[20px] bg-[var(--surface-subtle)] p-4">
              <div className="mb-2.5 flex shrink-0 items-center justify-between gap-2">
                <span className="tabular-nums text-[13px] font-semibold text-[var(--ink-primary)]">
                  {pickedDayKey ?? workloadDays[0]?.dateKey} 截止事项（{pickedDayTasks.length}）
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onNavigateToScheduleDay(pickedDayKey ?? workloadDays[0]?.dateKey ?? "")
                  }
                  className="m3-press inline-flex items-center gap-1 rounded-full bg-[var(--surface-card)] px-3 py-1 text-[11.5px] font-semibold text-[var(--accent-ink)] shadow-[var(--shadow-xs)] cursor-pointer"
                >
                  <span>在日程查看</span>
                  <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2.1} />
                </button>
              </div>

              <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto">
                {pickedDayTasks.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-[12.5px] text-[var(--ink-faint)]">
                    这一天没有截止事项
                  </div>
                ) : (
                  pickedDayTasks.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onSelectTask(t.id)}
                      className="flex w-full items-center justify-between gap-2 rounded-[14px] bg-[var(--surface-card)] px-3.5 py-2.5 text-left shadow-[var(--shadow-xs)] hover:bg-[var(--surface-tonal)] cursor-pointer"
                    >
                      <span className="truncate text-[13px] font-medium text-[var(--ink-primary)]">
                        {t.title}
                      </span>
                      <span className="tabular-nums shrink-0 text-[11.5px] text-[var(--ink-muted)]">
                        {splitDueDatetime(t.dueDatetime).time || "全天"}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* ======================== MODULE 5: AI 待确认 ======================== */}
        {activeModuleId === "review" && (
          <div key="review" className={`${moduleEnterClass} flex min-h-0 flex-1 flex-col gap-3`}>
            {reviewTasks.length === 0 && reviewFiles.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 rounded-[22px] bg-[var(--surface-subtle)] text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--tone-success-bg)] text-[var(--tone-success-ink)]">
                  <CheckCircle2 className="h-5.5 w-5.5" strokeWidth={2} />
                </span>
                <div className="text-[14px] font-semibold text-[var(--ink-primary)]">
                  所有 AI 草稿均已核对完毕
                </div>
              </div>
            ) : (
              <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-0.5">
                {reviewTasks.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between gap-3 rounded-[18px] bg-[var(--surface-subtle)] px-4 py-3"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectTask(t.id)}
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="truncate text-[13.5px] font-semibold text-[var(--ink-primary)] hover:text-[var(--accent)]">
                        {t.title}
                      </div>
                      <div className="mt-0.5 truncate text-[11.5px] text-[var(--ink-muted)]">
                        {t.dueDatetime || "时间待补充"}
                        {t.courseOrOrg ? ` · ${t.courseOrOrg}` : ""}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onApproveTask(t)}
                      className="btn-primary !h-8 !px-3.5 !text-[12px] shrink-0"
                    >
                      采纳入看板
                    </button>
                  </div>
                ))}

                {reviewFiles.map((f) => (
                  <div
                    key={f.id}
                    className="flex items-center justify-between gap-3 rounded-[18px] bg-[var(--tone-amber-bg)]/55 px-4 py-3"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <Inbox className="h-4 w-4 shrink-0 text-[var(--tone-amber-ink)]" />
                      <div className="min-w-0">
                        <div className="truncate text-[13px] font-semibold text-[var(--ink-primary)]">
                          {f.suggestedName}
                        </div>
                        <div className="text-[11.5px] text-[var(--ink-muted)]">
                          待确认归档文件
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onOpenFilesView}
                      className="btn-secondary !h-8 !px-3 !text-[12px] shrink-0"
                    >
                      去确认
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ======================== MODULE 6: 课程速览 ======================== */}
        {activeModuleId === "courses" && (
          <div key="courses" className={`${moduleEnterClass} flex min-h-0 flex-1 flex-col gap-3`}>
            {courses.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-2.5 rounded-[22px] bg-[var(--surface-subtle)] text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)]">
                  <GraduationCap className="h-5.5 w-5.5" strokeWidth={2} />
                </span>
                <div className="text-[14px] font-semibold text-[var(--ink-primary)]">
                  尚未添加课程
                </div>
                <button
                  type="button"
                  onClick={onNavigateToCourses}
                  className="btn-primary btn-sm mt-1"
                >
                  前往课程空间
                </button>
              </div>
            ) : (
              <>
                <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {courses.map((course, idx) => {
                      const tonal = getTonalSurface(course, courses, idx);
                      const iconKey = resolveCourseIconKey(course, courseMetas);
                      const semester = courseMetas?.[course]?.semester;
                      const courseTodos = tasks.filter(
                        (t) =>
                          t.courseOrOrg === course &&
                          t.status !== "completed" &&
                          isCourseTask(t)
                      );
                      const nextClass = timetable.find((s) => s.course === course);

                      return (
                        <button
                          key={course}
                          type="button"
                          onClick={() => onOpenCourse(course)}
                          style={{ backgroundColor: tonal.bg, color: tonal.ink }}
                          className="m3-press flex flex-col justify-between rounded-[22px] p-4 text-left cursor-pointer"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="flex h-10 w-10 items-center justify-center rounded-[14px] bg-white/70 text-current dark:bg-black/25">
                              <CourseIconGlyph
                                iconKey={iconKey}
                                className="h-5 w-5"
                                strokeWidth={2}
                              />
                            </span>
                            <span className="tabular-nums text-[22px] leading-none font-bold">
                              {courseTodos.length}
                            </span>
                          </div>
                          <div className="mt-3 min-w-0">
                            <div className="truncate text-[15px] font-bold">{course}</div>
                            <div
                              style={{ color: tonal.muted }}
                              className="mt-0.5 flex items-center gap-1.5 truncate text-[11.5px] font-medium"
                            >
                              {semester && <span>{semester}</span>}
                              {nextClass && (
                                <span className="inline-flex items-center gap-0.5 tabular-nums">
                                  <Clock className="h-3 w-3" />
                                  {WEEKDAY_NAMES[nextClass.weekday]} {nextClass.startTime}
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex shrink-0 justify-end">
                  <button
                    type="button"
                    onClick={onNavigateToCourses}
                    className="btn-secondary btn-sm"
                  >
                    <span>管理全部课程</span>
                    <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2} />
                  </button>
                </div>
              </>
            )}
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
