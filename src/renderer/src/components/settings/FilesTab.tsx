import React, { useState } from "react";
import { Download, FolderPlus, Plus, Upload, X } from "lucide-react";
import type { AppSettings } from "../../../../shared/types";
import { getCourseTone } from "../../lib/palette";
import { getFolderDisplayName, type ToastFn } from "./shared";

interface FilesTabProps {
  settings: AppSettings;
  onToast: ToastFn;
}

export const FilesTab: React.FC<FilesTabProps> = ({ settings, onToast }) => {
  const [newCourse, setNewCourse] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);
  const [includeSensitiveBackup, setIncludeSensitiveBackup] = useState(false);

  const canAddCourse = newCourse.trim().length > 0;
  const inboxWatch = settings.inboxWatch ?? { enabled: false, directories: [] };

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

  async function toggleInboxWatch() {
    await window.baydesk.updateInboxWatch({ enabled: !inboxWatch.enabled });
    onToast(
      !inboxWatch.enabled ? "已开启下载目录监听" : "已暂停目录监听",
      "success"
    );
  }

  async function addWatchDir() {
    const res = await window.baydesk.pickInboxDirectory();
    if (res.ok && res.directory) {
      if (!inboxWatch.enabled) {
        await window.baydesk.updateInboxWatch({ enabled: true });
      }
      onToast("已添加监听目录", "success");
    }
  }

  async function removeWatchDir(dir: string) {
    await window.baydesk.updateInboxWatch({
      directories: inboxWatch.directories.filter((d) => d !== dir),
    });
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

      {/* Watched Inbox Directories */}
      <div className="space-y-2.5 py-4">
        <div className="flex items-center justify-between gap-4">
          <div className="text-[13.5px] font-[520] text-[var(--ink-primary)]">
            下载目录监听
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={inboxWatch.enabled}
            onClick={toggleInboxWatch}
            className={`relative inline-flex h-[22px] w-[38px] shrink-0 items-center rounded-full transition-colors cursor-pointer ${
              inboxWatch.enabled ? "bg-[var(--accent)]" : "bg-[var(--border-strong)]"
            }`}
          >
            <span
              className={`inline-block h-[16px] w-[16px] rounded-full bg-white shadow-xs transition-transform ${
                inboxWatch.enabled ? "translate-x-[19px]" : "translate-x-[3px]"
              }`}
            />
          </button>
        </div>

        {inboxWatch.directories.length > 0 && (
          <div className="space-y-1.5">
            {inboxWatch.directories.map((dir) => (
              <div
                key={dir}
                className="flex items-center justify-between gap-2 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-3 py-1.5 text-[12px]"
              >
                <span title={dir} className="min-w-0 truncate text-[var(--ink-secondary)]">
                  {getFolderDisplayName(dir)}
                </span>
                <button
                  type="button"
                  onClick={() => removeWatchDir(dir)}
                  aria-label="移除监听目录"
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  <X className="h-3 w-3" strokeWidth={2} />
                </button>
              </div>
            ))}
          </div>
        )}

        <div>
          <button
            type="button"
            onClick={addWatchDir}
            className="btn-secondary btn-sm"
          >
            <FolderPlus className="h-3.5 w-3.5 text-[var(--ink-muted)]" strokeWidth={1.9} />
            <span>添加监听目录</span>
          </button>
        </div>
      </div>

      {/* Course Folders */}
      <div className="space-y-3 py-4">
        <div className="text-[13.5px] font-[520] text-[var(--ink-primary)]">
          课程目录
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
              className="h-8 rounded-[8px] border border-[var(--tone-danger-border)] bg-[var(--tone-danger-bg)] px-3 text-[12.5px] font-[540] text-[var(--tone-danger-ink)] transition-opacity hover:opacity-90 cursor-pointer"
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
