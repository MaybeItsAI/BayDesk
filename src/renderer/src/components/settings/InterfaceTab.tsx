import React from "react";
import { Download, ExternalLink, RefreshCw } from "lucide-react";
import type {
  AppSettings,
  UpdateCheckResult,
  UpdateDownloadStatus,
} from "../../../../shared/types";
import type {
  DefaultNavPreference,
  DensityPreference,
  UiPreferences,
} from "../../lib/preferences";
import { M3FilterChip, M3Switch } from "../M3Controls";
import type { ToastFn } from "./shared";

interface InterfaceTabProps {
  settings: AppSettings;
  prefs: UiPreferences;
  updateInfo: UpdateCheckResult | null;
  updateDownload: UpdateDownloadStatus;
  checkingUpdate: boolean;
  onCheckUpdate: () => void;
  onDownloadUpdate: () => void;
  onInstallUpdate: () => void;
  onChangePrefs: (patch: Partial<UiPreferences>) => void;
  onToast: ToastFn;
}

const DEFAULT_NAV_OPTIONS: Array<{ value: DefaultNavPreference; label: string }> = [
  { value: "overview", label: "个人看板" },
  { value: "courses", label: "课程空间" },
  { value: "schedule", label: "日程中心" },
  { value: "files", label: "文件中心" },
];

const DENSITY_OPTIONS: Array<{ value: DensityPreference; label: string }> = [
  { value: "standard", label: "标准" },
  { value: "compact", label: "紧凑" },
];

const REMIND_PRESETS = [
  { minutes: 1440, label: "提前 24h" },
  { minutes: 120, label: "提前 2h" },
  { minutes: 30, label: "提前 30m" },
];

const RELEASES_FALLBACK_URL = "https://github.com/MaybeItsAI/BayDesk/releases";

