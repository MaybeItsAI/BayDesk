import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, FileText, Search, Shield, User } from "lucide-react";
import type { LocalTemplate, ProfileField } from "../../../../shared/types";
import { renderLocalTemplate } from "../../lib/templates";

// 100% 本地速填面板（Chain C 物理隔离：不触发任何网络或 AI 请求）
interface LauncherAutofillPaneProps {
  fields: ProfileField[];
  templates: LocalTemplate[];
  onCopied: (label: string) => void;
}

interface CopyItem {
  id: string;
  kind: "field" | "template";
  title: string;
  subtitle: string;
  copyText: string;
  sensitive?: boolean;
}

export const LauncherAutofillPane: React.FC<LauncherAutofillPaneProps> = ({
  fields,
  templates,
  onCopied,
}) => {
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const items = useMemo<CopyItem[]>(() => {
    const q = query.trim().toLowerCase();
    const list: CopyItem[] = [];

    for (const f of fields) {
      if (!f.value.trim()) continue;
      if (
        q &&
        !f.label.toLowerCase().includes(q) &&
        !f.key.toLowerCase().includes(q) &&
        (!f.sensitive ? !f.value.toLowerCase().includes(q) : true)
      ) {
        continue;
      }
      list.push({
        id: `field:${f.id}`,
        kind: "field",
        title: f.label,
        subtitle: f.sensitive ? "••••••••" : f.value,
        copyText: f.value,
        sensitive: f.sensitive,
      });
    }

    for (const t of templates) {
      const rendered = renderLocalTemplate(t.body, fields);
      if (
        q &&
        !t.name.toLowerCase().includes(q) &&
        !t.category.toLowerCase().includes(q) &&
        !rendered.toLowerCase().includes(q)
      ) {
        continue;
      }
      list.push({
        id: `tpl:${t.id}`,
        kind: "template",
        title: t.name,
        subtitle: rendered.replace(/\s+/g, " ").slice(0, 56),
        copyText: rendered,
      });
    }

    return list;
  }, [fields, templates, query]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  async function copyItem(item: CopyItem) {
    await window.baydesk.writeClipboard(item.copyText);
    setCopiedId(item.id);
    onCopied(item.title);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5 p-3.5">
      <div className="relative flex items-center">
        <Search
          className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[var(--ink-faint)]"
          strokeWidth={1.9}
        />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (items.length === 0) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActiveIdx((i) => (i + 1) % items.length);
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActiveIdx((i) => (i - 1 + items.length) % items.length);
            } else if (e.key === "Enter") {
              e.preventDefault();
              const target = items[activeIdx];
              if (target) copyItem(target);
            }
          }}
          placeholder="搜索学号、邮箱、宿舍号或常用模板，回车一键复制（100% 本地）…"
          className="ui-input !h-9 w-full pl-8.5 !text-[13px]"
        />
      </div>

      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-0.5">
        {items.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center py-8 text-center text-[12.5px] text-[var(--ink-muted)]">
            <Shield className="mb-1.5 h-5 w-5 text-[var(--ink-faint)]" strokeWidth={1.7} />
            <div>暂无常用资料或模板</div>
          </div>
        ) : (
          items.map((item, idx) => {
            const active = idx === activeIdx;
            const copied = copiedId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => copyItem(item)}
                className={`flex w-full items-center justify-between gap-3 rounded-[9px] px-3 py-2 text-left transition-colors cursor-pointer ${
                  active
                    ? "bg-[var(--accent-soft)] text-[var(--ink-primary)]"
                    : "hover:bg-[var(--surface-subtle)]"
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] bg-[var(--surface-muted)] text-[var(--ink-secondary)]">
                    {item.kind === "field" ? (
                      <User className="h-3.5 w-3.5" strokeWidth={1.85} />
                    ) : (
                      <FileText className="h-3.5 w-3.5" strokeWidth={1.85} />
                    )}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-[520] text-[var(--ink-primary)]">
                      {item.title}
                    </div>
                    <div className="truncate text-[11.5px] text-[var(--ink-muted)]">
                      {item.subtitle}
                    </div>
                  </div>
                </div>
                <span className="shrink-0 text-[var(--ink-muted)]">
                  {copied ? (
                    <Check className="h-4 w-4 text-[var(--tone-success-ink)]" strokeWidth={2.3} />
                  ) : (
                    <Copy className="h-3.5 w-3.5" strokeWidth={1.9} />
                  )}
                </span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
};
