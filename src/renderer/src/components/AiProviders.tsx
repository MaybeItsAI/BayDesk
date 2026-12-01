import React from "react";

export type AiProviderId =
  | "deepseek"
  | "openai"
  | "gemini"
  | "qwen"
  | "zhipu"
  | "moonshot"
  | "siliconflow"
  | "custom";

export interface AiProviderPreset {
  id: AiProviderId;
  name: string;
  baseUrl: string;
  defaultModel: string;
  models: string[];
  placeholderUrl: string;
  placeholderModel: string;
  matchHosts: string[];
}

export const AI_PROVIDER_PRESETS: AiProviderPreset[] = [
  {
    id: "deepseek",
    name: "DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    defaultModel: "deepseek-chat",
    models: ["deepseek-chat", "deepseek-reasoner"],
    placeholderUrl: "https://api.deepseek.com/v1",
    placeholderModel: "deepseek-chat",
    matchHosts: ["api.deepseek.com"],
  },
  {
    id: "openai",
    name: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4o-mini",
    models: ["gpt-4o-mini", "gpt-4.1-mini", "gpt-4o"],
    placeholderUrl: "https://api.openai.com/v1",
    placeholderModel: "gpt-4o-mini",
    matchHosts: ["api.openai.com"],
  },
  {
    id: "gemini",
    name: "Gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    defaultModel: "gemini-2.5-flash",
    models: ["gemini-2.5-flash", "gemini-2.5-pro", "gemini-2.0-flash"],
    placeholderUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    placeholderModel: "gemini-2.5-flash",
    matchHosts: ["generativelanguage.googleapis.com"],
  },
  {
    id: "qwen",
    name: "通义千问",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    defaultModel: "qwen-plus",
    models: ["qwen-plus", "qwen-turbo", "qwen-max"],
    placeholderUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    placeholderModel: "qwen-plus",
    matchHosts: ["dashscope.aliyuncs.com"],
  },
  {
    id: "zhipu",
    name: "智谱 GLM",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    defaultModel: "glm-4-flash",
    models: ["glm-4-flash", "glm-4-air", "glm-4-plus"],
    placeholderUrl: "https://open.bigmodel.cn/api/paas/v4",
    placeholderModel: "glm-4-flash",
    matchHosts: ["open.bigmodel.cn"],
  },
  {
    id: "moonshot",
    name: "Kimi",
    baseUrl: "https://api.moonshot.cn/v1",
    defaultModel: "moonshot-v1-8k",
    models: ["moonshot-v1-8k", "kimi-k2-turbo-preview", "moonshot-v1-32k"],
    placeholderUrl: "https://api.moonshot.cn/v1",
    placeholderModel: "moonshot-v1-8k",
    matchHosts: ["api.moonshot.cn"],
  },
  {
    id: "siliconflow",
    name: "硅基流动",
    baseUrl: "https://api.siliconflow.cn/v1",
    defaultModel: "deepseek-ai/DeepSeek-V3",
    models: [
      "deepseek-ai/DeepSeek-V3",
      "Qwen/Qwen2.5-7B-Instruct",
      "THUDM/glm-4-9b-chat",
    ],
    placeholderUrl: "https://api.siliconflow.cn/v1",
    placeholderModel: "deepseek-ai/DeepSeek-V3",
    matchHosts: ["api.siliconflow.cn"],
  },
  {
    id: "custom",
    name: "自定义中转",
    baseUrl: "",
    defaultModel: "",
    models: [],
    placeholderUrl: "https://your-relay.example.com/v1",
    placeholderModel: "输入模型名称",
    matchHosts: [],
  },
];

export function detectProviderId(baseUrl: string): AiProviderId {
  const lower = baseUrl.trim().toLowerCase();
  if (!lower) return "custom";
  for (const preset of AI_PROVIDER_PRESETS) {
    if (preset.matchHosts.some((host) => lower.includes(host))) {
      return preset.id;
    }
  }
  return "custom";
}

export function getProviderPreset(id: AiProviderId): AiProviderPreset {
  return (
    AI_PROVIDER_PRESETS.find((p) => p.id === id) ??
    AI_PROVIDER_PRESETS[AI_PROVIDER_PRESETS.length - 1]
  );
}

