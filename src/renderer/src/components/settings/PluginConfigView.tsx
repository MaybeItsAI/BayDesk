import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowLeft, ChevronDown, Loader2 } from "lucide-react";
import type { PluginPanelState, PluginUiField } from "../../../../shared/types";
import { PluginUiFieldControl } from "./PluginUiFieldControl";
import type { ToastFn } from "./shared";

interface PluginConfigViewProps {
  pluginId: string;
  onBack: () => void;
  onToast: ToastFn;
}

/**
 * Inline drill-in configuration view inside Settings -> Plugins (zero double-modal stacking).
 * Groups `section` fields inside a clean collapsible disclosure so primary settings stay calm.
 */
export const PluginConfigView: React.FC<PluginConfigViewProps> = ({
  pluginId,
  onBack,
  onToast,
}) => {
  const [loading, setLoading] = useState(true);
  const [panel, setPanel] = useState<PluginPanelState | null>(null);
  const [draftValues, setDraftValues] = useState<Record<string, unknown>>({});
  const [secretInputs, setSecretInputs] = useState<Record<string, string>>({});
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const syncFromPanel = useCallback((state: PluginPanelState) => {
    setPanel(state);
    setDraftValues({ ...(state.values ?? {}) });
  }, []);

  const loadPanel = useCallback(
    async (id: string) => {
      setLoading(true);
      setLoadError(null);
      try {
        const state = await window.baydesk.getPluginPanelState(id);
        if (!state) {
          setLoadError("该插件当前未运行。");
          setPanel(null);
          return;
        }
        syncFromPanel(state);
        setSecretInputs({});
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoading(false);
      }
    },
    [syncFromPanel]
  );

  useEffect(() => {
    void loadPanel(pluginId);
  }, [pluginId, loadPanel]);

  const { primaryFields, groupedSections } = useMemo(() => {
    const primary: PluginUiField[] = [];
    const sectionMap = new Map<string, PluginUiField[]>();
    for (const field of panel?.fields ?? []) {
      if (field.type === "info") continue;
      if (field.section) {
        const arr = sectionMap.get(field.section) ?? [];
        arr.push(field);
        sectionMap.set(field.section, arr);
      } else {
        primary.push(field);
      }
    }
    return { primaryFields: primary, groupedSections: Array.from(sectionMap.entries()) };
  }, [panel?.fields]);

  const isDirty = useMemo(() => {
    if (!panel) return false;
    if (Object.values(secretInputs).some((v) => v.trim().length > 0)) return true;
    return JSON.stringify(draftValues) !== JSON.stringify(panel.values ?? {});
  }, [draftValues, panel, secretInputs]);

  function buildCleanSecretPatch(): Record<string, string> | undefined {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(secretInputs)) {
      if (v.trim().length > 0) out[k] = v.trim();
    }
    return Object.keys(out).length > 0 ? out : undefined;
  }

  async function handleSave() {
    if (saving) return;
    setSaving(true);
    try {
      const res = await window.baydesk.savePluginConfig(
        pluginId,
        draftValues,
        buildCleanSecretPatch()
      );
      if (res.panelState) syncFromPanel(res.panelState);
      setSecretInputs({});
      onToast(
        res.ok ? res.message || "已保存配置" : res.error || "保存失败",
        res.ok ? "success" : "error"
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleClearSecret(key: string) {
    if (busyAction) return;
    setBusyAction(`clear:${key}`);
    try {
      const res = await window.baydesk.clearPluginSecret(pluginId, key);
      if (res.panelState) syncFromPanel(res.panelState);
      setSecretInputs((prev) => ({ ...prev, [key]: "" }));
      onToast(
        res.ok ? res.message || "已清除凭据" : res.error || "清除失败",
        res.ok ? "warn" : "error"
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleInvokeAction(actionId: string, payload?: Record<string, unknown>) {
    if (busyAction || saving) return;
    setBusyAction(actionId);
    try {
      const secretPatch = buildCleanSecretPatch();
      if (actionId === "connect" || secretPatch || isDirty) {
        await window.baydesk.savePluginConfig(pluginId, draftValues, secretPatch);
        setSecretInputs({});
      }
      const res = await window.baydesk.invokePluginAction(pluginId, actionId, {
        ...(payload ?? {}),
        ...draftValues,
      });
      if (res.panelState) syncFromPanel(res.panelState);
      onToast(
        res.ok ? res.message || "操作完成" : res.error || "操作失败",
        res.ok ? "success" : "error"
      );
    } finally {
      setBusyAction(null);
    }
  }

  const refreshFolderAction = panel?.actions.find((a) => a.id === "refreshFolders");
  const dangerAction = panel?.actions.find((a) => a.tone === "danger");
  const connectAction = panel?.actions.find((a) => a.id === "connect");
  const barActions = (panel?.actions ?? []).filter(
    (a) => a.id !== "refreshFolders" && a.tone !== "danger" && a.id !== "connect"
  );

  function summarizeSection(sectionFields: readonly PluginUiField[]): string | null {
    const cloudField = sectionFields.find((f) => f.key === "cloudAiAllowedSources");
    if (!cloudField) return null;
    const list = Array.isArray(draftValues[cloudField.key])
      ? (draftValues[cloudField.key] as unknown[]).filter(Boolean)
      : [];
    return list.length > 0 ? `云端 AI · ${list.length}` : "仅本地解析";
  }

  function renderField(field: PluginUiField) {
    return (
      <PluginUiFieldControl
        key={field.key}
        field={field}
        value={draftValues[field.key]}
        secretInput={secretInputs[field.key] ?? ""}
        secretStatus={panel?.secretStatus?.[field.key]}
        busy={busyAction !== null || saving}
        onChangeValue={(k, v) => setDraftValues((prev) => ({ ...prev, [k]: v }))}
        onChangeSecretInput={(k, v) => setSecretInputs((prev) => ({ ...prev, [k]: v }))}
        onClearSecret={(k) => void handleClearSecret(k)}
        onRefreshMultiselect={
          field.type === "multiselect" && refreshFolderAction && !refreshFolderAction.disabled
            ? () => void handleInvokeAction("refreshFolders")
            : undefined
        }
      />
    );
  }

  return (
    <div className="ui-drill-in space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            className="m3-press inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-[var(--surface-tonal)] pr-3 pl-2.5 text-[12.5px] font-semibold text-[var(--ink-secondary)] hover:bg-[var(--surface-tonal-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={2.2} />
            <span>插件</span>
          </button>
          <span className="truncate text-[15px] font-semibold text-[var(--ink-primary)]">
            {panel?.title || "插件配置"}
          </span>
        </div>

        {panel?.statusBanner && (
          <span
            className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${
              panel.statusBanner.tone === "success"
                ? "bg-[var(--tone-success-bg)] text-[var(--tone-success-ink)]"
                : panel.statusBanner.tone === "warn"
                  ? "bg-[var(--tone-amber-bg)] text-[var(--tone-amber-ink)]"
                  : panel.statusBanner.tone === "error"
                    ? "bg-[var(--tone-danger-bg)] text-[var(--tone-danger-ink)]"
                    : "bg-[var(--surface-subtle)] text-[var(--ink-secondary)]"
            }`}
          >
            {panel.statusBanner.label}
          </span>
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-14 text-[13px] text-[var(--ink-muted)]">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>载入中…</span>
        </div>
      ) : loadError ? (
        <div className="flex items-start gap-2 rounded-[var(--radius-md)] bg-[var(--tone-danger-bg)] p-4 text-[13px] text-[var(--tone-danger-ink)]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{loadError}</span>
        </div>
      ) : (
        panel && (
          <>
            {(panel.statusBanner?.tone === "error" || panel.statusBanner?.tone === "warn") &&
              panel.statusBanner.detail && (
                <div
                  className={`flex items-start gap-2 rounded-[var(--radius-md)] px-4 py-3 text-[12.5px] ${
                    panel.statusBanner.tone === "error"
                      ? "bg-[var(--tone-danger-bg)] text-[var(--tone-danger-ink)]"
                      : "bg-[var(--tone-amber-bg)] text-[var(--tone-amber-ink)]"
                  }`}
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{panel.statusBanner.detail}</span>
                </div>
              )}

            {(barActions.length > 0 || (panel.stats && panel.stats.length > 0)) && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] bg-[var(--surface-subtle)] px-4 py-3.5">
                <div className="flex flex-wrap items-center gap-5">
                  {(panel.stats ?? []).map((st, idx) => (
                    <div key={`${st.label}-${idx}`}>
                      <div className="text-[11.5px] text-[var(--ink-muted)]">{st.label}</div>
                      <div className="text-[13.5px] font-semibold text-[var(--ink-primary)] tabular-nums">
                        {st.value}
                      </div>
                    </div>
                  ))}
                </div>

                {barActions.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    {barActions.map((act) => (
                      <button
                        key={act.id}
                        type="button"
                        disabled={Boolean(act.disabled) || busyAction !== null || saving}
                        onClick={() => void handleInvokeAction(act.id, act.payload)}
                        className={
                          act.tone === "primary"
                            ? "btn-primary btn-sm m3-press"
                            : "btn-secondary btn-sm m3-press"
                        }
                      >
                        {busyAction === act.id && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        <span>{act.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {primaryFields.length > 0 && (
              <div className="space-y-3.5 rounded-[var(--radius-lg)] bg-[var(--surface-subtle)] p-4.5">
                {primaryFields.map(renderField)}
              </div>
            )}

            {groupedSections.map(([sectionTitle, sectionFields]) => {
              const open = Boolean(expandedSections[sectionTitle]);
              const summary = summarizeSection(sectionFields);
              return (
                <div
                  key={sectionTitle}
                  className="overflow-hidden rounded-[var(--radius-lg)] bg-[var(--surface-subtle)]"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedSections((prev) => ({ ...prev, [sectionTitle]: !open }))
                    }
                    className="flex w-full items-center justify-between gap-3 px-4.5 py-3.5 text-left transition-colors hover:bg-[var(--surface-tonal)]/60 cursor-pointer"
                  >
                    <span className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
                      {sectionTitle}
                    </span>
                    <div className="flex items-center gap-2">
                      {summary && (
                        <span className="rounded-full bg-[var(--surface-card)] px-2.5 py-0.5 text-[11.5px] font-medium text-[var(--ink-secondary)]">
                          {summary}
                        </span>
                      )}
                      <ChevronDown
                        className={`h-4 w-4 text-[var(--ink-muted)] transition-transform duration-200 ${
                          open ? "rotate-180" : ""
                        }`}
                        strokeWidth={2}
                      />
                    </div>
                  </button>

                  {open && (
                    <div className="space-y-4 border-t border-[var(--border-subtle)] px-4.5 py-4">
                      {sectionFields.map(renderField)}
                    </div>
                  )}
                </div>
              );
            })}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              {dangerAction && !dangerAction.disabled ? (
                <button
                  type="button"
                  disabled={busyAction !== null || saving}
                  onClick={() => void handleInvokeAction(dangerAction.id, dangerAction.payload)}
                  className="m3-press h-8.5 rounded-full px-3.5 text-[12.5px] font-semibold text-[var(--tone-danger-ink)] transition-colors hover:bg-[var(--tone-danger-bg)] cursor-pointer disabled:opacity-50"
                >
                  {dangerAction.label}
                </button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                {(primaryFields.length > 0 || groupedSections.length > 0) && (
                  <button
                    type="button"
                    disabled={saving || busyAction !== null || !isDirty}
                    onClick={() => void handleSave()}
                    className={connectAction ? "btn-secondary btn-sm" : "btn-primary btn-sm"}
                  >
                    {saving ? "保存中…" : "保存"}
                  </button>
                )}
                {connectAction && (
                  <button
                    type="button"
                    disabled={Boolean(connectAction.disabled) || busyAction !== null || saving}
                    onClick={() =>
                      void handleInvokeAction(connectAction.id, connectAction.payload)
                    }
                    className="btn-primary btn-sm m3-press"
                  >
                    {busyAction === connectAction.id && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    )}
                    <span>{connectAction.label}</span>
                  </button>
                )}
              </div>
            </div>
          </>
        )
      )}
    </div>
  );
};
