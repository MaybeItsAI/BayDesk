export interface DateTimeParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  hour: number; // 0..23
  minute: number; // 0..59
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

export function clampDateParts(
  year: number,
  month: number,
  day: number
): { year: number; month: number; day: number } {
  const safeMonth = Math.max(1, Math.min(12, Math.round(month)));
  const maxDay = getDaysInMonth(year, safeMonth);
  const safeDay = Math.max(1, Math.min(maxDay, Math.round(day)));
  return { year, month: safeMonth, day: safeDay };
}

export function dateToParts(d: Date): DateTimeParts {
  return {
    year: d.getFullYear(),
    month: d.getMonth() + 1,
    day: d.getDate(),
    hour: d.getHours(),
    minute: d.getMinutes(),
  };
}

export function partsToDate(parts: DateTimeParts): Date {
  const clamped = clampDateParts(parts.year, parts.month, parts.day);
  return new Date(
    clamped.year,
    clamped.month - 1,
    clamped.day,
    Math.max(0, Math.min(23, parts.hour)),
    Math.max(0, Math.min(59, parts.minute)),
    0,
    0
  );
}

export function parseDateTimeParts(
  value: string | null | undefined,
  fallbackNow: Date = new Date()
): DateTimeParts {
  if (value) {
    const m = value
      .trim()
      .match(/^(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{2}):(\d{2}))?$/);
    if (m) {
      const clamped = clampDateParts(Number(m[1]), Number(m[2]), Number(m[3]));
      return {
        ...clamped,
        hour: m[4] !== undefined ? Number(m[4]) : 23,
        minute: m[5] !== undefined ? Number(m[5]) : 59,
      };
    }
  }
  return dateToParts(fallbackNow);
}

export function formatPartsToString(parts: DateTimeParts): string {
  const clamped = clampDateParts(parts.year, parts.month, parts.day);
  return `${clamped.year}-${pad2(clamped.month)}-${pad2(clamped.day)} ${pad2(
    parts.hour
  )}:${pad2(parts.minute)}`;
}

export function formatPartsYmd(parts: Pick<DateTimeParts, "year" | "month" | "day">): string {
  const clamped = clampDateParts(parts.year, parts.month, parts.day);
  return `${clamped.year}-${pad2(clamped.month)}-${pad2(clamped.day)}`;
}

export function formatPartsTime(parts: Pick<DateTimeParts, "hour" | "minute">): string {
  return `${pad2(parts.hour)}:${pad2(parts.minute)}`;
}

export function formatDatePillLabel(
  parts: Pick<DateTimeParts, "year" | "month" | "day">
): string {
  return `${parts.year}年 ${pad2(parts.month)}月 ${pad2(parts.day)}日`;
}

export function addMinutesToParts(
  parts: DateTimeParts,
  deltaMinutes: number
): DateTimeParts {
  const dt = partsToDate(parts);
  dt.setMinutes(dt.getMinutes() + deltaMinutes);
  return dateToParts(dt);
}

export function compareDateTimeParts(a: DateTimeParts, b: DateTimeParts): number {
  return partsToDate(a).getTime() - partsToDate(b).getTime();
}

export function getDefaultDeadlineParts(
  initialDate?: string | null,
  now: Date = new Date()
): DateTimeParts {
  if (initialDate && /^\d{4}-\d{2}-\d{2}$/.test(initialDate.trim())) {
    return parseDateTimeParts(`${initialDate.trim()} 23:59`, now);
  }
  return {
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
    hour: 23,
    minute: 59,
  };
}

export function getDefaultRangeParts(
  initialDate?: string | null,
  durationMinutes = 60,
  now: Date = new Date()
): { start: DateTimeParts; end: DateTimeParts } {
  const todayYmd = formatPartsYmd(dateToParts(now));
  if (
    initialDate &&
    /^\d{4}-\d{2}-\d{2}$/.test(initialDate.trim()) &&
    initialDate.trim() !== todayYmd
  ) {
    const start = parseDateTimeParts(`${initialDate.trim()} 09:00`, now);
    const end = addMinutesToParts(start, durationMinutes);
    return { start, end };
  }

  // Round current local time up to next clean hour
  const nextHour = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    now.getHours() + 1,
    0,
    0,
    0
  );
  const start = dateToParts(nextHour);
  const end = addMinutesToParts(start, durationMinutes);
  return { start, end };
}
