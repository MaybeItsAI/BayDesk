import React, { useEffect, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import type { AiSettings, ConnectionTestResult } from "../../../../shared/types";
import { DEEPSEEK_PRESET, DeepSeekLogo } from "../AiProviders";
import type { ToastFn } from "./shared";

interface ApiTabProps {
  ai: AiSettings;
  onToast: ToastFn;
}

export const ApiTab: React.FC<ApiTabProps> = ({ ai, onToast }) => {
  const [baseUrl, setBaseUrl] = useState(ai.baseUrl || DEEPSEEK_PRESET.baseUrl);
  const [model, setModel] = useState(ai.model || DEEPSEEK_PRESET.defaultModel);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);

  useEffect(() => {
    setBaseUrl(ai.baseUrl || DEEPSEEK_PRESET.baseUrl);
    setModel(ai.model || DEEPSEEK_PRESET.defaultModel);
  }, [ai.baseUrl, ai.model]);

  const isAiDirty =
    baseUrl.trim() !== ai.baseUrl.trim() ||
    model.trim() !== ai.model.trim() ||
    apiKeyInput.trim().length > 0;
  const canSaveAi = baseUrl.trim().length > 0 && model.trim().length > 0 && isAiDirty;
  const canTestAi =
    !testing &&
    baseUrl.trim().length > 0 &&
    model.trim().length > 0 &&
    (ai.hasApiKey || apiKeyInput.trim().length > 0);

  async function saveAiConfig() {
    if (!canSaveAi) return;
    await window.baydesk.updateAiSettings({
      baseUrl: baseUrl.trim(),
      model: model.trim(),
      ...(apiKeyInput.trim() ? { apiKey: apiKeyInput.trim() } : {}),
    });
    setApiKeyInput("");
    onToast("已保存接口配置", "success");
  }

  async function clearApiKey() {
    await window.baydesk.updateAiSettings({ apiKey: "" });
    setApiKeyInput("");
    onToast("已清除 API Key", "warn");
  }

  async function runConnectionTest() {
    if (!canTestAi) return;
    if (isAiDirty) {
      await window.baydesk.updateAiSettings({
        baseUrl: baseUrl.trim(),
        model: model.trim(),
        ...(apiKeyInput.trim() ? { apiKey: apiKeyInput.trim() } : {}),
      });
      setApiKeyInput("");
    }
    setTesting(true);
    setTestResult(null);
    try {
      const res = await window.baydesk.testAiConnection();
      setTestResult(res);
      onToast(res.ok ? "接口连接成功" : "接口连接失败", res.ok ? "success" : "error");
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* DeepSeek Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <DeepSeekLogo className="h-5 w-5 shrink-0" />
          <span className="text-[14px] font-semibold text-[var(--ink-primary)]">
            {DEEPSEEK_PRESET.name}
          </span>
        </div>
        <span
          className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${
            ai.hasApiKey
              ? "bg-[var(--tone-success-bg)] text-[var(--tone-success-ink)]"
              : "bg-[var(--tone-amber-bg)] text-[var(--tone-amber-ink)]"
          }`}
        >
          {ai.hasApiKey ? "已配置" : "未配置"}
        </span>
      </div>

      {/* Endpoint & Model & Key Form */}
      <div className="space-y-3.5 rounded-[20px] bg-[var(--surface-subtle)] p-4.5">
        <div className="space-y-1.5">
          <label className="block text-[12px] font-semibold text-[var(--ink-secondary)]">
            接口地址
          </label>
          <input
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder={DEEPSEEK_PRESET.baseUrl}
            className="ui-input w-full font-mono !text-[12.5px]"
          />
        </div>

        <div className="space-y-1.5">
          <label className="block text-[12px] font-semibold text-[var(--ink-secondary)]">
            模型名称
          </label>
          <input
            value={model}
            onChange={(e) => setModel(e.target.value)}
            placeholder={DEEPSEEK_PRESET.defaultModel}
            className="ui-input w-full font-mono !text-[12.5px]"
          />
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {DEEPSEEK_PRESET.models.map((m) => {
              const picked = model.trim() === m;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => setModel(m)}
                  className={`m3-press h-7 rounded-full px-3 font-mono text-[11.5px] transition-colors cursor-pointer ${
                    picked
                      ? "bg-[var(--surface-primary-container)] font-semibold text-[var(--surface-primary-on-container)]"
                      : "bg-[var(--surface-card)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {m}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="block text-[12px] font-semibold text-[var(--ink-secondary)]">
            API Key
          </label>
          <input
            type="password"
            value={apiKeyInput}
            onChange={(e) => setApiKeyInput(e.target.value)}
            placeholder={ai.hasApiKey ? ai.apiKeyMasked : "sk-..."}
            className="ui-input w-full font-mono !text-[12.5px]"
          />
        </div>
      </div>

      {testResult && (
        <div
          className={`flex items-center gap-2 rounded-[16px] px-4 py-2.5 text-[13px] font-medium ${
            testResult.ok
              ? "bg-[var(--tone-success-bg)] text-[var(--tone-success-ink)]"
              : "bg-[var(--tone-danger-bg)] text-[var(--tone-danger-ink)]"
          }`}
        >
          {testResult.ok && <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={2} />}
          <span className="truncate">
            {testResult.ok
              ? testResult.message || "连接正常"
              : testResult.message || "连接失败，请检查配置"}
          </span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
        {ai.hasApiKey ? (
          <button
            type="button"
            onClick={clearApiKey}
            className="m3-press h-8.5 rounded-full px-3.5 text-[12.5px] font-semibold text-[var(--tone-danger-ink)] transition-colors hover:bg-[var(--tone-danger-bg)] cursor-pointer"
          >
            清除 Key
          </button>
        ) : (
          <span />
        )}
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!canTestAi}
            onClick={runConnectionTest}
            className="btn-secondary btn-sm"
          >
            {testing ? "测试中…" : "测试连接"}
          </button>
          <button
            type="button"
            disabled={!canSaveAi}
            onClick={saveAiConfig}
            className="btn-primary btn-sm"
          >
            保存
          </button>
        </div>
      </div>
    </div>
  );
};
