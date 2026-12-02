import { resolveEventKind } from "../shared/eventModel.ts";
import type { EventKind, EventTag, FileCategory, NoticeIntent } from "../shared/types";

export interface RawNoticeModelOutput {
  intent: NoticeIntent;
  kind?: EventKind;
  tags?: string[];
  title: string;
  course_or_org: string | null;
  time_quote?: string | null;
  due_datetime: string | null;
  start_datetime?: string | null;
  end_datetime?: string | null;
  location_or_link: string | null;
  ocr_text?: string | null;
  confidence: number;
  needs_review: boolean;
  missing_fields: string[];
  reason: string;
}

export interface ValidatedNoticeItem {
  parsed: RawNoticeModelOutput;
  validationWarnings: string[];
}

export interface RawFileModelOutput {
  course: string | null;
  file_type: FileCategory;
  topic_slug: string;
  suggested_filename: string;
  confidence: number;
  needs_review: boolean;
  reason: string;
}

export interface AiRuntimeConfig {
  baseUrl: string;
  model: string;
  apiKey: string;
}

export interface EngineCallResult<T> {
  blockedByPrivacy: boolean;
  privacyReason?: string;
  parsed: T | null;
  parsedItems?: Array<{ parsed: T; validationWarnings: string[] }>;
  ocrText?: string;
  validationWarnings: string[];
  latencyMs: number;
  error?: string;
}

const WEEKDAYS_ZH = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

export function formatLocalDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function getMondayStart(d: Date): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = copy.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  copy.setDate(copy.getDate() + diff);
  return copy;
}

export function buildCalendarLookupTable(referenceDateStr: string): string {
  const [y, m, d] = referenceDateStr.split("-").map(Number);
  const ref = new Date(y, m - 1, d);
  const thisWeekMonday = getMondayStart(ref);
  const lines: string[] = [];

  for (let i = 0; i < 14; i++) {
    const cur = new Date(y, m - 1, d + i);
    const dateStr = formatLocalDate(cur);
    const wd = WEEKDAYS_ZH[cur.getDay()];
    const curMonday = getMondayStart(cur);
    const weekDiff = Math.round(
      (curMonday.getTime() - thisWeekMonday.getTime()) / (7 * 24 * 3600 * 1000)
    );

    const labels: string[] = [];
    if (i === 0) labels.push("今天");
    if (i === 1) labels.push("明天");
    if (i === 2) labels.push("后天");
    if (weekDiff === 0) labels.push(`本${wd}`, `这${wd}`);
    else if (weekDiff === 1) labels.push(`下${wd}`);
    else if (weekDiff === 2) labels.push(`下下${wd}`);

    lines.push(`- ${dateStr} (${wd}): ${labels.join(" / ")}`);
  }
  return lines.join("\n");
}

/**
 * Local privacy guardrail — runs strictly on device BEFORE any external API call.
 */
