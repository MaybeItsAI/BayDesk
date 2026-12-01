import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Minus,
  Moon,
  Plus,
  RotateCcw,
  Search,
  Settings,
  SlidersHorizontal,
  Square,
  Sun,
  X,
} from "lucide-react";
import type { AppStateSnapshot, TaskItem } from "../../shared/types";
import { isCourseTask } from "../../shared/courseFilter";
import { CreateModal, type CreateModalTab } from "./components/CreateModal";
import { QuickLauncher } from "./components/QuickLauncher";
import { SettingsModal, type SettingsTab } from "./components/SettingsModal";
import { ShortcutHelpDialog } from "./components/ShortcutHelpDialog";
import { Sidebar, type NavKey } from "./components/Sidebar";
import { TaskInspector } from "./components/TaskInspector";
import { APP_SHORTCUT_DEFS, bindAppShortcuts } from "./lib/appShortcuts";
import { getTonalSurface } from "./lib/palette";
import {
  applyUiPreferencesToDocument,
  loadUiPreferences,
  saveUiPreferences,
  type UiPreferences,
} from "./lib/preferences";
import { resolveSearchEscapeAction } from "./lib/shortcut";
import {
  applyThemeToDocument,
  loadThemePreference,
  resolveDarkState,
  saveThemePreference,
  type ThemePreference,
} from "./lib/theme";
import { usePresence, useStickyValue } from "./lib/usePresence";
import { useShortcuts } from "./lib/useShortcuts";
import { CourseHubView } from "./views/CourseHubView";
import { FilesView } from "./views/FilesView";
import { OverviewView } from "./views/OverviewView";
import { ProfileView } from "./views/ProfileView";
import { ScheduleView } from "./views/ScheduleView";

interface ToastState {
  msg: string;
  tone: "success" | "warn" | "error";
  action?: { label: string; onClick: () => void };
}

function RestoreWindowIcon() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="none"
      aria-hidden="true"
      className="h-3 w-3"
    >
      <rect
        x="1.5"
        y="3.5"
        width="7"
        height="7"
        rx="0.9"
        stroke="currentColor"
        strokeWidth="1.25"
      />
      <path
        d="M3.5 3.5V2.4c0-.5.4-.9.9-.9h5.2c.5 0 .9.4.9.9v5.2c0 .5-.4.9-.9.9H8.5"
        stroke="currentColor"
        strokeWidth="1.25"
      />
    </svg>
  );
}

