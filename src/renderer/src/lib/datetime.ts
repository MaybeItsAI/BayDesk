export type UrgencyLevel = "overdue" | "urgent" | "soon" | "normal" | "none";

export interface CountdownSummary {
  label: string;
  urgency: UrgencyLevel;
  sortKey: number;
}

export interface SplitDateTime {
  date: string; // "YYYY-MM-DD" or ""
  time: string; // "HH:mm" or ""
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function formatYmd(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function parseDueDate(dueDatetime: string | null): Date | null {
  if (!dueDatetime) return null;
  const m = dueDatetime.trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{2}):(\d{2}))?$/);
  if (!m) return null;
  const [, y, mo, d, hh, mm] = m;
  return new Date(
    Number(y),
    Number(mo) - 1,
    Number(d),
    hh ? Number(hh) : 23,
    mm ? Number(mm) : 59
  );
}

export function splitDueDatetime(dueDatetime: string | null): SplitDateTime {
  if (!dueDatetime) return { date: "", time: "" };
  const m = dueDatetime.trim().match(/^(\d{4}-\d{2}-\d{2})(?:\s+(\d{2}:\d{2}))?$/);
  if (!m) return { date: "", time: "" };
  return { date: m[1], time: m[2] ?? "" };
}

export function combineDueDatetime(date: string, time: string): string | null {
  const cleanDate = date.trim();
  if (!cleanDate) return null;
  const cleanTime = time.trim();
  return cleanTime ? `${cleanDate} ${cleanTime}` : `${cleanDate} 23:59`;
}

export function getQuickPresets(): Array<{ label: string; value: string }> {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);

  const dayOfWeek = today.getDay(); // 0=Sun..6=Sat
  let daysToFriday = (5 - dayOfWeek + 7) % 7;
  if (daysToFriday === 0 && now.getHours() >= 23) {
    daysToFriday = 7;
  }
  const friday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + daysToFriday
  );

  return [
    { label: "今晚", value: `${formatYmd(today)} 23:59` },
    { label: "明晚", value: `${formatYmd(tomorrow)} 23:59` },
    { label: "本周五", value: `${formatYmd(friday)} 23:59` },
  ];
}

export function getCountdownSummary(
  dueDatetime: string | null,
  nowMs = Date.now()
): CountdownSummary {
  const dt = parseDueDate(dueDatetime);
  if (!dt) {
    return {
      label: "待定时间",
      urgency: "none",
      sortKey: Number.MAX_SAFE_INTEGER - 1,
    };
  }

  const diffMs = dt.getTime() - nowMs;
  const totalMinutes = Math.round(diffMs / 60000);

  if (totalMinutes < 0) {
    const absHours = Math.ceil(Math.abs(totalMinutes) / 60);
    const label =
      absHours < 24
        ? `已逾期 ${absHours} 小时`
        : `已逾期 ${Math.floor(absHours / 24)} 天`;
    return { label, urgency: "overdue", sortKey: dt.getTime() };
  }

  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;

  if (days === 0 && hours < 24) {
    const label = hours > 0 ? `${hours} 小时后` : `${Math.max(1, mins)} 分钟后`;
    return { label, urgency: "urgent", sortKey: dt.getTime() };
  }
  if (days <= 3) {
    return {
      label: `${days} 天后`,
      urgency: "soon",
      sortKey: dt.getTime(),
    };
  }
  return {
    label: formatShortDateTime(dueDatetime!, nowMs),
    urgency: "normal",
    sortKey: dt.getTime(),
  };
}

export function formatShortDateTime(dueDatetime: string, nowMs = Date.now()): string {
  const dt = parseDueDate(dueDatetime);
  if (!dt) return dueDatetime;
  const now = new Date(nowMs);
  const todayStr = formatYmd(now);
  const tomorrowStr = formatYmd(
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  );
  const { date, time } = splitDueDatetime(dueDatetime);
  const timeSuffix = time ? ` ${time}` : "";

  if (date === todayStr) return `今天${timeSuffix}`;
  if (date === tomorrowStr) return `明天${timeSuffix}`;
  return `${dt.getMonth() + 1}月${dt.getDate()}日${timeSuffix}`;
}

export function getMonthGridDays(year: number, monthIndex: number): Date[] {
  const firstDay = new Date(year, monthIndex, 1);
  // Monday-first grid (0 = Mon ... 6 = Sun)
  const leading = (firstDay.getDay() + 6) % 7;
  const start = new Date(year, monthIndex, 1 - leading);
  const days: Date[] = [];
  for (let i = 0; i < 42; i++) {
    days.push(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
  }
  return days;
}

export function getWeekDays(anchor: Date): Date[] {
  const offsetToMon = (anchor.getDay() + 6) % 7;
  const monday = new Date(
    anchor.getFullYear(),
    anchor.getMonth(),
    anchor.getDate() - offsetToMon
  );
  const days: Date[] = [];
  for (let i = 0; i < 7; i++) {
    days.push(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i));
  }
  return days;
}