export function detectSensitiveContent(text: string): {
  sensitive: boolean;
  reason?: string;
} {
  const patterns: Array<{ regex: RegExp; reason: string }> = [
    { regex: /\bghp_[A-Za-z0-9]{20,}\b/, reason: "检测到 GitHub Access Token" },
    { regex: /\bsk-[A-Za-z0-9_-]{20,}\b/, reason: "检测到 API Secret Key (sk-...)" },
    { regex: /\bAKIA[0-9A-Z]{16}\b/, reason: "检测到云服务 Access Key" },
    { regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----/, reason: "检测到私钥文件片段" },
    {
      regex: /(?:密码|口令|password|passwd|pin码)\s*[:：是=为]?\s*[A-Za-z0-9!@#$%^&*_.-]{4,}/i,
      reason: "检测到疑似明文密码",
    },
    {
      regex: /\b(?:\d[ -]*?){16,19}\b/,
      reason: "检测到疑似银行卡号或长敏感数字串",
    },
  ];

  for (const p of patterns) {
    if (p.regex.test(text)) {
      return { sensitive: true, reason: p.reason };
    }
  }
  return { sensitive: false };
}

export function isLikelyVisionModel(modelName: string): boolean {
  const lower = modelName.trim().toLowerCase();
  if (!lower) return false;
  return (
    lower.includes("gpt-4o") ||
    lower.includes("gpt-4.1") ||
    lower.includes("gpt-5") ||
    lower.includes("gemini") ||
    lower.includes("-vl") ||
    lower.includes("vision") ||
    lower.includes("glm-4v") ||
    lower.includes("claude-3") ||
    lower.includes("claude-4") ||
    lower.includes("claude-sonnet") ||
    lower.includes("claude-opus") ||
    lower.includes("kimi-latest")
  );
}

function stripJsonPayload(text: string): string {
  let cleaned = text.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) cleaned = fenceMatch[1].trim();
  const firstObj = cleaned.indexOf("{");
  const firstArr = cleaned.indexOf("[");
  if (firstArr !== -1 && (firstObj === -1 || firstArr < firstObj)) {
    const lastArr = cleaned.lastIndexOf("]");
    if (lastArr > firstArr) return cleaned.slice(firstArr, lastArr + 1);
  }
  const lastObj = cleaned.lastIndexOf("}");
  if (firstObj !== -1 && lastObj !== -1 && lastObj > firstObj) {
    cleaned = cleaned.slice(firstObj, lastObj + 1);
  }
  return cleaned;
}

type LlmUserContent =
  | string
  | Array<
      | { type: "text"; text: string }
      | { type: "image_url"; image_url: { url: string } }
    >;

async function callLlm(
  config: AiRuntimeConfig,
  systemPrompt: string,
  userContent: LlmUserContent
): Promise<{ content: string; latencyMs: number }> {
  const start = performance.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 35_000);

  try {
    if (!config.apiKey.trim()) {
      throw new Error("尚未配置 API Key，请先在「设置 → 接口」中填写 API Key。");
    }

    const url = `${config.baseUrl.replace(/\/$/, "")}/chat/completions`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey.trim()}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: config.model,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userContent },
        ],
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      if (res.status === 401) {
        throw new Error("API Key 无效或已过期（HTTP 401），请在「设置 → 接口」中检查密钥。");
      }
      if (res.status === 402) {
        throw new Error("API 账户余额不足（HTTP 402），请检查对应服务商控制台额度。");
      }
      throw new Error(`API 返回 HTTP ${res.status}: ${errText.slice(0, 200)}`);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return {
      content: data.choices?.[0]?.message?.content ?? "",
      latencyMs: Math.round(performance.now() - start),
    };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error("请求超时（超过 35 秒），请检查网络连接或 API 服务状态。");
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Local deterministic validation + anti-hallucination + strict tag whitelist guardrail.
 */
