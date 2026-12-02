import React from "react";
import { Check } from "lucide-react";
import type {
  AccentPreference,
  FontPreference,
  UiPreferences,
} from "../../lib/preferences";
import {
  getTransitionOriginFromEvent,
  type ThemePreference,
  type ThemeTransitionOrigin,
} from "../../lib/theme";

interface AppearanceTabProps {
  theme: ThemePreference;
  prefs: UiPreferences;
  onChangeTheme: (next: ThemePreference, origin?: ThemeTransitionOrigin) => void;
  onChangePrefs: (
    patch: Partial<UiPreferences>,
    origin?: ThemeTransitionOrigin
  ) => void;
}

const ACCENT_OPTIONS: Array<{
  value: AccentPreference;
  label: string;
  /** Material You tri-color palette preview: top container, bottom-left accent, bottom-right tertiary */
  topColor: string;
  leftColor: string;
  rightColor: string;
}> = [
  {
    value: "blue",
    label: "晴空蓝",
    topColor: "#d8e6ff",
    leftColor: "#1a56db",
    rightColor: "#d6efe3",
  },
  {
    value: "teal",
    label: "鼠尾草",
    topColor: "#c9efe0",
    leftColor: "#1a6f59",
    rightColor: "#f9e6cf",
  },
  {
    value: "violet",
    label: "鸢尾紫",
    topColor: "#e6ddff",
    leftColor: "#6548c7",
    rightColor: "#fce0e6",
  },
  {
    value: "amber",
    label: "暖陶杏",
    topColor: "#ffe4c4",
    leftColor: "#b8560b",
    rightColor: "#dcebd9",
  },
  {
    value: "slate",
    label: "暖岩灰",
    topColor: "#dfe5f0",
    leftColor: "#3b4454",
    rightColor: "#ddebe5",
  },
];

