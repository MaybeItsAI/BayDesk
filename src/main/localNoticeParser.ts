import type { EventKind, EventTag, NoticeIntent } from "../shared/types";
import {
  formatLocalDate,
  postValidateNotice,
  type RawNoticeModelOutput,
  type ValidatedNoticeItem,
} from "./aiEngine.ts";

const WEEKDAY_MAP: Record<string, number> = {
  日: 0,
  天: 0,
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
};

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function getMondayStart(d: Date): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = copy.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  copy.setDate(copy.getDate() + diff);
  return copy;
}

export function normalizeReferenceDate(sentAt?: string, fallbackNow = new Date()): string {
  if (sentAt && sentAt.trim()) {
    const ymdMatch = sentAt.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (ymdMatch) {
      return `${ymdMatch[1]}-${ymdMatch[2]}-${ymdMatch[3]}`;
    }
    const parsed = Date.parse(sentAt);
    if (!Number.isNaN(parsed)) {
      return formatLocalDate(new Date(parsed));
    }
  }
  return formatLocalDate(fallbackNow);
}

/**
 * Resolves a single Chinese/ISO date expression relative to `referenceDateStr`
 * (e.g. an email's sent date). Supports YYYY-MM-DD, M月D日, 今天/明天/后天, 本周X/这周X/下周X/下下周X.
 */
export function resolveRelativeDateExpression(
  text: string,
  referenceDateStr: string
): {
  dateYmd: string | null;
  startTime: string | null;
  endTime: string | null;
  quote: string | null;
} {
  const [refY, refM, refD] = referenceDateStr.split("-").map(Number);
  const refDate = new Date(refY, refM - 1, refD);

  let dateYmd: string | null = null;
  const quoteParts: string[] = [];

  const isoMatch = text.match(/(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?/);
  if (isoMatch) {
    dateYmd = `${isoMatch[1]}-${pad2(Number(isoMatch[2]))}-${pad2(Number(isoMatch[3]))}`;
    quoteParts.push(isoMatch[0]);
  }

  if (!dateYmd) {
    const mdMatch = text.match(/(\d{1,2})月(\d{1,2})[日号]/);
    if (mdMatch) {
      const mo = Number(mdMatch[1]);
      const da = Number(mdMatch[2]);
      let yr = refY;
      if (mo < refM - 6) yr += 1;
      dateYmd = `${yr}-${pad2(mo)}-${pad2(da)}`;
      quoteParts.push(mdMatch[0]);
    }
  }

  if (!dateYmd) {
    const relDay = text.match(/(今天|今日|明天|明日|后天)/);
    if (relDay) {
      const offset =
        relDay[1] === "今天" || relDay[1] === "今日"
          ? 0
          : relDay[1] === "明天" || relDay[1] === "明日"
            ? 1
            : 2;
      dateYmd = formatLocalDate(new Date(refY, refM - 1, refD + offset));
      quoteParts.push(relDay[1]);
    }
  }

  if (!dateYmd) {
    const relWeek = text.match(/(下下周|下周|本周|这周|周|星期)([一二三四五六日天])/);
    if (relWeek) {
      const prefix = relWeek[1];
      const targetDow = WEEKDAY_MAP[relWeek[2]];
      const monday = getMondayStart(refDate);
      const isoOffset = targetDow === 0 ? 6 : targetDow - 1;
      let weekShift = 0;
      if (prefix === "下周") weekShift = 7;
      else if (prefix === "下下周") weekShift = 14;
      else if (prefix === "周" || prefix === "星期") {
        const currentIso = refDate.getDay() === 0 ? 6 : refDate.getDay() - 1;
        weekShift = isoOffset < currentIso ? 7 : 0;
      }
      dateYmd = formatLocalDate(
        new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + weekShift + isoOffset)
      );
      quoteParts.push(relWeek[0]);
    }
  }

  let startTime: string | null = null;
  let endTime: string | null = null;
  const rangeMatch = text.match(/(\d{1,2}):(\d{2})\s*[-~—至到]\s*(\d{1,2}):(\d{2})/);
  if (rangeMatch) {
    startTime = `${pad2(Number(rangeMatch[1]))}:${rangeMatch[2]}`;
    endTime = `${pad2(Number(rangeMatch[3]))}:${rangeMatch[4]}`;
    quoteParts.push(rangeMatch[0]);
  } else {
    const singleClock = text.match(/(\d{1,2}):(\d{2})/);
    if (singleClock) {
      startTime = `${pad2(Number(singleClock[1]))}:${singleClock[2]}`;
      quoteParts.push(singleClock[0]);
    } else {
      const cnClock = text.match(/(上午|下午|晚上|晚|中午)?\s*(\d{1,2})\s*点(?:\s*(\d{1,2})\s*分|半)?/);
      if (cnClock) {
        let h = Number(cnClock[2]);
        const period = cnClock[1] ?? "";
        if ((period === "下午" || period === "晚上" || period === "晚") && h < 12) {
          h += 12;
        }
        const m = cnClock[0].includes("半") ? 30 : cnClock[3] ? Number(cnClock[3]) : 0;
        startTime = `${pad2(h)}:${pad2(m)}`;
        quoteParts.push(cnClock[0]);
      }
    }
  }

  return {
    dateYmd,
    startTime,
    endTime,
    quote: quoteParts.length > 0 ? quoteParts.join(" ") : null,
  };
}

