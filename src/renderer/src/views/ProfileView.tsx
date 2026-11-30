import React, { useMemo, useState } from "react";
import { Check, Copy, Plus, Trash2 } from "lucide-react";
import type { LocalTemplate, ProfileField } from "../../../shared/types";
import { cleanTemplateTitle, renderLocalTemplate } from "../lib/templates";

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

  function startEditFields() {
    setFieldDrafts(fields.map((f) => ({ ...f })));
    setEditingFields(true);
  }

  async function saveFields() {
    const cleaned = fieldDrafts
      .map((f, idx) => ({
        ...f,
        key: f.key.trim() || `CUSTOM_${idx + 1}`,
        label: f.label.trim() || "未命名",
        value: f.value.trim(),
      }))
      .filter((f) => f.label);
    await window.baydesk.saveProfileFields(cleaned);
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
    const created: LocalTemplate = {
      id: `tpl-${Date.now()}`,
      name: "新模板",
      category: "自定义",
      body: "",
    };
    const next = [...tplDrafts, created];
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

  return (
    <div className="mx-auto max-w-[960px] space-y-7 p-6 lg:p-7">
      <h1 className="text-[24px] font-medium tracking-[-0.01em] text-[var(--m3-on-surface)]">
        个人资料
      </h1>

      {/* Section 1: Quick Copy Info Cards */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-[16px] font-medium text-[var(--m3-on-surface)]">
            常用信息
          </h2>

          {editingFields ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={addField}
                className="m3-btn-tonal m3-btn-sm"
              >
                <Plus className="h-4 w-4" strokeWidth={1.8} />
                <span>新增</span>
              </button>
              <button
                type="button"
                onClick={() => setEditingFields(false)}
                className="m3-btn-tonal m3-btn-sm"
              >
                取消
              </button>
              <button
                type="button"
                onClick={saveFields}
                className="m3-btn-filled m3-btn-sm"
              >
                保存
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={startEditFields}
              className="m3-btn-tonal m3-btn-sm"
            >
              编辑
            </button>
          )}
        </div>

        {editingFields ? (
          <div className="space-y-2.5 rounded-[20px] bg-[var(--m3-surface-subtle)] p-5">
            {fieldDrafts.map((f, idx) => (
              <div
                key={f.id}
                className="grid grid-cols-12 items-center gap-2.5"
              >
                <input
                  value={f.label}
                  onChange={(e) => {
                    const next = [...fieldDrafts];
                    next[idx] = { ...f, label: e.target.value };
                    setFieldDrafts(next);
                  }}
                  placeholder="名称"
                  className="m3-input col-span-4 bg-[var(--m3-surface-canvas)]"
                />
                <input
                  value={f.value}
                  onChange={(e) => {
                    const next = [...fieldDrafts];
                    next[idx] = { ...f, value: e.target.value };
                    setFieldDrafts(next);
                  }}
                  placeholder="内容"
                  className="m3-input col-span-7 bg-[var(--m3-surface-canvas)]"
                />
                <div className="col-span-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      setFieldDrafts(fieldDrafts.filter((item) => item.id !== f.id))
                    }
                    aria-label="删除字段"
                    className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--m3-on-surface-muted)] transition-colors hover:bg-[var(--m3-urgent-bg)] hover:text-[var(--m3-urgent-ink)] cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" strokeWidth={1.8} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {visibleFields.map((f) => {
              const copied = copiedId === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => handleCopy(f.id, f.value, f.label)}
                  className="group flex items-center justify-between gap-4 rounded-2xl bg-[var(--m3-surface-subtle)] px-5 py-4 text-left transition-colors hover:bg-[var(--m3-surface-container)] cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-[12px] font-medium text-[var(--m3-on-surface-muted)]">
                      {f.label}
                    </div>
                    <div className="tabular-nums mt-1 truncate text-[14px] font-medium text-[var(--m3-on-surface)]">
                      {f.value || "未填写"}
                    </div>
                  </div>

                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--m3-surface-canvas)]/70 text-[var(--m3-on-surface-variant)] transition-opacity">
                    {copied ? (
                      <Check
                        className="h-4 w-4 text-[var(--m3-success-ink)]"
                        strokeWidth={2.2}
                      />
                    ) : (
                      <Copy className="h-4 w-4" strokeWidth={1.8} />
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 2: Local Templates */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-[16px] font-medium text-[var(--m3-on-surface)]">
            常用模板
          </h2>

          {editingTpl ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={addTemplate}
                className="m3-btn-tonal m3-btn-sm"
              >
                <Plus className="h-4 w-4" strokeWidth={1.8} />
                <span>新建</span>
              </button>
              <button
                type="button"
                onClick={() => setEditingTpl(false)}
                className="m3-btn-tonal m3-btn-sm"
              >
                取消
              </button>
              <button
                type="button"
                onClick={saveTemplates}
                className="m3-btn-filled m3-btn-sm"
              >
                保存
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={startEditTemplates}
              className="m3-btn-tonal m3-btn-sm"
            >
              编辑
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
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
                  className={`flex items-center justify-between gap-2 rounded-2xl px-4 py-3 transition-colors cursor-pointer ${
                    selected
                      ? "bg-[var(--m3-nav-active-bg)] text-[var(--m3-nav-active-ink)]"
                      : "bg-[var(--m3-surface-subtle)] text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-container)]"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate text-[14px] font-medium">
                      {editingTpl ? t.name : cleanTemplateTitle(t.name)}
                    </div>
                    <div className="mt-0.5 text-[12px] opacity-75">
                      {t.category}
                    </div>
                  </div>

                  {editingTpl && tplDrafts.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setTplDrafts(tplDrafts.filter((x) => x.id !== t.id));
                      }}
                      aria-label="删除模板"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full hover:bg-[var(--m3-urgent-bg)] hover:text-[var(--m3-urgent-ink)] cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" strokeWidth={1.8} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Preview / Editor */}
          <div className="flex flex-col justify-between rounded-[20px] bg-[var(--m3-surface-subtle)] p-5 lg:col-span-8">
            {activeTemplate &&
              (editingTpl ? (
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
                    className="m3-input w-full bg-[var(--m3-surface-canvas)] font-medium"
                  />

                  <div className="flex flex-wrap items-center gap-1.5">
                    {fields.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => insertFieldToken(f.key)}
                        className="h-7 rounded-full bg-[var(--m3-surface-container)] px-3 text-[12px] font-medium text-[var(--m3-on-surface-variant)] transition-colors hover:bg-[var(--m3-primary-soft)] hover:text-[var(--m3-primary-on-soft)] cursor-pointer"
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
                    className="w-full resize-none rounded-2xl border border-[var(--m3-outline-subtle)] bg-[var(--m3-surface-canvas)] p-4 text-[14px] leading-relaxed text-[var(--m3-on-surface)] focus:border-[var(--m3-primary)] focus:outline-none"
                  />
                </div>
              ) : (
                <>
                  <pre className="min-h-[180px] whitespace-pre-wrap font-sans text-[14px] leading-relaxed text-[var(--m3-on-surface)]">
                    {renderedPreview}
                  </pre>
                  <div className="mt-5 flex justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy(
                          `tpl-${activeTemplate.id}`,
                          renderedPreview,
                          cleanTemplateTitle(activeTemplate.name)
                        )
                      }
                      className="m3-btn-filled m3-btn-sm"
                    >
                      {copiedId === `tpl-${activeTemplate.id}` ? (
                        <>
                          <Check className="h-4 w-4" strokeWidth={2.2} />
                          <span>已复制</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-4 w-4" strokeWidth={1.8} />
                          <span>复制内容</span>
                        </>
                      )}
                    </button>
                  </div>
                </>
              ))}
          </div>
        </div>
      </section>
    </div>
  );
};
