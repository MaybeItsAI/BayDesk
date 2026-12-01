import React from "react";
import { Check } from "lucide-react";
import type {
  AccentPreference,
  FontPreference,
  UiPreferences,
} from "../../lib/preferences";
import type { ThemePreference } from "../../lib/theme";

interface AppearanceTabProps {
  theme: ThemePreference;
  prefs: UiPreferences;
  onChangeTheme: (next: ThemePreference) => void;
  onChangePrefs: (patch: Partial<UiPreferences>) => void;
}

const ACCENT_OPTIONS: Array<{
  value: AccentPreference;
  label: string;
  swatch: string;
}> = [
  { value: "blue", label: "雾蓝", swatch: "#3b63d1" },
  { value: "indigo", label: "靛灰", swatch: "#4c56b8" },
  { value: "teal", label: "青苔", swatch: "#2c7a72" },
  { value: "violet", label: "灰紫", swatch: "#6855a8" },
  { value: "slate", label: "石墨", swatch: "#3d4654" },
];

const FONT_OPTIONS: Array<{
  value: FontPreference;
  label: string;
  sample: string;
  family: string;
}> = [
  {
    value: "sans",
    label: "现代黑体",
    sample: "Aa 永",
    family: '"Inter Variable", "Noto Sans SC Variable", sans-serif',
  },
  {
    value: "serif",
    label: "优雅宋体",
    sample: "Aa 永",
    family: '"Noto Serif SC Variable", Georgia, serif',
  },
  {
    value: "mono",
    label: "极客等宽",
    sample: "01 码",
    family: '"JetBrains Mono Variable", "Noto Sans SC Variable", monospace',
  },
  {
    value: "system",
    label: "系统默认",
    sample: "Aa 永",
    family:
      '-apple-system, "PingFang SC", "Segoe UI Variable", "Microsoft YaHei UI", sans-serif',
  },
];

const THEME_OPTIONS: Array<{ value: ThemePreference; label: string }> = [
  { value: "light", label: "浅色" },
  { value: "dark", label: "深色" },
  { value: "system", label: "跟随系统" },
];

export const AppearanceTab: React.FC<AppearanceTabProps> = ({
  theme,
  prefs,
  onChangeTheme,
  onChangePrefs,
}) => {
  return (
    <div className="space-y-5">
      {/* Theme Selector Cards */}
      <div className="space-y-2.5">
        <div className="text-[13px] font-semibold text-[var(--ink-primary)]">
          主题模式
        </div>
        <div className="grid grid-cols-3 gap-2.5">
          {THEME_OPTIONS.map((opt) => {
            const selected = theme === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => onChangeTheme(opt.value)}
                className={`group flex flex-col overflow-hidden rounded-[10px] border p-2 text-left transition-all cursor-pointer ${
                  selected
                    ? "border-[var(--accent)] bg-[var(--accent-soft)]/50 ring-1 ring-[var(--accent)]"
                    : "border-[var(--border-subtle)] bg-[var(--surface-subtle)]/60 hover:border-[var(--border-strong)]"
                }`}
              >
                <div className="mb-2 flex h-11 w-full overflow-hidden rounded-[6px] border border-black/10">
                  {opt.value === "light" && (
                    <>
                      <div className="w-1/3 border-r border-slate-100 bg-[#fafafb] p-1.5">
                        <div className="h-1.5 w-full rounded-sm bg-[#3b63d1]/75" />
                        <div className="mt-1 h-1 w-3/4 rounded-sm bg-slate-200" />
                      </div>
                      <div className="flex-1 bg-[#f4f5f7] p-1.5">
                        <div className="flex gap-1">
                          <div className="h-2.5 flex-1 rounded-sm bg-[#e8effa]" />
                          <div className="h-2.5 flex-1 rounded-sm bg-[#e7f3ec]" />
                          <div className="h-2.5 flex-1 rounded-sm bg-[#f6efe4]" />
                        </div>
                        <div className="mt-1.5 h-3 w-full rounded-sm bg-white shadow-2xs" />
                      </div>
                    </>
                  )}
                  {opt.value === "dark" && (
                    <>
                      <div className="w-1/3 bg-[#141821] p-1.5">
                        <div className="h-1.5 w-full rounded-sm bg-[#4c8dff]/85" />
                        <div className="mt-1 h-1 w-3/4 rounded-sm bg-slate-700" />
                      </div>
                      <div className="flex-1 bg-[#1b202b] p-1.5">
                        <div className="h-1.5 w-2/3 rounded-sm bg-slate-600" />
                        <div className="mt-1.5 h-1 w-full rounded-sm bg-slate-700/80" />
                        <div className="mt-1 h-1 w-4/5 rounded-sm bg-slate-700/80" />
                      </div>
                    </>
                  )}
                  {opt.value === "system" && (
                    <>
                      <div className="flex w-1/2 flex-col bg-[#eef2f7] p-1.5">
                        <div className="h-1.5 w-3/4 rounded-sm bg-[#1a6dff]/75" />
                        <div className="mt-1.5 h-1 w-full rounded-sm bg-slate-300" />
                      </div>
                      <div className="flex w-1/2 flex-col bg-[#1b202b] p-1.5">
                        <div className="h-1.5 w-3/4 rounded-sm bg-[#4c8dff]/80" />
                        <div className="mt-1.5 h-1 w-full rounded-sm bg-slate-700" />
                      </div>
                    </>
                  )}
                </div>

                <div className="flex items-center justify-between px-0.5">
                  <span className="text-[12.5px] font-[520] text-[var(--ink-primary)]">
                    {opt.label}
                  </span>
                  {selected && (
                    <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[var(--accent)] text-white">
                      <Check className="h-2.5 w-2.5" strokeWidth={3} />
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Accent Swatches */}
      <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-4">
        <div className="text-[13px] font-semibold text-[var(--ink-primary)]">
          强调色
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {ACCENT_OPTIONS.map((opt) => {
            const selected = prefs.accent === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => onChangePrefs({ accent: opt.value })}
                className={`inline-flex h-8 items-center gap-2 rounded-[8px] border px-3 text-[12.5px] transition-colors cursor-pointer ${
                  selected
                    ? "border-[var(--accent)] bg-[var(--accent-soft)] font-[540] text-[var(--accent-ink)]"
                    : "border-[var(--border-subtle)] bg-[var(--surface-canvas)] font-[480] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <span
                  className="h-3 w-3 rounded-full"
                  style={{ backgroundColor: opt.swatch }}
                />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selectable Font Presets */}
      <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-4">
        <div className="text-[13px] font-semibold text-[var(--ink-primary)]">
          字体风格
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          {FONT_OPTIONS.map((opt) => {
            const selected = prefs.font === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => onChangePrefs({ font: opt.value })}
                className={`flex items-center justify-between rounded-[9px] border px-3.5 py-2.5 text-left transition-all cursor-pointer ${
                  selected
                    ? "border-[var(--accent)] bg-[var(--accent-soft)]/60 ring-1 ring-[var(--accent)]"
                    : "border-[var(--border-subtle)] bg-[var(--surface-canvas)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-subtle)]/60"
                }`}
              >
                <div className="min-w-0">
                  <div
                    className="text-[13.5px] font-[540] text-[var(--ink-primary)]"
                    style={{ fontFamily: opt.family }}
                  >
                    {opt.label}
                  </div>
                </div>
                <span
                  className={`text-[14px] font-[520] ${
                    selected ? "text-[var(--accent-ink)]" : "text-[var(--ink-muted)]"
                  }`}
                  style={{ fontFamily: opt.family }}
                >
                  {opt.sample}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
