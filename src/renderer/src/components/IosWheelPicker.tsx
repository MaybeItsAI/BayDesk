import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  clampDateParts,
  getDaysInMonth,
  type DateTimeParts,
} from "../lib/wheelTime";

const ITEM_H = 34;
const VISIBLE_ROWS = 5;
const WHEEL_H = ITEM_H * VISIBLE_ROWS; // 170px
const CENTER_PAD = ITEM_H * 2; // 68px

interface WheelOption {
  value: number;
  label: string;
}

interface WheelColumnProps {
  options: readonly WheelOption[];
  value: number;
  ariaLabel: string;
  onChange: (next: number) => void;
  className?: string;
}

const WheelColumn: React.FC<WheelColumnProps> = ({
  options,
  value,
  ariaLabel,
  onChange,
  className = "",
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const selectedIdx = Math.max(
    0,
    options.findIndex((o) => o.value === value)
  );
  const selectedIdxRef = useRef(selectedIdx);
  selectedIdxRef.current = selectedIdx;

  const optionsRef = useRef(options);
  optionsRef.current = options;

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const [dragOffsetPx, setDragOffsetPx] = useState<number | null>(null);
  const dragStateRef = useRef<{
    pointerId: number;
    startY: number;
    startOffset: number;
    moved: boolean;
  } | null>(null);
  const wheelAccumRef = useRef(0);
  const wheelResetTimerRef = useRef<number | null>(null);

  const maxOffset = Math.max(0, (options.length - 1) * ITEM_H);
  const currentOffset =
    dragOffsetPx !== null ? dragOffsetPx : selectedIdx * ITEM_H;
  const activeFloatIdx = currentOffset / ITEM_H;

  // Non-passive mouse wheel support for crisp 1-step ticking without scrolling the page
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();

      const opts = optionsRef.current;
      if (opts.length <= 1) return;

      const deltaY =
        e.deltaMode === 1
          ? e.deltaY * 32
          : e.deltaMode === 2
            ? e.deltaY * 120
            : e.deltaY;

      wheelAccumRef.current += deltaY;

      if (wheelResetTimerRef.current !== null) {
        window.clearTimeout(wheelResetTimerRef.current);
      }
      wheelResetTimerRef.current = window.setTimeout(() => {
        wheelAccumRef.current = 0;
        wheelResetTimerRef.current = null;
      }, 140);

      const STEP_PX = 26;
      if (Math.abs(wheelAccumRef.current) >= STEP_PX) {
        const steps = Math.trunc(wheelAccumRef.current / STEP_PX);
        wheelAccumRef.current -= steps * STEP_PX;
        const clampedSteps = Math.max(-4, Math.min(4, steps));
        const nextIdx = Math.max(
          0,
          Math.min(opts.length - 1, selectedIdxRef.current + clampedSteps)
        );
        if (nextIdx !== selectedIdxRef.current) {
          onChangeRef.current(opts[nextIdx].value);
        }
      }
    };

    el.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", handleWheel);
      if (wheelResetTimerRef.current !== null) {
        window.clearTimeout(wheelResetTimerRef.current);
      }
    };
  }, []);

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const startOffset = selectedIdx * ITEM_H;
    dragStateRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startOffset,
      moved: false,
    };
    setDragOffsetPx(startOffset);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dy = e.clientY - drag.startY;
    if (Math.abs(dy) >= 5) {
      drag.moved = true;
    }
    const raw = drag.startOffset - dy;
    // Gentle rubber-band resistance past boundaries
    let bounded = raw;
    if (raw < 0) bounded = raw * 0.28;
    else if (raw > maxOffset) bounded = maxOffset + (raw - maxOffset) * 0.28;
    setDragOffsetPx(bounded);
  }

  function finishPointer(e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragStateRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (cancelled) {
      setDragOffsetPx(null);
      return;
    }

    if (!drag.moved) {
      // Left-click tap on any visible item jumps directly to that item
      const rect = e.currentTarget.getBoundingClientRect();
      const localY = e.clientY - rect.top;
      const centerY = WHEEL_H / 2;
      const rowDelta = Math.round((localY - centerY) / ITEM_H);
      const nextIdx = Math.max(
        0,
        Math.min(options.length - 1, selectedIdx + rowDelta)
      );
      setDragOffsetPx(null);
      if (nextIdx !== selectedIdx && options[nextIdx]) {
        onChange(options[nextIdx].value);
      }
      return;
    }

    const finalOffset = dragOffsetPx ?? drag.startOffset;
    const nextIdx = Math.max(
      0,
      Math.min(options.length - 1, Math.round(finalOffset / ITEM_H))
    );
    setDragOffsetPx(null);
    if (nextIdx !== selectedIdx && options[nextIdx]) {
      onChange(options[nextIdx].value);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key === "ArrowUp") {
      e.preventDefault();
      const next = Math.max(0, selectedIdx - 1);
      if (next !== selectedIdx) onChange(options[next].value);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      const next = Math.min(options.length - 1, selectedIdx + 1);
      if (next !== selectedIdx) onChange(options[next].value);
    }
  }

  return (
    <div
      ref={containerRef}
      role="spinbutton"
      tabIndex={0}
      aria-label={ariaLabel}
      aria-valuenow={value}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => finishPointer(e, false)}
      onPointerCancel={(e) => finishPointer(e, true)}
      onKeyDown={handleKeyDown}
      style={{
        height: WHEEL_H,
        maskImage:
          "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.45) 18%, #000 38%, #000 62%, rgba(0,0,0,0.45) 82%, transparent 100%)",
        WebkitMaskImage:
          "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.45) 18%, #000 38%, #000 62%, rgba(0,0,0,0.45) 82%, transparent 100%)",
      }}
      className={`relative overflow-hidden select-none touch-none focus:outline-none ${
        dragOffsetPx !== null ? "cursor-grabbing" : "cursor-grab"
      } ${className}`}
    >
      <div
        style={{
          paddingTop: CENTER_PAD,
          paddingBottom: CENTER_PAD,
          transform: `translate3d(0, ${-currentOffset}px, 0)`,
          transition:
            dragOffsetPx !== null
              ? "none"
              : "transform 220ms var(--ease-apple-out)",
        }}
        className="will-change-transform"
      >
        {options.map((opt, idx) => {
          const dist = Math.abs(idx - activeFloatIdx);
          const isCenter = dist < 0.48;
          const scale = Math.max(0.84, 1 - dist * 0.065);
          const opacity = Math.max(0.28, 1 - dist * 0.28);

          return (
            <div
              key={opt.value}
              style={{
                height: ITEM_H,
                transform: `scale(${scale})`,
                opacity,
              }}
              className={`tabular-nums flex items-center justify-center text-[14.5px] transition-colors duration-150 ${
                isCenter
                  ? "font-semibold text-[var(--ink-primary)]"
                  : "font-medium text-[var(--ink-secondary)]"
              }`}
            >
              {opt.label}
            </div>
          );
        })}
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* iOS 3-Column Date Wheel (Year / Month / Day)                               */
/* -------------------------------------------------------------------------- */

