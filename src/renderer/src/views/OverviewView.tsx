import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  ArchiveRecord,
  CourseScheduleItem,
  EventTag,
  InboxCandidate,
  LocalTemplate,
  ProfileField,
  ScratchpadNote,
  TaskItem,
} from "../../../shared/types";
import {
  FreeformGrid,
  type ExternalDragPayload,
  type FreeformGridHandle,
} from "../components/dashboard/FreeformGrid";
import {
  CourseTileWidget,
  FilesWidget,
  IntakeWidget,
  NoteWidget,
  ReviewWidget,
  TodayWidget,
  TodoWidget,
  VaultWidget,
  WorkloadWidget,
} from "../components/dashboard/MinimalWidgets";
import { ScheduleMatrixWidget } from "../components/dashboard/ScheduleMatrixWidget";
import { WidgetDrawer } from "../components/dashboard/WidgetDrawer";
import { isCourseTask } from "../../../shared/courseFilter";
import { getCountdownSummary } from "../lib/datetime";
import {
  createDefaultGridLayout,
  createGridWidgetInstance,
  getFreeWidgetSpec,
  type FreeWidgetType,
  type GridWidgetConfig,
  type GridWidgetItem,
} from "../lib/gridLayout";
import { postponeTaskDatetime, type PostponePreset } from "../lib/overview";