function extractLocation(text: string): string | null {
  const m = text.match(/(?:地点|教室|会议室|会场|考场)\s*[:：为在]?\s*([^\n，。,;；]{2,40})/);
  if (m) return m[1].trim();
  const inPlace = text.match(
    /在\s*([\u4e00-\u9fa5A-Za-z0-9-]+(?:报告厅|教学楼|实验楼|产研楼|教室|会议室|礼堂|广场|体育馆|[A-Za-z]?\d{3,4}))/
  );
  return inPlace ? inPlace[1].trim() : null;
}

function extractBaseSubject(rawText: string): string {
  const subjMatch = rawText.match(/(?:^|\n)(?:主题|标题|Subject)\s*[:：]\s*([^\n]+)/i);
  const raw = subjMatch
    ? subjMatch[1].trim()
    : rawText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .find((l) => l.length > 0) ?? "校园通知";
  return (
    raw
      .replace(/^(?:【[^】]{1,12}】|\[[^\]]{1,12}\])\s*/g, "")
      .replace(/^(?:关于|通知[:：]?)\s*/, "")
      .slice(0, 48)
      .trim() || "校园通知"
  );
}

function inferTagsAndKind(
  text: string,
  allowedTagNames: readonly string[]
): { intent: NoticeIntent; kind: EventKind; tags: string[] } {
  const allowed = new Set(allowedTagNames);
  const tags: string[] = [];
  const pickTag = (name: string) => {
    if (allowed.has(name) && !tags.includes(name)) tags.push(name);
  };

  if (/(?:考试|测验|期中|期末|补考|答辩|调课|补课)/.test(text)) {
    pickTag("课程");
    return { intent: "event", kind: "event", tags };
  }
  if (/(?:讲座|报告会|学术报告|seminar|沙龙|论坛|宣讲|分享会)/i.test(text)) {
    pickTag("讲座");
    return { intent: "event", kind: "event", tags };
  }
  if (/(?:作业|实验报告|lab|论文|截稿)/i.test(text)) {
    pickTag("作业");
    return { intent: "ddl", kind: "task", tags };
  }
  if (/(?:问卷|填报|评教|奖学金|公示|教务|辅导员)/.test(text)) {
    pickTag("行政");
    return { intent: "admin", kind: "task", tags };
  }
  if (/(?:报名|活动|比赛|竞赛|黑客松|志愿|招新)/.test(text)) {
    pickTag("活动");
    const isDeadline = /(?:报名截止|截止|提交)/.test(text);
    return { intent: isDeadline ? "ddl" : "event", kind: isDeadline ? "task" : "event", tags };
  }
  return { intent: "event", kind: "event", tags };
}

function detectCourseName(text: string, courses: readonly string[]): string | null {
  for (const course of courses) {
    if (course && text.includes(course)) return course;
  }
  const book = text.match(/《([^》]{2,24})》/);
  return book ? book[1].trim() : null;
}

/**
 * Deterministic local notice parser used when cloud AI is disabled, disallowed for an email source,
 * or unconfigured. Resolves relative dates against `referenceDateStr` (e.g., email sent date)
 * and splits registration-deadline + event-start clauses into separate confirmable candidates.
 */
