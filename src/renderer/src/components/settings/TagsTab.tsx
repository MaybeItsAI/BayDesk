import React, { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import type { EventTag, TagColorKey } from "../../../../shared/types";
import {
  getTagToneByColor,
  TAG_COLOR_ORDER,
  TAG_COLOR_SWATCHES,
} from "../../lib/palette";
import type { ToastFn } from "./shared";

interface TagsTabProps {
  eventTags: EventTag[];
  onToast: ToastFn;
}

export const TagsTab: React.FC<TagsTabProps> = ({ eventTags, onToast }) => {
  const [tagDrafts, setTagDrafts] = useState<EventTag[]>(eventTags);
  const [newTagName, setNewTagName] = useState("");
  const [newTagExamples, setNewTagExamples] = useState("");
  const [newTagColor, setNewTagColor] = useState<TagColorKey>("blue");

  useEffect(() => {
    setTagDrafts(eventTags);
  }, [eventTags]);

  async function handleAddTag() {
    const cleanName = newTagName.trim();
    if (!cleanName) return;
    if (tagDrafts.some((t) => t.name === cleanName)) {
      onToast("标签已存在", "warn");
      return;
    }
    const next: EventTag[] = [
      ...tagDrafts,
      {
        id: `tag-${Date.now()}`,
        name: cleanName,
        examples: newTagExamples.trim(),
        color: newTagColor,
      },
    ];
    setTagDrafts(next);
    setNewTagName("");
    setNewTagExamples("");
    await window.baydesk.updateEventTags(next);
    onToast(`已添加标签：${cleanName}`, "success");
  }

  async function handleRemoveTag(id: string) {
    const next = tagDrafts.filter((t) => t.id !== id);
    setTagDrafts(next);
    await window.baydesk.updateEventTags(next);
  }

  async function handleCycleTagColor(id: string) {
    const next = tagDrafts.map((t) => {
      if (t.id !== id) return t;
      const idx = TAG_COLOR_ORDER.indexOf(t.color);
      const nextColor = TAG_COLOR_ORDER[(idx + 1) % TAG_COLOR_ORDER.length];
      return { ...t, color: nextColor };
    });
    setTagDrafts(next);
    await window.baydesk.updateEventTags(next);
  }

  async function handleCommitTagExamples(id: string) {
    const original = eventTags.find((t) => t.id === id);
    const current = tagDrafts.find((t) => t.id === id);
    if (!current || (original && original.examples.trim() === current.examples.trim())) {
      return;
    }
    await window.baydesk.updateEventTags(tagDrafts);
    onToast("已更新标签示例", "success");
  }

  return (
    <div className="space-y-4">
      <div>
        <div className="text-[13.5px] font-[540] text-[var(--ink-primary)]">
          事件标签
        </div>
        <div className="mt-0.5 text-[12px] text-[var(--ink-muted)]">
          AI 仅可从下方标签中选择分类，不会自创标签；填写适用示例可提升识别准确度
        </div>
      </div>

      {/* Existing Tags List */}
      <div className="space-y-2">
        {tagDrafts.length === 0 ? (
          <div className="rounded-[10px] border border-dashed border-[var(--border-default)] bg-[var(--surface-subtle)]/50 py-6 text-center text-[12.5px] text-[var(--ink-muted)]">
            暂无标签，请在下方添加
          </div>
        ) : (
          tagDrafts.map((tag) => {
            const tone = getTagToneByColor(tag.color);
            return (
              <div
                key={tag.id}
                className="flex items-center gap-2.5 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-2.5 shadow-[var(--shadow-xs)]"
              >
                <button
                  type="button"
                  onClick={() => handleCycleTagColor(tag.id)}
                  title="点击切换颜色"
                  className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-[6px] px-2.5 text-[12px] font-[540] transition-opacity hover:opacity-85 cursor-pointer"
                  style={{ backgroundColor: tone.bg, color: tone.ink }}
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: tone.ink }}
                  />
                  <span>{tag.name}</span>
                </button>

                <input
                  value={tag.examples}
                  onChange={(e) => {
                    const val = e.target.value;
                    setTagDrafts((prev) =>
                      prev.map((t) => (t.id === tag.id ? { ...t, examples: val } : t))
                    );
                  }}
                  onBlur={() => handleCommitTagExamples(tag.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      (e.target as HTMLInputElement).blur();
                    }
                  }}
                  placeholder="填写适用示例，如：实验报告、课后作业、小组项目"
                  className="ui-input !h-8 min-w-0 flex-1 !border-transparent !bg-[var(--surface-subtle)] !text-[12.5px] focus:!border-[var(--accent)] focus:!bg-[var(--surface-canvas)]"
                />

                <button
                  type="button"
                  onClick={() => handleRemoveTag(tag.id)}
                  aria-label={`删除标签 ${tag.name}`}
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] text-[var(--ink-faint)] transition-colors hover:bg-[var(--tone-danger-bg)] hover:text-[var(--tone-danger-ink)] cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.85} />
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Add New Tag Form */}
      <div className="space-y-2.5 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] font-[540] text-[var(--ink-secondary)]">
            新增标签
          </span>
          <div className="flex items-center gap-1.5">
            {TAG_COLOR_ORDER.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setNewTagColor(c)}
                aria-label={`选择颜色 ${c}`}
                className={`flex h-4 w-4 items-center justify-center rounded-full transition-transform cursor-pointer ${
                  newTagColor === c
                    ? "scale-110 ring-2 ring-[var(--ink-primary)]/35 ring-offset-1 ring-offset-[var(--surface-subtle)]"
                    : "opacity-75 hover:opacity-100"
                }`}
                style={{ backgroundColor: TAG_COLOR_SWATCHES[c] }}
              />
            ))}
          </div>
        </div>

        <div className="grid grid-cols-12 gap-2">
          <input
            value={newTagName}
            onChange={(e) => setNewTagName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && newTagName.trim()) handleAddTag();
            }}
            placeholder="标签名（如：科研）"
            className="ui-input col-span-4 !h-8.5 !text-[13px]"
          />
          <input
            value={newTagExamples}
            onChange={(e) => setNewTagExamples(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && newTagName.trim()) handleAddTag();
            }}
            placeholder="适用示例（如：组会、论文审稿、开题答辩）"
            className="ui-input col-span-6 !h-8.5 !text-[13px]"
          />
          <button
            type="button"
            disabled={!newTagName.trim()}
            onClick={handleAddTag}
            className="btn-secondary col-span-2 !h-8.5 !px-2 !text-[12.5px]"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2} />
            <span>添加</span>
          </button>
        </div>
      </div>
    </div>
  );
};