export function postValidateNotice(
  parsed: RawNoticeModelOutput,
  originalText: string,
  referenceDateStr: string,
  allowedTagNames?: string[]
): string[] {
  const warnings: string[] = [];
  if (!Array.isArray(parsed.missing_fields)) {
    parsed.missing_fields = [];
  }

  // Strict Tag Whitelist Guardrail: AI can NEVER attach any tag outside user's configured list
  const rawTags = Array.isArray(parsed.tags)
    ? parsed.tags.map((t) => String(t).trim()).filter(Boolean)
    : [];
  if (allowedTagNames !== undefined) {
    const allowedSet = new Set(allowedTagNames.map((t) => t.trim()).filter(Boolean));
    const filtered: string[] = [];
    for (const tag of rawTags) {
      if (allowedSet.has(tag) && !filtered.includes(tag)) {
        filtered.push(tag);
      }
      if (filtered.length >= 2) break;
    }
    parsed.tags = filtered;
  } else {
    parsed.tags = Array.from(new Set(rawTags)).slice(0, 2);
  }

  if (typeof parsed.course_or_org === "string") {
    const trimmedOrg = parsed.course_or_org.trim();
    parsed.course_or_org = trimmedOrg.length > 0 ? trimmedOrg : null;
  }

  parsed.kind = resolveEventKind({
    kind: parsed.kind === "task" || parsed.kind === "event" ? parsed.kind : undefined,
    intent: parsed.intent,
    tags: parsed.tags ?? [],
    title: parsed.title ?? "",
    startDatetime: parsed.start_datetime ?? null,
    endDatetime: parsed.end_datetime ?? null,
  });

  if (parsed.intent === "ignore") {
    parsed.needs_review = false;
    return warnings;
  }

  // Anti-hallucination grounding check: if model produced a date, verify it cited real text
  if (parsed.due_datetime && originalText.trim()) {
    const quote = (parsed.time_quote ?? "").trim();
    const normalizedText = originalText.replace(/\s+/g, "");
    const normalizedQuote = quote.replace(/\s+/g, "");

    if (!quote || (normalizedQuote.length >= 2 && !normalizedText.includes(normalizedQuote))) {
      const hasAnyTimeCue =
        /(?:今天|明天|后天|本周|这周|下周|下下周|周[一二三四五六日天]|星期[一二三四五六日天]|\d{1,2}月\d{1,2}|\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}:\d{2}|[早中晚上下]午?\d{1,2}点|月底|周末|Tonight|Tomorrow|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)/i.test(
          originalText
        );
      if (!hasAnyTimeCue) {
        parsed.due_datetime = null;
        if (!parsed.missing_fields.includes("due_datetime")) {
          parsed.missing_fields.push("due_datetime");
        }
        parsed.needs_review = true;
        warnings.push("原文中未检测到明确时间线索，已拦截模型推测的日期并转入待确认队列");
      }
    }
  }

  if (!parsed.due_datetime) {
    if (!parsed.missing_fields.includes("due_datetime")) {
      parsed.missing_fields.push("due_datetime");
    }
    parsed.needs_review = true;
    warnings.push("缺少明确截止/活动时间，已转入待确认队列");
  } else {
    const m = parsed.due_datetime.match(/^(\d{4}-\d{2}-\d{2})(?:\s+(\d{2}:\d{2}))?$/);
    if (!m) {
      parsed.needs_review = true;
      warnings.push(`时间格式非常规 (${parsed.due_datetime})，请人工确认`);
    } else if (m[1] < referenceDateStr) {
      parsed.needs_review = true;
      warnings.push(`识别到的日期 ${m[1]} 早于今天 ${referenceDateStr}，请确认是否已过期或年份有误`);
    }
  }

  if (typeof parsed.confidence !== "number" || Number.isNaN(parsed.confidence)) {
    parsed.confidence = 0.5;
  }
  if (parsed.confidence < 0.75) {
    parsed.needs_review = true;
    warnings.push(`模型置信度偏低 (${Math.round(parsed.confidence * 100)}%)，建议核对`);
  }

  return warnings;
}

