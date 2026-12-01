import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Minus,
  Moon,
  Plus,
  RotateCcw,
  Search,
  Square,
  Sun,
  X,
} from "lucide-react";
import type { AppStateSnapshot } from "../../shared/types";
import appIcon from "./assets/app-icon.png";
import { CreateModal } from "./components/CreateModal";
import { QuickLauncher } from "./components/QuickLauncher";
import { SettingsModal, type SettingsTab } from "./components/SettingsModal";
import { ShortcutHelpDialog } from "./components/ShortcutHelpDialog";
import {
  CalendarNavIcon,
  DashboardNavIcon,
  FilesNavIcon,
  ProfileNavIcon,
  SettingsNavIcon,
} from "./components/SidebarIcons";
import { TaskInspector } from "./components/TaskInspector";
import { getCourseTone } from "./lib/palette";
import {
  formatShortcut,
  resolveSearchEscapeAction,
  type Shortcut,
  type ShortcutSpec,
} from "./lib/shortcut";
import {
  applyUiPreferencesToDocument,
  loadUiPreferences,
  saveUiPreferences,
  type UiPreferences,
} from "./lib/preferences";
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

type NavKey = "overview" | "calendar" | "files" | "profile";

// 应用级快捷键，UI 提示与注册表共用同一份定义，避免两处漂移。
const NEW_TASK_SPEC: ShortcutSpec = { key: "n", mod: true };
const OPEN_SETTINGS_SPEC: ShortcutSpec = { key: ",", mod: true };
const PREV_CATEGORY_SPEC: ShortcutSpec = { key: "ArrowUp", alt: true };
const NEXT_CATEGORY_SPEC: ShortcutSpec = { key: "ArrowDown", alt: true };
const SHORTCUT_HELP_SPEC: ShortcutSpec = { key: "?", shift: true };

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
    if (theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = () => applyThemeToDocument("system");
    mq.addEventListener("change", listener);
    return () => mq.removeEventListener("change", listener);
  }, [theme]);

  useEffect(() => {
    if (isLauncher) return;
    window.baydesk.getState().then(setState);
    const unsub = window.baydesk.onStateChanged(setState);
    return unsub;
  }, [isLauncher]);

  const shortcuts: Shortcut[] = [
    {
      id: "create-new",
      label: "新建日程或归档文件",
      spec: NEW_TASK_SPEC,
      inEditable: true,
      run: () => setCreateModalOpen(true),
    },
    {
      id: "open-settings",
      label: "打开设置",
      spec: OPEN_SETTINGS_SPEC,
      inEditable: true,
      run: () => openSettings("appearance"),
    },
    {
      id: "focus-search",
      label: "聚焦搜索栏",
      spec: { key: "k", mod: true },
      inEditable: true,
      whenOverlay: true,
      run: () => searchInputRef.current?.focus(),
    },
    {
      id: "focus-search-slash",
      label: "聚焦搜索栏",
      spec: { key: "/" },
      run: () => {
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      },
    },
    {
      id: "prev-category",
      label: "上一个分类",
      spec: PREV_CATEGORY_SPEC,
      inEditable: true,
      run: () => cycleCategory(-1),
    },
    {
      id: "next-category",
      label: "下一个分类",
      spec: NEXT_CATEGORY_SPEC,
      inEditable: true,
      run: () => cycleCategory(1),
    },
    {
      id: "show-shortcuts",
      label: "快捷键列表",
      spec: SHORTCUT_HELP_SPEC,
      // 允许在列表自身打开时再按一次收起；其他弹窗打开时不叠加
      whenOverlay: true,
      run: () => {
        if (createModalOpen || settingsOpen || selectedTaskId !== null) return;
        setShortcutsHelpOpen((prev) => !prev);
      },
    },
  ];

  useShortcuts(shortcuts, { overlayOpen }, !isLauncher);

  const inspectedTask = useMemo(() => {
    if (!state || !selectedTaskId) return null;
    return state.tasks.find((t) => t.id === selectedTaskId) ?? null;
  }, [state, selectedTaskId]);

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
  const pendingReviewCount =
    state.tasks.filter((t) => t.status === "needs_review").length +
    state.archives.filter((a) => a.status === "needs_review").length;

  const navItems: Array<{
    key: NavKey;
    label: string;
    renderIcon: (active: boolean) => React.ReactNode;
    badge?: number;
  }> = [
    {
      key: "overview",
      label: "仪表盘",
      renderIcon: (active) => <DashboardNavIcon active={active} />,
      badge: pendingReviewCount > 0 ? pendingReviewCount : undefined,
    },
    {
      key: "calendar",
      label: "日历",
      renderIcon: (active) => <CalendarNavIcon active={active} />,
    },
    {
      key: "files",
      label: "文件",
      renderIcon: (active) => <FilesNavIcon active={active} />,
    },
    {
      key: "profile",
      label: "我的",
      renderIcon: (active) => <ProfileNavIcon active={active} />,
    },
  ];

  return (
    <div className="flex h-full overflow-hidden bg-[var(--surface-canvas)] text-[var(--ink-primary)]">
      {/* Left Navigation Sidebar (Native Desktop Style, 220px) */}
      <aside className="flex w-[220px] shrink-0 flex-col border-r border-[var(--sidebar-border)] bg-[var(--sidebar-bg)] px-3 pb-3 select-none">
        {/* Brand / Safe Drag Area */}
        <div
          onDoubleClick={() => window.baydesk.toggleMaximizeWindow()}
          className={`drag-region flex h-[52px] shrink-0 items-center px-2.5 ${
            isMac ? "justify-end" : "justify-start"
          }`}
        >
          <div className="flex items-center gap-2.5">
            <img
              src={appIcon}
              alt="BayDesk"
              draggable={false}
              className="h-7 w-7 shrink-0 object-contain drop-shadow-[0_1px_2px_rgba(15,23,42,0.12)]"
            />
            <span className="text-[15px] font-semibold tracking-[-0.02em] text-[var(--sidebar-ink-active)]">
              BayDesk
            </span>
          </div>
        </div>

        {/* Compact Primary Action */}
        <div className="mb-3.5">
          <button
            type="button"
            onClick={() => setCreateModalOpen(true)}
            title={`新建日程或归档文件（${formatShortcut(NEW_TASK_SPEC, isMac)}）`}
            aria-keyshortcuts="Control+N Meta+N"
            className="flex h-9 w-full items-center gap-3 rounded-[10px] border border-[var(--sidebar-action-border)] bg-[var(--sidebar-action-bg)] px-[11px] text-[13.5px] font-[520] text-[var(--sidebar-ink-active)] shadow-[var(--sidebar-action-shadow)] transition-colors hover:bg-[var(--sidebar-action-hover)] active:scale-[0.99] cursor-pointer"
          >
            <Plus
              className="h-[18px] w-[18px] shrink-0 text-[var(--sidebar-accent)]"
              strokeWidth={2.1}
            />
            <span className="leading-none">新建</span>
          </button>
        </div>

        {/* Primary Navigation */}
        <nav className="space-y-1">
          {navItems.map((item) => {
            const active = nav === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setNav(item.key)}
                className={`group flex h-[38px] w-full items-center justify-between rounded-[10px] px-3 text-[14px] tracking-[-0.005em] transition-colors cursor-pointer ${
                  active
                    ? "bg-[var(--sidebar-active-bg)] font-[550] text-[var(--sidebar-ink-active)]"
                    : "font-[460] text-[var(--sidebar-ink)] hover:bg-[var(--sidebar-hover)]"
                }`}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span
                    className={`shrink-0 transition-colors ${
                      active
                        ? "text-[var(--sidebar-accent)]"
                        : "text-[var(--sidebar-icon)] group-hover:text-[var(--sidebar-ink-active)]"
                    }`}
                  >
                    {item.renderIcon(active)}
                  </span>
                  <span className="truncate leading-none">{item.label}</span>
                </span>

                {item.badge !== undefined && (
                  <span
                    className={`tabular-nums rounded-md px-1.5 py-0.5 text-[11.5px] leading-none font-medium ${
                      active
                        ? "bg-[var(--sidebar-badge-active-bg)] text-[var(--sidebar-badge-active-ink)]"
                        : "bg-[var(--sidebar-badge-bg)] text-[var(--sidebar-badge-ink)]"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Courses Filter Section */}
        {uiPrefs.showCoursesInSidebar ? (
          <div className="mt-4 flex min-h-0 flex-1 flex-col border-t border-[var(--sidebar-divider)] pt-4">
            <div className="mb-1.5 flex items-center justify-between px-3">
              <span
                title={`切换分类：${formatShortcut(PREV_CATEGORY_SPEC, isMac)} / ${formatShortcut(NEXT_CATEGORY_SPEC, isMac)}`}
                className="text-[11.5px] font-medium tracking-[0.03em] text-[var(--sidebar-muted)]"
              >
                课程
              </span>
              {selectedCourse && (
                <button
                  type="button"
                  onClick={() => setSelectedCourse(null)}
                  className="text-[11.5px] font-medium text-[var(--sidebar-accent)] hover:underline cursor-pointer"
                >
                  全部
                </button>
              )}
            </div>

            <div className="flex-1 space-y-0.5 overflow-y-auto pr-0.5">
              {state.settings.courses.map((course) => {
                const active = selectedCourse === course;
                const tone = getCourseTone(course, state.settings.courses);

                return (
                  <button
                    key={course}
                    type="button"
                    onClick={() => handleToggleCourse(course)}
                    className={`flex h-[34px] w-full items-center gap-3 rounded-[9px] px-3 text-left text-[13.5px] transition-colors cursor-pointer ${
                      active
                        ? "font-[550]"
                        : "font-[450] text-[var(--sidebar-ink)] hover:bg-[var(--sidebar-hover)]"
                    }`}
                    style={
                      active
                        ? { backgroundColor: tone.bg, color: tone.ink }
                        : undefined
                    }
                  >
                    <span className="flex w-[18px] shrink-0 items-center justify-center">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: tone.ink }}
                      />
                    </span>
                    <span className="truncate">{course}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="flex-1" />
        )}

        {/* Bottom Pinned Settings Trigger */}
        <div className="mt-2 shrink-0 border-t border-[var(--sidebar-divider)] pt-2.5">
          <button
            type="button"
            onClick={() => openSettings("appearance")}
            title={`设置（${formatShortcut(OPEN_SETTINGS_SPEC, isMac)}）`}
            aria-keyshortcuts="Control+, Meta+,"
            className={`group flex h-[38px] w-full items-center justify-between rounded-[10px] px-3 text-[14px] tracking-[-0.005em] transition-colors cursor-pointer ${
              settingsOpen
                ? "bg-[var(--sidebar-active-bg)] font-[550] text-[var(--sidebar-ink-active)]"
                : "font-[460] text-[var(--sidebar-ink)] hover:bg-[var(--sidebar-hover)]"
            }`}
          >
            <span className="flex min-w-0 items-center gap-3">
              <span
                className={`shrink-0 transition-colors ${
                  settingsOpen
                    ? "text-[var(--sidebar-accent)]"
                    : "text-[var(--sidebar-icon)] group-hover:text-[var(--sidebar-ink-active)]"
                }`}
              >
                <SettingsNavIcon active={settingsOpen} />
              </span>
              <span className="truncate leading-none">设置</span>
            </span>

            {!state.settings.ai.hasApiKey && (
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
            )}
          </button>
        </div>
      </aside>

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
                  aria-label="最大化"
                  className="flex w-[44px] items-center justify-center text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  <Square className="h-3 w-3" strokeWidth={1.8} />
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
        shortcuts={shortcuts}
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