export default function App() {
  const isLauncher =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("mode") === "launcher";

  const platform =
    typeof window !== "undefined" && window.baydesk?.platform
      ? window.baydesk.platform
      : "linux";
  const isMac = platform === "darwin";

  const [uiPrefs, setUiPrefs] = useState<UiPreferences>(() => loadUiPreferences());
  const [state, setState] = useState<AppStateSnapshot | null>(null);
  const [nav, setNav] = useState<NavKey>(() => loadUiPreferences().defaultNav);
  const [selectedCourse, setSelectedCourse] = useState<string | null>(null);
  const [scheduleFocusDay, setScheduleFocusDay] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createModalTab, setCreateModalTab] = useState<CreateModalTab>("notice");
  const [createModalDate, setCreateModalDate] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shortcutsHelpOpen, setShortcutsHelpOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] =
    useState<SettingsTab>("appearance");
  const [theme, setTheme] = useState<ThemePreference>(() => loadThemePreference());
  const [isMaximized, setIsMaximized] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  // Freeform 2D desktop controls
  const [dashboardEditMode, setDashboardEditMode] = useState(false);
  const [widgetDrawerOpen, setWidgetDrawerOpen] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [searchFocused, setSearchFocused] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [mainScrolled, setMainScrolled] = useState(false);

  const searchExpanded = searchOpen || searchFocused || searchQuery.length > 0;

  function openAndFocusSearch(selectAll = false) {
    setSearchOpen(true);
    requestAnimationFrame(() => {
      searchInputRef.current?.focus();
      if (selectAll) {
        searchInputRef.current?.select();
      }
    });
  }

  useEffect(() => {
    setMainScrolled(false);
    if (mainRef.current) {
      mainRef.current.scrollTop = 0;
    }
  }, [nav]);

  const toastPresence = usePresence(toast !== null, 240);
  const renderedToast = useStickyValue(toast, toastPresence.mounted);

  const overlayOpen =
    createModalOpen ||
    settingsOpen ||
    shortcutsHelpOpen ||
    widgetDrawerOpen ||
    selectedTaskId !== null;

  useEffect(() => {
    document.documentElement.dataset.platform = platform;
    document.documentElement.dataset.launcher = isLauncher ? "true" : "false";
  }, [platform, isLauncher]);

  useEffect(() => {
    applyUiPreferencesToDocument(uiPrefs);
  }, [uiPrefs]);

  useEffect(() => {
    applyThemeToDocument(theme);
    if (!isLauncher) {
      window.baydesk.syncTheme(theme);
    }
    if (theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = () => applyThemeToDocument("system");
    mq.addEventListener("change", listener);
    return () => mq.removeEventListener("change", listener);
  }, [theme, isLauncher]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.storageArea && e.storageArea !== window.localStorage) return;
      if (e.key === null || e.key === "baydesk-theme") {
        setTheme(loadThemePreference());
      }
      if (e.key === null || e.key === "baydesk-ui-preferences") {
        setUiPrefs(loadUiPreferences());
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    if (isLauncher) return;
    window.baydesk.getState().then(setState);
    window.baydesk.isWindowMaximized().then(setIsMaximized);
    const unsubState = window.baydesk.onStateChanged(setState);
    const unsubMax = window.baydesk.onWindowMaximizedChanged(setIsMaximized);
    const unsubFocusTask = window.baydesk.onFocusTask((taskId) => {
      setNav((cur) => (cur === "schedule" || cur === "courses" ? cur : "overview"));
      setSelectedCourse(null);
      setSelectedTaskId(taskId);
    });
    const unsubFocusNav = window.baydesk.onFocusNav((nextNav) => {
      if (nextNav === "timeline" || nextNav === "calendar") {
        setNav("schedule");
        return;
      }
      if (
        nextNav === "overview" ||
        nextNav === "courses" ||
        nextNav === "schedule" ||
        nextNav === "files" ||
        nextNav === "profile"
      ) {
        setNav(nextNav);
      }
    });
    return () => {
      unsubState();
      unsubMax();
      unsubFocusTask();
      unsubFocusNav();
    };
  }, [isLauncher]);

  function openCreateModal(tab: CreateModalTab = "notice", dateYmd: string | null = null) {
    setCreateModalTab(tab);
    setCreateModalDate(dateYmd);
    setCreateModalOpen(true);
  }

  const shortcuts = bindAppShortcuts({
    createNew: () => openCreateModal("notice", null),
    openSettings: () => {
      if (createModalOpen || shortcutsHelpOpen || selectedTaskId !== null) return;
      if (settingsOpen) {
        setSettingsOpen(false);
      } else {
        openSettings("appearance");
      }
    },
    focusSearch: () => openAndFocusSearch(false),
    focusSearchSlash: () => openAndFocusSearch(true),
    prevCategory: () => cycleCategory(-1),
    nextCategory: () => cycleCategory(1),
    showShortcuts: () => {
      if (createModalOpen || settingsOpen || selectedTaskId !== null) return;
      setShortcutsHelpOpen((prev) => !prev);
    },
  });

  useShortcuts(shortcuts, { overlayOpen }, !isLauncher);

  const inspectedTask = useMemo(() => {
    if (!state || !selectedTaskId) return null;
    return state.tasks.find((t) => t.id === selectedTaskId) ?? null;
  }, [state, selectedTaskId]);

  const courseTaskCounts = useMemo(() => {
    const counts = new Map<string, number>();
    if (!state) return counts;
    for (const task of state.tasks) {
      if (task.status === "completed" || !isCourseTask(task) || !task.courseOrOrg) continue;
      counts.set(task.courseOrOrg, (counts.get(task.courseOrOrg) ?? 0) + 1);
    }
    return counts;
  }, [state]);

  const userDisplayName = useMemo(() => {
    if (!state) return undefined;
    const f =
      state.profileFields.find(
        (x) => x.key === "STUDENT_NAME" && x.value.trim().length > 0
      ) ??
      state.profileFields.find(
        (x) => !x.sensitive && x.label.includes("姓名") && x.value.trim().length > 0
      );
    return f?.value.trim();
  }, [state]);

  if (isLauncher) {
    return <QuickLauncher />;
  }

  function openSettings(tab: SettingsTab = "appearance") {
    setSettingsInitialTab(tab);
    setSettingsOpen(true);
  }

  function handleChangeTheme(next: ThemePreference) {
    setTheme(next);
    saveThemePreference(next);
  }

  function handleChangePrefs(patch: Partial<UiPreferences>) {
    setUiPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveUiPreferences(next);
      return next;
    });
    if (patch.showCoursesInSidebar === false) {
      setSelectedCourse(null);
    }
  }

  function toggleTheme() {
    const currentlyDark = resolveDarkState(theme);
    handleChangeTheme(currentlyDark ? "light" : "dark");
  }

  function showToast(
    msg: string,
    tone: "success" | "warn" | "error" = "success",
    action?: { label: string; onClick: () => void }
  ) {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ msg, tone, action });
    toastTimerRef.current = setTimeout(
      () => {
        toastTimerRef.current = null;
        setToast(null);
      },
      action ? 5200 : 2400
    );
  }

  async function handleDeleteTaskWithUndo(task: TaskItem) {
    await window.baydesk.deleteTask(task.id);
    showToast(`已删除 ${task.title}`, "warn", {
      label: "撤销",
      onClick: async () => {
        await window.baydesk.restoreTask(task);
        showToast("已恢复", "success");
      },
    });
  }

  async function handleTopUndo() {
    const res = await window.baydesk.undoArchive();
    if (res.ok) {
      showToast("已撤销归档", "success");
    } else {
      showToast(res.error ?? "无法撤销", "warn");
    }
  }

  function cycleCategory(delta: 1 | -1) {
    if (!uiPrefs.showCoursesInSidebar) return;
    const categories: Array<string | null> = [
      null,
      ...(state?.settings.courses ?? []),
    ];
    if (categories.length <= 1) return;
    const current = categories.indexOf(selectedCourse);
    const next =
      categories[(current + delta + categories.length) % categories.length];
    setSelectedCourse(next);
    if (next && nav === "profile") setNav("overview");
  }

  function handleSelectNav(nextNav: NavKey) {
    if (nextNav === "courses" && nav === "courses" && selectedCourse) {
      setSelectedCourse(null);
    }
    if (nextNav !== "schedule") {
      setScheduleFocusDay(null);
    }
    if (nextNav !== "overview") {
      setDashboardEditMode(false);
      setWidgetDrawerOpen(false);
    }
    setNav(nextNav);
  }

  function handleToggleCourse(course: string) {
    const next = selectedCourse === course ? null : course;
    setSelectedCourse(next);
    if (next && nav === "profile") {
      setNav("overview");
    }
  }

  if (!state) {
    return (
      <div className="flex h-full items-center justify-center bg-[var(--surface-app)] text-[13px] text-[var(--ink-faint)] select-none">
        载入中…
      </div>
    );
  }

  const isDark = resolveDarkState(theme);
  const pendingReviewTasksCount = state.tasks.filter(
    (t) => t.status === "needs_review"
  ).length;
  const pendingReviewFilesCount =
    state.archives.filter((a) => a.status === "needs_review").length +
    (state.inboxItems?.length ?? 0);

  const selectedCourseTonal = selectedCourse
    ? getTonalSurface(selectedCourse, state.settings.courses)
    : null;

  const navTitleMap: Record<NavKey, string> = {
    overview: "看板",
    courses: "课程",
    schedule: "日程",
    files: "文件",
    profile: "资料",
  };

  const searchBar = (
    <div
      style={{
        transition:
          "width 260ms var(--ease-apple-out), background-color 200ms ease, box-shadow 200ms ease, border-color 200ms ease",
      }}
      className={`no-drag relative flex h-[34px] items-center overflow-hidden rounded-full border border-[var(--widget-edge)] bg-[var(--surface-card)] shadow-[var(--shadow-pill)] ${
        searchExpanded
          ? "w-[224px] ring-2 ring-[var(--accent-soft-strong)]"
          : "w-[34px] hover:bg-[var(--surface-subtle)]"
      }`}
    >
      <button
        type="button"
        onClick={() => openAndFocusSearch(false)}
        tabIndex={searchExpanded ? -1 : 0}
        title="搜索 (/)"
        aria-label="搜索"
        className={`flex h-[34px] w-[34px] shrink-0 cursor-pointer items-center justify-center text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)] ${
          searchExpanded ? "pointer-events-none text-[var(--ink-faint)]" : ""
        }`}
      >
        <Search className="h-[15px] w-[15px]" strokeWidth={2} />
      </button>

      <input
        ref={searchInputRef}
        value={searchQuery}
        onChange={(e) => setSearchQuery(e.target.value)}
        onFocus={() => {
          setSearchFocused(true);
          setSearchOpen(true);
        }}
        onBlur={() => {
          setSearchFocused(false);
          if (!searchQuery.trim()) {
            setSearchOpen(false);
          }
        }}
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          if (e.nativeEvent.isComposing) return;
          e.preventDefault();
          const action = resolveSearchEscapeAction(searchQuery);
          if (action === "clear") {
            setSearchQuery("");
          } else {
            setSearchOpen(false);
            e.currentTarget.blur();
          }
        }}
        placeholder="搜索"
        aria-keyshortcuts="/ Escape"
        aria-label="搜索"
        tabIndex={searchExpanded ? 0 : -1}
        className={`h-full min-w-0 bg-transparent text-[12.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-faint)] transition-opacity duration-180 focus:outline-none ${
          searchExpanded
            ? `flex-1 opacity-100 ${searchQuery ? "pr-8" : "pr-3.5"}`
            : "pointer-events-none w-0 opacity-0"
        }`}
      />

      {searchQuery && (
        <button
          type="button"
          onClick={() => {
            setSearchQuery("");
            searchInputRef.current?.focus();
          }}
          onMouseDown={(e) => e.preventDefault()}
          aria-label="清空"
          className="absolute right-1.5 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-tonal)]"
        >
          <X className="h-3.5 w-3.5" strokeWidth={2} />
        </button>
      )}
    </div>
  );

  return (
    <div className="flex h-full overflow-hidden bg-[var(--surface-app)] text-[var(--ink-primary)] transition-colors duration-250">
      <Sidebar
        nav={nav}
        isMac={isMac}
        courses={state.settings.courses}
        courseTaskCounts={courseTaskCounts}
        selectedCourse={selectedCourse}
        showCourses={uiPrefs.showCoursesInSidebar}
        pendingReviewTasksCount={pendingReviewTasksCount}
        pendingReviewFilesCount={pendingReviewFilesCount}
        hasApiKey={state.settings.ai.hasApiKey}
        settingsOpen={settingsOpen}
        launcherShortcut={state.settings.shortcut}
        userDisplayName={userDisplayName}
        onSelectNav={handleSelectNav}
        onToggleCourse={handleToggleCourse}
        onClearCourse={() => setSelectedCourse(null)}
        onOpenCreate={() => openCreateModal("notice", null)}
        onOpenSettings={() => openSettings("appearance")}
        onOpenShortcutsHelp={() => setShortcutsHelpOpen(true)}
        onToggleLauncher={() => window.baydesk.toggleLauncher()}
        onToggleMaximize={() => window.baydesk.toggleMaximizeWindow()}
      />

      {/* Right Calm Canvas with Floating Scroll-Aware Frosted Header */}
      <div className="relative flex min-w-0 flex-1 flex-col bg-[var(--surface-app)]">
        {/* Scroll-Aware Frosted Glass Header */}
        <header
          data-scrolled={mainScrolled ? "true" : "false"}
          onDoubleClick={() => window.baydesk.toggleMaximizeWindow()}
          className={`app-header-frosted drag-region absolute inset-x-0 top-0 z-30 flex h-[58px] items-center justify-between gap-4 pl-6 select-none ${
            isMac ? "pr-6" : "pr-1"
          }`}
        >
          <div className="no-drag flex min-w-0 items-center gap-2.5">
            <h1 className="text-[20px] font-bold tracking-[-0.028em] text-[var(--ink-primary)]">
              {navTitleMap[nav]}
            </h1>
            {selectedCourse && selectedCourseTonal && nav !== "profile" && (
              <button
                type="button"
                onClick={() => setSelectedCourse(null)}
                style={{
                  backgroundColor: selectedCourseTonal.bg,
                  color: selectedCourseTonal.ink,
                }}
                className="apple-press inline-flex h-[26px] items-center gap-1 rounded-full px-2.5 text-[12px] font-semibold transition-opacity hover:opacity-85 cursor-pointer"
              >
                <span className="max-w-[140px] truncate">{selectedCourse}</span>
                <X className="h-3 w-3" strokeWidth={2.4} />
              </button>
            )}
          </div>

          {/* Right Minimal Native Utilities */}
          <div className="no-drag flex h-full shrink-0 items-center">
            <div className="flex items-center gap-1.5 pr-2">
              {searchBar}

              {state.canUndoArchive && (
                <button
                  type="button"
                  onClick={handleTopUndo}
                  className="btn-secondary btn-sm apple-press"
                >
                  <RotateCcw className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={2} />
                  <span>撤销</span>
                </button>
              )}

              {nav === "overview" && (
                <>
                  <button
                    type="button"
                    onClick={() => setWidgetDrawerOpen((v) => !v)}
                    title="添加小组件"
                    aria-label="添加小组件"
                    className={`apple-press flex h-[34px] w-[34px] items-center justify-center rounded-full border shadow-[var(--shadow-pill)] cursor-pointer ${
                      widgetDrawerOpen
                        ? "border-transparent bg-[var(--accent)] text-white"
                        : "border-[var(--widget-edge)] bg-[var(--surface-card)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    <Plus
                      className={`h-4 w-4 transition-transform duration-250 ${
                        widgetDrawerOpen ? "rotate-45" : "rotate-0"
                      }`}
                      strokeWidth={2.2}
                    />
                  </button>

                  {dashboardEditMode ? (
                    <button
                      type="button"
                      onClick={() => {
                        setDashboardEditMode(false);
                        setWidgetDrawerOpen(false);
                      }}
                      className="btn-primary apple-press !h-[34px] !px-3.5 !text-[12.5px]"
                    >
                      <Check className="h-3.5 w-3.5" strokeWidth={2.4} />
                      <span>完成</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setDashboardEditMode(true)}
                      title="编辑布局"
                      aria-label="编辑布局"
                      className="apple-press flex h-[34px] w-[34px] items-center justify-center rounded-full border border-[var(--widget-edge)] bg-[var(--surface-card)] text-[var(--ink-secondary)] shadow-[var(--shadow-pill)] hover:text-[var(--ink-primary)] cursor-pointer"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={2} />
                    </button>
                  )}
                </>
              )}

              <button
                type="button"
                onClick={toggleTheme}
                aria-label={isDark ? "浅色" : "深色"}
                className="apple-press flex h-[34px] w-[34px] items-center justify-center rounded-full border border-[var(--widget-edge)] bg-[var(--surface-card)] text-[var(--ink-secondary)] shadow-[var(--shadow-pill)] hover:text-[var(--ink-primary)] cursor-pointer"
              >
                {isDark ? (
                  <Sun className="h-[15px] w-[15px]" strokeWidth={1.9} />
                ) : (
                  <Moon className="h-[15px] w-[15px]" strokeWidth={1.9} />
                )}
              </button>

              <button
                type="button"
                onClick={() => openSettings("appearance")}
                aria-label="设置"
                className="apple-press flex h-[34px] w-[34px] items-center justify-center rounded-full border border-[var(--widget-edge)] bg-[var(--surface-card)] text-[var(--ink-secondary)] shadow-[var(--shadow-pill)] hover:text-[var(--ink-primary)] cursor-pointer"
              >
                <Settings className="h-[15px] w-[15px]" strokeWidth={1.9} />
              </button>
            </div>

            {!isMac && (
              <div className="flex h-full items-start pt-1.5 pr-1">
                <button
                  type="button"
                  onClick={() => window.baydesk.minimizeWindow()}
                  aria-label="最小化"
                  className="flex h-8 w-9 items-center justify-center rounded-[8px] text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  <Minus className="h-4 w-4" strokeWidth={1.7} />
                </button>
                <button
                  type="button"
                  onClick={() => window.baydesk.toggleMaximizeWindow()}
                  aria-label={isMaximized ? "还原" : "最大化"}
                  className="flex h-8 w-9 items-center justify-center rounded-[8px] text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  {isMaximized ? (
                    <RestoreWindowIcon />
                  ) : (
                    <Square className="h-3 w-3" strokeWidth={1.8} />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => window.baydesk.closeWindow()}
                  aria-label="关闭"
                  className="flex h-8 w-9 items-center justify-center rounded-[8px] text-[var(--ink-muted)] transition-colors hover:bg-[#e81123] hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" strokeWidth={1.75} />
                </button>
              </div>
            )}
          </div>
        </header>

        {/* Workspace Scrolling Underneath Frosted Header */}
        <main
          ref={mainRef}
          onScroll={(e) => {
            const scrolled = e.currentTarget.scrollTop > 8;
            if (scrolled !== mainScrolled) {
              setMainScrolled(scrolled);
            }
          }}
          className="h-full min-h-0 flex-1 overflow-y-auto bg-[var(--surface-app)] pt-[58px]"
        >
          <div key={nav} className="ui-view-enter min-h-full">
            {nav === "overview" && (
              <OverviewView
                tasks={state.tasks}
                archives={state.archives}
                inboxItems={state.inboxItems ?? []}
                timetable={state.timetable ?? []}
                notes={state.notes ?? []}
                profileFields={state.profileFields}
                templates={state.templates}
                courses={state.settings.courses}
                eventTags={state.settings.eventTags}
                gridLayout={uiPrefs.gridLayout}
                hasApiKey={state.settings.ai.hasApiKey}
                selectedCourse={selectedCourse}
                searchQuery={searchQuery}
                selectedTaskId={selectedTaskId}
                editMode={dashboardEditMode}
                drawerOpen={widgetDrawerOpen}
                onSetEditMode={setDashboardEditMode}
                onSetDrawerOpen={setWidgetDrawerOpen}
                onChangeGridLayout={(gridLayout) => handleChangePrefs({ gridLayout })}
                onSelectCourse={handleToggleCourse}
                onSelectTask={(id) => setSelectedTaskId(id)}
                onDeleteTask={handleDeleteTaskWithUndo}
                onOpenApiSettings={() => openSettings("api")}
                onQuickCreateManual={(dateKey) => openCreateModal("notice", dateKey)}
                onNavigateToCourses={() => setNav("courses")}
                onNavigateToFiles={() => setNav("files")}
                onNavigateToProfile={() => setNav("profile")}
                onNavigateToSchedule={() => setNav("schedule")}
                onNavigateToScheduleDay={(dateKey) => {
                  setScheduleFocusDay(dateKey);
                  setNav("schedule");
                }}
                onToast={showToast}
              />
            )}

            {nav === "courses" && (
              <CourseHubView
                courses={state.settings.courses}
                tasks={state.tasks}
                archives={state.archives}
                timetable={state.timetable ?? []}
                notes={state.notes ?? []}
                eventTags={state.settings.eventTags}
                selectedCourse={selectedCourse}
                searchQuery={searchQuery}
                selectedTaskId={selectedTaskId}
                onSelectCourse={setSelectedCourse}
                onSelectTask={(id) => setSelectedTaskId(id)}
                onQuickCreateManual={() => openCreateModal("notice", null)}
                onOpenSettingsCourses={() => openSettings("tags")}
                onToast={showToast}
              />
            )}

            {nav === "schedule" && (
              <ScheduleView
                tasks={state.tasks}
                timetable={state.timetable ?? []}
                courses={state.settings.courses}
                eventTags={state.settings.eventTags}
                selectedCourse={selectedCourse}
                searchQuery={searchQuery}
                selectedTaskId={selectedTaskId}
                initialDayKey={scheduleFocusDay}
                onSelectTask={(id) => setSelectedTaskId(id)}
                onQuickCreateForDate={(dateKey) => openCreateModal("notice", dateKey)}
                onClearCourseFilter={() => setSelectedCourse(null)}
                onToast={showToast}
              />
            )}

            {nav === "files" && (
              <FilesView
                archives={state.archives}
                inboxItems={state.inboxItems ?? []}
                courses={state.settings.courses}
                selectedCourse={selectedCourse}
                searchQuery={searchQuery}
                onSelectCourse={setSelectedCourse}
                onToast={showToast}
              />
            )}

            {nav === "profile" && (
              <ProfileView
                fields={state.profileFields}
                templates={state.templates}
                searchQuery={searchQuery}
                onToast={showToast}
              />
            )}
          </div>
        </main>
      </div>

      <TaskInspector
        task={inspectedTask}
        courses={state.settings.courses}
        eventTags={state.settings.eventTags}
        defaultRemindMinutes={state.settings.defaultRemindMinutes}
        onClose={() => setSelectedTaskId(null)}
        onDeleteTask={handleDeleteTaskWithUndo}
        onToast={showToast}
      />

      <CreateModal
        open={createModalOpen}
        initialTab={createModalTab}
        initialDate={createModalDate}
        hasApiKey={state.settings.ai.hasApiKey}
        courses={state.settings.courses}
        eventTags={state.settings.eventTags}
        defaultRemindMinutes={state.settings.defaultRemindMinutes}
        onClose={() => setCreateModalOpen(false)}
        onOpenSettings={() => openSettings("api")}
        onToast={showToast}
      />

      <SettingsModal
        open={settingsOpen}
        initialTab={settingsInitialTab}
        settings={state.settings}
        theme={theme}
        prefs={uiPrefs}
        isMac={isMac}
        platform={platform}
        onClose={() => setSettingsOpen(false)}
        onChangeTheme={handleChangeTheme}
        onChangePrefs={handleChangePrefs}
        onToast={showToast}
      />

      <ShortcutHelpDialog
        open={shortcutsHelpOpen}
        shortcuts={APP_SHORTCUT_DEFS}
        isMac={isMac}
        onClose={() => setShortcutsHelpOpen(false)}
      />

      {toastPresence.mounted && renderedToast && (
        <div
          data-visible={toastPresence.visible ? "true" : "false"}
          className="ui-toast-pill fixed bottom-5 left-1/2 z-50 flex max-w-md items-center gap-2 rounded-full px-4 py-2 text-[12.5px] font-medium text-[var(--ink-primary)] select-none"
        >
          {renderedToast.tone === "success" ? (
            <CheckCircle2
              className="h-3.5 w-3.5 shrink-0 text-[var(--tone-success-ink)]"
              strokeWidth={2}
            />
          ) : renderedToast.tone === "warn" ? (
            <AlertCircle
              className="h-3.5 w-3.5 shrink-0 text-[var(--tone-amber-ink)]"
              strokeWidth={2}
            />
          ) : (
            <AlertCircle
              className="h-3.5 w-3.5 shrink-0 text-[var(--tone-danger-ink)]"
              strokeWidth={2}
            />
          )}
          <span className="truncate">{renderedToast.msg}</span>
          {renderedToast.action && (
            <button
              type="button"
              onClick={() => {
                const fn = renderedToast.action?.onClick;
                setToast(null);
                fn?.();
              }}
              className="apple-press shrink-0 rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11.5px] font-semibold text-[var(--accent-ink)] cursor-pointer"
            >
              {renderedToast.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
