import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  RefreshCw,
  Search,
} from "lucide-react";
import {
  isLikelyNonChatModel,
  isLikelyVisionModel,
  isLocalAiEndpoint,
  isSameAiHost,
  normalizeAiBaseUrl,
  resolveAiEndpoint,
} from "../../../../shared/aiEndpoint";
import type {
  AiConfigDraft,
  AiProviderProfileSnapshot,
  AiSettings,
  ConnectionTestResult,
} from "../../../../shared/types";
import {
  AI_PROVIDER_PRESETS,
  DEEPSEEK_PRESET,
  detectProviderId,
  getProviderPreset,
  ProviderLogo,
  type AiProviderId,
} from "../AiProviders";
import type { ToastFn } from "./shared";

interface ApiTabProps {
  ai: AiSettings;
  onToast: ToastFn;
}

interface MenuCoords {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  openUp: boolean;
}

function getSavedProviderProfile(
  ai: AiSettings,
  id: AiProviderId
): AiProviderProfileSnapshot {
  const fromMap = ai.profiles?.[id];
  if (fromMap) {
    return fromMap;
  }
  const activeId = ai.activeProvider ?? detectProviderId(ai.baseUrl || DEEPSEEK_PRESET.baseUrl);
  const preset = getProviderPreset(id);
  if (id === activeId) {
    return {
      baseUrl: ai.baseUrl || preset.baseUrl,
      model: ai.model || preset.defaultModel,
      hasApiKey: ai.hasApiKey,
      apiKeyMasked: ai.apiKeyMasked,
      availableModels: ai.availableModels ?? [],
    };
  }
  return {
    baseUrl: preset.baseUrl,
    model: preset.defaultModel,
    hasApiKey: false,
    apiKeyMasked: "",
    availableModels: [],
  };
}

