import React, { useState } from "react";
import { Plus, X } from "lucide-react";
import type { AppSettings } from "../../../../shared/types";
import { getCourseTone } from "../../lib/palette";
import { getFolderDisplayName, type ToastFn } from "./shared";

interface FilesTabProps {
  settings: AppSettings;
  onToast: ToastFn;
}

export const FilesTab: React.FC<FilesTabProps> = ({ settings, onToast }) => {
  const [newCourse, setNewCourse] = useState("");
  const canAddCourse = newCourse.trim().length > 0;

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

  async function handleClearData() {
    await window.baydesk.clearAllData();
    onToast("已清空数据", "success");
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
  );
};
