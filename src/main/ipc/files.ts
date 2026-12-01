import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { basename } from "node:path";
import { dialog, ipcMain, shell, type OpenDialogOptions } from "electron";
import type {
  ArchiveRecord,
  FileCategory,
  FileIngestResult,
  UndoArchiveResult,
} from "../../shared/types";
import { analyzeFileSnippet } from "../aiEngine";
import { archiveFileToCourseDir, undoArchivedFile } from "../archiver";
import { extractLocalFileContext } from "../fileParser";
import type { IpcContext } from "./context";

async function handleSingleFileIngest(
  ctx: IpcContext,
  filePath: string
): Promise<FileIngestResult> {
  if (!filePath || !existsSync(filePath)) {
    return { ok: false, error: `找不到本地文件：${filePath}` };
  }

  const extracted = await extractLocalFileContext(filePath);
  const aiConfig = ctx.store.getAiRuntimeConfig();
  const courses = ctx.store.getCourses();
  const result = await analyzeFileSnippet(
    aiConfig,
    extracted.originalName,
    extracted.snippet,
    courses
  );

  if (result.blockedByPrivacy) {
    return {
      ok: false,
      blockedByPrivacy: true,
      privacyReason: result.privacyReason,
      latencyMs: 0,
    };
  }

  if (result.error || !result.parsed) {
    return {
      ok: false,
      error: result.error ?? "文件分类解析失败",
      latencyMs: result.latencyMs,
    };
  }

  const p = result.parsed;
  const nowIso = new Date().toISOString();
  const warnings = [...result.validationWarnings];
  if (extracted.extractorNote) {
    warnings.unshift(extracted.extractorNote);
  }

  // Low-confidence / unknown course => NEVER move blindly, push into Needs Review queue
  if (p.needs_review || !p.course) {
    const record: ArchiveRecord = {
      id: randomUUID(),
      originalPath: extracted.originalPath,
      originalName: extracted.originalName,
      targetPath: null,
      suggestedName: p.suggested_filename || extracted.originalName,
      course: p.course,
      fileType: p.file_type,
      topicSlug: p.topic_slug || "待确认",
      confidence: p.confidence,
      status: "needs_review",
      reason: p.reason,
      snippetPreview: extracted.snippet.slice(0, 260),
      validationWarnings: warnings,
      createdAt: nowIso,
    };
    ctx.store.addArchive(record);
    ctx.windows.broadcastState();
    return { ok: true, record, latencyMs: result.latencyMs };
  }

  // High confidence => archive immediately with transaction log for One-Click Undo
  try {
    const moved = archiveFileToCourseDir({
      sourcePath: extracted.originalPath,
      archiveRoot: ctx.store.getArchiveRoot(),
      course: p.course,
      fileType: p.file_type,
      suggestedFilename: p.suggested_filename,
    });

    const record: ArchiveRecord = {
      id: randomUUID(),
      originalPath: extracted.originalPath,
      originalName: extracted.originalName,
      targetPath: moved.targetPath,
      suggestedName: moved.finalFilename,
      course: p.course,
      fileType: p.file_type,
      topicSlug: p.topic_slug,
      confidence: p.confidence,
      status: "archived",
      reason: p.reason,
      snippetPreview: extracted.snippet.slice(0, 260),
      validationWarnings: warnings,
      createdAt: nowIso,
    };
    ctx.store.addArchive(record);
    ctx.windows.broadcastState();
    return { ok: true, record, latencyMs: result.latencyMs };
  } catch (err) {
    return {
      ok: false,
      error: `移动文件失败：${err instanceof Error ? err.message : String(err)}`,
      latencyMs: result.latencyMs,
    };
  }
}

export function registerFileIpcHandlers(ctx: IpcContext): void {
  ipcMain.handle("file:ingest", async (_e, filePaths: string[]) => {
    const results: FileIngestResult[] = [];
    for (const fp of filePaths) {
      results.push(await handleSingleFileIngest(ctx, fp));
    }
    return results;
  });

  ipcMain.handle("file:pickAndIngest", async () => {
    const parent = ctx.windows.getMainWindow() ?? undefined;
    const options: OpenDialogOptions = {
      title: "选择要智能重命名并归档的学习资料",
      properties: ["openFile", "multiSelections"],
      filters: [
        {
          name: "支持的学习文件",
          extensions: ["pdf", "docx", "pptx", "zip", "md", "txt", "tex", "py", "c", "cpp"],
        },
        { name: "所有文件", extensions: ["*"] },
      ],
    };
    const { canceled, filePaths } = parent
      ? await dialog.showOpenDialog(parent, options)
      : await dialog.showOpenDialog(options);
    if (canceled || filePaths.length === 0) return [];
    const results: FileIngestResult[] = [];
    for (const fp of filePaths) {
      results.push(await handleSingleFileIngest(ctx, fp));
    }
    return results;
  });

  ipcMain.handle(
    "file:confirmArchive",
    (
      _e,
      payload: {
        id: string;
        course: string;
        fileType: FileCategory;
        suggestedName: string;
      }
    ): FileIngestResult => {
      const existing = ctx.store.getArchiveById(payload.id);
      if (!existing) return { ok: false, error: "找不到该待确认记录。" };
      if (!existsSync(existing.originalPath)) {
        return {
          ok: false,
          error: `原文件路径不存在：${existing.originalPath}`,
        };
      }
      try {
        const moved = archiveFileToCourseDir({
          sourcePath: existing.originalPath,
          archiveRoot: ctx.store.getArchiveRoot(),
          course: payload.course,
          fileType: payload.fileType,
          suggestedFilename: payload.suggestedName,
        });
        const updated = ctx.store.updateArchive(payload.id, {
          course: payload.course,
          fileType: payload.fileType,
          suggestedName: moved.finalFilename,
          targetPath: moved.targetPath,
          status: "archived",
          reason: "人工确认并完成归档",
        });
        ctx.windows.broadcastState();
        return { ok: true, record: updated ?? undefined };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }
  );

  ipcMain.handle("file:undo", (_e, id?: string): UndoArchiveResult => {
    const target = id
      ? ctx.store.getArchiveById(id)
      : ctx.store.getLatestUndoableArchive();
    if (!target || target.status !== "archived" || !target.targetPath) {
      return { ok: false, error: "当前没有可撤销的归档记录。" };
    }
    try {
      const { restoredPath } = undoArchivedFile({
        originalPath: target.originalPath,
        targetPath: target.targetPath,
      });
      const updated = ctx.store.updateArchive(target.id, {
        status: "undone",
        undoneAt: new Date().toISOString(),
        originalPath: restoredPath,
        originalName: basename(restoredPath),
        reason: `已一键撤销并还原至 ${restoredPath}`,
      });
      ctx.windows.broadcastState();
      return { ok: true, record: updated ?? undefined };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  });

  ipcMain.handle("file:deleteRecord", (_e, id: string) => {
    const ok = ctx.store.deleteArchive(id);
    ctx.windows.broadcastState();
    return { ok };
  });

  ipcMain.handle("file:reveal", (_e, targetPath: string) => {
    if (targetPath && existsSync(targetPath)) {
      shell.showItemInFolder(targetPath);
      return { ok: true };
    }
    return { ok: false, error: "文件或目录不存在。" };
  });
}
