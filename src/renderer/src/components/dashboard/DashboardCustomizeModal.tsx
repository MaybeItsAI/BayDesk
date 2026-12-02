import React, { useEffect } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  LayoutGrid,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import {
  applyDashboardPreset,
  DASHBOARD_PRESETS,
  DEFAULT_DASHBOARD_WIDGETS,
  getDashboardWidgetMeta,
  moveDashboardWidget,
  resizeDashboardWidget,
  resolveWidgetSize,
  toggleDashboardWidget,
  WIDGET_SIZE_SHORT,
  type DashboardWidgetCategory,
  type DashboardWidgetConfig,
} from "../../lib/dashboardWidgets";

interface DashboardCustomizeModalProps {
  open: boolean;
  widgets: DashboardWidgetConfig[];
  onChangeWidgets: (next: DashboardWidgetConfig[]) => void;
  onClose: () => void;
}

const CATEGORY_LABELS: Record<DashboardWidgetCategory, string> = {
  focus: "顶部聚焦与热力",
  kanban: "核心看板小卡",
  schedule: "日程与时间轴",
  tools: "效率工具小组件",
  plugin: "插件扩展卡片",
};

const CATEGORY_ORDER: DashboardWidgetCategory[] = [
  "focus",
  "kanban",
  "schedule",
  "tools",
  "plugin",
];

