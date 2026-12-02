import React, { useEffect, useMemo, useRef, useState } from "react";
import { Bell, Calendar, Clock, MapPin, Plus } from "lucide-react";
import type { EventKind, EventTag, NoticeIntent } from "../../../shared/types";
import { getQuickPresets } from "../lib/datetime";
import { getTagToneByColor, getTonalSurface } from "../lib/palette";
import {
  addMinutesToParts,
  compareDateTimeParts,
  formatDatePillLabel,
  formatPartsTime,
  formatPartsToString,
  getDefaultDeadlineParts,
  getDefaultRangeParts,
  parseDateTimeParts,
  type DateTimeParts,
} from "../lib/wheelTime";
import { IosDateWheel, IosTimeWheel } from "./IosWheelPicker";
import { SelectPopover, type SelectOption } from "./SelectPopover";

interface ManualTaskFormProps {
  courses: string[];
  eventTags: EventTag[];
  initialDate?: string | null;
  defaultRemindMinutes?: number[];
  onCreated: (title: string) => void;
}

const REMIND_OPTIONS = [
  { minutes: 1440, label: "提前 24h" },
  { minutes: 120, label: "提前 2h" },
  { minutes: 30, label: "提前 30m" },
];

const FALLBACK_CATEGORIES: EventTag[] = [
  { id: "cat-hw", name: "作业", examples: "", color: "blue" },
  { id: "cat-course", name: "课程", examples: "", color: "emerald" },
  { id: "cat-lecture", name: "讲座", examples: "", color: "purple" },
  { id: "cat-activity", name: "活动", examples: "", color: "cyan" },
  { id: "cat-admin", name: "行政", examples: "", color: "slate" },
];

const DURATION_PRESETS = [
  { label: "+1h", minutes: 60 },
  { label: "+1.5h", minutes: 90 },
  { label: "+2h", minutes: 120 },
];

type ActiveWheelSlot =
  | "due-date"
  | "due-time"
  | "start-date"
  | "start-time"
  | "end-date"
  | "end-time"
  | null;

interface CategorySchema {
  kind: EventKind;
  intent: NoticeIntent;
  timeMode: "deadline" | "range";
  showCourse: boolean;
  defaultDurationMinutes: number;
  locationPlaceholder: string;
}

function getCategorySchema(categoryName: string): CategorySchema {
  const name = categoryName.trim();
  if (
    name === "作业" ||
    name.includes("作业") ||
    name === "实验" ||
    name.includes("实验") ||
    name.toUpperCase().includes("DDL")
  ) {
    return {
      kind: "task",
      intent: "ddl",
      timeMode: "deadline",
      showCourse: true,
      defaultDurationMinutes: 60,
      locationPlaceholder: "提交链接或地点",
    };
  }
  if (name === "行政" || name.includes("行政") || name.includes("问卷")) {
    return {
      kind: "task",
      intent: "admin",
      timeMode: "deadline",
      showCourse: false,
      defaultDurationMinutes: 60,
      locationPlaceholder: "填报链接或地点",
    };
  }
  if (name === "课程" || name.includes("课程")) {
    return {
      kind: "event",
      intent: "event",
      timeMode: "range",
      showCourse: false,
      defaultDurationMinutes: 90,
      locationPlaceholder: "教室或地点",
    };
  }
  return {
    kind: "event",
    intent: "event",
    timeMode: "range",
    showCourse: false,
    defaultDurationMinutes: 120,
    locationPlaceholder: "地点或链接",
  };
}

