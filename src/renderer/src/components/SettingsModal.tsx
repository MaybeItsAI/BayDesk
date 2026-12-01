import React, { useEffect, useRef, useState } from "react";
import {
  Check,
  CheckCircle2,
  Folder,
  Info,
  KeyRound,
  Palette,
  Plus,
  SlidersHorizontal,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import type {
  AppSettings,
  ConnectionTestResult,
  EventTag,
  TagColorKey,
} from "../../../shared/types";
import appIcon from "../assets/app-icon.png";
import {
  getCourseTone,
  getTagToneByColor,
  TAG_COLOR_ORDER,
  TAG_COLOR_SWATCHES,
} from "../lib/palette";
import type {
  AccentPreference,
  DefaultNavPreference,
  DensityPreference,
  FontPreference,
  UiPreferences,
} from "../lib/preferences";
import type { ThemePreference } from "../lib/theme";
import {
  AI_PROVIDER_PRESETS,
  detectProviderId,
  getProviderPreset,
  ProviderLogo,
  type AiProviderId,
} from "./AiProviders";

export type SettingsTab = "appearance" | "interface" | "files" | "tags" | "api" | "about";

interface SettingsModalProps {
  open: boolean;
  initialTab?: SettingsTab;
  settings: AppSettings;
  theme: ThemePreference;
  prefs: UiPreferences;
  isMac: boolean;
  platform: string;
  onClose: () => void;
  onChangeTheme: (next: ThemePreference) => void;
  onChangePrefs: (patch: Partial<UiPreferences>) => void;
  onToast: (msg: string, tone?: "success" | "warn" | "error") => void;
}

const SHORTCUT_PRESETS = [
  "CommandOrControl+Shift+B",
  "Alt+Shift+Space",
  "CommandOrControl+Alt+B",
];

const ACCENT_OPTIONS: Array<{
  value: AccentPreference;
  label: string;
  swatch: string;
}> = [
  { value: "blue", label: "海湾蓝", swatch: "#1a6dff" },
  { value: "indigo", label: "靛青", swatch: "#4f46e5" },
  { value: "teal", label: "青碧", swatch: "#0d9488" },
  { value: "violet", label: "紫藤", swatch: "#7c3aed" },
  { value: "slate", label: "石墨", swatch: "#334155" },
];

const FONT_OPTIONS: Array<{
  value: FontPreference;
  label: string;
  sample: string;
  family: string;
}> = [
  {
    value: "sans",
    label: "现代黑体",
    sample: "Aa 永",
    family: '"Inter Variable", "Noto Sans SC Variable", sans-serif',
  },
  {
    value: "serif",
    label: "优雅宋体",
    sample: "Aa 永",
    family: '"Noto Serif SC Variable", Georgia, serif',
  },
  {
    value: "mono",
    label: "极客等宽",
    sample: "01 码",
    family: '"JetBrains Mono Variable", "Noto Sans SC Variable", monospace',
  },
  {
    value: "system",
    label: "系统默认",
    sample: "Aa 永",
    family: '-apple-system, "PingFang SC", "Segoe UI Variable", "Microsoft YaHei UI", sans-serif',
  },
];

const TAB_TITLES: Record<SettingsTab, string> = {
  appearance: "外观",
  interface: "界面",
  files: "文件",
  tags: "标签",
  api: "接口",
  about: "关于",
};

function formatShortcutLabel(acc: string, isMac: boolean): string {
  return isMac
    ? acc.replace(/CommandOrControl/gi, "Cmd")
    : acc.replace(/CommandOrControl/gi, "Ctrl");
}

function getFolderDisplayName(fullPath: string): string {
  const parts = fullPath.replace(/\\/g, "/").split("/").filter(Boolean);
  if (parts.length <= 2) return fullPath;
  return `${parts[parts.length - 2]} / ${parts[parts.length - 1]}`;
}

function getPlatformLabel(platform: string): string {
  if (platform === "darwin") return "macOS";
  if (platform === "win32") return "Windows";
  return "Linux";
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  initialTab = "appearance",
  settings,
  theme,
  prefs,
  isMac,
  platform,
  onClose,
  onChangeTheme,
  onChangePrefs,
  onToast,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [providerId, setProviderId] = useState<AiProviderId>(() =>
    detectProviderId(settings.ai.baseUrl)
  );
  const [baseUrl, setBaseUrl] = useState(settings.ai.baseUrl);
  const [model, setModel] = useState(settings.ai.model);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);
  const [newCourse, setNewCourse] = useState("");
  const [shortcutInput, setShortcutInput] = useState(settings.shortcut);
  const [tagDrafts, setTagDrafts] = useState<EventTag[]>(settings.eventTags);
  const [newTagName, setNewTagName] = useState("");
  const [newTagExamples, setNewTagExamples] = useState("");
  const [newTagColor, setNewTagColor] = useState<TagColorKey>("blue");

  const prevOpenRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Keep tag drafts synchronized when backend tags change (e.g. reset)
  useEffect(() => {
    setTagDrafts(settings.eventTags);
  }, [settings.eventTags]);

  // Initialize modal state strictly when transitioning from closed -> open
  useEffect(() => {
    const justOpened = open && !prevOpenRef.current;
    prevOpenRef.current = open;
    if (!justOpened) return;

    setActiveTab(initialTab);
    setProviderId(detectProviderId(settings.ai.baseUrl));
    setBaseUrl(settings.ai.baseUrl);
    setModel(settings.ai.model);
    setApiKeyInput("");
    setShortcutInput(settings.shortcut);
    setTagDrafts(settings.eventTags);
    setNewTagName("");
    setNewTagExamples("");
    setTestResult(null);
  }, [
    open,
    initialTab,
    settings.ai.baseUrl,
    settings.ai.model,
    settings.shortcut,
    settings.eventTags,
  ]);

  // Escape key closes modal without resetting active tab on parent re-renders
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  if (!open) return null;

  const activeProvider = getProviderPreset(providerId);
  const canAddCourse = newCourse.trim().length > 0;
  const isAiDirty =
    baseUrl.trim() !== settings.ai.baseUrl.trim() ||
    model.trim() !== settings.ai.model.trim() ||
    apiKeyInput.trim().length > 0;
  const canSaveAi = baseUrl.trim().length > 0 && model.trim().length > 0 && isAiDirty;
  const canTestAi =
    !testing &&
    baseUrl.trim().length > 0 &&
    model.trim().length > 0 &&
    (settings.ai.hasApiKey || apiKeyInput.trim().length > 0);

  function handleSelectProvider(id: AiProviderId) {
    setProviderId(id);
    setTestResult(null);
    const preset = getProviderPreset(id);
    if (id === "custom") {
      if (detectProviderId(baseUrl) !== "custom") {
        setBaseUrl("");
        setModel("");
      }
      return;
    }
    setBaseUrl(preset.baseUrl);
    setModel(preset.defaultModel);
  }

  function handleBaseUrlChange(nextUrl: string) {
    setBaseUrl(nextUrl);
    const detected = detectProviderId(nextUrl);
    if (detected !== "custom") {
      setProviderId(detected);
    } else if (providerId !== "custom") {
      setProviderId("custom");
    }
  }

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

  async function addCourse() {
    const clean = newCourse.trim();
    if (!clean) return;
    if (settings.courses.includes(clean)) {
      onToast("课程已存在", "warn");
      return;
    }
    await window.baydesk.updateCourses([...settings.courses, clean]);
    setNewCourse("");
    onToast(`已添加课程：${clean}`, "success");
  }

  async function removeCourse(course: string) {
    await window.baydesk.updateCourses(settings.courses.filter((c) => c !== course));
  }

  async function pickArchiveRoot() {
    const res = await window.baydesk.pickArchiveRoot();
    if (res.ok && res.archiveRoot) {
      onToast("归档目录已更新", "success");
    }
  }

  async function saveShortcut(acc: string) {
    setShortcutInput(acc);
    const res = await window.baydesk.updateShortcut(acc);
    if (res.ok) onToast("快捷键已更新", "success");
    else onToast("快捷键注册失败", "warn");
  }

  async function handleClearData() {
    await window.baydesk.clearAllData();
    onToast("已清空数据", "success");
  }

  async function handleAddTag() {
    const cleanName = newTagName.trim();
    if (!cleanName) return;
    if (tagDrafts.some((t) => t.name === cleanName)) {
      onToast("标签已存在", "warn");
      return;
    }
    const next: EventTag[] = [
      ...tagDrafts,
      {
        id: `tag-${Date.now()}`,
        name: cleanName,
        examples: newTagExamples.trim(),
        color: newTagColor,
      },
    ];
    setTagDrafts(next);
    setNewTagName("");
    setNewTagExamples("");
    await window.baydesk.updateEventTags(next);
    onToast(`已添加标签：${cleanName}`, "success");
  }

  async function handleRemoveTag(id: string) {
    const next = tagDrafts.filter((t) => t.id !== id);
    setTagDrafts(next);
    await window.baydesk.updateEventTags(next);
  }

  async function handleCycleTagColor(id: string) {
    const next = tagDrafts.map((t) => {
      if (t.id !== id) return t;
      const idx = TAG_COLOR_ORDER.indexOf(t.color);
      const nextColor = TAG_COLOR_ORDER[(idx + 1) % TAG_COLOR_ORDER.length];
      return { ...t, color: nextColor };
    });
    setTagDrafts(next);
    await window.baydesk.updateEventTags(next);
  }

  async function handleCommitTagExamples(id: string) {
    const original = settings.eventTags.find((t) => t.id === id);
    const current = tagDrafts.find((t) => t.id === id);
    if (!current || (original && original.examples.trim() === current.examples.trim())) {
      return;
    }
    await window.baydesk.updateEventTags(tagDrafts);
    onToast("已更新标签示例", "success");
  }

  const navTabs: Array<{
    key: SettingsTab;
    label: string;
    icon: React.ReactNode;
    dot?: boolean;
  }> = [
    {
      key: "appearance",
      label: "外观",
      icon: <Palette className="h-[16px] w-[16px]" strokeWidth={1.85} />,
    },
    {
      key: "interface",
      label: "界面",
      icon: <SlidersHorizontal className="h-[16px] w-[16px]" strokeWidth={1.85} />,
    },
    {
      key: "files",
      label: "文件",
      icon: <Folder className="h-[16px] w-[16px]" strokeWidth={1.85} />,
    },
    {
      key: "tags",
      label: "标签",
      icon: <Tag className="h-[16px] w-[16px]" strokeWidth={1.85} />,
    },
    {
      key: "api",
      label: "接口",
      icon: <KeyRound className="h-[16px] w-[16px]" strokeWidth={1.85} />,
      dot: !settings.ai.hasApiKey,
    },
    {
      key: "about",
      label: "关于",
      icon: <Info className="h-[16px] w-[16px]" strokeWidth={1.85} />,
    },
  ];

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/30 p-5 backdrop-blur-[2px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="ui-dialog flex h-[564px] max-h-[88vh] w-full max-w-[780px] overflow-hidden rounded-[14px]"
      >
        {/* Left Settings Navigation Rail */}
        <aside className="flex w-[176px] shrink-0 flex-col border-r border-[var(--sidebar-border)] bg-[var(--sidebar-bg)] p-3 select-none">
          <div className="px-2.5 pt-1 pb-2.5 text-[11.5px] font-semibold tracking-[0.03em] text-[var(--sidebar-muted)]">
            设置
          </div>
          <nav className="space-y-1">
            {navTabs.map((item) => {
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveTab(item.key)}
                  className={`group flex h-[34px] w-full items-center justify-between rounded-[9px] px-2.5 text-[13.5px] transition-colors cursor-pointer ${
                    active
                      ? "bg-[var(--sidebar-active-bg)] font-[550] text-[var(--sidebar-ink-active)]"
                      : "font-[460] text-[var(--sidebar-ink)] hover:bg-[var(--sidebar-hover)]"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <span
                      className={`shrink-0 transition-colors ${
                        active
                          ? "text-[var(--sidebar-accent)]"
                          : "text-[var(--sidebar-icon)] group-hover:text-[var(--sidebar-ink-active)]"
                      }`}
                    >
                      {item.icon}
                    </span>
                    <span className="leading-none">{item.label}</span>
                  </span>
                  {item.dot && (
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Right Content Pane */}
        <div className="flex min-w-0 flex-1 flex-col bg-[var(--surface-canvas)]">
          {/* Header */}
          <div className="flex h-[50px] shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-6 select-none">
            <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--ink-primary)]">
              {TAB_TITLES[activeTab]}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭设置"
              className="flex h-7 w-7 items-center justify-center rounded-[7px] text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              <X className="h-4 w-4" strokeWidth={1.9} />
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto px-6 py-5">
            {activeTab === "appearance" && (
              <div className="space-y-5">
                {/* Theme Selector Cards */}
                <div className="space-y-2.5">
                  <div className="text-[13px] font-semibold text-[var(--ink-primary)]">
                    主题模式
                  </div>
                  <div className="grid grid-cols-3 gap-2.5">
                    {(
                      [
                        { value: "light", label: "浅色" },
                        { value: "dark", label: "深色" },
                        { value: "system", label: "跟随系统" },
                      ] as Array<{ value: ThemePreference; label: string }>
                    ).map((opt) => {
                      const selected = theme === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => onChangeTheme(opt.value)}
                          className={`group flex flex-col overflow-hidden rounded-[10px] border p-2 text-left transition-all cursor-pointer ${
                            selected
                              ? "border-[var(--accent)] bg-[var(--accent-soft)]/50 ring-1 ring-[var(--accent)]"
                              : "border-[var(--border-subtle)] bg-[var(--surface-subtle)]/60 hover:border-[var(--border-strong)]"
                          }`}
                        >
                          <div className="mb-2 flex h-11 w-full overflow-hidden rounded-[6px] border border-black/10">
                            {opt.value === "light" && (
                              <>
                                <div className="w-1/3 bg-[#eef2f7] p-1.5">
                                  <div className="h-1.5 w-full rounded-sm bg-[#1a6dff]/70" />
                                  <div className="mt-1 h-1 w-3/4 rounded-sm bg-slate-300" />
                                </div>
                                <div className="flex-1 bg-white p-1.5">
                                  <div className="h-1.5 w-2/3 rounded-sm bg-slate-200" />
                                  <div className="mt-1.5 h-1 w-full rounded-sm bg-slate-100" />
                                  <div className="mt-1 h-1 w-4/5 rounded-sm bg-slate-100" />
                                </div>
                              </>
                            )}
                            {opt.value === "dark" && (
                              <>
                                <div className="w-1/3 bg-[#141821] p-1.5">
                                  <div className="h-1.5 w-full rounded-sm bg-[#4c8dff]/85" />
                                  <div className="mt-1 h-1 w-3/4 rounded-sm bg-slate-700" />
                                </div>
                                <div className="flex-1 bg-[#1b202b] p-1.5">
                                  <div className="h-1.5 w-2/3 rounded-sm bg-slate-600" />
                                  <div className="mt-1.5 h-1 w-full rounded-sm bg-slate-700/80" />
                                  <div className="mt-1 h-1 w-4/5 rounded-sm bg-slate-700/80" />
                                </div>
                              </>
                            )}
                            {opt.value === "system" && (
                              <>
                                <div className="flex w-1/2 flex-col bg-[#eef2f7] p-1.5">
                                  <div className="h-1.5 w-3/4 rounded-sm bg-[#1a6dff]/75" />
                                  <div className="mt-1.5 h-1 w-full rounded-sm bg-slate-300" />
                                </div>
                                <div className="flex w-1/2 flex-col bg-[#1b202b] p-1.5">
                                  <div className="h-1.5 w-3/4 rounded-sm bg-[#4c8dff]/80" />
                                  <div className="mt-1.5 h-1 w-full rounded-sm bg-slate-700" />
                                </div>
                              </>
                            )}
                          </div>

                          <div className="flex items-center justify-between px-0.5">
                            <span className="text-[12.5px] font-[520] text-[var(--ink-primary)]">
                              {opt.label}
                            </span>
                            {selected && (
                              <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[var(--accent)] text-white">
                                <Check className="h-2.5 w-2.5" strokeWidth={3} />
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Accent Swatches */}
                <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-4">
                  <div className="text-[13px] font-semibold text-[var(--ink-primary)]">
                    强调色
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {ACCENT_OPTIONS.map((opt) => {
                      const selected = prefs.accent === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => onChangePrefs({ accent: opt.value })}
                          className={`inline-flex h-8 items-center gap-2 rounded-[8px] border px-3 text-[12.5px] transition-colors cursor-pointer ${
                            selected
                              ? "border-[var(--accent)] bg-[var(--accent-soft)] font-[540] text-[var(--accent-ink)]"
                              : "border-[var(--border-subtle)] bg-[var(--surface-canvas)] font-[480] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                          }`}
                        >
                          <span
                            className="h-3 w-3 rounded-full"
                            style={{ backgroundColor: opt.swatch }}
                          />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Selectable Font Presets */}
                <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-4">
                  <div className="text-[13px] font-semibold text-[var(--ink-primary)]">
                    字体风格
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    {FONT_OPTIONS.map((opt) => {
                      const selected = prefs.font === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => onChangePrefs({ font: opt.value })}
                          className={`flex items-center justify-between rounded-[9px] border px-3.5 py-2.5 text-left transition-all cursor-pointer ${
                            selected
                              ? "border-[var(--accent)] bg-[var(--accent-soft)]/60 ring-1 ring-[var(--accent)]"
                              : "border-[var(--border-subtle)] bg-[var(--surface-canvas)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-subtle)]/60"
                          }`}
                        >
                          <div className="min-w-0">
                            <div
                              className="text-[13.5px] font-[540] text-[var(--ink-primary)]"
                              style={{ fontFamily: opt.family }}
                            >
                              {opt.label}
                            </div>
                          </div>
                          <span
                            className={`text-[14px] font-[520] ${
                              selected
                                ? "text-[var(--accent-ink)]"
                                : "text-[var(--ink-muted)]"
                            }`}
                            style={{ fontFamily: opt.family }}
                          >
                            {opt.sample}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {activeTab === "interface" && (
              <div className="divide-y divide-[var(--border-subtle)]">
                {/* Default Startup View */}
                <div className="flex flex-wrap items-center justify-between gap-4 pb-4">
                  <div>
                    <div className="text-[13.5px] font-[520] text-[var(--ink-primary)]">
                      启动默认页
                    </div>
                    <div className="mt-0.5 text-[12px] text-[var(--ink-muted)]">
                      打开应用时首先进入的视图
                    </div>
                  </div>
                  <div className="ui-segmented">
                    {(
                      [
                        { value: "overview", label: "仪表盘" },
                        { value: "calendar", label: "日历" },
                        { value: "files", label: "文件" },
                      ] as Array<{ value: DefaultNavPreference; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => onChangePrefs({ defaultNav: opt.value })}
                        className={`h-[26px] rounded-[6px] px-3 text-[12px] font-[520] transition-all cursor-pointer ${
                          prefs.defaultNav === opt.value
                            ? "bg-[var(--surface-canvas)] text-[var(--ink-primary)] shadow-[var(--shadow-xs)]"
                            : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* List Density */}
                <div className="flex flex-wrap items-center justify-between gap-4 py-4">
                  <div>
                    <div className="text-[13.5px] font-[520] text-[var(--ink-primary)]">
                      列表密度
                    </div>
                    <div className="mt-0.5 text-[12px] text-[var(--ink-muted)]">
                      调整日程与文件列表的行高间距
                    </div>
                  </div>
                  <div className="ui-segmented">
                    {(
                      [
                        { value: "standard", label: "标准" },
                        { value: "compact", label: "紧凑" },
                      ] as Array<{ value: DensityPreference; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => onChangePrefs({ density: opt.value })}
                        className={`h-[26px] rounded-[6px] px-3 text-[12px] font-[520] transition-all cursor-pointer ${
                          prefs.density === opt.value
                            ? "bg-[var(--surface-canvas)] text-[var(--ink-primary)] shadow-[var(--shadow-xs)]"
                            : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Sidebar Courses Toggle */}
                <div className="flex items-center justify-between gap-4 py-4">
                  <div>
                    <div className="text-[13.5px] font-[520] text-[var(--ink-primary)]">
                      侧栏显示课程
                    </div>
                    <div className="mt-0.5 text-[12px] text-[var(--ink-muted)]">
                      在左侧导航栏显示课程快捷筛选列表
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={prefs.showCoursesInSidebar}
                    onClick={() =>
                      onChangePrefs({
                        showCoursesInSidebar: !prefs.showCoursesInSidebar,
                      })
                    }
                    className={`relative inline-flex h-[22px] w-[38px] shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                      prefs.showCoursesInSidebar
                        ? "bg-[var(--accent)]"
                        : "bg-[var(--border-strong)]"
                    }`}
                  >
                    <span
                      className={`inline-block h-[16px] w-[16px] rounded-full bg-white shadow-xs transition-transform ${
                        prefs.showCoursesInSidebar ? "translate-x-[19px]" : "translate-x-[3px]"
                      }`}
                    />
                  </button>
                </div>

                {/* Global Quick Launcher Shortcut */}
                <div className="space-y-2.5 pt-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-[13.5px] font-[520] text-[var(--ink-primary)]">
                        快捷悬浮框
                      </div>
                      <div className="mt-0.5 text-[12px] text-[var(--ink-muted)]">
                        任意窗口一键呼出解析通知或拖入文件
                      </div>
                    </div>
                    <span
                      className={`rounded-[6px] border px-2 py-0.5 text-[11.5px] font-[520] ${
                        settings.shortcutRegistered
                          ? "border-[var(--tone-success-border)] bg-[var(--tone-success-bg)] text-[var(--tone-success-ink)]"
                          : "border-[var(--tone-amber-border)] bg-[var(--tone-amber-bg)] text-[var(--tone-amber-ink)]"
                      }`}
                    >
                      {settings.shortcutRegistered ? "已启用" : "未注册"}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {SHORTCUT_PRESETS.map((preset) => {
                      const selected = shortcutInput === preset;
                      return (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => saveShortcut(preset)}
                          className={`h-8 rounded-[7px] border px-3 font-mono text-[12px] transition-colors cursor-pointer ${
                            selected
                              ? "border-[var(--accent)]/40 bg-[var(--accent-soft)] font-[550] text-[var(--accent-ink)]"
                              : "border-[var(--border-default)] bg-[var(--surface-subtle)] font-[480] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                          }`}
                        >
                          {formatShortcutLabel(preset, isMac)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {activeTab === "files" && (
              <div className="divide-y divide-[var(--border-subtle)]">
                {/* Archive Root */}
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
                  <div className="min-w-0 flex-1">
                    <div className="text-[13.5px] font-[520] text-[var(--ink-primary)]">
                      归档目录
                    </div>
                    <div
                      title={settings.archiveRoot}
                      className="mt-0.5 truncate text-[12px] text-[var(--ink-muted)]"
                    >
                      {getFolderDisplayName(settings.archiveRoot)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={pickArchiveRoot}
                    className="btn-secondary btn-sm shrink-0"
                  >
                    更改目录
                  </button>
                </div>

                {/* Course Folders */}
                <div className="space-y-3 py-4">
                  <div>
                    <div className="text-[13.5px] font-[520] text-[var(--ink-primary)]">
                      课程目录
                    </div>
                    <div className="mt-0.5 text-[12px] text-[var(--ink-muted)]">
                      用于自动归档子目录及侧栏课程筛选
                    </div>
                  </div>

                  {settings.courses.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {settings.courses.map((course) => {
                        const tone = getCourseTone(course, settings.courses);
                        return (
                          <span
                            key={course}
                            className="inline-flex h-7 items-center gap-1 rounded-[7px] pr-1.5 pl-2.5 text-[12px] font-[500]"
                            style={{ backgroundColor: tone.bg, color: tone.ink }}
                          >
                            <span>{course}</span>
                            <button
                              type="button"
                              onClick={() => removeCourse(course)}
                              aria-label={`移除 ${course}`}
                              className="flex h-4 w-4 items-center justify-center rounded-[4px] transition-colors hover:bg-black/10 cursor-pointer"
                            >
                              <X className="h-3 w-3" strokeWidth={2.2} />
                            </button>
                          </span>
                        );
                      })}
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <input
                      value={newCourse}
                      onChange={(e) => setNewCourse(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && canAddCourse) addCourse();
                      }}
                      placeholder="输入课程名称"
                      className="ui-input flex-1"
                    />
                    <button
                      type="button"
                      disabled={!canAddCourse}
                      onClick={addCourse}
                      className="btn-secondary btn-sm shrink-0"
                    >
                      <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                      <span>添加</span>
                    </button>
                  </div>
                </div>

                {/* Clear Data */}
                <div className="flex items-center justify-between gap-3 pt-4">
                  <div>
                    <div className="text-[13.5px] font-[520] text-[var(--ink-primary)]">
                      清空数据
                    </div>
                    <div className="mt-0.5 text-[12px] text-[var(--ink-muted)]">
                      清空所有日程、文件记录、模板与资料（保留接口配置）
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleClearData}
                    className="btn-secondary btn-sm shrink-0"
                  >
                    清空
                  </button>
                </div>
              </div>
            )}

            {activeTab === "tags" && (
              <div className="space-y-4">
                <div>
                  <div className="text-[13.5px] font-[540] text-[var(--ink-primary)]">
                    事件标签
                  </div>
                  <div className="mt-0.5 text-[12px] text-[var(--ink-muted)]">
                    AI 仅可从下方标签中选择分类，不会自创标签；填写适用示例可提升识别准确度
                  </div>
                </div>

                {/* Existing Tags List */}
                <div className="space-y-2">
                  {tagDrafts.length === 0 ? (
                    <div className="rounded-[10px] border border-dashed border-[var(--border-default)] bg-[var(--surface-subtle)]/50 py-6 text-center text-[12.5px] text-[var(--ink-muted)]">
                      暂无标签，请在下方添加
                    </div>
                  ) : (
                    tagDrafts.map((tag) => {
                      const tone = getTagToneByColor(tag.color);
                      return (
                        <div
                          key={tag.id}
                          className="flex items-center gap-2.5 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-2.5 shadow-[var(--shadow-xs)]"
                        >
                          <button
                            type="button"
                            onClick={() => handleCycleTagColor(tag.id)}
                            title="点击切换颜色"
                            className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-[6px] px-2.5 text-[12px] font-[540] transition-opacity hover:opacity-85 cursor-pointer"
                            style={{ backgroundColor: tone.bg, color: tone.ink }}
                          >
                            <span
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ backgroundColor: tone.ink }}
                            />
                            <span>{tag.name}</span>
                          </button>

                          <input
                            value={tag.examples}
                            onChange={(e) => {
                              const val = e.target.value;
                              setTagDrafts((prev) =>
                                prev.map((t) =>
                                  t.id === tag.id ? { ...t, examples: val } : t
                                )
                              );
                            }}
                            onBlur={() => handleCommitTagExamples(tag.id)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                (e.target as HTMLInputElement).blur();
                              }
                            }}
                            placeholder="填写适用示例，如：实验报告、课后作业、小组项目"
                            className="ui-input !h-8 min-w-0 flex-1 !border-transparent !bg-[var(--surface-subtle)] !text-[12.5px] focus:!border-[var(--accent)] focus:!bg-[var(--surface-canvas)]"
                          />

                          <button
                            type="button"
                            onClick={() => handleRemoveTag(tag.id)}
                            aria-label={`删除标签 ${tag.name}`}
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] text-[var(--ink-faint)] transition-colors hover:bg-[var(--tone-danger-bg)] hover:text-[var(--tone-danger-ink)] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.85} />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Add New Tag Form */}
                <div className="space-y-2.5 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-[540] text-[var(--ink-secondary)]">
                      新增标签
                    </span>
                    <div className="flex items-center gap-1.5">
                      {TAG_COLOR_ORDER.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setNewTagColor(c)}
                          aria-label={`选择颜色 ${c}`}
                          className={`flex h-4 w-4 items-center justify-center rounded-full transition-transform cursor-pointer ${
                            newTagColor === c
                              ? "scale-110 ring-2 ring-[var(--ink-primary)]/35 ring-offset-1 ring-offset-[var(--surface-subtle)]"
                              : "opacity-75 hover:opacity-100"
                          }`}
                          style={{ backgroundColor: TAG_COLOR_SWATCHES[c] }}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-12 gap-2">
                    <input
                      value={newTagName}
                      onChange={(e) => setNewTagName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && newTagName.trim()) handleAddTag();
                      }}
                      placeholder="标签名（如：科研）"
                      className="ui-input col-span-4 !h-8.5 !text-[13px]"
                    />
                    <input
                      value={newTagExamples}
                      onChange={(e) => setNewTagExamples(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && newTagName.trim()) handleAddTag();
                      }}
                      placeholder="适用示例（如：组会、论文审稿、开题答辩）"
                      className="ui-input col-span-6 !h-8.5 !text-[13px]"
                    />
                    <button
                      type="button"
                      disabled={!newTagName.trim()}
                      onClick={handleAddTag}
                      className="btn-secondary col-span-2 !h-8.5 !px-2 !text-[12.5px]"
                    >
                      <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                      <span>添加</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {activeTab === "api" && (
              <div className="space-y-4">
                {/* Provider Header */}
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-[13.5px] font-[540] text-[var(--ink-primary)]">
                      AI 服务商
                    </div>
                    <div className="mt-0.5 text-[12px] text-[var(--ink-muted)]">
                      选择预设服务商或填入任意中转站地址，密钥仅加密保存在本地
                    </div>
                  </div>
                  <span
                    className={`inline-flex shrink-0 items-center rounded-[6px] border px-2 py-0.5 text-[11.5px] font-[520] ${
                      settings.ai.hasApiKey
                        ? "border-[var(--tone-success-border)] bg-[var(--tone-success-bg)] text-[var(--tone-success-ink)]"
                        : "border-[var(--tone-amber-border)] bg-[var(--tone-amber-bg)] text-[var(--tone-amber-ink)]"
                    }`}
                  >
                    {settings.ai.hasApiKey ? "已配置" : "未配置"}
                  </span>
                </div>

                {/* Multi-Provider Grid */}
                <div className="grid grid-cols-4 gap-2">
                  {AI_PROVIDER_PRESETS.map((preset) => {
                    const selected = providerId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectProvider(preset.id)}
                        className={`flex items-center gap-2 rounded-[9px] border px-2.5 py-2 text-left transition-all cursor-pointer ${
                          selected
                            ? "border-[var(--accent)] bg-[var(--accent-soft)]/70 ring-1 ring-[var(--accent)]"
                            : "border-[var(--border-subtle)] bg-[var(--surface-canvas)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-subtle)]"
                        }`}
                      >
                        <ProviderLogo
                          id={preset.id}
                          className="h-[18px] w-[18px] shrink-0"
                        />
                        <span
                          className={`truncate text-[12.5px] ${
                            selected
                              ? "font-[560] text-[var(--ink-primary)]"
                              : "font-[480] text-[var(--ink-secondary)]"
                          }`}
                        >
                          {preset.name}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Endpoint & Model & Key Form */}
                <div className="space-y-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-4">
                  <div className="space-y-1.5">
                    <label className="block text-[12px] font-[520] text-[var(--ink-secondary)]">
                      接口地址
                    </label>
                    <input
                      value={baseUrl}
                      onChange={(e) => handleBaseUrlChange(e.target.value)}
                      placeholder={activeProvider.placeholderUrl}
                      className="ui-input w-full font-mono !text-[12.5px]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-[12px] font-[520] text-[var(--ink-secondary)]">
                      模型名称
                    </label>
                    <input
                      value={model}
                      onChange={(e) => setModel(e.target.value)}
                      placeholder={activeProvider.placeholderModel}
                      className="ui-input w-full font-mono !text-[12.5px]"
                    />
                    {activeProvider.models.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {activeProvider.models.map((m) => {
                          const picked = model.trim() === m;
                          return (
                            <button
                              key={m}
                              type="button"
                              onClick={() => setModel(m)}
                              className={`h-6 rounded-[6px] border px-2 font-mono text-[11px] transition-colors cursor-pointer ${
                                picked
                                  ? "border-[var(--accent)]/40 bg-[var(--accent-soft)] font-[540] text-[var(--accent-ink)]"
                                  : "border-[var(--border-default)] bg-[var(--surface-canvas)] text-[var(--ink-muted)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                              }`}
                            >
                              {m}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-[12px] font-[520] text-[var(--ink-secondary)]">
                      API Key
                    </label>
                    <input
                      type="password"
                      value={apiKeyInput}
                      onChange={(e) => setApiKeyInput(e.target.value)}
                      placeholder={settings.ai.hasApiKey ? settings.ai.apiKeyMasked : "sk-..."}
                      className="ui-input w-full font-mono !text-[12.5px]"
                    />
                  </div>
                </div>

                {testResult && (
                  <div
                    className={`flex items-center gap-2 rounded-[9px] border px-3.5 py-2 text-[13px] ${
                      testResult.ok
                        ? "border-[var(--tone-success-border)] bg-[var(--tone-success-bg)] text-[var(--tone-success-ink)]"
                        : "border-[var(--tone-danger-border)] bg-[var(--tone-danger-bg)] text-[var(--tone-danger-ink)]"
                    }`}
                  >
                    {testResult.ok && (
                      <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={2} />
                    )}
                    <span className="truncate">
                      {testResult.ok
                        ? testResult.message || "连接正常"
                        : testResult.message || "连接失败，请检查配置"}
                    </span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  {settings.ai.hasApiKey ? (
                    <button
                      type="button"
                      onClick={clearApiKey}
                      className="h-8 rounded-[7px] px-2.5 text-[12.5px] font-[500] text-[var(--tone-danger-ink)] transition-colors hover:bg-[var(--tone-danger-bg)] cursor-pointer"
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
            )}

            {activeTab === "about" && (
              <div className="space-y-5">
                {/* Brand Card */}
                <div className="flex items-center gap-4 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-4">
                  <img
                    src={appIcon}
                    alt="BayDesk"
                    draggable={false}
                    className="h-12 w-12 shrink-0 object-contain drop-shadow-[0_2px_4px_rgba(15,23,42,0.14)]"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[16px] font-semibold tracking-[-0.02em] text-[var(--ink-primary)]">
                        BayDesk
                      </span>
                      <span className="tabular-nums rounded-[6px] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--ink-muted)]">
                        v0.1.0
                      </span>
                    </div>
                    <p className="mt-1 text-[12.5px] text-[var(--ink-muted)]">
                      跨平台桌面智能效率看板 · 日程解析、课程归档与本地速填
                    </p>
                  </div>
                </div>

                {/* Details */}
                <div className="overflow-hidden rounded-[10px] border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
                  <div className="flex items-center justify-between gap-4 px-4 py-3 text-[13px]">
                    <span className="text-[var(--ink-muted)]">运行平台</span>
                    <span className="font-[500] text-[var(--ink-primary)]">
                      {getPlatformLabel(platform)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4 px-4 py-3 text-[13px]">
                    <span className="text-[var(--ink-muted)]">隐私策略</span>
                    <span className="font-[500] text-[var(--ink-primary)]">
                      本地优先存储
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4 px-4 py-3 text-[13px]">
                    <span className="text-[var(--ink-muted)]">新建日程或归档</span>
                    <kbd className="rounded-[5px] border border-[var(--border-default)] bg-[var(--surface-subtle)] px-2 py-0.5 font-mono text-[11.5px] text-[var(--ink-secondary)]">
                      {isMac ? "⌘ N" : "Ctrl + N"}
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between gap-4 px-4 py-3 text-[13px]">
                    <span className="text-[var(--ink-muted)]">快捷搜索</span>
                    <kbd className="rounded-[5px] border border-[var(--border-default)] bg-[var(--surface-subtle)] px-2 py-0.5 font-mono text-[11.5px] text-[var(--ink-secondary)]">
                      {isMac ? "⌘ K" : "Ctrl + K"}
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between gap-4 px-4 py-3 text-[13px]">
                    <span className="text-[var(--ink-muted)]">打开设置</span>
                    <kbd className="rounded-[5px] border border-[var(--border-default)] bg-[var(--surface-subtle)] px-2 py-0.5 font-mono text-[11.5px] text-[var(--ink-secondary)]">
                      {isMac ? "⌘ ," : "Ctrl + ,"}
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between gap-4 px-4 py-3 text-[13px]">
                    <span className="text-[var(--ink-muted)]">切换分类</span>
                    <kbd className="rounded-[5px] border border-[var(--border-default)] bg-[var(--surface-subtle)] px-2 py-0.5 font-mono text-[11.5px] text-[var(--ink-secondary)]">
                      {isMac ? "⌥ ↑ / ⌥ ↓" : "Alt + ↑ / Alt + ↓"}
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between gap-4 px-4 py-3 text-[13px]">
                    <span className="text-[var(--ink-muted)]">快捷键列表</span>
                    <kbd className="rounded-[5px] border border-[var(--border-default)] bg-[var(--surface-subtle)] px-2 py-0.5 font-mono text-[11.5px] text-[var(--ink-secondary)]">
                      ?
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between gap-4 px-4 py-3 text-[13px]">
                    <span className="text-[var(--ink-muted)]">快捷悬浮框</span>
                    <kbd className="rounded-[5px] border border-[var(--border-default)] bg-[var(--surface-subtle)] px-2 py-0.5 font-mono text-[11.5px] text-[var(--ink-secondary)]">
                      {formatShortcutLabel(settings.shortcut, isMac)}
                    </kbd>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