const FONT_OPTIONS: Array<{
  value: FontPreference;
  label: string;
  sample: string;
  family: string;
}> = [
  {
    value: "sans",
    label: "现代几何",
    sample: "Aa 永",
    family: '"Plus Jakarta Sans Variable", "Inter Variable", "Noto Sans SC Variable", sans-serif',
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
    <div className="space-y-6">
      {/* Theme Selector Cards */}
      <div className="space-y-3">
        <div className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
          主题模式
        </div>
        <div className="grid grid-cols-3 gap-3">
          {THEME_OPTIONS.map((opt) => {
            const selected = theme === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={(e) =>
                  onChangeTheme(opt.value, getTransitionOriginFromEvent(e))
                }
                className={`m3-press group flex flex-col overflow-hidden rounded-[20px] p-2.5 text-left transition-all cursor-pointer ${
                  selected
                    ? "bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)] ring-2 ring-[var(--accent)]"
                    : "bg-[var(--surface-subtle)] hover:bg-[var(--surface-tonal)]"
                }`}
              >
                <div className="mb-2.5 flex h-12 w-full overflow-hidden rounded-[12px] border border-black/8">
                  {opt.value === "light" && (
                    <>
                      <div className="w-1/4 bg-[#f5f8fe] p-1.5">
                        <div className="h-2.5 w-2.5 rounded-[4px] bg-[#d8e6ff]" />
                        <div className="mt-1.5 h-1.5 w-full rounded-full bg-[#1a56db]/75" />
                      </div>
                      <div className="flex-1 bg-[#eef3fb] p-1.5">
                        <div className="flex gap-1">
                          <div className="h-3.5 flex-[1.4] rounded-[5px] bg-[#d8e6ff]" />
                          <div className="h-3.5 flex-1 rounded-[5px] bg-white" />
                        </div>
                        <div className="mt-1 flex gap-1">
                          <div className="h-3.5 flex-[1.4] rounded-[5px] bg-white" />
                          <div className="h-3.5 flex-1 rounded-[5px] bg-[#d6efe3]" />
                        </div>
                      </div>
                    </>
                  )}
                  {opt.value === "dark" && (
                    <>
                      <div className="w-1/4 bg-[#151924] p-1.5">
                        <div className="h-2.5 w-2.5 rounded-[4px] bg-[#1f3563]" />
                        <div className="mt-1.5 h-1.5 w-full rounded-full bg-[#8cb2ff]/85" />
                      </div>
                      <div className="flex-1 bg-[#11151e] p-1.5">
                        <div className="flex gap-1">
                          <div className="h-3.5 flex-[1.4] rounded-[5px] bg-[#1b315c]" />
                          <div className="h-3.5 flex-1 rounded-[5px] bg-[#1b202d]" />
                        </div>
                        <div className="mt-1 flex gap-1">
                          <div className="h-3.5 flex-[1.4] rounded-[5px] bg-[#1b202d]" />
                          <div className="h-3.5 flex-1 rounded-[5px] bg-[#17352b]" />
                        </div>
                      </div>
                    </>
                  )}
                  {opt.value === "system" && (
                    <>
                      <div className="flex w-1/2 flex-col gap-1 bg-[#eef3fb] p-1.5">
                        <div className="h-3.5 w-full rounded-[5px] bg-[#d8e6ff]" />
                        <div className="h-3.5 w-full rounded-[5px] bg-white" />
                      </div>
                      <div className="flex w-1/2 flex-col gap-1 bg-[#11151e] p-1.5">
                        <div className="h-3.5 w-full rounded-[5px] bg-[#1b315c]" />
                        <div className="h-3.5 w-full rounded-[5px] bg-[#1b202d]" />
                      </div>
                    </>
                  )}
                </div>

                <div className="flex items-center justify-between px-1">
                  <span className="text-[13px] font-semibold text-[var(--ink-primary)]">
                    {opt.label}
                  </span>
                  {selected && (
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--accent)] text-white dark:text-[#0b1830]">
                      <Check className="h-3 w-3" strokeWidth={3} />
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Dynamic Color Swatches */}
      <div className="space-y-3 border-t border-[var(--border-subtle)] pt-5">
        <div className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
          主题色
        </div>
        <div className="grid grid-cols-5 gap-2.5">
          {ACCENT_OPTIONS.map((opt) => {
            const selected = prefs.accent === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={(e) =>
                  onChangePrefs(
                    { accent: opt.value },
                    getTransitionOriginFromEvent(e)
                  )
                }
                className={`m3-press group flex flex-col items-center gap-2 rounded-[20px] py-3 px-2 transition-all cursor-pointer ${
                  selected
                    ? "bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)] ring-2 ring-[var(--accent)]"
                    : "bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:bg-[var(--surface-tonal)] hover:text-[var(--ink-primary)]"
                }`}
              >
                {/* Pixel Wallpaper & Style Tri-Color Split Circle */}
                <span
                  style={{
                    transition: "transform 280ms var(--motion-spring-crisp)",
                  }}
                  className="relative flex h-11 w-11 items-center justify-center overflow-hidden rounded-full shadow-[var(--shadow-xs)] group-hover:scale-[1.08]"
                >
                  <span
                    className="absolute inset-x-0 top-0 h-1/2"
                    style={{ backgroundColor: opt.topColor }}
                  />
                  <span
                    className="absolute bottom-0 left-0 h-1/2 w-1/2"
                    style={{ backgroundColor: opt.leftColor }}
                  />
                  <span
                    className="absolute right-0 bottom-0 h-1/2 w-1/2"
                    style={{ backgroundColor: opt.rightColor }}
                  />
                  {selected && (
                    <span className="relative z-10 flex h-5 w-5 items-center justify-center rounded-full bg-white text-[#181c26] shadow-xs">
                      <Check className="h-3 w-3" strokeWidth={3} />
                    </span>
                  )}
                </span>
                <span className="text-[12px] font-semibold">{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selectable Font Presets */}
      <div className="space-y-3 border-t border-[var(--border-subtle)] pt-5">
        <div className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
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
                className={`m3-press flex items-center justify-between rounded-[18px] px-4 py-3 text-left transition-all cursor-pointer ${
                  selected
                    ? "bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)] ring-2 ring-[var(--accent)]"
                    : "bg-[var(--surface-subtle)] hover:bg-[var(--surface-tonal)]"
                }`}
              >
                <div className="min-w-0">
                  <div
                    className="text-[13.5px] font-semibold text-[var(--ink-primary)]"
                    style={{ fontFamily: opt.family }}
                  >
                    {opt.label}
                  </div>
                </div>
                <span
                  className={`text-[15px] font-semibold ${
                    selected ? "text-[var(--surface-primary-on-container)]" : "text-[var(--ink-muted)]"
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