function buildNoticeSystemPrompt(
  referenceDateStr: string,
  courses: string[],
  eventTags: EventTag[],
  withImage: boolean
): string {
  const calendarTable = buildCalendarLookupTable(referenceDateStr);
  const tagLines =
    eventTags.length > 0
      ? eventTags
          .map((t) =>
            t.examples.trim()
              ? `- "${t.name}"（适用示例：${t.examples.trim()}）`
              : `- "${t.name}"`
          )
          .join("\n")
      : "（当前无预设标签，tags 必须输出空数组 []）";

  return `你是 BayDesk 的校园通知解析引擎。只输出严格合法的单个 JSON 对象，不输出任何多余解释。

当前日期参考表（请直接查表换算相对日期，禁止心算出错）：
${calendarTable}

已配置课程列表：${courses.join("、") || "（暂未预设）"}

可选事件标签列表（严格白名单，绝对禁止编造、改写或输出列表以外的任何标签！只能从以下标签名中精确选取最匹配的 1 个（最多 2 个），都不匹配则输出 []）：
${tagLines}

解析规则：
1. 事件必须严格分为两大类 kind：
   - "task"（任务类型）：有截止时间，可以提前完成（如作业、实验报告、问卷填写、报名/信息提交）。
   - "event"（日程类型）：只能在规定时间段到点进行，过时间自动结束（如讲座、课程、考试、组会、校园活动）。
2. intent 只能是 "ddl"（作业/实验/报名截止）、"event"（讲座/活动/会议/课程）、"admin"（行政/问卷/填报通知）、"ignore"（日常闲聊噪音）。
3. tags 必须严格从上方「可选事件标签列表」中按示例语境精确匹配；绝不允许自创标签。
4. 若通知说“原定X推迟/改到Y”，只取最终生效的新时间 Y，忽略旧时间与顺带提到的无关日期。
5. time_quote 必须摘抄原文里表示生效时间的原词片段（如 "下周二晚23:59"），如果原文压根没有时间（例如只说“尽快”），time_quote 和 due_datetime 必须都填 null，绝对禁止编造日期！
6. due_datetime 格式严格为 "YYYY-MM-DD HH:mm" 或 "YYYY-MM-DD" 或 null；若明确包含起止时间段（如 14:00-16:00），同时填写 start_datetime 与 end_datetime（格式同上），否则均为 null。
7. 缺少时间或信息模糊时，把缺失字段名放进 missing_fields，并将 needs_review 设为 true。
8. 如果一条通知包含多个独立 DDL/考试/活动（如期末安排、多份作业），请全部拆出并放入 items 数组（最多 10 条）；只有 1 条事项时直接放进 items 数组（长度 1）或单对象均可。${
    withImage
      ? "\n9. 请先准确识别图片中的全部通知文字并放入顶层 ocr_text 字段，再结合附带文字完成结构化提取。"
      : ""
  }

输出 JSON 结构：
{${withImage ? '\n  "ocr_text": "图片识别出的完整文本",' : ""}
  "items": [
    {
      "kind": "task" | "event",
      "intent": "ddl" | "event" | "admin" | "ignore",
      "tags": ["精确匹配自上方白名单的标签名"],
      "title": "简洁事项标题",
      "course_or_org": "仅作业/实验类任务填所属课程名（优先匹配已配置课程；即使不在已配置列表中也要准确识别并填写课程名供用户确认添加）；非作业类（问卷/讲座/活动/行政）填 null",
      "time_quote": "原文时间片段或 null",
      "due_datetime": "YYYY-MM-DD HH:mm 或 YYYY-MM-DD 或 null",
      "start_datetime": "YYYY-MM-DD HH:mm 或 null",
      "end_datetime": "YYYY-MM-DD HH:mm 或 null",
      "location_or_link": "地点/提交方式/链接或 null",
      "confidence": 0.0~1.0,
      "needs_review": true/false,
      "missing_fields": [],
      "reason": "一句话说明依据"
    }
  ]
}`;
}

export function parseNoticeModelResponse(
  rawContent: string,
  originalText: string,
  referenceDateStr: string,
  allowedTagNames?: string[]
): { items: ValidatedNoticeItem[]; ocrText?: string } {
  const decoded = JSON.parse(stripJsonPayload(rawContent)) as unknown;
  let rawItems: RawNoticeModelOutput[] = [];
  let ocrText: string | undefined;

  if (Array.isArray(decoded)) {
    rawItems = decoded as RawNoticeModelOutput[];
  } else if (decoded && typeof decoded === "object") {
    const obj = decoded as Record<string, unknown>;
    if (typeof obj.ocr_text === "string" && obj.ocr_text.trim()) {
      ocrText = obj.ocr_text.trim();
    }
    if (Array.isArray(obj.items)) {
      rawItems = obj.items as RawNoticeModelOutput[];
    } else {
      rawItems = [decoded as RawNoticeModelOutput];
    }
  }

  const combinedSource = [ocrText ?? "", originalText.trim()]
    .filter(Boolean)
    .join("\n");

  const items: ValidatedNoticeItem[] = rawItems
    .filter((it): it is RawNoticeModelOutput => Boolean(it && typeof it === "object"))
    .slice(0, 10)
    .map((item) => {
      if (!ocrText && typeof item.ocr_text === "string" && item.ocr_text.trim()) {
        ocrText = item.ocr_text.trim();
      }
      const validationWarnings = postValidateNotice(
        item,
        combinedSource || originalText,
        referenceDateStr,
        allowedTagNames
      );
      return { parsed: item, validationWarnings };
    });

  return { items, ocrText };
}

