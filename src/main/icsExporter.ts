import type { TaskItem } from "../shared/types";

function escapeIcsText(str: string): string {
  return str
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

const ASIA_SHANGHAI_VTIMEZONE = [
  "BEGIN:VTIMEZONE",
  "TZID:Asia/Shanghai",
  "BEGIN:STANDARD",
  "DTSTART:19700101T000000",
  "TZOFFSETFROM:+0800",
  "TZOFFSETTO:+0800",
  "TZNAME:CST",
  "END:STANDARD",
  "END:VTIMEZONE",
];

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatUtcDate(dt: Date): string {
  return `${dt.getUTCFullYear()}${pad2(dt.getUTCMonth() + 1)}${pad2(dt.getUTCDate())}`;
}

function formatUtcDateTime(dt: Date): string {
  return `${formatUtcDate(dt)}T${pad2(dt.getUTCHours())}${pad2(dt.getUTCMinutes())}00`;
}

function formatAllDayRange(year: number, month: number, day: number): {
  dtStart: string;
  dtEnd: string;
  allDay: true;
} {
  const start = new Date(Date.UTC(year, month - 1, day));
  const nextDay = new Date(Date.UTC(year, month - 1, day + 1));
  return {
    dtStart: formatUtcDate(start),
    dtEnd: formatUtcDate(nextDay),
    allDay: true,
  };
}

function formatIcsDateTime(
  dueDatetime: string,
  startDatetime?: string | null,
  endDatetime?: string | null
): {
  dtStart: string;
  dtEnd: string;
  allDay: boolean;
} {
  const startSource = startDatetime?.trim() || dueDatetime;
  const m = startSource.match(/^(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{2}):(\d{2}))?$/);
  if (!m) {
    const today = new Date();
    return formatAllDayRange(
      today.getFullYear(),
      today.getMonth() + 1,
      today.getDate()
    );
  }
  const [, y, mo, d, hh, mm] = m;
  if (!hh || !mm) {
    return formatAllDayRange(Number(y), Number(mo), Number(d));
  }
  // Use UTC calendar math so wall-clock arithmetic for Asia/Shanghai is deterministic across host/CI timezones
  const startDt = new Date(
    Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(hh), Number(mm))
  );

  let endDt = new Date(startDt.getTime() + 30 * 60 * 1000);
  const endSource = endDatetime?.trim() || (startDatetime ? dueDatetime : "");
  const em = endSource.match(/^(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})$/);
  if (em) {
    const candidateEnd = new Date(
      Date.UTC(
        Number(em[1]),
        Number(em[2]) - 1,
        Number(em[3]),
        Number(em[4]),
        Number(em[5])
      )
    );
    if (candidateEnd.getTime() > startDt.getTime()) {
      endDt = candidateEnd;
    }
  }

  return {
    dtStart: formatUtcDateTime(startDt),
    dtEnd: formatUtcDateTime(endDt),
    allDay: false,
  };
}

function nowUtcStamp(): string {
  const d = new Date();
  return `${formatUtcDate(d)}T${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}Z`;
}

export function generateIcsContent(tasks: TaskItem[]): string {
  const exportable = tasks.filter((t) => t.dueDatetime && t.intent !== "ignore");
  const stamp = nowUtcStamp();
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//BayDesk//GBU Campus Efficiency Board//CN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:BayDesk 校园日程",
    "X-WR-TIMEZONE:Asia/Shanghai",
    ...ASIA_SHANGHAI_VTIMEZONE,
  ];

  for (const task of exportable) {
    const { dtStart, dtEnd, allDay } = formatIcsDateTime(
      task.dueDatetime!,
      task.startDatetime,
      task.endDatetime
    );
    const summary = task.courseOrOrg
      ? `[${task.courseOrOrg}] ${task.title}`
      : task.title;
    const descParts = [
      `类型: ${task.intent.toUpperCase()}`,
      task.reason ? `说明: ${task.reason}` : "",
      task.rawSourceText ? `原文: ${task.rawSourceText}` : "",
    ].filter(Boolean);

    lines.push("BEGIN:VEVENT");
    lines.push(`UID:baydesk-${task.id}@gbu.edu.cn`);
    lines.push(`DTSTAMP:${stamp}`);
    if (allDay) {
      lines.push(`DTSTART;VALUE=DATE:${dtStart}`);
      lines.push(`DTEND;VALUE=DATE:${dtEnd}`);
    } else {
      lines.push(`DTSTART;TZID=Asia/Shanghai:${dtStart}`);
      lines.push(`DTEND;TZID=Asia/Shanghai:${dtEnd}`);
    }
    lines.push(`SUMMARY:${escapeIcsText(summary)}`);
    if (task.locationOrLink) {
      lines.push(`LOCATION:${escapeIcsText(task.locationOrLink)}`);
    }
    lines.push(`DESCRIPTION:${escapeIcsText(descParts.join("\n"))}`);
    lines.push("BEGIN:VALARM");
    lines.push("TRIGGER:-PT2H");
    lines.push("ACTION:DISPLAY");
    lines.push(`DESCRIPTION:${escapeIcsText(`即将截止: ${summary}`)}`);
    lines.push("END:VALARM");
    lines.push("END:VEVENT");
  }

  lines.push("END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}
