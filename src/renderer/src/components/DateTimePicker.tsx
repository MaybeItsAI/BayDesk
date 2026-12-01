import React, { useMemo } from "react";
import { X } from "lucide-react";
import {
  combineDueDatetime,
  getQuickPresets,
  splitDueDatetime,
} from "../lib/datetime";

interface DateTimePickerProps {
  value: string | null;
  onChange: (next: string | null) => void;
  compact?: boolean;
  allowClear?: boolean;
}

export const DateTimePicker: React.FC<DateTimePickerProps> = ({
  value,
  onChange,
  compact = false,
  allowClear = false,
}) => {
  const { date, time } = splitDueDatetime(value);
  const presets = useMemo(() => getQuickPresets(), []);

  function handleDateChange(nextDate: string) {
    if (!nextDate) {
      onChange(null);
      return;
    }
    onChange(combineDueDatetime(nextDate, time || "23:59"));
  }

  function handleTimeChange(nextTime: string) {
    if (!date) {
      const todayDate = presets[0].value.split(" ")[0];
      onChange(combineDueDatetime(todayDate, nextTime || "23:59"));
      return;
    }
    onChange(combineDueDatetime(date, nextTime || "23:59"));
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <input
          type="date"
          value={date}
          onChange={(e) => handleDateChange(e.target.value)}
          className={`ui-input tabular-nums min-w-0 flex-1 ${
            compact ? "!h-8 !rounded-[7px] !px-2 !text-[12px]" : "!h-9 !text-[13px]"
          }`}
        />
        <input
          type="time"
          value={time || (date ? "23:59" : "")}
          onChange={(e) => handleTimeChange(e.target.value)}
          className={`ui-input tabular-nums ${
            compact
              ? "!h-8 w-[98px] !rounded-[7px] !px-2 !text-[12px]"
              : "!h-9 w-[114px] !text-[13px]"
          }`}
        />
        {allowClear && value && (
          <button
            type="button"
            onClick={() => onChange(null)}
            aria-label="清除时间"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[7px] text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.9} />
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {presets.map((preset) => {
          const active = value === preset.value;
          return (
            <button
              key={preset.label}
              type="button"
              onClick={() => onChange(preset.value)}
              className={`h-6.5 rounded-[6px] border px-2 text-[11.5px] font-[500] transition-colors cursor-pointer ${
                active
                  ? "border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                  : "border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:border-[var(--border-default)] hover:text-[var(--ink-primary)]"
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>
    </div>
  );
};
