import React from "react";
import { Plus, Sparkles, User } from "lucide-react";
import appIcon from "../assets/app-icon.png";
import { APP_SHORTCUT_SPECS } from "../lib/appShortcuts";
import { getTonalSurface } from "../lib/palette";
import { formatShortcut } from "../lib/shortcut";
import { formatShortcutLabel } from "./settings/shared";
import {
  CalendarNavIcon,
  CoursesNavIcon,
  DashboardNavIcon,
  FilesNavIcon,
  ProfileNavIcon,
} from "./SidebarIcons";

export type NavKey = "overview" | "courses" | "schedule" | "files" | "profile";

interface SidebarProps {
  nav: NavKey;
  isMac: boolean;
  courses: string[];
  courseTaskCounts: ReadonlyMap<string, number>;
  selectedCourse: string | null;
  showCourses: boolean;
  pendingReviewTasksCount: number;
  pendingReviewFilesCount: number;
  hasApiKey: boolean;
  settingsOpen: boolean;
  launcherShortcut: string;
  userDisplayName?: string;
  onSelectNav: (nav: NavKey) => void;
  onToggleCourse: (course: string) => void;
  onClearCourse: () => void;
  onOpenCreate: () => void;
  onOpenSettings: () => void;
  onOpenShortcutsHelp: () => void;
  onToggleLauncher: () => void;
  onToggleMaximize: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  nav,
  isMac,
  courses,
  courseTaskCounts,
  selectedCourse,
  showCourses,
  pendingReviewTasksCount,
  pendingReviewFilesCount,
  hasApiKey,
  launcherShortcut,
  userDisplayName,
  onSelectNav,
  onToggleCourse,
  onClearCourse,
  onOpenCreate,
  onToggleLauncher,
  onToggleMaximize,
}) => {
  const navItems: Array<{
    key: NavKey;
    label: string;
    renderIcon: (active: boolean) => React.ReactNode;
    badge?: number;
  }> = [
    {
      key: "overview",
      label: "看板",
      renderIcon: (active) => <DashboardNavIcon active={active} />,
      badge: pendingReviewTasksCount > 0 ? pendingReviewTasksCount : undefined,
    },
    {
      key: "courses",
      label: "课程",
      renderIcon: (active) => <CoursesNavIcon active={active} />,
    },
    {
      key: "schedule",
      label: "日程",
      renderIcon: (active) => <CalendarNavIcon active={active} />,
    },
    {
      key: "files",
      label: "文件",
      renderIcon: (active) => <FilesNavIcon active={active} />,
      badge: pendingReviewFilesCount > 0 ? pendingReviewFilesCount : undefined,
    },
    {
      key: "profile",
      label: "资料",
      renderIcon: (active) => <ProfileNavIcon active={active} />,
    },
  ];

  const activeNavIdx = Math.max(
    0,
    navItems.findIndex((i) => i.key === nav)
  );
  const displayName = (userDisplayName ?? "").trim() || "BayDesk";

  return (
    <aside className="flex w-[202px] shrink-0 flex-col border-r border-[var(--sidebar-border)] bg-[var(--sidebar-bg)] px-3 pb-3.5 transition-colors duration-250 select-none">
      {/* Brand */}
      <div
        onDoubleClick={onToggleMaximize}
        className={`drag-region flex h-[58px] shrink-0 items-center px-2.5 ${
          isMac ? "justify-end" : "justify-start"
        }`}
      >
        <div className="flex items-center gap-2.5">
          <img
            src={appIcon}
            alt="BayDesk"
            draggable={false}
            className="h-6 w-6 shrink-0 object-contain"
          />
          <span className="text-[15.5px] font-semibold tracking-[-0.02em] text-[var(--sidebar-ink-active)]">
            BayDesk
          </span>
        </div>
      </div>

      {/* Primary Action Pill */}
      <div className="mb-3 px-0.5">
        <button
          type="button"
          onClick={onOpenCreate}
          title={`新建 (${formatShortcut(APP_SHORTCUT_SPECS.createNew, isMac)})`}
          aria-keyshortcuts="Control+N Meta+N"
          className="apple-press flex h-9 w-full items-center gap-2.5 rounded-full bg-[var(--sidebar-action-bg)] px-3.5 text-[13px] font-medium text-[var(--sidebar-ink-active)] hover:bg-[var(--sidebar-action-hover)] cursor-pointer"
        >
          <Plus className="h-4 w-4 text-[var(--accent)]" strokeWidth={2.2} />
          <span>新建</span>
        </button>
      </div>

      {/* Apple Gliding Pill Navigation */}
      <nav className="relative space-y-[2px]">
        <span
          aria-hidden="true"
          style={{
            transform: `translate3d(0, ${activeNavIdx * 40}px, 0)`,
            transition: "transform 320ms var(--ease-apple-out)",
          }}
          className="pointer-events-none absolute top-0 right-0 left-0 h-[38px] rounded-full bg-[var(--sidebar-active-bg)] will-change-transform"
        />

        {navItems.map((item) => {
          const active = nav === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onSelectNav(item.key)}
              className={`apple-press group relative z-10 flex h-[38px] w-full items-center justify-between rounded-full px-3.5 text-[13.5px] cursor-pointer ${
                active
                  ? "font-semibold text-[var(--accent-ink)]"
                  : "font-[460] text-[var(--sidebar-ink)] hover:bg-[var(--sidebar-hover)] hover:text-[var(--sidebar-ink-active)]"
              }`}
            >
              <span className="flex min-w-0 items-center gap-3">
                <span
                  className={`shrink-0 transition-colors ${
                    active
                      ? "text-[var(--accent)]"
                      : "text-[var(--sidebar-icon)] group-hover:text-[var(--sidebar-ink-active)]"
                  }`}
                >
                  {item.renderIcon(active)}
                </span>
                <span className="truncate leading-none">{item.label}</span>
              </span>

              {item.badge !== undefined && (
                <span
                  className="tabular-nums flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1.5 text-[10.5px] leading-none font-semibold"
                  style={{
                    backgroundColor: active
                      ? "var(--sidebar-badge-active-bg)"
                      : "var(--sidebar-badge-bg)",
                    color: active
                      ? "var(--sidebar-badge-active-ink)"
                      : "var(--sidebar-badge-ink)",
                  }}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Optional Course Filter List */}
      {showCourses && courses.length > 0 ? (
        <div className="mt-4 flex min-h-0 flex-1 flex-col border-t border-[var(--sidebar-divider)] pt-3">
          {selectedCourse && (
            <div className="mb-1 flex justify-end px-2">
              <button
                type="button"
                onClick={onClearCourse}
                className="text-[11px] font-medium text-[var(--accent)] hover:underline cursor-pointer"
              >
                全部
              </button>
            </div>
          )}
          <div className="flex-1 space-y-0.5 overflow-y-auto pr-0.5">
            {courses.map((course, idx) => {
              const active = selectedCourse === course;
              const tonal = getTonalSurface(course, courses, idx);
              const count = courseTaskCounts.get(course) ?? 0;

              return (
                <button
                  key={course}
                  type="button"
                  onClick={() => onToggleCourse(course)}
                  style={
                    active
                      ? { backgroundColor: tonal.bg, color: tonal.ink }
                      : undefined
                  }
                  className={`flex h-[32px] w-full items-center justify-between gap-2 rounded-full px-3 text-left text-[12.5px] transition-colors cursor-pointer ${
                    active
                      ? "font-semibold"
                      : "font-[450] text-[var(--sidebar-ink)] hover:bg-[var(--sidebar-hover)] hover:text-[var(--sidebar-ink-active)]"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span
                      style={{ backgroundColor: tonal.bar }}
                      className="h-2 w-2 shrink-0 rounded-full"
                    />
                    <span className="truncate">{course}</span>
                  </span>
                  {count > 0 && (
                    <span className="tabular-nums shrink-0 text-[11px] opacity-65">
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="flex-1" />
      )}

      {/* Minimal Bottom Footer */}
      <div className="mt-2 flex shrink-0 items-center justify-between gap-1 border-t border-[var(--sidebar-divider)] pt-2.5">
        <button
          type="button"
          onClick={() => onSelectNav("profile")}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-full px-2 py-1.5 text-left transition-colors hover:bg-[var(--sidebar-hover)] cursor-pointer"
        >
          <span className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--surface-tonal)] text-[var(--ink-secondary)]">
            <User className="h-3.5 w-3.5" strokeWidth={2} />
            {!hasApiKey && (
              <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-[var(--tone-amber-dot)] ring-2 ring-[var(--sidebar-bg)]" />
            )}
          </span>
          <span className="truncate text-[12.5px] font-medium text-[var(--sidebar-ink-active)]">
            {displayName}
          </span>
        </button>

        <button
          type="button"
          onClick={onToggleLauncher}
          title={formatShortcutLabel(launcherShortcut, isMac)}
          aria-label="快捷悬浮框"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--sidebar-icon)] transition-colors hover:bg-[var(--sidebar-hover)] hover:text-[var(--sidebar-ink-active)] cursor-pointer"
        >
          <Sparkles className="h-4 w-4" strokeWidth={1.85} />
        </button>
      </div>
    </aside>
  );
};
