export interface NoticeExtractionResult {
  intent: "ddl" | "event" | "admin" | "ignore";
  title: string;
  course_or_org: string | null;
  due_datetime: string | null; // YYYY-MM-DD HH:mm or YYYY-MM-DD
  location_or_link: string | null;
  confidence: number; // 0..1
  needs_review: boolean;
  missing_fields: string[];
  reason: string;
}

export interface FileArchiveResult {
  course: string | null;
  file_type: "Slides" | "Assignment" | "Ref" | "Unknown";
  topic_slug: string;
  suggested_filename: string;
  confidence: number; // 0..1
  needs_review: boolean;
  reason: string;
}

export interface EngineOutput<T> {
  blocked_by_privacy: boolean;
  privacy_reason?: string;
  raw_text?: string;
  parsed: T | null;
  json_valid: boolean;
  validation_warnings: string[];
  latency_ms: number;
  error?: string;
}

export interface ProviderConfig {
  name: string;
  kind: "ollama" | "openai-compatible";
  baseUrl: string;
  model: string;
  apiKey?: string;
  disableThinking?: boolean;
  ollamaNumGpu?: number; // set 0 to simulate CPU-only thin-and-light laptop
}

const WEEKDAYS_ZH = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

function formatLocalDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function getMondayStart(d: Date): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = copy.getDay(); // 0=Sun, 1=Mon, ...
  const diff = day === 0 ? -6 : 1 - day;
  copy.setDate(copy.getDate() + diff);
  return copy;
}

/**
 * Build a 14-day Chinese/English relative-date lookup table.
 * Key trick: small local models shouldn't do calendar math in their head;
 * they just look up "本周五" or "下周二" directly in this table.
 */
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
 * Local privacy guardrail: runs BEFORE any model call (local or cloud).
 */
