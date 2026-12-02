import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, extname, join } from "node:path";
import {
  app,
  dialog,
  ipcMain,
  type OpenDialogOptions,
  type SaveDialogOptions,
} from "electron";
import { applyCourseBindingPolicy } from "../../shared/courseFilter";
import { resolveEventKind } from "../../shared/eventModel";
import type {
  CommitBatchResult,
  CommitNoticeDecision,
  CreateTaskPayload,
  NoticeAttachmentPickResult,
  NoticeCandidate,
  NoticeImageInput,
  NoticeIngestResult,
  OcrResult,
  TaskItem,
} from "../../shared/types";
import {
  analyzeNoticeText,
  analyzeNoticeWithVision,
  isLikelyVisionModel,
  type ValidatedNoticeItem,
} from "../aiEngine";
import { extractLocalFileContext } from "../fileParser";
import { generateIcsContent } from "../icsExporter";
import { extractTextFromImageDataUrl } from "../ocrEngine";
import { matchExistingTask } from "../taskMatcher";
import type { IpcContext } from "./context";

const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp", ".bmp"]);
const NOTICE_DOC_MAX_CHARS = 6000;

function detectImageMime(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".bmp")) return "image/bmp";
  return "image/png";
}

function buildCandidateDraft(
  item: ValidatedNoticeItem,
  rawSourceText: string,
  configuredCourses: readonly string[],
  fallbackName?: string,
  sourceLabel?: string
): Omit<TaskItem, "id" | "createdAt" | "updatedAt"> {
  const p = item.parsed;
  const cleanSource = sourceLabel?.trim() || fallbackName?.trim() || undefined;
  const tags = Array.isArray(p.tags) ? p.tags : [];
  const title = p.title || "未命名校园事项";
  const kind = resolveEventKind({
    kind: p.kind,
    intent: p.intent,
    tags,
    title,
    startDatetime: p.start_datetime ?? null,
    endDatetime: p.end_datetime ?? null,
  });
  const baseDraft: Omit<TaskItem, "id" | "createdAt" | "updatedAt"> = {
    intent: p.intent,
    kind,
    tags,
    title,
    courseOrOrg: p.course_or_org,
    suggestedCourse: null,
    dueDatetime: p.due_datetime,
    startDatetime: p.start_datetime ?? null,
    endDatetime: p.end_datetime ?? null,
    locationOrLink: p.location_or_link,
    confidence: p.confidence,
    status: p.needs_review ? "needs_review" : "active",
    missingFields: p.missing_fields,
    validationWarnings: item.validationWarnings,
    reason: p.reason,
    rawSourceText: rawSourceText || fallbackName || "图片通知",
    ...(cleanSource ? { sourceLabel: cleanSource } : {}),
  };
  return applyCourseBindingPolicy(baseDraft, configuredCourses);
}

