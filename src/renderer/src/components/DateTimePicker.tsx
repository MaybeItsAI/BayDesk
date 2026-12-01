import React, { useMemo, useState } from "react";
import { Calendar, Clock, X } from "lucide-react";
import { getQuickPresets } from "../lib/datetime";
import {
  formatDatePillLabel,
  formatPartsTime,
  formatPartsToString,
  parseDateTimeParts,
} from "../lib/wheelTime";
import { IosDateWheel, IosTimeWheel } from "./IosWheelPicker";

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
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => ensureInitializedAndToggle("date")}
          className={`apple-press tabular-nums flex min-w-0 flex-1 items-center gap-2 rounded-[12px] border px-3 text-left transition-all cursor-pointer ${
            compact ? "h-8 text-[12px]" : "h-9 text-[13px]"
          } ${
            openWheel === "date"
              ? "border-[var(--accent)] bg-[var(--surface-card)] text-[var(--ink-primary)] ring-2 ring-[var(--accent-soft-strong)]"
              : "border-transparent bg-[var(--surface-tonal)] text-[var(--ink-primary)] hover:bg-[var(--surface-tonal-hover)]"
          }`}
        >
          <Calendar
            className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]"
            strokeWidth={2}
          />
          <span className="truncate font-[520]">
            {value ? formatDatePillLabel(parts) : "选择日期"}
          </span>
        </button>

        <button
          type="button"
          onClick={() => ensureInitializedAndToggle("time")}
          className={`apple-press tabular-nums flex items-center justify-center gap-1.5 rounded-[12px] border px-3 transition-all cursor-pointer ${
            compact ? "h-8 w-[88px] text-[12px]" : "h-9 w-[102px] text-[13px]"
          } ${
            openWheel === "time"
              ? "border-[var(--accent)] bg-[var(--surface-card)] text-[var(--ink-primary)] ring-2 ring-[var(--accent-soft-strong)]"
              : "border-transparent bg-[var(--surface-tonal)] text-[var(--ink-primary)] hover:bg-[var(--surface-tonal-hover)]"
          }`}
        >
          <Clock
            className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]"
            strokeWidth={2}
          />
          <span className="font-[540]">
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
            className="apple-press flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-tonal)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" strokeWidth={2} />
          </button>
        )}
      </div>

      {openWheel === "date" && (
        <IosDateWheel
          value={parts}
          onChange={(nextDate) =>
            onChange(formatPartsToString({ ...parts, ...nextDate }))
          }
        />
      )}

      {openWheel === "time" && (
        <IosTimeWheel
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
              className={`apple-press h-6.5 rounded-full px-2.5 text-[11.5px] font-medium transition-colors cursor-pointer ${
                active
                  ? "bg-[var(--accent-soft)] text-[var(--accent-ink)]"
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
