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
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="date"
          value={date}
          onChange={(e) => handleDateChange(e.target.value)}
          className={`m3-input tabular-nums min-w-0 flex-1 ${
            compact ? "!h-9 !rounded-xl !px-2.5 !text-[12px]" : "!h-10 !text-[14px]"
          }`}
        />
        <input
          type="time"
          value={time || (date ? "23:59" : "")}
          onChange={(e) => handleTimeChange(e.target.value)}
          className={`m3-input tabular-nums ${
            compact
              ? "!h-9 w-[104px] !rounded-xl !px-2.5 !text-[12px]"
              : "!h-10 w-[122px] !text-[14px]"
          }`}
        />
        {allowClear && value && (
          <button
            type="button"
            onClick={() => onChange(null)}
            aria-label="清除时间"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--m3-on-surface-muted)] transition-colors hover:bg-[var(--m3-hover)] hover:text-[var(--m3-on-surface)]"
          >
            <X className="h-4 w-4" strokeWidth={1.8} />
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
              className={`h-7 rounded-full px-3 text-[12px] font-medium transition-colors cursor-pointer ${
                active
                  ? "bg-[var(--m3-primary-soft)] text-[var(--m3-primary-on-soft)]"
                  : "bg-[var(--m3-surface-container)] text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-container-high)]"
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
