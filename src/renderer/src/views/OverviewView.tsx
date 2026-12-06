import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type {
  ArchiveRecord,
  CourseMeta,
  CourseScheduleItem,
  EventTag,
  InboxCandidate,
  PersistedNoticeCandidate,
  ScratchpadNote,
  TaskItem,
} from "../../../shared/types";
import { resolveEventKind } from "../../../shared/eventModel";
import { CourseSetupBanner } from "../components/dashboard/CourseSetupBanner";
import {
  FreeformGrid,
  type ExternalDragPayload,
  type FreeformGridHandle,
} from "../components/dashboard/FreeformGrid";
import { HeroWidget } from "../components/dashboard/HeroWidget";
import {
  CourseTileWidget,
  FilesWidget,
  IntakeWidget,
  NoteWidget,
  ReviewWidget,
  TodayWidget,
  TodoWidget,
} from "../components/dashboard/MinimalWidgets";
import { PendingNoticeBanner } from "../components/dashboard/PendingNoticeBanner";
import { ScheduleMatrixWidget } from "../components/dashboard/ScheduleMatrixWidget";
import { ThreeColumnBoard } from "../components/dashboard/ThreeColumnBoard";
import { WidgetDrawer } from "../components/dashboard/WidgetDrawer";
import { WorkspacePanel } from "../components/dashboard/WorkspacePanel";
import {
  BUILTIN_WORKLOAD_PLUGIN_ID,
  dashboardRegistry,
  getDashboardRegistrySnapshot,
  projectWorkloadTasks,
  subscribeDashboardRegistry,
} from "../lib/dashboardRegistry";
import { getCountdownSummary } from "../lib/datetime";
import {
  createDefaultGridLayout,
  createGridWidgetInstance,
  getFreeWidgetSpec,
  mergeVisibleGridLayoutUpdate,
  partitionGridLayout,
  type FreeWidgetType,
  type GridWidgetConfig,
  type GridWidgetItem,
} from "../lib/gridLayout";
import { postponeTaskDatetime, type PostponePreset } from "../lib/overview";
import { PluginDeclarativeCard } from "../plugins/PluginDeclarativeCard";
import { WorkloadPluginGridCard } from "../plugins/workloadPlugin";

