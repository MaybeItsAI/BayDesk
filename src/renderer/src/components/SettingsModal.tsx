import React, { useEffect, useRef, useState } from "react";
import {
  Folder,
  Keyboard,
  KeyRound,
  Palette,
  Puzzle,
  SlidersHorizontal,
  Tag,
  X,
} from "lucide-react";
import { isLocalAiEndpoint } from "../../../shared/aiEndpoint";
import type {
  AppSettings,
  PluginSummary,
  UpdateCheckResult,
  UpdateDownloadStatus,
} from "../../../shared/types";
import type { UiPreferences } from "../lib/preferences";
import type { ThemePreference, ThemeTransitionOrigin } from "../lib/theme";
import { usePresence } from "../lib/usePresence";
import { ApiTab } from "./settings/ApiTab";
import { AppearanceTab } from "./settings/AppearanceTab";
import { FilesTab } from "./settings/FilesTab";
import { InterfaceTab } from "./settings/InterfaceTab";
import { PluginsTab } from "./settings/PluginsTab";
import { ShortcutsTab } from "./settings/ShortcutsTab";
import { TAB_TITLES, type SettingsTab, type ToastFn } from "./settings/shared";
import { TagsTab } from "./settings/TagsTab";

export type { SettingsTab } from "./settings/shared";