export const InterfaceTab: React.FC<InterfaceTabProps> = ({
  settings,
  prefs,
  updateInfo,
  updateDownload,
  checkingUpdate,
  onCheckUpdate,
  onDownloadUpdate,
  onInstallUpdate,
  onChangePrefs,
  onToast,
}) => {
  const remindersEnabled = settings.remindersEnabled !== false;
  const defaultRemindMinutes = settings.defaultRemindMinutes ?? [1440, 120, 30];
  const openAtLogin = Boolean(settings.openAtLogin);
  const autoCheckUpdates = settings.autoCheckUpdates !== false;
  const currentVersion = settings.appVersion || "1.0.0";
  const isDownloading = updateDownload.phase === "downloading";
  const isDownloaded =
    updateDownload.phase === "downloaded" &&
    (!updateInfo?.latestVersion || updateDownload.version === updateInfo.latestVersion);

  async function toggleReminders() {
    await window.baydesk.updateReminders({ enabled: !remindersEnabled });
    onToast(!remindersEnabled ? "已开启 DDL 系统提醒" : "已关闭系统提醒", "success");
  }

  async function toggleDefaultRemindMinute(minutes: number) {
    const next = defaultRemindMinutes.includes(minutes)
      ? defaultRemindMinutes.filter((m) => m !== minutes)
      : [...defaultRemindMinutes, minutes].sort((a, b) => b - a);
    await window.baydesk.updateReminders({ defaultRemindMinutes: next });
  }

  async function toggleOpenAtLogin() {
    const res = await window.baydesk.setOpenAtLogin(!openAtLogin);
    if (res.ok) {
      onToast(res.openAtLogin ? "已开启开机自启" : "已关闭开机自启", "success");
    } else {
      onToast(res.error ?? "设置开机自启失败", "warn");
    }
  }

  async function toggleAutoCheckUpdates() {
    await window.baydesk.setAutoCheckUpdates(!autoCheckUpdates);
    onToast(!autoCheckUpdates ? "已开启自动检查更新" : "已关闭自动检查更新", "success");
  }

  return (
    <div className="divide-y divide-[var(--border-subtle)]">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4">
        <div className="text-[13.5px] font-[520] text-[var(--ink-primary)]">
          启动默认页
        </div>
        <div className="ui-segmented" role="tablist" aria-label="启动默认页">
          {DEFAULT_NAV_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              role="tab"
              aria-selected={prefs.defaultNav === opt.value}
              onClick={() => onChangePrefs({ defaultNav: opt.value })}
              className={`h-[28px] rounded-full px-3 text-[12px] font-semibold transition-all cursor-pointer ${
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

      <div className="flex flex-wrap items-center justify-between gap-4 py-4">
        <div className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
          列表密度
        </div>
        <div className="ui-segmented" role="tablist" aria-label="列表密度">
          {DENSITY_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              role="tab"
              aria-selected={prefs.density === opt.value}
              onClick={() => onChangePrefs({ density: opt.value })}
              className={`h-[28px] rounded-full px-3.5 text-[12px] font-semibold transition-all cursor-pointer ${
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

      <div className="space-y-2.5 py-4">
        <div className="flex items-center justify-between gap-4">
          <div className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
            DDL 系统提醒
          </div>
          <M3Switch
            checked={remindersEnabled}
            onChange={() => void toggleReminders()}
            ariaLabel="切换 DDL 系统提醒"
          />
        </div>

        {remindersEnabled && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            {REMIND_PRESETS.map((opt) => {
              const active = defaultRemindMinutes.includes(opt.minutes);
              return (
                <M3FilterChip
                  key={opt.minutes}
                  selected={active}
                  showCheck
                  size="sm"
                  onClick={() => void toggleDefaultRemindMinute(opt.minutes)}
                >
                  {opt.label}
                </M3FilterChip>
              );
            })}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-4 py-4">
        <div className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
          开机自动启动
        </div>
        <M3Switch
          checked={openAtLogin}
          onChange={() => void toggleOpenAtLogin()}
          ariaLabel="切换开机自动启动"
        />
      </div>

      <div className="flex items-center justify-between gap-4 py-4">
        <div className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
          自动检查更新
        </div>
        <M3Switch
          checked={autoCheckUpdates}
          onChange={() => void toggleAutoCheckUpdates()}
          ariaLabel="切换自动检查更新"
        />
      </div>

      <div className="space-y-2.5 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
              软件更新
            </span>
            <span className="rounded-full bg-[var(--surface-sunken)] px-2.5 py-0.5 text-[12px] font-medium tabular-nums text-[var(--ink-secondary)]">
              v{currentVersion}
            </span>
            {updateInfo?.ok && updateInfo.hasUpdate && updateInfo.latestVersion && (
              <span className="rounded-full bg-[var(--tone-amber-bg)] px-2.5 py-0.5 text-[12px] font-semibold tabular-nums text-[var(--tone-amber-ink)]">
                新版本 v{updateInfo.latestVersion}
              </span>
            )}
            {updateInfo?.ok && !updateInfo.hasUpdate && (
              <span className="rounded-full bg-[var(--tone-emerald-bg)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--tone-emerald-ink)]">
                已是最新
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isDownloaded ? (
              <button
                type="button"
                onClick={onInstallUpdate}
                className="btn-primary btn-sm m3-press"
              >
                <Download className="h-3.5 w-3.5" strokeWidth={2} />
                <span>{updateDownload.canAutoInstall ? "安装并重启" : "打开安装包"}</span>
              </button>
            ) : updateInfo?.hasUpdate ? (
              <button
                type="button"
                disabled={isDownloading}
                onClick={onDownloadUpdate}
                className="btn-primary btn-sm m3-press"
              >
                <Download className="h-3.5 w-3.5" strokeWidth={2} />
                <span>
                  {isDownloading
                    ? `下载中 ${updateDownload.percent ?? 0}%`
                    : "立即更新"}
                </span>
              </button>
            ) : null}

            <button
              type="button"
              disabled={checkingUpdate || isDownloading}
              onClick={onCheckUpdate}
              className="btn-secondary btn-sm m3-press"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${checkingUpdate ? "animate-spin" : ""}`}
                strokeWidth={2}
              />
              <span>{checkingUpdate ? "检查中" : "检查更新"}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                void window.baydesk.openExternalUrl(
                  updateInfo?.releaseUrl || RELEASES_FALLBACK_URL
                )
              }
              className="btn-ghost btn-sm m3-press"
            >
              <ExternalLink className="h-3.5 w-3.5" strokeWidth={2} />
              <span>手动下载</span>
            </button>
          </div>
        </div>

        {isDownloading && (
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-sunken)]">
            <div
              className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-150"
              style={{ width: `${Math.max(4, updateDownload.percent ?? 4)}%` }}
            />
          </div>
        )}
      </div>
    </div>
  );
};