export const DashboardCustomizeModal: React.FC<DashboardCustomizeModalProps> = ({
  open,
  widgets,
  onChangeWidgets,
  onClose,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const enabledCount = widgets.filter((w) => w.enabled).length;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        onClick={onClose}
        className="fixed inset-0 bg-slate-950/20 backdrop-blur-[2px]"
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label="小组件商店与看板布局"
        className="ui-drawer relative z-10 flex h-full w-full max-w-[440px] flex-col"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[var(--accent-soft)] text-[var(--accent)]">
              <LayoutGrid className="h-4 w-4" strokeWidth={2.1} />
            </div>
            <div>
              <h2 className="text-[15px] font-semibold text-[var(--ink-primary)]">
                小组件商店与布局
              </h2>
              <p className="text-[11.5px] text-[var(--ink-muted)]">
                自由开关小组件、切换 S / M / L / XL 尺寸或套用预设
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {/* Preset Templates */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--ink-secondary)]">
              <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={2} />
              <span>一键场景预设</span>
            </div>
            <div className="grid grid-cols-1 gap-2">
              {DASHBOARD_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onChangeWidgets(applyDashboardPreset(preset.id))}
                  className="group flex items-start justify-between gap-3 rounded-[14px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)]/75 px-3.5 py-2.5 text-left transition-all hover:border-[var(--accent)]/45 hover:bg-[var(--accent-soft)]/35 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-[var(--ink-primary)]">
                      {preset.name}
                    </div>
                    <div className="mt-0.5 text-[11.5px] leading-snug text-[var(--ink-muted)]">
                      {preset.description}
                    </div>
                  </div>
                  <span className="mt-0.5 shrink-0 rounded-full bg-[var(--surface-card)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-ink)] shadow-xs transition-colors group-hover:bg-[var(--accent)] group-hover:text-white">
                    应用
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Categorized Widget Catalog */}
          {CATEGORY_ORDER.map((category) => {
            const items = widgets.filter(
              (w) => getDashboardWidgetMeta(w.id).category === category
            );
            if (items.length === 0) return null;

            return (
              <div key={category} className="space-y-2">
                <div className="text-[11.5px] font-semibold tracking-[0.02em] text-[var(--ink-muted)]">
                  {CATEGORY_LABELS[category]}
                </div>
                <div className="space-y-2">
                  {items.map((item) => {
                    const meta = getDashboardWidgetMeta(item.id);
                    const currentSize = resolveWidgetSize(item);
                    const globalIdx = widgets.findIndex((w) => w.id === item.id);
                    const isLastEnabled = item.enabled && enabledCount <= 1;

                    return (
                      <div
                        key={item.id}
                        className={`rounded-[14px] border p-3 transition-all ${
                          item.enabled
                            ? "border-[var(--border-default)] bg-[var(--surface-card)] shadow-[var(--shadow-xs)]"
                            : "border-[var(--border-subtle)] bg-[var(--surface-subtle)]/55 opacity-80"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="flex min-w-0 items-start gap-2.5">
                            <span
                              className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: meta.accentSwatch }}
                            />
                            <div className="min-w-0">
                              <div className="text-[13px] font-semibold text-[var(--ink-primary)]">
                                {meta.label}
                              </div>
                              <div className="mt-0.5 text-[11.5px] leading-snug text-[var(--ink-muted)]">
                                {meta.description}
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            role="switch"
                            aria-checked={item.enabled}
                            disabled={isLastEnabled}
                            onClick={() =>
                              onChangeWidgets(toggleDashboardWidget(widgets, item.id))
                            }
                            className={`relative mt-0.5 inline-flex h-[20px] w-[36px] shrink-0 items-center rounded-full transition-colors disabled:opacity-45 cursor-pointer ${
                              item.enabled
                                ? "bg-[var(--accent)]"
                                : "bg-[var(--border-strong)]"
                            }`}
                          >
                            <span
                              className={`inline-block h-[14px] w-[14px] rounded-full bg-white shadow-xs transition-transform ${
                                item.enabled ? "translate-x-[19px]" : "translate-x-[3px]"
                              }`}
                            />
                          </button>
                        </div>

                        {item.enabled && (
                          <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2">
                            {/* Size Selector */}
                            <div className="flex items-center gap-1">
                              <span className="mr-1 text-[11px] text-[var(--ink-faint)]">
                                尺寸
                              </span>
                              {meta.allowedSizes.map((sz) => {
                                const active = sz === currentSize;
                                return (
                                  <button
                                    key={sz}
                                    type="button"
                                    onClick={() =>
                                      onChangeWidgets(
                                        resizeDashboardWidget(widgets, item.id, sz)
                                      )
                                    }
                                    className={`h-5 min-w-[26px] rounded-full px-2 text-[10.5px] font-semibold transition-colors cursor-pointer ${
                                      active
                                        ? "bg-[var(--accent)] text-white"
                                        : "bg-[var(--surface-muted)] text-[var(--ink-secondary)] hover:bg-[var(--surface-muted-hover)]"
                                    }`}
                                  >
                                    {WIDGET_SIZE_SHORT[sz]}
                                  </button>
                                );
                              })}
                            </div>

                            {/* Order Controls */}
                            <div className="flex items-center gap-0.5">
                              <button
                                type="button"
                                disabled={globalIdx <= 0}
                                onClick={() =>
                                  onChangeWidgets(
                                    moveDashboardWidget(widgets, item.id, -1)
                                  )
                                }
                                title="前移"
                                aria-label={`前移 ${meta.label}`}
                                className="flex h-6 w-6 items-center justify-center rounded-full text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowUp className="h-3.5 w-3.5" strokeWidth={2} />
                              </button>
                              <button
                                type="button"
                                disabled={globalIdx >= widgets.length - 1}
                                onClick={() =>
                                  onChangeWidgets(
                                    moveDashboardWidget(widgets, item.id, 1)
                                  )
                                }
                                title="后移"
                                aria-label={`后移 ${meta.label}`}
                                className="flex h-6 w-6 items-center justify-center rounded-full text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowDown className="h-3.5 w-3.5" strokeWidth={2} />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--surface-subtle)]/80 px-5 py-3.5">
          <button
            type="button"
            onClick={() =>
              onChangeWidgets(DEFAULT_DASHBOARD_WIDGETS.map((w) => ({ ...w })))
            }
            className="btn-secondary btn-sm"
          >
            <RotateCcw className="h-3.5 w-3.5 text-[var(--ink-muted)]" strokeWidth={2} />
            <span>恢复默认</span>
          </button>

          <button type="button" onClick={onClose} className="btn-primary btn-sm">
            <Check className="h-3.5 w-3.5" strokeWidth={2.2} />
            <span>完成</span>
          </button>
        </div>
      </aside>
    </div>
  );
};
