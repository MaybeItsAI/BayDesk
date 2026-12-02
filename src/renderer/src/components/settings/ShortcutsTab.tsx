import React, { useEffect, useMemo, useState } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import type { AppSettings } from "../../../../shared/types";
import {
  APP_SHORTCUT_SPECS,
  detectAppShortcutConflict,
  resolveAppShortcutDefs,
  type AppShortcutId,
  type CustomShortcutMap,
} from "../../lib/appShortcuts";
import type { UiPreferences } from "../../lib/preferences";
import {
  formatShortcut,
  isSameShortcutSpec,
  keyboardEventToShortcutSpec,
  parseElectronAcceleratorToSpec,
  shortcutSpecToElectronAccelerator,
} from "../../lib/shortcut";
import { formatShortcutLabel, type ToastFn } from "./shared";

interface ShortcutsTabProps {
  settings: AppSettings;
  prefs: UiPreferences;
  isMac: boolean;
  onChangePrefs: (patch: Partial<UiPreferences>) => void;
  onCapturingChange?: (capturing: boolean) => void;
  onToast: ToastFn;
}

type CaptureTarget = AppShortcutId | "globalLauncher" | null;

const GLOBAL_SHORTCUT_PRESETS = [
  "CommandOrControl+Shift+B",
  "Alt+Shift+Space",
  "CommandOrControl+Alt+B",
];

const SHORTCUT_SUB_LABELS: Partial<Record<AppShortcutId, string>> = {
  focusSearch: "全局组合键",
  focusSearchSlash: "单键快搜",
};

