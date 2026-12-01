import React from "react";

export const DEEPSEEK_PRESET = {
  id: "deepseek",
  name: "DeepSeek",
  baseUrl: "https://api.deepseek.com/v1",
  defaultModel: "deepseek-chat",
  models: ["deepseek-chat", "deepseek-reasoner"],
} as const;

export const DeepSeekLogo: React.FC<{ className?: string }> = ({
  className = "h-[18px] w-[18px]",
}) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <rect width="24" height="24" rx="6" fill="#4D6BFE" />
    <path
      d="M5.5 13.8c1.1 2.9 4 4.4 7.3 4 3.4-.4 5.7-3.1 5.7-6.4 0-1.9-.9-3.6-2.4-4.6-.4-.3-.9.1-.8.6.2 1.1-.1 2.1-.9 2.7-.8.6-1.8.6-2.7.2-.8-.4-1.5-1.1-2.2-1.8-.8-.8-2.1-.9-3-.1-.8.7-.9 1.9-.3 2.8.4.5.2 1.2-.3 1.5-.5.3-.6.7-.4 1.1Z"
      fill="#FFFFFF"
    />
    <circle cx="13.8" cy="12.2" r="1.15" fill="#4D6BFE" />
  </svg>
);
