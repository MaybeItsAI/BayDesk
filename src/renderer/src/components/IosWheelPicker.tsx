import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from "lucide-react";
import { getMonthGridDays } from "../lib/datetime";
import { clampDateParts, type DateTimeParts } from "../lib/wheelTime";

const WEEKDAY_LABELS = ["一", "二", "三", "四", "五", "六", "日"];

const QUICK_TIMES: ReadonlyArray<{ label: string; hour: number; minute: number }> = [
  { label: "08:00", hour: 8, minute: 0 },
  { label: "10:00", hour: 10, minute: 0 },
  { label: "14:00", hour: 14, minute: 0 },
  { label: "18:00", hour: 18, minute: 0 },
  { label: "21:00", hour: 21, minute: 0 },
  { label: "23:59", hour: 23, minute: 59 },
];

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/* -------------------------------------------------------------------------- */
/* Material 3 Expressive Mini Calendar Date Picker                            */
/* -------------------------------------------------------------------------- */

interface M3DatePickerProps {
  value: Pick<DateTimeParts, "year" | "month" | "day">;
  onChange: (next: Pick<DateTimeParts, "year" | "month" | "day">) => void;
  className?: string;
}

export const M3DatePicker: React.FC<M3DatePickerProps> = ({
  value,
  onChange,
  className = "",
}) => {
  const [viewYear, setViewYear] = useState(value.year);
  const [viewMonth, setViewMonth] = useState(value.month); // 1..12

  useEffect(() => {
    setViewYear(value.year);
    setViewMonth(value.month);
  }, [value.year, value.month]);

  const today = useMemo(() => new Date(), []);
  const gridDays = useMemo(
    () => getMonthGridDays(viewYear, viewMonth - 1),
    [viewYear, viewMonth]
  );

  function stepMonth(delta: -1 | 1) {
    const next = new Date(viewYear, viewMonth - 1 + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth() + 1);
  }

  function jumpToday() {
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth() + 1;
    const d = now.getDate();
    setViewYear(y);
    setViewMonth(m);
    onChange({ year: y, month: m, day: d });
  }

  return (
    <div
      className={`ui-popover-enter rounded-[22px] bg-[var(--surface-card)] p-3.5 shadow-[var(--shadow-sm)] select-none ${className}`}
    >
      {/* Month Header */}
      <div className="mb-2.5 flex items-center justify-between gap-2 px-1">
        <span className="tabular-nums text-[14px] font-bold tracking-[-0.015em] text-[var(--ink-primary)]">
          {viewYear}年 {viewMonth}月
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={jumpToday}
            className="m3-press h-7 rounded-full bg-[var(--surface-tonal)] px-2.5 text-[11.5px] font-semibold text-[var(--ink-secondary)] hover:bg-[var(--surface-tonal-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            今天
          </button>
          <button
            type="button"
            onClick={() => stepMonth(-1)}
            aria-label="上个月"
            className="m3-icon-btn h-7 w-7"
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={2.1} />
          </button>
          <button
            type="button"
            onClick={() => stepMonth(1)}
            aria-label="下个月"
            className="m3-icon-btn h-7 w-7"
          >
            <ChevronRight className="h-4 w-4" strokeWidth={2.1} />
          </button>
        </div>
      </div>

      {/* Weekday Labels */}
      <div className="mb-1 grid grid-cols-7 text-center text-[11px] font-semibold text-[var(--ink-muted)]">
        {WEEKDAY_LABELS.map((w) => (
          <span key={w} className="py-1">
            {w}
          </span>
        ))}
      </div>

      {/* Day Grid */}
      <div className="grid grid-cols-7 gap-y-0.5">
        {gridDays.map((day) => {
          const y = day.getFullYear();
          const m = day.getMonth() + 1;
          const d = day.getDate();
          const inMonth = y === viewYear && m === viewMonth;
          const isSelected = y === value.year && m === value.month && d === value.day;
          const isToday =
            y === today.getFullYear() &&
            m === today.getMonth() + 1 &&
            d === today.getDate();

          return (
            <div key={`${y}-${m}-${d}`} className="flex justify-center">
              <button
                type="button"
                onClick={() => onChange(clampDateParts(y, m, d))}
                className={`m3-press tabular-nums flex h-8 w-8 items-center justify-center rounded-full text-[12.5px] transition-colors cursor-pointer ${
                  isSelected
                    ? "bg-[var(--accent)] font-bold text-white shadow-[var(--shadow-xs)] dark:text-[#0b1830]"
                    : isToday
                      ? "font-bold text-[var(--accent)] ring-1.5 ring-[var(--accent)] hover:bg-[var(--accent-soft)]"
                      : inMonth
                        ? "font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-tonal)]"
                        : "font-normal text-[var(--ink-faint)] opacity-45 hover:bg-[var(--surface-tonal)]"
                }`}
              >
                {d}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Material 3 Expressive Large-Digit Time Picker (Scroll + Tap + Quick Chips) */
/* -------------------------------------------------------------------------- */

interface M3TimePickerProps {
  value: Pick<DateTimeParts, "hour" | "minute">;
  onChange: (next: Pick<DateTimeParts, "hour" | "minute">) => void;
  className?: string;
}

export const M3TimePicker: React.FC<M3TimePickerProps> = ({
  value,
  onChange,
  className = "",
}) => {
  const [activeField, setActiveField] = useState<"hour" | "minute">("hour");
  const hourBoxRef = useRef<HTMLDivElement>(null);
  const minuteBoxRef = useRef<HTMLDivElement>(null);
  const valueRef = useRef(value);
  valueRef.current = value;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  function stepHour(delta: number) {
    const nextH = (valueRef.current.hour + delta + 24) % 24;
    onChangeRef.current({ hour: nextH, minute: valueRef.current.minute });
  }

  function stepMinute(delta: number) {
    const nextM = (valueRef.current.minute + delta + 60) % 60;
    onChangeRef.current({ hour: valueRef.current.hour, minute: nextM });
  }

  useEffect(() => {
    const hEl = hourBoxRef.current;
    const mEl = minuteBoxRef.current;
    if (!hEl || !mEl) return;

    const onHourWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setActiveField("hour");
      stepHour(e.deltaY > 0 ? 1 : -1);
    };
    const onMinuteWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setActiveField("minute");
      const step = e.shiftKey ? 1 : 5;
      stepMinute(e.deltaY > 0 ? step : -step);
    };

    hEl.addEventListener("wheel", onHourWheel, { passive: false });
    mEl.addEventListener("wheel", onMinuteWheel, { passive: false });
    return () => {
      hEl.removeEventListener("wheel", onHourWheel);
      mEl.removeEventListener("wheel", onMinuteWheel);
    };
  }, []);

  return (
    <div
      className={`ui-popover-enter rounded-[22px] bg-[var(--surface-card)] p-4 shadow-[var(--shadow-sm)] select-none ${className}`}
    >
      {/* M3 Sculpted Hour : Minute Tiles */}
      <div className="flex items-center justify-center gap-3">
        {/* Hour Column */}
        <div ref={hourBoxRef} className="flex flex-col items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setActiveField("hour");
              stepHour(1);
            }}
            aria-label="增加小时"
            className="m3-icon-btn h-7 w-14"
          >
            <ChevronUp className="h-4 w-4" strokeWidth={2.2} />
          </button>
          <input
            type="text"
            inputMode="numeric"
            aria-label="小时"
            value={pad2(value.hour)}
            onFocus={(e) => {
              setActiveField("hour");
              e.currentTarget.select();
            }}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, "").slice(-2);
              if (!digits) return;
              const num = Math.min(23, Math.max(0, Number(digits)));
              onChange({ hour: num, minute: value.minute });
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowUp") {
                e.preventDefault();
                stepHour(1);
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                stepHour(-1);
              }
            }}
            className={`tabular-nums h-[62px] w-[78px] rounded-[18px] text-center text-[30px] leading-none font-bold tracking-[-0.03em] transition-all focus:outline-none ${
              activeField === "hour"
                ? "bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)] ring-2 ring-[var(--accent)]"
                : "bg-[var(--surface-tonal)] text-[var(--ink-primary)] hover:bg-[var(--surface-tonal-hover)]"
            }`}
          />
          <button
            type="button"
            onClick={() => {
              setActiveField("hour");
              stepHour(-1);
            }}
            aria-label="减少小时"
            className="m3-icon-btn h-7 w-14"
          >
            <ChevronDown className="h-4 w-4" strokeWidth={2.2} />
          </button>
          <span className="text-[11px] font-medium text-[var(--ink-muted)]">小时</span>
        </div>

        <span className="pb-5 text-[28px] font-bold text-[var(--ink-muted)]">:</span>

        {/* Minute Column */}
        <div ref={minuteBoxRef} className="flex flex-col items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setActiveField("minute");
              stepMinute(5);
            }}
            aria-label="增加分钟"
            className="m3-icon-btn h-7 w-14"
          >
            <ChevronUp className="h-4 w-4" strokeWidth={2.2} />
          </button>
          <input
            type="text"
            inputMode="numeric"
            aria-label="分钟"
            value={pad2(value.minute)}
            onFocus={(e) => {
              setActiveField("minute");
              e.currentTarget.select();
            }}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, "").slice(-2);
              if (!digits) return;
              const num = Math.min(59, Math.max(0, Number(digits)));
              onChange({ hour: value.hour, minute: num });
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowUp") {
                e.preventDefault();
                stepMinute(5);
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                stepMinute(-5);
              }
            }}
            className={`tabular-nums h-[62px] w-[78px] rounded-[18px] text-center text-[30px] leading-none font-bold tracking-[-0.03em] transition-all focus:outline-none ${
              activeField === "minute"
                ? "bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)] ring-2 ring-[var(--accent)]"
                : "bg-[var(--surface-tonal)] text-[var(--ink-primary)] hover:bg-[var(--surface-tonal-hover)]"
            }`}
          />
          <button
            type="button"
            onClick={() => {
              setActiveField("minute");
              stepMinute(-5);
            }}
            aria-label="减少分钟"
            className="m3-icon-btn h-7 w-14"
          >
            <ChevronDown className="h-4 w-4" strokeWidth={2.2} />
          </button>
          <span className="text-[11px] font-medium text-[var(--ink-muted)]">分钟（滚轮±5）</span>
        </div>
      </div>

      {/* Quick Time Chips */}
      <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5 border-t border-[var(--border-subtle)] pt-3">
        {QUICK_TIMES.map((preset) => {
          const active = value.hour === preset.hour && value.minute === preset.minute;
          return (
            <button
              key={preset.label}
              type="button"
              onClick={() => onChange({ hour: preset.hour, minute: preset.minute })}
              className={`m3-press tabular-nums h-7 rounded-full px-2.5 text-[11.5px] font-semibold transition-colors cursor-pointer ${
                active
                  ? "bg-[var(--accent)] text-white dark:text-[#0b1830]"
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

/* Backward-compatible exports so existing callers seamlessly adopt Material 3 */
export const IosDateWheel = M3DatePicker;
export const IosTimeWheel = M3TimePicker;
