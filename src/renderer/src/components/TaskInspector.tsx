import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarPlus,
  Check,
  Copy,
  ExternalLink,
  MapPin,
  Trash2,
  X,
} from "lucide-react";
import type { EventTag, TaskItem } from "../../../shared/types";
import { extractOpenableUrl } from "../lib/overview";
import { getCourseTone, getTagToneByColor } from "../lib/palette";
import { DateTimePicker } from "./DateTimePicker";
import { SelectPopover, type SelectOption } from "./SelectPopover";

interface TaskInspectorProps {
  task: TaskItem | null;
  courses: string[];
  eventTags: EventTag[];
  onClose: () => void;
  onToast: (msg: string, tone?: "success" | "warn" | "error") => void;
}

const INTENT_LABELS: Record<string, string> = {
  ddl: "作业",
  event: "活动",
  admin: "通知",
};

export const TaskInspector: React.FC<TaskInspectorProps> = ({
  task,
  courses,
  eventTags,
  onClose,
  onToast,
}) => {
  const [title, setTitle] = useState("");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [courseOrOrg, setCourseOrOrg] = useState("");
  const [dueDatetime, setDueDatetime] = useState<string | null>(null);
  const [locationOrLink, setLocationOrLink] = useState("");
  const [saving, setSaving] = useState(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!task) return;
    setTitle(task.title);
    setSelectedTags(Array.isArray(task.tags) ? task.tags : []);
    setCourseOrOrg(task.courseOrOrg ?? "");
    setDueDatetime(task.dueDatetime);
    setLocationOrLink(task.locationOrLink ?? "");
  }, [task]);

  useEffect(() => {
    if (!task) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [task]);

  const courseSelectOptions = useMemo<SelectOption[]>(() => {
    const set = new Set<string>(courses);
    if (task?.courseOrOrg) set.add(task.courseOrOrg);
    const list: SelectOption[] = [{ value: "", label: "未分类" }];
    for (const c of set) {
      list.push({
        value: c,
        label: c,
        dotColor: getCourseTone(c, courses).ink,
      });
    }
    return list;
  }, [courses, task]);

  if (!task) return null;

  const isCompleted = task.status === "completed";
  const isReview = task.status === "needs_review";
  const courseTone = getCourseTone(courseOrOrg || null, courses);
  const openableUrl = extractOpenableUrl(locationOrLink);

  const originalTags = Array.isArray(task.tags) ? task.tags : [];
  const tagsChanged =
    selectedTags.length !== originalTags.length ||
    selectedTags.some((t, i) => t !== originalTags[i]);

  const isDirty =
    title.trim() !== task.title ||
    tagsChanged ||
    (courseOrOrg.trim() || null) !== task.courseOrOrg ||
    dueDatetime !== task.dueDatetime ||
    (locationOrLink.trim() || null) !== task.locationOrLink;

  function toggleTag(tagName: string) {
    setSelectedTags((prev) =>
      prev.includes(tagName) ? prev.filter((t) => t !== tagName) : [...prev, tagName]
    );
  }

  async function handleSave(approveReview = false) {
    if (!task) return;
    setSaving(true);
    try {
      await window.baydesk.updateTask(task.id, {
        title: title.trim() || task.title,
        tags: selectedTags,
        courseOrOrg: courseOrOrg.trim() || null,
        dueDatetime,
        locationOrLink: locationOrLink.trim() || null,
        status: approveReview ? "active" : task.status,
        missingFields: dueDatetime ? [] : task.missingFields,
        validationWarnings: approveReview ? [] : task.validationWarnings,
      });
      onToast(approveReview ? "已确认并加入日程" : "已保存修改", "success");
      if (approveReview) onClose();
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleComplete() {
    if (!task) return;
    const nextStatus = isCompleted ? "active" : "completed";
    await window.baydesk.updateTask(task.id, { status: nextStatus });
    onToast(nextStatus === "completed" ? "已标为完成" : "已恢复进行中", "success");
  }

  async function handleExportIcs() {
    if (!task) return;
    const res = await window.baydesk.exportIcs(task.id);
    if (res.canceled) return;
    if (res.ok) {
      onToast("已导出 .ics 日历文件", "success");
    } else {
      onToast(res.error ?? "导出失败", "warn");
    }
  }

  async function handleDelete() {
    if (!task) return;
    await window.baydesk.deleteTask(task.id);
    onClose();
    onToast("已删除事项", "warn");
  }

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div
        onClick={onClose}
        className="flex-1 bg-slate-950/15 transition-opacity"
      />

      <aside className="ui-drawer flex h-full w-[392px] max-w-[92vw] flex-col">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            {!isReview && (
              <button
                type="button"
                onClick={handleToggleComplete}
                className={`inline-flex h-7 items-center gap-1.5 rounded-[7px] border px-2.5 text-[12px] font-[520] transition-colors cursor-pointer ${
                  isCompleted
                    ? "border-[var(--tone-success-border)] bg-[var(--tone-success-bg)] text-[var(--tone-success-ink)]"
                    : "border-[var(--border-default)] bg-[var(--surface-canvas)] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <Check className="h-3.5 w-3.5" strokeWidth={2.2} />
                <span>{isCompleted ? "已完成" : "标为完成"}</span>
              </button>
            )}
            <span
              className="inline-flex h-7 items-center rounded-[6px] px-2.5 text-[12px] font-[520]"
              style={{
                backgroundColor: isReview
                  ? "var(--tone-amber-bg)"
                  : courseTone.bg,
                color: isReview ? "var(--tone-amber-ink)" : courseTone.ink,
              }}
            >
              {isReview ? "待确认" : (INTENT_LABELS[task.intent] ?? "日程")}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="关闭详情"
            className="flex h-7 w-7 items-center justify-center rounded-[7px] text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" strokeWidth={1.9} />
          </button>
        </div>

        {/* Scrollable Fields */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          <div>
            <label className="mb-1.5 block text-[12px] font-[520] text-[var(--ink-muted)]">
              标题
            </label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="ui-input w-full !h-10 !text-[14.5px] font-[550]"
            />
          </div>

          {eventTags.length > 0 && (
            <div>
              <label className="mb-1.5 block text-[12px] font-[520] text-[var(--ink-muted)]">
                标签
              </label>
              <div className="flex flex-wrap gap-1.5">
                {eventTags.map((tag) => {
                  const active = selectedTags.includes(tag.name);
                  const tone = getTagToneByColor(tag.color);
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      onClick={() => toggleTag(tag.name)}
                      className={`inline-flex h-7 items-center gap-1.5 rounded-[7px] border px-2.5 text-[12px] transition-all cursor-pointer ${
                        active
                          ? "border-transparent font-[550]"
                          : "border-[var(--border-subtle)] bg-[var(--surface-subtle)] font-[480] text-[var(--ink-muted)] hover:border-[var(--border-default)] hover:text-[var(--ink-primary)]"
                      }`}
                      style={
                        active
                          ? { backgroundColor: tone.bg, color: tone.ink }
                          : undefined
                      }
                    >
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{
                          backgroundColor: active ? tone.ink : "var(--ink-faint)",
                        }}
                      />
                      <span>{tag.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-[12px] font-[520] text-[var(--ink-muted)]">
              课程
            </label>
            <SelectPopover
              ariaLabel="选择所属课程"
              value={courseOrOrg}
              options={courseSelectOptions}
              onChange={setCourseOrOrg}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-[12px] font-[520] text-[var(--ink-muted)]">
              截止时间
            </label>
            <DateTimePicker
              value={dueDatetime}
              onChange={setDueDatetime}
              allowClear
            />
          </div>

          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-[12px] font-[520] text-[var(--ink-muted)]">
              <MapPin className="h-3.5 w-3.5" strokeWidth={1.85} />
              <span>地点或链接</span>
            </label>
            <div className="flex items-center gap-1.5">
              <input
                value={locationOrLink}
                onChange={(e) => setLocationOrLink(e.target.value)}
                placeholder="地点或提交链接"
                className="ui-input min-w-0 flex-1"
              />
              {locationOrLink.trim() && (
                <button
                  type="button"
                  onClick={async () => {
                    await window.baydesk.writeClipboard(locationOrLink.trim());
                    onToast("已复制地点或链接", "success");
                  }}
                  title="复制内容"
                  aria-label="复制地点或链接"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] border border-[var(--border-default)] bg-[var(--surface-canvas)] text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" strokeWidth={1.9} />
                </button>
              )}
              {openableUrl && (
                <button
                  type="button"
                  onClick={async () => {
                    const res = await window.baydesk.openExternalUrl(openableUrl);
                    if (!res.ok) onToast(res.error ?? "无法打开链接", "warn");
                  }}
                  title={`在浏览器中打开：${openableUrl}`}
                  aria-label="在浏览器中打开链接"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] border border-[var(--border-default)] bg-[var(--surface-canvas)] text-[var(--accent)] transition-colors hover:bg-[var(--accent-soft)] cursor-pointer"
                >
                  <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.9} />
                </button>
              )}
            </div>
          </div>

          {task.rawSourceText && (
            <div>
              <div className="mb-1.5 text-[12px] font-[520] text-[var(--ink-muted)]">
                原始通知
              </div>
              <div className="rounded-[9px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3.5 text-[13px] leading-relaxed text-[var(--ink-secondary)] whitespace-pre-wrap">
                {task.rawSourceText}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-5 py-3.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleDelete}
              aria-label="删除"
              title="删除"
              className="flex h-8 w-8 items-center justify-center rounded-[7px] text-[var(--ink-muted)] transition-colors hover:bg-[var(--tone-danger-bg)] hover:text-[var(--tone-danger-ink)] cursor-pointer"
            >
              <Trash2 className="h-4 w-4" strokeWidth={1.85} />
            </button>
            {dueDatetime && (
              <button
                type="button"
                onClick={handleExportIcs}
                className="btn-secondary btn-sm"
              >
                <CalendarPlus className="h-3.5 w-3.5 text-[var(--ink-muted)]" strokeWidth={1.9} />
                <span>导出 .ics</span>
              </button>
            )}
          </div>

          <button
            type="button"
            disabled={saving || (!isDirty && !isReview)}
            onClick={() => handleSave(isReview)}
            className="btn-primary btn-sm"
          >
            {isReview ? "确认加入日程" : "保存修改"}
          </button>
        </div>
      </aside>
    </div>
  );
};
