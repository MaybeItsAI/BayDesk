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

const ACCENT_PREVIEW_SWATCHES: Record<
  AccentPreference,
  {
    light: { rail: string; app: string; primary: string; accent: string; tertiary: string };
    dark: { rail: string; app: string; card: string; primary: string; accent: string; tertiary: string };
  }
> = {
  blue: {
    light: { rail: "#f5f8fe", app: "#eef3fb", primary: "#d8e6ff", accent: "#1a56db", tertiary: "#d6efe3" },
    dark: { rail: "#151924", app: "#11151e", card: "#1b202d", primary: "#1b315c", accent: "#8cb2ff", tertiary: "#17352b" },
  },
  teal: {
    light: { rail: "#f4f9f7", app: "#edf4f1", primary: "#c9efe0", accent: "#1a6f59", tertiary: "#f9e6cf" },
    dark: { rail: "#141d1a", app: "#101715", card: "#1a2522", primary: "#16382e", accent: "#68cfb0", tertiary: "#382c1d" },
  },
  violet: {
    light: { rail: "#f8f6fd", app: "#f3f0fa", primary: "#e6ddff", accent: "#6548c7", tertiary: "#fce0e6" },
    dark: { rail: "#181524", app: "#13111c", card: "#201c2f", primary: "#302259", accent: "#b39eff", tertiary: "#3d212c" },
  },
  amber: {
    light: { rail: "#fbf8f3", app: "#f6f1ea", primary: "#ffe4c4", accent: "#b8560b", tertiary: "#dcebd9" },
    dark: { rail: "#1d1915", app: "#171411", card: "#25201b", primary: "#4a2e14", accent: "#f2a65a", tertiary: "#203320" },
  },
  slate: {
    light: { rail: "#f7f8fa", app: "#f1f2f5", primary: "#dfe5f0", accent: "#3b4454", tertiary: "#ddebe5" },
    dark: { rail: "#17191f", app: "#121418", card: "#1e2129", primary: "#293142", accent: "#a6b2c7", tertiary: "#1c332b" },
  },
  indigo: {
    light: { rail: "#f6f7fd", app: "#f0f1fa", primary: "#e0e4ff", accent: "#4550c2", tertiary: "#d8efe6" },
    dark: { rail: "#151924", app: "#11151e", card: "#1b202d", primary: "#232854", accent: "#959ff2", tertiary: "#17352c" },
  },
};

export const AppearanceTab: React.FC<AppearanceTabProps> = ({
  theme,
  prefs,
  onChangeTheme,
  onChangePrefs,
}) => {
  const preview = ACCENT_PREVIEW_SWATCHES[prefs.accent] ?? ACCENT_PREVIEW_SWATCHES.blue;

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
                className={`m3-press group flex flex-col overflow-hidden rounded-[var(--radius-lg)] p-2.5 text-left transition-all cursor-pointer ${
                  selected
                    ? "bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)] ring-2 ring-[var(--accent)]"
                    : "bg-[var(--surface-subtle)] hover:bg-[var(--surface-tonal)]"
                }`}
              >
                <div className="mb-2.5 flex h-12 w-full overflow-hidden rounded-[var(--radius-sm)] border border-black/8">
                  {opt.value === "light" && (
                    <>
                      <div className="w-1/4 p-1.5" style={{ backgroundColor: preview.light.rail }}>
                        <div className="h-2.5 w-2.5 rounded-[4px]" style={{ backgroundColor: preview.light.primary }} />
                        <div className="mt-1.5 h-1.5 w-full rounded-full opacity-80" style={{ backgroundColor: preview.light.accent }} />
                      </div>
                      <div className="flex-1 p-1.5" style={{ backgroundColor: preview.light.app }}>
                        <div className="flex gap-1">
                          <div className="h-3.5 flex-[1.4] rounded-[5px]" style={{ backgroundColor: preview.light.primary }} />
                          <div className="h-3.5 flex-1 rounded-[5px] bg-white" />
                        </div>
                        <div className="mt-1 flex gap-1">
                          <div className="h-3.5 flex-[1.4] rounded-[5px] bg-white" />
                          <div className="h-3.5 flex-1 rounded-[5px]" style={{ backgroundColor: preview.light.tertiary }} />
                        </div>
                      </div>
                    </>
                  )}
                  {opt.value === "dark" && (
                    <>
                      <div className="w-1/4 p-1.5" style={{ backgroundColor: preview.dark.rail }}>
                        <div className="h-2.5 w-2.5 rounded-[4px]" style={{ backgroundColor: preview.dark.primary }} />
                        <div className="mt-1.5 h-1.5 w-full rounded-full opacity-85" style={{ backgroundColor: preview.dark.accent }} />
                      </div>
                      <div className="flex-1 p-1.5" style={{ backgroundColor: preview.dark.app }}>
                        <div className="flex gap-1">
                          <div className="h-3.5 flex-[1.4] rounded-[5px]" style={{ backgroundColor: preview.dark.primary }} />
                          <div className="h-3.5 flex-1 rounded-[5px]" style={{ backgroundColor: preview.dark.card }} />
                        </div>
                        <div className="mt-1 flex gap-1">
                          <div className="h-3.5 flex-[1.4] rounded-[5px]" style={{ backgroundColor: preview.dark.card }} />
                          <div className="h-3.5 flex-1 rounded-[5px]" style={{ backgroundColor: preview.dark.tertiary }} />
                        </div>
                      </div>
                    </>
                  )}
                  {opt.value === "system" && (
                    <>
                      <div className="flex w-1/2 flex-col gap-1 p-1.5" style={{ backgroundColor: preview.light.app }}>
                        <div className="h-3.5 w-full rounded-[5px]" style={{ backgroundColor: preview.light.primary }} />
                        <div className="h-3.5 w-full rounded-[5px] bg-white" />
                      </div>
                      <div className="flex w-1/2 flex-col gap-1 p-1.5" style={{ backgroundColor: preview.dark.app }}>
                        <div className="h-3.5 w-full rounded-[5px]" style={{ backgroundColor: preview.dark.primary }} />
                        <div className="h-3.5 w-full rounded-[5px]" style={{ backgroundColor: preview.dark.card }} />
                      </div>
                    </>
                  )}
                </div>

                <div className="flex items-center justify-between px-1">
                  <span className="text-[13px] font-semibold text-[var(--ink-primary)]">
                    {opt.label}
                  </span>
                  {selected && (
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--on-accent)]">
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
                className={`m3-press group flex flex-col items-center gap-2 rounded-[var(--radius-lg)] py-3 px-2 transition-all cursor-pointer ${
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
                className={`m3-press flex items-center justify-between rounded-[var(--radius-lg)] px-4 py-3 text-left transition-all cursor-pointer ${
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
