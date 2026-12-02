import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Bell,
  BookOpen,
  CalendarPlus,
  Check,
  Clock,
  Copy,
  ExternalLink,
  MapPin,
  Play,
  Trash2,
  X,
} from "lucide-react";
import type { EventKind, EventTag, TaskItem } from "../../../shared/types";
import { isHomeworkTask } from "../../../shared/courseFilter";
import {
  getEventLifecycle,
  isTaskMarkedInProgress,
  resolveEventKind,
} from "../../../shared/eventModel";
import { combineDueDatetime, splitDueDatetime } from "../lib/datetime";
import { extractOpenableUrl } from "../lib/overview";
import { getCourseTone, getTagTone, getTagToneByColor } from "../lib/palette";
import { usePresence, useStickyValue } from "../lib/usePresence";
import {
  addMinutesToParts,
  formatPartsTime,
  parseDateTimeParts,
} from "../lib/wheelTime";
import { DateTimePicker } from "./DateTimePicker";
import { M3TimePicker } from "./IosWheelPicker";
import { SelectPopover, type SelectOption } from "./SelectPopover";

interface TaskInspectorProps {
  task: TaskItem | null;
  courses: string[];
  eventTags: EventTag[];
  defaultRemindMinutes?: number[];
  onClose: () => void;
  onDeleteTask: (task: TaskItem) => void;
  onToast: (msg: string, tone?: "success" | "warn" | "error") => void;
}

const REMIND_PRESETS = [
  { minutes: 1440, label: "提前 24h" },
  { minutes: 120, label: "提前 2h" },
  { minutes: 30, label: "提前 30m" },
];