interface OverviewViewProps {
  tasks: TaskItem[];
  archives: ArchiveRecord[];
  inboxItems: InboxCandidate[];
  pendingNoticeCandidates: PersistedNoticeCandidate[];
  timetable: CourseScheduleItem[];
  notes: ScratchpadNote[];
  courses: string[];
  courseMetas?: Record<string, CourseMeta>;
  eventTags: EventTag[];
  hasApiKey: boolean;
  userName?: string;
  searchQuery: string;
  selectedTaskId: string | null;
  gridLayout: GridWidgetItem[];
  enabledWorkspaceModules?: string[];
  editMode: boolean;
  drawerOpen: boolean;
  onSetEditMode: (editing: boolean) => void;
  onSetDrawerOpen: (open: boolean) => void;
  onChangeGridLayout: (next: GridWidgetItem[]) => void;
  onChangeEnabledWorkspaceModules: (next: string[]) => void;
  onOpenCourse: (course: string) => void;
  onSelectTask: (taskId: string) => void;
  onDeleteTask: (task: TaskItem) => void;
  onOpenApiSettings: () => void;
  onOpenPluginSettings: (pluginId?: string) => void;
  onQuickCreateManual: (dateYmd: string | null) => void;
  onNavigateToCourses: () => void;
  onNavigateToFiles: () => void;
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
  pendingNoticeCandidates,
  timetable,
  notes,
  courses,
  courseMetas,
  eventTags,
  hasApiKey,
  userName,
  searchQuery,
  selectedTaskId,
  gridLayout,
  enabledWorkspaceModules,
  editMode,
  drawerOpen,
  onSetEditMode,
  onSetDrawerOpen,
  onChangeGridLayout,
  onChangeEnabledWorkspaceModules,
  onOpenCourse,
  onSelectTask,
  onDeleteTask,
  onOpenApiSettings,
  onOpenPluginSettings,
  onQuickCreateManual,
  onNavigateToCourses,
  onNavigateToFiles,
  onNavigateToSchedule,
  onNavigateToScheduleDay,
  onToast,
}) => {
  const gridRef = useRef<FreeformGridHandle>(null);
  const [selectedWidgetId, setSelectedWidgetId] = useState<string | null>(null);
  const [externalDrag, setExternalDrag] = useState<ExternalDragPayload | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Reactively re-render whenever plugins install, enable, disable, update, or push card state
  const registrySnapshot = useSyncExternalStore(
    subscribeDashboardRegistry,
    getDashboardRegistrySnapshot
  );

  // Separate active registered cards from temporarily-disabled plugin cards preserved in layout
  const visibleGridLayout = useMemo(() => {
    void registrySnapshot.version;
    return partitionGridLayout(gridLayout).visible;
  }, [gridLayout, registrySnapshot.version]);

  const handleVisibleLayoutChange = useCallback(
    (nextVisible: GridWidgetItem[]) => {
      onChangeGridLayout(mergeVisibleGridLayoutUpdate(gridLayout, nextVisible));
    },
    [gridLayout, onChangeGridLayout]
  );

  useEffect(() => {
    const syncNow = () => setNowMs(Date.now());
    const timer = setInterval(syncNow, 30_000);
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

  useEffect(() => {
    if (!editMode || drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onSetEditMode(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editMode, drawerOpen, onSetEditMode]);

  // Global pointer tracking for dragging a widget out of WidgetDrawer onto FreeformGrid
  const externalDragRef = useRef<ExternalDragPayload | null>(null);
  externalDragRef.current = externalDrag;

  useEffect(() => {
    if (!externalDrag) return;
    const onMove = (e: PointerEvent) => {
      setExternalDrag((prev) =>
        prev ? { ...prev, clientX: e.clientX, clientY: e.clientY } : null
      );
    };
    const onUp = (e: PointerEvent) => {
      const current = externalDragRef.current;
      setExternalDrag(null);
      if (current) {
        gridRef.current?.commitExternalDrop({
          ...current,
          clientX: e.clientX,
          clientY: e.clientY,
        });
      }
    };
    const onCancel = () => setExternalDrag(null);
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
    };
  }, [Boolean(externalDrag)]); // eslint-disable-line react-hooks/exhaustive-deps

  const q = searchQuery.trim().toLowerCase();

  const { filteredTasks, activeTasks, completedTasks, reviewTasks } = useMemo(() => {
    const filtered = tasks.filter((t) => {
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

    return {
      filteredTasks: filtered,
      activeTasks: active,
      completedTasks: completed,
      reviewTasks: review,
    };
  }, [tasks, q, nowMs]);

  const reviewFiles = useMemo(
    () =>
      archives.filter((a) => {
        if (a.status !== "needs_review") return false;
        if (!q) return true;
        return (
          a.originalName.toLowerCase().includes(q) ||
          a.suggestedName.toLowerCase().includes(q)
        );
      }),
    [archives, q]
  );

  const handleToggleComplete = useCallback(
    async (task: TaskItem) => {
      if (resolveEventKind(task) === "event") {
        onToast("日程类事件只能到点进行，过时间自动结束", "warn");
        return;
      }
      const nextStatus = task.status === "completed" ? "active" : "completed";
      await window.baydesk.updateTask(task.id, {
        status: nextStatus,
        meta: { ...(task.meta ?? {}), inProgress: false },
      });
    },
    [onToast]
  );

  const handleToggleInProgress = useCallback(
    async (task: TaskItem, nextInProgress: boolean) => {
      if (resolveEventKind(task) === "event") return;
      await window.baydesk.updateTask(task.id, {
        status: "active",
        meta: { ...(task.meta ?? {}), inProgress: nextInProgress },
      });
      onToast(nextInProgress ? `已开始「${task.title}」` : "已移回待做", "success");
    },
    [onToast]
  );

  const handlePostpone = useCallback(
    async (task: TaskItem, preset: PostponePreset) => {
      const patch = postponeTaskDatetime(task, preset, nowMs);
      await window.baydesk.updateTask(task.id, patch);
      onToast("已顺延", "success");
    },
    [nowMs, onToast]
  );

  const handleApproveTask = useCallback(
    async (task: TaskItem) => {
      await window.baydesk.updateTask(task.id, {
        status: "active",
        validationWarnings: [],
      });
      onToast("已采纳", "success");
    },
    [onToast]
  );

  const handleOpenUrl = useCallback((url: string) => {
    void window.baydesk.openExternalUrl(url);
  }, []);

  const handleAddWidget = useCallback(
    (type: FreeWidgetType, config?: GridWidgetConfig) => {
      const spec = getFreeWidgetSpec(type);
      if (!spec.multiInstance && visibleGridLayout.some((i) => i.type === type)) {
        return;
      }
      const nextItem = createGridWidgetInstance(type, visibleGridLayout, undefined, config);
      handleVisibleLayoutChange([...visibleGridLayout, nextItem]);
      setSelectedWidgetId(nextItem.instanceId);
    },
    [visibleGridLayout, handleVisibleLayoutChange]
  );

  const handleRemoveWidget = useCallback(
    (instanceId: string) => {
      handleVisibleLayoutChange(
        visibleGridLayout.filter((i) => i.instanceId !== instanceId)
      );
      setSelectedWidgetId((cur) => (cur === instanceId ? null : cur));
    },
    [visibleGridLayout, handleVisibleLayoutChange]
  );

  const workloadPluginData = useMemo(
    () => ({
      tasks: projectWorkloadTasks(filteredTasks),
      nowMs,
    }),
    [filteredTasks, nowMs]
  );

  const workloadPluginActions = useMemo(
    () => ({
      openScheduleDay: onNavigateToScheduleDay,
      openTask: onSelectTask,
    }),
    [onNavigateToScheduleDay, onSelectTask]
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

  const handleResetLayout = useCallback(() => {
    onChangeGridLayout(createDefaultGridLayout());
    setSelectedWidgetId(null);
    onToast("已恢复默认布局", "success");
  }, [onChangeGridLayout, onToast]);

  const renderWidget = useCallback(
    (item: GridWidgetItem) => {
      void registrySnapshot.version;
      const registeredCard = dashboardRegistry.getCard(item.type);

      // Plugin-contributed dashboard cards (both builtin Workload and external plugins)
      if (registeredCard && registeredCard.source !== "core") {
        if (
          registeredCard.pluginId === BUILTIN_WORKLOAD_PLUGIN_ID &&
          registeredCard.id === "workload"
        ) {
          return (
            <WorkloadPluginGridCard
              widthCols={item.w}
              data={workloadPluginData}
              actions={workloadPluginActions}
            />
          );
        }
        return (
          <PluginDeclarativeCard
            card={registeredCard}
            onOpenPluginConfig={(pid) => onOpenPluginSettings(pid)}
            onToast={(msg, tone) => onToast(msg, tone)}
          />
        );
      }

      switch (item.type) {
        case "board":
          return (
            <ThreeColumnBoard
              item={item}
              tasks={filteredTasks}
              timetable={timetable}
              courses={courses}
              nowMs={nowMs}
              selectedTaskId={selectedTaskId}
              onSelectTask={onSelectTask}
              onToggleComplete={handleToggleComplete}
              onToggleInProgress={handleToggleInProgress}
              onQuickCreate={() => onQuickCreateManual(null)}
            />
          );
        case "workspace":
          return (
            <WorkspacePanel
              tasks={filteredTasks}
              archives={archives}
              inboxItems={inboxItems}
              pendingNoticeCandidates={pendingNoticeCandidates}
              notes={notes}
              courses={courses}
              courseMetas={courseMetas}
              timetable={timetable}
              enabledModuleIds={enabledWorkspaceModules}
              nowMs={nowMs}
              hasApiKey={hasApiKey}
              onChangeEnabledModules={onChangeEnabledWorkspaceModules}
              onOpenApiSettings={onOpenApiSettings}
              onOpenPluginSettings={onOpenPluginSettings}
              onSelectTask={onSelectTask}
              onToggleComplete={handleToggleComplete}
              onToggleInProgress={handleToggleInProgress}
              onApproveTask={handleApproveTask}
              onQuickCreate={(ymd) => onQuickCreateManual(ymd ?? null)}
              onOpenCourse={onOpenCourse}
              onNavigateToCourses={onNavigateToCourses}
              onNavigateToSchedule={onNavigateToSchedule}
              onNavigateToScheduleDay={onNavigateToScheduleDay}
              onOpenFilesView={onNavigateToFiles}
              onToast={(msg, tone) => onToast(msg, tone)}
            />
          );
        case "schedule":
          return (
            <ScheduleMatrixWidget
              tasks={filteredTasks}
              timetable={timetable}
              courses={courses}
              eventTags={eventTags}
              nowMs={nowMs}
              selectedTaskId={selectedTaskId}
              initialMode="3day"
              compact={item.w <= 5}
              onSelectTask={onSelectTask}
              onQuickCreateForDate={(ymd) => onQuickCreateManual(ymd)}
              onNavigateToSchedule={onNavigateToSchedule}
              onToast={(msg, tone) => onToast(msg, tone)}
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
        case "note":
          return (
            <NoteWidget
              item={item}
              notes={notes}
              selectedCourse={null}
              hasApiKey={hasApiKey}
              onOpenApiSettings={onOpenApiSettings}
              onToast={(msg, tone) => onToast(msg, tone)}
            />
          );
        case "course":
          return (
            <CourseTileWidget
              item={item}
              courses={courses}
              tasks={tasks}
              archives={archives}
              timetable={timetable}
              selectedCourse={null}
              nowMs={nowMs}
              onSelectCourse={onOpenCourse}
              onNavigateToCourses={onNavigateToCourses}
              onNavigateToFiles={onNavigateToFiles}
              onNavigateToSchedule={onNavigateToSchedule}
              onQuickCreate={() => onQuickCreateManual(null)}
            />
          );
        case "files":
          return (
            <FilesWidget
              item={item}
              archives={archives}
              inboxItems={inboxItems}
              selectedCourse={null}
              onOpenFilesView={onNavigateToFiles}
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
        case "hero":
          return (
            <HeroWidget
              item={item}
              userName={userName}
              activeTasks={activeTasks}
              scheduleTasks={filteredTasks}
              timetable={timetable}
              reviewTasks={reviewTasks}
              reviewFiles={reviewFiles}
              nowMs={nowMs}
              hasApiKey={hasApiKey}
              onOpenApiSettings={onOpenApiSettings}
              onSelectTask={onSelectTask}
              onOpenFilesView={onNavigateToFiles}
              onToast={(msg, tone) => onToast(msg, tone)}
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
              onPostpone={handlePostpone}
              onDelete={onDeleteTask}
              onOpenUrl={handleOpenUrl}
              onQuickCreate={() => onQuickCreateManual(null)}
            />
          );
        case "today":
          return (
            <TodayWidget
              item={item}
              tasks={filteredTasks}
              timetable={timetable}
              courses={courses}
              nowMs={nowMs}
              onSelectTask={onSelectTask}
              onQuickCreateToday={(ymd) => onQuickCreateManual(ymd)}
              onNavigateToSchedule={onNavigateToSchedule}
            />
          );
        default:
          return null;
      }
    },
    [
      activeTasks,
      archives,
      completedTasks,
      courseMetas,
      courses,
      enabledWorkspaceModules,
      eventTags,
      filteredTasks,
      handleApproveTask,
      handleOpenUrl,
      handlePostpone,
      handleToggleComplete,
      handleToggleInProgress,
      hasApiKey,
      inboxItems,
      notes,
      nowMs,
      onChangeEnabledWorkspaceModules,
      onDeleteTask,
      onNavigateToCourses,
      onNavigateToFiles,
      onNavigateToSchedule,
      onNavigateToScheduleDay,
      onOpenApiSettings,
      onOpenCourse,
      onOpenPluginSettings,
      onQuickCreateManual,
      onSelectTask,
      onToast,
      pendingNoticeCandidates,
      registrySnapshot.version,
      reviewFiles,
      reviewTasks,
      selectedTaskId,
      tasks,
      timetable,
      userName,
      workloadPluginActions,
      workloadPluginData,
    ]
  );

  return (
    <div className="mx-auto max-w-[1460px] px-7 pt-1 pb-8">
      <CourseSetupBanner
        tasks={tasks}
        courses={courses}
        onToast={(msg, tone) => onToast(msg, tone)}
        className="mb-4"
      />

      <PendingNoticeBanner
        candidates={pendingNoticeCandidates}
        onToast={(msg, tone) => onToast(msg, tone)}
        className="mb-4"
      />

      <FreeformGrid
        ref={gridRef}
        items={visibleGridLayout}
        editMode={editMode}
        selectedId={selectedWidgetId}
        externalDrag={externalDrag}
        onSelectId={setSelectedWidgetId}
        onEnterEditMode={() => onSetEditMode(true)}
        onChangeLayout={handleVisibleLayoutChange}
        onRemoveItem={handleRemoveWidget}
        renderItem={(item) => renderWidget(item)}
      />

      <WidgetDrawer
        open={drawerOpen}
        items={visibleGridLayout}
        courses={courses}
        onClose={() => onSetDrawerOpen(false)}
        onAddWidget={handleAddWidget}
        onStartExternalDrag={handleStartExternalDrag}
        onResetLayout={handleResetLayout}
      />

      {externalDrag && (
        <div
          aria-hidden="true"
          style={{
            transform: `translate3d(${externalDrag.clientX + 12}px, ${externalDrag.clientY + 12}px, 0)`,
          }}
          className="pointer-events-none fixed top-0 left-0 z-[70] rounded-full bg-[var(--accent)] px-3 py-1 text-[12px] font-semibold text-[var(--on-accent)] shadow-[var(--shadow-md)]"
        >
          {externalDrag.config?.course ?? getFreeWidgetSpec(externalDrag.type).label}
        </div>
      )}
    </div>
  );
};
