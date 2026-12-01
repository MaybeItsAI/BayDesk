import React from "react";
import { Plus, Sparkles, User, X } from "lucide-react";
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
    {
      key: "profile",
      label: "资料",
      renderIcon: (active) => (
        <ProfileNavIcon active={active} className="h-[19px] w-[19px]" />
      ),
    },
  ];

  const activeNavIdx = Math.max(
    0,
    navItems.findIndex((i) => i.key === nav)
  );
  const displayName = (userDisplayName ?? "").trim() || "BayDesk";
  const avatarInitial = userDisplayName?.trim()
    ? userDisplayName.trim().slice(0, 1)
    : null;

  return (
    <aside className="flex w-[80px] shrink-0 flex-col items-center border-r border-[var(--sidebar-border)] bg-[var(--sidebar-bg)] pb-3.5 transition-colors duration-250 select-none">
      {/* Brand Mark / Window Drag Area */}
      <div
        onDoubleClick={onToggleMaximize}
        className={`drag-region flex w-full shrink-0 items-center justify-center ${
          isMac ? "h-[74px] pt-[30px]" : "h-[58px]"
        }`}
      >
        <div
          title="BayDesk"
          className="no-drag flex h-9 w-9 items-center justify-center rounded-[13px] bg-[var(--surface-card)] border border-[var(--widget-edge)] shadow-[var(--shadow-pill)]"
        >
          <img
            src={appIcon}
            alt="BayDesk"
            draggable={false}
            className="h-[22px] w-[22px] object-contain"
          />
        </div>
      </div>

      {/* Material 3 Floating Action Button (FAB) */}
      <div className="mt-1.5 mb-3.5 flex justify-center">
        <button
          type="button"
          onClick={onOpenCreate}
          title={`新建 (${formatShortcut(APP_SHORTCUT_SPECS.createNew, isMac)})`}
          aria-label="新建"
          aria-keyshortcuts="Control+N Meta+N"
          className="apple-press flex h-[44px] w-[44px] cursor-pointer items-center justify-center rounded-[16px] border border-[var(--widget-tonal-edge)] bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)] shadow-[var(--shadow-pill)] hover:brightness-[0.97] dark:hover:brightness-110"
        >
          <Plus className="h-[20px] w-[20px]" strokeWidth={2.25} />
        </button>
      </div>

      {/* Material 3 Navigation Rail Destinations with Gliding Capsule */}
      <nav className="relative flex w-full flex-col items-center">
        <span
          aria-hidden="true"
          style={{
            transform: `translate3d(0, ${activeNavIdx * 56}px, 0)`,
            transition: "transform 320ms var(--ease-apple-out)",
          }}
          className="pointer-events-none absolute top-[3px] left-1/2 -ml-[27px] h-[30px] w-[54px] rounded-full bg-[var(--sidebar-active-bg)] will-change-transform"
        />

        {navItems.map((item) => {
          const active = nav === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onSelectNav(item.key)}
              aria-current={active ? "page" : undefined}
              className="apple-press group relative z-10 flex h-[56px] w-full cursor-pointer flex-col items-center justify-start pt-[3px] gap-[4px]"
            >
              <span
                className={`relative flex h-[30px] w-[54px] items-center justify-center rounded-full transition-colors ${
                  active
                    ? "text-[var(--accent)]"
                    : "text-[var(--sidebar-icon)] group-hover:bg-[var(--sidebar-hover)] group-hover:text-[var(--sidebar-ink-active)]"
                }`}
              >
                {item.renderIcon(active)}

                {item.badge !== undefined && (
                  <span
                    className="tabular-nums absolute -top-[2px] right-[5px] flex h-[15px] min-w-[15px] items-center justify-center rounded-full px-1 text-[9.5px] leading-none font-bold ring-2 ring-[var(--sidebar-bg)]"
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
                className={`text-[11px] leading-none tracking-[0.01em] transition-colors ${
                  active
                    ? "font-semibold text-[var(--sidebar-ink-active)]"
                    : "font-[460] text-[var(--sidebar-ink)] group-hover:text-[var(--sidebar-ink-active)]"
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Compact Morandi Course Filter Chips */}
      {showCourses && courses.length > 0 ? (
        <div className="mt-2.5 flex min-h-0 w-full flex-1 flex-col items-center pt-2.5">
          <div className="mb-2.5 h-px w-8 shrink-0 bg-[var(--sidebar-divider)]" />

          {selectedCourse && (
            <button
              type="button"
              onClick={onClearCourse}
              title="清除课程筛选"
              aria-label="清除课程筛选"
              className="apple-press mb-1.5 flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[var(--surface-tonal)] text-[var(--ink-secondary)] hover:bg-[var(--surface-tonal-hover)] hover:text-[var(--ink-primary)]"
            >
              <X className="h-3 w-3" strokeWidth={2.3} />
            </button>
          )}

          <div className="flex w-full flex-1 flex-col items-center gap-2 overflow-y-auto py-1">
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
                  className={`apple-press relative flex h-[34px] w-[34px] shrink-0 cursor-pointer items-center justify-center rounded-[12px] text-[12px] font-semibold transition-all ${
                    active
                      ? "ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--sidebar-bg)]"
                      : "opacity-85 hover:opacity-100"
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

      {/* Minimal Bottom Utilities & Avatar */}
      <div className="mt-2 flex w-full shrink-0 flex-col items-center gap-2 pt-2.5">
        <div className="mb-0.5 h-px w-8 bg-[var(--sidebar-divider)]" />

        <button
          type="button"
          onClick={onToggleLauncher}
          title={`快捷悬浮框 (${formatShortcutLabel(launcherShortcut, isMac)})`}
          aria-label="快捷悬浮框"
          className="apple-press flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-[var(--sidebar-icon)] hover:bg-[var(--sidebar-hover)] hover:text-[var(--sidebar-ink-active)]"
        >
          <Sparkles className="h-[17px] w-[17px]" strokeWidth={1.85} />
        </button>

        <button
          type="button"
          onClick={() => onSelectNav("profile")}
          title={displayName}
          aria-label={displayName}
          className={`apple-press relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[var(--widget-edge)] text-[12.5px] font-semibold transition-all ${
            nav === "profile"
              ? "bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)] ring-2 ring-[var(--accent)]/40"
              : "bg-[var(--surface-tonal)] text-[var(--ink-secondary)] hover:bg-[var(--surface-tonal-hover)] hover:text-[var(--ink-primary)]"
          }`}
        >
          {avatarInitial ? (
            <span>{avatarInitial}</span>
          ) : (
            <User className="h-4 w-4" strokeWidth={2} />
          )}
          {!hasApiKey && (
            <span
              title="未配置 AI Key"
              className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-[var(--tone-amber-dot)] ring-2 ring-[var(--sidebar-bg)]"
            />
          )}
        </button>
      </div>
    </aside>
  );
};
