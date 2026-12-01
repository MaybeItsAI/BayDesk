import React, { useMemo, useState } from "react";
import { ArrowRight, Check, Copy, FileText, Shield } from "lucide-react";
import type { LocalTemplate, ProfileField } from "../../../../shared/types";
import { renderLocalTemplate } from "../../lib/templates";

interface QuickVaultWidgetProps {
  profileFields: ProfileField[];
  templates: LocalTemplate[];
  embedded?: boolean;
  onOpenProfileView: () => void;
  onToast: (msg: string, tone?: "success" | "warn" | "error") => void;
}

export const QuickVaultWidget: React.FC<QuickVaultWidgetProps> = ({
  profileFields,
  templates,
  embedded = false,
  onOpenProfileView,
  onToast,
}) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const filledFields = useMemo(
    () => profileFields.filter((f) => f.value.trim().length > 0).slice(0, 4),
    [profileFields]
  );

  const quickTemplates = useMemo(() => templates.slice(0, 3), [templates]);

  async function handleCopy(key: string, text: string, label: string) {
    await window.baydesk.writeClipboard(text);
    setCopiedKey(key);
    onToast(`已复制：${label}`, "success");
    setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1400);
  }

  return (
    <section className={embedded ? "" : "widget-card p-4.5"}>
      {!embedded && (
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.9} />
            <h2 className="text-[14px] font-semibold text-[var(--ink-primary)]">
              个人速取卡
            </h2>
            <span className="rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-[10.5px] font-[500] text-[var(--ink-muted)]">
              100% 本地
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenProfileView}
            className="inline-flex h-7 items-center gap-1 rounded-[7px] px-2 text-[12px] font-[500] text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            <span>管理</span>
            <ArrowRight className="h-3 w-3" strokeWidth={2} />
          </button>
        </div>
      )}

      {filledFields.length === 0 && quickTemplates.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-[10px] border border-dashed border-[var(--border-default)] bg-[var(--surface-subtle)]/50 py-6 text-center">
          <p className="text-[12.5px] text-[var(--ink-muted)]">
            保存学号、邮箱与请假模板，填表发信一键复制
          </p>
          <button
            type="button"
            onClick={onOpenProfileView}
            className="btn-secondary btn-sm mt-2.5"
          >
            前往配置资料卡
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filledFields.length > 0 && (
            <div className="grid grid-cols-2 gap-1.5">
              {filledFields.map((field) => {
                const key = `f-${field.id}`;
                const copied = copiedKey === key;
                return (
                  <button
                    key={field.id}
                    type="button"
                    onClick={() => handleCopy(key, field.value, field.label)}
                    className="group flex items-center justify-between gap-2 rounded-[9px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)]/65 px-2.5 py-2 text-left transition-all hover:border-[var(--border-default)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-[10.5px] font-[500] text-[var(--ink-muted)]">
                        {field.label}
                      </div>
                      <div className="mt-0.5 truncate tabular-nums text-[12.5px] font-[530] text-[var(--ink-primary)]">
                        {field.sensitive ? "••••••" : field.value}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 ${
                        copied
                          ? "text-[var(--tone-success-ink)]"
                          : "text-[var(--ink-faint)] group-hover:text-[var(--ink-primary)]"
                      }`}
                    >
                      {copied ? (
                        <Check className="h-3.5 w-3.5" strokeWidth={2.4} />
                      ) : (
                        <Copy className="h-3.5 w-3.5" strokeWidth={1.85} />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {quickTemplates.length > 0 && (
            <div className="space-y-1">
              <div className="px-0.5 text-[11px] font-[520] text-[var(--ink-muted)]">
                常用模板一键复制
              </div>
              <div className="flex flex-wrap gap-1.5">
                {quickTemplates.map((tpl) => {
                  const key = `t-${tpl.id}`;
                  const copied = copiedKey === key;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        const rendered = renderLocalTemplate(tpl.body, profileFields);
                        handleCopy(key, rendered, tpl.name);
                      }}
                      className={`inline-flex h-7 items-center gap-1.5 rounded-[7px] border px-2.5 text-[11.5px] font-[500] transition-colors cursor-pointer ${
                        copied
                          ? "border-[var(--tone-success-border)] bg-[var(--tone-success-bg)] text-[var(--tone-success-ink)]"
                          : "border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:border-[var(--border-default)] hover:text-[var(--ink-primary)]"
                      }`}
                    >
                      {copied ? (
                        <Check className="h-3 w-3" strokeWidth={2.3} />
                      ) : (
                        <FileText className="h-3 w-3 text-[var(--ink-muted)]" strokeWidth={1.9} />
                      )}
                      <span className="truncate max-w-[140px]">{tpl.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
