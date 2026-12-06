import React, { useEffect, useMemo, useRef, useState } from "react";
import { Calendar, FileText, Search } from "lucide-react";
import type { ArchiveRecord, TaskItem } from "../../../../shared/types";
import { getCountdownSummary } from "../../lib/datetime";

interface LauncherSearchPaneProps {
  tasks: TaskItem[];
  archives: ArchiveRecord[];
  onOpenTask: (taskId: string) => void;
  onOpenFile: (targetPath: string) => void;
}

interface SearchHit {
  id: string;
  kind: "task" | "file";
  title: string;
  meta: string;
  badge: string;
  target: string;
}

export const LauncherSearchPane: React.FC<LauncherSearchPaneProps> = ({
  tasks,
  archives,
  onOpenTask,
  onOpenFile,
}) => {
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const hits = useMemo<SearchHit[]>(() => {
    const q = query.trim().toLowerCase();
    const list: SearchHit[] = [];

    for (const t of tasks) {
      if (t.status === "completed" && !q) continue;
      if (
        q &&
        !t.title.toLowerCase().includes(q) &&
        !(t.courseOrOrg ?? "").toLowerCase().includes(q) &&
        !(t.tags ?? []).some((tag) => tag.toLowerCase().includes(q))
      ) {
        continue;
      }
      const cd = getCountdownSummary(t.dueDatetime);
      list.push({
        id: `task:${t.id}`,
        kind: "task",
        title: t.title,
        meta: t.courseOrOrg ?? "未分类日程",
        badge: t.status === "completed" ? "已完成" : cd.label,
        target: t.id,
      });
      if (list.length >= 12) break;
    }

    for (const a of archives) {
      if (a.status !== "archived" || !a.targetPath) continue;
      if (
        q &&
        !a.suggestedName.toLowerCase().includes(q) &&
        !a.originalName.toLowerCase().includes(q) &&
        !(a.course ?? "").toLowerCase().includes(q)
      ) {
        continue;
      }
      list.push({
        id: `file:${a.id}`,
        kind: "file",
        title: a.suggestedName,
        meta: a.course ?? "已归档文件",
        badge: "打开文件",
        target: a.targetPath,
      });
      if (list.length >= 20) break;
    }

    return list;
  }, [tasks, archives, query]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  function openHit(hit: SearchHit) {
    if (hit.kind === "task") onOpenTask(hit.target);
    else onOpenFile(hit.target);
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
            if (hits.length === 0) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActiveIdx((i) => (i + 1) % hits.length);
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActiveIdx((i) => (i - 1 + hits.length) % hits.length);
            } else if (e.key === "Enter") {
              e.preventDefault();
              const hit = hits[activeIdx];
              if (hit) openHit(hit);
            }
          }}
          placeholder="搜索全部日程与已归档课件，回车直达…"
          className="ui-input !h-9 w-full pl-8.5 !text-[13px]"
        />
      </div>

      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-0.5">
        {hits.length === 0 ? (
          <div className="flex h-full items-center justify-center py-8 text-[12.5px] text-[var(--ink-muted)]">
            没有匹配的日程或文件
          </div>
        ) : (
          hits.map((hit, idx) => {
            const active = idx === activeIdx;
            return (
              <button
                key={hit.id}
                type="button"
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => openHit(hit)}
                className={`m3-list-row flex w-full items-center justify-between gap-3 rounded-[var(--radius-md)] px-3.5 text-left transition-colors cursor-pointer ${
                  active
                    ? "bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)]"
                    : "hover:bg-[var(--surface-subtle)]"
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--surface-tonal)] text-[var(--ink-secondary)]">
                    {hit.kind === "task" ? (
                      <Calendar className="h-4 w-4" strokeWidth={1.9} />
                    ) : (
                      <FileText className="h-4 w-4" strokeWidth={1.9} />
                    )}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-semibold text-[var(--ink-primary)]">
                      {hit.title}
                    </div>
                    <div className="truncate text-[11.5px] text-[var(--ink-muted)]">
                      {hit.meta}
                    </div>
                  </div>
                </div>
                <span className="tabular-nums shrink-0 rounded-full bg-[var(--surface-tonal)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--ink-secondary)]">
                  {hit.badge}
                </span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
};
