import React from "react";
import { Keyboard, Plus, Sparkles } from "lucide-react";
import appIcon from "../assets/app-icon.png";
import { APP_SHORTCUT_SPECS } from "../lib/appShortcuts";
import { getCourseTone } from "../lib/palette";
import { formatShortcut } from "../lib/shortcut";
import { formatShortcutLabel } from "./settings/shared";
import {
  CalendarNavIcon,
  DashboardNavIcon,
  FilesNavIcon,
  ProfileNavIcon,
  SettingsNavIcon,
} from "./SidebarIcons";

export type NavKey = "overview" | "calendar" | "files" | "profile";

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
  settingsOpen,
  launcherShortcut,
  onSelectNav,
  onToggleCourse,
  onClearCourse,
  onOpenCreate,
  onOpenSettings,
  onOpenShortcutsHelp,
  onToggleLauncher,
  onToggleMaximize,
}) => {
  const navItems: Array<{
    key: NavKey;
    label: string;
    renderIcon: (active: boolean) => React.ReactNode;
    badge?: number;
    badgeTitle?: string;
  }> = [
    {
      key: "overview",
      label: "仪表盘",
      renderIcon: (active) => <DashboardNavIcon active={active} />,
      badge: pendingReviewTasksCount > 0 ? pendingReviewTasksCount : undefined,
      badgeTitle:
        pendingReviewTasksCount > 0
          ? `${pendingReviewTasksCount} 条待确认日程`
          : undefined,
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
      badge: pendingReviewFilesCount > 0 ? pendingReviewFilesCount : undefined,
      badgeTitle:
        pendingReviewFilesCount > 0
          ? `${pendingReviewFilesCount} 个待确认文件`
          : undefined,
    },
    {
      key: "profile",
      label: "我的",
      renderIcon: (active) => <ProfileNavIcon active={active} />,
    },
  ];

  return (
    <aside className="flex w-[220px] shrink-0 flex-col border-r border-[var(--sidebar-border)] bg-[var(--sidebar-bg)] px-3 pb-3 select-none">
      {/* Brand / Safe Drag Area */}
      <div
        onDoubleClick={onToggleMaximize}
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
          onClick={onOpenCreate}
          title={`新建日程或归档文件（${formatShortcut(APP_SHORTCUT_SPECS.createNew, isMac)}）`}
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
              onClick={() => onSelectNav(item.key)}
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
                  title={item.badgeTitle}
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
      {showCourses ? (
        <div className="mt-4 flex min-h-0 flex-1 flex-col border-t border-[var(--sidebar-divider)] pt-4">
          <div className="mb-1.5 flex items-center justify-between px-3">
            <span
              title={`切换分类：${formatShortcut(APP_SHORTCUT_SPECS.prevCategory, isMac)} / ${formatShortcut(APP_SHORTCUT_SPECS.nextCategory, isMac)}`}
              className="text-[11.5px] font-medium tracking-[0.03em] text-[var(--sidebar-muted)]"
            >
              课程
            </span>
            {selectedCourse && (
              <button
                type="button"
                onClick={onClearCourse}
                className="text-[11.5px] font-medium text-[var(--sidebar-accent)] hover:underline cursor-pointer"
              >
                全部
              </button>
            )}
          </div>

          <div className="flex-1 space-y-0.5 overflow-y-auto pr-0.5">
            {courses.map((course) => {
              const active = selectedCourse === course;
              const tone = getCourseTone(course, courses);
              const activeCount = courseTaskCounts.get(course) ?? 0;

              return (
                <button
                  key={course}
                  type="button"
                  onClick={() => onToggleCourse(course)}
                  className={`flex h-[34px] w-full items-center justify-between gap-2 rounded-[9px] px-3 text-left text-[13.5px] transition-colors cursor-pointer ${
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
                  <span className="flex min-w-0 items-center gap-3">
                    <span className="flex w-[18px] shrink-0 items-center justify-center">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: tone.ink }}
                      />
                    </span>
                    <span className="truncate">{course}</span>
                  </span>

                  {activeCount > 0 && (
                    <span
                      className={`tabular-nums shrink-0 text-[11px] font-medium ${
                        active ? "opacity-85" : "text-[var(--sidebar-muted)]"
                      }`}
                    >
                      {activeCount}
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

      {/* Bottom Pinned Settings + Quick Triggers */}
      <div className="mt-2 flex shrink-0 items-center gap-1 border-t border-[var(--sidebar-divider)] pt-2.5">
        <button
          type="button"
          onClick={onOpenSettings}
          title={`设置（${formatShortcut(APP_SHORTCUT_SPECS.openSettings, isMac)}）`}
          aria-keyshortcuts="Control+, Meta+,"
          className={`group flex h-[36px] min-w-0 flex-1 items-center justify-between rounded-[10px] px-3 text-[14px] tracking-[-0.005em] transition-colors cursor-pointer ${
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

          {!hasApiKey && (
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
          )}
        </button>

        <button
          type="button"
          onClick={onToggleLauncher}
          title={`唤出快捷悬浮框（${formatShortcutLabel(launcherShortcut, isMac)}）`}
          aria-label="唤出快捷悬浮框"
          className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[9px] text-[var(--sidebar-icon)] transition-colors hover:bg-[var(--sidebar-hover)] hover:text-[var(--sidebar-ink-active)] cursor-pointer"
        >
          <Sparkles className="h-[15px] w-[15px]" strokeWidth={1.85} />
        </button>

        <button
          type="button"
          onClick={onOpenShortcutsHelp}
          title={`快捷键列表（${formatShortcut(APP_SHORTCUT_SPECS.showShortcuts, isMac)}）`}
          aria-label="快捷键列表"
          className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[9px] text-[var(--sidebar-icon)] transition-colors hover:bg-[var(--sidebar-hover)] hover:text-[var(--sidebar-ink-active)] cursor-pointer"
        >
          <Keyboard className="h-[15px] w-[15px]" strokeWidth={1.85} />
        </button>
      </div>
    </aside>
  );
};
