import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Calendar,
  Clock,
  MapPin,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type { CourseMeta, CourseScheduleItem } from "../../../shared/types";
import {
  COURSE_ICON_OPTIONS,
  CourseIconGlyph,
  getSemesterPresets,
  inferCourseIcon,
  resolveCourseIconKey,
  type CourseIconKey,
} from "../lib/courseMeta";
import { getTonalSurface } from "../lib/palette";
import { usePresence } from "../lib/usePresence";

export interface CourseEditorSavePayload {
  originalName: string | null;
  name: string;
  icon: CourseIconKey;
  semester: string;
  slots: CourseScheduleItem[];
}

interface CourseEditorModalProps {
  open: boolean;
  mode: "create" | "edit";
  initialCourseName: string | null;
  existingCourses: string[];
  courseMetas?: Record<string, CourseMeta>;
  timetable: CourseScheduleItem[];
  onClose: () => void;
  onSave: (payload: CourseEditorSavePayload) => Promise<void>;
  onDelete?: (courseName: string) => Promise<void>;
}

const WEEKDAYS: ReadonlyArray<{ value: 1 | 2 | 3 | 4 | 5 | 6 | 7; short: string; label: string }> = [
  { value: 1, short: "一", label: "周一" },
  { value: 2, short: "二", label: "周二" },
  { value: 3, short: "三", label: "周三" },
  { value: 4, short: "四", label: "周四" },
  { value: 5, short: "五", label: "周五" },
  { value: 6, short: "六", label: "周六" },
  { value: 7, short: "日", label: "周日" },
];

