import React, { useEffect, useMemo, useState } from "react";
import {
  CalendarPlus,
  Check,
  MapPin,
  Trash2,
  X,
} from "lucide-react";
import type { TaskItem } from "../../../shared/types";
import { getCourseTone } from "../lib/palette";
import { DateTimePicker } from "./DateTimePicker";

interface TaskInspectorProps {
  task: TaskItem | null;
  courses: string[];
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
  onClose,
  onToast,
}) => {
  const [title, setTitle] = useState("");
  const [courseOrOrg, setCourseOrOrg] = useState("");
  const [dueDatetime, setDueDatetime] = useState<string | null>(null);
  const [locationOrLink, setLocationOrLink] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!task) return;
    setTitle(task.title);
    setCourseOrOrg(task.courseOrOrg ?? "");
    setDueDatetime(task.dueDatetime);
    setLocationOrLink(task.locationOrLink ?? "");
  }, [task]);

  useEffect(() => {
    if (!task) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [task, onClose]);

  const courseOptions = useMemo(() => {
    const set = new Set<string>(courses);
    if (task?.courseOrOrg) set.add(task.courseOrOrg);
    return Array.from(set);
  }, [courses, task]);

  if (!task) return null;

  const isCompleted = task.status === "completed";
  const isReview = task.status === "needs_review";
  const courseTone = getCourseTone(courseOrOrg || null, courses);

  const isDirty =
    title.trim() !== task.title ||
    (courseOrOrg.trim() || null) !== task.courseOrOrg ||
    dueDatetime !== task.dueDatetime ||
    (locationOrLink.trim() || null) !== task.locationOrLink;

  async function handleSave(approveReview = false) {
    if (!task) return;
    setSaving(true);
    try {
      await window.baydesk.updateTask(task.id, {
        title: title.trim() || task.title,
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
        className="flex-1 bg-black/15 transition-opacity"
      />

      <aside className="m3-drawer flex h-full w-[400px] max-w-[92vw] flex-col border-l border-[var(--m3-outline-subtle)]">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-6 pt-6 pb-4">
          <div className="flex items-center gap-2">
            {!isReview && (
              <button
                type="button"
                onClick={handleToggleComplete}
                className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12px] font-medium transition-colors cursor-pointer ${
                  isCompleted
                    ? "bg-[var(--m3-success-bg)] text-[var(--m3-success-ink)]"
                    : "bg-[var(--m3-surface-container)] text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-container-high)]"
                }`}
              >
                <Check className="h-3.5 w-3.5" strokeWidth={2.2} />
                <span>{isCompleted ? "已完成" : "标为完成"}</span>
              </button>
            )}
            <span
              className="inline-flex h-8 items-center rounded-full px-3 text-[12px] font-medium"
              style={{
                backgroundColor: isReview
                  ? "var(--m3-review-bg)"
                  : courseTone.bg,
                color: isReview ? "var(--m3-review-ink)" : courseTone.ink,
              }}
            >
              {isReview ? "待确认" : (INTENT_LABELS[task.intent] ?? "日程")}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="关闭详情"
            className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--m3-on-surface-variant)] transition-colors hover:bg-[var(--m3-hover)] cursor-pointer"
          >
            <X className="h-5 w-5" strokeWidth={1.8} />
          </button>
        </div>

        {/* Scrollable Fields */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 pb-6">
          <div>
            <label className="mb-2 block text-[12px] font-medium text-[var(--m3-on-surface-muted)]">
              标题
            </label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="m3-input w-full !h-11 !text-[16px] font-medium"
            />
          </div>

          <div>
            <label className="mb-2 block text-[12px] font-medium text-[var(--m3-on-surface-muted)]">
              课程 / 归属
            </label>
            <select
              value={courseOrOrg}
              onChange={(e) => setCourseOrOrg(e.target.value)}
              className="m3-input w-full cursor-pointer"
            >
              <option value="">未分类</option>
              {courseOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-2 block text-[12px] font-medium text-[var(--m3-on-surface-muted)]">
              截止时间
            </label>
            <DateTimePicker
              value={dueDatetime}
              onChange={setDueDatetime}
              allowClear
            />
          </div>

          <div>
            <label className="mb-2 flex items-center gap-1.5 text-[12px] font-medium text-[var(--m3-on-surface-muted)]">
              <MapPin className="h-3.5 w-3.5" strokeWidth={1.8} />
              <span>地点 / 提交方式</span>
            </label>
            <input
              value={locationOrLink}
              onChange={(e) => setLocationOrLink(e.target.value)}
              placeholder="地点或提交链接"
              className="m3-input w-full"
            />
          </div>

          {task.rawSourceText && (
            <div>
              <div className="mb-2 text-[12px] font-medium text-[var(--m3-on-surface-muted)]">
                原始通知
              </div>
              <div className="rounded-2xl bg-[var(--m3-surface-subtle)] p-4 text-[14px] leading-relaxed text-[var(--m3-on-surface-variant)] whitespace-pre-wrap">
                {task.rawSourceText}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between gap-2 px-6 py-4 bg-[var(--m3-surface-subtle)]">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleDelete}
              aria-label="删除"
              title="删除"
              className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--m3-on-surface-variant)] transition-colors hover:bg-[var(--m3-urgent-bg)] hover:text-[var(--m3-urgent-ink)] cursor-pointer"
            >
              <Trash2 className="h-[18px] w-[18px]" strokeWidth={1.8} />
            </button>
            {dueDatetime && (
              <button
                type="button"
                onClick={handleExportIcs}
                className="m3-btn-tonal m3-btn-sm"
              >
                <CalendarPlus className="h-4 w-4" strokeWidth={1.8} />
                <span>导出 .ics</span>
              </button>
            )}
          </div>

          <button
            type="button"
            disabled={saving || (!isDirty && !isReview)}
            onClick={() => handleSave(isReview)}
            className="m3-btn-filled m3-btn-sm"
          >
            {isReview ? "确认加入日程" : "保存修改"}
          </button>
        </div>
      </aside>
    </div>
  );
};
