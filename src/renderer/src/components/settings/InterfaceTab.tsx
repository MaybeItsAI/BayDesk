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
  { value: "overview", label: "个人看板" },
  { value: "courses", label: "课程空间" },
  { value: "schedule", label: "日程中心" },
  { value: "files", label: "文件中心" },
];

const DENSITY_OPTIONS: Array<{ value: DensityPreference; label: string }> = [
  { value: "standard", label: "标准" },
  { value: "compact", label: "紧凑" },
];

const REMIND_PRESETS = [
  { minutes: 1440, label: "提前 24h" },
  { minutes: 120, label: "提前 2h" },
  { minutes: 30, label: "提前 30m" },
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

  const remindersEnabled = settings.remindersEnabled !== false;
  const defaultRemindMinutes = settings.defaultRemindMinutes ?? [1440, 120, 30];
  const openAtLogin = Boolean(settings.openAtLogin);

  async function saveShortcut(acc: string) {
    setShortcutInput(acc);
    const res = await window.baydesk.updateShortcut(acc);
    if (res.ok) onToast("快捷键已更新", "success");
    else onToast("快捷键注册失败", "warn");
  }

  async function toggleReminders() {
    await window.baydesk.updateReminders({ enabled: !remindersEnabled });
    onToast(!remindersEnabled ? "已开启 DDL 系统提醒" : "已关闭系统提醒", "success");
  }

  async function toggleDefaultRemindMinute(minutes: number) {
    const next = defaultRemindMinutes.includes(minutes)
      ? defaultRemindMinutes.filter((m) => m !== minutes)
      : [...defaultRemindMinutes, minutes].sort((a, b) => b - a);
    await window.baydesk.updateReminders({ defaultRemindMinutes: next });
  }

  async function toggleOpenAtLogin() {
    const res = await window.baydesk.setOpenAtLogin(!openAtLogin);
    if (res.ok) {
      onToast(res.openAtLogin ? "已开启开机自启" : "已关闭开机自启", "success");
    } else {
      onToast(res.error ?? "设置开机自启失败", "warn");
    }
  }

  return (
    <div className="divide-y divide-[var(--border-subtle)]">
      {/* Default Startup View */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4">
        <div className="text-[13.5px] font-[520] text-[var(--ink-primary)]">
          启动默认页
        </div>
        <div className="ui-segmented">
          {DEFAULT_NAV_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => onChangePrefs({ defaultNav: opt.value })}
              className={`h-[26px] rounded-[6px] px-2.5 text-[12px] font-[520] transition-all cursor-pointer ${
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
        <div className="text-[13.5px] font-[520] text-[var(--ink-primary)]">
          列表密度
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
        <div className="text-[13.5px] font-[520] text-[var(--ink-primary)]">
          侧栏显示课程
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

      {/* Native DDL Reminders */}
      <div className="space-y-2.5 py-4">
        <div className="flex items-center justify-between gap-4">
          <div className="text-[13.5px] font-[520] text-[var(--ink-primary)]">
            DDL 系统提醒
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={remindersEnabled}
            onClick={toggleReminders}
            className={`relative inline-flex h-[22px] w-[38px] shrink-0 items-center rounded-full transition-colors cursor-pointer ${
              remindersEnabled ? "bg-[var(--accent)]" : "bg-[var(--border-strong)]"
            }`}
          >
            <span
              className={`inline-block h-[16px] w-[16px] rounded-full bg-white shadow-xs transition-transform ${
                remindersEnabled ? "translate-x-[19px]" : "translate-x-[3px]"
              }`}
            />
          </button>
        </div>

        {remindersEnabled && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            {REMIND_PRESETS.map((opt) => {
              const active = defaultRemindMinutes.includes(opt.minutes);
              return (
                <button
                  key={opt.minutes}
                  type="button"
                  onClick={() => toggleDefaultRemindMinute(opt.minutes)}
                  className={`h-7 rounded-[7px] border px-2.5 text-[11.5px] font-[500] transition-colors cursor-pointer ${
                    active
                      ? "border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                      : "border-[var(--border-default)] bg-[var(--surface-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Open At Login */}
      <div className="flex items-center justify-between gap-4 py-4">
        <div className="text-[13.5px] font-[520] text-[var(--ink-primary)]">
          开机自动启动
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={openAtLogin}
          onClick={toggleOpenAtLogin}
          className={`relative inline-flex h-[22px] w-[38px] shrink-0 items-center rounded-full transition-colors cursor-pointer ${
            openAtLogin ? "bg-[var(--accent)]" : "bg-[var(--border-strong)]"
          }`}
        >
          <span
            className={`inline-block h-[16px] w-[16px] rounded-full bg-white shadow-xs transition-transform ${
              openAtLogin ? "translate-x-[19px]" : "translate-x-[3px]"
            }`}
          />
        </button>
      </div>

      {/* Global Quick Launcher Shortcut */}
      <div className="space-y-2.5 pt-4">
        <div className="flex items-center justify-between">
          <div className="text-[13.5px] font-[520] text-[var(--ink-primary)]">
            快捷悬浮框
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