export const CourseEditorModal: React.FC<CourseEditorModalProps> = ({
  open,
  mode,
  initialCourseName,
  existingCourses,
  courseMetas,
  timetable,
  onClose,
  onSave,
  onDelete,
}) => {
  const [name, setName] = useState("");
  const [icon, setIcon] = useState<CourseIconKey>("graduation");
  const [iconManuallyPicked, setIconManuallyPicked] = useState(false);
  const [semester, setSemester] = useState("");
  const [slots, setSlots] = useState<CourseScheduleItem[]>([]);
  const [addingSlot, setAddingSlot] = useState(false);
  const [slotWeekday, setSlotWeekday] = useState<1 | 2 | 3 | 4 | 5 | 6 | 7>(1);
  const [slotStart, setSlotStart] = useState("08:00");
  const [slotEnd, setSlotEnd] = useState("09:40");
  const [slotLocation, setSlotLocation] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const nameInputRef = useRef<HTMLInputElement>(null);
  const semesterPresets = useMemo(() => getSemesterPresets(), []);
  const presence = usePresence(open, 250);

  useEffect(() => {
    if (!open) return;
    if (mode === "edit" && initialCourseName) {
      setName(initialCourseName);
      setIcon(resolveCourseIconKey(initialCourseName, courseMetas));
      setIconManuallyPicked(true);
      setSemester(courseMetas?.[initialCourseName]?.semester ?? "");
      setSlots(
        timetable
          .filter((s) => s.course === initialCourseName)
          .map((s) => ({ ...s }))
      );
    } else {
      setName("");
      setIcon("graduation");
      setIconManuallyPicked(false);
      setSemester(semesterPresets[0] ?? "");
      setSlots([]);
    }
    setAddingSlot(false);
    setSlotWeekday(1);
    setSlotStart("08:00");
    setSlotEnd("09:40");
    setSlotLocation("");
    setConfirmDelete(false);
    setSaving(false);
    requestAnimationFrame(() => nameInputRef.current?.focus());
  }, [open, mode, initialCourseName, courseMetas, timetable, semesterPresets]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!presence.mounted) return null;

  const trimmedName = name.trim();
  const isDuplicate =
    trimmedName.length > 0 &&
    existingCourses.some(
      (c) =>
        c.toLowerCase() === trimmedName.toLowerCase() &&
        (mode === "create" || c !== initialCourseName)
    );
  const canSave = trimmedName.length > 0 && !isDuplicate && !saving;

  const previewTonal = getTonalSurface(
    trimmedName || "新课程",
    existingCourses.includes(trimmedName)
      ? existingCourses
      : [...existingCourses, trimmedName || "新课程"]
  );

  function handleNameChange(next: string) {
    setName(next);
    if (!iconManuallyPicked) {
      setIcon(inferCourseIcon(next));
    }
  }

  function handleAddSlot() {
    if (!slotStart.trim() || !slotEnd.trim()) return;
    const newSlot: CourseScheduleItem = {
      id: `cs-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      course: trimmedName || initialCourseName || "未命名课程",
      weekday: slotWeekday,
      startTime: slotStart.trim(),
      endTime: slotEnd.trim(),
      ...(slotLocation.trim() ? { location: slotLocation.trim() } : {}),
    };
    setSlots((prev) =>
      [...prev, newSlot].sort(
        (a, b) => a.weekday - b.weekday || a.startTime.localeCompare(b.startTime)
      )
    );
    setSlotLocation("");
    setAddingSlot(false);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSave) return;
    setSaving(true);
    try {
      await onSave({
        originalName: mode === "edit" ? initialCourseName : null,
        name: trimmedName,
        icon,
        semester: semester.trim(),
        slots: slots.map((s) => ({ ...s, course: trimmedName })),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!onDelete || !initialCourseName || saving) return;
    setSaving(true);
    try {
      await onDelete(initialCourseName);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      onClick={onClose}
      data-visible={presence.visible ? "true" : "false"}
      className="ui-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-950/25 p-5"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        data-visible={presence.visible ? "true" : "false"}
        className="ui-sheet-dialog flex max-h-[86vh] w-full max-w-[540px] flex-col overflow-hidden rounded-[28px]"
      >
        {/* Header */}
        <div className="flex h-[58px] shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-6 select-none">
          <h2 className="text-[16.5px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
            {mode === "edit" ? "编辑课程" : "新建课程"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="m3-icon-btn h-8 w-8"
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {/* Live Identity Preview Banner */}
          <div
            style={{ backgroundColor: previewTonal.bg, color: previewTonal.ink }}
            className="flex items-center justify-between gap-3 rounded-[22px] px-4.5 py-3.5"
          >
            <div className="flex min-w-0 items-center gap-3.5">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[16px] bg-white/75 text-current shadow-[var(--shadow-xs)] dark:bg-black/25">
                <CourseIconGlyph iconKey={icon} className="h-6 w-6" strokeWidth={2} />
              </span>
              <div className="min-w-0">
                <div className="truncate text-[16px] font-bold tracking-[-0.02em]">
                  {trimmedName || "课程名称预览"}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11.5px] font-medium opacity-80">
                  <span>{semester.trim() || "未设学期"}</span>
                  {slots.length > 0 && (
                    <>
                      <span>·</span>
                      <span className="tabular-nums">{slots.length} 节排课</span>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* 1. Course Name */}
          <div className="space-y-1.5">
            <label
              htmlFor="course-name-input"
              className="block text-[12.5px] font-semibold text-[var(--ink-secondary)]"
            >
              课程名称
            </label>
            <input
              id="course-name-input"
              ref={nameInputRef}
              value={name}
              onChange={(e) => handleNameChange(e.target.value)}
              placeholder="例如：线性代数、数据结构、大学物理…"
              className="ui-input w-full"
            />
            {isDuplicate && (
              <p className="text-[12px] font-medium text-[var(--tone-danger-ink)]">
                该课程名称已存在，请换一个名称
              </p>
            )}
          </div>

          {/* 2. Course Icon Picker */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[12.5px] font-semibold text-[var(--ink-secondary)]">
                课程图标
              </span>
              <span className="text-[11.5px] text-[var(--ink-muted)]">
                {COURSE_ICON_OPTIONS.find((o) => o.key === icon)?.label ?? "自定义"}
              </span>
            </div>
            <div className="grid grid-cols-6 gap-2">
              {COURSE_ICON_OPTIONS.map((opt) => {
                const selected = icon === opt.key;
                const IconComp = opt.Icon;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    title={opt.label}
                    aria-label={opt.label}
                    onClick={() => {
                      setIcon(opt.key);
                      setIconManuallyPicked(true);
                    }}
                    className={`m3-press flex h-11 flex-col items-center justify-center rounded-[15px] cursor-pointer ${
                      selected
                        ? "bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)] ring-2 ring-[var(--accent)]"
                        : "bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:bg-[var(--surface-tonal)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    <IconComp className="h-[18px] w-[18px]" strokeWidth={2} />
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Course Semester */}
          <div className="space-y-2">
            <label
              htmlFor="course-semester-input"
              className="block text-[12.5px] font-semibold text-[var(--ink-secondary)]"
            >
              课程学期
            </label>
            <div className="flex flex-wrap gap-1.5">
              {semesterPresets.map((preset) => {
                const active = semester.trim() === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setSemester(active ? "" : preset)}
                    className={`m3-press h-8 rounded-full px-3 text-[12px] font-semibold cursor-pointer ${
                      active
                        ? "bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)]"
                        : "bg-[var(--surface-tonal)] text-[var(--ink-secondary)] hover:bg-[var(--surface-tonal-hover)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
            <input
              id="course-semester-input"
              value={semester}
              onChange={(e) => setSemester(e.target.value)}
              placeholder="或手动输入，如 2026-2027 第一学期"
              className="ui-input w-full !h-9.5 !text-[13px]"
            />
          </div>

          {/* 4. Timetable / Schedule Slots (Extensible Section) */}
          <div className="space-y-2.5 rounded-[20px] bg-[var(--surface-subtle)] p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-[var(--accent)]" strokeWidth={2} />
                <span className="text-[13px] font-semibold text-[var(--ink-primary)]">
                  课程表关联
                </span>
                <span className="rounded-full bg-[var(--surface-tonal)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--ink-muted)]">
                  选填 · 可扩展
                </span>
              </div>

              {!addingSlot && (
                <button
                  type="button"
                  onClick={() => setAddingSlot(true)}
                  className="m3-press inline-flex h-7 items-center gap-1 rounded-full bg-[var(--surface-card)] px-2.5 text-[11.5px] font-semibold text-[var(--accent-ink)] shadow-[var(--shadow-xs)] hover:bg-[var(--surface-primary-container)] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
                  <span>添加节次</span>
                </button>
              )}
            </div>

            {slots.length > 0 && (
              <div className="space-y-1.5">
                {slots.map((slot) => {
                  const dayLabel =
                    WEEKDAYS.find((d) => d.value === slot.weekday)?.label ?? "周一";
                  return (
                    <div
                      key={slot.id}
                      className="flex items-center justify-between gap-2 rounded-[14px] bg-[var(--surface-card)] px-3 py-2 text-[12.5px] shadow-[var(--shadow-xs)]"
                    >
                      <div className="flex min-w-0 flex-wrap items-center gap-2 text-[var(--ink-primary)]">
                        <span className="font-semibold">{dayLabel}</span>
                        <span className="tabular-nums inline-flex items-center gap-1 text-[var(--ink-secondary)]">
                          <Clock className="h-3 w-3 text-[var(--ink-faint)]" strokeWidth={2} />
                          {slot.startTime}–{slot.endTime}
                        </span>
                        {slot.location && (
                          <span className="inline-flex items-center gap-0.5 truncate text-[var(--ink-muted)]">
                            <MapPin className="h-3 w-3" strokeWidth={2} />
                            {slot.location}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setSlots((prev) => prev.filter((s) => s.id !== slot.id))
                        }
                        aria-label="移除该节次"
                        className="m3-icon-btn h-6.5 w-6.5 shrink-0 hover:bg-[var(--tone-danger-bg)] hover:text-[var(--tone-danger-ink)]"
                      >
                        <X className="h-3.5 w-3.5" strokeWidth={2} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {addingSlot && (
              <div className="space-y-2.5 rounded-[16px] bg-[var(--surface-card)] p-3 shadow-[var(--shadow-xs)]">
                <div className="grid grid-cols-7 gap-1">
                  {WEEKDAYS.map((d) => (
                    <button
                      key={d.value}
                      type="button"
                      onClick={() => setSlotWeekday(d.value)}
                      className={`m3-press h-7 rounded-full text-[11.5px] font-semibold cursor-pointer ${
                        slotWeekday === d.value
                          ? "bg-[var(--accent)] text-white dark:text-[#0b1830]"
                          : "bg-[var(--surface-tonal)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                      }`}
                    >
                      {d.short}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="time"
                    value={slotStart}
                    onChange={(e) => setSlotStart(e.target.value)}
                    aria-label="开始时间"
                    className="ui-input !h-9 !rounded-[12px] !text-[12.5px] tabular-nums"
                  />
                  <input
                    type="time"
                    value={slotEnd}
                    onChange={(e) => setSlotEnd(e.target.value)}
                    aria-label="结束时间"
                    className="ui-input !h-9 !rounded-[12px] !text-[12.5px] tabular-nums"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <input
                    value={slotLocation}
                    onChange={(e) => setSlotLocation(e.target.value)}
                    placeholder="教室或地点（选填）"
                    className="ui-input !h-9 flex-1 !rounded-[12px] !text-[12.5px]"
                  />
                  <button
                    type="button"
                    onClick={handleAddSlot}
                    className="btn-primary !h-9 !px-3.5 !text-[12px]"
                  >
                    确认
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddingSlot(false)}
                    className="btn-secondary !h-9 !px-3 !text-[12px]"
                  >
                    取消
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-center gap-1.5 text-[11.5px] text-[var(--ink-muted)]">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" strokeWidth={2} />
              <span>已与日程日历实时联动，后续支持课表插件自动导入与排课扩展</span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-[var(--border-subtle)] px-6 py-4">
          <div>
            {mode === "edit" && onDelete && initialCourseName && (
              confirmDelete ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="btn-secondary btn-sm"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleDelete()}
                    className="m3-press h-8.5 rounded-full bg-[var(--tone-danger-bg)] px-3.5 text-[12.5px] font-semibold text-[var(--tone-danger-ink)] cursor-pointer"
                  >
                    确认删除
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="btn-secondary btn-sm text-[var(--tone-danger-ink)]"
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={2} />
                  <span>删除课程</span>
                </button>
              )
            )}
          </div>

          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className="btn-secondary btn-sm">
              取消
            </button>
            <button
              type="submit"
              disabled={!canSave}
              className="btn-primary btn-sm"
            >
              {saving ? "保存中…" : mode === "edit" ? "保存更改" : "创建课程"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
