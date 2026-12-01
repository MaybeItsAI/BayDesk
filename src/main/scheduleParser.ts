import { randomUUID } from "node:crypto";
import type { CourseScheduleItem, TaskItem } from "../shared/types";

export interface ParsedIcsImport {
  timetable: CourseScheduleItem[];
  tasks: TaskItem[];
  courses: string[];
}

export interface ParsedTextSchedule {
  timetable: CourseScheduleItem[];
  courses: string[];
}

const ICS_DAY_TO_NUM: Record<string, 1 | 2 | 3 | 4 | 5 | 6 | 7> = {
  MO: 1,
  TU: 2,
  WE: 3,
  TH: 4,
  FR: 5,
  SA: 6,
  SU: 7,
};

const ZH_DAY_TO_NUM: Record<string, 1 | 2 | 3 | 4 | 5 | 6 | 7> = {
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  日: 7,
  天: 7,
  "1": 1,
  "2": 2,
  "3": 3,
  "4": 4,
  "5": 5,
  "6": 6,
  "7": 7,
};

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function unescapeIcsValue(val: string): string {
  return val
    .replace(/\\n/gi, "\n")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\")
    .trim();
}

function unfoldIcsLines(icsText: string): string[] {
  const rawLines = icsText.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const unfolded: string[] = [];
  for (const line of rawLines) {
    if ((line.startsWith(" ") || line.startsWith("\t")) && unfolded.length > 0) {
      unfolded[unfolded.length - 1] += line.slice(1);
    } else if (line.trim()) {
      unfolded.push(line);
    }
  }
  return unfolded;
}

interface ParsedIcsStamp {
  date: string; // YYYY-MM-DD
  time: string | null; // HH:mm
  weekday: 1 | 2 | 3 | 4 | 5 | 6 | 7;
}

