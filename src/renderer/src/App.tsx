import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Minus,
  Moon,
  RotateCcw,
  Search,
  Square,
  Sun,
  X,
} from "lucide-react";
import type { AppStateSnapshot } from "../../shared/types";
import { CreateModal } from "./components/CreateModal";
import { QuickLauncher } from "./components/QuickLauncher";
import { SettingsModal, type SettingsTab } from "./components/SettingsModal";
import { ShortcutHelpDialog } from "./components/ShortcutHelpDialog";
import { Sidebar, type NavKey } from "./components/Sidebar";
import { TaskInspector } from "./components/TaskInspector";
import { APP_SHORTCUT_DEFS, bindAppShortcuts } from "./lib/appShortcuts";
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
import { useShortcuts } from "./lib/useShortcuts";
import { CalendarView } from "./views/CalendarView";
import { FilesView } from "./views/FilesView";
import { OverviewView } from "./views/OverviewView";
import { ProfileView } from "./views/ProfileView";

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
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shortcutsHelpOpen, setShortcutsHelpOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] =
    useState<SettingsTab>("appearance");
  const [theme, setTheme] = useState<ThemePreference>(() => loadThemePreference());
  const [isMaximized, setIsMaximized] = useState(false);
  const [toast, setToast] = useState<{
    msg: string;
    tone: "success" | "warn" | "error";
  } | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const [searchFocused, setSearchFocused] = useState(false);

  const overlayOpen =
    createModalOpen ||
    settingsOpen ||
    shortcutsHelpOpen ||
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
      setNav((cur) => (cur === "calendar" ? cur : "overview"));
      setSelectedCourse(null);
      setSelectedTaskId(taskId);
    });
    return () => {
      unsubState();
      unsubMax();
      unsubFocusTask();
    };
  }, [isLauncher]);

  const shortcuts = bindAppShortcuts({
    createNew: () => setCreateModalOpen(true),
    openSettings: () => {
      if (createModalOpen || shortcutsHelpOpen || selectedTaskId !== null) return;
      if (settingsOpen) {
        setSettingsOpen(false);
      } else {
        openSettings("appearance");
      }
    },
    focusSearch: () => searchInputRef.current?.focus(),
    focusSearchSlash: () => {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    },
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
      if (task.status === "completed" || !task.courseOrOrg) continue;
      counts.set(task.courseOrOrg, (counts.get(task.courseOrOrg) ?? 0) + 1);
    }
    return counts;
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

  function showToast(msg: string, tone: "success" | "warn" | "error" = "success") {
    setToast({ msg, tone });
    setTimeout(() => {
      setToast((cur) => (cur?.msg === msg ? null : cur));
    }, 2800);
  }

  async function handleTopUndo() {
    const res = await window.baydesk.undoArchive();
    if (res.ok) {
      showToast("已撤销最近归档", "success");
    } else {
      showToast(res.error ?? "暂无可撤销记录", "warn");
    }
  }

  function cycleCategory(delta: 1 | -1) {
    if (!uiPrefs.showCoursesInSidebar) return;
    const categories: Array<string | null> = [
      null,
      ...(state?.settings.courses ?? []),
    ];
    if (categories.length <= 1) {
      showToast("暂无课程分类，可在设置中添加", "warn");
      return;
    }
    const current = categories.indexOf(selectedCourse);
    const next =
      categories[(current + delta + categories.length) % categories.length];
    setSelectedCourse(next);
    if (next && nav === "profile") setNav("overview");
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
      <div className="flex h-full items-center justify-center bg-[var(--surface-canvas)] text-[13.5px] text-[var(--ink-muted)] select-none">
        正在载入…
      </div>
    );
  }

  const isDark = resolveDarkState(theme);
  const pendingReviewTasksCount = state.tasks.filter(
    (t) => t.status === "needs_review"
  ).length;
  const pendingReviewFilesCount = state.archives.filter(
    (a) => a.status === "needs_review"
  ).length;

  return (
    <div className="flex h-full overflow-hidden bg-[var(--surface-canvas)] text-[var(--ink-primary)]">
      {/* Left Navigation Sidebar */}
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
        onSelectNav={setNav}
        onToggleCourse={handleToggleCourse}
        onClearCourse={() => setSelectedCourse(null)}
        onOpenCreate={() => setCreateModalOpen(true)}
        onOpenSettings={() => openSettings("appearance")}
        onOpenShortcutsHelp={() => setShortcutsHelpOpen(true)}
        onToggleLauncher={() => window.baydesk.toggleLauncher()}
        onToggleMaximize={() => window.baydesk.toggleMaximizeWindow()}
      />

      {/* Right Full-Bleed Workspace */}
      <div className="flex min-w-0 flex-1 flex-col bg-[var(--surface-canvas)]">
        {/* Slim Native Desktop Top Header */}
        <header
          onDoubleClick={() => window.baydesk.toggleMaximizeWindow()}
          className={`drag-region flex h-[52px] shrink-0 items-center justify-between gap-4 border-b border-[var(--border-subtle)] bg-[var(--surface-canvas)] pl-6 select-none ${
            isMac ? "pr-5" : "pr-0"
          }`}
        >
          {/* Compact Search Bar */}
          <div className="no-drag relative flex w-full max-w-[340px] items-center">
            <Search
              className="pointer-events-none absolute left-3 h-[15px] w-[15px] text-[var(--ink-faint)]"
              strokeWidth={1.9}
            />
            <input
              ref={searchInputRef}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setSearchFocused(false)}
              onKeyDown={(e) => {
                if (e.key !== "Escape") return;
                if (e.nativeEvent.isComposing) return;
                e.preventDefault();
                const action = resolveSearchEscapeAction(searchQuery);
                if (action === "clear") {
                  setSearchQuery("");
                } else {
                  e.currentTarget.blur();
                }
              }}
              placeholder="搜索日程、课程或文件…"
              aria-keyshortcuts="/ Escape"
              aria-label="搜索日程、课程或文件（按 / 聚焦）"
              className={`h-[34px] w-full rounded-[8px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] pl-9 text-[13px] text-[var(--ink-primary)] placeholder:text-[var(--ink-faint)] transition-all focus:border-[var(--accent)] focus:bg-[var(--surface-canvas)] focus:shadow-[0_0_0_3px_var(--accent-soft)] focus:outline-none ${
                searchFocused
                  ? searchQuery
                    ? "pr-8"
                    : "pr-3"
                  : searchQuery
                    ? "pr-14"
                    : "pr-9"
              }`}
            />
            <div className="absolute right-1.5 flex items-center gap-1">
              {!searchFocused && (
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label="按斜杠键聚焦搜索栏"
                  title="按 / 聚焦搜索栏"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    searchInputRef.current?.focus();
                  }}
                  className="flex h-5 min-w-5 cursor-pointer items-center justify-center rounded-[5px] border border-[var(--border-default)] bg-[var(--surface-canvas)] px-1.5 font-sans text-[10.5px] leading-none font-medium text-[var(--ink-faint)] transition-colors hover:text-[var(--ink-primary)]"
                >
                  <kbd className="font-sans">/</kbd>
                </button>
              )}
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  onMouseDown={(e) => e.preventDefault()}
                  aria-label="清空搜索"
                  className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-[6px] text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)]"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={2} />
                </button>
              )}
            </div>
          </div>

          {/* Right Utilities + Native Caption Controls */}
          <div className="no-drag flex h-full shrink-0 items-center">
            <div className="flex items-center gap-1.5 pr-2">
              {state.canUndoArchive && (
                <button
                  type="button"
                  onClick={handleTopUndo}
                  className="btn-secondary btn-sm"
                >
                  <RotateCcw
                    className="h-3.5 w-3.5 text-[var(--accent)]"
                    strokeWidth={2}
                  />
                  <span>撤销归档</span>
                </button>
              )}

              <button
                type="button"
                onClick={toggleTheme}
                aria-label={isDark ? "切换浅色模式" : "切换深色模式"}
                title={isDark ? "浅色模式" : "深色模式"}
                className="flex h-8 w-8 items-center justify-center rounded-[7px] text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
              >
                {isDark ? (
                  <Sun className="h-[16px] w-[16px]" strokeWidth={1.85} />
                ) : (
                  <Moon className="h-[16px] w-[16px]" strokeWidth={1.85} />
                )}
              </button>
            </div>

            {!isMac && (
              <div className="flex h-full items-stretch">
                <button
                  type="button"
                  onClick={() => window.baydesk.minimizeWindow()}
                  aria-label="最小化"
                  className="flex w-[44px] items-center justify-center text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  <Minus className="h-4 w-4" strokeWidth={1.7} />
                </button>
                <button
                  type="button"
                  onClick={() => window.baydesk.toggleMaximizeWindow()}
                  aria-label={isMaximized ? "还原窗口" : "最大化"}
                  title={isMaximized ? "还原" : "最大化"}
                  className="flex w-[44px] items-center justify-center text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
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
                  className="flex w-[44px] items-center justify-center text-[var(--ink-muted)] transition-colors hover:bg-[#e81123] hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" strokeWidth={1.75} />
                </button>
              </div>
            )}
          </div>
        </header>

        {/* Main Workspace Canvas */}
        <main className="min-h-0 flex-1 overflow-y-auto bg-[var(--surface-canvas)]">
          {nav === "overview" && (
            <OverviewView
              tasks={state.tasks}
              archives={state.archives}
              courses={state.settings.courses}
              eventTags={state.settings.eventTags}
              selectedCourse={selectedCourse}
              searchQuery={searchQuery}
              selectedTaskId={selectedTaskId}
              onSelectTask={(id) => setSelectedTaskId(id)}
              onClearCourseFilter={() => setSelectedCourse(null)}
              onNavigateFiles={() => setNav("files")}
              onToast={showToast}
            />
          )}

          {nav === "calendar" && (
            <CalendarView
              tasks={state.tasks}
              courses={state.settings.courses}
              eventTags={state.settings.eventTags}
              selectedCourse={selectedCourse}
              searchQuery={searchQuery}
              selectedTaskId={selectedTaskId}
              onSelectTask={(id) => setSelectedTaskId(id)}
              onClearCourseFilter={() => setSelectedCourse(null)}
              onToast={showToast}
            />
          )}

          {nav === "files" && (
            <FilesView
              archives={state.archives}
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
        </main>
      </div>

      {/* Right Slide-Over Task Inspector */}
      <TaskInspector
        task={inspectedTask}
        courses={state.settings.courses}
        eventTags={state.settings.eventTags}
        onClose={() => setSelectedTaskId(null)}
        onToast={showToast}
      />

      {/* Create Modal: Notice Analysis & File Archiving */}
      <CreateModal
        open={createModalOpen}
        hasApiKey={state.settings.ai.hasApiKey}
        onClose={() => setCreateModalOpen(false)}
        onOpenSettings={() => openSettings("api")}
        onToast={showToast}
      />

      {/* Settings Dialog Modal */}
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

      {/* Keyboard Shortcut Reference (?) */}
      <ShortcutHelpDialog
        open={shortcutsHelpOpen}
        shortcuts={APP_SHORTCUT_DEFS}
        isMac={isMac}
        onClose={() => setShortcutsHelpOpen(false)}
      />

      {/* Desktop Floating Toast */}
      {toast && (
        <div className="ui-dialog fixed bottom-5 left-1/2 z-50 flex max-w-md -translate-x-1/2 items-center gap-2 rounded-[10px] px-4 py-2.5 text-[13px] font-[500] text-[var(--ink-primary)] select-none">
          {toast.tone === "success" ? (
            <CheckCircle2
              className="h-4 w-4 shrink-0 text-[var(--tone-success-ink)]"
              strokeWidth={2}
            />
          ) : toast.tone === "warn" ? (
            <AlertCircle
              className="h-4 w-4 shrink-0 text-[var(--tone-amber-ink)]"
              strokeWidth={2}
            />
          ) : (
            <AlertCircle
              className="h-4 w-4 shrink-0 text-[var(--tone-danger-ink)]"
              strokeWidth={2}
            />
          )}
          <span className="truncate">{toast.msg}</span>
        </div>
      )}
    </div>
  );
}