export function detectSensitiveContent(text: string): {
  sensitive: boolean;
  reason?: string;
} {
  const patterns: Array<{ regex: RegExp; reason: string }> = [
    { regex: /\bghp_[A-Za-z0-9]{20,}\b/, reason: "检测到 GitHub Personal Access Token" },
    { regex: /\bsk-[A-Za-z0-9_-]{20,}\b/, reason: "检测到 API Secret Key (sk-...)" },
    { regex: /\bAKIA[0-9A-Z]{16}\b/, reason: "检测到云服务 Access Key" },
    {
      regex: /(?:密码|口令|password|passwd)\s*[:：是=为]?\s*[A-Za-z0-9!@#$%^&*_.-]{4,}/i,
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

export const NOTICE_JSON_SCHEMA = {
  type: "object",
  properties: {
    intent: { type: "string", enum: ["ddl", "event", "admin", "ignore"] },
    title: { type: "string" },
    course_or_org: { type: ["string", "null"] },
    due_datetime: { type: ["string", "null"] },
    location_or_link: { type: ["string", "null"] },
    confidence: { type: "number" },
    needs_review: { type: "boolean" },
    missing_fields: { type: "array", items: { type: "string" } },
    reason: { type: "string" },
  },
  required: [
    "intent",
    "title",
    "course_or_org",
    "due_datetime",
    "location_or_link",
    "confidence",
    "needs_review",
    "missing_fields",
    "reason",
  ],
};

export const FILE_JSON_SCHEMA = {
  type: "object",
  properties: {
    course: { type: ["string", "null"] },
    file_type: { type: "string", enum: ["Slides", "Assignment", "Ref", "Unknown"] },
    topic_slug: { type: "string" },
    suggested_filename: { type: "string" },
    confidence: { type: "number" },
    needs_review: { type: "boolean" },
    reason: { type: "string" },
  },
  required: [
    "course",
    "file_type",
    "topic_slug",
    "suggested_filename",
    "confidence",
    "needs_review",
    "reason",
  ],
};

function stripCodeFencesAndThink(text: string): string {
  let cleaned = text.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) cleaned = fenceMatch[1].trim();
  const firstBrace = cleaned.indexOf("{");
  const lastBrace = cleaned.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  }
  return cleaned;
}

async function callModel(
  provider: ProviderConfig,
  systemPrompt: string,
  userPrompt: string,
  jsonSchema: object
): Promise<{ content: string; latencyMs: number }> {
  const start = performance.now();

  if (provider.kind === "ollama") {
    const body: Record<string, unknown> = {
      model: provider.model,
      stream: false,
      format: jsonSchema,
      think: provider.disableThinking ? false : undefined,
      options: {
        temperature: 0,
        ...(provider.ollamaNumGpu !== undefined
          ? { num_gpu: provider.ollamaNumGpu }
          : {}),
      },
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    };

    const res = await fetch(`${provider.baseUrl.replace(/\/$/, "")}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      throw new Error(`Ollama HTTP ${res.status}: ${await res.text()}`);
    }
    const data = (await res.json()) as { message?: { content?: string } };
    return {
      content: data.message?.content ?? "",
      latencyMs: Math.round(performance.now() - start),
    };
  }

  // OpenAI-compatible (DeepSeek API, llama-server, AILab API, etc.)
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (provider.apiKey) {
    headers["Authorization"] = `Bearer ${provider.apiKey}`;
  }

  const body: Record<string, unknown> = {
    model: provider.model,
    temperature: 0,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
  };

  const res = await fetch(
    `${provider.baseUrl.replace(/\/$/, "")}/chat/completions`,
    {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    }
  );

  if (!res.ok) {
    throw new Error(`API HTTP ${res.status}: ${await res.text()}`);
  }
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return {
    content: data.choices?.[0]?.message?.content ?? "",
    latencyMs: Math.round(performance.now() - start),
  };
}

/**
 * Local deterministic validation & Needs-Review guardrail for Chain A.
 */
function postValidateNotice(
  parsed: NoticeExtractionResult,
  referenceDateStr: string
): string[] {
  const warnings: string[] = [];

  if (parsed.intent === "ignore") {
    parsed.needs_review = false;
    return warnings;
  }

  if (!parsed.due_datetime) {
    if (!parsed.missing_fields.includes("due_datetime")) {
      parsed.missing_fields.push("due_datetime");
    }
    parsed.needs_review = true;
    warnings.push("缺少明确截止/开始时间，已强制进入待确认队列");
  } else {
    const dateMatch = parsed.due_datetime.match(/^(\d{4}-\d{2}-\d{2})(?:\s+(\d{2}:\d{2}))?$/);
    if (!dateMatch) {
      parsed.needs_review = true;
      warnings.push(`日期格式不规范 (${parsed.due_datetime})，已强制进入待确认队列`);
    } else if (dateMatch[1] < referenceDateStr) {
      parsed.needs_review = true;
      warnings.push(`识别到的日期 ${dateMatch[1]} 早于当前日期 ${referenceDateStr}，需人工核对`);
    }
  }

  if (parsed.confidence < 0.75) {
    parsed.needs_review = true;
    warnings.push(`模型置信度偏低 (${parsed.confidence})，已进入待确认队列`);
  }

  return warnings;
}

export async function analyzeNotice(
  provider: ProviderConfig,
  text: string,
  referenceDateStr: string,
  courses: string[]
): Promise<EngineOutput<NoticeExtractionResult>> {
  const privacy = detectSensitiveContent(text);
  if (privacy.sensitive) {
    return {
      blocked_by_privacy: true,
      privacy_reason: privacy.reason,
      parsed: null,
      json_valid: true,
      validation_warnings: [],
      latency_ms: 0,
    };
  }

  const calendarTable = buildCalendarLookupTable(referenceDateStr);
  const systemPrompt = `你是 BayDesk 的校园通知解析引擎。只输出严格符合要求的单个 JSON 对象，不要输出任何额外文字或解释。

当前日期参考表（直接查表换算相对日期，禁止自己心算错误）：
${calendarTable}

本学期已选课程列表：${courses.join("、")}

解析规则：
1. intent 只能是以下四选一：
   - "ddl": 作业/实验/报告/报名等有截止要求的任务
   - "event": 讲座/宣讲会/社团活动/会议
   - "admin": 调课/放假/行政事务通知
   - "ignore": 闲聊、吐槽、约饭打球等与学业和校园事务无关的消息
2. 如果通知提到“原定X推迟到Y”，只取最终生效的新时间 Y，忽略已作废的旧时间 X。忽略顺带提到的无关日期（例如“明天没课”）。
3. due_datetime 格式必须严格为 "YYYY-MM-DD HH:mm"（如果有具体时刻，例如晚8点=20:00，下午2点半=14:30）或 "YYYY-MM-DD"（只有日期）。如果原文完全没有提到截止/活动时间，设为 null，把 "due_datetime" 加入 missing_fields，并将 needs_review 设为 true。
4. confidence 为 0 到 1 之间的小数；信息残缺或不确定时 needs_review 设为 true。

必须输出包含以下字段的 JSON：
{
  "intent": "ddl" | "event" | "admin" | "ignore",
  "title": "简洁中文或中英事项标题",
  "course_or_org": "课程名或主办方，无则为 null",
  "due_datetime": "YYYY-MM-DD HH:mm 或 YYYY-MM-DD 或 null",
  "location_or_link": "提交方式/地点/链接，无则为 null",
  "confidence": 0.0~1.0,
  "needs_review": true/false,
  "missing_fields": [],
  "reason": "一句话简述判断依据"
}`;

  try {
    const { content, latencyMs } = await callModel(
      provider,
      systemPrompt,
      `请解析以下通知文本：\n"""\n${text}\n"""`,
      NOTICE_JSON_SCHEMA
    );

    const cleaned = stripCodeFencesAndThink(content);
    const parsed = JSON.parse(cleaned) as NoticeExtractionResult;
    if (!Array.isArray(parsed.missing_fields)) parsed.missing_fields = [];
    const warnings = postValidateNotice(parsed, referenceDateStr);

    return {
      blocked_by_privacy: false,
      raw_text: content,
      parsed,
      json_valid: true,
      validation_warnings: warnings,
      latency_ms: latencyMs,
    };
  } catch (err) {
    return {
      blocked_by_privacy: false,
      parsed: null,
      json_valid: false,
      validation_warnings: [],
      latency_ms: 0,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function analyzeFile(
  provider: ProviderConfig,
  originalFilename: string,
  extractedSnippet: string,
  courses: string[]
): Promise<EngineOutput<FileArchiveResult>> {
  const privacy = detectSensitiveContent(extractedSnippet);
  if (privacy.sensitive) {
    return {
      blocked_by_privacy: true,
      privacy_reason: privacy.reason,
      parsed: null,
      json_valid: true,
      validation_warnings: [],
      latency_ms: 0,
    };
  }

  // Local fast guardrail: empty snippet + meaningless filename => do not hallucinate!
  const trimmed = extractedSnippet.trim();
  if (trimmed.length < 15) {
    const ext = originalFilename.includes(".")
      ? originalFilename.slice(originalFilename.lastIndexOf("."))
      : "";
    return {
      blocked_by_privacy: false,
      parsed: {
        course: null,
        file_type: "Unknown",
        topic_slug: "待确认文件",
        suggested_filename: originalFilename,
        confidence: 0.1,
        needs_review: true,
        reason: `本地预检拦截：提取正文为空或过短（可能是扫描件/图片PDF，${ext || "无扩展名"}），禁止自动移动，进入人工确认队列`,
      },
      json_valid: true,
      validation_warnings: ["空文本文件由本地预检直接转入待确认队列（跳过模型推理，0ms）"],
      latency_ms: 0,
    };
  }

  const ext = originalFilename.includes(".")
    ? originalFilename.slice(originalFilename.lastIndexOf("."))
    : "";

  const systemPrompt = `你是 BayDesk 的学习文件归档分类引擎。只输出严格符合要求的单个 JSON 对象，不要输出额外文字。

本学期可选课程列表（course 必须从这里精确选一个，无法判断则填 null）：
${courses.map((c) => `- ${c}`).join("\n")}

分类规则：
1. file_type 只能是 "Slides"（讲义/课件）、"Assignment"（作业/实验/习题解答）、"Ref"（参考书/论文/资料）、"Unknown"。
2. topic_slug 用简短清晰的主题名（中英文皆可，不要含空格和斜杠，如 "Pipelining" 或 "HW6_Eigenvalues"）。
3. suggested_filename 格式为："[课程名]_[类型]_[topic_slug]${ext}"（保持原扩展名 ${ext}）。
4. 如果无法确认所属课程或置信度低于 0.75，必须将 needs_review 设为 true。

必须输出包含以下字段的 JSON：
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
    const { content, latencyMs } = await callModel(
      provider,
      systemPrompt,
      `原文件名：${originalFilename}\n提取内容/内部目录摘要：\n"""\n${trimmed.slice(0, 1500)}\n"""`,
      FILE_JSON_SCHEMA
    );

    const cleaned = stripCodeFencesAndThink(content);
    const parsed = JSON.parse(cleaned) as FileArchiveResult;
    const warnings: string[] = [];

    if (!parsed.course || !courses.includes(parsed.course)) {
      parsed.needs_review = true;
      warnings.push("未匹配到已知课程列表，已强制进入待确认队列");
    }
    if (parsed.confidence < 0.75) {
      parsed.needs_review = true;
      warnings.push(`模型置信度偏低 (${parsed.confidence})，已强制进入待确认队列`);
    }

    return {
      blocked_by_privacy: false,
      raw_text: content,
      parsed,
      json_valid: true,
      validation_warnings: warnings,
      latency_ms: latencyMs,
    };
  } catch (err) {
    return {
      blocked_by_privacy: false,
      parsed: null,
      json_valid: false,
      validation_warnings: [],
      latency_ms: 0,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
