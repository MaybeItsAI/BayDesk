import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { app, dialog, ipcMain, type OpenDialogOptions, type SaveDialogOptions } from "electron";
import type {
  NoticeImageInput,
  NoticeIngestResult,
  OcrResult,
  TaskItem,
} from "../../shared/types";
import {
  analyzeNoticeText,
  analyzeNoticeWithVision,
  isLikelyVisionModel,
} from "../aiEngine";
import { generateIcsContent } from "../icsExporter";
import { extractTextFromImageDataUrl } from "../ocrEngine";
import type { IpcContext } from "./context";

function detectImageMime(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".bmp")) return "image/bmp";
  return "image/png";
}

async function handleNoticeIngest(
  ctx: IpcContext,
  text: string,
  image?: NoticeImageInput
): Promise<NoticeIngestResult> {
  const trimmed = (text ?? "").trim();
  const hasImage = Boolean(image?.dataUrl);
  if (!trimmed && !hasImage) {
    return { ok: false, error: "请输入通知文本，或粘贴/上传一张通知图片。" };
  }

  const aiConfig = ctx.store.getAiRuntimeConfig();
  const courses = ctx.store.getCourses();
  const eventTags = ctx.store.getEventTags();

  let result;
  let ocrText: string | undefined;
  let rawSourceText = trimmed;

  if (hasImage && image) {
    if (isLikelyVisionModel(aiConfig.model)) {
      result = await analyzeNoticeWithVision(
        aiConfig,
        image.dataUrl,
        trimmed,
        courses,
        eventTags
      );
      if (result.parsed?.ocr_text) {
        ocrText = result.parsed.ocr_text.trim();
        rawSourceText = [ocrText, trimmed].filter(Boolean).join("\n\n");
      }
      // Graceful fallback to local OS OCR if provider/relay rejects multimodal payload
      if (!result.blockedByPrivacy && (!result.parsed || result.error)) {
        const ocr = await extractTextFromImageDataUrl(image.dataUrl);
        if (ocr.ok && ocr.text) {
          ocrText = ocr.text;
          rawSourceText = [ocr.text, trimmed].filter(Boolean).join("\n\n");
          result = await analyzeNoticeText(aiConfig, rawSourceText, courses, eventTags);
        }
      }
    } else {
      const ocr = await extractTextFromImageDataUrl(image.dataUrl);
      if (!ocr.ok || !ocr.text) {
        return {
          ok: false,
          error: ocr.error ?? "图片文字识别失败，请确认图片清晰或改用视觉模型。",
          latencyMs: 0,
        };
      }
      ocrText = ocr.text;
      rawSourceText = [ocr.text, trimmed].filter(Boolean).join("\n\n");
      result = await analyzeNoticeText(aiConfig, rawSourceText, courses, eventTags);
    }
  } else {
    result = await analyzeNoticeText(aiConfig, trimmed, courses, eventTags);
  }

  if (result.blockedByPrivacy) {
    return {
      ok: false,
      blockedByPrivacy: true,
      privacyReason: result.privacyReason,
      ocrText,
      latencyMs: 0,
    };
  }

  if (result.error || !result.parsed) {
    return {
      ok: false,
      error: result.error ?? "解析失败，请稍后重试。",
      ocrText,
      latencyMs: result.latencyMs,
    };
  }

  const p = result.parsed;
  if (p.intent === "ignore") {
    return {
      ok: true,
      ignored: true,
      ignoreReason: p.reason || "识别为日常闲聊或非校园事务消息，已自动忽略。",
      ocrText,
      latencyMs: result.latencyMs,
    };
  }

  const nowIso = new Date().toISOString();
  const task: TaskItem = {
    id: randomUUID(),
    intent: p.intent,
    tags: Array.isArray(p.tags) ? p.tags : [],
    title: p.title || "未命名校园事项",
    courseOrOrg: p.course_or_org,
    dueDatetime: p.due_datetime,
    locationOrLink: p.location_or_link,
    confidence: p.confidence,
    status: p.needs_review ? "needs_review" : "active",
    missingFields: p.missing_fields,
    validationWarnings: result.validationWarnings,
    reason: p.reason,
    rawSourceText: rawSourceText || image?.name || "图片通知",
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  ctx.store.addTask(task);
  ctx.windows.broadcastState();
  return {
    ok: true,
    task,
    ocrText,
    latencyMs: result.latencyMs,
  };
}

export function registerTaskIpcHandlers(ctx: IpcContext): void {
  ipcMain.handle(
    "notice:analyze",
    (_e, text: string, image?: NoticeImageInput) =>
      handleNoticeIngest(ctx, text, image)
  );

  ipcMain.handle(
    "notice:ocrImage",
    (_e, dataUrl: string): Promise<OcrResult> =>
      extractTextFromImageDataUrl(dataUrl)
  );

  ipcMain.handle(
    "notice:pickImage",
    (e): Promise<NoticeImageInput | null> =>
      ctx.windows.withLauncherPickerGuard(e.sender, async () => {
        const parent = ctx.windows.getDialogParent(e.sender);
        const options: OpenDialogOptions = {
          title: "选择通知图片或截图",
          properties: ["openFile"],
          filters: [
            { name: "图片文件", extensions: ["png", "jpg", "jpeg", "webp", "bmp"] },
          ],
        };
        const { canceled, filePaths } = parent
          ? await dialog.showOpenDialog(parent, options)
          : await dialog.showOpenDialog(options);
        if (canceled || filePaths.length === 0) return null;
        const fp = filePaths[0];
        const mime = detectImageMime(fp);
        const b64 = readFileSync(fp).toString("base64");
        return {
          dataUrl: `data:${mime};base64,${b64}`,
          name: basename(fp),
        };
      })
  );

  ipcMain.handle("task:update", (_e, id: string, patch: Partial<TaskItem>) => {
    const updated = ctx.store.updateTask(id, patch);
    ctx.windows.broadcastState();
    return updated;
  });

  ipcMain.handle("task:delete", (_e, id: string) => {
    const ok = ctx.store.deleteTask(id);
    ctx.windows.broadcastState();
    return { ok };
  });

  ipcMain.handle("task:clearCompleted", () => {
    const removed = ctx.store.clearCompletedTasks();
    if (removed > 0) {
      ctx.windows.broadcastState();
    }
    return { ok: true, removed };
  });

  ipcMain.handle("task:exportIcs", async (_e, taskId?: string) => {
    const allTasks = ctx.store.getTasks();
    const targetTasks = taskId
      ? allTasks.filter((t) => t.id === taskId)
      : allTasks.filter((t) => t.status !== "completed" && t.dueDatetime);

    if (targetTasks.length === 0) {
      return { ok: false, error: "没有可导出的带明确日期的任务卡片。" };
    }

    const defaultName = taskId
      ? `BayDesk_${targetTasks[0].title.slice(0, 20).replace(/[<>:"/\\|?*]/g, "_")}.ics`
      : "BayDesk_DDL_Schedule.ics";

    const parent = ctx.windows.getMainWindow() ?? undefined;
    const options: SaveDialogOptions = {
      title: "导出标准 .ics 日历文件",
      defaultPath: join(app.getPath("downloads"), defaultName),
      filters: [{ name: "iCalendar 日历文件", extensions: ["ics"] }],
    };
    const { canceled, filePath } = parent
      ? await dialog.showSaveDialog(parent, options)
      : await dialog.showSaveDialog(options);
    if (canceled || !filePath) return { ok: false, canceled: true };

    writeFileSync(filePath, generateIcsContent(targetTasks), "utf-8");
    return { ok: true, filePath, count: targetTasks.length };
  });
}
