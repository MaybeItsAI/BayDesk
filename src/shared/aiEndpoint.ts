export type AiProviderId = "openai" | "deepseek";

export const DEFAULT_PROVIDER_ENDPOINTS: Record<
  AiProviderId,
  { baseUrl: string; model: string }
> = {
  openai: {
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4.1-mini",
  },
  deepseek: {
    baseUrl: "https://api.deepseek.com/v1",
    model: "deepseek-chat",
  },
};

export function detectAiProviderId(baseUrl: string): AiProviderId {
  const lower = (baseUrl ?? "").trim().toLowerCase();
  if (lower.includes("api.deepseek.com")) {
    return "deepseek";
  }
  return "openai";
}

export interface NormalizedAiEndpoint {
  baseUrl: string;
  chatCompletionsUrl: string;
  modelsUrl: string;
  autoAppendedV1: boolean;
  strippedSuffix: boolean;
  exactMode: boolean;
  valid: boolean;
  host: string;
}

const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "0.0.0.0", "::1", "[::1]"]);

const ENDPOINT_SUFFIX_RE = /\/(?:chat\/completions|completions|models|responses)$/i;

const NON_CHAT_MODEL_RE =
  /(?:^|[/:_-])(?:embedding|embeddings|text-embedding|bge-|e5-|rerank|whisper|tts|speech|audio|transcribe|dall-e|moderation|omni-moderation|realtime|sora|gpt-image)/i;

const REASONING_MODEL_RE =
  /(?:^|[/:_-])(?:deepseek-reasoner|deepseek-r1|o1|o3|o4-mini|gpt-5)(?:[/:_-]|$)/i;

export function resolveAiEndpoint(rawUrl: string): NormalizedAiEndpoint {
  const trimmed = (rawUrl ?? "").trim();
  if (!trimmed) {
    return {
      baseUrl: "",
      chatCompletionsUrl: "",
      modelsUrl: "",
      autoAppendedV1: false,
      strippedSuffix: false,
      exactMode: false,
      valid: false,
      host: "",
    };
  }

  const exactMode = trimmed.endsWith("#");
  let working = exactMode ? trimmed.slice(0, -1).trim() : trimmed;
  if (!working) {
    return {
      baseUrl: "",
      chatCompletionsUrl: "",
      modelsUrl: "",
      autoAppendedV1: false,
      strippedSuffix: false,
      exactMode,
      valid: false,
      host: "",
    };
  }

  if (!/^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(working)) {
    const looksLocal =
      /^(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::\d+)?(?:\/|$)/i.test(working);
    working = `${looksLocal ? "http://" : "https://"}${working}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(working);
  } catch {
    const fallbackBase = working.replace(/\/+$/, "");
    return {
      baseUrl: fallbackBase,
      chatCompletionsUrl: fallbackBase ? `${fallbackBase}/chat/completions` : "",
      modelsUrl: fallbackBase ? `${fallbackBase}/models` : "",
      autoAppendedV1: false,
      strippedSuffix: false,
      exactMode,
      valid: false,
      host: "",
    };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      baseUrl: working,
      chatCompletionsUrl: "",
      modelsUrl: "",
      autoAppendedV1: false,
      strippedSuffix: false,
      exactMode,
      valid: false,
      host: "",
    };
  }

  let pathname = parsed.pathname.replace(/\/+$/, "");
  let strippedSuffix = false;
  if (!exactMode && ENDPOINT_SUFFIX_RE.test(pathname)) {
    pathname = pathname.replace(ENDPOINT_SUFFIX_RE, "").replace(/\/+$/, "");
    strippedSuffix = true;
  }

  let autoAppendedV1 = false;
  if (!exactMode && !strippedSuffix && pathname === "") {
    pathname = "/v1";
    autoAppendedV1 = true;
  }

  const baseUrl = `${parsed.origin}${pathname}`;
  return {
    baseUrl,
    chatCompletionsUrl: `${baseUrl}/chat/completions`,
    modelsUrl: `${baseUrl}/models`,
    autoAppendedV1,
    strippedSuffix,
    exactMode,
    valid: true,
    host: parsed.host.toLowerCase(),
  };
}

export function normalizeAiBaseUrl(rawUrl: string): string {
  return resolveAiEndpoint(rawUrl).baseUrl;
}

export function buildChatCompletionsUrl(rawUrl: string): string {
  return resolveAiEndpoint(rawUrl).chatCompletionsUrl;
}

export function buildModelsUrl(rawUrl: string): string {
  return resolveAiEndpoint(rawUrl).modelsUrl;
}

export function isSameAiHost(urlA: string, urlB: string): boolean {
  const a = resolveAiEndpoint(urlA);
  const b = resolveAiEndpoint(urlB);
  return Boolean(a.valid && b.valid && a.host === b.host);
}

export function isLocalAiEndpoint(rawUrl: string): boolean {
  const resolved = resolveAiEndpoint(rawUrl);
  if (!resolved.valid) return false;
  try {
    const hostname = new URL(resolved.baseUrl).hostname.toLowerCase();
    return LOCAL_HOSTNAMES.has(hostname) || hostname.endsWith(".local");
  } catch {
    return false;
  }
}

export function isLikelyNonChatModel(modelId: string): boolean {
  const lower = modelId.trim().toLowerCase();
  if (!lower) return false;
  return NON_CHAT_MODEL_RE.test(lower);
}

export function isReasoningStyleModel(modelName: string): boolean {
  const lower = modelName.trim().toLowerCase();
  if (!lower) return false;
  return REASONING_MODEL_RE.test(lower);
}

export function isLikelyVisionModel(modelName: string): boolean {
  const lower = modelName.trim().toLowerCase();
  if (!lower || isLikelyNonChatModel(lower)) return false;
  return (
    lower.includes("gpt-4o") ||
    lower.includes("gpt-4.1") ||
    lower.includes("gpt-4.5") ||
    lower.includes("gpt-5") ||
    lower.includes("gpt-4-turbo") ||
    lower.includes("gpt-4-vision") ||
    /(?:^|[/:_-])(?:o1(?!-mini)|o3(?!-mini)|o4-mini)(?:[/:_-]|$)/.test(lower) ||
    lower.includes("-vl") ||
    lower.includes("vision")
  );
}
