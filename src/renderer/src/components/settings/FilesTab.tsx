import React, { useState } from "react";
import { Download, Upload } from "lucide-react";
import type { AppSettings } from "../../../../shared/types";
import { getFolderDisplayName, type ToastFn } from "./shared";

interface FilesTabProps {
  settings: AppSettings;
  onToast: ToastFn;
}

export const FilesTab: React.FC<FilesTabProps> = ({ settings, onToast }) => {
  const [confirmClear, setConfirmClear] = useState(false);
  const [includeSensitiveBackup, setIncludeSensitiveBackup] = useState(false);

  async function pickArchiveRoot() {
    const res = await window.baydesk.pickArchiveRoot();
    if (res.ok && res.archiveRoot) {
      onToast("归档目录已更新", "success");
    }
  }

  async function handleExportBackup() {
    const res = await window.baydesk.exportBackup({
      includeSensitiveProfile: includeSensitiveBackup,
    });
    if (res.canceled) return;
    if (res.ok) onToast(res.summary ?? "备份导出成功", "success");
    else onToast(res.error ?? "备份导出失败", "error");
  }

  async function handleImportBackup() {
    const res = await window.baydesk.importBackup();
    if (res.canceled) return;
    if (res.ok) onToast(res.summary ?? "备份恢复成功", "success");
    else onToast(res.error ?? "备份恢复失败", "error");
  }

  async function handleConfirmClearData() {
    await window.baydesk.clearAllData();
    setConfirmClear(false);
    onToast("已清空全部业务数据", "success");
  }

  return (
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

      {/* Backup & Restore */}
      <div className="space-y-2.5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-[13.5px] font-[520] text-[var(--ink-primary)]">
            数据备份与恢复
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportBackup}
              className="btn-secondary btn-sm"
            >
              <Download className="h-3.5 w-3.5 text-[var(--ink-muted)]" strokeWidth={1.9} />
              <span>导出备份</span>
            </button>
            <button
              type="button"
              onClick={handleImportBackup}
              className="btn-secondary btn-sm"
            >
              <Upload className="h-3.5 w-3.5 text-[var(--ink-muted)]" strokeWidth={1.9} />
              <span>恢复备份</span>
            </button>
          </div>
        </div>
        <label className="inline-flex items-center gap-2 text-[12px] text-[var(--ink-secondary)] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={includeSensitiveBackup}
            onChange={(e) => setIncludeSensitiveBackup(e.target.checked)}
            className="rounded accent-[var(--accent)]"
          />
          <span>包含敏感字段</span>
        </label>
      </div>

      {/* Clear Data with Two-Step Confirmation */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-4">
        <div className="text-[13.5px] font-[520] text-[var(--ink-primary)]">
          清空数据
        </div>
        {confirmClear ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setConfirmClear(false)}
              className="btn-secondary btn-sm"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleConfirmClearData}
              className="m3-press h-8.5 rounded-full bg-[var(--tone-danger-bg)] px-4 text-[12.5px] font-semibold text-[var(--tone-danger-ink)] transition-opacity hover:opacity-90 cursor-pointer"
            >
              确认清空全部
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmClear(true)}
            className="btn-secondary btn-sm shrink-0 text-[var(--tone-danger-ink)]"
          >
            清空
          </button>
        )}
      </div>
    </div>
  );
};
