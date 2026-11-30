import type { TaskItem } from "../shared/types";

function escapeIcsText(str: string): string {
  return str
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

function formatIcsDateTime(dueDatetime: string): {
  dtStart: string;
  dtEnd: string;
  allDay: boolean;
} {
  const m = dueDatetime.match(/^(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{2}):(\d{2}))?$/);
  if (!m) {
    const today = new Date();
    const y = today.getFullYear();
    const mo = String(today.getMonth() + 1).padStart(2, "0");
    const d = String(today.getDate()).padStart(2, "0");
    return { dtStart: `${y}${mo}${d}`, dtEnd: `${y}${mo}${d}`, allDay: true };
  }
  const [, y, mo, d, hh, mm] = m;
  if (!hh || !mm) {
    return {
      dtStart: `${y}${mo}${d}`,
      dtEnd: `${y}${mo}${d}`,
      allDay: true,
    };
  }
  const startDt = new Date(Number(y), Number(mo) - 1, Number(d), Number(hh), Number(mm));
  const endDt = new Date(startDt.getTime() + 30 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  const fmt = (dt: Date) =>
    `${dt.getFullYear()}${pad(dt.getMonth() + 1)}${pad(dt.getDate())}T${pad(dt.getHours())}${pad(dt.getMinutes())}00`;

  return {
    dtStart: fmt(startDt),
    dtEnd: fmt(endDt),
    allDay: false,
  };
}

function nowUtcStamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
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
  ];

  for (const task of exportable) {
    const { dtStart, dtEnd, allDay } = formatIcsDateTime(task.dueDatetime!);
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
