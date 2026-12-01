import React, { useMemo, useState } from "react";
import { Check, Copy, Eye, EyeOff, Plus, Shield, Sparkles, Trash2 } from "lucide-react";
import type { LocalTemplate, ProfileField } from "../../../shared/types";
import { renderLocalTemplate } from "../lib/templates";

interface ProfileViewProps {
  fields: ProfileField[];
  templates: LocalTemplate[];
  searchQuery: string;
  onToast: (msg: string, tone?: "success" | "warn" | "error") => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  fields,
  templates,
  searchQuery,
  onToast,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});

  const [editingFields, setEditingFields] = useState(false);
  const [fieldDrafts, setFieldDrafts] = useState<ProfileField[]>(fields);

  const [selectedTplId, setSelectedTplId] = useState<string>(templates[0]?.id ?? "");
  const [editingTpl, setEditingTpl] = useState(false);
  const [tplDrafts, setTplDrafts] = useState<LocalTemplate[]>(templates);

  const q = searchQuery.trim().toLowerCase();

  const visibleFields = useMemo(() => {
    if (!q) return fields;
    return fields.filter(
      (f) =>
        f.label.toLowerCase().includes(q) || f.value.toLowerCase().includes(q)
    );
  }, [fields, q]);

  const activeTemplate = useMemo(() => {
    const list = editingTpl ? tplDrafts : templates;
    return list.find((t) => t.id === selectedTplId) ?? list[0];
  }, [editingTpl, tplDrafts, templates, selectedTplId]);

  const renderedPreview = useMemo(() => {
    if (!activeTemplate) return "";
    return renderLocalTemplate(
      activeTemplate.body,
      editingFields ? fieldDrafts : fields
    );
  }, [activeTemplate, editingFields, fieldDrafts, fields]);

  async function handleCopy(id: string, text: string, label: string) {
    await window.baydesk.writeClipboard(text);
    setCopiedId(id);
    onToast(`已复制：${label}`, "success");
    setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1500);
  }

  function toggleReveal(id: string) {
    setRevealedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function startEditFields() {
    setFieldDrafts(fields.map((f) => ({ ...f })));
    setEditingFields(true);
  }

  async function saveFields() {
    const cleaned = fieldDrafts
      .map((f, idx) => {
        const next: ProfileField = {
          ...f,
          key: f.key.trim() || `CUSTOM_${idx + 1}`,
          label: f.label.trim() || "未命名",
          value: f.value.trim(),
        };
        if (!next.sensitive) {
          delete next.sensitive;
        }
        return next;
      })
      .filter((f) => f.label);
    await window.baydesk.saveProfileFields(cleaned);
    setRevealedIds({});
    setEditingFields(false);
    onToast("已保存个人资料", "success");
  }

  function addField() {
    const idx = fieldDrafts.length + 1;
    setFieldDrafts([
      ...fieldDrafts,
      {
        id: `pf-${Date.now()}`,
        key: `CUSTOM_${idx}`,
        label: "新字段",
        value: "",
      },
    ]);
  }

  function startEditTemplates() {
    setTplDrafts(templates.map((t) => ({ ...t })));
    setEditingTpl(true);
  }

  async function saveTemplates() {
    await window.baydesk.saveTemplates(tplDrafts);
    setEditingTpl(false);
    onToast("已保存模板", "success");
  }

  function addTemplate() {
    const base = editingTpl ? tplDrafts : templates.map((t) => ({ ...t }));
    const created: LocalTemplate = {
      id: `tpl-${Date.now()}`,
      name: "新模板",
      category: "自定义",
      body: "",
    };
    const next = [...base, created];
    setTplDrafts(next);
    setSelectedTplId(created.id);
    setEditingTpl(true);
  }

  function insertFieldToken(fieldKey: string) {
    if (!activeTemplate) return;
    setTplDrafts((prev) =>
      prev.map((t) =>
        t.id === activeTemplate.id
          ? { ...t, body: `${t.body}{{${fieldKey}}}` }
          : t
      )
    );
  }

  async function handleLoadPresets() {
    const res = await window.baydesk.loadPresetTemplates();
    if (res.added > 0) {
      onToast(`已载入 ${res.added} 套校园常用模板`, "success");
    } else {
      onToast("校园预设模板均已存在", "warn");
    }
  }

  return (
    <div className="mx-auto max-w-[960px] space-y-6 px-6 py-5 lg:px-7 lg:py-6">
      <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-[var(--ink-primary)]">
        资料与模板
      </h1>

      {/* Section 1: Quick Copy Info Cards */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[14px] font-semibold text-[var(--ink-primary)]">
            常用信息
          </h2>

          {editingFields ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={addField}
                className="btn-secondary btn-sm"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                <span>新增</span>
              </button>
              <button
                type="button"
                onClick={() => setEditingFields(false)}
                className="btn-secondary btn-sm"
              >
                取消
              </button>
              <button
                type="button"
                onClick={saveFields}
                className="btn-primary btn-sm"
              >
                保存
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={startEditFields}
              className="btn-secondary btn-sm"
            >
              编辑
            </button>
          )}
        </div>

        {editingFields ? (
          <div className="space-y-2 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-4">
            {fieldDrafts.map((f, idx) => (
              <div
                key={f.id}
                className="flex items-center gap-2"
              >
                <input
                  value={f.label}
                  onChange={(e) => {
                    const next = [...fieldDrafts];
                    next[idx] = { ...f, label: e.target.value };
                    setFieldDrafts(next);
                  }}
                  placeholder="名称"
                  className="ui-input w-[32%] min-w-[110px]"
                />
                <input
                  value={f.value}
                  onChange={(e) => {
                    const next = [...fieldDrafts];
                    next[idx] = { ...f, value: e.target.value };
                    setFieldDrafts(next);
                  }}
                  placeholder="内容"
                  className="ui-input min-w-0 flex-1"
                />
                <button
                  type="button"
                  onClick={() => {
                    const next = [...fieldDrafts];
                    next[idx] = { ...f, sensitive: !f.sensitive };
                    setFieldDrafts(next);
                  }}
                  aria-pressed={Boolean(f.sensitive)}
                  aria-label={f.sensitive ? "关闭敏感字段加密与打码" : "开启敏感字段加密与打码"}
                  title={
                    f.sensitive
                      ? "敏感字段（已加密存储并默认打码）"
                      : "设为敏感字段（加密存储并默认打码）"
                  }
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[7px] border transition-colors cursor-pointer ${
                    f.sensitive
                      ? "border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                      : "border-transparent text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  <Shield className="h-3.5 w-3.5" strokeWidth={1.85} />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setFieldDrafts(fieldDrafts.filter((item) => item.id !== f.id))
                  }
                  aria-label="删除字段"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[7px] text-[var(--ink-muted)] transition-colors hover:bg-[var(--tone-danger-bg)] hover:text-[var(--tone-danger-ink)] cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.85} />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {visibleFields.map((f) => {
              const copied = copiedId === f.id;
              const hasValue = f.value.trim().length > 0;
              const isSensitive = Boolean(f.sensitive);
              const isMasked = isSensitive && hasValue && !revealedIds[f.id];
              return (
                <div
                  key={f.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    if (hasValue) {
                      handleCopy(f.id, f.value, f.label);
                    } else {
                      startEditFields();
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.target !== e.currentTarget) return;
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      if (hasValue) {
                        handleCopy(f.id, f.value, f.label);
                      } else {
                        startEditFields();
                      }
                    }
                  }}
                  className="group flex items-center justify-between gap-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-4 py-3 text-left shadow-[var(--shadow-xs)] transition-all hover:border-[var(--border-strong)] hover:bg-[var(--surface-subtle)]/60 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-[11.5px] font-[500] text-[var(--ink-muted)]">
                      {f.label}
                    </div>
                    <div className="tabular-nums mt-0.5 min-h-[20px] truncate text-[13.5px] font-[520] text-[var(--ink-primary)]">
                      {isMasked ? "••••••••" : f.value}
                    </div>
                  </div>

                  {hasValue && (
                    <div className="flex shrink-0 items-center gap-1.5">
                      {isSensitive && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleReveal(f.id);
                          }}
                          onKeyDown={(e) => e.stopPropagation()}
                          aria-label={isMasked ? `显示${f.label}` : `隐藏${f.label}`}
                          title={isMasked ? "显示内容" : "隐藏内容"}
                          className="flex h-8 w-8 items-center justify-center rounded-[7px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-muted)] transition-colors hover:border-[var(--border-default)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
                        >
                          {isMasked ? (
                            <Eye className="h-3.5 w-3.5" strokeWidth={1.85} />
                          ) : (
                            <EyeOff className="h-3.5 w-3.5" strokeWidth={1.85} />
                          )}
                        </button>
                      )}
                      <span
                        className={`flex h-8 w-8 items-center justify-center rounded-[7px] border transition-colors ${
                          copied
                            ? "border-[var(--tone-success-border)] bg-[var(--tone-success-bg)] text-[var(--tone-success-ink)]"
                            : "border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-muted)] group-hover:text-[var(--ink-primary)]"
                        }`}
                      >
                        {copied ? (
                          <Check className="h-3.5 w-3.5" strokeWidth={2.4} />
                        ) : (
                          <Copy className="h-3.5 w-3.5" strokeWidth={1.85} />
                        )}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 2: Local Templates */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[14px] font-semibold text-[var(--ink-primary)]">
            常用模板
          </h2>

          {editingTpl ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={addTemplate}
                className="btn-secondary btn-sm"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                <span>新建</span>
              </button>
              <button
                type="button"
                onClick={() => setEditingTpl(false)}
                className="btn-secondary btn-sm"
              >
                取消
              </button>
              <button
                type="button"
                onClick={saveTemplates}
                className="btn-primary btn-sm"
              >
                保存
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleLoadPresets}
                className="btn-secondary btn-sm"
              >
                <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.9} />
                <span>载入校园模板</span>
              </button>
              <button
                type="button"
                onClick={startEditTemplates}
                className="btn-secondary btn-sm"
              >
                编辑
              </button>
            </div>
          )}
        </div>

        {!editingTpl && templates.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-[12px] border border-dashed border-[var(--border-default)] bg-[var(--surface-subtle)]/40 py-10 text-center">
            <div className="text-[13px] text-[var(--ink-muted)]">暂无模板</div>
            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                onClick={handleLoadPresets}
                className="btn-primary btn-sm"
              >
                <Sparkles className="h-3.5 w-3.5" strokeWidth={2} />
                <span>载入校园模板</span>
              </button>
              <button
                type="button"
                onClick={addTemplate}
                className="btn-secondary btn-sm"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                <span>新建模板</span>
              </button>
            </div>
          </div>
        ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Template Selector */}
          <div className="space-y-1.5 lg:col-span-4">
            {(editingTpl ? tplDrafts : templates).map((t) => {
              const selected = activeTemplate?.id === t.id;
              return (
                <div
                  key={t.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedTplId(t.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedTplId(t.id);
                    }
                  }}
                  className={`flex items-center justify-between gap-2 rounded-[9px] border px-3.5 py-2.5 transition-colors cursor-pointer ${
                    selected
                      ? "border-transparent bg-[var(--sidebar-active-bg)] text-[var(--sidebar-ink-active)]"
                      : "border-[var(--border-subtle)] bg-[var(--surface-canvas)] text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)]"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate text-[13.5px] font-[520]">
                      {t.name}
                    </div>
                    <div className="mt-0.5 text-[11.5px] text-[var(--ink-muted)]">
                      {t.category}
                    </div>
                  </div>

                  {editingTpl && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setTplDrafts(tplDrafts.filter((x) => x.id !== t.id));
                      }}
                      aria-label="删除模板"
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] text-[var(--ink-muted)] hover:bg-[var(--tone-danger-bg)] hover:text-[var(--tone-danger-ink)] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.85} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Preview / Editor */}
          <div className="flex flex-col justify-between rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-4 lg:col-span-8">
            {activeTemplate ? (
              editingTpl ? (
                <div className="space-y-3">
                  <input
                    value={activeTemplate.name}
                    onChange={(e) =>
                      setTplDrafts(
                        tplDrafts.map((x) =>
                          x.id === activeTemplate.id
                            ? { ...x, name: e.target.value }
                            : x
                        )
                      )
                    }
                    placeholder="模板名称"
                    className="ui-input w-full font-[520]"
                  />

                  <div className="flex flex-wrap items-center gap-1.5">
                    {fields.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => insertFieldToken(f.key)}
                        className="h-7 rounded-[6px] border border-[var(--border-default)] bg-[var(--surface-canvas)] px-2.5 text-[11.5px] font-[500] text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent)]/40 hover:bg-[var(--accent-soft)] hover:text-[var(--accent-ink)] cursor-pointer"
                      >
                        + {f.label}
                      </button>
                    ))}
                  </div>

                  <textarea
                    rows={8}
                    value={activeTemplate.body}
                    onChange={(e) =>
                      setTplDrafts(
                        tplDrafts.map((x) =>
                          x.id === activeTemplate.id
                            ? { ...x, body: e.target.value }
                            : x
                        )
                      )
                    }
                    className="w-full resize-none rounded-[9px] border border-[var(--border-default)] bg-[var(--surface-canvas)] p-3.5 text-[13.5px] leading-relaxed text-[var(--ink-primary)] focus:border-[var(--accent)] focus:shadow-[0_0_0_3px_var(--accent-soft)] focus:outline-none"
                  />
                </div>
              ) : (
                <>
                  <pre className="min-h-[180px] whitespace-pre-wrap rounded-[9px] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-4 font-sans text-[13.5px] leading-relaxed text-[var(--ink-primary)]">
                    {renderedPreview}
                  </pre>
                  <div className="mt-3.5 flex justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy(
                          `tpl-${activeTemplate.id}`,
                          renderedPreview,
                          activeTemplate.name
                        )
                      }
                      className="btn-primary btn-sm"
                    >
                      {copiedId === `tpl-${activeTemplate.id}` ? (
                        <>
                          <Check className="h-3.5 w-3.5" strokeWidth={2.4} />
                          <span>已复制</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" strokeWidth={1.9} />
                          <span>复制内容</span>
                        </>
                      )}
                    </button>
                  </div>
                </>
              )
            ) : (
              <div className="flex min-h-[160px] items-center justify-center text-[13px] text-[var(--ink-muted)]">
                点击「新建」添加模板
              </div>
            )}
          </div>
        </div>
        )}
      </section>
    </div>
  );
};
