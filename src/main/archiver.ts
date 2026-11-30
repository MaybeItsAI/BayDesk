import {
  copyFileSync,
  existsSync,
  mkdirSync,
  renameSync,
  statSync,
  unlinkSync,
} from "node:fs";
import { basename, dirname, extname, join } from "node:path";
import type { FileCategory } from "../shared/types";
import { sanitizeFilenameSegment } from "./aiEngine.ts";

/**
 * Safely moves a file across same or different filesystems (handles EXDEV).
 */
export function moveFileSafe(srcPath: string, destPath: string): void {
  mkdirSync(dirname(destPath), { recursive: true });
  try {
    renameSync(srcPath, destPath);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "EXDEV") {
      copyFileSync(srcPath, destPath);
      const srcSize = statSync(srcPath).size;
      const dstSize = statSync(destPath).size;
      if (srcSize !== dstSize) {
        unlinkSync(destPath);
        throw new Error("跨分区复制后文件大小校验失败，已中止移动以保护原文件");
      }
      unlinkSync(srcPath);
    } else {
      throw err;
    }
  }
}

/**
 * Avoids overwriting an existing file by appending _(2), _(3), etc.
 */
export function resolveUniqueTargetPath(dir: string, desiredFilename: string): string {
  const ext = extname(desiredFilename);
  const stem = desiredFilename.slice(0, desiredFilename.length - ext.length);
  let candidate = join(dir, desiredFilename);
  let counter = 2;
  while (existsSync(candidate)) {
    candidate = join(dir, `${stem}_(${counter})${ext}`);
    counter += 1;
  }
  return candidate;
}

export function archiveFileToCourseDir(params: {
  sourcePath: string;
  archiveRoot: string;
  course: string;
  fileType: FileCategory;
  suggestedFilename: string;
}): { targetPath: string; finalFilename: string } {
  if (!existsSync(params.sourcePath)) {
    throw new Error(`源文件不存在或已被移动：${params.sourcePath}`);
  }

  const safeCourse = sanitizeFilenameSegment(params.course) || "未分类课程";
  const safeType = sanitizeFilenameSegment(params.fileType) || "Other";
  const targetDir = join(params.archiveRoot, safeCourse, safeType);
  mkdirSync(targetDir, { recursive: true });

  const ext = extname(params.sourcePath);
  let safeName = sanitizeFilenameSegment(
    params.suggestedFilename.replace(new RegExp(`${ext.replace(".", "\\.")}$`, "i"), "")
  );
  if (!safeName) {
    safeName = sanitizeFilenameSegment(basename(params.sourcePath, ext)) || "ArchivedFile";
  }
  const desiredFilename = `${safeName}${ext}`;
  const targetPath = resolveUniqueTargetPath(targetDir, desiredFilename);

  moveFileSafe(params.sourcePath, targetPath);
  return {
    targetPath,
    finalFilename: basename(targetPath),
  };
}

export function undoArchivedFile(params: {
  originalPath: string;
  targetPath: string;
}): { restoredPath: string } {
  if (!existsSync(params.targetPath)) {
    throw new Error(`归档目标文件不存在，无法撤销：${params.targetPath}`);
  }
  const origDir = dirname(params.originalPath);
  mkdirSync(origDir, { recursive: true });

  const restoredPath = existsSync(params.originalPath)
    ? resolveUniqueTargetPath(origDir, basename(params.originalPath))
    : params.originalPath;

  moveFileSafe(params.targetPath, restoredPath);
  return { restoredPath };
}
