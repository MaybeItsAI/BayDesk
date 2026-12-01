import { readFileSync } from "node:fs";
import { dialog, ipcMain, type OpenDialogOptions } from "electron";
import type { CourseScheduleItem, ScheduleImportResult } from "../../shared/types";
import { parseIcsContent, parseTextSchedule } from "../scheduleParser";
import type { IpcContext } from "./context";

export function registerScheduleIpcHandlers(ctx: IpcContext): void {
  ipcMain.handle(
    "schedule:importIcs",
    async (_e, options?: { importTasks?: boolean }): Promise<ScheduleImportResult> => {
      const parent = ctx.windows.getMainWindow() ?? undefined;
      const dialogOpts: OpenDialogOptions = {
        title: "选择课表或日历文件 (.ics)",
        properties: ["openFile"],
        filters: [{ name: "iCalendar 文件", extensions: ["ics"] }],
      };
      const { canceled, filePaths } = parent
        ? await dialog.showOpenDialog(parent, dialogOpts)
        : await dialog.showOpenDialog(dialogOpts);
      if (canceled || filePaths.length === 0) {
        return { ok: false, canceled: true };
      }

      try {
        const raw = readFileSync(filePaths[0], "utf-8");
        const parsed = parseIcsContent(raw);
        if (parsed.timetable.length === 0 && parsed.tasks.length === 0) {
          return {
            ok: false,
            error: "未在 .ics 文件中识别到有效的课程或日程条目。",
          };
        }

        if (parsed.timetable.length > 0) {
          const existing = ctx.store.getTimetable();
          ctx.store.saveTimetable([...existing, ...parsed.timetable]);
        }

        let importedTasksCount = 0;
        if (options?.importTasks !== false && parsed.tasks.length > 0) {
          for (const task of parsed.tasks) {
            ctx.store.addTask(task);
            importedTasksCount += 1;
          }
        }

        const addedCourses = ctx.store.mergeCourses(parsed.courses);
        ctx.reminders.refresh();
        ctx.windows.broadcastState();
        return {
          ok: true,
          scheduleCount: parsed.timetable.length,
          addedCourses,
          importedTasksCount,
        };
      } catch (err) {
        return {
          ok: false,
          error: `导入 .ics 失败：${err instanceof Error ? err.message : String(err)}`,
        };
      }
    }
  );

  ipcMain.handle(
    "schedule:importText",
    (_e, rawText: string): ScheduleImportResult => {
      const parsed = parseTextSchedule(rawText ?? "");
      if (parsed.timetable.length === 0) {
        return {
          ok: false,
          error:
            "未识别到课表行，请使用如「周一 08:00-09:40 高等数学 教一201」的格式。",
        };
      }
      const existing = ctx.store.getTimetable();
      ctx.store.saveTimetable([...existing, ...parsed.timetable]);
      const addedCourses = ctx.store.mergeCourses(parsed.courses);
      ctx.windows.broadcastState();
      return {
        ok: true,
        scheduleCount: parsed.timetable.length,
        addedCourses,
      };
    }
  );

  ipcMain.handle(
    "schedule:saveTimetable",
    (_e, items: CourseScheduleItem[]) => {
      ctx.store.saveTimetable(items);
      ctx.store.mergeCourses(items.map((i) => i.course));
      ctx.windows.broadcastState();
      return { ok: true };
    }
  );
}