interface SettingsModalProps {
  open: boolean;
  initialTab?: SettingsTab;
  initialPluginId?: string | null;
  settings: AppSettings;
  plugins: PluginSummary[];
  theme: ThemePreference;
  prefs: UiPreferences;
  isMac: boolean;
  updateInfo: UpdateCheckResult | null;
  updateDownload: UpdateDownloadStatus;
  checkingUpdate: boolean;
  onCheckUpdate: () => void;
  onDownloadUpdate: () => void;
  onInstallUpdate: () => void;
  onClose: () => void;
  onChangeTheme: (next: ThemePreference, origin?: ThemeTransitionOrigin) => void;
  onChangePrefs: (
    patch: Partial<UiPreferences>,
    origin?: ThemeTransitionOrigin
  ) => void;
  onToast: ToastFn;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  initialTab = "appearance",
  initialPluginId = null,
  settings,
  plugins,
  theme,
  prefs,
  isMac,
  updateInfo,
  updateDownload,
  checkingUpdate,
  onCheckUpdate,
  onDownloadUpdate,
  onInstallUpdate,
  onClose,
  onChangeTheme,
  onChangePrefs,
  onToast,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [tabDir, setTabDir] = useState<"initial" | "down" | "up">("initial");
  const [capturingShortcut, setCapturingShortcut] = useState(false);
  const prevOpenRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const justOpened = open && !prevOpenRef.current;
    prevOpenRef.current = open;
    if (justOpened) {
      setActiveTab(initialTab);
      setTabDir("initial");
      setCapturingShortcut(false);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open || capturingShortcut) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, capturingShortcut]);

  const presence = usePresence(open, 250);

  if (!presence.mounted) return null;

  const navTabs: Array<{
    key: SettingsTab;
    label: string;
    icon: React.ReactNode;
    dot?: boolean;
  }> = [
    {
      key: "appearance",
      label: "外观",
      icon: <Palette className="h-[16px] w-[16px]" strokeWidth={1.85} />,
    },
    {
      key: "interface",
      label: "界面",
      icon: <SlidersHorizontal className="h-[16px] w-[16px]" strokeWidth={1.85} />,
      dot: Boolean(updateInfo?.hasUpdate),
    },
    {
      key: "files",
      label: "文件",
      icon: <Folder className="h-[16px] w-[16px]" strokeWidth={1.85} />,
    },
    {
      key: "tags",
      label: "标签",
      icon: <Tag className="h-[16px] w-[16px]" strokeWidth={1.85} />,
    },
    {
      key: "api",
      label: "接口",
      icon: <KeyRound className="h-[16px] w-[16px]" strokeWidth={1.85} />,
      dot: !(settings.ai.hasApiKey || isLocalAiEndpoint(settings.ai.baseUrl)),
    },
    {
      key: "plugins",
      label: "插件",
      icon: <Puzzle className="h-[16px] w-[16px]" strokeWidth={1.85} />,
      dot: plugins.some((p) => p.status === "error"),
    },
    {
      key: "shortcuts",
      label: "快捷键",
      icon: <Keyboard className="h-[16px] w-[16px]" strokeWidth={1.85} />,
    },
  ];

  const activeTabIdx = Math.max(
    0,
    navTabs.findIndex((t) => t.key === activeTab)
  );

  function handleSelectTab(nextKey: SettingsTab) {
    if (nextKey === activeTab) return;
    const nextIdx = navTabs.findIndex((t) => t.key === nextKey);
    setTabDir(nextIdx >= activeTabIdx ? "down" : "up");
    setActiveTab(nextKey);
  }

  const tabMotionClass =
    tabDir === "down"
      ? "ui-axis-down"
      : tabDir === "up"
        ? "ui-axis-up"
        : "";

  return (
    <div
      onClick={onClose}
      data-visible={presence.visible ? "true" : "false"}
      className="ui-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-950/25 p-5"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="设置"
        onClick={(e) => e.stopPropagation()}
        data-visible={presence.visible ? "true" : "false"}
        className="ui-sheet-dialog flex h-[576px] max-h-[88vh] w-full max-w-[800px] overflow-hidden rounded-[var(--radius-xl)]"
      >
        <aside className="flex w-[184px] shrink-0 flex-col bg-[var(--sidebar-bg)] p-3.5 select-none">
          <div className="px-3 pt-1.5 pb-3 text-[12px] font-semibold tracking-[0.02em] text-[var(--sidebar-muted)]">
            设置
          </div>
          <nav className="relative space-y-1">
            <span
              aria-hidden="true"
              style={{
                transform: `translate3d(0, ${activeTabIdx * 40}px, 0)`,
                transition: "transform 300ms var(--motion-spring-crisp)",
              }}
              className="pointer-events-none absolute top-0 right-0 left-0 z-0 h-[36px] rounded-full bg-[var(--sidebar-active-bg)] will-change-transform"
            />
            {navTabs.map((item) => {
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => handleSelectTab(item.key)}
                  className={`group relative z-10 flex h-[36px] w-full items-center justify-between rounded-full px-3.5 text-[13.5px] transition-colors duration-160 cursor-pointer ${
                    active
                      ? "font-semibold text-[var(--surface-primary-on-container)]"
                      : "font-medium text-[var(--sidebar-ink)] hover:bg-[var(--sidebar-hover)]"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <span
                      key={active ? "on" : "off"}
                      className={`shrink-0 transition-colors duration-160 ${
                        active
                          ? "m3-nav-icon-pop text-[var(--surface-primary-on-container)]"
                          : "text-[var(--sidebar-icon)] group-hover:text-[var(--sidebar-ink-active)]"
                      }`}
                    >
                      {item.icon}
                    </span>
                    <span className="leading-none">{item.label}</span>
                  </span>
                  {item.dot && (
                    <span className="h-2 w-2 rounded-full bg-[var(--tone-amber-dot)]" />
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col bg-[var(--surface-canvas)]">
          <div className="flex h-[56px] shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-6 select-none">
            <h2
              key={activeTab}
              className={`${tabMotionClass} text-[16px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]`}
            >
              {TAB_TITLES[activeTab]}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭设置"
              className="m3-icon-btn h-8 w-8"
            >
              <X className="h-4 w-4" strokeWidth={2} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-6 py-5">
            <div key={activeTab} className={tabMotionClass}>
              {activeTab === "appearance" && (
                <AppearanceTab
                  theme={theme}
                  prefs={prefs}
                  onChangeTheme={onChangeTheme}
                  onChangePrefs={onChangePrefs}
                />
              )}

              {activeTab === "interface" && (
                <InterfaceTab
                  settings={settings}
                  prefs={prefs}
                  updateInfo={updateInfo}
                  updateDownload={updateDownload}
                  checkingUpdate={checkingUpdate}
                  onCheckUpdate={onCheckUpdate}
                  onDownloadUpdate={onDownloadUpdate}
                  onInstallUpdate={onInstallUpdate}
                  onChangePrefs={onChangePrefs}
                  onToast={onToast}
                />
              )}

              {activeTab === "files" && (
                <FilesTab settings={settings} onToast={onToast} />
              )}

              {activeTab === "tags" && (
                <TagsTab eventTags={settings.eventTags} onToast={onToast} />
              )}

              {activeTab === "api" && (
                <ApiTab ai={settings.ai} onToast={onToast} />
              )}

              {activeTab === "plugins" && (
                <PluginsTab
                  plugins={plugins}
                  initialConfigurePluginId={initialPluginId}
                  onToast={onToast}
                />
              )}

              {activeTab === "shortcuts" && (
                <ShortcutsTab
                  settings={settings}
                  prefs={prefs}
                  isMac={isMac}
                  onChangePrefs={onChangePrefs}
                  onCapturingChange={setCapturingShortcut}
                  onToast={onToast}
                />
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