interface IosDateWheelProps {
  value: Pick<DateTimeParts, "year" | "month" | "day">;
  onChange: (next: { year: number; month: number; day: number }) => void;
}

export const IosDateWheel: React.FC<IosDateWheelProps> = ({ value, onChange }) => {
  const currentYear = new Date().getFullYear();

  const yearOptions = useMemo<WheelOption[]>(() => {
    const startYear = Math.min(currentYear - 1, value.year - 1);
    const endYear = Math.max(currentYear + 5, value.year + 2);
    const list: WheelOption[] = [];
    for (let y = startYear; y <= endYear; y++) {
      list.push({ value: y, label: `${y}年` });
    }
    return list;
  }, [currentYear, value.year]);

  const monthOptions = useMemo<WheelOption[]>(
    () =>
      Array.from({ length: 12 }, (_, i) => ({
        value: i + 1,
        label: `${String(i + 1).padStart(2, "0")}月`,
      })),
    []
  );

  const dayOptions = useMemo<WheelOption[]>(() => {
    const days = getDaysInMonth(value.year, value.month);
    return Array.from({ length: days }, (_, i) => ({
      value: i + 1,
      label: `${String(i + 1).padStart(2, "0")}日`,
    }));
  }, [value.year, value.month]);

  return (
    <div className="ui-popover-enter relative rounded-[18px] border border-[var(--widget-edge)] bg-[var(--surface-subtle)] px-2.5 py-2">
      {/* Shared iOS Center Selection Highlight Bar */}
      <div
        aria-hidden="true"
        style={{ top: CENTER_PAD + 8, height: ITEM_H }}
        className="pointer-events-none absolute inset-x-2.5 rounded-[11px] bg-[var(--surface-card)] shadow-[var(--shadow-xs)] border border-[var(--widget-edge)]"
      />
      <div className="relative z-10 grid grid-cols-12">
        <WheelColumn
          options={yearOptions}
          value={value.year}
          ariaLabel="选择年份"
          onChange={(year) => onChange(clampDateParts(year, value.month, value.day))}
          className="col-span-5"
        />
        <WheelColumn
          options={monthOptions}
          value={value.month}
          ariaLabel="选择月份"
          onChange={(month) => onChange(clampDateParts(value.year, month, value.day))}
          className="col-span-3"
        />
        <WheelColumn
          options={dayOptions}
          value={value.day}
          ariaLabel="选择日期"
          onChange={(day) => onChange(clampDateParts(value.year, value.month, day))}
          className="col-span-4"
        />
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* iOS 2-Column Time Wheel (Hour / Minute + Quick Minute Chips)               */
/* -------------------------------------------------------------------------- */

interface IosTimeWheelProps {
  value: Pick<DateTimeParts, "hour" | "minute">;
  onChange: (next: { hour: number; minute: number }) => void;
}

const QUICK_MINUTES = [0, 15, 30, 45, 59];

export const IosTimeWheel: React.FC<IosTimeWheelProps> = ({ value, onChange }) => {
  const hourOptions = useMemo<WheelOption[]>(
    () =>
      Array.from({ length: 24 }, (_, i) => ({
        value: i,
        label: String(i).padStart(2, "0"),
      })),
    []
  );

  const minuteOptions = useMemo<WheelOption[]>(
    () =>
      Array.from({ length: 60 }, (_, i) => ({
        value: i,
        label: String(i).padStart(2, "0"),
      })),
    []
  );

  return (
    <div className="ui-popover-enter rounded-[18px] border border-[var(--widget-edge)] bg-[var(--surface-subtle)] px-3 py-2">
      <div className="relative mx-auto max-w-[240px]">
        {/* Shared iOS Center Highlight Bar */}
        <div
          aria-hidden="true"
          style={{ top: CENTER_PAD, height: ITEM_H }}
          className="pointer-events-none absolute inset-x-0 rounded-[11px] border border-[var(--widget-edge)] bg-[var(--surface-card)] shadow-[var(--shadow-xs)]"
        />
        <div className="relative z-10 grid grid-cols-[1fr_20px_1fr] items-center">
          <WheelColumn
            options={hourOptions}
            value={value.hour}
            ariaLabel="选择小时"
            onChange={(hour) => onChange({ hour, minute: value.minute })}
          />
          <span
            aria-hidden="true"
            className="text-center text-[16px] font-bold text-[var(--ink-secondary)] select-none"
          >
            :
          </span>
          <WheelColumn
            options={minuteOptions}
            value={value.minute}
            ariaLabel="选择分钟"
            onChange={(minute) => onChange({ hour: value.hour, minute })}
          />
        </div>
      </div>

      {/* Crisp 1-Click Minute Presets */}
      <div className="mt-2 flex items-center justify-center gap-1.5 border-t border-[var(--border-subtle)] pt-2">
        {QUICK_MINUTES.map((min) => {
          const active = value.minute === min;
          return (
            <button
              key={min}
              type="button"
              onClick={() => onChange({ hour: value.hour, minute: min })}
              className={`apple-press tabular-nums h-6 rounded-full px-2.5 text-[11px] font-medium cursor-pointer ${
                active
                  ? "bg-[var(--accent)] text-white"
                  : "bg-[var(--surface-card)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              :{String(min).padStart(2, "0")}
            </button>
          );
        })}
      </div>
    </div>
  );
};
