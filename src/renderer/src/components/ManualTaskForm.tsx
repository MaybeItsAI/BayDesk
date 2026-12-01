import React, { useEffect, useMemo, useRef, useState } from "react";
import { Bell, MapPin, Plus } from "lucide-react";
import type { EventTag, NoticeIntent } from "../../../shared/types";
import { combineDueDatetime, splitDueDatetime } from "../lib/datetime";
import { getCourseTone, getTagToneByColor } from "../lib/palette";
import { DateTimePicker } from "./DateTimePicker";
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

const INTENT_OPTIONS: Array<{ value: NoticeIntent; label: string }> = [
  { value: "ddl", label: "作业/DDL" },
  { value: "event", label: "讲座/活动" },
  { value: "admin", label: "行政/通知" },
];

export const ManualTaskForm: React.FC<ManualTaskFormProps> = ({
  courses,
  eventTags,
  initialDate,
  defaultRemindMinutes = [1440, 120, 30],
  onCreated,
}) => {
  const [title, setTitle] = useState("");
  const [intent, setIntent] = useState<NoticeIntent>("ddl");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [courseOrOrg, setCourseOrOrg] = useState("");
  const [dueDatetime, setDueDatetime] = useState<string | null>(() =>
    initialDate ? `${initialDate} 23:59` : null
  );
  const [endTime, setEndTime] = useState("");
  const [locationOrLink, setLocationOrLink] = useState("");
  const [remindMinutes, setRemindMinutes] = useState<number[]>(defaultRemindMinutes);
  const [saving, setSaving] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDueDatetime(initialDate ? `${initialDate} 23:59` : null);
    setEndTime("");
    const timer = setTimeout(() => titleRef.current?.focus(), 40);
    return () => clearTimeout(timer);
  }, [initialDate]);

  const courseOptions = useMemo<SelectOption[]>(() => {
    const list: SelectOption[] = [{ value: "", label: "未分类" }];
    for (const c of courses) {
      list.push({
        value: c,
        label: c,
        dotColor: getCourseTone(c, courses).ink,
      });
    }
    return list;
  }, [courses]);

  function toggleTag(name: string) {
    setSelectedTags((prev) =>
      prev.includes(name) ? prev.filter((t) => t !== name) : [...prev, name]
    );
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
      const { date } = splitDueDatetime(dueDatetime);
      const startDatetime = endTime && date && dueDatetime ? dueDatetime : null;
      const endDatetime =
        endTime && date ? combineDueDatetime(date, endTime) : null;

      await window.baydesk.createTask({
        title: cleanTitle,
        intent,
        tags: selectedTags,
        courseOrOrg: courseOrOrg || null,
        dueDatetime,
        startDatetime,
        endDatetime,
        locationOrLink: locationOrLink.trim() || null,
        remindBeforeMinutes: remindMinutes,
      });
      setTitle("");
      setLocationOrLink("");
      onCreated(cleanTitle);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mt-4 space-y-3">
      <div>
        <input
          ref={titleRef}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="事项标题（如：线性代数 HW6、周五 19:00 组会）"
          className="ui-input w-full !h-9.5 !text-[13.5px] font-[520]"
        />
      </div>

      <div className="grid grid-cols-12 gap-2">
        <div className="col-span-7">
          <SelectPopover
            ariaLabel="选择所属课程"
            value={courseOrOrg}
            options={courseOptions}
            onChange={setCourseOrOrg}
          />
        </div>
        <div className="col-span-5">
          <SelectPopover
            ariaLabel="选择事项类型"
            value={intent}
            options={INTENT_OPTIONS}
            onChange={(v) => setIntent(v as NoticeIntent)}
          />
        </div>
      </div>

      {eventTags.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {eventTags.map((tag) => {
            const active = selectedTags.includes(tag.name);
            const tone = getTagToneByColor(tag.color);
            return (
              <button
                key={tag.id}
                type="button"
                onClick={() => toggleTag(tag.name)}
                className={`inline-flex h-6.5 items-center gap-1 rounded-[6px] border px-2 text-[11.5px] transition-colors cursor-pointer ${
                  active
                    ? "border-transparent font-[540]"
                    : "border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                }`}
                style={active ? { backgroundColor: tone.bg, color: tone.ink } : undefined}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: active ? tone.ink : "var(--ink-faint)" }}
                />
                <span>{tag.name}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="space-y-2">
        <DateTimePicker
          value={dueDatetime}
          onChange={setDueDatetime}
          allowClear
        />
        {dueDatetime && (
          <div className="flex items-center gap-2 text-[12px] text-[var(--ink-muted)]">
            <span className="shrink-0">结束时间</span>
            <input
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="ui-input tabular-nums !h-7.5 w-[108px] !px-2 !text-[12px]"
            />
          </div>
        )}
      </div>

      <div className="flex items-center gap-2">
        <MapPin className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" strokeWidth={1.9} />
        <input
          value={locationOrLink}
          onChange={(e) => setLocationOrLink(e.target.value)}
          placeholder="地点或提交链接（可选）"
          className="ui-input !h-8.5 min-w-0 flex-1 !text-[12.5px]"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <Bell className="h-3.5 w-3.5 text-[var(--ink-muted)]" strokeWidth={1.9} />
          {REMIND_OPTIONS.map((opt) => {
            const active = remindMinutes.includes(opt.minutes);
            return (
              <button
                key={opt.minutes}
                type="button"
                onClick={() => toggleRemind(opt.minutes)}
                className={`h-6.5 rounded-[6px] border px-2 text-[11px] font-[500] transition-colors cursor-pointer ${
                  active
                    ? "border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                    : "border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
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
          className="btn-primary btn-sm"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
          <span>{saving ? "添加中…" : "添加日程"}</span>
        </button>
      </div>
    </form>
  );
};
