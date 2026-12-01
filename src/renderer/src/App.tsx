import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  Folder,
  ListTodo,
  Minus,
  Moon,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Square,
  Sun,
  UserRound,
  X,
} from "lucide-react";
import type { AppStateSnapshot } from "../../shared/types";
import appIcon from "./assets/app-icon.png";
import { CreateModal } from "./components/CreateModal";
import { QuickLauncher } from "./components/QuickLauncher";
import { TaskInspector } from "./components/TaskInspector";
import { getCourseTone } from "./lib/palette";
import { resolveSearchEscapeAction, type Shortcut } from "./lib/shortcut";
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
import { SettingsView } from "./views/SettingsView";

type NavKey = "overview" | "calendar" | "files" | "profile" | "settings";

export default function App() {
  const isLauncher =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("mode") === "launcher";

  const platform =
    typeof window !== "undefined" && window.baydesk?.platform
      ? window.baydesk.platform
      : "linux";
  const isMac = platform === "darwin";

  const [state, setState] = useState<AppStateSnapshot | null>(null);
  const [nav, setNav] = useState<NavKey>("overview");
  const [selectedCourse, setSelectedCourse] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [theme, setTheme] = useState<ThemePreference>(() => loadThemePreference());
  const [toast, setToast] = useState<{
    msg: string;
    tone: "success" | "warn" | "error";
  } | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const [searchFocused, setSearchFocused] = useState(false);

  const overlayOpen = createModalOpen || selectedTaskId !== null;

  useEffect(() => {
    document.documentElement.dataset.platform = platform;
    document.documentElement.dataset.launcher = isLauncher ? "true" : "false";
  }, [platform, isLauncher]);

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
      id: "focus-search",
      label: "聚焦搜索栏",
      spec: { key: "k", mod: true },
      inEditable: true,
      whenOverlay: true,
      run: () => searchInputRef.current?.focus(),
    },
    {
      id: "open-settings",
      label: "打开设置",
      spec: { key: ",", mod: true },
      inEditable: true,
      whenOverlay: true,
      run: () => setNav("settings"),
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
  ];

  useShortcuts(shortcuts, { overlayOpen }, !isLauncher);

  const inspectedTask = useMemo(() => {
    if (!state || !selectedTaskId) return null;
    return state.tasks.find((t) => t.id === selectedTaskId) ?? null;
  }, [state, selectedTaskId]);

  if (isLauncher) {
    return <QuickLauncher />;
  }

  function handleChangeTheme(next: ThemePreference) {
    setTheme(next);
    saveThemePreference(next);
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

  function handleToggleCourse(course: string) {
    const next = selectedCourse === course ? null : course;
    setSelectedCourse(next);
    if (next && (nav === "profile" || nav === "settings")) {
      setNav("overview");
    }
  }

  if (!state) {
    return (
      <div className="flex h-full items-center justify-center bg-[var(--m3-surface-low)] text-[14px] text-[var(--m3-on-surface-muted)] select-none">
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
    icon: React.ReactNode;
    badge?: number;
    dot?: boolean;
  }> = [
    {
      key: "overview",
      label: "总览 / 日程",
      icon: <ListTodo className="h-[18px] w-[18px]" strokeWidth={1.8} />,
      badge: pendingReviewCount > 0 ? pendingReviewCount : undefined,
    },
    {
      key: "calendar",
      label: "日历",
      icon: <CalendarDays className="h-[18px] w-[18px]" strokeWidth={1.8} />,
    },
    {
      key: "files",
      label: "课程文件",
      icon: <Folder className="h-[18px] w-[18px]" strokeWidth={1.8} />,
    },
    {
      key: "profile",
      label: "个人资料",
      icon: <UserRound className="h-[18px] w-[18px]" strokeWidth={1.8} />,
    },
    {
      key: "settings",
      label: "设置",
      icon: <Settings className="h-[18px] w-[18px]" strokeWidth={1.8} />,
      dot: !state.settings.ai.hasApiKey,
    },
  ];

  return (
    <div className="flex h-full overflow-hidden bg-[var(--m3-surface-low)] text-[var(--m3-on-surface)]">
      {/* Left Navigation Rail (240px, #F0F4F9) */}
      <aside className="flex w-[240px] shrink-0 flex-col bg-[var(--m3-surface-low)] px-3 pb-4 select-none">
        {/* Brand / Safe Drag Area */}
        <div
          onDoubleClick={() => window.baydesk.toggleMaximizeWindow()}
          className={`drag-region flex h-16 shrink-0 items-center px-3 ${
            isMac ? "justify-end" : "justify-start"
          }`}
        >
          <div className="flex items-center gap-2.5">
            <img
              src={appIcon}
              alt="BayDesk"
              draggable={false}
              className="h-8 w-8 shrink-0 object-contain drop-shadow-[0_1px_2px_rgba(0,0,0,0.12)]"
            />
            <span className="text-[16px] font-medium tracking-[-0.01em] text-[var(--m3-on-surface)]">
              BayDesk
            </span>
          </div>
        </div>

        {/* Google Extended FAB */}
        <div className="mb-5 px-1">
          <button
            type="button"
            onClick={() => setCreateModalOpen(true)}
            className="m3-fab flex h-12 w-full items-center gap-3 rounded-2xl px-4 text-[14px] font-medium cursor-pointer"
          >
            <Plus className="h-5 w-5 text-[var(--m3-primary)]" strokeWidth={2.2} />
            <span className="truncate">新建 / 解析通知</span>
          </button>
        </div>

        {/* Primary Capsule Navigation (40px height) */}
        <nav className="space-y-1">
          {navItems.map((item) => {
            const active = nav === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setNav(item.key)}
                className={`flex h-10 w-full items-center justify-between rounded-full px-4 text-[14px] transition-colors cursor-pointer ${
                  active
                    ? "bg-[var(--m3-nav-active-bg)] font-medium text-[var(--m3-nav-active-ink)]"
                    : "text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-hover)]"
                }`}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span className="shrink-0">{item.icon}</span>
                  <span className="truncate">{item.label}</span>
                </span>

                {item.badge !== undefined && (
                  <span className="tabular-nums rounded-full bg-[var(--m3-review-bg)] px-2 py-0.5 text-[12px] font-medium text-[var(--m3-review-ink)]">
                    {item.badge}
                  </span>
                )}
                {item.dot && (
                  <span className="h-2 w-2 rounded-full bg-[var(--m3-review-ink)]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Current Semester Courses Filter List */}
        <div className="mt-6 flex min-h-0 flex-1 flex-col">
          <div className="mb-2 flex items-center justify-between px-4">
            <span className="text-[12px] font-medium text-[var(--m3-on-surface-muted)]">
              本学期课程
            </span>
            {selectedCourse && (
              <button
                type="button"
                onClick={() => setSelectedCourse(null)}
                className="text-[12px] font-medium text-[var(--m3-primary)] hover:underline cursor-pointer"
              >
                全部
              </button>
            )}
          </div>

          <div className="flex-1 space-y-1 overflow-y-auto pr-0.5">
            {state.settings.courses.map((course) => {
              const active = selectedCourse === course;
              const tone = getCourseTone(course, state.settings.courses);

              return (
                <button
                  key={course}
                  type="button"
                  onClick={() => handleToggleCourse(course)}
                  className={`flex h-9 w-full items-center gap-3 rounded-full px-4 text-left text-[14px] transition-colors cursor-pointer ${
                    active
                      ? "font-medium"
                      : "text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-hover)]"
                  }`}
                  style={
                    active
                      ? { backgroundColor: tone.bg, color: tone.ink }
                      : undefined
                  }
                >
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: tone.ink }}
                  />
                  <span className="truncate">{course}</span>
                </button>
              );
            })}
          </div>
        </div>
      </aside>

      {/* Right Frame: Minimal Top Bar + Pure White Rounded-[24px] Canvas */}
      <div className="flex min-w-0 flex-1 flex-col pr-4 pb-4">
        {/* Top Minimal Header (Blends seamlessly into #F0F4F9, no bottom border) */}
        <header
          onDoubleClick={() => window.baydesk.toggleMaximizeWindow()}
          className="drag-region flex h-16 shrink-0 items-center justify-between gap-4 pl-1 select-none"
        >
          {/* Google Pill Search Bar */}
          <div className="no-drag relative flex w-full max-w-[480px] items-center">
            <Search
              className="pointer-events-none absolute left-4 h-[18px] w-[18px] text-[var(--m3-on-surface-muted)]"
              strokeWidth={1.8}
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
              placeholder="搜索日程、课程或文件"
              aria-keyshortcuts="/ Escape"
              aria-label="搜索日程、课程或文件（按 / 聚焦）"
              className={`h-11 w-full rounded-full bg-[var(--m3-surface-container)] pl-11 text-[14px] text-[var(--m3-on-surface)] placeholder:text-[var(--m3-on-surface-muted)] transition-colors focus:bg-[var(--m3-surface-canvas)] focus:shadow-xs focus:outline-none ${
                searchFocused
                  ? searchQuery
                    ? "pr-10"
                    : "pr-4"
                  : searchQuery
                    ? "pr-[4.5rem]"
                    : "pr-12"
              }`}
            />
            <div className="absolute right-2.5 flex items-center gap-1.5">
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
                  className="flex h-6 min-w-6 cursor-pointer items-center justify-center rounded-[6px] border border-[var(--m3-outline)] bg-[var(--m3-surface-canvas)] px-1.5 text-[11px] leading-none font-medium text-[var(--m3-on-surface-muted)] shadow-[0_1px_0_rgba(0,0,0,0.04)] transition-colors hover:text-[var(--m3-on-surface)]"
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
                  className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--m3-on-surface-muted)] hover:bg-[var(--m3-hover)] cursor-pointer"
                >
                  <X className="h-4 w-4" strokeWidth={1.8} />
                </button>
              )}
            </div>
          </div>

          {/* Right High-Value Controls + Native-style Window Buttons */}
          <div className="no-drag flex shrink-0 items-center gap-1.5">
            {state.canUndoArchive && (
              <button
                type="button"
                onClick={handleTopUndo}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--m3-primary-soft)] px-3.5 text-[12px] font-medium text-[var(--m3-primary-on-soft)] transition-opacity hover:opacity-90 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={2} />
                <span>撤销</span>
              </button>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? "切换浅色模式" : "切换深色模式"}
              title={isDark ? "浅色模式" : "深色模式"}
              className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--m3-on-surface-variant)] transition-colors hover:bg-[var(--m3-hover)] cursor-pointer"
            >
              {isDark ? (
                <Sun className="h-[18px] w-[18px]" strokeWidth={1.8} />
              ) : (
                <Moon className="h-[18px] w-[18px]" strokeWidth={1.8} />
              )}
            </button>

            {!isMac && (
              <div className="ml-1 flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => window.baydesk.minimizeWindow()}
                  aria-label="最小化"
                  className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--m3-on-surface-variant)] transition-colors hover:bg-[var(--m3-hover)] cursor-pointer"
                >
                  <Minus className="h-4 w-4" strokeWidth={1.8} />
                </button>
                <button
                  type="button"
                  onClick={() => window.baydesk.toggleMaximizeWindow()}
                  aria-label="最大化"
                  className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--m3-on-surface-variant)] transition-colors hover:bg-[var(--m3-hover)] cursor-pointer"
                >
                  <Square className="h-3.5 w-3.5" strokeWidth={1.8} />
                </button>
                <button
                  type="button"
                  onClick={() => window.baydesk.closeWindow()}
                  aria-label="关闭"
                  className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--m3-on-surface-variant)] transition-colors hover:bg-[var(--m3-urgent-bg)] hover:text-[var(--m3-urgent-ink)] cursor-pointer"
                >
                  <X className="h-4 w-4" strokeWidth={1.8} />
                </button>
              </div>
            )}
          </div>
        </header>

        {/* Main Pure White Rounded-[24px] Workspace Canvas */}
        <main className="min-h-0 flex-1 overflow-y-auto rounded-[24px] bg-[var(--m3-surface-canvas)]">
          {nav === "overview" && (
            <OverviewView
              tasks={state.tasks}
              archives={state.archives}
              courses={state.settings.courses}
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

          {nav === "settings" && (
            <SettingsView
              settings={state.settings}
              theme={theme}
              isMac={isMac}
              onChangeTheme={handleChangeTheme}
              onToast={showToast}
            />
          )}
        </main>
      </div>

      {/* Right Slide-Over Task Inspector */}
      <TaskInspector
        task={inspectedTask}
        courses={state.settings.courses}
        onClose={() => setSelectedTaskId(null)}
        onToast={showToast}
      />

      {/* FAB Modal: Notice Analysis & File Archiving */}
      <CreateModal
        open={createModalOpen}
        hasApiKey={state.settings.ai.hasApiKey}
        onClose={() => setCreateModalOpen(false)}
        onOpenSettings={() => setNav("settings")}
        onToast={showToast}
      />

      {/* Material 3 Snackbar Toast */}
      {toast && (
        <div className="m3-dialog fixed bottom-6 left-1/2 z-50 flex max-w-md -translate-x-1/2 items-center gap-2.5 rounded-full px-5 py-3 text-[14px] font-medium text-[var(--m3-on-surface)] select-none">
          {toast.tone === "success" ? (
            <CheckCircle2
              className="h-4 w-4 shrink-0 text-[var(--m3-success-ink)]"
              strokeWidth={2}
            />
          ) : toast.tone === "warn" ? (
            <AlertCircle
              className="h-4 w-4 shrink-0 text-[var(--m3-review-ink)]"
              strokeWidth={2}
            />
          ) : (
            <AlertCircle
              className="h-4 w-4 shrink-0 text-[var(--m3-urgent-ink)]"
              strokeWidth={2}
            />
          )}
          <span className="truncate">{toast.msg}</span>
        </div>
      )}
    </div>
  );
}