export const ManualTaskForm: React.FC<ManualTaskFormProps> = ({
  courses,
  eventTags,
  initialDate,
  defaultRemindMinutes = [1440, 120, 30],
  onCreated,
}) => {
  const categories = useMemo(
    () => (eventTags.length > 0 ? eventTags : FALLBACK_CATEGORIES),
    [eventTags]
  );

  const defaultCategory = useMemo(() => {
    const hw = categories.find((c) => c.name === "作业");
    return hw?.name ?? categories[0]?.name ?? "作业";
  }, [categories]);

  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<EventKind>("task");
  const [category, setCategory] = useState<string>(defaultCategory);
  const [courseOrOrg, setCourseOrOrg] = useState<string>("");
  const [newCourseDraft, setNewCourseDraft] = useState("");
  const [dueParts, setDueParts] = useState<DateTimeParts>(() =>
    getDefaultDeadlineParts(initialDate)
  );
  const [startParts, setStartParts] = useState<DateTimeParts>(
    () => getDefaultRangeParts(initialDate, 60).start
  );
  const [endParts, setEndParts] = useState<DateTimeParts>(
    () => getDefaultRangeParts(initialDate, 60).end
  );
  const [activeWheel, setActiveWheel] = useState<ActiveWheelSlot>(null);
  const [locationOrLink, setLocationOrLink] = useState("");
  const [remindMinutes, setRemindMinutes] = useState<number[]>(defaultRemindMinutes);
  const [saving, setSaving] = useState(false);

  const titleRef = useRef<HTMLInputElement>(null);
  const presets = useMemo(() => getQuickPresets(), []);
  const categorySchema = useMemo(() => getCategorySchema(category), [category]);
  const schema = useMemo<CategorySchema>(
    () => ({
      ...categorySchema,
      kind,
      intent: kind === "event" ? "event" : categorySchema.intent === "admin" ? "admin" : "ddl",
      timeMode: kind === "event" ? "range" : "deadline",
      showCourse: kind === "task" && categorySchema.showCourse,
    }),
    [categorySchema, kind]
  );

  useEffect(() => {
    const now = new Date();
    setDueParts(getDefaultDeadlineParts(initialDate, now));
    const range = getDefaultRangeParts(initialDate, 60, now);
    setStartParts(range.start);
    setEndParts(range.end);
    setActiveWheel(null);
    const timer = setTimeout(() => titleRef.current?.focus(), 40);
    return () => clearTimeout(timer);
  }, [initialDate]);

  const courseOptions = useMemo<SelectOption[]>(() => {
    const list: SelectOption[] = [{ value: "", label: "不关联课程" }];
    for (let i = 0; i < courses.length; i++) {
      const c = courses[i];
      list.push({
        value: c,
        label: c,
        dotColor: getTonalSurface(c, courses, i).bar,
      });
    }
    return list;
  }, [courses]);

  function handleSelectCategory(nextCat: string) {
    const prevTimeMode = schema.timeMode;
    const nextSchema = getCategorySchema(nextCat);
    setCategory(nextCat);
    setKind(nextSchema.kind);
    setActiveWheel(null);

    if (!nextSchema.showCourse) {
      setCourseOrOrg("");
    }
    if (prevTimeMode === "deadline" && nextSchema.timeMode === "range") {
      const nextEnd = addMinutesToParts(startParts, nextSchema.defaultDurationMinutes);
      setEndParts(nextEnd);
    }
  }

  function handleSelectKind(nextKind: EventKind) {
    setKind(nextKind);
    setActiveWheel(null);
    if (nextKind === "event") {
      setCourseOrOrg("");
      if (categorySchema.kind === "task") {
        const lecture = categories.find((c) => c.name === "讲座" || c.name === "课程");
        if (lecture) setCategory(lecture.name);
      }
      setEndParts(addMinutesToParts(startParts, 90));
    } else if (categorySchema.kind === "event") {
      const hw = categories.find((c) => c.name === "作业");
      if (hw) setCategory(hw.name);
    }
  }

  async function handleQuickAddCourse() {
    const clean = newCourseDraft.trim();
    if (!clean) return;
    if (!courses.includes(clean)) {
      await window.baydesk.updateCourses([...courses, clean]);
    }
    setCourseOrOrg(clean);
    setNewCourseDraft("");
  }

  function updateStartParts(nextStart: DateTimeParts) {
    const prevDurationMs = Math.max(
      30 * 60_000,
      compareDateTimeParts(endParts, startParts)
    );
    const prevDurationMins = Math.round(prevDurationMs / 60_000);
    setStartParts(nextStart);
    if (compareDateTimeParts(endParts, nextStart) <= 0) {
      setEndParts(addMinutesToParts(nextStart, prevDurationMins));
    }
  }

  function updateEndParts(nextEnd: DateTimeParts) {
    if (compareDateTimeParts(nextEnd, startParts) <= 0) {
      setEndParts(addMinutesToParts(startParts, 30));
      return;
    }
    setEndParts(nextEnd);
  }

  function toggleRemind(minutes: number) {
    setRemindMinutes((prev) =>
      prev.includes(minutes)
        ? prev.filter((m) => m !== minutes)
        : [...prev, minutes].sort((a, b) => b - a)
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle || saving) return;

    setSaving(true);
    try {
      const isDeadline = schema.timeMode === "deadline";
      const dueDatetime = isDeadline
        ? formatPartsToString(dueParts)
        : formatPartsToString(startParts);
      const startDatetime = isDeadline ? null : formatPartsToString(startParts);
      const endDatetime = isDeadline ? null : formatPartsToString(endParts);

      await window.baydesk.createTask({
        title: cleanTitle,
        kind: schema.kind,
        intent: schema.intent,
        tags: category ? [category] : [],
        courseOrOrg: schema.showCourse && courseOrOrg ? courseOrOrg : null,
        dueDatetime,
        startDatetime,
        endDatetime,
        locationOrLink: locationOrLink.trim() || null,
        remindBeforeMinutes: remindMinutes,
      });
      setTitle("");
      setLocationOrLink("");
      setActiveWheel(null);
      onCreated(cleanTitle);
    } finally {
      setSaving(false);
    }
  }

  const dueStr = formatPartsToString(dueParts);

  return (
    <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
      {/* Clean Title Input */}
      <input
        ref={titleRef}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="标题"
        className="ui-input w-full !h-10 !rounded-[14px] !px-3.5 !text-[14px] font-[540]"
      />

      {/* Primary Event Type Toggle: Task vs Schedule Event */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => handleSelectKind("task")}
          className={`apple-press flex flex-col items-start rounded-[14px] border px-3 py-2 text-left transition-all cursor-pointer ${
            kind === "task"
              ? "border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent-ink)]"
              : "border-transparent bg-[var(--surface-tonal)] text-[var(--ink-secondary)] hover:bg-[var(--surface-tonal-hover)]"
          }`}
        >
          <span className="text-[12.5px] font-semibold">任务</span>
          <span className="text-[10.5px] opacity-75">有截止时间，可提前完成（作业、问卷）</span>
        </button>
        <button
          type="button"
          onClick={() => handleSelectKind("event")}
          className={`apple-press flex flex-col items-start rounded-[14px] border px-3 py-2 text-left transition-all cursor-pointer ${
            kind === "event"
              ? "border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent-ink)]"
              : "border-transparent bg-[var(--surface-tonal)] text-[var(--ink-secondary)] hover:bg-[var(--surface-tonal-hover)]"
          }`}
        >
          <span className="text-[12.5px] font-semibold">日程</span>
          <span className="text-[10.5px] opacity-75">到点进行，过时间自动结束（讲座、课程）</span>
        </button>
      </div>

      {/* Direct Fixed Category Pills */}
      <div className="flex flex-wrap items-center gap-1.5">
        {categories.map((cat) => {
          const active = category === cat.name;
          const tone = getTagToneByColor(cat.color);
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => handleSelectCategory(cat.name)}
              style={active ? { backgroundColor: tone.bg, color: tone.ink } : undefined}
              className={`apple-press inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] transition-colors cursor-pointer ${
                active
                  ? "font-semibold ring-1 ring-current/15"
                  : "bg-[var(--surface-tonal)] font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-tonal-hover)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: active ? tone.ink : "var(--ink-faint)" }}
              />
              <span>{cat.name}</span>
            </button>
          );
        })}
      </div>

      {/* Course Selector (Only bound to homework tasks) */}
      {schema.showCourse && (
        <div className="space-y-1.5">
          <div className="text-[11.5px] font-medium text-[var(--ink-muted)]">
            所属课程（仅作业绑定课程）
          </div>
          {courses.length === 0 ? (
            <div className="flex items-center gap-2 rounded-[12px] bg-[var(--surface-tonal)] p-2">
              <input
                value={newCourseDraft}
                onChange={(e) => setNewCourseDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void handleQuickAddCourse();
                  }
                }}
                placeholder="尚未设置课程，可输入课程名快速添加（可选）"
                className="min-w-0 flex-1 bg-transparent px-1.5 text-[12px] text-[var(--ink-primary)] placeholder:text-[var(--ink-faint)] focus:outline-none"
              />
              <button
                type="button"
                disabled={!newCourseDraft.trim()}
                onClick={() => void handleQuickAddCourse()}
                className="apple-press h-7 shrink-0 rounded-full bg-[var(--accent)] px-3 text-[11.5px] font-semibold text-white disabled:opacity-35 cursor-pointer"
              >
                添加并绑定
              </button>
            </div>
          ) : courses.length <= 6 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCourseOrOrg("")}
                className={`apple-press h-7.5 rounded-full px-3 text-[12px] transition-colors cursor-pointer ${
                  courseOrOrg === ""
                    ? "bg-[var(--surface-primary-container)] font-semibold text-[var(--surface-primary-on-container)]"
                    : "bg-[var(--surface-tonal)] font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-tonal-hover)]"
                }`}
              >
                不关联
              </button>
              {courses.map((course, idx) => {
                const active = courseOrOrg === course;
                const tonal = getTonalSurface(course, courses, idx);
                return (
                  <button
                    key={course}
                    type="button"
                    onClick={() => setCourseOrOrg(active ? "" : course)}
                    style={
                      active
                        ? { backgroundColor: tonal.bg, color: tonal.ink }
                        : undefined
                    }
                    className={`apple-press inline-flex h-7.5 items-center gap-1.5 rounded-full px-3 text-[12px] transition-colors cursor-pointer ${
                      active
                        ? "font-semibold"
                        : "bg-[var(--surface-tonal)] font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-tonal-hover)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: tonal.bar }}
                    />
                    <span className="max-w-[140px] truncate">{course}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <SelectPopover
              ariaLabel="选择所属课程"
              value={courseOrOrg}
              options={courseOptions}
              onChange={setCourseOrOrg}
            />
          )}
        </div>
      )}

      {/* iOS Wheel Date & Time Block */}
      <div className="space-y-2.5 rounded-[18px] bg-[var(--surface-tonal)]/55 p-3">
        {schema.timeMode === "deadline" ? (
          <>
            <div className="flex items-center gap-2">
              <span className="w-9 shrink-0 text-[12px] font-medium text-[var(--ink-muted)]">
                截止
              </span>
              <button
                type="button"
                onClick={() =>
                  setActiveWheel((cur) => (cur === "due-date" ? null : "due-date"))
                }
                className={`apple-press tabular-nums flex h-9 min-w-0 flex-1 items-center gap-2 rounded-[12px] border px-3 text-[13px] font-[540] transition-all cursor-pointer ${
                  activeWheel === "due-date"
                    ? "border-[var(--accent)] bg-[var(--surface-card)] text-[var(--accent-ink)] ring-2 ring-[var(--accent-soft-strong)]"
                    : "border-transparent bg-[var(--surface-card)] text-[var(--ink-primary)] shadow-[var(--shadow-xs)] hover:bg-[var(--surface-subtle)]"
                }`}
              >
                <Calendar className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" strokeWidth={2} />
                <span className="truncate">{formatDatePillLabel(dueParts)}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setActiveWheel((cur) => (cur === "due-time" ? null : "due-time"))
                }
                className={`apple-press tabular-nums flex h-9 w-[96px] shrink-0 items-center justify-center gap-1.5 rounded-[12px] border px-2.5 text-[13px] font-[560] transition-all cursor-pointer ${
                  activeWheel === "due-time"
                    ? "border-[var(--accent)] bg-[var(--surface-card)] text-[var(--accent-ink)] ring-2 ring-[var(--accent-soft-strong)]"
                    : "border-transparent bg-[var(--surface-card)] text-[var(--ink-primary)] shadow-[var(--shadow-xs)] hover:bg-[var(--surface-subtle)]"
                }`}
              >
                <Clock className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" strokeWidth={2} />
                <span>{formatPartsTime(dueParts)}</span>
              </button>
            </div>

            {activeWheel === "due-date" && (
              <IosDateWheel
                value={dueParts}
                onChange={(nextDate) => setDueParts((prev) => ({ ...prev, ...nextDate }))}
              />
            )}
            {activeWheel === "due-time" && (
              <IosTimeWheel
                value={dueParts}
                onChange={(nextTime) => setDueParts((prev) => ({ ...prev, ...nextTime }))}
              />
            )}

            <div className="flex flex-wrap items-center gap-1.5 pl-11">
              {presets.map((preset) => {
                const active = dueStr === preset.value;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setDueParts(parseDateTimeParts(preset.value));
                      setActiveWheel(null);
                    }}
                    className={`apple-press h-6.5 rounded-full px-2.5 text-[11.5px] font-medium transition-colors cursor-pointer ${
                      active
                        ? "bg-[var(--accent)] text-white"
                        : "bg-[var(--surface-card)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <>
            {/* Start Row */}
            <div className="flex items-center gap-2">
              <span className="w-9 shrink-0 text-[12px] font-medium text-[var(--ink-muted)]">
                开始
              </span>
              <button
                type="button"
                onClick={() =>
                  setActiveWheel((cur) => (cur === "start-date" ? null : "start-date"))
                }
                className={`apple-press tabular-nums flex h-9 min-w-0 flex-1 items-center gap-2 rounded-[12px] border px-3 text-[13px] font-[540] transition-all cursor-pointer ${
                  activeWheel === "start-date"
                    ? "border-[var(--accent)] bg-[var(--surface-card)] text-[var(--accent-ink)] ring-2 ring-[var(--accent-soft-strong)]"
                    : "border-transparent bg-[var(--surface-card)] text-[var(--ink-primary)] shadow-[var(--shadow-xs)] hover:bg-[var(--surface-subtle)]"
                }`}
              >
                <Calendar className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" strokeWidth={2} />
                <span className="truncate">{formatDatePillLabel(startParts)}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setActiveWheel((cur) => (cur === "start-time" ? null : "start-time"))
                }
                className={`apple-press tabular-nums flex h-9 w-[96px] shrink-0 items-center justify-center gap-1.5 rounded-[12px] border px-2.5 text-[13px] font-[560] transition-all cursor-pointer ${
                  activeWheel === "start-time"
                    ? "border-[var(--accent)] bg-[var(--surface-card)] text-[var(--accent-ink)] ring-2 ring-[var(--accent-soft-strong)]"
                    : "border-transparent bg-[var(--surface-card)] text-[var(--ink-primary)] shadow-[var(--shadow-xs)] hover:bg-[var(--surface-subtle)]"
                }`}
              >
                <Clock className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" strokeWidth={2} />
                <span>{formatPartsTime(startParts)}</span>
              </button>
            </div>

            {activeWheel === "start-date" && (
              <IosDateWheel
                value={startParts}
                onChange={(nextDate) => updateStartParts({ ...startParts, ...nextDate })}
              />
            )}
            {activeWheel === "start-time" && (
              <IosTimeWheel
                value={startParts}
                onChange={(nextTime) => updateStartParts({ ...startParts, ...nextTime })}
              />
            )}

            {/* End Row */}
            <div className="flex items-center gap-2">
              <span className="w-9 shrink-0 text-[12px] font-medium text-[var(--ink-muted)]">
                结束
              </span>
              <button
                type="button"
                onClick={() =>
                  setActiveWheel((cur) => (cur === "end-date" ? null : "end-date"))
                }
                className={`apple-press tabular-nums flex h-9 min-w-0 flex-1 items-center gap-2 rounded-[12px] border px-3 text-[13px] font-[540] transition-all cursor-pointer ${
                  activeWheel === "end-date"
                    ? "border-[var(--accent)] bg-[var(--surface-card)] text-[var(--accent-ink)] ring-2 ring-[var(--accent-soft-strong)]"
                    : "border-transparent bg-[var(--surface-card)] text-[var(--ink-primary)] shadow-[var(--shadow-xs)] hover:bg-[var(--surface-subtle)]"
                }`}
              >
                <Calendar className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" strokeWidth={2} />
                <span className="truncate">{formatDatePillLabel(endParts)}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setActiveWheel((cur) => (cur === "end-time" ? null : "end-time"))
                }
                className={`apple-press tabular-nums flex h-9 w-[96px] shrink-0 items-center justify-center gap-1.5 rounded-[12px] border px-2.5 text-[13px] font-[560] transition-all cursor-pointer ${
                  activeWheel === "end-time"
                    ? "border-[var(--accent)] bg-[var(--surface-card)] text-[var(--accent-ink)] ring-2 ring-[var(--accent-soft-strong)]"
                    : "border-transparent bg-[var(--surface-card)] text-[var(--ink-primary)] shadow-[var(--shadow-xs)] hover:bg-[var(--surface-subtle)]"
                }`}
              >
                <Clock className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" strokeWidth={2} />
                <span>{formatPartsTime(endParts)}</span>
              </button>
            </div>

            {activeWheel === "end-date" && (
              <IosDateWheel
                value={endParts}
                onChange={(nextDate) => updateEndParts({ ...endParts, ...nextDate })}
              />
            )}
            {activeWheel === "end-time" && (
              <IosTimeWheel
                value={endParts}
                onChange={(nextTime) => updateEndParts({ ...endParts, ...nextTime })}
              />
            )}

            {/* Quick Duration Pills */}
            <div className="flex flex-wrap items-center gap-1.5 pl-11">
              {DURATION_PRESETS.map((dur) => {
                const target = addMinutesToParts(startParts, dur.minutes);
                const active =
                  formatPartsToString(endParts) === formatPartsToString(target);
                return (
                  <button
                    key={dur.label}
                    type="button"
                    onClick={() => {
                      setEndParts(target);
                      setActiveWheel(null);
                    }}
                    className={`apple-press tabular-nums h-6.5 rounded-full px-2.5 text-[11.5px] font-medium transition-colors cursor-pointer ${
                      active
                        ? "bg-[var(--accent)] text-white"
                        : "bg-[var(--surface-card)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    {dur.label}
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Location / Link */}
      <div className="flex items-center gap-2">
        <MapPin className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" strokeWidth={1.9} />
        <input
          value={locationOrLink}
          onChange={(e) => setLocationOrLink(e.target.value)}
          placeholder={schema.locationPlaceholder}
          className="ui-input !h-9 min-w-0 flex-1 !rounded-[12px] !text-[13px]"
        />
      </div>

      {/* Footer: Reminders + Submit */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <Bell className="h-3.5 w-3.5 text-[var(--ink-muted)]" strokeWidth={1.9} />
          {REMIND_OPTIONS.map((opt) => {
            const active = remindMinutes.includes(opt.minutes);
            return (
              <button
                key={opt.minutes}
                type="button"
                onClick={() => toggleRemind(opt.minutes)}
                className={`apple-press h-7 rounded-full px-2.5 text-[11.5px] font-medium transition-colors cursor-pointer ${
                  active
                    ? "bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                    : "bg-[var(--surface-tonal)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <button
          type="submit"
          disabled={!title.trim() || saving}
          className="btn-primary btn-sm apple-press"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
          <span>{saving ? "添加中…" : "添加"}</span>
        </button>
      </div>
    </form>
  );
};
