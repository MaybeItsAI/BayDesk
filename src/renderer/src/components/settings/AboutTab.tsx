import React, { useState } from "react";
import { ExternalLink, RefreshCw } from "lucide-react";
import type { UpdateCheckResult } from "../../../../shared/types";
import appIcon from "../../assets/app-icon.png";
import { APP_SHORTCUT_DEFS } from "../../lib/appShortcuts";
import { groupShortcutRows } from "../../lib/shortcut";
import { formatShortcutLabel, getPlatformLabel } from "./shared";

interface AboutTabProps {
  appVersion?: string;
  shortcut: string;
  isMac: boolean;
  platform: string;
}

export const AboutTab: React.FC<AboutTabProps> = ({
  appVersion,
  shortcut,
  isMac,
  platform,
}) => {
  const versionLabel = `v${appVersion?.trim() || "0.1.0"}`;
  const [checking, setChecking] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);

  async function handleCheckUpdate() {
    if (checking) return;
    setChecking(true);
    try {
      const res = await window.baydesk.checkUpdate();
      setUpdateInfo(res);
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Brand Card + Lightweight Update Check */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-4">
        <div className="flex min-w-0 items-center gap-4">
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
                {versionLabel}
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          disabled={checking}
          onClick={handleCheckUpdate}
          className="btn-secondary btn-sm shrink-0"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 text-[var(--ink-muted)] ${checking ? "animate-spin" : ""}`}
            strokeWidth={1.9}
          />
          <span>{checking ? "检查中…" : "检查更新"}</span>
        </button>
      </div>

      {updateInfo && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-[9px] border px-3.5 py-2.5 text-[12.5px] ${
            !updateInfo.ok
              ? "border-[var(--tone-danger-border)] bg-[var(--tone-danger-bg)] text-[var(--tone-danger-ink)]"
              : updateInfo.hasUpdate
                ? "border-[var(--tone-amber-border)] bg-[var(--tone-amber-bg)] text-[var(--tone-amber-ink)]"
                : "border-[var(--tone-success-border)] bg-[var(--tone-success-bg)] text-[var(--tone-success-ink)]"
          }`}
        >
          <span>{updateInfo.message}</span>
          {updateInfo.hasUpdate && updateInfo.releaseUrl && (
            <button
              type="button"
              onClick={() => window.baydesk.openExternalUrl(updateInfo.releaseUrl!)}
              className="btn-secondary !h-7 !px-2.5 !text-[11.5px]"
            >
              <ExternalLink className="h-3 w-3" strokeWidth={1.9} />
              <span>前往下载</span>
            </button>
          )}
        </div>
      )}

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
        {groupShortcutRows(APP_SHORTCUT_DEFS, isMac).map((row) => (
          <div
            key={row.label}
            className="flex items-center justify-between gap-4 px-4 py-3 text-[13px]"
          >
            <span className="text-[var(--ink-muted)]">{row.label}</span>
            <span className="flex shrink-0 items-center gap-1">
              {row.keys.map((key) => (
                <kbd
                  key={key}
                  className="rounded-[5px] border border-[var(--border-default)] bg-[var(--surface-subtle)] px-2 py-0.5 font-mono text-[11.5px] whitespace-nowrap text-[var(--ink-secondary)]"
                >
                  {key}
                </kbd>
              ))}
            </span>
          </div>
        ))}
        <div className="flex items-center justify-between gap-4 px-4 py-3 text-[13px]">
          <span className="text-[var(--ink-muted)]">快捷悬浮框</span>
          <kbd className="rounded-[5px] border border-[var(--border-default)] bg-[var(--surface-subtle)] px-2 py-0.5 font-mono text-[11.5px] text-[var(--ink-secondary)]">
            {formatShortcutLabel(shortcut, isMac)}
          </kbd>
        </div>
      </div>
    </div>
  );
};
