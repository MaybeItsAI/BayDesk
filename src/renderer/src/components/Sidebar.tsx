import React from "react";
import { Plus, X } from "lucide-react";
import appIcon from "../assets/app-icon.png";
import { APP_SHORTCUT_SPECS } from "../lib/appShortcuts";
import { getTonalSurface } from "../lib/palette";
import { formatShortcut } from "../lib/shortcut";
import {
  CalendarNavIcon,
  CoursesNavIcon,
  DashboardNavIcon,
  FilesNavIcon,
} from "./SidebarIcons";

export type NavKey = "overview" | "courses" | "schedule" | "files";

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

function getCourseMonogram(course: string): string {
  const trimmed = course.trim();
  if (!trimmed) return "课";
  // If ASCII letters/digits, take up to 2 uppercase characters
  if (/^[A-Za-z0-9]/.test(trimmed)) {
    return trimmed.slice(0, 2).toUpperCase();
  }
  return trimmed.slice(0, 1);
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
  userDisplayName,
  onSelectNav,
  onToggleCourse,
  onClearCourse,
  onOpenCreate,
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
      renderIcon: (active) => (
        <DashboardNavIcon active={active} className="h-[19px] w-[19px]" />
      ),
      badge: pendingReviewTasksCount > 0 ? pendingReviewTasksCount : undefined,
    },
    {
      key: "courses",
      label: "课程",
      renderIcon: (active) => (
        <CoursesNavIcon active={active} className="h-[19px] w-[19px]" />
      ),
    },
    {
      key: "schedule",
      label: "日程",
      renderIcon: (active) => (
        <CalendarNavIcon active={active} className="h-[19px] w-[19px]" />
      ),
    },
    {
      key: "files",
      label: "文件",
      renderIcon: (active) => (
        <FilesNavIcon active={active} className="h-[19px] w-[19px]" />
      ),
      badge: pendingReviewFilesCount > 0 ? pendingReviewFilesCount : undefined,
    },
  ];

  const activeNavIdx = Math.max(
    0,
    navItems.findIndex((i) => i.key === nav)
  );

  return (
    <aside className="flex w-[84px] shrink-0 flex-col items-center bg-[var(--sidebar-bg)] pb-4 transition-colors duration-250 select-none">
      {/* Brand Mark / Window Drag Area */}
      <div
        onDoubleClick={onToggleMaximize}
        className={`drag-region flex w-full shrink-0 items-center justify-center ${
          isMac ? "h-[76px] pt-[30px]" : "h-[62px]"
        }`}
      >
        <div
          title="BayDesk"
          className="no-drag flex h-10 w-10 items-center justify-center rounded-[14px] bg-[var(--surface-card)] shadow-[var(--shadow-xs)]"
        >
          <img
            src={appIcon}
            alt="BayDesk"
            draggable={false}
            className="h-[23px] w-[23px] object-contain"
          />
        </div>
      </div>

      {/* Material 3 Floating Action Button (Standard Squircle FAB) */}
      <div className="mt-1 mb-4 flex justify-center">
        <button
          type="button"
          onClick={onOpenCreate}
          title={`新建 (${formatShortcut(APP_SHORTCUT_SPECS.createNew, isMac)})`}
          aria-label="新建"
          aria-keyshortcuts="Control+N Meta+N"
          className="m3-fab h-[48px] w-[48px]"
        >
          <Plus className="h-[22px] w-[22px]" strokeWidth={2.25} />
        </button>
      </div>

      {/* Material 3 Navigation Rail Destinations with Spring Gliding Indicator */}
      <nav className="relative flex w-full flex-col items-center">
        <span
          aria-hidden="true"
          style={{
            transform: `translate3d(0, ${activeNavIdx * 58}px, 0)`,
            transition: "transform 340ms var(--motion-spatial)",
          }}
          className="pointer-events-none absolute top-[2px] left-1/2 -ml-[28px] h-[32px] w-[56px] rounded-full bg-[var(--sidebar-active-bg)] will-change-transform"
        />

        {navItems.map((item) => {
          const active = nav === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onSelectNav(item.key)}
              aria-current={active ? "page" : undefined}
              className="m3-press group relative z-10 flex h-[58px] w-full cursor-pointer flex-col items-center justify-start gap-[5px] pt-[2px]"
            >
              <span
                className={`relative flex h-[32px] w-[56px] items-center justify-center rounded-full transition-colors ${
                  active
                    ? "text-[var(--surface-primary-on-container)]"
                    : "text-[var(--sidebar-icon)] group-hover:bg-[var(--sidebar-hover)] group-hover:text-[var(--sidebar-ink-active)]"
                }`}
              >
                {item.renderIcon(active)}

                {item.badge !== undefined && (
                  <span
                    className="tabular-nums absolute -top-[2px] right-[5px] flex h-[16px] min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] leading-none font-bold ring-2 ring-[var(--sidebar-bg)]"
                    style={{
                      backgroundColor: active
                        ? "var(--sidebar-badge-active-bg)"
                        : "var(--sidebar-badge-bg)",
                      color: active
                        ? "var(--sidebar-badge-active-ink)"
                        : "var(--sidebar-badge-ink)",
                    }}
                  >
                    {item.badge > 99 ? "99+" : item.badge}
                  </span>
                )}
              </span>

              <span
                className={`text-[11.5px] leading-none tracking-[0.01em] transition-colors ${
                  active
                    ? "font-semibold text-[var(--sidebar-ink-active)]"
                    : "font-medium text-[var(--sidebar-ink)] group-hover:text-[var(--sidebar-ink-active)]"
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Material You Course Filter Squircles */}
      {showCourses && courses.length > 0 ? (
        <div className="mt-3 flex min-h-0 w-full flex-1 flex-col items-center pt-3">
          <div className="mb-3 h-px w-8 shrink-0 bg-[var(--sidebar-divider)]" />

          {selectedCourse && (
            <button
              type="button"
              onClick={onClearCourse}
              title="清除课程筛选"
              aria-label="清除课程筛选"
              className="m3-press mb-2 flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[var(--surface-tonal)] text-[var(--ink-secondary)] hover:bg-[var(--surface-tonal-hover)] hover:text-[var(--ink-primary)]"
            >
              <X className="h-3.5 w-3.5" strokeWidth={2.3} />
            </button>
          )}

          <div className="flex w-full flex-1 flex-col items-center gap-2.5 overflow-y-auto py-1">
            {courses.map((course, idx) => {
              const active = selectedCourse === course;
              const tonal = getTonalSurface(course, courses, idx);
              const count = courseTaskCounts.get(course) ?? 0;

              return (
                <button
                  key={course}
                  type="button"
                  onClick={() => onToggleCourse(course)}
                  title={count > 0 ? `${course} · ${count} 项待办` : course}
                  aria-label={course}
                  style={{
                    backgroundColor: tonal.bg,
                    color: tonal.ink,
                  }}
                  className={`m3-press relative flex h-[36px] w-[36px] shrink-0 cursor-pointer items-center justify-center text-[12.5px] font-bold transition-all ${
                    active
                      ? "rounded-full ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--sidebar-bg)]"
                      : "rounded-[13px] opacity-90 hover:rounded-[16px] hover:opacity-100"
                  }`}
                >
                  <span>{getCourseMonogram(course)}</span>
                  {count > 0 && (
                    <span
                      style={{ backgroundColor: tonal.bar }}
                      className="absolute -right-[2px] -bottom-[2px] h-2.5 w-2.5 rounded-full ring-2 ring-[var(--sidebar-bg)]"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="flex-1" />
      )}
    </aside>
  );
};
