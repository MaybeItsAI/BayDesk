import React, { useState } from "react";
import { CheckCircle2, Plus, X } from "lucide-react";
import type { AppSettings, ConnectionTestResult } from "../../../shared/types";
import { getCourseTone } from "../lib/palette";
import type { ThemePreference } from "../lib/theme";

interface SettingsViewProps {
  settings: AppSettings;
  theme: ThemePreference;
  isMac: boolean;
  onChangeTheme: (next: ThemePreference) => void;
  onToast: (msg: string, tone?: "success" | "warn" | "error") => void;
}

const SHORTCUT_PRESETS = [
  "CommandOrControl+Shift+B",
  "Alt+Shift+Space",
  "CommandOrControl+Alt+B",
];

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

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  theme,
  isMac,
  onChangeTheme,
  onToast,
}) => {
  const [baseUrl, setBaseUrl] = useState(settings.ai.baseUrl);
  const [model, setModel] = useState(settings.ai.model);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);

  const [newCourse, setNewCourse] = useState("");
  const [shortcutInput, setShortcutInput] = useState(settings.shortcut);

  async function saveAiConfig() {
    await window.baydesk.updateAiSettings({
      baseUrl,
      model,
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
    if (apiKeyInput.trim()) {
      await window.baydesk.updateAiSettings({
        baseUrl,
        model,
        apiKey: apiKeyInput.trim(),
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

  async function handleResetDemo() {
    await window.baydesk.resetDemoData();
    onToast("已恢复初始数据", "success");
  }

  return (
    <div className="mx-auto max-w-[740px] space-y-6 p-6 lg:p-7">
      <h1 className="text-[24px] font-medium tracking-[-0.01em] text-[var(--m3-on-surface)]">
        设置
      </h1>

      {/* Appearance */}
      <section className="rounded-[20px] bg-[var(--m3-surface-subtle)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-[16px] font-medium text-[var(--m3-on-surface)]">
            主题外观
          </h2>
          <div className="inline-flex rounded-full bg-[var(--m3-surface-container)] p-1">
            {(
              [
                { value: "light", label: "浅色" },
                { value: "dark", label: "深色" },
                { value: "system", label: "跟随系统" },
              ] as Array<{ value: ThemePreference; label: string }>
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => onChangeTheme(opt.value)}
                className={`h-8 rounded-full px-4 text-[12px] font-medium transition-colors cursor-pointer ${
                  theme === opt.value
                    ? "bg-[var(--m3-surface-canvas)] text-[var(--m3-on-surface)] shadow-xs"
                    : "text-[var(--m3-on-surface-variant)] hover:text-[var(--m3-on-surface)]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* AI Settings */}
      <section className="space-y-4 rounded-[20px] bg-[var(--m3-surface-subtle)] p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-[16px] font-medium text-[var(--m3-on-surface)]">
            AI 接口
          </h2>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium ${
              settings.ai.hasApiKey
                ? "bg-[var(--m3-success-bg)] text-[var(--m3-success-ink)]"
                : "bg-[var(--m3-review-bg)] text-[var(--m3-review-ink)]"
            }`}
          >
            {settings.ai.hasApiKey ? "已配置" : "未配置"}
          </span>
        </div>

        <div className="space-y-3">
          <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-12">
            <label className="text-[14px] text-[var(--m3-on-surface-variant)] sm:col-span-3">
              Base URL
            </label>
            <input
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://api.deepseek.com/v1"
              className="m3-input bg-[var(--m3-surface-canvas)] sm:col-span-9"
            />
          </div>

          <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-12">
            <label className="text-[14px] text-[var(--m3-on-surface-variant)] sm:col-span-3">
              模型
            </label>
            <input
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="deepseek-chat"
              className="m3-input bg-[var(--m3-surface-canvas)] sm:col-span-9"
            />
          </div>

          <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-12">
            <label className="text-[14px] text-[var(--m3-on-surface-variant)] sm:col-span-3">
              API Key
            </label>
            <input
              type="password"
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder={settings.ai.hasApiKey ? settings.ai.apiKeyMasked : "sk-..."}
              className="m3-input bg-[var(--m3-surface-canvas)] sm:col-span-9"
            />
          </div>
        </div>

        {testResult && (
          <div
            className={`flex items-center gap-2 rounded-2xl px-4 py-2.5 text-[14px] ${
              testResult.ok
                ? "bg-[var(--m3-success-bg)] text-[var(--m3-success-ink)]"
                : "bg-[var(--m3-urgent-bg)] text-[var(--m3-urgent-ink)]"
            }`}
          >
            {testResult.ok && <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={2} />}
            <span>{testResult.ok ? "连接正常" : "连接失败，请检查配置"}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          {settings.ai.hasApiKey ? (
            <button
              type="button"
              onClick={clearApiKey}
              className="h-9 rounded-full px-3 text-[12px] font-medium text-[var(--m3-urgent-ink)] transition-colors hover:bg-[var(--m3-urgent-bg)] cursor-pointer"
            >
              清除 Key
            </button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={testing}
              onClick={runConnectionTest}
              className="m3-btn-tonal m3-btn-sm"
            >
              {testing ? "测试中…" : "测试连接"}
            </button>
            <button
              type="button"
              onClick={saveAiConfig}
              className="m3-btn-filled m3-btn-sm"
            >
              保存
            </button>
          </div>
        </div>
      </section>

      {/* Courses */}
      <section className="space-y-4 rounded-[20px] bg-[var(--m3-surface-subtle)] p-5">
        <h2 className="text-[16px] font-medium text-[var(--m3-on-surface)]">
          本学期课程
        </h2>

        <div className="flex flex-wrap gap-2">
          {settings.courses.map((course) => {
            const tone = getCourseTone(course, settings.courses);
            return (
              <span
                key={course}
                className="inline-flex h-8 items-center gap-1.5 rounded-full pr-2 pl-3 text-[12px] font-medium"
                style={{ backgroundColor: tone.bg, color: tone.ink }}
              >
                <span>{course}</span>
                <button
                  type="button"
                  onClick={() => removeCourse(course)}
                  aria-label={`移除 ${course}`}
                  className="flex h-5 w-5 items-center justify-center rounded-full hover:bg-black/10 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={2} />
                </button>
              </span>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <input
            value={newCourse}
            onChange={(e) => setNewCourse(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addCourse()}
            placeholder="课程名称"
            className="m3-input flex-1 bg-[var(--m3-surface-canvas)]"
          />
          <button
            type="button"
            onClick={addCourse}
            className="m3-btn-tonal m3-btn-sm shrink-0"
          >
            <Plus className="h-4 w-4" strokeWidth={1.8} />
            <span>添加</span>
          </button>
        </div>
      </section>

      {/* Storage & Shortcuts */}
      <section className="space-y-5 rounded-[20px] bg-[var(--m3-surface-subtle)] p-5">
        <h2 className="text-[16px] font-medium text-[var(--m3-on-surface)]">
          存储与快捷键
        </h2>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[14px] font-medium text-[var(--m3-on-surface)]">
              归档目录
            </div>
            <div className="mt-0.5 truncate text-[12px] text-[var(--m3-on-surface-muted)]">
              {getFolderDisplayName(settings.archiveRoot)}
            </div>
          </div>
          <button
            type="button"
            onClick={pickArchiveRoot}
            className="m3-btn-tonal m3-btn-sm shrink-0"
          >
            更改目录
          </button>
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[14px] font-medium text-[var(--m3-on-surface)]">
              快捷悬浮框
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[12px] font-medium ${
                settings.shortcutRegistered
                  ? "bg-[var(--m3-success-bg)] text-[var(--m3-success-ink)]"
                  : "bg-[var(--m3-review-bg)] text-[var(--m3-review-ink)]"
              }`}
            >
              {settings.shortcutRegistered ? "已启用" : "未注册"}
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            {SHORTCUT_PRESETS.map((preset) => {
              const selected = shortcutInput === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => saveShortcut(preset)}
                  className={`h-8 rounded-full px-3.5 text-[12px] font-medium transition-colors cursor-pointer ${
                    selected
                      ? "bg-[var(--m3-nav-active-bg)] text-[var(--m3-nav-active-ink)]"
                      : "bg-[var(--m3-surface-container)] text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-container-high)]"
                  }`}
                >
                  {formatShortcutLabel(preset, isMac)}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3">
          <span className="text-[14px] font-medium text-[var(--m3-on-surface)]">
            初始数据
          </span>
          <button
            type="button"
            onClick={handleResetDemo}
            className="m3-btn-tonal m3-btn-sm"
          >
            恢复默认
          </button>
        </div>
      </section>
    </div>
  );
};