export const TaskInspector: React.FC<TaskInspectorProps> = ({
  task,
  courses,
  eventTags,
  defaultRemindMinutes = [1440, 120, 30],
  onClose,
  onDeleteTask,
  onToast,
}) => {
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<EventKind>("task");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [courseOrOrg, setCourseOrOrg] = useState("");
  const [suggestedDraft, setSuggestedDraft] = useState("");
  const [dueDatetime, setDueDatetime] = useState<string | null>(null);
  const [endTime, setEndTime] = useState("");
  const [endWheelOpen, setEndWheelOpen] = useState(false);
  const [locationOrLink, setLocationOrLink] = useState("");
  const [remindMinutes, setRemindMinutes] = useState<number[]>(defaultRemindMinutes);
  const [saving, setSaving] = useState(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!task) return;
    setTitle(task.title);
    setKind(resolveEventKind(task));
    setSelectedTags(Array.isArray(task.tags) ? task.tags : []);
    setCourseOrOrg(task.courseOrOrg ?? "");
    setSuggestedDraft(task.suggestedCourse ?? "");
    setDueDatetime(task.dueDatetime);
    setEndTime(splitDueDatetime(task.endDatetime ?? null).time);
    setEndWheelOpen(false);
    setLocationOrLink(task.locationOrLink ?? "");
    setRemindMinutes(
      task.remindBeforeMinutes !== undefined
        ? [...task.remindBeforeMinutes]
        : [...defaultRemindMinutes]
    );
  }, [task, defaultRemindMinutes]);

  useEffect(() => {
    if (!task) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [task]);

  const presence = usePresence(Boolean(task), 300);
  const activeTask = useStickyValue(task, presence.mounted);

  const courseSelectOptions = useMemo<SelectOption[]>(() => {
    const set = new Set<string>(courses);
    if (activeTask?.courseOrOrg) set.add(activeTask.courseOrOrg);
    const list: SelectOption[] = [{ value: "", label: "未分类" }];
    for (const c of set) {
      list.push({
        value: c,
        label: c,
        dotColor: getCourseTone(c, courses).ink,
      });
    }
    return list;
  }, [courses, activeTask]);

  if (!presence.mounted || !activeTask) return null;

  const isCompleted = activeTask.status === "completed";
  const isReview = activeTask.status === "needs_review";
  const resolvedOriginalKind = resolveEventKind(activeTask);
  const lifecycle = getEventLifecycle({ ...activeTask, kind }, Date.now());
  const inProgress = isTaskMarkedInProgress(activeTask);
  const openableUrl = extractOpenableUrl(locationOrLink);

  const originalTags = Array.isArray(activeTask.tags) ? activeTask.tags : [];
  const tagsChanged =
    selectedTags.length !== originalTags.length ||
    selectedTags.some((t, i) => t !== originalTags[i]);

  const originalEndTime = splitDueDatetime(activeTask.endDatetime ?? null).time;
  const originalReminds =
    activeTask.remindBeforeMinutes !== undefined
      ? activeTask.remindBeforeMinutes
      : defaultRemindMinutes;
  const remindsChanged =
    remindMinutes.length !== originalReminds.length ||
    remindMinutes.some((m, i) => m !== originalReminds[i]);

  const isDirty =
    title.trim() !== activeTask.title ||
    kind !== resolvedOriginalKind ||
    tagsChanged ||
    (courseOrOrg.trim() || null) !== activeTask.courseOrOrg ||
    dueDatetime !== activeTask.dueDatetime ||
    endTime !== originalEndTime ||
    remindsChanged ||
    (locationOrLink.trim() || null) !== activeTask.locationOrLink;

  function toggleTag(tagName: string) {
    setSelectedTags((prev) =>
      prev.includes(tagName) ? prev.filter((t) => t !== tagName) : [...prev, tagName]
    );
  }

  function toggleRemind(minutes: number) {
    setRemindMinutes((prev) =>
      prev.includes(minutes)
        ? prev.filter((m) => m !== minutes)
        : [...prev, minutes].sort((a, b) => b - a)
    );
  }

  async function handleSave(approveReview = false) {
    if (!task) return;
    setSaving(true);
    try {
      const { date } = splitDueDatetime(dueDatetime);
      const nextEnd =
        endTime && date ? combineDueDatetime(date, endTime) : null;
      const nextStart = nextEnd && dueDatetime ? dueDatetime : null;

      const hw = isHomeworkTask({
        kind,
        intent: kind === "event" ? "event" : task.intent,
        tags: selectedTags,
        title: title.trim() || task.title,
        startDatetime: nextStart,
        endDatetime: nextEnd,
      });

      await window.baydesk.updateTask(task.id, {
        title: title.trim() || task.title,
        kind,
        intent: kind === "event" ? "event" : task.intent === "event" ? "ddl" : task.intent,
        tags: selectedTags,
        courseOrOrg: hw ? courseOrOrg.trim() || null : null,
        suggestedCourse: hw && !courseOrOrg.trim() ? task.suggestedCourse ?? null : null,
        dueDatetime,
        startDatetime: nextStart,
        endDatetime: nextEnd,
        locationOrLink: locationOrLink.trim() || null,
        remindBeforeMinutes: remindMinutes,
        status: approveReview ? "active" : task.status,
        missingFields: dueDatetime ? [] : task.missingFields,
        validationWarnings: approveReview ? [] : task.validationWarnings,
      });
      onToast(approveReview ? "已确认并加入看板" : "已保存修改", "success");
      if (approveReview) onClose();
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmSuggestedCourse() {
    if (!task) return;
    const clean = suggestedDraft.trim();
    if (!clean) return;
    if (!courses.includes(clean)) {
      await window.baydesk.updateCourses([...courses, clean]);
    }
    await window.baydesk.updateTask(task.id, {
      courseOrOrg: clean,
      suggestedCourse: null,
    });
    setCourseOrOrg(clean);
    onToast(`已添加课程「${clean}」并绑定到作业`, "success");
  }

  async function handleToggleComplete() {
    if (!task || kind === "event") return;
    const nextStatus = isCompleted ? "active" : "completed";
    await window.baydesk.updateTask(task.id, {
      status: nextStatus,
      meta: { ...(task.meta ?? {}), inProgress: false },
    });
    onToast(nextStatus === "completed" ? "已标为完成" : "已恢复待办", "success");
  }

  async function handleToggleInProgress() {
    if (!task || kind === "event" || isCompleted) return;
    const next = !inProgress;
    await window.baydesk.updateTask(task.id, {
      meta: { ...(task.meta ?? {}), inProgress: next },
    });
    onToast(next ? "已移入「正在进行」" : "已移回「今日待做」", "success");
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

  function handleDelete() {
    if (!task) return;
    const deleted = task;
    onClose();
    onDeleteTask(deleted);
  }

  return (
    <div
      className={`fixed inset-0 z-40 flex justify-end p-3 ${
        presence.visible ? "" : "pointer-events-none"
      }`}
    >
      <div
        onClick={onClose}
        data-visible={presence.visible ? "true" : "false"}
        className="ui-backdrop fixed inset-0 bg-slate-950/18"
      />

      <aside
        data-visible={presence.visible ? "true" : "false"}
        className="ui-sheet-drawer relative z-10 flex h-full w-[424px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-[28px]"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-6 py-4">
          <div className="flex flex-wrap items-center gap-2">
            {!isReview && kind === "task" && (
              <>
                <button
                  type="button"
                  onClick={handleToggleComplete}
                  className={`m3-press inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-semibold transition-colors cursor-pointer ${
                    isCompleted
                      ? "bg-[var(--tone-success-bg)] text-[var(--tone-success-ink)]"
                      : "bg-[var(--surface-tonal)] text-[var(--ink-secondary)] hover:bg-[var(--surface-tonal-hover)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  <Check className="h-3.5 w-3.5" strokeWidth={2.4} />
                  <span>{isCompleted ? "已完成" : "标为完成"}</span>
                </button>
                {!isCompleted && (
                  <button
                    type="button"
                    onClick={handleToggleInProgress}
                    className={`m3-press inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-semibold transition-colors cursor-pointer ${
                      inProgress
                        ? "bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)]"
                        : "bg-[var(--surface-tonal)] text-[var(--ink-secondary)] hover:bg-[var(--surface-tonal-hover)]"
                    }`}
                  >
                    <Play className="h-3 w-3 fill-current" />
                    <span>{inProgress ? "进行中" : "开始做"}</span>
                  </button>
                )}
              </>
            )}
            {!isReview && kind === "event" && (
              <span
                className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-semibold ${
                  lifecycle.stage === "ongoing"
                    ? "bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)]"
                    : lifecycle.stage === "ended"
                      ? "bg-[var(--surface-tonal)] text-[var(--ink-muted)]"
                      : "bg-[var(--surface-tonal)] text-[var(--ink-secondary)]"
                }`}
              >
                <Clock className="h-3.5 w-3.5" strokeWidth={2} />
                <span>
                  {lifecycle.stage === "ongoing"
                    ? `进行中 · ${lifecycle.timeLabel}`
                    : lifecycle.stage === "ended"
                      ? "已结束"
                      : `日程 · ${lifecycle.timeLabel}`}
                </span>
              </span>
            )}
            {isReview ? (
              <span className="inline-flex h-8 items-center rounded-full bg-[var(--tone-amber-bg)] px-3 text-[12.5px] font-semibold text-[var(--tone-amber-ink)]">
                待确认
              </span>
            ) : (
              selectedTags.map((tagName) => {
                const tagTone = getTagTone(tagName, eventTags);
                return (
                  <span
                    key={tagName}
                    className="inline-flex h-7.5 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold"
                    style={{ backgroundColor: tagTone.bg, color: tagTone.ink }}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: tagTone.ink }}
                    />
                    <span>{tagName}</span>
                  </span>
                );
              })
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="关闭详情"
            className="m3-icon-btn h-8 w-8 shrink-0"
          >
            <X className="h-4.5 w-4.5" strokeWidth={2} />
          </button>
        </div>

        {/* Scrollable Fields */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {activeTask.validationWarnings.length > 0 && (
            <div className="space-y-1.5">
              {activeTask.validationWarnings.map((w, idx) => (
                <div
                  key={idx}
                  className="flex items-start gap-2 rounded-[16px] bg-[var(--tone-amber-bg)] px-3.5 py-2.5 text-[12.5px] leading-snug text-[var(--tone-amber-ink)]"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-[12px] font-semibold text-[var(--ink-muted)]">
              标题
            </label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="ui-input w-full !h-11 !text-[15px] font-semibold"
            />
          </div>

          <div>
            <label className="mb-2 block text-[12px] font-semibold text-[var(--ink-muted)]">
              事件类型
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setKind("task");
                  setSelectedTags((prev) =>
                    prev.filter((name) =>
                      /作业|实验|ddl|行政|问卷/i.test(name)
                    )
                  );
                }}
                className={`m3-press flex h-10 items-center justify-center rounded-full px-3.5 text-center transition-colors cursor-pointer ${
                  kind === "task"
                    ? "m3-chip-pop bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)] ring-1.5 ring-[var(--accent)]/40"
                    : "bg-[var(--surface-tonal)] text-[var(--ink-secondary)] hover:bg-[var(--surface-tonal-hover)]"
                }`}
              >
                <div className="text-[13px] font-semibold">任务</div>
              </button>
              <button
                type="button"
                onClick={() => {
                  setKind("event");
                  setCourseOrOrg("");
                  setSelectedTags((prev) =>
                    prev.filter((name) =>
                      !/作业|实验|ddl|行政|问卷/i.test(name)
                    )
                  );
                }}
                className={`m3-press flex h-10 items-center justify-center rounded-full px-3.5 text-center transition-colors cursor-pointer ${
                  kind === "event"
                    ? "m3-chip-pop bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)] ring-1.5 ring-[var(--accent)]/40"
                    : "bg-[var(--surface-tonal)] text-[var(--ink-secondary)] hover:bg-[var(--surface-tonal-hover)]"
                }`}
              >
                <div className="text-[13px] font-semibold">日程</div>
              </button>
            </div>
          </div>

          {(() => {
            const visibleTags = eventTags.filter((tag) => {
              const isTaskTag = /作业|实验|ddl|行政|问卷/i.test(tag.name);
              return kind === "task" ? isTaskTag : !isTaskTag;
            });
            if (visibleTags.length === 0) return null;
            return (
              <div>
                <label className="mb-2 block text-[12px] font-semibold text-[var(--ink-muted)]">
                  标签
                </label>
                <div key={kind} className="ui-tab-enter flex flex-wrap gap-1.5">
                  {visibleTags.map((tag) => {
                    const active = selectedTags.includes(tag.name);
                    const tone = getTagToneByColor(tag.color);
                    return (
                      <button
                        key={tag.id}
                        type="button"
                        onClick={() => toggleTag(tag.name)}
                        className={`m3-press inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] transition-all cursor-pointer ${
                          active
                            ? "m3-chip-pop font-semibold"
                            : "bg-[var(--surface-tonal)] font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-tonal-hover)] hover:text-[var(--ink-primary)]"
                        }`}
                        style={
                          active ? { backgroundColor: tone.bg, color: tone.ink } : undefined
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
            );
          })()}

          {(() => {
            const hw = isHomeworkTask({
              kind,
              intent: kind === "event" ? "event" : activeTask.intent,
              tags: selectedTags,
              title,
              startDatetime: activeTask.startDatetime,
              endDatetime: activeTask.endDatetime,
            });
            if (!hw) {
              return null;
            }
            return (
              <div className="space-y-2">
                <label className="block text-[12px] font-semibold text-[var(--ink-muted)]">
                  所属课程
                </label>
                {!courseOrOrg && (activeTask.suggestedCourse || courses.length === 0) && (
                  <div className="space-y-2.5 rounded-[18px] bg-[var(--surface-secondary-container)] p-3.5 text-[var(--surface-secondary-on-container)]">
                    <div className="flex items-center gap-2 text-[12px] font-semibold">
                      <BookOpen className="h-4 w-4 shrink-0 text-[var(--accent)]" strokeWidth={2} />
                      <span>
                        {activeTask.suggestedCourse ? "未配置该课程" : "未绑定课程"}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        value={suggestedDraft}
                        onChange={(e) => setSuggestedDraft(e.target.value)}
                        placeholder="输入课程名称"
                        className="h-8.5 min-w-0 flex-1 rounded-full bg-[var(--surface-card)] px-3.5 text-[12.5px] text-[var(--ink-primary)] focus:ring-2 focus:ring-[var(--accent)] focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={!suggestedDraft.trim()}
                        onClick={() => void handleConfirmSuggestedCourse()}
                        className="btn-primary m3-press !h-8.5 shrink-0 !px-3.5 !text-[12px]"
                      >
                        添加并绑定
                      </button>
                    </div>
                  </div>
                )}
                {courses.length > 0 && (
                  <SelectPopover
                    ariaLabel="选择所属课程"
                    value={courseOrOrg}
                    options={courseSelectOptions}
                    onChange={setCourseOrOrg}
                  />
                )}
              </div>
            );
          })()}

          <div className="space-y-2.5">
            <label className="block text-[12px] font-semibold text-[var(--ink-muted)]">
              截止 / 开始时间
            </label>
            <DateTimePicker
              value={dueDatetime}
              onChange={setDueDatetime}
              allowClear
            />
            {dueDatetime && (() => {
              const fallbackEnd = addMinutesToParts(parseDateTimeParts(dueDatetime), 60);
              const parsedEndParts = endTime
                ? {
                    hour: Number(endTime.split(":")[0]) || 0,
                    minute: Number(endTime.split(":")[1]) || 0,
                  }
                : { hour: fallbackEnd.hour, minute: fallbackEnd.minute };

              return (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center gap-2 text-[12.5px] text-[var(--ink-muted)]">
                    <span className="font-medium">结束时间</span>
                    <button
                      type="button"
                      onClick={() => {
                        if (!endTime) {
                          setEndTime(formatPartsTime(parsedEndParts));
                        }
                        setEndWheelOpen((v) => !v);
                      }}
                      className={`m3-press tabular-nums flex h-8.5 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-semibold cursor-pointer ${
                        endWheelOpen
                          ? "bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)] ring-2 ring-[var(--accent)]"
                          : "bg-[var(--surface-tonal)] text-[var(--ink-primary)] hover:bg-[var(--surface-tonal-hover)]"
                      }`}
                    >
                      <Clock className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={2} />
                      <span>{endTime || "设置"}</span>
                    </button>
                    {endTime && (
                      <button
                        type="button"
                        onClick={() => {
                          setEndTime("");
                          setEndWheelOpen(false);
                        }}
                        className="text-[12px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                      >
                        清除
                      </button>
                    )}
                  </div>
                  {endWheelOpen && (
                    <M3TimePicker
                      value={parsedEndParts}
                      onChange={(next) => setEndTime(formatPartsTime(next))}
                    />
                  )}
                </div>
              );
            })()}
          </div>

          <div>
            <label className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold text-[var(--ink-muted)]">
              <Bell className="h-3.5 w-3.5" strokeWidth={1.9} />
              <span>系统提醒</span>
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              {REMIND_PRESETS.map((opt) => {
                const active = remindMinutes.includes(opt.minutes);
                return (
                  <button
                    key={opt.minutes}
                    type="button"
                    onClick={() => toggleRemind(opt.minutes)}
                    className={`m3-press h-8 rounded-full px-3 text-[12px] font-semibold transition-colors cursor-pointer ${
                      active
                        ? "bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)]"
                        : "bg-[var(--surface-tonal)] text-[var(--ink-muted)] hover:bg-[var(--surface-tonal-hover)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
              {remindMinutes.length === 0 && (
                <span className="text-[12px] text-[var(--ink-faint)]">不提醒</span>
              )}
            </div>
          </div>

          <div>
            <label className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold text-[var(--ink-muted)]">
              <MapPin className="h-3.5 w-3.5" strokeWidth={1.9} />
              <span>地点或链接</span>
            </label>
            <div className="flex items-center gap-2">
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
                  className="m3-press flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--surface-tonal)] text-[var(--ink-secondary)] hover:bg-[var(--surface-tonal-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  <Copy className="h-4 w-4" strokeWidth={1.9} />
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
                  className="m3-press flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)] hover:brightness-95 cursor-pointer"
                >
                  <ExternalLink className="h-4 w-4" strokeWidth={1.9} />
                </button>
              )}
            </div>
          </div>

          {activeTask.rawSourceText && (
            <div>
              <div className="mb-2 text-[12px] font-semibold text-[var(--ink-muted)]">
                原始通知
              </div>
              <div className="rounded-[18px] bg-[var(--surface-subtle)] p-4 text-[13px] leading-relaxed text-[var(--ink-secondary)] whitespace-pre-wrap">
                {activeTask.rawSourceText}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-6 py-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDelete}
              aria-label="删除"
              title="删除（支持撤销）"
              className="m3-press flex h-9 w-9 items-center justify-center rounded-full text-[var(--ink-muted)] transition-colors hover:bg-[var(--tone-danger-bg)] hover:text-[var(--tone-danger-ink)] cursor-pointer"
            >
              <Trash2 className="h-4 w-4" strokeWidth={1.9} />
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
