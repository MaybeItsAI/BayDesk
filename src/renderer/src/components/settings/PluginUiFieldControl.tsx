import React, { useState } from "react";
import { Lock, Plus, RefreshCw, ShieldAlert, Trash2, X } from "lucide-react";
import type { PluginSecretStorageMode, PluginUiField } from "../../../../shared/types";

interface PluginUiFieldControlProps {
  field: PluginUiField;
  value: unknown;
  secretInput: string;
  secretStatus?: { present: boolean; storageMode: PluginSecretStorageMode };
  busy: boolean;
  onChangeValue: (key: string, nextValue: unknown) => void;
  onChangeSecretInput: (key: string, nextText: string) => void;
  onClearSecret: (key: string) => void;
  onRefreshMultiselect?: () => void;
}

/**
 * Schema-driven form field matching BayDesk's clean Material You settings UI.
 * Uses interactive tag chips for `string-list` instead of multiline textareas.
 */
export const PluginUiFieldControl: React.FC<PluginUiFieldControlProps> = ({
  field,
  value,
  secretInput,
  secretStatus,
  busy,
  onChangeValue,
  onChangeSecretInput,
  onClearSecret,
  onRefreshMultiselect,
}) => {
  const [chipDraft, setChipDraft] = useState("");

  if (field.type === "info") return null;

  if (field.type === "toggle") {
    const checked = Boolean(value);
    return (
      <div className="flex items-center justify-between gap-4 rounded-[14px] bg-[var(--surface-card)] px-3.5 py-2.5">
        <span className="text-[13px] font-semibold text-[var(--ink-primary)]">{field.label}</span>
        <button
          type="button"
          role="switch"
          aria-checked={checked}
          onClick={() => onChangeValue(field.key, !checked)}
          className={`relative inline-flex h-[24px] w-[42px] shrink-0 items-center rounded-full transition-colors cursor-pointer ${
            checked ? "bg-[var(--accent)]" : "bg-[var(--border-strong)]"
          }`}
        >
          <span
            className={`inline-block h-[16px] w-[16px] rounded-full bg-white shadow-xs transition-transform ${
              checked ? "translate-x-[21px]" : "translate-x-[4px]"
            }`}
          />
        </button>
      </div>
    );
  }

  if (field.type === "secret") {
    const status = secretStatus ?? { present: false, storageMode: "none" };
    return (
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label className="text-[12.5px] font-semibold text-[var(--ink-secondary)]">
            {field.label}
          </label>
          {status.present && (
            <div className="flex items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${
                  status.storageMode === "encrypted"
                    ? "bg-[var(--tone-success-bg)] text-[var(--tone-success-ink)]"
                    : "bg-[var(--tone-amber-bg)] text-[var(--tone-amber-ink)]"
                }`}
              >
                {status.storageMode === "encrypted" ? (
                  <>
                    <Lock className="h-3 w-3" />
                    <span>已加密</span>
                  </>
                ) : (
                  <>
                    <ShieldAlert className="h-3 w-3" />
                    <span>仅本次会话</span>
                  </>
                )}
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => onClearSecret(field.key)}
                className="inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11.5px] font-medium text-[var(--tone-danger-ink)] hover:bg-[var(--tone-danger-bg)] cursor-pointer"
              >
                <Trash2 className="h-3 w-3" />
                <span>清除</span>
              </button>
            </div>
          )}
        </div>
        <input
          type="password"
          value={secretInput}
          onChange={(e) => onChangeSecretInput(field.key, e.target.value)}
          placeholder={status.present ? "已保存（留空保持不变）" : field.placeholder || "输入授权码"}
          className="ui-input w-full !bg-[var(--surface-card)] font-mono !text-[12.5px]"
        />
      </div>
    );
  }

  if (field.type === "select") {
    const current = String(value ?? field.options?.[0]?.value ?? "");
    return (
      <div className="space-y-1.5">
        <label className="block text-[12.5px] font-semibold text-[var(--ink-secondary)]">
          {field.label}
        </label>
        <div className="flex flex-wrap gap-1.5">
          {(field.options ?? []).map((opt) => {
            const active = current === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => onChangeValue(field.key, opt.value)}
                className={`m3-press h-8 rounded-full px-3.5 text-[12.5px] font-semibold cursor-pointer ${
                  active
                    ? "bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)]"
                    : "bg-[var(--surface-card)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  if (field.type === "multiselect") {
    const selected = Array.isArray(value) ? value.map(String) : [];
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <label className="text-[12.5px] font-semibold text-[var(--ink-secondary)]">
            {field.label}
          </label>
          {onRefreshMultiselect && (
            <button
              type="button"
              disabled={busy}
              onClick={onRefreshMultiselect}
              title="刷新文件夹"
              aria-label="刷新文件夹"
              className="m3-icon-btn h-7 w-7 disabled:opacity-45"
            >
              <RefreshCw className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {(field.options ?? []).map((opt) => {
            const active = selected.includes(opt.value);
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  const next = active
                    ? selected.filter((s) => s !== opt.value)
                    : [...selected, opt.value];
                  onChangeValue(field.key, next);
                }}
                className={`m3-press inline-flex h-8.5 items-center rounded-full px-3.5 text-[12.5px] font-semibold transition-colors cursor-pointer ${
                  active
                    ? "bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)]"
                    : "bg-[var(--surface-card)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  if (field.type === "string-list") {
    const items = Array.isArray(value) ? value.map(String).filter(Boolean) : [];
    const commitDraft = () => {
      const incoming = chipDraft
        .split(/[\n,，]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (incoming.length === 0) return;
      const merged = Array.from(new Set([...items, ...incoming]));
      onChangeValue(field.key, merged);
      setChipDraft("");
    };

    return (
      <div className="space-y-2">
        <label className="block text-[12.5px] font-semibold text-[var(--ink-secondary)]">
          {field.label}
        </label>
        {items.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {items.map((item) => (
              <span
                key={item}
                className="inline-flex h-7 items-center gap-1 rounded-full bg-[var(--surface-card)] pr-1.5 pl-3 text-[12px] font-medium text-[var(--ink-primary)] shadow-[var(--shadow-xs)]"
              >
                <span>{item}</span>
                <button
                  type="button"
                  onClick={() =>
                    onChangeValue(
                      field.key,
                      items.filter((x) => x !== item)
                    )
                  }
                  aria-label={`移除 ${item}`}
                  className="flex h-4.5 w-4.5 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--tone-danger-bg)] hover:text-[var(--tone-danger-ink)] cursor-pointer"
                >
                  <X className="h-3 w-3" strokeWidth={2.2} />
                </button>
              </span>
            ))}
          </div>
        )}
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={chipDraft}
            onChange={(e) => setChipDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commitDraft();
              }
            }}
            placeholder={field.placeholder || "输入后回车添加"}
            className="ui-input !h-8.5 min-w-0 flex-1 !bg-[var(--surface-card)] !text-[12.5px]"
          />
          <button
            type="button"
            disabled={!chipDraft.trim()}
            onClick={commitDraft}
            className="btn-secondary !h-8.5 !px-3 !text-[12.5px] shrink-0"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2.1} />
            <span>添加</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <label className="block text-[12.5px] font-semibold text-[var(--ink-secondary)]">
        {field.label}
      </label>
      <input
        type={field.type === "number" ? "number" : "text"}
        value={value !== undefined && value !== null ? String(value) : ""}
        onChange={(e) =>
          onChangeValue(
            field.key,
            field.type === "number" ? Number(e.target.value) : e.target.value
          )
        }
        placeholder={field.placeholder}
        className="ui-input w-full !bg-[var(--surface-card)] !text-[12.5px]"
      />
    </div>
  );
};