function parseIcsTimestamp(rawValue: string): ParsedIcsStamp | null {
  const clean = rawValue.trim();
  const dateOnly = clean.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (dateOnly) {
    const [, y, mo, d] = dateOnly;
    const dt = new Date(Number(y), Number(mo) - 1, Number(d));
    const wd = (((dt.getDay() + 6) % 7) + 1) as 1 | 2 | 3 | 4 | 5 | 6 | 7;
    return { date: `${y}-${mo}-${d}`, time: null, weekday: wd };
  }

  const dtMatch = clean.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})\d{0,2}(Z)?$/i);
  if (!dtMatch) return null;
  const [, y, mo, d, hh, mm, isUtc] = dtMatch;
  const dt = isUtc
    ? new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(hh), Number(mm)))
    : new Date(Number(y), Number(mo) - 1, Number(d), Number(hh), Number(mm));

  const date = `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
  const time = `${pad2(dt.getHours())}:${pad2(dt.getMinutes())}`;
  const wd = (((dt.getDay() + 6) % 7) + 1) as 1 | 2 | 3 | 4 | 5 | 6 | 7;
  return { date, time, weekday: wd };
}

function splitSummaryCourse(summary: string): { course: string | null; title: string } {
  const bracket = summary.match(/^\[([^\]]+)\]\s*(.+)$/);
  if (bracket) {
    return { course: bracket[1].trim(), title: bracket[2].trim() };
  }
  return { course: null, title: summary.trim() };
}

export function parseIcsContent(icsText: string): ParsedIcsImport {
  const lines = unfoldIcsLines(icsText);
  const timetable: CourseScheduleItem[] = [];
  const tasks: TaskItem[] = [];
  const courseSet = new Set<string>();
  const nowIso = new Date().toISOString();

  let inEvent = false;
  let fields: Record<string, string> = {};

  const flushEvent = () => {
    const summary = unescapeIcsValue(fields.SUMMARY ?? "");
    const dtStartRaw = fields.DTSTART ?? "";
    if (!summary || !dtStartRaw) return;

    const start = parseIcsTimestamp(dtStartRaw);
    if (!start) return;
    const end = fields.DTEND ? parseIcsTimestamp(fields.DTEND) : null;
    const location = unescapeIcsValue(fields.LOCATION ?? "");
    const description = unescapeIcsValue(fields.DESCRIPTION ?? "");
    const rrule = (fields.RRULE ?? "").toUpperCase();

    if (rrule.includes("FREQ=WEEKLY") && start.time) {
      const byDayMatch = rrule.match(/BYDAY=([A-Z,]+)/);
      const weekdays: Array<1 | 2 | 3 | 4 | 5 | 6 | 7> = byDayMatch
        ? byDayMatch[1]
            .split(",")
            .map((code) => ICS_DAY_TO_NUM[code.trim()])
            .filter((v): v is 1 | 2 | 3 | 4 | 5 | 6 | 7 => Boolean(v))
        : [start.weekday];

      const endTime = end?.time ?? start.time;
      const countMatch = rrule.match(/COUNT=(\d+)/);
      const weeks = countMatch ? `共 ${countMatch[1]} 周` : undefined;
      courseSet.add(summary);

      for (const weekday of weekdays) {
        timetable.push({
          id: randomUUID(),
          course: summary,
          weekday,
          startTime: start.time,
          endTime,
          ...(location ? { location } : {}),
          ...(weeks ? { weeks } : {}),
        });
      }
      return;
    }

    const { course, title } = splitSummaryCourse(summary);
    if (course) courseSet.add(course);
    const startDatetime = start.time ? `${start.date} ${start.time}` : start.date;
    const endDatetime =
      end && end.time ? `${end.date} ${end.time}` : undefined;

    tasks.push({
      id: randomUUID(),
      intent: "event",
      tags: [],
      title,
      courseOrOrg: course,
      dueDatetime: startDatetime,
      startDatetime: start.time ? startDatetime : undefined,
      endDatetime,
      locationOrLink: location || null,
      confidence: 1,
      status: "active",
      missingFields: [],
      validationWarnings: [],
      reason: "从 .ics 日历文件导入",
      rawSourceText: description || summary,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  };

  for (const line of lines) {
    if (line === "BEGIN:VEVENT") {
      inEvent = true;
      fields = {};
      continue;
    }
    if (line === "END:VEVENT") {
      if (inEvent) flushEvent();
      inEvent = false;
      fields = {};
      continue;
    }
    if (!inEvent) continue;

    const colonIdx = line.indexOf(":");
    if (colonIdx <= 0) continue;
    const rawKey = line.slice(0, colonIdx).toUpperCase();
    const baseKey = rawKey.split(";")[0];
    const value = line.slice(colonIdx + 1);
    fields[baseKey] = value;
  }

  return {
    timetable,
    tasks,
    courses: Array.from(courseSet),
  };
}

export function parseTextSchedule(rawText: string): ParsedTextSchedule {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const timetable: CourseScheduleItem[] = [];
  const courseSet = new Set<string>();

  const lineRe =
    /^(?:周|星期)([一二三四五六日天1-7])\s+(\d{1,2}:\d{2})\s*[-~–—到]\s*(\d{1,2}:\d{2})\s+(.+)$/;

  for (const line of lines) {
    const m = line.match(lineRe);
    if (!m) continue;
    const weekday = ZH_DAY_TO_NUM[m[1]];
    if (!weekday) continue;

    const startTime = m[2]
      .split(":")
      .map((s) => s.padStart(2, "0"))
      .join(":");
    const endTime = m[3]
      .split(":")
      .map((s) => s.padStart(2, "0"))
      .join(":");

    const rest = m[4].trim();
    const parts = rest.split(/\s+|\t+/).filter(Boolean);
    const course = parts[0]?.replace(/[（(].*[)）]$/, "").trim();
    if (!course) continue;
    const location = parts.slice(1).join(" ").trim() || undefined;

    courseSet.add(course);
    timetable.push({
      id: randomUUID(),
      course,
      weekday,
      startTime,
      endTime,
      ...(location ? { location } : {}),
    });
  }

  return {
    timetable,
    courses: Array.from(courseSet),
  };
}
