import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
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
import { isLocalAiEndpoint } from "../../shared/aiEndpoint";
import type {
  AppStateSnapshot,
  TaskItem,
  UpdateCheckResult,
  UpdateDownloadStatus,
} from "../../shared/types";
import { CreateModal, type CreateModalTab } from "./components/CreateModal";
import { QuickLauncher } from "./components/QuickLauncher";
import { SettingsModal, type SettingsTab } from "./components/SettingsModal";
import { ShortcutHelpDialog } from "./components/ShortcutHelpDialog";
import { Sidebar, type NavKey } from "./components/Sidebar";
import { TaskInspector } from "./components/TaskInspector";
import {
  APP_SHORTCUT_SPECS,
  bindAppShortcuts,
  resolveAppShortcutDefs,
} from "./lib/appShortcuts";
import { syncPluginsToDashboardRegistry } from "./lib/dashboardRegistry";
import {
  applyUiPreferencesToDocument,
  loadUiPreferences,
  saveUiPreferences,
  type UiPreferences,
} from "./lib/preferences";
import { formatShortcut, resolveSearchEscapeAction } from "./lib/shortcut";
import {
  applyThemeToDocument,
  getTransitionOriginFromEvent,
  loadThemePreference,
  resolveDarkState,
  runWithSmoothThemeTransition,
  saveThemePreference,
  type ThemePreference,
  type ThemeTransitionOrigin,
} from "./lib/theme";
import { usePresence, useStickyValue } from "./lib/usePresence";
import { useShortcuts } from "./lib/useShortcuts";
import { CourseHubView } from "./views/CourseHubView";
import { FilesView } from "./views/FilesView";
import { OverviewView } from "./views/OverviewView";
import { ScheduleView } from "./views/ScheduleView";

interface ToastState {
  msg: string;
  tone: "success" | "warn" | "error";
  action?: { label: string; onClick: () => void };
}