export const ProviderLogo: React.FC<{
  id: AiProviderId;
  className?: string;
}> = ({ id, className = "h-[18px] w-[18px]" }) => {
  switch (id) {
    case "deepseek":
      return (
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
          <rect width="24" height="24" rx="6" fill="#4D6BFE" />
          <path
            d="M5.5 13.8c1.1 2.9 4 4.4 7.3 4 3.4-.4 5.7-3.1 5.7-6.4 0-1.9-.9-3.6-2.4-4.6-.4-.3-.9.1-.8.6.2 1.1-.1 2.1-.9 2.7-.8.6-1.8.6-2.7.2-.8-.4-1.5-1.1-2.2-1.8-.8-.8-2.1-.9-3-.1-.8.7-.9 1.9-.3 2.8.4.5.2 1.2-.3 1.5-.5.3-.6.7-.4 1.1Z"
            fill="#FFFFFF"
          />
          <circle cx="13.8" cy="12.2" r="1.15" fill="#4D6BFE" />
        </svg>
      );

    case "openai":
      return (
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
          <rect width="24" height="24" rx="6" fill="#10A37F" />
          <g stroke="#FFFFFF" strokeWidth="1.5" strokeLinejoin="round">
            <circle cx="12" cy="12" r="2.2" />
            <path d="M12 6.2a2.9 2.9 0 0 1 2.5 1.45l1.3 2.25" strokeLinecap="round" />
            <path d="M17.02 9.1a2.9 2.9 0 0 1 0 2.9l-1.3 2.25" strokeLinecap="round" />
            <path d="M17.02 14.9a2.9 2.9 0 0 1-2.5 1.45h-2.6" strokeLinecap="round" />
            <path d="M12 17.8a2.9 2.9 0 0 1-2.5-1.45L8.2 14.1" strokeLinecap="round" />
            <path d="M6.98 14.9a2.9 2.9 0 0 1 0-2.9l1.3-2.25" strokeLinecap="round" />
            <path d="M6.98 9.1a2.9 2.9 0 0 1 2.5-1.45h2.6" strokeLinecap="round" />
          </g>
        </svg>
      );

    case "gemini":
      return (
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
          <defs>
            <linearGradient id="gemini-bg" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
              <stop stopColor="#2563EB" />
              <stop offset="0.55" stopColor="#6366F1" />
              <stop offset="1" stopColor="#A855F7" />
            </linearGradient>
          </defs>
          <rect width="24" height="24" rx="6" fill="url(#gemini-bg)" />
          <path
            d="M12 4.5c.6 4.2 3.3 6.9 7.5 7.5-4.2.6-6.9 3.3-7.5 7.5-.6-4.2-3.3-6.9-7.5-7.5 4.2-.6 6.9-3.3 7.5-7.5Z"
            fill="#FFFFFF"
          />
        </svg>
      );

    case "qwen":
      return (
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
          <rect width="24" height="24" rx="6" fill="#615CED" />
          <path
            d="M12 5.2 17.8 8.6v6.8L12 18.8l-5.8-3.4V8.6L12 5.2Z"
            stroke="#FFFFFF"
            strokeWidth="1.65"
            strokeLinejoin="round"
          />
          <path
            d="M12 8.2 15.2 12 12 15.8 8.8 12 12 8.2Z"
            fill="#FFFFFF"
          />
        </svg>
      );

    case "zhipu":
      return (
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
          <rect width="24" height="24" rx="6" fill="#2E5BFF" />
          <path
            d="M7 7.5h10l-7.2 9H17"
            stroke="#FFFFFF"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case "moonshot":
      return (
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
          <rect width="24" height="24" rx="6" fill="#1E293B" />
          <path
            d="M14.8 16.4A5.8 5.8 0 0 1 9.6 6.7a6.2 6.2 0 1 0 7.7 8.4c-.8.8-1.6 1.2-2.5 1.3Z"
            fill="#FFFFFF"
          />
          <circle cx="16.2" cy="8.2" r="1.4" fill="#60A5FA" />
        </svg>
      );

    case "siliconflow":
      return (
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
          <rect width="24" height="24" rx="6" fill="#7C3AED" />
          <path
            d="M12 5.5 18 9l-6 3.5L6 9l6-3.5Z"
            fill="#FFFFFF"
          />
          <path
            d="M6 12.6 12 16l6-3.4M6 15.7 12 19l6-3.3"
            stroke="#FFFFFF"
            strokeWidth="1.65"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case "custom":
    default:
      return (
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
          <rect width="24" height="24" rx="6" fill="#0EA5E9" />
          <circle cx="7.5" cy="12" r="2" fill="#FFFFFF" />
          <circle cx="16.5" cy="8" r="2" fill="#FFFFFF" />
          <circle cx="16.5" cy="16" r="2" fill="#FFFFFF" />
          <path
            d="M9.4 11.2 14.6 8.8M9.4 12.8l5.2 2.4"
            stroke="#FFFFFF"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
        </svg>
      );
  }
};