async function handleNoticeIngest(
  ctx: IpcContext,
  text: string,
  image?: NoticeImageInput,
  sourceLabel?: string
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
      const visionOcr = result.ocrText ?? result.parsed?.ocr_text ?? undefined;
      if (visionOcr) {
        ocrText = visionOcr.trim();
        rawSourceText = [ocrText, trimmed].filter(Boolean).join("\n\n");
      }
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

  const validatedItems =
    result.parsedItems && result.parsedItems.length > 0
      ? result.parsedItems
      : result.parsed
        ? [{ parsed: result.parsed, validationWarnings: result.validationWarnings }]
        : [];

  if (result.error || validatedItems.length === 0) {
    return {
      ok: false,
      error: result.error ?? "解析失败，请稍后重试。",
      ocrText,
      latencyMs: result.latencyMs,
    };
  }

  const actionable = validatedItems.filter((it) => it.parsed.intent !== "ignore");
  if (actionable.length === 0) {
    return {
      ok: true,
      ignored: true,
      ignoreReason:
        validatedItems[0].parsed.reason ||
        "识别为日常闲聊或非校园事务消息，已自动忽略。",
      ocrText,
      latencyMs: result.latencyMs,
    };
  }

  const existingTasks = ctx.store.getTasks();
  const candidates: NoticeCandidate[] = actionable.map((item) => {
    const draft = buildCandidateDraft(
      item,
      rawSourceText,
      courses,
      image?.name,
      sourceLabel
    );
    const matchedExisting = matchExistingTask(draft, existingTasks);
    return {
      tempId: randomUUID(),
      draft,
      matchedExisting,
    };
  });

  // Multi-item OR duplicate/rescheduled match -> let user confirm batch or merge
  if (candidates.length > 1 || candidates.some((c) => Boolean(c.matchedExisting))) {
    return {
      ok: true,
      pendingConfirmation: true,
      candidates,
      ocrText,
      latencyMs: result.latencyMs,
    };
  }

  // Fast path: single fresh task -> persist directly
  const nowIso = new Date().toISOString();
  const task: TaskItem = {
    id: randomUUID(),
    ...candidates[0].draft,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  ctx.store.addTask(task);
  ctx.reminders.refresh();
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
    (_e, text: string, image?: NoticeImageInput, sourceLabel?: string) =>
      handleNoticeIngest(ctx, text, image, sourceLabel)
  );

  ipcMain.handle(
    "notice:analyzeFile",
    async (_e, filePath: string, extraNote?: string): Promise<NoticeIngestResult> => {
      if (!filePath || !existsSync(filePath)) {
        return { ok: false, error: `找不到本地文件：${filePath}` };
      }
      const name = basename(filePath);
      const ext = extname(filePath).toLowerCase();
      if (IMAGE_EXTENSIONS.has(ext)) {
        const mime = detectImageMime(filePath);
        const b64 = readFileSync(filePath).toString("base64");
        return handleNoticeIngest(
          ctx,
          extraNote ?? "",
          { dataUrl: `data:${mime};base64,${b64}`, name },
          name
        );
      }

      const extracted = await extractLocalFileContext(
        filePath,
        undefined,
        NOTICE_DOC_MAX_CHARS
      );
      const combined = [extraNote?.trim(), extracted.snippet.trim()]
        .filter(Boolean)
        .join("\n\n");
      if (!combined) {
        return {
          ok: false,
          error: `无法从 ${name} 提取可用文字，若是扫描版 PDF 请截图后粘贴识别。`,
        };
      }
      return handleNoticeIngest(ctx, combined, undefined, name);
    }
  );

  ipcMain.handle(
    "notice:pickAttachment",
    (e): Promise<NoticeAttachmentPickResult | null> =>
      ctx.windows.withLauncherPickerGuard(e.sender, async () => {
        const parent = ctx.windows.getDialogParent(e.sender);
        const options: OpenDialogOptions = {
          title: "选择 PDF、文档或通知图片提取日程",
          properties: ["openFile"],
          filters: [
            {
              name: "PDF / 图片 / 文档",
              extensions: [
                "pdf",
                "png",
                "jpg",
                "jpeg",
                "webp",
                "bmp",
                "docx",
                "pptx",
                "txt",
                "md",
              ],
            },
          ],
        };
        const { canceled, filePaths } = parent
          ? await dialog.showOpenDialog(parent, options)
          : await dialog.showOpenDialog(options);
        if (canceled || filePaths.length === 0) return null;
        const fp = filePaths[0];
        const name = basename(fp);
        const ext = extname(fp).toLowerCase();
        if (IMAGE_EXTENSIONS.has(ext)) {
          const mime = detectImageMime(fp);
          const b64 = readFileSync(fp).toString("base64");
          return {
            kind: "image",
            image: { dataUrl: `data:${mime};base64,${b64}`, name },
          };
        }
        return { kind: "document", filePath: fp, name };
      })
  );

  ipcMain.handle(
    "task:commitBatch",
    (_e, decisions: CommitNoticeDecision[]): CommitBatchResult => {
      const nowIso = new Date().toISOString();
      const affected: TaskItem[] = [];
      let createdCount = 0;
      let updatedCount = 0;

      const configuredCourses = ctx.store.getCourses();
      for (const decision of decisions) {
        if (decision.action === "skip") continue;
        const normalizedDraft = applyCourseBindingPolicy(
          {
            ...decision.draft,
            kind: resolveEventKind(decision.draft),
          },
          configuredCourses
        );
        if (decision.action === "update" && decision.targetTaskId) {
          const updated = ctx.store.updateTask(decision.targetTaskId, {
            title: normalizedDraft.title,
            kind: normalizedDraft.kind,
            tags: normalizedDraft.tags,
            courseOrOrg: normalizedDraft.courseOrOrg,
            suggestedCourse: normalizedDraft.suggestedCourse ?? null,
            dueDatetime: normalizedDraft.dueDatetime,
            startDatetime: normalizedDraft.startDatetime ?? null,
            endDatetime: normalizedDraft.endDatetime ?? null,
            locationOrLink: normalizedDraft.locationOrLink,
            status: normalizedDraft.status,
            missingFields: normalizedDraft.missingFields,
            validationWarnings: normalizedDraft.validationWarnings,
            reason: normalizedDraft.reason,
            rawSourceText: normalizedDraft.rawSourceText,
            ...(normalizedDraft.sourceLabel
              ? { sourceLabel: normalizedDraft.sourceLabel }
              : {}),
          });
          if (updated) {
            updatedCount += 1;
            affected.push(updated);
          }
          continue;
        }
        const task: TaskItem = {
          id: randomUUID(),
          ...normalizedDraft,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        ctx.store.addTask(task);
        createdCount += 1;
        affected.push(task);
      }

      if (createdCount > 0 || updatedCount > 0) {
        ctx.reminders.refresh();
        ctx.windows.broadcastState();
      }
      return { ok: true, createdCount, updatedCount, tasks: affected };
    }
  );

  ipcMain.handle("task:create", (_e, payload: CreateTaskPayload): TaskItem => {
    const nowIso = new Date().toISOString();
    const configuredCourses = ctx.store.getCourses();
    const tags = Array.isArray(payload.tags) ? payload.tags : [];
    const title = payload.title.trim() || "未命名校园事项";
    const intent = payload.intent ?? (payload.kind === "event" ? "event" : "ddl");
    const kind = resolveEventKind({
      kind: payload.kind,
      intent,
      tags,
      title,
      startDatetime: payload.startDatetime ?? null,
      endDatetime: payload.endDatetime ?? null,
    });
    const bound = applyCourseBindingPolicy(
      {
        intent,
        kind,
        tags,
        title,
        courseOrOrg: payload.courseOrOrg?.trim() || null,
        suggestedCourse: payload.suggestedCourse?.trim() || null,
        startDatetime: payload.startDatetime ?? null,
        endDatetime: payload.endDatetime ?? null,
      },
      configuredCourses
    );
    const task: TaskItem = {
      id: randomUUID(),
      intent,
      kind,
      tags,
      title,
      courseOrOrg: bound.courseOrOrg,
      suggestedCourse: bound.suggestedCourse ?? null,
      dueDatetime: payload.dueDatetime ?? null,
      startDatetime: payload.startDatetime ?? null,
      endDatetime: payload.endDatetime ?? null,
      locationOrLink: payload.locationOrLink?.trim() || null,
      confidence: 1,
      status: "active",
      missingFields: [],
      validationWarnings: [],
      reason: payload.reason?.trim() || "手动新建",
      rawSourceText: payload.rawSourceText ?? "",
      remindBeforeMinutes: payload.remindBeforeMinutes,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    ctx.store.addTask(task);
    ctx.reminders.refresh();
    ctx.windows.broadcastState();
    return task;
  });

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
    ctx.reminders.refresh();
    ctx.windows.broadcastState();
    return updated;
  });

  ipcMain.handle("task:delete", (_e, id: string) => {
    const ok = ctx.store.deleteTask(id);
    ctx.reminders.refresh();
    ctx.windows.broadcastState();
    return { ok };
  });

  ipcMain.handle("task:restore", (_e, task: TaskItem) => {
    const restored = ctx.store.restoreTask(task);
    ctx.reminders.refresh();
    ctx.windows.broadcastState();
    return restored;
  });

  ipcMain.handle("task:clearCompleted", () => {
    const removed = ctx.store.clearCompletedTasks();
    if (removed > 0) {
      ctx.reminders.refresh();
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
