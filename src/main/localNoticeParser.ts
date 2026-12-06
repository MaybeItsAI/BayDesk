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

function normalizeLocalParserText(raw: string): string {
  return raw
    .replace(/[\uFF10-\uFF19\uFF21-\uFF3A\uFF41-\uFF5A]/g, (ch) =>
      String.fromCharCode(ch.charCodeAt(0) - 0xfee0)
    )
    .replace(/(\d)\s+([年月日号点分时])/g, "$1$2")
    .replace(/([年月])\s+(\d)/g, "$1$2")
    .replace(/(\d{4})\s*[．.]\s*(\d{1,2})\s*[．.]\s*(\d{1,2})/g, "$1.$2.$3")
    .replace(/(?<!\d)([0-2])\s+(\d)\s*[:：]\s*(\d)\s*(\d)/g, "$1$2:$3$4")
    .replace(/(\d{1,2})\s*[:：]\s*(\d)\s*(\d)/g, "$1:$2$3")
    .replace(/(\d{1,2}:\d{2})\s*[一—–~\-．·.]\s*(\d{1,2}:\d{2})/g, "$1-$2");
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

export function resolveRelativeDateExpression(
  rawText: string,
  referenceDateStr: string
): {
  dateYmd: string | null;
  startTime: string | null;
  endTime: string | null;
  quote: string | null;
} {
  const text = normalizeLocalParserText(rawText);
  const [refY, refM, refD] = referenceDateStr.split("-").map(Number);
  const refDate = new Date(refY, refM - 1, refD);

  let dateYmd: string | null = null;
  const quoteParts: string[] = [];

  const isoMatch = text.match(/(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})[日号]?/);
  if (isoMatch) {
    const mo = Number(isoMatch[2]);
    const da = Number(isoMatch[3]);
    if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
      dateYmd = `${isoMatch[1]}-${pad2(mo)}-${pad2(da)}`;
      quoteParts.push(isoMatch[0]);
    }
  }

  if (!dateYmd) {
    const mdMatch = text.match(/(\d{1,2})月(\d{1,2})[日号]/);
    if (mdMatch) {
      const mo = Number(mdMatch[1]);
      const da = Number(mdMatch[2]);
      if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
        let yr = refY;
        if (mo < refM - 6) yr += 1;
        dateYmd = `${yr}-${pad2(mo)}-${pad2(da)}`;
        quoteParts.push(mdMatch[0]);
      }
    }
  }

  if (!dateYmd) {
    const slashMd = text.match(/(?<![\dA-Za-z./])(\d{1,2})\/(\d{1,2})(?![\d./])/);
    if (slashMd) {
      const mo = Number(slashMd[1]);
      const da = Number(slashMd[2]);
      if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
        let yr = refY;
        if (mo < refM - 6) yr += 1;
        dateYmd = `${yr}-${pad2(mo)}-${pad2(da)}`;
        quoteParts.push(slashMd[0]);
      }
    }
  }

  if (!dateYmd) {
    const dotMd = text.match(
      /(?:^|[\s于:：（(【\[])(\d{1,2})\.(\d{1,2})(?=\s*(?:周|星期|日|号|\(|（|上午|下午|晚上|晚|早|$))/
    );
    if (dotMd) {
      const mo = Number(dotMd[1]);
      const da = Number(dotMd[2]);
      if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
        let yr = refY;
        if (mo < refM - 6) yr += 1;
        dateYmd = `${yr}-${pad2(mo)}-${pad2(da)}`;
        quoteParts.push(`${dotMd[1]}.${dotMd[2]}`);
      }
    }
  }

  if (!dateYmd) {
    const relDay = text.match(/(今天|今日|今晚|今早|明天|明日|明晚|明早|后天|后晚|后早)/);
    if (relDay) {
      const token = relDay[1];
      const offset = token.startsWith("今") ? 0 : token.startsWith("明") ? 1 : 2;
      dateYmd = formatLocalDate(new Date(refY, refM - 1, refD + offset));
      quoteParts.push(token);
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

  const pushClockQuote = (clockQuote: string) => {
    const cleanQuote = clockQuote.trim();
    const prev = quoteParts[quoteParts.length - 1];
    if (prev && cleanQuote.length > 1 && prev.endsWith(cleanQuote[0])) {
      quoteParts[quoteParts.length - 1] = `${prev}${cleanQuote.slice(1)}`;
    } else {
      quoteParts.push(cleanQuote);
    }
  };

  const rangeMatch = text.match(
    /(下午|晚上|晚)?\s*(\d{1,2}):(\d{2})\s*[-~—–至到]\s*(\d{1,2}):(\d{2})/
  );
  if (rangeMatch) {
    let sh = Number(rangeMatch[2]);
    let eh = Number(rangeMatch[4]);
    const period = rangeMatch[1] ?? "";
    if ((period === "下午" || period === "晚上" || period === "晚") && sh < 12) {
      sh += 12;
      if (eh < 12) eh += 12;
    }
    if (sh <= 23 && eh <= 23) {
      startTime = `${pad2(sh)}:${rangeMatch[3]}`;
      endTime = `${pad2(eh)}:${rangeMatch[5]}`;
      pushClockQuote(rangeMatch[0]);
    }
  } else {
    const dotRange = text.match(
      /(?<![\d.])([01]?\d|2[0-3])\.([0-5]\d)\s*[-~—–至到]\s*([01]?\d|2[0-3])\.([0-5]\d)(?![\d.])/
    );
    if (dotRange) {
      startTime = `${pad2(Number(dotRange[1]))}:${dotRange[2]}`;
      endTime = `${pad2(Number(dotRange[3]))}:${dotRange[4]}`;
      pushClockQuote(dotRange[0]);
    } else {
      const singleClock = text.match(/(下午|晚上|晚)?\s*(\d{1,2}):(\d{2})/);
      if (singleClock) {
        let h = Number(singleClock[2]);
        const m = Number(singleClock[3]);
        const period = singleClock[1] ?? "";
        if ((period === "下午" || period === "晚上" || period === "晚") && h < 12) {
          h += 12;
        }
        if (h <= 23 && m <= 59) {
          startTime = `${pad2(h)}:${pad2(m)}`;
          pushClockQuote(singleClock[0]);
        }
      } else {
        const cnClock = text.match(
          /(上午|下午|晚上|晚|中午|早上|早)?\s*(\d{1,2})\s*点(?:\s*(\d{1,2})\s*分|半)?/
        );
        if (cnClock) {
          let h = Number(cnClock[2]);
          const period = cnClock[1] ?? "";
          if ((period === "下午" || period === "晚上" || period === "晚") && h < 12) {
            h += 12;
          }
          const m = cnClock[0].includes("半") ? 30 : cnClock[3] ? Number(cnClock[3]) : 0;
          if (h <= 23 && m <= 59) {
            startTime = `${pad2(h)}:${pad2(m)}`;
            pushClockQuote(cnClock[0]);
          }
        }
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

function stripTrailingSignatureDateLines(text: string): string {
  const lines = text.split(/\r?\n/);
  const nonEmptyIndices: number[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i].trim()) nonEmptyIndices.push(i);
  }
  if (nonEmptyIndices.length < 4) return text;
  const lastIdx = nonEmptyIndices[nonEmptyIndices.length - 1];
  const lastLine = lines[lastIdx].trim();
  if (/^\d{4}\s*[年./-]\s*\d{1,2}\s*[月./-]\s*\d{1,2}\s*[日号]?$/.test(lastLine)) {
    return [...lines.slice(0, lastIdx), ...lines.slice(lastIdx + 1)].join("\n");
  }
  return text;
}

function extractStartEndPair(
  text: string,
  referenceDateStr: string
): {
  dateYmd: string;
  startTime: string | null;
  endTime: string | null;
  endDateYmd: string | null;
  quote: string | null;
} | null {
  const startLine = text.match(/开始时间[ \t]*[:：][ \t]*([^\n]+)/);
  const endLine = text.match(/结束时间[ \t]*[:：][ \t]*([^\n]+)/);
  if (!startLine || !endLine) return null;
  const st = resolveRelativeDateExpression(startLine[1], referenceDateStr);
  const et = resolveRelativeDateExpression(endLine[1], referenceDateStr);
  if (!st.dateYmd) return null;
  return {
    dateYmd: st.dateYmd,
    startTime: st.startTime,
    endTime: et.startTime,
    endDateYmd: et.dateYmd ?? st.dateYmd,
    quote: st.quote,
  };
}

function extractAdjacentDateTimePair(
  text: string,
  referenceDateStr: string
): {
  dateYmd: string;
  startTime: string;
  endTime: string | null;
  quote: string | null;
} | null {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  for (let i = 0; i < lines.length; i += 1) {
    const windowText = i + 1 < lines.length ? `${lines[i]} ${lines[i + 1]}` : lines[i];
    const parsed = resolveRelativeDateExpression(windowText, referenceDateStr);
    if (parsed.dateYmd && parsed.startTime) {
      return {
        dateYmd: parsed.dateYmd,
        startTime: parsed.startTime,
        endTime: parsed.endTime,
        quote: parsed.quote,
      };
    }
  }
  return null;
}

function extractLabeledTimeBlock(
  text: string,
  referenceDateStr: string
): {
  dateYmd: string | null;
  startTime: string | null;
  endTime: string | null;
  quote: string | null;
} | null {
  const labelRe =
    /(?:活动时间|演出时间|讲座时间|会议时间|考试时间|开始时间|时间地点|时间)[ \t]*[:：][ \t]*([^\n]*)(?:\n([^\n]*))?(?:\n([^\n]*))?/g;
  for (const match of text.matchAll(labelRe)) {
    const parts = [match[1]?.trim() ?? ""];
    for (const extra of [match[2], match[3]]) {
      const trimmed = extra?.trim() ?? "";
      if (!trimmed) continue;
      if (/^(?:活动地点|演出地点|地点|考场|主讲|分享|内容|参与|招募|组织|发布)/.test(trimmed)) {
        break;
      }
      parts.push(trimmed);
      if (parts.join(" ").match(/\d{1,2}:\d{2}/)) break;
    }
    const candidate = parts.filter(Boolean).join(" ");
    if (!candidate) continue;
    const parsed = resolveRelativeDateExpression(candidate, referenceDateStr);
    if (parsed.dateYmd) {
      return parsed;
    }
  }
  return null;
}

function extractLocation(text: string): string | null {
  const labeled = text.match(
    /(?:活动地点|演出地点|地点|教室|会议室|会场|考场)[ \t]*[:：为在]?[ \t]*([^\n，。,;；]{2,40})/
  );
  if (labeled) {
    const val = labeled[1].trim();
    if (!/^\d{1,2}月\d{1,2}[日号]/.test(val)) {
      return val;
    }
  }

  const meeting = text.match(
    /((?:腾讯会议|飞书会议|钉钉会议|Zoom|Teams|线上会议)(?:号|ID)?\s*[:：]?\s*[A-Za-z0-9 -]{6,22}|会议号\s*[:：]?\s*[0-9 -]{7,22})/i
  );
  if (meeting) return meeting[1].trim();

  const url = text.match(/https?:\/\/[^\s<>()（）[\]【】"'，。；;、]+/i);
  if (url) return url[0].replace(/[.,;:!?)]+$/, "");

  const placeNoun = text.match(
    /(?:在|至|到)\s*((?:(?![在至到])[\u4e00-\u9fa5A-Za-z0-9-]){0,16}(?:报告厅|教学楼|实验楼|产研楼|行政楼|综合楼|图书馆|教室|会议室|礼堂|广场|体育馆|中心大厅|大厅|机房|实验室|学工办|办公室|活动中心)(?:[A-Za-z]?\d{2,4})?)/
  );
  if (placeNoun) return placeNoun[1].trim();

  const roomCode = text.match(
    /(?:在|至|到)\s*((?:(?![在至到])[\u4e00-\u9fa5]){0,12}[A-Za-z]{1,2}\d{3,4}(?:报告厅|教室|室)?)/
  );
  if (roomCode) return roomCode[1].trim();

  const bareCampusRoom = text.match(
    /((?:教学楼|实验楼|产研楼|行政楼|综合楼|创客中心|图书馆|学生活动中心|活动中心|体育馆)\s*(?:[A-Za-z]{1,2}\d{2,4}|[一二三四五六七八九十\d]+楼|中庭|门口|报告厅|外舞台|大厅|室))/
  );
  return bareCampusRoom ? bareCampusRoom[1].trim() : null;
}

function isBoilerplateHeaderLine(line: string): boolean {
  const compact = line.replace(/\s+/g, "");
  if (compact.length <= 2) return true;
  if (/^(?:大湾区大学|GreatBay|reatBay|University|niversity|GBU|大湾区大学学生工作部|产业大咖\+?讲堂系列活动)$/i.test(compact)) {
    return true;
  }
  const hasCjk = /[\u4e00-\u9fff]/.test(compact);
  if (!hasCjk && compact.length < 24) return true;
  return false;
}

function cleanTitleLine(raw: string): string {
  const withoutEmoji = raw
    .replace(/^[\u{1F300}-\u{1FAFF}\u2600-\u27BF✨📢📌📅⚠⭐✅👥🕔📍\s]+/u, "")
    .trim();

  const fullBracket = withoutEmoji.match(/^(?:【([^】]+)】|\[([^\]]+)\])$/);
  if (fullBracket) {
    const inner = (fullBracket[1] ?? fullBracket[2] ?? "").trim();
    const cleanedInner = inner
      .replace(/^(?:通知|活动通知|招募通知|报名通知|讲座通知|延期通知|调课通知|补发通知)\s*[｜|：:]\s*/, "")
      .replace(/^(?:关于)\s*/, "")
      .trim();
    return (cleanedInner || inner).slice(0, 48);
  }

  const stripped = withoutEmoji
    .replace(/^(?:【[^】]{1,12}】|\[[^\]]{1,12}\])\s*/g, "")
    .replace(/^(?:关于|通知[:：]?)\s*/, "")
    .slice(0, 48)
    .trim();
  return stripped || withoutEmoji.slice(0, 48).trim() || "校园通知";
}

function extractBaseSubject(rawText: string): string {
  const subjMatch = rawText.match(/(?:^|\n)(?:主题|标题|Subject)\s*[:：]\s*([^\n]+)/i);
  if (subjMatch && subjMatch[1].trim()) {
    return cleanTitleLine(subjMatch[1].trim());
  }

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const preferred = lines.find((l) => !isBoilerplateHeaderLine(l)) ?? lines[0] ?? "校园通知";
  return cleanTitleLine(preferred);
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

  if (/(?:考试|测验|补考|答辩|调课|补课|随堂考)/.test(text)) {
    pickTag("课程");
    return { intent: "event", kind: "event", tags };
  }
  if (/(?:志愿者招募|招募.{0,10}志愿者|寒招志愿者|工作人员招募|主持人招募|社团招新)/.test(text)) {
    pickTag("活动");
    return { intent: "event", kind: "event", tags };
  }
  if (/(?:讲座|讲堂|报告会|学术报告|seminar|forum|沙龙|论坛|宣讲|分享会|工作坊|主讲|主持人|议题分享|读书会|培训|企业导师)/i.test(text)) {
    pickTag("讲座");
    return { intent: "event", kind: "event", tags };
  }
  const hasHomeworkPaper =
    /论文/.test(text) && !/(?:出版|发表|中英文论文|数十篇|代表作)/.test(text);
  if (/(?:作业|实验报告|(?<![A-Za-z])lab(?![A-Za-z])|截稿|习题)/i.test(text) || hasHomeworkPaper) {
    pickTag("作业");
    return { intent: "ddl", kind: "task", tags };
  }
  if (/(?:问卷|填报|评教|奖学金|公示|教务|辅导员|统计表|申请书|申报|情况登记|信息共享表)/.test(text)) {
    pickTag("行政");
    return { intent: "admin", kind: "task", tags };
  }
  if (/(?:报名|活动|比赛|竞赛|黑客松|志愿|招新|招募|演出|展演|剧场|打卡|拍摄|拍立得|参观|手作|体验日|晚会|动员大会)/.test(text)) {
    pickTag("活动");
    const isDeadline = /(?:报名截止|截止|提交)/.test(text);
    return { intent: isDeadline ? "ddl" : "event", kind: isDeadline ? "task" : "event", tags };
  }
  if (/(?:期中|期末)/.test(text)) {
    pickTag("课程");
    return { intent: "event", kind: "event", tags };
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

export function parseNoticeLocally(
  rawText: string,
  courses: readonly string[],
  eventTags: readonly EventTag[],
  referenceDateStr: string
): ValidatedNoticeItem[] {
  const clean = normalizeLocalParserText(rawText.trim());
  if (!clean) return [];

  const bodyText = stripTrailingSignatureDateLines(clean);
  const allowedTagNames = eventTags.map((t) => t.name);
  const baseTitle = extractBaseSubject(bodyText);
  const location = extractLocation(bodyText);
  const detectedCourse = detectCourseName(bodyText, courses);
  const rawOutputs: RawNoticeModelOutput[] = [];

  const clauses = bodyText
    .split(/[。；;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const regClause = clauses.find(
    (c) =>
      /(?:报名截止|报名时间|截止报名|截稿|提交截止|前完成报名|前报名|报名链接填写)/.test(c) &&
      resolveRelativeDateExpression(c, referenceDateStr).dateYmd !== null
  );
  const eventClause = clauses.find(
    (c) =>
      c !== regClause &&
      /(?:活动时间|演出时间|正式开始|正式比赛|讲座时间|举办|举行|开讲|开始|开赛|开展|时间\s*[:：])/.test(
        c
      ) &&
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
    const inferredTags = inferTagsAndKind(bodyText, allowedTagNames).tags;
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
    const rescheduleClause = clauses.find((c) =>
      /(?:改期|调整至|改到|改为|延期至|顺延至|推迟到|变更为)/.test(c)
    );
    let timeInfo: {
      dateYmd: string | null;
      startTime: string | null;
      endTime: string | null;
      endDateYmd?: string | null;
      quote: string | null;
    };

    if (rescheduleClause) {
      const afterTarget = rescheduleClause.replace(
        /^.*?(?:调整至|改到|改为|延期至|顺延至|推迟到|变更为)/,
        ""
      );
      const parsedAfter = resolveRelativeDateExpression(afterTarget, referenceDateStr);
      timeInfo =
        parsedAfter.dateYmd !== null
          ? parsedAfter
          : resolveRelativeDateExpression(bodyText, referenceDateStr);
    } else {
      const startEndPair = extractStartEndPair(bodyText, referenceDateStr);
      if (startEndPair) {
        timeInfo = startEndPair;
      } else {
        const labeled = extractLabeledTimeBlock(bodyText, referenceDateStr);
        if (labeled) {
          timeInfo = labeled;
        } else {
          const adjacent = extractAdjacentDateTimePair(bodyText, referenceDateStr);
          const whole = resolveRelativeDateExpression(bodyText, referenceDateStr);
          if (adjacent && (!whole.dateYmd || whole.dateYmd < referenceDateStr || !whole.startTime)) {
            timeInfo = adjacent;
          } else {
            timeInfo = whole;
          }
        }
      }
    }

    const { intent, kind, tags } = inferTagsAndKind(bodyText, allowedTagNames);
    const dueDatetime = timeInfo.dateYmd
      ? timeInfo.startTime
        ? `${timeInfo.dateYmd} ${timeInfo.startTime}`
        : kind === "task"
          ? `${timeInfo.dateYmd} 23:59`
          : timeInfo.dateYmd
      : null;
    const startDatetime =
      timeInfo.dateYmd && timeInfo.startTime ? `${timeInfo.dateYmd} ${timeInfo.startTime}` : null;
    const endDatePart = timeInfo.endDateYmd ?? timeInfo.dateYmd;
    const endDatetime =
      endDatePart && timeInfo.endTime ? `${endDatePart} ${timeInfo.endTime}` : null;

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
      reason: /(?:改期|调整至|改到|延期|推迟)/.test(bodyText)
        ? "本地解析：识别到时间调整通知"
        : "本地规则解析提取",
    });
  }

  return rawOutputs.map((parsed) => ({
    parsed,
    validationWarnings: postValidateNotice(parsed, clean, referenceDateStr, allowedTagNames),
  }));
}