interface OverviewViewProps {
  tasks: TaskItem[];
  archives: ArchiveRecord[];
  inboxItems: InboxCandidate[];
  timetable: CourseScheduleItem[];
  notes: ScratchpadNote[];
  profileFields: ProfileField[];
  templates: LocalTemplate[];
  courses: string[];
  eventTags: EventTag[];
  gridLayout: GridWidgetItem[];
  hasApiKey: boolean;
  selectedCourse: string | null;
  searchQuery: string;
  selectedTaskId: string | null;
  editMode: boolean;
  drawerOpen: boolean;
  onSetEditMode: (next: boolean) => void;
  onSetDrawerOpen: (next: boolean) => void;
  onChangeGridLayout: (next: GridWidgetItem[]) => void;
  onSelectCourse: (course: string) => void;
  onSelectTask: (taskId: string) => void;
  onDeleteTask: (task: TaskItem) => void;
  onOpenApiSettings: () => void;
  onQuickCreateManual: (dateYmd: string | null) => void;
  onNavigateToCourses: () => void;
  onNavigateToFiles: () => void;
  onNavigateToProfile: () => void;
  onNavigateToSchedule: () => void;
  onNavigateToScheduleDay: (dateKey: string) => void;
  onToast: (
    msg: string,
    tone?: "success" | "warn" | "error",
    action?: { label: string; onClick: () => void }
  ) => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  tasks,
  archives,
  inboxItems,
  timetable,
  notes,
  profileFields,
  templates,
  courses,
  eventTags,
  gridLayout,
  hasApiKey,
  selectedCourse,
  searchQuery,
  selectedTaskId,
  editMode,
  drawerOpen,
  onSetEditMode,
  onSetDrawerOpen,
  onChangeGridLayout,
  onSelectCourse,
  onSelectTask,
  onDeleteTask,
  onOpenApiSettings,
  onQuickCreateManual,
  onNavigateToCourses,
  onNavigateToFiles,
  onNavigateToProfile,
  onNavigateToSchedule,
  onNavigateToScheduleDay,
  onToast,
}) => {
  const [selectedWidgetId, setSelectedWidgetId] = useState<string | null>(null);
  const [externalDrag, setExternalDrag] = useState<ExternalDragPayload | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const gridRef = useRef<FreeformGridHandle>(null);

  useEffect(() => {
    const syncNow = () => setNowMs(Date.now());
    const timer = setInterval(syncNow, 60_000);
    window.addEventListener("focus", syncNow);
    document.addEventListener("visibilitychange", syncNow);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", syncNow);
      document.removeEventListener("visibilitychange", syncNow);
    };
  }, []);

  useEffect(() => {
    if (!editMode) {
      setSelectedWidgetId(null);
    }
  }, [editMode]);

  // Global Pointer Tracking for Dragging a Widget Out of WidgetDrawer onto FreeformGrid
  useEffect(() => {
    if (!externalDrag) return;
    const onMove = (e: PointerEvent) => {
      setExternalDrag((prev) =>
        prev ? { ...prev, clientX: e.clientX, clientY: e.clientY } : null
      );
    };
    const onUp = (e: PointerEvent) => {
      const payload: ExternalDragPayload = {
        ...externalDrag,
        clientX: e.clientX,
        clientY: e.clientY,
      };
      gridRef.current?.commitExternalDrop(payload);
      setExternalDrag(null);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", () => setExternalDrag(null));
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [externalDrag]);

  const q = searchQuery.trim().toLowerCase();

  const { activeTasks, completedTasks, reviewTasks } = useMemo(() => {
    const filtered = tasks.filter((t) => {
      if (selectedCourse && (t.courseOrOrg !== selectedCourse || !isCourseTask(t))) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        (t.courseOrOrg ?? "").toLowerCase().includes(q) ||
        (t.locationOrLink ?? "").toLowerCase().includes(q) ||
        (t.tags ?? []).some((tag) => tag.toLowerCase().includes(q))
      );
    });

    const active: TaskItem[] = [];
    const completed: TaskItem[] = [];
    const review: TaskItem[] = [];

    for (const item of filtered) {
      if (item.status === "needs_review") review.push(item);
      else if (item.status === "completed") completed.push(item);
      else active.push(item);
    }

    active.sort(
      (a, b) =>
        getCountdownSummary(a.dueDatetime, nowMs).sortKey -
        getCountdownSummary(b.dueDatetime, nowMs).sortKey
    );
    completed.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    return { activeTasks: active, completedTasks: completed, reviewTasks: review };
  }, [tasks, selectedCourse, q, nowMs]);

  const reviewFiles = useMemo(
    () =>
      archives.filter((a) => {
        if (a.status !== "needs_review") return false;
        if (selectedCourse && a.course !== selectedCourse) return false;
        if (!q) return true;
        return (
          a.originalName.toLowerCase().includes(q) ||
          a.suggestedName.toLowerCase().includes(q)
        );
      }),
    [archives, selectedCourse, q]
  );

  const scheduleTasks = useMemo(
    () =>
      tasks.filter((t) => {
        if (selectedCourse && t.courseOrOrg !== selectedCourse) return false;
        if (!q) return true;
        return (
          t.title.toLowerCase().includes(q) ||
          (t.courseOrOrg ?? "").toLowerCase().includes(q)
        );
      }),
    [tasks, selectedCourse, q]
  );

  const scheduleTimetable = useMemo(
    () => (selectedCourse ? timetable.filter((c) => c.course === selectedCourse) : timetable),
    [timetable, selectedCourse]
  );

  async function handleToggleComplete(task: TaskItem) {
    const nextStatus = task.status === "completed" ? "active" : "completed";
    await window.baydesk.updateTask(task.id, { status: nextStatus });
  }

  async function handleApproveTask(task: TaskItem) {
    await window.baydesk.updateTask(task.id, {
      status: "active",
      validationWarnings: [],
    });
    onToast("已采纳", "success");
  }

  async function handlePostponeTask(task: TaskItem, preset: PostponePreset) {
    const prevSnapshot = {
      dueDatetime: task.dueDatetime,
      startDatetime: task.startDatetime ?? null,
      endDatetime: task.endDatetime ?? null,
    };
    const patch = postponeTaskDatetime(task, preset, nowMs);
    await window.baydesk.updateTask(task.id, patch);
    onToast(`延期至 ${patch.dueDatetime}`, "success", {
      label: "撤销",
      onClick: async () => {
        await window.baydesk.updateTask(task.id, prevSnapshot);
      },
    });
  }

  async function handleOpenUrl(url: string) {
    const res = await window.baydesk.openExternalUrl(url);
    if (!res.ok) onToast(res.error ?? "无法打开链接", "warn");
  }

  const handleAddWidget = useCallback(
    (type: FreeWidgetType, config?: GridWidgetConfig) => {
      const next = createGridWidgetInstance(type, gridLayout, undefined, config);
      onChangeGridLayout([...gridLayout, next]);
      setSelectedWidgetId(next.instanceId);
      onSetEditMode(true);
    },
    [gridLayout, onChangeGridLayout, onSetEditMode]
  );

  const handleStartExternalDrag = useCallback(
    (
      type: FreeWidgetType,
      config: GridWidgetConfig | undefined,
      clientX: number,
      clientY: number
    ) => {
      onSetEditMode(true);
      setExternalDrag({ type, config, clientX, clientY });
    },
    [onSetEditMode]
  );

  const handleRemoveItem = useCallback(
    (instanceId: string) => {
      if (gridLayout.length <= 1) return;
      onChangeGridLayout(gridLayout.filter((i) => i.instanceId !== instanceId));
      setSelectedWidgetId((cur) => (cur === instanceId ? null : cur));
    },
    [gridLayout, onChangeGridLayout]
  );

  function renderWidget(item: GridWidgetItem) {
    switch (item.type) {
      case "course":
        return (
          <CourseTileWidget
            item={item}
            courses={courses}
            tasks={tasks}
            archives={archives}
            timetable={timetable}
            selectedCourse={selectedCourse}
            nowMs={nowMs}
            onSelectCourse={onSelectCourse}
            onNavigateToCourses={onNavigateToCourses}
            onNavigateToFiles={onNavigateToFiles}
            onNavigateToSchedule={onNavigateToSchedule}
            onQuickCreate={() => onQuickCreateManual(null)}
          />
        );
      case "todo":
        return (
          <TodoWidget
            item={item}
            activeTasks={activeTasks}
            completedTasks={completedTasks}
            courses={courses}
            eventTags={eventTags}
            nowMs={nowMs}
            selectedTaskId={selectedTaskId}
            onSelectTask={onSelectTask}
            onToggleComplete={handleToggleComplete}
            onPostpone={handlePostponeTask}
            onDelete={onDeleteTask}
            onOpenUrl={handleOpenUrl}
            onQuickCreate={() => onQuickCreateManual(null)}
          />
        );
      case "today":
        return (
          <TodayWidget
            item={item}
            tasks={scheduleTasks}
            timetable={scheduleTimetable}
            nowMs={nowMs}
            onSelectTask={onSelectTask}
            onQuickCreateToday={(ymd) => onQuickCreateManual(ymd)}
          />
        );
      case "schedule":
        return (
          <ScheduleMatrixWidget
            tasks={scheduleTasks}
            timetable={scheduleTimetable}
            courses={courses}
            eventTags={eventTags}
            nowMs={nowMs}
            selectedTaskId={selectedTaskId}
            compactCols={item.w <= 7}
            onSelectTask={onSelectTask}
            onQuickCreateForDate={(ymd) => onQuickCreateManual(ymd)}
            onNavigateToSchedule={onNavigateToSchedule}
            onToast={(msg, tone) => onToast(msg, tone)}
          />
        );
      case "review":
        return (
          <ReviewWidget
            reviewTasks={reviewTasks}
            reviewFiles={reviewFiles}
            onSelectTask={onSelectTask}
            onApproveTask={handleApproveTask}
            onOpenFilesView={onNavigateToFiles}
          />
        );
      case "files":
        return (
          <FilesWidget
            item={item}
            archives={archives}
            inboxItems={inboxItems}
            selectedCourse={selectedCourse}
            onOpenFilesView={onNavigateToFiles}
            onToast={(msg, tone) => onToast(msg, tone)}
          />
        );
      case "note":
        return (
          <NoteWidget
            item={item}
            notes={notes}
            selectedCourse={selectedCourse}
            hasApiKey={hasApiKey}
            onOpenApiSettings={onOpenApiSettings}
            onToast={(msg, tone) => onToast(msg, tone)}
          />
        );
      case "vault":
        return (
          <VaultWidget
            item={item}
            profileFields={profileFields}
            templates={templates}
            onOpenProfileView={onNavigateToProfile}
            onToast={(msg, tone) => onToast(msg, tone)}
          />
        );
      case "workload":
        return (
          <WorkloadWidget
            item={item}
            tasks={scheduleTasks}
            nowMs={nowMs}
            onSelectDay={onNavigateToScheduleDay}
          />
        );
      case "intake":
        return (
          <IntakeWidget
            hasApiKey={hasApiKey}
            onOpenApiSettings={onOpenApiSettings}
            onToast={(msg, tone) => onToast(msg, tone)}
          />
        );
    }
  }

  return (
    <div className="mx-auto min-h-full max-w-[1440px] px-6 pt-1 pb-10">
      <FreeformGrid
        ref={gridRef}
        items={gridLayout}
        editMode={editMode}
        selectedId={selectedWidgetId}
        externalDrag={externalDrag}
        onSelectId={setSelectedWidgetId}
        onEnterEditMode={() => onSetEditMode(true)}
        onChangeLayout={onChangeGridLayout}
        onRemoveItem={handleRemoveItem}
        renderItem={(item) => renderWidget(item)}
      />

      <WidgetDrawer
        open={drawerOpen}
        items={gridLayout}
        courses={courses}
        onClose={() => onSetDrawerOpen(false)}
        onAddWidget={handleAddWidget}
        onStartExternalDrag={handleStartExternalDrag}
        onResetLayout={() => {
          onChangeGridLayout(createDefaultGridLayout());
          setSelectedWidgetId(null);
        }}
      />

      {/* Floating Live Pointer Preview When Dragging a New Widget From Drawer */}
      {externalDrag && (
        <div
          aria-hidden="true"
          style={{
            transform: `translate3d(${externalDrag.clientX - 72}px, ${externalDrag.clientY - 36}px, 0) scale(1.04)`,
          }}
          className="native-widget native-widget-lifted pointer-events-none fixed top-0 left-0 z-50 flex h-[72px] w-[144px] items-center justify-center rounded-[20px] px-4 text-[13px] font-semibold text-[var(--ink-primary)] opacity-92 ring-2 ring-[var(--accent)]"
        >
          {externalDrag.config?.course ?? getFreeWidgetSpec(externalDrag.type).label}
        </div>
      )}
    </div>
  );
};