export function parseNoticeLocally(
  rawText: string,
  courses: readonly string[],
  eventTags: readonly EventTag[],
  referenceDateStr: string
): ValidatedNoticeItem[] {
  const clean = rawText.trim();
  if (!clean) return [];

  const allowedTagNames = eventTags.map((t) => t.name);
  const baseTitle = extractBaseSubject(clean);
  const location = extractLocation(clean);
  const detectedCourse = detectCourseName(clean, courses);
  const rawOutputs: RawNoticeModelOutput[] = [];

  const clauses = clean
    .split(/[。；;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const regClause = clauses.find(
    (c) =>
      /(?:报名截止|报名时间|截止报名|截稿|提交截止)/.test(c) &&
      resolveRelativeDateExpression(c, referenceDateStr).dateYmd !== null
  );
  const eventClause = clauses.find(
    (c) =>
      c !== regClause &&
      /(?:活动时间|正式开始|正式比赛|讲座时间|举办|举行|开讲|开始|开赛|开展)/.test(c) &&
      resolveRelativeDateExpression(c, referenceDateStr).dateYmd !== null
  );

  if (regClause && eventClause) {
    const regTime = resolveRelativeDateExpression(regClause, referenceDateStr);
    const evtTime = resolveRelativeDateExpression(eventClause, referenceDateStr);
    const regDue = regTime.dateYmd ? `${regTime.dateYmd} ${regTime.startTime ?? "23:59"}` : null;
    const evtStart = evtTime.dateYmd
      ? evtTime.startTime
        ? `${evtTime.dateYmd} ${evtTime.startTime}`
        : evtTime.dateYmd
      : null;
    const evtEnd =
      evtTime.dateYmd && evtTime.endTime ? `${evtTime.dateYmd} ${evtTime.endTime}` : null;
    const inferredTags = inferTagsAndKind(clean, allowedTagNames).tags;
    const tags =
      inferredTags.length > 0 ? inferredTags : allowedTagNames.includes("活动") ? ["活动"] : [];

    rawOutputs.push(
      {
        intent: "ddl",
        kind: "task",
        tags,
        title: baseTitle.includes("报名") ? baseTitle : `${baseTitle}（报名截止）`,
        course_or_org: null,
        time_quote: regTime.quote,
        due_datetime: regDue,
        start_datetime: null,
        end_datetime: null,
        location_or_link: location,
        confidence: 0.88,
        needs_review: false,
        missing_fields: regDue ? [] : ["due_datetime"],
        reason: "本地解析：提取到报名截止时间",
      },
      {
        intent: "event",
        kind: "event",
        tags,
        title: baseTitle,
        course_or_org: null,
        time_quote: evtTime.quote,
        due_datetime: evtStart,
        start_datetime: evtTime.startTime ? evtStart : null,
        end_datetime: evtEnd,
        location_or_link: location,
        confidence: 0.88,
        needs_review: false,
        missing_fields: evtStart ? [] : ["due_datetime"],
        reason: "本地解析：提取到活动开始时间",
      }
    );
  } else {
    const rescheduleText =
      clauses.find((c) => /(?:改期|调整至|改到|改为|延期至|顺延至|推迟到|变更为)/.test(c)) ??
      clean;
    const afterTarget = rescheduleText.replace(
      /^.*?(?:调整至|改到|改为|延期至|顺延至|推迟到|变更为)/,
      ""
    );
    const parsedAfter = resolveRelativeDateExpression(afterTarget, referenceDateStr);
    const timeInfo =
      parsedAfter.dateYmd !== null
        ? parsedAfter
        : resolveRelativeDateExpression(clean, referenceDateStr);

    const { intent, kind, tags } = inferTagsAndKind(clean, allowedTagNames);
    const dueDatetime = timeInfo.dateYmd
      ? timeInfo.startTime
        ? `${timeInfo.dateYmd} ${timeInfo.startTime}`
        : kind === "task"
          ? `${timeInfo.dateYmd} 23:59`
          : timeInfo.dateYmd
      : null;
    const startDatetime =
      timeInfo.dateYmd && timeInfo.startTime ? `${timeInfo.dateYmd} ${timeInfo.startTime}` : null;
    const endDatetime =
      timeInfo.dateYmd && timeInfo.endTime ? `${timeInfo.dateYmd} ${timeInfo.endTime}` : null;

    rawOutputs.push({
      intent,
      kind,
      tags,
      title: baseTitle,
      course_or_org: intent === "ddl" && tags.includes("作业") ? detectedCourse : null,
      time_quote: timeInfo.quote,
      due_datetime: dueDatetime,
      start_datetime: kind === "event" ? startDatetime : null,
      end_datetime: kind === "event" ? endDatetime : null,
      location_or_link: location,
      confidence: dueDatetime ? 0.86 : 0.65,
      needs_review: !dueDatetime,
      missing_fields: dueDatetime ? [] : ["due_datetime"],
      reason: /(?:改期|调整至|改到|延期|推迟)/.test(clean)
        ? "本地解析：识别到时间调整通知"
        : "本地规则解析提取",
    });
  }

  return rawOutputs.map((parsed) => ({
    parsed,
    validationWarnings: postValidateNotice(parsed, clean, referenceDateStr, allowedTagNames),
  }));
}