export const ApiTab: React.FC<ApiTabProps> = ({ ai, onToast }) => {
  const savedActiveProvider: AiProviderId =
    ai.activeProvider ?? detectProviderId(ai.baseUrl || DEEPSEEK_PRESET.baseUrl);

  const initialProfile = getSavedProviderProfile(ai, savedActiveProvider);

  const [providerId, setProviderId] = useState<AiProviderId>(savedActiveProvider);
  const [baseUrl, setBaseUrl] = useState(initialProfile.baseUrl);
  const [model, setModel] = useState(initialProfile.model);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [showApiKey, setShowApiKey] = useState(false);

  const [remoteModels, setRemoteModels] = useState<string[]>(
    initialProfile.availableModels ?? []
  );
  const [remoteModelsForBase, setRemoteModelsForBase] = useState<string>(() =>
    normalizeAiBaseUrl(initialProfile.baseUrl)
  );
  const [fetchingModels, setFetchingModels] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);

  // Model selector popover state
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [modelSearch, setModelSearch] = useState("");
  const [chatOnlyFilter, setChatOnlyFilter] = useState(true);
  const [activeModelIndex, setActiveModelIndex] = useState(0);
  const [menuCoords, setMenuCoords] = useState<MenuCoords | null>(null);

  const modelBoxRef = useRef<HTMLDivElement>(null);
  const modelMenuRef = useRef<HTMLDivElement>(null);
  const modelSearchInputRef = useRef<HTMLInputElement>(null);

  const activeSyncSignature = `${savedActiveProvider}|${ai.baseUrl}|${ai.model}|${(ai.availableModels ?? []).join("\0")}`;
  const lastSyncSigRef = useRef(activeSyncSignature);

  // Only resync when the persisted active AI configuration itself changes
  useEffect(() => {
    if (lastSyncSigRef.current === activeSyncSignature) return;
    lastSyncSigRef.current = activeSyncSignature;
    const synced = getSavedProviderProfile(ai, savedActiveProvider);
    setProviderId(savedActiveProvider);
    setBaseUrl(synced.baseUrl);
    setModel(synced.model);
    setRemoteModels(synced.availableModels ?? []);
    setRemoteModelsForBase(normalizeAiBaseUrl(synced.baseUrl));
  }, [activeSyncSignature, ai, savedActiveProvider]);

  const currentSavedProfile = useMemo(
    () => getSavedProviderProfile(ai, providerId),
    [ai, providerId]
  );

  const activeProvider = getProviderPreset(providerId);
  const resolvedEndpoint = useMemo(() => resolveAiEndpoint(baseUrl), [baseUrl]);
  const isLocal = useMemo(() => isLocalAiEndpoint(baseUrl), [baseUrl]);
  const profileSavedIsLocal = useMemo(
    () => isLocalAiEndpoint(currentSavedProfile.baseUrl),
    [currentSavedProfile.baseUrl]
  );
  const sameHostAsSaved = useMemo(
    () => isSameAiHost(baseUrl, currentSavedProfile.baseUrl),
    [baseUrl, currentSavedProfile.baseUrl]
  );

  const hasTypedKey = apiKeyInput.trim().length > 0;
  const canReuseSavedKey = currentSavedProfile.hasApiKey && sameHostAsSaved;
  const crossHostNeedsKey =
    !isLocal && resolvedEndpoint.valid && !sameHostAsSaved && !hasTypedKey;
  const hasUsableKey = isLocal || hasTypedKey || canReuseSavedKey;

  const activeRemoteModels = useMemo(() => {
    if (
      remoteModels.length > 0 &&
      resolvedEndpoint.baseUrl &&
      remoteModelsForBase === resolvedEndpoint.baseUrl
    ) {
      return remoteModels;
    }
    return [];
  }, [remoteModels, remoteModelsForBase, resolvedEndpoint.baseUrl]);

  const isUsingRemoteList = activeRemoteModels.length > 0;
  const candidateModelSource = isUsingRemoteList
    ? activeRemoteModels
    : [...activeProvider.models];

  const hasNonChatModels = useMemo(
    () => isUsingRemoteList && activeRemoteModels.some((m) => isLikelyNonChatModel(m)),
    [isUsingRemoteList, activeRemoteModels]
  );

  const filteredModels = useMemo(() => {
    const q = modelSearch.trim().toLowerCase();
    let list = candidateModelSource;
    if (isUsingRemoteList && chatOnlyFilter && hasNonChatModels && !q) {
      const onlyChat = list.filter((m) => !isLikelyNonChatModel(m));
      if (onlyChat.length > 0) list = onlyChat;
    }
    if (q) {
      list = list.filter((m) => m.toLowerCase().includes(q));
    }
    return list;
  }, [
    candidateModelSource,
    isUsingRemoteList,
    chatOnlyFilter,
    hasNonChatModels,
    modelSearch,
  ]);

  const isAiDirty =
    providerId !== savedActiveProvider ||
    baseUrl.trim() !== currentSavedProfile.baseUrl.trim() ||
    model.trim() !== currentSavedProfile.model.trim() ||
    hasTypedKey;

  const canFetchModels =
    !fetchingModels && resolvedEndpoint.valid && hasUsableKey;
  const canTestAi =
    !testing && resolvedEndpoint.valid && model.trim().length > 0 && hasUsableKey;
  const canSaveAi =
    resolvedEndpoint.valid &&
    model.trim().length > 0 &&
    hasUsableKey &&
    isAiDirty;

  const currentConfigured = currentSavedProfile.hasApiKey || profileSavedIsLocal;

  const buildDraft = useCallback(
    (): AiConfigDraft => ({
      providerId,
      baseUrl: baseUrl.trim(),
      model: model.trim(),
      ...(apiKeyInput.trim() ? { apiKey: apiKeyInput.trim() } : {}),
    }),
    [providerId, baseUrl, model, apiKeyInput]
  );

  const updateModelMenuPosition = useCallback(() => {
    const el = modelBoxRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const estimatedHeight = 290;
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUp = spaceBelow < 210 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(
      176,
      Math.min(estimatedHeight, openUp ? spaceAbove : spaceBelow)
    );
    const width = Math.max(rect.width, 280);
    const left = Math.min(
      Math.max(8, rect.left),
      Math.max(8, window.innerWidth - width - 8)
    );
    setMenuCoords({
      top: openUp ? rect.top - 6 : rect.bottom + 6,
      left,
      width,
      maxHeight,
      openUp,
    });
  }, []);

  const openModelMenu = useCallback(() => {
    updateModelMenuPosition();
    setModelSearch("");
    setActiveModelIndex(0);
    setModelMenuOpen(true);
    requestAnimationFrame(() => {
      modelSearchInputRef.current?.focus();
    });
  }, [updateModelMenuPosition]);

  useEffect(() => {
    if (!modelMenuOpen) return;

    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (
        modelBoxRef.current?.contains(target) ||
        modelMenuRef.current?.contains(target)
      ) {
        return;
      }
      setModelMenuOpen(false);
    };

    const onKeyDownCapture = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setModelMenuOpen(false);
        return;
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        e.stopPropagation();
        setActiveModelIndex((idx) =>
          filteredModels.length > 0 ? (idx + 1) % filteredModels.length : 0
        );
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        e.stopPropagation();
        setActiveModelIndex((idx) =>
          filteredModels.length > 0
            ? (idx - 1 + filteredModels.length) % filteredModels.length
            : 0
        );
        return;
      }
      if (e.key === "Enter") {
        if (filteredModels[activeModelIndex]) {
          e.preventDefault();
          e.stopPropagation();
          setModel(filteredModels[activeModelIndex]);
          setTestResult(null);
          setModelMenuOpen(false);
        } else if (modelSearch.trim()) {
          e.preventDefault();
          e.stopPropagation();
          setModel(modelSearch.trim());
          setTestResult(null);
          setModelMenuOpen(false);
        }
      }
    };

    const onViewportChange = () => updateModelMenuPosition();

    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDownCapture, true);
    window.addEventListener("resize", onViewportChange);
    window.addEventListener("scroll", onViewportChange, true);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDownCapture, true);
      window.removeEventListener("resize", onViewportChange);
      window.removeEventListener("scroll", onViewportChange, true);
    };
  }, [modelMenuOpen, filteredModels, activeModelIndex, modelSearch, updateModelMenuPosition]);

  useEffect(() => {
    setActiveModelIndex(0);
  }, [modelSearch, chatOnlyFilter]);

  function handleSelectProvider(nextId: AiProviderId) {
    if (nextId === providerId) return;
    const saved = getSavedProviderProfile(ai, nextId);
    setProviderId(nextId);
    setBaseUrl(saved.baseUrl);
    setModel(saved.model);
    setApiKeyInput("");
    setRemoteModels(saved.availableModels ?? []);
    setRemoteModelsForBase(normalizeAiBaseUrl(saved.baseUrl));
    setTestResult(null);
    setFetchError(null);
    setModelMenuOpen(false);
  }

  function handleBaseUrlChange(nextVal: string) {
    setBaseUrl(nextVal);
    setProviderId(detectProviderId(nextVal));
    setTestResult(null);
    setFetchError(null);
  }

  async function handleFetchModels() {
    if (!canFetchModels) return;
    setFetchingModels(true);
    setFetchError(null);
    try {
      const res = await window.baydesk.fetchAiModels(buildDraft());
      if (res.ok && res.models.length > 0) {
        const ids = res.models.map((m) => m.id);
        setRemoteModels(ids);
        setRemoteModelsForBase(resolvedEndpoint.baseUrl);
        onToast(`已获取 ${ids.length} 个模型`, "success");
        setTimeout(() => openModelMenu(), 40);
      } else {
        setFetchError(
          res.message || "获取模型列表失败，请检查接口地址或直接手动输入模型名"
        );
        onToast("获取模型失败", "warn");
      }
    } finally {
      setFetchingModels(false);
    }
  }

  async function saveAiConfig() {
    if (!canSaveAi) return;
    const hasPerProviderBackend = Boolean(ai.profiles);
    if (!hasPerProviderBackend && providerId !== savedActiveProvider && !hasTypedKey) {
      onToast("请先重启应用以加载新版接口存储，避免覆盖原服务商密钥", "warn");
      return;
    }
    const clearingOldCrossHostKey =
      !sameHostAsSaved && !hasTypedKey && currentSavedProfile.hasApiKey;
    await window.baydesk.updateAiSettings({
      providerId,
      baseUrl: baseUrl.trim(),
      model: model.trim(),
      activate: true,
      ...(apiKeyInput.trim()
        ? { apiKey: apiKeyInput.trim() }
        : clearingOldCrossHostKey
          ? { apiKey: "" }
          : {}),
      ...(activeRemoteModels.length > 0
        ? { availableModels: activeRemoteModels }
        : {}),
    });
    setApiKeyInput("");
    if (clearingOldCrossHostKey && !isLocal) {
      onToast("已保存接口地址，请填写对应的 API Key", "warn");
    } else {
      onToast("已保存接口配置", "success");
    }
  }

  async function clearApiKey() {
    await window.baydesk.updateAiSettings({
      providerId,
      apiKey: "",
      activate: providerId === savedActiveProvider,
    });
    setApiKeyInput("");
    setTestResult(null);
    onToast(`已清除 ${activeProvider.name} 的 API Key`, "warn");
  }

  async function runConnectionTest() {
    if (!canTestAi) return;
    setTesting(true);
    setTestResult(null);
    try {
      const res = await window.baydesk.testAiConnection(buildDraft());
      setTestResult(res);
      onToast(res.ok ? "接口连接成功" : "接口连接失败", res.ok ? "success" : "error");
    } finally {
      setTesting(false);
    }
  }

  const showSearchInPopover = candidateModelSource.length > 6 || isUsingRemoteList;

  return (
    <div className="space-y-5">
      {/* Provider Selector (Matches AppearanceTab Card Aesthetic) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
            服务商
          </div>
          <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--ink-muted)]">
            <span
              className={`h-2 w-2 rounded-full ${
                currentConfigured ? "bg-[var(--tone-success-ink)]" : "bg-[var(--tone-amber-dot)]"
              }`}
            />
            <span>
              {currentSavedProfile.hasApiKey
                ? "已配置"
                : profileSavedIsLocal
                  ? "本地免密钥"
                  : "未配置"}
            </span>
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {AI_PROVIDER_PRESETS.map((preset) => {
            const selected = providerId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectProvider(preset.id)}
                className={`m3-press flex items-center justify-between gap-3 rounded-[var(--radius-lg)] px-4 py-3.5 text-left transition-all cursor-pointer ${
                  selected
                    ? "bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)] ring-2 ring-[var(--accent)]"
                    : "bg-[var(--surface-subtle)] hover:bg-[var(--surface-tonal)]"
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-sm)] shadow-[var(--shadow-xs)] ${
                      selected
                        ? "bg-[var(--surface-canvas)] text-[var(--ink-primary)]"
                        : "bg-[var(--surface-card)] text-[var(--ink-primary)]"
                    }`}
                  >
                    <ProviderLogo id={preset.id} className="h-[20px] w-[20px]" />
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-[13.5px] font-semibold text-[var(--ink-primary)]">
                      {preset.name}
                    </div>
                    <div
                      className={`truncate text-[11.5px] ${
                        selected
                          ? "text-[var(--surface-primary-muted)]"
                          : "text-[var(--ink-muted)]"
                      }`}
                    >
                      {preset.subtitle}
                    </div>
                  </div>
                </div>
                {selected && (
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--on-accent)]">
                    <Check className="h-3 w-3" strokeWidth={3} />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Connection Fields */}
      <div className="space-y-4 border-t border-[var(--border-subtle)] pt-5">
        {/* Base URL */}
        <div className="space-y-1.5">
          <label className="block text-[12.5px] font-semibold text-[var(--ink-secondary)]">
            接口地址
          </label>
          <input
            value={baseUrl}
            onChange={(e) => handleBaseUrlChange(e.target.value)}
            placeholder={activeProvider.placeholderUrl}
            spellCheck={false}
            className="ui-input w-full !text-[13px]"
          />
          {baseUrl.trim().length > 0 && (
            <div className="px-0.5 text-[11.5px]">
              {resolvedEndpoint.valid ? (
                <div
                  title={resolvedEndpoint.chatCompletionsUrl}
                  className="truncate text-[var(--ink-faint)]"
                >
                  请求路径：{resolvedEndpoint.chatCompletionsUrl}
                </div>
              ) : (
                <div className="text-[var(--tone-danger-ink)]">
                  请输入有效的 http:// 或 https:// 接口地址
                </div>
              )}
            </div>
          )}
        </div>

        {/* API Key */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[12.5px] font-semibold text-[var(--ink-secondary)]">
              API Key
            </label>
            {crossHostNeedsKey ? (
              <span className="text-[11.5px] text-[var(--tone-amber-ink)]">
                更换地址后请填写对应密钥
              </span>
            ) : currentSavedProfile.hasApiKey && sameHostAsSaved ? (
              <span className="text-[11.5px] text-[var(--ink-faint)]">
                {ai.storageEncrypted ? "已本地加密保存" : "已本地保存"}
              </span>
            ) : null}
          </div>
          <div className="relative">
            <input
              type={showApiKey ? "text" : "password"}
              value={apiKeyInput}
              onChange={(e) => {
                setApiKeyInput(e.target.value);
                setTestResult(null);
              }}
              autoComplete="off"
              spellCheck={false}
              placeholder={
                isLocal
                  ? "本地服务可留空"
                  : crossHostNeedsKey
                    ? "请输入新地址对应的 API Key (sk-...)"
                    : currentSavedProfile.hasApiKey
                      ? `${currentSavedProfile.apiKeyMasked}（留空保持不变）`
                      : "sk-..."
              }
              className="ui-input w-full pr-10 !text-[13px]"
            />
            <button
              type="button"
              onClick={() => setShowApiKey((v) => !v)}
              aria-label={showApiKey ? "隐藏 API Key" : "显示 API Key"}
              className="absolute top-1/2 right-2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              {showApiKey ? (
                <EyeOff className="h-3.5 w-3.5" strokeWidth={2} />
              ) : (
                <Eye className="h-3.5 w-3.5" strokeWidth={2} />
              )}
            </button>
          </div>
        </div>

        {/* Model Selector */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[12.5px] font-semibold text-[var(--ink-secondary)]">
              模型
            </label>
            <button
              type="button"
              disabled={!canFetchModels}
              onClick={handleFetchModels}
              className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--accent)] transition-opacity hover:opacity-75 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
            >
              <RefreshCw
                className={`h-3 w-3 ${fetchingModels ? "animate-spin" : ""}`}
                strokeWidth={2.2}
              />
              <span>
                {fetchingModels
                  ? "获取中…"
                  : isUsingRemoteList
                    ? `刷新模型（${activeRemoteModels.length}）`
                    : "获取模型"}
              </span>
            </button>
          </div>

          <div ref={modelBoxRef} className="relative">
            <input
              value={model}
              onChange={(e) => {
                setModel(e.target.value);
                setTestResult(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown" && !modelMenuOpen) {
                  e.preventDefault();
                  openModelMenu();
                }
              }}
              placeholder={activeProvider.placeholderModel}
              spellCheck={false}
              className={`ui-input w-full !text-[13px] ${
                isUsingRemoteList ? "pr-16" : "pr-10"
              }`}
            />
            <button
              type="button"
              onClick={() => (modelMenuOpen ? setModelMenuOpen(false) : openModelMenu())}
              aria-label="展开模型选择列表"
              aria-expanded={modelMenuOpen}
              className={`absolute top-1/2 right-2 flex h-7 -translate-y-1/2 items-center justify-center gap-1 rounded-full text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer ${
                isUsingRemoteList ? "px-2" : "w-7"
              }`}
            >
              {isUsingRemoteList && (
                <span className="tabular-nums text-[11px] font-semibold">
                  {activeRemoteModels.length}
                </span>
              )}
              <ChevronDown
                className={`h-4 w-4 transition-transform ${
                  modelMenuOpen ? "rotate-180" : ""
                }`}
                strokeWidth={2}
              />
            </button>
          </div>

          {fetchError && (
            <div className="flex items-start gap-2 rounded-[var(--radius-md)] bg-[var(--tone-amber-bg)] px-3.5 py-2.5 text-[12px] leading-relaxed text-[var(--tone-amber-ink)]">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={2} />
              <span className="min-w-0 break-words">{fetchError}</span>
            </div>
          )}
        </div>
      </div>

      {/* Test Connection Result */}
      {testResult && (
        <div
          className={`flex items-start gap-2.5 rounded-[var(--radius-md)] px-4 py-3 text-[12.5px] font-medium leading-relaxed ${
            testResult.ok
              ? "bg-[var(--tone-success-bg)] text-[var(--tone-success-ink)]"
              : "bg-[var(--tone-danger-bg)] text-[var(--tone-danger-ink)]"
          }`}
        >
          {testResult.ok ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} />
          )}
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="break-words">
              {testResult.ok
                ? testResult.message || "连接正常"
                : testResult.message || "连接失败，请检查配置"}
            </div>
            {testResult.ok && isAiDirty && (
              <div className="text-[11.5px] opacity-80">
                测试通过，点击右下角「保存」后生效。
              </div>
            )}
          </div>
        </div>
      )}

      {/* Footer Actions */}
      <div className="flex items-center justify-between gap-2 pt-1">
        {currentSavedProfile.hasApiKey ? (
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

      {/* Model Picker Popover */}
      {modelMenuOpen &&
        menuCoords &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={modelMenuRef}
            role="listbox"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: "fixed",
              left: menuCoords.left,
              width: menuCoords.width,
              maxHeight: menuCoords.maxHeight,
              ...(menuCoords.openUp
                ? { bottom: window.innerHeight - menuCoords.top }
                : { top: menuCoords.top }),
            }}
            className="ui-dialog ui-popover-enter z-[120] flex flex-col overflow-hidden rounded-[var(--radius-lg)] p-2"
          >
            {showSearchInPopover && (
              <div className="flex items-center gap-1.5 border-b border-[var(--border-subtle)] pb-2">
                <div className="relative min-w-0 flex-1">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-faint)]"
                    strokeWidth={2}
                  />
                  <input
                    ref={modelSearchInputRef}
                    value={modelSearch}
                    onChange={(e) => setModelSearch(e.target.value)}
                    placeholder="搜索模型…"
                    spellCheck={false}
                    className="ui-input !h-8.5 w-full !rounded-[var(--radius-sm)] !pr-3 !pl-8 !text-[12.5px]"
                  />
                </div>
                {hasNonChatModels && (
                  <button
                    type="button"
                    onClick={() => setChatOnlyFilter((v) => !v)}
                    className={`m3-press h-8 shrink-0 rounded-[var(--radius-sm)] px-2.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                      chatOnlyFilter
                        ? "bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)]"
                        : "bg-[var(--surface-tonal)] text-[var(--ink-secondary)]"
                    }`}
                  >
                    {chatOnlyFilter ? "仅对话" : "全部"}
                  </button>
                )}
              </div>
            )}

            <div className="flex items-center justify-between px-2.5 py-1.5 text-[11px] text-[var(--ink-muted)]">
              <span>
                {isUsingRemoteList
                  ? `已拉取模型（${filteredModels.length} / ${activeRemoteModels.length}）`
                  : `${activeProvider.name} 常用模型`}
              </span>
              {canFetchModels && (
                <button
                  type="button"
                  onClick={handleFetchModels}
                  className="font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                >
                  {fetchingModels ? "拉取中…" : isUsingRemoteList ? "刷新" : "拉取远端模型"}
                </button>
              )}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
              {filteredModels.length > 0 ? (
                filteredModels.map((id, idx) => {
                  const isSelected = model.trim() === id;
                  const isHighlighted = idx === activeModelIndex;
                  const isVision = isLikelyVisionModel(id);
                  return (
                    <button
                      key={id}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setActiveModelIndex(idx)}
                      onClick={() => {
                        setModel(id);
                        setTestResult(null);
                        setModelMenuOpen(false);
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] px-2.5 py-2 text-left transition-colors cursor-pointer ${
                        isSelected
                          ? "bg-[var(--surface-primary-container)] font-semibold text-[var(--surface-primary-on-container)]"
                          : isHighlighted
                            ? "bg-[var(--surface-tonal)] text-[var(--ink-primary)]"
                            : "text-[var(--ink-primary)] hover:bg-[var(--surface-tonal)]"
                      }`}
                    >
                      <span
                        title={id}
                        className="min-w-0 flex-1 truncate text-[13px]"
                      >
                        {id}
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        {isVision && (
                          <span className="rounded-full bg-[var(--surface-tertiary-container)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--surface-tertiary-on-container)]">
                            视觉
                          </span>
                        )}
                        {isSelected && (
                          <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2.3} />
                        )}
                      </span>
                    </button>
                  );
                })
              ) : (
                <div className="space-y-2 px-3 py-4 text-center text-[12px] text-[var(--ink-muted)]">
                  <div>未找到匹配的模型</div>
                  {modelSearch.trim() && (
                    <button
                      type="button"
                      onClick={() => {
                        setModel(modelSearch.trim());
                        setTestResult(null);
                        setModelMenuOpen(false);
                      }}
                      className="btn-secondary btn-sm !h-8 !text-[12px]"
                    >
                      使用「{modelSearch.trim()}」
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
