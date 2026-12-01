import React, { useEffect, useState } from "react";
import { Calendar, FileUp, Trash2, X } from "lucide-react";
import type { CourseScheduleItem } from "../../../shared/types";
import { usePresence } from "../lib/usePresence";

interface ScheduleImportModalProps {
  open: boolean;
  timetable: CourseScheduleItem[];
  onClose: () => void;
  onToast: (msg: string, tone?: "success" | "warn" | "error") => void;
}

type TabKey = "ics" | "text" | "manage";
const WEEKDAY_NAMES = ["", "周一", "周二", "周三", "周四", "周五", "周六", "周日"];

export const ScheduleImportModal: React.FC<ScheduleImportModalProps> = ({
  open,
  timetable,
  onClose,
  onToast,
}) => {
  const [tab, setTab] = useState<TabKey>("ics");
  const [importTasksFromIcs, setImportTasksFromIcs] = useState(true);
  const [textInput, setTextInput] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const presence = usePresence(open, 240);

  if (!presence.mounted) return null;

  async function handleImportIcs() {
    setBusy(true);
    try {
      const res = await window.baydesk.importIcsSchedule({
        importTasks: importTasksFromIcs,
      });
      if (res.canceled) return;
      if (!res.ok) {
        onToast(res.error ?? "导入失败", "error");
        return;
      }
      const parts: string[] = [];
      if (res.scheduleCount) parts.push(`${res.scheduleCount} 节周课表`);
      if (res.importedTasksCount) parts.push(`${res.importedTasksCount} 条日程`);
      if (res.addedCourses?.length) parts.push(`新增 ${res.addedCourses.length} 门课程`);
      onToast(`导入成功：${parts.join("，") || "已完成"}`, "success");
      onClose();
    } finally {
      setBusy(false);
    }
  }

  async function handleImportText() {
    if (!textInput.trim()) return;
    setBusy(true);
    try {
      const res = await window.baydesk.importTextSchedule(textInput);
      if (!res.ok) {
        onToast(res.error ?? "解析失败", "warn");
        return;
      }
      const addedInfo = res.addedCourses?.length
        ? `，已自动同步 ${res.addedCourses.length} 门课程`
        : "";
      onToast(`已导入 ${res.scheduleCount ?? 0} 节课程${addedInfo}`, "success");
      setTextInput("");
      onClose();
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveClass(id: string) {
    const next = timetable.filter((item) => item.id !== id);
    await window.baydesk.saveTimetable(next);
    onToast("已移除该节课程", "success");
  }

  async function handleClearAll() {
    await window.baydesk.saveTimetable([]);
    onToast("已清空周课表", "success");
  }

  return (
    <div
      onClick={onClose}
      data-visible={presence.visible ? "true" : "false"}
      className="ui-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-950/25 p-5"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        data-visible={presence.visible ? "true" : "false"}
        className="ui-sheet-dialog w-full max-w-[540px] overflow-hidden rounded-[22px] p-5"
      >
        <div className="flex items-center justify-between gap-4">
          <div className="ui-segmented">
            {(
              [
                { key: "ics", label: "导入 .ics" },
                { key: "text", label: "粘贴文本课表" },
                { key: "manage", label: `已导入（${timetable.length}）` },
              ] as Array<{ key: TabKey; label: string }>
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`h-[28px] rounded-[6px] px-3 text-[12.5px] font-[520] transition-all cursor-pointer ${
                  tab === item.key
                    ? "bg-[var(--surface-canvas)] text-[var(--ink-primary)] shadow-[var(--shadow-xs)]"
                    : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="flex h-7 w-7 items-center justify-center rounded-[7px] text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" strokeWidth={1.9} />
          </button>
        </div>

        {tab === "ics" && (
          <div className="mt-4 space-y-4">
            <div className="flex flex-col items-center rounded-[10px] border border-dashed border-[var(--border-strong)] bg-[var(--surface-subtle)] px-6 py-8 text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-[10px] bg-[var(--accent-soft)] text-[var(--accent)]">
                <Calendar className="h-5 w-5" strokeWidth={1.9} />
              </div>
              <div className="mt-3 text-[14px] font-semibold text-[var(--ink-primary)]">
                导入标准 .ics 课表或日历文件
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleImportIcs}
                className="btn-primary btn-sm mt-4"
              >
                <FileUp className="h-3.5 w-3.5" strokeWidth={2} />
                <span>{busy ? "导入中…" : "选择 .ics 文件"}</span>
              </button>
            </div>

            <label className="flex items-center gap-2 text-[12.5px] text-[var(--ink-secondary)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={importTasksFromIcs}
                onChange={(e) => setImportTasksFromIcs(e.target.checked)}
                className="rounded accent-[var(--accent)]"
              />
              <span>同时导入非重复日程</span>
            </label>
          </div>
        )}

        {tab === "text" && (
          <div className="mt-4 space-y-3">
            <textarea
              rows={6}
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder={"周一 08:00-09:40 线性代数 教一201\n周三 14:00-15:40 计算机系统基础 实验楼305"}
              className="w-full resize-none rounded-[9px] border border-[var(--border-default)] bg-[var(--surface-subtle)] p-3 text-[13px] leading-relaxed text-[var(--ink-primary)] focus:border-[var(--accent)] focus:bg-[var(--surface-canvas)] focus:outline-none"
            />
            <div className="flex justify-end">
              <button
                type="button"
                disabled={busy || !textInput.trim()}
                onClick={handleImportText}
                className="btn-primary btn-sm"
              >
                解析并导入课表
              </button>
            </div>
          </div>
        )}

        {tab === "manage" && (
          <div className="mt-4 space-y-3">
            {timetable.length === 0 ? (
              <div className="rounded-[10px] border border-dashed border-[var(--border-default)] py-10 text-center text-[13px] text-[var(--ink-muted)]">
                暂未导入课表
              </div>
            ) : (
              <>
                <div className="max-h-[280px] space-y-1.5 overflow-y-auto pr-0.5">
                  {timetable.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-3 py-2 text-[12.5px]"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="rounded bg-[var(--surface-muted)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)]">
                            {WEEKDAY_NAMES[item.weekday]} {item.startTime}–{item.endTime}
                          </span>
                          <span className="truncate font-[520] text-[var(--ink-primary)]">
                            {item.course}
                          </span>
                        </div>
                        {item.location && (
                          <div className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
                            {item.location}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveClass(item.id)}
                        aria-label="移除课程"
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-[var(--ink-muted)] hover:bg-[var(--tone-danger-bg)] hover:text-[var(--tone-danger-ink)] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.85} />
                      </button>
                    </div>
                  ))}
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleClearAll}
                    className="btn-secondary btn-sm text-[var(--tone-danger-ink)]"
                  >
                    清空全部课表
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
