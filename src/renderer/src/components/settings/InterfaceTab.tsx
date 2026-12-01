import React, { useEffect, useState } from "react";
import type { AppSettings } from "../../../../shared/types";
import type {
  DefaultNavPreference,
  DensityPreference,
  UiPreferences,
} from "../../lib/preferences";
import { formatShortcutLabel, type ToastFn } from "./shared";

interface InterfaceTabProps {
  settings: AppSettings;
  prefs: UiPreferences;
  isMac: boolean;
  onChangePrefs: (patch: Partial<UiPreferences>) => void;
  onToast: ToastFn;
}

const SHORTCUT_PRESETS = [
  "CommandOrControl+Shift+B",
  "Alt+Shift+Space",
  "CommandOrControl+Alt+B",
];

const DEFAULT_NAV_OPTIONS: Array<{ value: DefaultNavPreference; label: string }> = [
  { value: "overview", label: "仪表盘" },
  { value: "calendar", label: "日历" },
  { value: "files", label: "文件" },
];

const DENSITY_OPTIONS: Array<{ value: DensityPreference; label: string }> = [
  { value: "standard", label: "标准" },
  { value: "compact", label: "紧凑" },
];

export const InterfaceTab: React.FC<InterfaceTabProps> = ({
  settings,
  prefs,
  isMac,
  onChangePrefs,
  onToast,
}) => {
  const [shortcutInput, setShortcutInput] = useState(settings.shortcut);

  useEffect(() => {
    setShortcutInput(settings.shortcut);
  }, [settings.shortcut]);

  async function saveShortcut(acc: string) {
    setShortcutInput(acc);
    const res = await window.baydesk.updateShortcut(acc);
    if (res.ok) onToast("快捷键已更新", "success");
    else onToast("快捷键注册失败", "warn");
  }

  return (
    <div className="divide-y divide-[var(--border-subtle)]">
      {/* Default Startup View */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4">
        <div>
          <div className="text-[13.5px] font-[520] text-[var(--ink-primary)]">
            启动默认页
          </div>
          <div className="mt-0.5 text-[12px] text-[var(--ink-muted)]">
            打开应用时首先进入的视图
          </div>
        </div>
        <div className="ui-segmented">
          {DEFAULT_NAV_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => onChangePrefs({ defaultNav: opt.value })}
              className={`h-[26px] rounded-[6px] px-3 text-[12px] font-[520] transition-all cursor-pointer ${
                prefs.defaultNav === opt.value
                  ? "bg-[var(--surface-canvas)] text-[var(--ink-primary)] shadow-[var(--shadow-xs)]"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* List Density */}
      <div className="flex flex-wrap items-center justify-between gap-4 py-4">
        <div>
          <div className="text-[13.5px] font-[520] text-[var(--ink-primary)]">
            列表密度
          </div>
          <div className="mt-0.5 text-[12px] text-[var(--ink-muted)]">
            调整日程与文件列表的行高间距
          </div>
        </div>
        <div className="ui-segmented">
          {DENSITY_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => onChangePrefs({ density: opt.value })}
              className={`h-[26px] rounded-[6px] px-3 text-[12px] font-[520] transition-all cursor-pointer ${
                prefs.density === opt.value
                  ? "bg-[var(--surface-canvas)] text-[var(--ink-primary)] shadow-[var(--shadow-xs)]"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Sidebar Courses Toggle */}
      <div className="flex items-center justify-between gap-4 py-4">
        <div>
          <div className="text-[13.5px] font-[520] text-[var(--ink-primary)]">
            侧栏显示课程
          </div>
          <div className="mt-0.5 text-[12px] text-[var(--ink-muted)]">
            在左侧导航栏显示课程快捷筛选列表
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={prefs.showCoursesInSidebar}
          onClick={() =>
            onChangePrefs({
              showCoursesInSidebar: !prefs.showCoursesInSidebar,
            })
          }
          className={`relative inline-flex h-[22px] w-[38px] shrink-0 items-center rounded-full transition-colors cursor-pointer ${
            prefs.showCoursesInSidebar
              ? "bg-[var(--accent)]"
              : "bg-[var(--border-strong)]"
          }`}
        >
          <span
            className={`inline-block h-[16px] w-[16px] rounded-full bg-white shadow-xs transition-transform ${
              prefs.showCoursesInSidebar ? "translate-x-[19px]" : "translate-x-[3px]"
            }`}
          />
        </button>
      </div>

      {/* Global Quick Launcher Shortcut */}
      <div className="space-y-2.5 pt-4">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[13.5px] font-[520] text-[var(--ink-primary)]">
              快捷悬浮框
            </div>
            <div className="mt-0.5 text-[12px] text-[var(--ink-muted)]">
              任意窗口一键呼出解析通知或拖入文件
            </div>
          </div>
          <span
            className={`rounded-[6px] border px-2 py-0.5 text-[11.5px] font-[520] ${
              settings.shortcutRegistered
                ? "border-[var(--tone-success-border)] bg-[var(--tone-success-bg)] text-[var(--tone-success-ink)]"
                : "border-[var(--tone-amber-border)] bg-[var(--tone-amber-bg)] text-[var(--tone-amber-ink)]"
            }`}
          >
            {settings.shortcutRegistered ? "已启用" : "未注册"}
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {SHORTCUT_PRESETS.map((preset) => {
            const selected = shortcutInput === preset;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => saveShortcut(preset)}
                className={`h-8 rounded-[7px] border px-3 font-mono text-[12px] transition-colors cursor-pointer ${
                  selected
                    ? "border-[var(--accent)]/40 bg-[var(--accent-soft)] font-[550] text-[var(--accent-ink)]"
                    : "border-[var(--border-default)] bg-[var(--surface-subtle)] font-[480] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                }`}
              >
                {formatShortcutLabel(preset, isMac)}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
