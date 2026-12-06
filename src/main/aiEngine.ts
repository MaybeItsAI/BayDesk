import {
  isLocalAiEndpoint,
  isLikelyVisionModel,
  isReasoningStyleModel,
  normalizeAiBaseUrl,
  resolveAiEndpoint,
} from "../shared/aiEndpoint.ts";
import { resolveEventKind } from "../shared/eventModel.ts";
import type {
  AiModelInfo,
  ConnectionTestResult,
  EventKind,
  EventTag,
  FetchAiModelsResult,
  FileCategory,
  NoticeIntent,
} from "../shared/types";

export { isLikelyVisionModel, isLocalAiEndpoint, normalizeAiBaseUrl, resolveAiEndpoint };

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

interface CallLlmOptions {
  expectJson?: boolean;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
}

const NON_RETRYABLE_400_RE =
  /(?:model_not_found|model\s+['"`]?[^\s'"]+['"`]?\s+(?:not\s+found|does\s+not\s+exist)|invalid_api_key|incorrect\s+api\s+key|insufficient_quota|quota\s+exceeded|rate_limit|context_length_exceeded|maximum\s+context\s+length)/i;

function extractApiErrorDetail(rawText: string): string {
  const trimmed = rawText.trim();
  if (!trimmed) return "";
  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    const err = parsed.error;
    if (err && typeof err === "object") {
      const msg = (err as Record<string, unknown>).message;
      if (typeof msg === "string" && msg.trim()) return msg.trim().slice(0, 260);
    }
    if (typeof err === "string" && err.trim()) return err.trim().slice(0, 260);
    for (const key of ["message", "msg", "detail"] as const) {
      const val = parsed[key];
      if (typeof val === "string" && val.trim()) return val.trim().slice(0, 260);
    }
  } catch {
  }
  if (/^<(?:!doctype|html|head|body)\b/i.test(trimmed)) {
    return "服务端返回了 HTML 页面而非 API JSON";
  }
  return trimmed.replace(/\s+/g, " ").slice(0, 240);
}

function formatHttpError(
  status: number,
  rawText: string,
  endpoint: string,
  mode: "chat" | "models"
): string {
  const detail = extractApiErrorDetail(rawText);
  if (status === 401) {
    return detail
      ? `API Key 无效或已过期（HTTP 401）：${detail}`
      : "API Key 无效或已过期（HTTP 401），请在「设置 → 接口」中检查密钥。";
  }
  if (status === 402) {
    return detail
      ? `API 账户余额不足（HTTP 402）：${detail}`
      : "API 账户余额不足（HTTP 402），请检查对应服务商或中转站额度。";
  }
  if (status === 403) {
    return detail
      ? `无权访问该接口或模型（HTTP 403）：${detail}`
      : "无权访问该接口或模型（HTTP 403），请检查 API Key 权限或模型分组。";
  }
  if (status === 404) {
    if (mode === "models") {
      return "该接口不支持自动拉取模型列表（HTTP 404），请手动输入模型名称。";
    }
    return detail
      ? `接口路径或模型不存在（HTTP 404）：${detail}`
      : `接口路径或模型不存在（HTTP 404），请检查地址（${endpoint}）是否需要 /v1 或模型名是否正确。`;
  }
  if (status === 429) {
    return detail
      ? `请求过于频繁或额度受限（HTTP 429）：${detail}`
      : "请求过于频繁或额度受限（HTTP 429），请稍后再试。";
  }
  if (status >= 500) {
    return detail
      ? `服务端暂时不可用（HTTP ${status}）：${detail}`
      : `服务端暂时不可用（HTTP ${status}），请检查中转站或上游服务状态。`;
  }
  return detail ? `API 返回 HTTP ${status}：${detail}` : `API 返回 HTTP ${status}`;
}

function parseJsonResponseSafe(rawText: string, endpoint: string): unknown {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error(`接口返回了空响应（${endpoint}），请检查接口地址与服务状态。`);
  }
  if (/^<(?:!doctype|html|head|body)\b/i.test(trimmed)) {
    throw new Error(
      "接口返回了网页 HTML 而非 JSON，请检查接口地址是否填写正确（多数中转站需要以 /v1 结尾）。"
    );
  }
  let data: unknown;
  try {
    data = JSON.parse(trimmed);
  } catch {
    throw new Error(`接口返回了非法的 JSON 响应：${trimmed.slice(0, 140)}`);
  }

  if (data && typeof data === "object" && !Array.isArray(data)) {
    const rec = data as Record<string, unknown>;
    if (rec.error) {
      const msg =
        typeof rec.error === "string"
          ? rec.error
          : typeof (rec.error as Record<string, unknown>).message === "string"
            ? String((rec.error as Record<string, unknown>).message)
            : JSON.stringify(rec.error).slice(0, 200);
      throw new Error(`接口返回错误：${msg}`);
    }
    if (rec.success === false && typeof rec.message === "string" && rec.message.trim()) {
      throw new Error(`接口返回错误：${rec.message.trim()}`);
    }
  }
  return data;
}

function extractChatCompletionText(data: unknown): {
  content: string;
  reasoning: string;
  hasChoices: boolean;
} {
  if (!data || typeof data !== "object") {
    return { content: "", reasoning: "", hasChoices: false };
  }
  const choices = (data as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || choices.length === 0) {
    return { content: "", reasoning: "", hasChoices: false };
  }
  const first = choices[0] as Record<string, unknown> | undefined;
  const message =
    first && typeof first.message === "object" && first.message !== null
      ? (first.message as Record<string, unknown>)
      : undefined;

  let content = "";
  if (typeof message?.content === "string") {
    content = message.content;
  } else if (Array.isArray(message?.content)) {
    content = message.content
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part === "object" && typeof (part as { text?: unknown }).text === "string") {
          return (part as { text: string }).text;
        }
        return "";
      })
      .join("");
  } else if (typeof first?.text === "string") {
    content = first.text;
  }

  const reasoning =
    typeof message?.reasoning_content === "string"
      ? message.reasoning_content
      : typeof message?.reasoning === "string"
        ? message.reasoning
        : "";

  return { content, reasoning, hasChoices: true };
}

function shouldRetryWithoutOptionalParams(status: number, rawErrorText: string): boolean {
  if (NON_RETRYABLE_400_RE.test(rawErrorText)) return false;
  if (status === 400 || status === 422) return true;
  if (
    status >= 500 &&
    /(?:response_format|json_object|temperature)/i.test(rawErrorText)
  ) {
    return true;
  }
  return false;
}

function buildAuthHeaders(apiKey: string, jsonContent = false): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (jsonContent) {
    headers["Content-Type"] = "application/json";
  }
  const cleanKey = apiKey.trim();
  if (cleanKey) {
    headers.Authorization = `Bearer ${cleanKey}`;
  }
  return headers;
}

export function parseModelsPayload(data: unknown): AiModelInfo[] {
  let rawList: unknown[] = [];
  if (Array.isArray(data)) {
    rawList = data;
  } else if (data && typeof data === "object") {
    const rec = data as Record<string, unknown>;
    if (Array.isArray(rec.data)) {
      rawList = rec.data;
    } else if (Array.isArray(rec.models)) {
      rawList = rec.models;
    }
  }

  const seen = new Map<string, AiModelInfo>();
  for (const entry of rawList) {
    if (typeof entry === "string") {
      const id = entry.trim().replace(/^models\//, "");
      if (id && !seen.has(id)) {
        seen.set(id, { id });
      }
      continue;
    }
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;
    const rawId =
      typeof obj.id === "string"
        ? obj.id
        : typeof obj.name === "string"
          ? obj.name.replace(/^models\//, "")
          : "";
    const id = rawId.trim();
    if (!id || seen.has(id)) continue;
    const ownedBy =
      typeof obj.owned_by === "string" && obj.owned_by.trim()
        ? obj.owned_by.trim()
        : undefined;
    seen.set(id, ownedBy ? { id, ownedBy } : { id });
  }

  return Array.from(seen.values()).sort((a, b) =>
    a.id.localeCompare(b.id, "en", { sensitivity: "base" })
  );
}

export async function fetchAiModels(
  config: Pick<AiRuntimeConfig, "baseUrl" | "apiKey">,
  fetchFn: typeof fetch = fetch
): Promise<FetchAiModelsResult> {
  const endpoint = resolveAiEndpoint(config.baseUrl);
  if (!endpoint.valid || !endpoint.modelsUrl) {
    return {
      ok: false,
      models: [],
      message: "接口地址格式无效，请输入正确的 http(s) 地址（如 https://api.openai.com/v1）。",
    };
  }

  const isLocal = isLocalAiEndpoint(endpoint.baseUrl);
  if (!config.apiKey.trim() && !isLocal) {
    return {
      ok: false,
      models: [],
      endpoint: endpoint.modelsUrl,
      message: "请先填写 API Key 再获取模型列表。",
    };
  }

  const start = performance.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);

  try {
    const res = await fetchFn(endpoint.modelsUrl, {
      method: "GET",
      headers: buildAuthHeaders(config.apiKey, false),
      signal: controller.signal,
    });

    const rawText = await res.text();
    if (!res.ok) {
      return {
        ok: false,
        models: [],
        endpoint: endpoint.modelsUrl,
        latencyMs: Math.round(performance.now() - start),
        message: formatHttpError(res.status, rawText, endpoint.modelsUrl, "models"),
      };
    }

    const data = parseJsonResponseSafe(rawText, endpoint.modelsUrl);
    const models = parseModelsPayload(data);
    const latencyMs = Math.round(performance.now() - start);
    if (models.length === 0) {
      return {
        ok: false,
        models: [],
        endpoint: endpoint.modelsUrl,
        latencyMs,
        message: "接口未返回可用模型列表，请手动输入模型名称。",
      };
    }

    return {
      ok: true,
      models,
      endpoint: endpoint.modelsUrl,
      latencyMs,
      message: `已获取 ${models.length} 个模型（耗时 ${latencyMs} ms）`,
    };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return {
        ok: false,
        models: [],
        endpoint: endpoint.modelsUrl,
        message: "获取模型列表超时（超过 15 秒），请检查网络连接或接口地址。",
      };
    }
    return {
      ok: false,
      models: [],
      endpoint: endpoint.modelsUrl,
      message: err instanceof Error ? err.message : String(err),
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function callLlm(
  config: AiRuntimeConfig,
  systemPrompt: string,
  userContent: LlmUserContent,
  options: CallLlmOptions = {}
): Promise<{ content: string; reasoning?: string; latencyMs: number; endpoint: string }> {
  const expectJson = options.expectJson !== false;
  const timeoutMs = options.timeoutMs ?? 35_000;
  const fetchFn = options.fetchFn ?? fetch;

  const endpoint = resolveAiEndpoint(config.baseUrl);
  if (!endpoint.valid || !endpoint.chatCompletionsUrl) {
    throw new Error("接口地址无效，请先在「设置 → 接口」中填写正确的 http(s) 接口地址。");
  }
  const model = config.model.trim();
  if (!model) {
    throw new Error("尚未选择模型，请先在「设置 → 接口」中选择或填写模型名称。");
  }
  if (!config.apiKey.trim() && !isLocalAiEndpoint(endpoint.baseUrl)) {
    throw new Error("尚未配置 API Key，请先在「设置 → 接口」中填写 API Key。");
  }

  const start = performance.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  const reasoningModel = isReasoningStyleModel(model);
  const messages = [
    { role: "system", content: systemPrompt },
    { role: "user", content: userContent },
  ];

  const sendRequest = async (includeOptionalParams: boolean): Promise<Response> => {
    const body: Record<string, unknown> = {
      model,
      messages,
    };
    if (includeOptionalParams && !reasoningModel) {
      body.temperature = 0;
      if (expectJson) {
        body.response_format = { type: "json_object" };
      }
    }

    return fetchFn(endpoint.chatCompletionsUrl, {
      method: "POST",
      headers: buildAuthHeaders(config.apiKey, true),
      signal: controller.signal,
      body: JSON.stringify(body),
    });
  };

  try {
    const sentOptional = !reasoningModel;
    let res = await sendRequest(sentOptional);
    let rawText = await res.text();

    if (
      !res.ok &&
      sentOptional &&
      shouldRetryWithoutOptionalParams(res.status, rawText)
    ) {
      res = await sendRequest(false);
      rawText = await res.text();
    }

    if (!res.ok) {
      throw new Error(formatHttpError(res.status, rawText, endpoint.chatCompletionsUrl, "chat"));
    }

    const data = parseJsonResponseSafe(rawText, endpoint.chatCompletionsUrl);
    const extracted = extractChatCompletionText(data);
    if (!extracted.hasChoices) {
      throw new Error("接口响应缺少 choices 字段，可能不兼容 OpenAI Chat Completions 协议。");
    }

    return {
      content: extracted.content,
      reasoning: extracted.reasoning || undefined,
      latencyMs: Math.round(performance.now() - start),
      endpoint: endpoint.chatCompletionsUrl,
    };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error(
        `请求超时（超过 ${Math.round(timeoutMs / 1000)} 秒），请检查网络连接或 API 服务状态。`
      );
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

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

  if (typeof parsed.due_datetime === "string" && !parsed.due_datetime.trim()) {
    parsed.due_datetime = null;
  }
  if (typeof parsed.start_datetime === "string" && !parsed.start_datetime.trim()) {
    parsed.start_datetime = null;
  }
  if (typeof parsed.end_datetime === "string" && !parsed.end_datetime.trim()) {
    parsed.end_datetime = null;
  }
  if (!parsed.due_datetime && parsed.start_datetime) {
    parsed.due_datetime = parsed.start_datetime;
  }

  if (parsed.due_datetime && originalText.trim()) {
    const normalizeForTimeCheck = (raw: string): string =>
      raw
        .replace(/[\uFF10-\uFF19\uFF21-\uFF3A\uFF41-\uFF5A]/g, (ch) =>
          String.fromCharCode(ch.charCodeAt(0) - 0xfee0)
        )
        .replace(/[：]/g, ":")
        .replace(/[．·]/g, ".")
        .replace(/[—–－~～]/g, "-")
        .replace(/\s+/g, "");

    const quote = (parsed.time_quote ?? "").trim();
    const normalizedText = normalizeForTimeCheck(originalText);
    const normalizedQuote = normalizeForTimeCheck(quote);

    if (!quote || (normalizedQuote.length >= 2 && !normalizedText.includes(normalizedQuote))) {
      const hasAnyTimeCue =
        /(?:今天|今日|今晚|今早|明天|明日|明晚|明早|后天|后晚|后早|本周|这周|下周|下下周|周[一二三四五六日天]|星期[一二三四五六日天]|\d{1,2}月\d{1,2}|\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}|(?:^|[^0-9A-Za-z])(?:0?[1-9]|1[0-2])[/.](?:0?[1-9]|[12]\d|3[01])(?:周|星期|日|号|$|[^0-9A-Za-z])|\d{1,2}[:.]\d{2}|[早中晚上下]午?\d{1,2}点|月底|周末|Tonight|Tomorrow|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)/i.test(
          normalizedText
        );
      if (!hasAnyTimeCue) {
        parsed.due_datetime = null;
        parsed.start_datetime = null;
        parsed.end_datetime = null;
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
4. 若通知说“原定X推迟/改到Y”，只取最终生效的新时间 Y；忽略通知末尾的落款/发布日期（如“宣传部 2026年12月1日”）、周年宣传标语区间（如“2025.12.06-2026.12.06”）以及嘉宾简介里的历史年份与“发表论文数十篇”等无关信息。
5. time_quote 必须摘抄原文里表示生效时间的原词片段（如 "下周二晚23:59"），如果原文压根没有明确时间（例如仅常驻招募/宣传海报或只说“尽快”），time_quote、due_datetime、start_datetime、end_datetime 必须都填 null，绝对禁止编造日期！
6. due_datetime 格式严格为 "YYYY-MM-DD HH:mm" 或 "YYYY-MM-DD" 或 null；若明确包含起止时间段（如“开始时间/结束时间”或“14:00-16:00”），必须同时填写 start_datetime、end_datetime，并将 due_datetime 填为开始时间（不可留空）。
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
  config: AiRuntimeConfig,
  fetchFn: typeof fetch = fetch
): Promise<ConnectionTestResult> {
  const model = config.model.trim();
  const resolved = resolveAiEndpoint(config.baseUrl);
  try {
    const { content, reasoning, latencyMs, endpoint } = await callLlm(
      config,
      "Reply with OK only.",
      "ping",
      { expectJson: false, timeoutMs: 20_000, fetchFn }
    );
    if (!content.trim() && !reasoning?.trim()) {
      return {
        ok: false,
        latencyMs,
        endpoint,
        model,
        message: "接口已连通但模型返回空内容，请检查模型名称或中转站渠道配置。",
      };
    }
    return {
      ok: true,
      latencyMs,
      endpoint,
      model,
      message: `连接成功（${model}，耗时 ${latencyMs} ms）`,
    };
  } catch (err) {
    return {
      ok: false,
      endpoint: resolved.chatCompletionsUrl || undefined,
      model: model || undefined,
      message: err instanceof Error ? err.message : String(err),
    };
  }
}