export async function analyzeNoticeText(
  config: AiRuntimeConfig,
  text: string,
  courses: string[],
  eventTags: EventTag[] = [],
  referenceDateStr = formatLocalDate(new Date())
): Promise<EngineCallResult<RawNoticeModelOutput>> {
  const privacy = detectSensitiveContent(text);
  if (privacy.sensitive) {
    return {
      blockedByPrivacy: true,
      privacyReason: privacy.reason,
      parsed: null,
      validationWarnings: [],
      latencyMs: 0,
    };
  }

  const systemPrompt = buildNoticeSystemPrompt(referenceDateStr, courses, eventTags, false);

  try {
    const { content, latencyMs } = await callLlm(
      config,
      systemPrompt,
      `请解析以下通知文本：\n"""\n${text.slice(0, 4000)}\n"""`
    );

    const allowedTagNames = eventTags.map((t) => t.name);
    const { items, ocrText } = parseNoticeModelResponse(
      content,
      text,
      referenceDateStr,
      allowedTagNames
    );
    const primary = items[0] ?? null;
    return {
      blockedByPrivacy: false,
      parsed: primary?.parsed ?? null,
      parsedItems: items,
      ocrText,
      validationWarnings: primary?.validationWarnings ?? [],
      latencyMs,
    };
  } catch (err) {
    return {
      blockedByPrivacy: false,
      parsed: null,
      validationWarnings: [],
      latencyMs: 0,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function analyzeNoticeWithVision(
  config: AiRuntimeConfig,
  imageDataUrl: string,
  extraText: string,
  courses: string[],
  eventTags: EventTag[] = [],
  referenceDateStr = formatLocalDate(new Date())
): Promise<EngineCallResult<RawNoticeModelOutput>> {
  if (extraText.trim()) {
    const privacy = detectSensitiveContent(extraText);
    if (privacy.sensitive) {
      return {
        blockedByPrivacy: true,
        privacyReason: privacy.reason,
        parsed: null,
        validationWarnings: [],
        latencyMs: 0,
      };
    }
  }

  const systemPrompt = buildNoticeSystemPrompt(referenceDateStr, courses, eventTags, true);
  const userContent: LlmUserContent = [
    {
      type: "text",
      text: extraText.trim()
        ? `请识别图片中的通知文字并结合以下补充文本完成解析：\n"""\n${extraText.trim().slice(0, 2000)}\n"""`
        : "请识别这张图片中的通知文字，并按要求提取结构化日程信息。",
    },
    {
      type: "image_url",
      image_url: { url: imageDataUrl },
    },
  ];

  try {
    const { content, latencyMs } = await callLlm(config, systemPrompt, userContent);
    const allowedTagNames = eventTags.map((t) => t.name);
    const { items, ocrText } = parseNoticeModelResponse(
      content,
      extraText,
      referenceDateStr,
      allowedTagNames
    );
    const primary = items[0] ?? null;
    return {
      blockedByPrivacy: false,
      parsed: primary?.parsed ?? null,
      parsedItems: items,
      ocrText,
      validationWarnings: primary?.validationWarnings ?? [],
      latencyMs,
    };
  } catch (err) {
    return {
      blockedByPrivacy: false,
      parsed: null,
      validationWarnings: [],
      latencyMs: 0,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function sanitizeFilenameSegment(raw: string): string {
  return raw
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, "_")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 60);
}

export async function analyzeFileSnippet(
  config: AiRuntimeConfig,
  originalFilename: string,
  extractedSnippet: string,
  courses: string[]
): Promise<EngineCallResult<RawFileModelOutput>> {
  const privacy = detectSensitiveContent(extractedSnippet);
  if (privacy.sensitive) {
    return {
      blockedByPrivacy: true,
      privacyReason: privacy.reason,
      parsed: null,
      validationWarnings: [],
      latencyMs: 0,
    };
  }

  const ext = originalFilename.includes(".")
    ? originalFilename.slice(originalFilename.lastIndexOf("."))
    : "";
  const trimmed = extractedSnippet.trim();

  // Local guardrail: never ask LLM to guess on empty/scanned PDFs
  if (trimmed.length < 15) {
    return {
      blockedByPrivacy: false,
      parsed: {
        course: null,
        file_type: "Unknown",
        topic_slug: "待确认文件",
        suggested_filename: originalFilename,
        confidence: 0.1,
        needs_review: true,
        reason: "本地预检拦截：未能从文件中提取有效文本（可能是扫描件/图片 PDF），禁止自动移动，已进入待确认队列。",
      },
      validationWarnings: ["空文本文件由本地预检拦截（未上传云端）"],
      latencyMs: 0,
    };
  }

  const systemPrompt = `你是 BayDesk 的学习文件分类与命名引擎。只输出严格合法的单个 JSON 对象，不输出多余文字。

可选课程列表（course 必须从下方精确选一个，无法归属则填 null）：
${courses.length > 0 ? courses.map((c) => `- ${c}`).join("\n") : "（暂未预设课程）"}

规则：
1. file_type 只能是 "Slides"（讲义/课件）、"Assignment"（作业/实验/解答）、"Ref"（参考资料/书籍/论文）、"Unknown"。
2. topic_slug 用简洁清晰的主题短语（不含空格或斜杠，例如 "Lab3_Pipelining" 或 "HW6_Eigenvalues"）。
3. suggested_filename 格式严格为 "[课程名]_[file_type]_[topic_slug]${ext}"（保持原扩展名 ${ext}）。
4. 无法确认课程或置信度 < 0.75 时，needs_review 必须为 true。

输出 JSON 结构：
{
  "course": "课程名或 null",
  "file_type": "Slides" | "Assignment" | "Ref" | "Unknown",
  "topic_slug": "简短主题词",
  "suggested_filename": "建议文件名",
  "confidence": 0.0~1.0,
  "needs_review": true/false,
  "reason": "一句话说明依据"
}`;

  try {
    const { content, latencyMs } = await callLlm(
      config,
      systemPrompt,
      `原文件名：${originalFilename}\n提取文本/目录摘要：\n"""\n${trimmed.slice(0, 1800)}\n"""`
    );

    const parsed = JSON.parse(stripJsonPayload(content)) as RawFileModelOutput;
    const warnings: string[] = [];

    if (!parsed.course || !courses.includes(parsed.course)) {
      parsed.needs_review = true;
      warnings.push("未能可靠匹配到已配置课程，已转入待确认队列");
    }
    if (typeof parsed.confidence !== "number" || parsed.confidence < 0.75) {
      parsed.needs_review = true;
      warnings.push(`分类置信度偏低 (${Math.round((parsed.confidence ?? 0) * 100)}%)，请人工确认`);
    }

    // Ensure safe standardized filename
    const safeTopic = sanitizeFilenameSegment(parsed.topic_slug || "Material");
    if (parsed.course && courses.includes(parsed.course)) {
      parsed.suggested_filename = `${sanitizeFilenameSegment(parsed.course)}_${parsed.file_type}_${safeTopic}${ext}`;
    } else {
      parsed.suggested_filename = sanitizeFilenameSegment(
        parsed.suggested_filename || originalFilename
      );
      if (ext && !parsed.suggested_filename.endsWith(ext)) {
        parsed.suggested_filename += ext;
      }
    }

    return {
      blockedByPrivacy: false,
      parsed,
      validationWarnings: warnings,
      latencyMs,
    };
  } catch (err) {
    return {
      blockedByPrivacy: false,
      parsed: null,
      validationWarnings: [],
      latencyMs: 0,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function testAiConnection(
  config: AiRuntimeConfig
): Promise<{ ok: boolean; latencyMs?: number; message: string }> {
  try {
    const { content, latencyMs } = await callLlm(
      config,
      '只返回 JSON: {"status":"ok"}',
      "ping"
    );
    JSON.parse(stripJsonPayload(content));
    return {
      ok: true,
      latencyMs,
      message: `连接成功（${config.model}，耗时 ${latencyMs} ms）`,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : String(err),
    };
  }
}
