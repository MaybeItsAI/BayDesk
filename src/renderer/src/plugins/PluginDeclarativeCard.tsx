import React, { useState } from "react";
import { Loader2, Mail, Puzzle, Settings2 } from "lucide-react";
import type { RegisteredDashboardCard } from "../lib/dashboardRegistry";
import { WORKSPACE_TONAL_TOKENS } from "../lib/workspaceModules";

interface PluginDeclarativeCardProps {
  card: RegisteredDashboardCard;
  compact?: boolean;
  onOpenPluginConfig?: (pluginId: string) => void;
  onToast: (msg: string, tone?: "success" | "warn" | "error") => void;
}

/**
 * Host-generic renderer for dashboard cards contributed by external plugins.
 */
export const PluginDeclarativeCard: React.FC<PluginDeclarativeCardProps> = ({
  card,
  compact = false,
  onOpenPluginConfig,
  onToast,
}) => {
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const vm = card.viewModel;
  const tonal = WORKSPACE_TONAL_TOKENS[card.tonal] ?? WORKSPACE_TONAL_TOKENS.mist;
  const isMail = card.id.includes("mail") || Boolean(card.pluginId?.includes("mail"));

  async function runAction(actionId: string, payload?: Record<string, unknown>) {
    if (!card.pluginId || busyAction) return;
    if (actionId === "__open_config__") {
      onOpenPluginConfig?.(card.pluginId);
      return;
    }
    setBusyAction(actionId);
    try {
      const res = await window.baydesk.invokePluginAction(card.pluginId, actionId, payload);
      if (res.ok) {
        if (res.message) onToast(res.message, "success");
      } else {
        onToast(res.error ?? "插件操作执行失败", "error");
      }
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div
      className={`${
        compact
          ? "flex min-h-0 flex-1 flex-col gap-3"
          : "native-widget flex h-full min-h-0 flex-col p-5"
      }`}
    >
      <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            style={{ backgroundColor: tonal.bg, color: tonal.ink }}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)]"
          >
            {isMail ? (
              <Mail className="h-4 w-4" strokeWidth={2} />
            ) : (
              <Puzzle className="h-4 w-4" strokeWidth={2} />
            )}
          </span>
          <div className="truncate text-[15px] font-semibold text-[var(--ink-primary)]">
            {vm?.title || card.title}
          </div>
        </div>

        <div data-widget-control="true" className="flex shrink-0 items-center gap-1.5">
          {vm?.badge && (
            <span
              className={`rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${
                vm.badgeTone === "danger"
                  ? "bg-[var(--tone-danger-bg)] text-[var(--tone-danger-ink)]"
                  : vm.badgeTone === "urgent"
                    ? "bg-[var(--tone-amber-bg)] text-[var(--tone-amber-ink)]"
                    : vm.badgeTone === "success"
                      ? "bg-[var(--tone-success-bg)] text-[var(--tone-success-ink)]"
                      : "bg-[var(--surface-subtle)] text-[var(--ink-secondary)]"
              }`}
            >
              {vm.badge}
            </span>
          )}
          {card.pluginId && onOpenPluginConfig && (
            <button
              type="button"
              onClick={() => onOpenPluginConfig(card.pluginId!)}
              title="配置"
              aria-label="配置"
              className="m3-icon-btn h-7.5 w-7.5"
            >
              <Settings2 className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          )}
        </div>
      </div>

      <div data-no-drag="true" className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto">
        {vm?.metrics && vm.metrics.length > 0 && (
          <div className="grid grid-cols-2 gap-2">
            {vm.metrics.map((m, idx) => (
              <div
                key={`${m.label}-${idx}`}
                className="rounded-[var(--radius-md)] bg-[var(--surface-subtle)] px-3 py-2.5"
              >
                <div className="text-[12px] text-[var(--ink-muted)]">{m.label}</div>
                <div className="mt-0.5 truncate text-[13.5px] font-semibold text-[var(--ink-primary)] tabular-nums">
                  {m.value}
                </div>
              </div>
            ))}
          </div>
        )}

        {vm?.items && vm.items.length > 0 && (
          <div className="space-y-1.5">
            {vm.items.map((it) => (
              <div
                key={it.id}
                className="flex items-center justify-between gap-2 rounded-[var(--radius-md)] bg-[var(--surface-subtle)] px-3 py-2"
              >
                <div className="min-w-0 flex-1 truncate text-[13px] font-medium text-[var(--ink-primary)]">
                  {it.title}
                </div>
                {it.actionId && it.actionLabel ? (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void runAction(it.actionId!, it.actionPayload)}
                    className="btn-secondary !h-7 !px-2.5 !text-[12px] shrink-0"
                  >
                    {it.actionLabel}
                  </button>
                ) : (
                  it.meta && (
                    <span className="shrink-0 text-[12px] text-[var(--ink-muted)] tabular-nums">
                      {it.meta}
                    </span>
                  )
                )}
              </div>
            ))}
          </div>
        )}

        {vm?.actions && vm.actions.length > 0 && (
          <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
            {vm.actions.map((act) => {
              const running = busyAction === act.id;
              return (
                <button
                  key={act.id}
                  type="button"
                  disabled={Boolean(act.disabled) || busyAction !== null}
                  onClick={() => void runAction(act.id, act.payload)}
                  className={
                    act.tone === "primary"
                      ? "btn-primary btn-sm m3-press"
                      : act.tone === "danger"
                        ? "m3-press inline-flex h-8.5 items-center rounded-full bg-[var(--tone-danger-bg)] px-3.5 text-[12.5px] font-semibold text-[var(--tone-danger-ink)] cursor-pointer disabled:opacity-50"
                        : "btn-secondary btn-sm m3-press"
                  }
                >
                  {running && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>{act.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
