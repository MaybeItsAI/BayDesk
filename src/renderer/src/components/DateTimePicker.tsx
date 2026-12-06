import React, { useMemo, useState } from "react";
import { Calendar, Clock, X } from "lucide-react";
import { getQuickPresets } from "../lib/datetime";
import {
  formatDatePillLabel,
  formatPartsTime,
  formatPartsToString,
  parseDateTimeParts,
} from "../lib/wheelTime";
import { M3DatePicker, M3TimePicker } from "./M3DateTimePickers";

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
  const [openWheel, setOpenWheel] = useState<"date" | "time" | null>(null);
  const presets = useMemo(() => getQuickPresets(), []);

  const parts = useMemo(() => parseDateTimeParts(value), [value]);

  function ensureInitializedAndToggle(target: "date" | "time") {
    if (!value) {
      onChange(formatPartsToString(parts));
    }
    setOpenWheel((cur) => (cur === target ? null : target));
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => ensureInitializedAndToggle("date")}
          className={`m3-press tabular-nums flex min-w-0 flex-1 items-center gap-2 rounded-[var(--radius-md)] px-3.5 text-left transition-all cursor-pointer ${
            compact ? "h-8.5 text-[12.5px]" : "h-10 text-[13px]"
          } ${
            openWheel === "date"
              ? "bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)] ring-2 ring-[var(--accent)]"
              : "bg-[var(--surface-tonal)] text-[var(--ink-primary)] hover:bg-[var(--surface-tonal-hover)]"
          }`}
        >
          <Calendar
            className="h-4 w-4 shrink-0 text-[var(--accent)]"
            strokeWidth={2}
          />
          <span className="truncate font-semibold">
            {value ? formatDatePillLabel(parts) : "选择日期"}
          </span>
        </button>

        <button
          type="button"
          onClick={() => ensureInitializedAndToggle("time")}
          className={`m3-press tabular-nums flex items-center justify-center gap-1.5 rounded-[var(--radius-md)] px-3 transition-all cursor-pointer ${
            compact ? "h-8.5 w-[92px] text-[12.5px]" : "h-10 w-[108px] text-[13px]"
          } ${
            openWheel === "time"
              ? "bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)] ring-2 ring-[var(--accent)]"
              : "bg-[var(--surface-tonal)] text-[var(--ink-primary)] hover:bg-[var(--surface-tonal-hover)]"
          }`}
        >
          <Clock
            className="h-4 w-4 shrink-0 text-[var(--accent)]"
            strokeWidth={2}
          />
          <span className="font-semibold">
            {value ? formatPartsTime(parts) : "--:--"}
          </span>
        </button>

        {allowClear && value && (
          <button
            type="button"
            onClick={() => {
              setOpenWheel(null);
              onChange(null);
            }}
            aria-label="清除时间"
            className="m3-icon-btn h-8.5 w-8.5 shrink-0"
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </button>
        )}
      </div>

      {openWheel === "date" && (
        <M3DatePicker
          value={parts}
          onChange={(nextDate) =>
            onChange(formatPartsToString({ ...parts, ...nextDate }))
          }
        />
      )}

      {openWheel === "time" && (
        <M3TimePicker
          value={parts}
          onChange={(nextTime) =>
            onChange(formatPartsToString({ ...parts, ...nextTime }))
          }
        />
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        {presets.map((preset) => {
          const active = value === preset.value;
          return (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                onChange(preset.value);
                setOpenWheel(null);
              }}
              className={`m3-press h-7 rounded-full px-3 text-[12px] font-semibold transition-colors cursor-pointer ${
                active
                  ? "bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)]"
                  : "bg-[var(--surface-tonal)] text-[var(--ink-secondary)] hover:bg-[var(--surface-tonal-hover)] hover:text-[var(--ink-primary)]"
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
