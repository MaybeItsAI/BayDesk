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
  applyThemeToDocument,
  loadThemePreference,
  resolveDarkState,
  saveThemePreference,
  type ThemePreference,
} from "./lib/theme";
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

  useEffect(() => {
    if (isLauncher) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
      if ((e.metaKey || e.ctrlKey) && e.key === ",") {
        e.preventDefault();
        setNav("settings");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isLauncher]);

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
    renderIcon: (active: boolean) => React.ReactNode;
    badge?: number;
    dot?: boolean;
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
    {
      key: "settings",
      label: "设置",
      renderIcon: (active) => <SettingsNavIcon active={active} />,
      dot: !state.settings.ai.hasApiKey,
    },
  ];

  return (
    <div className="flex h-full overflow-hidden bg-[var(--m3-surface-low)] text-[var(--m3-on-surface)]">
      {/* Left Navigation Sidebar (Native Desktop Style, 220px) */}
      <aside className="flex w-[220px] shrink-0 flex-col border-r border-[var(--sidebar-border)] bg-[var(--sidebar-bg)] px-3 pb-4 select-none">
        {/* Brand / Safe Drag Area */}
        <div
          onDoubleClick={() => window.baydesk.toggleMaximizeWindow()}
          className={`drag-region flex h-14 shrink-0 items-center px-2.5 ${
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
            title="新建日程或归档文件"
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
                {item.dot && (
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Courses Filter Section */}
        <div className="mt-4 flex min-h-0 flex-1 flex-col border-t border-[var(--sidebar-divider)] pt-4">
          <div className="mb-1.5 flex items-center justify-between px-3">
            <span className="text-[11.5px] font-medium tracking-[0.03em] text-[var(--sidebar-muted)]">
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
      </aside>

      {/* Right Frame: Minimal Top Bar + Pure White Rounded-[24px] Canvas */}
      <div className="flex min-w-0 flex-1 flex-col px-4 pb-4">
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
              placeholder="搜索日程、课程或文件"
              className="h-11 w-full rounded-full bg-[var(--m3-surface-container)] pr-10 pl-11 text-[14px] text-[var(--m3-on-surface)] placeholder:text-[var(--m3-on-surface-muted)] transition-colors focus:bg-[var(--m3-surface-canvas)] focus:shadow-xs focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="清空搜索"
                className="absolute right-2.5 flex h-7 w-7 items-center justify-center rounded-full text-[var(--m3-on-surface-muted)] hover:bg-[var(--m3-hover)] cursor-pointer"
              >
                <X className="h-4 w-4" strokeWidth={1.8} />
              </button>
            )}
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
