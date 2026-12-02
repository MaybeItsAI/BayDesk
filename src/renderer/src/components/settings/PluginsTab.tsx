import React, { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowUpCircle,
  ChevronRight,
  FolderPlus,
  Loader2,
  Mail,
  Puzzle,
  RotateCw,
  Trash2,
} from "lucide-react";
import type { PluginSummary } from "../../../../shared/types";
import { PluginConfigView } from "./PluginConfigView";
import type { ToastFn } from "./shared";

interface PluginsTabProps {
  plugins: PluginSummary[];
  initialConfigurePluginId?: string | null;
  onToast: ToastFn;
}

function renderPluginIcon(pluginId: string) {
  if (pluginId.includes("workload")) return <Activity className="h-4 w-4" strokeWidth={2} />;
  if (pluginId.includes("mail")) return <Mail className="h-4 w-4" strokeWidth={2} />;
  return <Puzzle className="h-4 w-4" strokeWidth={2} />;
}

export const PluginsTab: React.FC<PluginsTabProps> = ({
  plugins,
  initialConfigurePluginId = null,
  onToast,
}) => {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmUninstallId, setConfirmUninstallId] = useState<string | null>(null);
  const [configPluginId, setConfigPluginId] = useState<string | null>(
    initialConfigurePluginId
  );

  useEffect(() => {
    if (initialConfigurePluginId) {
      setConfigPluginId(initialConfigurePluginId);
    }
  }, [initialConfigurePluginId]);

  async function handleInstallLocal() {
    if (busyKey) return;
    setBusyKey("__install__");
    try {
      const res = await window.baydesk.pickAndInstallPlugin();
      if (res.canceled) return;
      onToast(
        res.ok ? res.message || "安装成功" : res.error || "安装失败",
        res.ok ? "success" : "error"
      );
    } finally {
      setBusyKey(null);
    }
  }

  async function handleToggleEnable(plugin: PluginSummary) {
    if (busyKey) return;
    const isRunning = plugin.status === "active" || plugin.status === "starting";
    setBusyKey(`toggle:${plugin.id}`);
    try {
      const res = isRunning
        ? await window.baydesk.disablePlugin(plugin.id)
        : await window.baydesk.enablePlugin(plugin.id);
      onToast(
        res.ok ? res.message || (isRunning ? "已停用" : "已启用") : res.error || "操作失败",
        res.ok ? "success" : "error"
      );
    } finally {
      setBusyKey(null);
    }
  }

  async function handleUpdate(plugin: PluginSummary) {
    if (busyKey) return;
    setBusyKey(`update:${plugin.id}`);
    try {
      const res = await window.baydesk.pickAndUpdatePlugin(plugin.id);
      if (res.canceled) return;
      if (res.ok) {
        onToast(res.message || "更新成功", "success");
      } else if (res.rolledBack) {
        onToast(res.error || `已恢复至 v${res.restoredVersion}`, "warn");
      } else {
        onToast(res.error || "更新失败", "error");
      }
    } finally {
      setBusyKey(null);
    }
  }

  async function handleUninstall(plugin: PluginSummary) {
    if (busyKey) return;
    setBusyKey(`uninstall:${plugin.id}`);
    try {
      const res = await window.baydesk.uninstallPlugin(plugin.id);
      setConfirmUninstallId(null);
      if (res.ok && configPluginId === plugin.id) setConfigPluginId(null);
      onToast(
        res.ok ? res.message || "已卸载" : res.error || "卸载失败",
        res.ok ? "success" : "error"
      );
    } finally {
      setBusyKey(null);
    }
  }

  // Native inline drill-in view (no stacked modal!)
  if (configPluginId && plugins.some((p) => p.id === configPluginId)) {
    return (
      <PluginConfigView
        pluginId={configPluginId}
        onBack={() => setConfigPluginId(null)}
        onToast={onToast}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
          已安装
        </span>
        <button
          type="button"
          disabled={busyKey !== null}
          onClick={() => void handleInstallLocal()}
          className="btn-primary btn-sm m3-press shrink-0"
        >
          {busyKey === "__install__" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <FolderPlus className="h-3.5 w-3.5" strokeWidth={2.1} />
          )}
          <span>安装本地包</span>
        </button>
      </div>

      {/* Grouped Material You List (Matching ShortcutsTab & InterfaceTab) */}
      <div className="overflow-hidden rounded-[20px] bg-[var(--surface-subtle)] divide-y divide-[var(--border-subtle)]">
        {plugins.map((plugin) => {
          const isBuiltin = plugin.source === "builtin";
          const isRunning = plugin.status === "active" || plugin.status === "starting";
          const isError = plugin.status === "error";

          return (
            <div
              key={plugin.id}
              data-testid={`plugin-row-${plugin.id}`}
              className="px-4 py-3.5"
            >
              <div className="flex items-center justify-between gap-3">
                {/* Left: Icon + Name + Version + Status Dot */}
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] ${
                      isBuiltin
                        ? "bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)]"
                        : isError
                          ? "bg-[var(--tone-danger-bg)] text-[var(--tone-danger-ink)]"
                          : isRunning
                            ? "bg-[var(--tonal-sage-bg)] text-[var(--tonal-sage-ink)]"
                            : "bg-[var(--surface-card)] text-[var(--ink-muted)]"
                    }`}
                  >
                    {renderPluginIcon(plugin.id)}
                  </span>

                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="truncate text-[14px] font-semibold text-[var(--ink-primary)]">
                      {plugin.name}
                    </span>
                    <span className="font-mono text-[12px] text-[var(--ink-muted)]">
                      v{plugin.version}
                    </span>
                    {isError && (
                      <span className="rounded-full bg-[var(--tone-danger-bg)] px-2 py-0.5 text-[11.5px] font-semibold text-[var(--tone-danger-ink)]">
                        异常
                      </span>
                    )}
                  </div>
                </div>

                {/* Right: Clean Native Controls */}
                {isBuiltin ? (
                  <span className="shrink-0 rounded-full bg-[var(--surface-card)] px-3 py-1 text-[12px] font-medium text-[var(--ink-secondary)]">
                    系统内置
                  </span>
                ) : confirmUninstallId === plugin.id ? (
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setConfirmUninstallId(null)}
                      className="btn-secondary !h-8 !px-3 !text-[12px]"
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => void handleUninstall(plugin)}
                      className="m3-press h-8 rounded-full bg-[var(--tone-danger-bg)] px-3 text-[12px] font-semibold text-[var(--tone-danger-ink)] cursor-pointer disabled:opacity-50"
                    >
                      确认卸载
                    </button>
                  </div>
                ) : (
                  <div className="flex shrink-0 items-center gap-1.5">
                    {plugin.capabilities.canConfigure && isRunning && (
                      <button
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() => setConfigPluginId(plugin.id)}
                        className="m3-press inline-flex h-8 items-center gap-1 rounded-full bg-[var(--surface-card)] pr-2.5 pl-3 text-[12.5px] font-semibold text-[var(--ink-primary)] shadow-[var(--shadow-xs)] hover:bg-[var(--surface-tonal)] cursor-pointer disabled:opacity-50"
                      >
                        <span>配置</span>
                        <ChevronRight className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                      </button>
                    )}

                    {plugin.capabilities.canUpdate && (
                      <button
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() => void handleUpdate(plugin)}
                        title="更新"
                        aria-label="更新"
                        className="m3-icon-btn h-8 w-8 disabled:opacity-45"
                      >
                        {busyKey === `update:${plugin.id}` ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <ArrowUpCircle className="h-4 w-4" strokeWidth={1.9} />
                        )}
                      </button>
                    )}

                    {plugin.capabilities.canUninstall && (
                      <button
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() => setConfirmUninstallId(plugin.id)}
                        title="卸载"
                        aria-label="卸载"
                        className="m3-press flex h-8 w-8 items-center justify-center rounded-full text-[var(--ink-muted)] transition-colors hover:bg-[var(--tone-danger-bg)] hover:text-[var(--tone-danger-ink)] cursor-pointer disabled:opacity-45"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.9} />
                      </button>
                    )}

                    {isError ? (
                      <button
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() => void handleToggleEnable(plugin)}
                        className="btn-primary !h-8 !px-3 !text-[12px] ml-1"
                      >
                        <RotateCw className="h-3.5 w-3.5" strokeWidth={2.1} />
                        <span>重新启用</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isRunning}
                        aria-label={isRunning ? "停用插件" : "启用插件"}
                        disabled={busyKey !== null}
                        onClick={() => void handleToggleEnable(plugin)}
                        className={`relative ml-1 inline-flex h-[24px] w-[42px] shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
                          isRunning ? "bg-[var(--accent)]" : "bg-[var(--border-strong)]"
                        }`}
                      >
                        <span
                          className={`inline-block h-[16px] w-[16px] rounded-full bg-white shadow-xs transition-transform ${
                            isRunning ? "translate-x-[21px]" : "translate-x-[4px]"
                          }`}
                        />
                      </button>
                    )}
                  </div>
                )}
              </div>

              {plugin.lastError && (
                <div className="mt-2.5 flex items-start gap-2 rounded-[12px] bg-[var(--tone-danger-bg)] px-3 py-2 text-[12px] text-[var(--tone-danger-ink)]">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                  <span className="leading-snug">{plugin.lastError}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
