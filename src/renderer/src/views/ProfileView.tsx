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
    onToast("已保存", "success");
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
    onToast("已保存", "success");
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
      onToast(`已载入 ${res.added} 套模板`, "success");
    } else {
      onToast("预设模板已存在", "warn");
    }
  }

  return (
    <div className="mx-auto max-w-[980px] space-y-7 px-6 pt-2 pb-10 lg:px-7">
      {/* Section 1: Quick Copy Info Cards */}
      <section className="space-y-3.5">
        <div className="flex items-center justify-between">
          <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--ink-primary)]">
            常用信息
          </h2>

          {editingFields ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={addField}
                className="btn-secondary btn-sm apple-press"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2.1} />
                <span>新增</span>
              </button>
              <button
                type="button"
                onClick={() => setEditingFields(false)}
                className="btn-secondary btn-sm apple-press"
              >
                取消
              </button>
              <button
                type="button"
                onClick={saveFields}
                className="btn-primary btn-sm apple-press"
              >
                保存
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={startEditFields}
              className="btn-secondary btn-sm apple-press"
            >
              编辑
            </button>
          )}
        </div>

        {editingFields ? (
          <div className="native-widget space-y-2.5 p-5">
            {fieldDrafts.map((f, idx) => (
              <div key={f.id} className="flex items-center gap-2">
                <input
                  value={f.label}
                  onChange={(e) => {
                    const next = [...fieldDrafts];
                    next[idx] = { ...f, label: e.target.value };
                    setFieldDrafts(next);
                  }}
                  placeholder="名称"
                  className="ui-input w-[32%] min-w-[110px] !rounded-[12px]"
                />
                <input
                  value={f.value}
                  onChange={(e) => {
                    const next = [...fieldDrafts];
                    next[idx] = { ...f, value: e.target.value };
                    setFieldDrafts(next);
                  }}
                  placeholder="内容"
                  className="ui-input min-w-0 flex-1 !rounded-[12px]"
                />
                <button
                  type="button"
                  onClick={() => {
                    const next = [...fieldDrafts];
                    next[idx] = { ...f, sensitive: !f.sensitive };
                    setFieldDrafts(next);
                  }}
                  aria-pressed={Boolean(f.sensitive)}
                  aria-label={f.sensitive ? "关闭敏感加密" : "开启敏感加密"}
                  title={f.sensitive ? "敏感字段（已加密）" : "设为敏感字段"}
                  className={`apple-press flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors cursor-pointer ${
                    f.sensitive
                      ? "bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)]"
                      : "bg-[var(--surface-tonal)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  <Shield className="h-3.5 w-3.5" strokeWidth={1.9} />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setFieldDrafts(fieldDrafts.filter((item) => item.id !== f.id))
                  }
                  aria-label="删除"
                  className="apple-press flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--surface-tonal)] text-[var(--ink-muted)] hover:bg-[var(--tone-danger-bg)] hover:text-[var(--tone-danger-ink)] cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.9} />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
                  className="native-widget apple-press group flex items-center justify-between gap-3 !rounded-[20px] px-4.5 py-3.5 text-left hover:shadow-[var(--shadow-card-hover)] cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-[11.5px] font-medium text-[var(--ink-muted)]">
                      {f.label}
                    </div>
                    <div className="tabular-nums mt-0.5 min-h-[21px] truncate text-[14px] font-[560] text-[var(--ink-primary)]">
                      {isMasked ? "••••••••" : f.value || "未填写"}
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
                          title={isMasked ? "显示" : "隐藏"}
                          className="apple-press flex h-8.5 w-8.5 items-center justify-center rounded-full bg-[var(--surface-tonal)] text-[var(--ink-muted)] hover:bg-[var(--surface-tonal-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
                        >
                          {isMasked ? (
                            <Eye className="h-3.5 w-3.5" strokeWidth={1.9} />
                          ) : (
                            <EyeOff className="h-3.5 w-3.5" strokeWidth={1.9} />
                          )}
                        </button>
                      )}
                      <span
                        className={`flex h-8.5 w-8.5 items-center justify-center rounded-full transition-colors ${
                          copied
                            ? "bg-[var(--tone-success-bg)] text-[var(--tone-success-ink)]"
                            : "bg-[var(--surface-tonal)] text-[var(--ink-muted)] group-hover:text-[var(--ink-primary)]"
                        }`}
                      >
                        {copied ? (
                          <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                        ) : (
                          <Copy className="h-3.5 w-3.5" strokeWidth={1.9} />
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
      <section className="space-y-3.5">
        <div className="flex items-center justify-between">
          <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--ink-primary)]">
            常用模板
          </h2>

          {editingTpl ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={addTemplate}
                className="btn-secondary btn-sm apple-press"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2.1} />
                <span>新建</span>
              </button>
              <button
                type="button"
                onClick={() => setEditingTpl(false)}
                className="btn-secondary btn-sm apple-press"
              >
                取消
              </button>
              <button
                type="button"
                onClick={saveTemplates}
                className="btn-primary btn-sm apple-press"
              >
                保存
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleLoadPresets}
                className="btn-secondary btn-sm apple-press"
              >
                <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.9} />
                <span>预设模板</span>
              </button>
              <button
                type="button"
                onClick={startEditTemplates}
                className="btn-secondary btn-sm apple-press"
              >
                编辑
              </button>
            </div>
          )}
        </div>

        {!editingTpl && templates.length === 0 ? (
          <div className="native-widget flex flex-col items-center justify-center py-14 text-center">
            <div className="text-[14px] font-semibold text-[var(--ink-primary)]">
              暂无模板
            </div>
            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                onClick={handleLoadPresets}
                className="btn-primary btn-sm apple-press"
              >
                <Sparkles className="h-3.5 w-3.5" strokeWidth={2} />
                <span>预设模板</span>
              </button>
              <button
                type="button"
                onClick={addTemplate}
                className="btn-secondary btn-sm apple-press"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                <span>新建</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Template Selector */}
            <div className="native-widget space-y-1 p-2.5 lg:col-span-4">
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
                    className={`apple-press flex items-center justify-between gap-2 rounded-[16px] px-3.5 py-2.5 transition-colors cursor-pointer ${
                      selected
                        ? "bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)]"
                        : "text-[var(--ink-primary)] hover:bg-[var(--surface-tonal)]"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate text-[13.5px] font-[550]">
                        {t.name}
                      </div>
                      <div className="mt-0.5 text-[11px] opacity-70">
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
                        aria-label="删除"
                        className="apple-press flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--tone-danger-bg)] hover:text-[var(--tone-danger-ink)] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.85} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Preview / Editor */}
            <div className="native-widget flex flex-col justify-between p-5 lg:col-span-8">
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
                      className="ui-input w-full !rounded-[12px] font-[540]"
                    />

                    <div className="flex flex-wrap items-center gap-1.5">
                      {fields.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => insertFieldToken(f.key)}
                          className="apple-press h-7 rounded-full bg-[var(--surface-tonal)] px-3 text-[11.5px] font-medium text-[var(--ink-secondary)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent-ink)] cursor-pointer"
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
                      className="w-full resize-none rounded-[16px] bg-[var(--surface-tonal)]/75 p-4 text-[13.5px] leading-relaxed text-[var(--ink-primary)] focus:ring-2 focus:ring-[var(--accent)]/40 focus:outline-none"
                    />
                  </div>
                ) : (
                  <>
                    <pre className="min-h-[180px] whitespace-pre-wrap rounded-[18px] bg-[var(--surface-tonal)]/70 p-4.5 font-sans text-[13.5px] leading-relaxed text-[var(--ink-primary)]">
                      {renderedPreview}
                    </pre>
                    <div className="mt-4 flex justify-end">
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(
                            `tpl-${activeTemplate.id}`,
                            renderedPreview,
                            activeTemplate.name
                          )
                        }
                        className="btn-primary btn-sm apple-press"
                      >
                        {copiedId === `tpl-${activeTemplate.id}` ? (
                          <>
                            <Check className="h-3.5 w-3.5" strokeWidth={2.4} />
                            <span>已复制</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" strokeWidth={1.9} />
                            <span>复制</span>
                          </>
                        )}
                      </button>
                    </div>
                  </>
                )
              ) : (
                <div className="flex min-h-[160px] items-center justify-center text-[13px] text-[var(--ink-muted)]">
                  暂无模板
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