const NAV_ORDER: readonly NavKey[] = ["overview", "courses", "schedule", "files"];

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
  const [pendingCourseOpen, setPendingCourseOpen] = useState<string | null>(null);
  const [scheduleFocusDay, setScheduleFocusDay] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createModalTab, setCreateModalTab] = useState<CreateModalTab>("notice");
  const [createModalDate, setCreateModalDate] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shortcutsHelpOpen, setShortcutsHelpOpen] = useState(false);
  const [dashboardEditMode, setDashboardEditMode] = useState(false);
  const [widgetDrawerOpen, setWidgetDrawerOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] =
    useState<SettingsTab>("appearance");
  const [settingsInitialPluginId, setSettingsInitialPluginId] = useState<string | null>(
    null
  );
  const [theme, setTheme] = useState<ThemePreference>(() => loadThemePreference());
  const [isMaximized, setIsMaximized] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [updateDownload, setUpdateDownload] = useState<UpdateDownloadStatus>({
    phase: "idle",
  });
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const autoCheckedUpdateRef = useRef(false);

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
    if (nav !== "overview") {
      setDashboardEditMode(false);
      setWidgetDrawerOpen(false);
    }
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

  useLayoutEffect(() => {
    applyUiPreferencesToDocument(uiPrefs);
  }, [uiPrefs]);

  useLayoutEffect(() => {
    if (state?.plugins) {
      syncPluginsToDashboardRegistry(state.plugins);
    }
  }, [state?.plugins]);

  useLayoutEffect(() => {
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
        const nextTheme = loadThemePreference();
        applyThemeToDocument(nextTheme);
        setTheme(nextTheme);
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
    const unsubUpdate = window.baydesk.onUpdateStatus(setUpdateDownload);
    const unsubFocusTask = window.baydesk.onFocusTask((taskId) => {
      setNav((cur) => (cur === "schedule" || cur === "courses" ? cur : "overview"));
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
        nextNav === "files"
      ) {
        setNav(nextNav);
      }
    });
    return () => {
      unsubState();
      unsubMax();
      unsubUpdate();
      unsubFocusTask();
      unsubFocusNav();
    };
  }, [isLauncher]);

  async function handleCheckUpdate(silent = false): Promise<UpdateCheckResult | null> {
    if (checkingUpdate) return null;
    setCheckingUpdate(true);
    try {
      const res = await window.baydesk.checkUpdate();
      setUpdateInfo(res);
      if (res.ok && res.hasUpdate && res.latestVersion) {
        showToast(`发现新版本 v${res.latestVersion}`, "success", {
          label: "查看更新",
          onClick: () => openSettings("interface"),
        });
      } else if (!silent) {
        showToast(res.message, res.ok ? "success" : "warn");
      }
      return res;
    } catch {
      if (!silent) {
        showToast("检查更新失败，请稍后重试", "error");
      }
      return null;
    } finally {
      setCheckingUpdate(false);
    }
  }

  async function handleDownloadUpdate() {
    if (!updateInfo?.hasUpdate || !updateInfo.latestVersion) return;
    if (!updateInfo.asset) {
      await window.baydesk.openExternalUrl(
        updateInfo.releaseUrl || "https://github.com/MaybeItsAI/BayDesk/releases"
      );
      return;
    }
    const status = await window.baydesk.downloadUpdate({
      version: updateInfo.latestVersion,
      asset: updateInfo.asset,
      canAutoInstall: updateInfo.canAutoInstall,
    });
    setUpdateDownload(status);
    if (status.phase === "downloaded") {
      showToast(`v${updateInfo.latestVersion} 已下载完成`, "success", {
        label: status.canAutoInstall ? "安装并重启" : "打开安装包",
        onClick: () => void handleInstallUpdate(),
      });
    } else if (status.phase === "error" && status.error) {
      showToast(status.error, "warn");
    }
  }

  async function handleInstallUpdate() {
    const res = await window.baydesk.installUpdate();
    if (!res.ok) {
      showToast(res.error ?? "启动安装包失败", "error");
    } else if (!res.launchedInstaller) {
      showToast("已打开安装包", "success");
    }
  }

  useEffect(() => {
    if (isLauncher || !state || autoCheckedUpdateRef.current) return;
    if (state.settings.autoCheckUpdates === false) return;
    autoCheckedUpdateRef.current = true;
    const timer = setTimeout(() => {
      void handleCheckUpdate(true);
    }, 4000);
    return () => clearTimeout(timer);
  }, [isLauncher, state?.settings.autoCheckUpdates]);

  function openCreateModal(tab: CreateModalTab = "notice", dateYmd: string | null = null) {
    setCreateModalTab(tab);
    setCreateModalDate(dateYmd);
    setCreateModalOpen(true);
  }

  function cycleNav(delta: 1 | -1) {
    setNav((cur) => {
      const idx = NAV_ORDER.indexOf(cur);
      const nextIdx = (idx + delta + NAV_ORDER.length) % NAV_ORDER.length;
      return NAV_ORDER[nextIdx];
    });
  }

  const resolvedShortcutDefs = useMemo(
    () => resolveAppShortcutDefs(uiPrefs.customShortcuts),
    [uiPrefs.customShortcuts]
  );

  const shortcuts = bindAppShortcuts(
    {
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
      prevCategory: () => cycleNav(-1),
      nextCategory: () => cycleNav(1),
      showShortcuts: () => {
        if (createModalOpen || settingsOpen || selectedTaskId !== null) return;
        setShortcutsHelpOpen((prev) => !prev);
      },
    },
    uiPrefs.customShortcuts
  );

  useShortcuts(shortcuts, { overlayOpen }, !isLauncher);

  const inspectedTask = useMemo(() => {
    if (!state || !selectedTaskId) return null;
    return state.tasks.find((t) => t.id === selectedTaskId) ?? null;
  }, [state, selectedTaskId]);

  if (isLauncher) {
    return <QuickLauncher />;
  }

  function openSettings(tab: SettingsTab = "appearance", pluginId?: string) {
    setSettingsInitialTab(tab);
    setSettingsInitialPluginId(pluginId ?? null);
    setSettingsOpen(true);
  }

  function handleChangeTheme(
    next: ThemePreference,
    origin?: ThemeTransitionOrigin
  ) {
    saveThemePreference(next);
    const isDarkNext = resolveDarkState(next);
    const root = document.documentElement;
    if (root.classList.contains("dark") !== isDarkNext) {
      runWithSmoothThemeTransition(() => {
        root.classList.toggle("dark", isDarkNext);
        flushSync(() => {
          setTheme(next);
        });
      }, origin);
    } else {
      setTheme(next);
    }
  }

  function handleChangePrefs(
    patch: Partial<UiPreferences>,
    origin?: ThemeTransitionOrigin
  ) {
    if (patch.accent !== undefined && patch.accent !== uiPrefs.accent) {
      const next = { ...uiPrefs, ...patch };
      saveUiPreferences(next);
      runWithSmoothThemeTransition(() => {
        document.documentElement.dataset.accent = next.accent;
        flushSync(() => {
          setUiPrefs(next);
        });
      }, origin);
      return;
    }
    setUiPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveUiPreferences(next);
      return next;
    });
  }

  function toggleTheme(e?: React.MouseEvent<HTMLButtonElement>) {
    const currentlyDark = resolveDarkState(theme);
    handleChangeTheme(
      currentlyDark ? "light" : "dark",
      getTransitionOriginFromEvent(e)
    );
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

  function handleSelectNav(nextNav: NavKey) {
    if (nextNav !== "schedule") {
      setScheduleFocusDay(null);
    }
    setNav(nextNav);
  }

  if (!state) {
    return (
      <div className="flex h-full items-center justify-center bg-[var(--surface-app)] text-[13px] text-[var(--ink-faint)] select-none">
        载入中…
      </div>
    );
  }

  const isDark = resolveDarkState(theme);
  const pendingReviewTasksCount =
    state.tasks.filter((t) => t.status === "needs_review").length +
    (state.pendingNoticeCandidates?.length ?? 0);
  const pendingReviewFilesCount =
    state.archives.filter((a) => a.status === "needs_review").length +
    (state.inboxItems?.length ?? 0);

  const createShortcutSpec =
    uiPrefs.customShortcuts?.createNew ?? APP_SHORTCUT_SPECS.createNew;

  const navTitleMap: Record<NavKey, string> = {
    overview: "看板",
    courses: "课程",
    schedule: "日程",
    files: "文件",
  };

  const searchBar = (
    <div
      style={{
        transition:
          "width 300ms var(--motion-spatial), background-color 200ms var(--motion-effects), box-shadow 200ms var(--motion-effects)",
      }}
      className={`no-drag relative flex h-[38px] items-center overflow-hidden rounded-full ${
        searchExpanded
          ? "w-[248px] bg-[var(--surface-card)] shadow-[var(--shadow-sm)] ring-2 ring-[var(--accent-soft-strong)] focus-within:ring-[var(--accent)]"
          : "w-[38px] bg-transparent hover:bg-[var(--surface-hover)]"
      }`}
    >
      <button
        type="button"
        onClick={() => openAndFocusSearch(false)}
        tabIndex={searchExpanded ? -1 : 0}
        title="搜索 (/)"
        aria-label="搜索"
        className={`flex h-[38px] w-[38px] shrink-0 cursor-pointer items-center justify-center text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)] ${
          searchExpanded ? "pointer-events-none text-[var(--ink-muted)]" : ""
        }`}
      >
        <Search className="h-[17px] w-[17px]" strokeWidth={2} />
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
        placeholder="搜索任务、课程或文件…"
        aria-keyshortcuts="/ Escape"
        aria-label="搜索"
        tabIndex={searchExpanded ? 0 : -1}
        className={`h-full min-w-0 bg-transparent text-[13px] text-[var(--ink-primary)] placeholder:text-[var(--ink-faint)] transition-opacity duration-180 focus:outline-none ${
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
          className="m3-icon-btn absolute right-1.5 h-6.5 w-6.5"
        >
          <X className="h-3.5 w-3.5" strokeWidth={2} />
        </button>
      )}
    </div>
  );

  return (
    <div className="flex h-full overflow-hidden bg-[var(--surface-app)] text-[var(--ink-primary)]">
      <Sidebar
        nav={nav}
        isMac={isMac}
        pendingReviewTasksCount={pendingReviewTasksCount}
        pendingReviewFilesCount={pendingReviewFilesCount}
        createShortcutLabel={formatShortcut(createShortcutSpec, isMac)}
        onSelectNav={handleSelectNav}
        onOpenCreate={() => openCreateModal("notice", null)}
        onToggleMaximize={() => window.baydesk.toggleMaximizeWindow()}
      />

      <div className="relative flex min-w-0 flex-1 flex-col bg-[var(--surface-app)]">
        <header
          data-scrolled={mainScrolled ? "true" : "false"}
          onDoubleClick={() => window.baydesk.toggleMaximizeWindow()}
          className={`app-header-frosted drag-region absolute inset-x-0 top-0 z-30 flex h-[62px] items-center justify-between gap-4 pl-7 select-none ${
            isMac ? "pr-7" : "pr-1.5"
          }`}
        >
          <div className="no-drag flex min-w-0 items-center gap-3">
            <h1
              key={nav}
              className="ui-tab-enter text-[22px] font-bold tracking-[-0.03em] text-[var(--ink-primary)]"
            >
              {navTitleMap[nav]}
            </h1>
          </div>

          <div className="no-drag flex h-full shrink-0 items-center">
            <div className="flex items-center gap-1 pr-2">
              {searchBar}

              {nav === "overview" && (
                <>
                  <button
                    type="button"
                    onClick={() => setWidgetDrawerOpen((v) => !v)}
                    title="添加小组件"
                    aria-label="添加小组件"
                    className={`m3-press flex h-[38px] w-[38px] items-center justify-center rounded-full cursor-pointer ${
                      widgetDrawerOpen
                        ? "bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)]"
                        : "text-[var(--ink-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    <Plus className="h-[18px] w-[18px]" strokeWidth={2.1} />
                  </button>

                  {dashboardEditMode ? (
                    <button
                      type="button"
                      onClick={() => {
                        setDashboardEditMode(false);
                        setWidgetDrawerOpen(false);
                      }}
                      className="btn-primary btn-sm m3-press ml-0.5"
                    >
                      <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                      <span>完成布局</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setDashboardEditMode(true)}
                      title="编辑布局"
                      aria-label="编辑布局"
                      className="m3-icon-btn h-[38px] w-[38px]"
                    >
                      <SlidersHorizontal className="h-[16px] w-[16px]" strokeWidth={2} />
                    </button>
                  )}
                </>
              )}

              {state.canUndoArchive && (
                <button
                  type="button"
                  onClick={handleTopUndo}
                  className="btn-secondary btn-sm m3-press mx-0.5"
                >
                  <RotateCcw className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={2} />
                  <span>撤销</span>
                </button>
              )}

              <button
                type="button"
                onClick={toggleTheme}
                title={isDark ? "切换浅色" : "切换深色"}
                aria-label={isDark ? "浅色" : "深色"}
                className="m3-icon-btn h-[38px] w-[38px]"
              >
                {isDark ? (
                  <Sun
                    key="sun"
                    className="m3-theme-icon-morph h-[17px] w-[17px]"
                    strokeWidth={1.9}
                  />
                ) : (
                  <Moon
                    key="moon"
                    className="m3-theme-icon-morph h-[17px] w-[17px]"
                    strokeWidth={1.9}
                  />
                )}
              </button>

              <button
                type="button"
                onClick={() => openSettings(updateInfo?.hasUpdate ? "interface" : "appearance")}
                title={updateInfo?.hasUpdate ? `设置（发现新版本 v${updateInfo.latestVersion}）` : "设置"}
                aria-label="设置"
                className="m3-icon-btn relative h-[38px] w-[38px]"
              >
                <Settings className="h-[17px] w-[17px]" strokeWidth={1.9} />
                {updateInfo?.hasUpdate && (
                  <span className="absolute top-2 right-2 h-2 w-2 rounded-full bg-[var(--tone-amber-dot)]" />
                )}
              </button>
            </div>

            {!isMac && (
              <div className="ml-1 flex h-full items-start pt-2 pr-1">
                <button
                  type="button"
                  onClick={() => window.baydesk.minimizeWindow()}
                  aria-label="最小化"
                  className="flex h-8 w-9 items-center justify-center rounded-full text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  <Minus className="h-4 w-4" strokeWidth={1.7} />
                </button>
                <button
                  type="button"
                  onClick={() => window.baydesk.toggleMaximizeWindow()}
                  aria-label={isMaximized ? "还原" : "最大化"}
                  className="flex h-8 w-9 items-center justify-center rounded-full text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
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
                  className="flex h-8 w-9 items-center justify-center rounded-full text-[var(--ink-muted)] transition-colors hover:bg-[#e81123] hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" strokeWidth={1.75} />
                </button>
              </div>
            )}
          </div>
        </header>

        <main
          ref={mainRef}
          onScroll={(e) => {
            const scrolled = e.currentTarget.scrollTop > 8;
            if (scrolled !== mainScrolled) {
              setMainScrolled(scrolled);
            }
          }}
          className="h-full min-h-0 flex-1 overflow-y-auto bg-[var(--surface-app)] pt-[62px]"
        >
          <div key={nav} className="ui-view-enter min-h-full">
            {nav === "overview" && (
              <OverviewView
                tasks={state.tasks}
                archives={state.archives}
                inboxItems={state.inboxItems ?? []}
                pendingNoticeCandidates={state.pendingNoticeCandidates ?? []}
                timetable={state.timetable ?? []}
                notes={state.notes ?? []}
                courses={state.settings.courses}
                courseMetas={state.settings.courseMetas}
                eventTags={state.settings.eventTags}
                hasApiKey={
                  state.settings.ai.hasApiKey ||
                  isLocalAiEndpoint(state.settings.ai.baseUrl)
                }
                searchQuery={searchQuery}
                selectedTaskId={selectedTaskId}
                gridLayout={uiPrefs.gridLayout}
                enabledWorkspaceModules={uiPrefs.enabledWorkspaceModules}
                editMode={dashboardEditMode}
                drawerOpen={widgetDrawerOpen}
                onSetEditMode={setDashboardEditMode}
                onSetDrawerOpen={setWidgetDrawerOpen}
                onChangeGridLayout={(next) => handleChangePrefs({ gridLayout: next })}
                onChangeEnabledWorkspaceModules={(next) =>
                  handleChangePrefs({ enabledWorkspaceModules: next })
                }
                onOpenCourse={(courseName) => {
                  setPendingCourseOpen(courseName);
                  setNav("courses");
                }}
                onSelectTask={(id) => setSelectedTaskId(id)}
                onDeleteTask={handleDeleteTaskWithUndo}
                onOpenApiSettings={() => openSettings("api")}
                onOpenPluginSettings={(pluginId) => openSettings("plugins", pluginId)}
                onQuickCreateManual={(dateKey) => openCreateModal("manual", dateKey)}
                onNavigateToCourses={() => setNav("courses")}
                onNavigateToFiles={() => setNav("files")}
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
                courseMetas={state.settings.courseMetas}
                tasks={state.tasks}
                archives={state.archives}
                timetable={state.timetable ?? []}
                eventTags={state.settings.eventTags}
                initialCourse={pendingCourseOpen}
                searchQuery={searchQuery}
                selectedTaskId={selectedTaskId}
                onClearInitialCourse={() => setPendingCourseOpen(null)}
                onSelectTask={(id) => setSelectedTaskId(id)}
                onQuickCreateManual={() => openCreateModal("notice", null)}
                onToast={showToast}
              />
            )}

            {nav === "schedule" && (
              <ScheduleView
                tasks={state.tasks}
                timetable={state.timetable ?? []}
                courses={state.settings.courses}
                eventTags={state.settings.eventTags}
                searchQuery={searchQuery}
                selectedTaskId={selectedTaskId}
                initialDayKey={scheduleFocusDay}
                onSelectTask={(id) => setSelectedTaskId(id)}
                onQuickCreateForDate={(dateKey) => openCreateModal("notice", dateKey)}
                onToast={showToast}
              />
            )}

            {nav === "files" && (
              <FilesView
                archives={state.archives}
                inboxItems={state.inboxItems ?? []}
                courses={state.settings.courses}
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
        hasApiKey={
          state.settings.ai.hasApiKey ||
          isLocalAiEndpoint(state.settings.ai.baseUrl)
        }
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
        initialPluginId={settingsInitialPluginId}
        settings={state.settings}
        plugins={state.plugins ?? []}
        theme={theme}
        prefs={uiPrefs}
        isMac={isMac}
        updateInfo={updateInfo}
        updateDownload={updateDownload}
        checkingUpdate={checkingUpdate}
        onCheckUpdate={() => void handleCheckUpdate(false)}
        onDownloadUpdate={() => void handleDownloadUpdate()}
        onInstallUpdate={() => void handleInstallUpdate()}
        onClose={() => {
          setSettingsOpen(false);
          setSettingsInitialPluginId(null);
        }}
        onChangeTheme={handleChangeTheme}
        onChangePrefs={handleChangePrefs}
        onToast={showToast}
      />

      <ShortcutHelpDialog
        open={shortcutsHelpOpen}
        shortcuts={resolvedShortcutDefs}
        isMac={isMac}
        onClose={() => setShortcutsHelpOpen(false)}
        onOpenCustomize={() => openSettings("shortcuts")}
      />

      {toastPresence.mounted && renderedToast && (
        <div
          data-visible={toastPresence.visible ? "true" : "false"}
          className="ui-toast-pill fixed bottom-5 left-1/2 z-50 flex max-w-md items-center gap-2.5 rounded-full px-4 py-2.5 text-[13px] font-medium select-none"
        >
          {renderedToast.tone === "success" ? (
            <CheckCircle2
              className="h-4 w-4 shrink-0 text-[#6be0a6] dark:text-[#15693d]"
              strokeWidth={2.2}
            />
          ) : (
            <AlertCircle
              className={`h-4 w-4 shrink-0 ${
                renderedToast.tone === "error"
                  ? "text-[#f29aa8] dark:text-[#9c283d]"
                  : "text-[#f3c57a] dark:text-[#8f5412]"
              }`}
              strokeWidth={2.2}
            />
          )}
          <span className="truncate">{renderedToast.msg}</span>
          {renderedToast.action && (
            <button
              type="button"
              onClick={() => {
                renderedToast.action?.onClick();
                setToast(null);
              }}
              className="ml-1 shrink-0 rounded-full bg-white/15 px-2.5 py-0.5 text-[12px] font-semibold hover:bg-white/25 dark:bg-black/10 dark:hover:bg-black/20 cursor-pointer"
            >
              {renderedToast.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
