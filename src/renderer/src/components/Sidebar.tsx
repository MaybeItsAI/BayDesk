import React from "react";
import { Plus } from "lucide-react";
import appIcon from "../assets/app-icon.png";
import { APP_SHORTCUT_SPECS } from "../lib/appShortcuts";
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
  pendingReviewTasksCount: number;
  pendingReviewFilesCount: number;
  createShortcutLabel?: string;
  onSelectNav: (nav: NavKey) => void;
  onOpenCreate: () => void;
  onToggleMaximize: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  nav,
  isMac,
  pendingReviewTasksCount,
  pendingReviewFilesCount,
  createShortcutLabel,
  onSelectNav,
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

  const fabShortcut =
    createShortcutLabel ?? formatShortcut(APP_SHORTCUT_SPECS.createNew, isMac);

  return (
    <aside className="flex w-[84px] shrink-0 flex-col items-center bg-[var(--sidebar-bg)] pb-4 select-none">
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
          title={`新建 (${fabShortcut})`}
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

      <div className="flex-1" />
    </aside>
  );
};