export const ShortcutsTab: React.FC<ShortcutsTabProps> = ({
  settings,
  prefs,
  isMac,
  onChangePrefs,
  onCapturingChange,
  onToast,
}) => {
  const [capturingId, setCapturingId] = useState<CaptureTarget>(null);
  const [conflictNotice, setConflictNotice] = useState<{
    targetId: Exclude<CaptureTarget, null>;
    message: string;
  } | null>(null);

  const customShortcuts = prefs.customShortcuts ?? {};
  const resolvedDefs = useMemo(
    () => resolveAppShortcutDefs(customShortcuts),
    [customShortcuts]
  );

  const hasAnyCustom = useMemo(
    () =>
      resolvedDefs.some(
        (def) => !isSameShortcutSpec(def.spec, APP_SHORTCUT_SPECS[def.id])
      ),
    [resolvedDefs]
  );

  useEffect(() => {
    onCapturingChange?.(capturingId !== null);
    return () => onCapturingChange?.(false);
  }, [capturingId, onCapturingChange]);

  useEffect(() => {
    if (!capturingId) return;

    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      if (e.key === "Escape" && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
        setCapturingId(null);
        setConflictNotice(null);
        return;
      }

      const candidate = keyboardEventToShortcutSpec({
        key: e.key,
        code: e.code,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        altKey: e.altKey,
        shiftKey: e.shiftKey,
        isComposing: e.isComposing,
      });
      if (!candidate) return;

      const check = detectAppShortcutConflict(
        capturingId,
        candidate,
        resolvedDefs,
        settings.shortcut
      );

      if (!check.ok) {
        setConflictNotice({
          targetId: capturingId,
          message: `${formatShortcut(candidate, isMac)}：${check.reason}`,
        });
        return;
      }

      setConflictNotice(null);

      if (capturingId === "globalLauncher") {
        const accelerator = shortcutSpecToElectronAccelerator(candidate);
        if (!accelerator) {
          setConflictNotice({
            targetId: "globalLauncher",
            message: "该按键组合无法注册为系统全局热键",
          });
          return;
        }
        setCapturingId(null);
        void window.baydesk.updateShortcut(accelerator).then((res) => {
          if (res.ok) {
            onToast("全局快捷键已更新", "success");
          } else {
            setConflictNotice({
              targetId: "globalLauncher",
              message: res.message ?? "系统热键已被其他应用占用，请更换组合",
            });
            onToast("全局热键冲突或注册失败", "warn");
          }
        });
        return;
      }

      const nextCustom: CustomShortcutMap = { ...customShortcuts };
      if (isSameShortcutSpec(candidate, APP_SHORTCUT_SPECS[capturingId])) {
        delete nextCustom[capturingId];
      } else {
        nextCustom[capturingId] = candidate;
      }
      onChangePrefs({ customShortcuts: nextCustom });
      setCapturingId(null);
      onToast("快捷键已更新", "success");
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [
    capturingId,
    customShortcuts,
    isMac,
    onChangePrefs,
    onToast,
    resolvedDefs,
    settings.shortcut,
  ]);

  function resetSingleShortcut(id: AppShortcutId) {
    const nextCustom: CustomShortcutMap = { ...customShortcuts };
    delete nextCustom[id];
    onChangePrefs({ customShortcuts: nextCustom });
    if (conflictNotice?.targetId === id) setConflictNotice(null);
    onToast("已恢复默认快捷键", "success");
  }

  function resetAllShortcuts() {
    onChangePrefs({ customShortcuts: {} });
    setCapturingId(null);
    setConflictNotice(null);
    onToast("已全部恢复默认快捷键", "success");
  }

  async function applyGlobalPreset(accelerator: string) {
    const spec = parseElectronAcceleratorToSpec(accelerator);
    if (spec) {
      const check = detectAppShortcutConflict(
        "globalLauncher",
        spec,
        resolvedDefs,
        settings.shortcut
      );
      if (!check.ok) {
        setConflictNotice({
          targetId: "globalLauncher",
          message: `${formatShortcutLabel(accelerator, isMac)}：${check.reason}`,
        });
        return;
      }
    }
    setConflictNotice(null);
    setCapturingId(null);
    const res = await window.baydesk.updateShortcut(accelerator);
    if (res.ok) {
      onToast("快捷悬浮框热键已更新", "success");
    } else {
      setConflictNotice({
        targetId: "globalLauncher",
        message: res.message ?? "系统热键已被其他应用占用",
      });
      onToast("快捷键注册失败", "warn");
    }
  }

  return (
    <div className="space-y-5">
      {/* Intro & Reset All */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12.5px] text-[var(--ink-muted)]">
          点击任意快捷键即可重新录制，自动检测应用内与系统热键冲突
        </p>
        {hasAnyCustom && (
          <button
            type="button"
            onClick={resetAllShortcuts}
            className="btn-secondary !h-8 !px-3 !text-[12px]"
          >
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={2} />
            <span>恢复默认</span>
          </button>
        )}
      </div>

      {/* Section 1: In-App Shortcuts */}
      <div className="overflow-hidden rounded-[20px] bg-[var(--surface-subtle)] divide-y divide-[var(--border-subtle)]">
        {resolvedDefs.map((def) => {
          const isCapturing = capturingId === def.id;
          const isCustomized = !isSameShortcutSpec(
            def.spec,
            APP_SHORTCUT_SPECS[def.id]
          );
          const sub = SHORTCUT_SUB_LABELS[def.id];
          const rowConflict =
            conflictNotice?.targetId === def.id ? conflictNotice.message : null;

          return (
            <div key={def.id} className="px-4 py-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[13px] font-medium text-[var(--ink-primary)]">
                      {def.label}
                    </span>
                    {sub && (
                      <span className="rounded-full bg-[var(--surface-tonal)] px-2 py-px text-[10.5px] font-medium text-[var(--ink-muted)]">
                        {sub}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {isCustomized && !isCapturing && (
                    <button
                      type="button"
                      onClick={() => resetSingleShortcut(def.id)}
                      title="恢复默认"
                      aria-label={`恢复${def.label}默认快捷键`}
                      className="m3-icon-btn h-7 w-7"
                    >
                      <RotateCcw className="h-3.5 w-3.5" strokeWidth={2} />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setConflictNotice(null);
                      setCapturingId(isCapturing ? null : def.id);
                    }}
                    className={`m3-press h-8 min-w-[84px] rounded-full px-3 font-mono text-[12px] font-semibold whitespace-nowrap cursor-pointer ${
                      isCapturing
                        ? "bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)] ring-2 ring-[var(--accent)]"
                        : isCustomized
                          ? "bg-[var(--surface-primary-container)]/75 text-[var(--surface-primary-on-container)] hover:bg-[var(--surface-primary-container)]"
                          : "bg-[var(--surface-tonal)] text-[var(--ink-primary)] hover:bg-[var(--surface-tonal-hover)]"
                    }`}
                  >
                    {isCapturing
                      ? "请按键… (Esc 取消)"
                      : formatShortcut(def.spec, isMac)}
                  </button>
                </div>
              </div>

              {rowConflict && (
                <div className="mt-2 flex items-center gap-1.5 rounded-[12px] bg-[var(--tone-danger-bg)] px-3 py-1.5 text-[12px] font-medium text-[var(--tone-danger-ink)]">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={2.1} />
                  <span>{rowConflict}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Section 2: Global Quick Launcher Shortcut */}
      <div className="space-y-3 rounded-[20px] bg-[var(--surface-subtle)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
              快捷悬浮框（全局热键）
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                settings.shortcutRegistered
                  ? "bg-[var(--tone-success-bg)] text-[var(--tone-success-ink)]"
                  : "bg-[var(--tone-amber-bg)] text-[var(--tone-amber-ink)]"
              }`}
            >
              {settings.shortcutRegistered ? "已生效" : "未注册"}
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              setConflictNotice(null);
              setCapturingId(
                capturingId === "globalLauncher" ? null : "globalLauncher"
              );
            }}
            className={`m3-press h-8 min-w-[100px] rounded-full px-3.5 font-mono text-[12px] font-semibold whitespace-nowrap cursor-pointer ${
              capturingId === "globalLauncher"
                ? "bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)] ring-2 ring-[var(--accent)]"
                : "bg-[var(--surface-card)] text-[var(--ink-primary)] shadow-[var(--shadow-xs)] hover:bg-[var(--surface-tonal)]"
            }`}
          >
            {capturingId === "globalLauncher"
              ? "请按键… (Esc 取消)"
              : formatShortcutLabel(settings.shortcut, isMac)}
          </button>
        </div>

        {conflictNotice?.targetId === "globalLauncher" && (
          <div className="flex items-center gap-1.5 rounded-[12px] bg-[var(--tone-danger-bg)] px-3 py-1.5 text-[12px] font-medium text-[var(--tone-danger-ink)]">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={2.1} />
            <span>{conflictNotice.message}</span>
          </div>
        )}

        {settings.shortcutFallbackMessage && !settings.shortcutRegistered && (
          <div className="rounded-[12px] bg-[var(--tone-amber-bg)] px-3 py-1.5 text-[12px] font-medium text-[var(--tone-amber-ink)]">
            {settings.shortcutFallbackMessage}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11.5px] text-[var(--ink-muted)]">推荐预设</span>
          {GLOBAL_SHORTCUT_PRESETS.map((preset) => {
            const selected = settings.shortcut === preset;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => void applyGlobalPreset(preset)}
                className={`m3-press h-7.5 rounded-full px-3 font-mono text-[11.5px] transition-colors cursor-pointer ${
                  selected
                    ? "bg-[var(--surface-primary-container)] font-semibold text-[var(--surface-primary-on-container)]"
                    : "bg-[var(--surface-tonal)] font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-tonal-hover)] hover:text-[var(--ink-primary)]"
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
