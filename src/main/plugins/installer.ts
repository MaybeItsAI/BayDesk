import { randomUUID } from "node:crypto";
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import AdmZip from "adm-zip";
import type { PluginManifest } from "../../shared/pluginTypes.ts";
import {
  isSafeRelativePackagePath,
  resolveSafeInsideRoot,
  validatePluginManifest,
  type ManifestValidationOptions,
} from "./manifest.ts";

export interface StagePackageResult {
  ok: boolean;
  manifest?: PluginManifest;
  stagedDir?: string;
  error?: string;
}

export function removeDirSafe(targetPath: string): void {
  try {
    if (existsSync(targetPath)) {
      rmSync(targetPath, {
        recursive: true,
        force: true,
        maxRetries: 6,
        retryDelay: 60,
      });
    }
  } catch {
    // Best-effort cleanup of temp/old plugin directories
  }
}

function validateAndCopyDirectory(sourceDir: string, destDir: string): string | null {
  const stack: Array<{ src: string; relPrefix: string }> = [
    { src: sourceDir, relPrefix: "" },
  ];

  while (stack.length > 0) {
    const current = stack.pop()!;
    for (const entry of readdirSync(current.src)) {
      const fullSrc = join(current.src, entry);
      const rel = current.relPrefix ? `${current.relPrefix}/${entry}` : entry;
      if (!isSafeRelativePackagePath(rel)) {
        return `插件目录包含非法路径：${rel}`;
      }
      const lstat = lstatSync(fullSrc);
      if (lstat.isSymbolicLink()) {
        return `插件包禁止包含符号链接：${rel}`;
      }
      if (lstat.isDirectory()) {
        stack.push({ src: fullSrc, relPrefix: rel });
      }
    }
  }

  cpSync(sourceDir, destDir, { recursive: true });
  return null;
}

function extractSafeZipArchive(zipPath: string, destDir: string): string | null {
  let zip: AdmZip;
  try {
    zip = new AdmZip(zipPath);
  } catch (err) {
    return `无法读取插件压缩包：${err instanceof Error ? err.message : String(err)}`;
  }

  const entries = zip.getEntries();
  if (entries.length === 0) {
    return "插件压缩包为空。";
  }

  // First pass: validate EVERY entry path before extracting any byte (Zip Slip guard)
  const normalizedNames: string[] = [];
  for (const entry of entries) {
    const rawName = entry.entryName.replace(/\\/g, "/").replace(/\/+$/, "");
    if (!rawName) continue;
    if (!isSafeRelativePackagePath(rawName)) {
      return `插件压缩包包含非法路径（存在路径穿越风险）：${entry.entryName}`;
    }
    normalizedNames.push(rawName);
  }

  // Support packages whose files sit either at zip root or inside a single top-level folder
  let stripPrefix = "";
  const hasRootManifest = normalizedNames.includes("manifest.json");
  if (!hasRootManifest) {
    const topFolders = new Set(
      normalizedNames.map((n) => n.split("/")[0]).filter(Boolean)
    );
    if (topFolders.size === 1) {
      const onlyFolder = Array.from(topFolders)[0];
      if (normalizedNames.includes(`${onlyFolder}/manifest.json`)) {
        stripPrefix = `${onlyFolder}/`;
      }
    }
  }

  mkdirSync(destDir, { recursive: true });

  for (const entry of entries) {
    const rawName = entry.entryName.replace(/\\/g, "/");
    const stripped =
      stripPrefix && rawName.startsWith(stripPrefix)
        ? rawName.slice(stripPrefix.length)
        : rawName;
    const cleanRel = stripped.replace(/\/+$/, "");
    if (!cleanRel) continue;

    const targetPath = resolveSafeInsideRoot(destDir, cleanRel);
    if (!targetPath) {
      return `插件压缩包内路径越界：${entry.entryName}`;
    }

    if (entry.isDirectory) {
      mkdirSync(targetPath, { recursive: true });
    } else {
      mkdirSync(dirname(targetPath), { recursive: true });
      writeFileSync(targetPath, entry.getData());
    }
  }

  return null;
}

/**
 * Unpacks or copies a local plugin package (.bdpkg / .zip / folder) into a clean
 * staging directory, validates every path, manifest field, API compatibility,
 * identity uniqueness, and entry file existence.
 */
export function stageAndValidatePluginPackage(
  sourcePath: string,
  stagingRoot: string,
  validationOptions: Omit<ManifestValidationOptions, "isExternal">
): StagePackageResult {
  if (!sourcePath || !existsSync(sourcePath)) {
    return { ok: false, error: `找不到插件包路径：${sourcePath}` };
  }

  const stagedDir = join(stagingRoot, `stage-${randomUUID()}`);
  mkdirSync(stagingRoot, { recursive: true });

  try {
    const stat = statSync(sourcePath);
    if (stat.isDirectory()) {
      const copyErr = validateAndCopyDirectory(sourcePath, stagedDir);
      if (copyErr) {
        removeDirSafe(stagedDir);
        return { ok: false, error: copyErr };
      }
    } else {
      const zipErr = extractSafeZipArchive(sourcePath, stagedDir);
      if (zipErr) {
        removeDirSafe(stagedDir);
        return { ok: false, error: zipErr };
      }
    }

    const manifestPath = join(stagedDir, "manifest.json");
    if (!existsSync(manifestPath)) {
      removeDirSafe(stagedDir);
      return { ok: false, error: "插件包根目录缺少 manifest.json 清单文件。" };
    }

    let rawManifest: unknown;
    try {
      rawManifest = JSON.parse(readFileSync(manifestPath, "utf-8"));
    } catch {
      removeDirSafe(stagedDir);
      return { ok: false, error: "manifest.json 不是合法的 JSON 格式。" };
    }

    const validated = validatePluginManifest(rawManifest, {
      ...validationOptions,
      isExternal: true,
    });
    if (!validated.ok || !validated.manifest) {
      removeDirSafe(stagedDir);
      return { ok: false, error: validated.error ?? "插件清单校验失败。" };
    }

    const manifest = validated.manifest;
    if (manifest.runtime === "worker" && manifest.main) {
      const resolvedEntry = resolveSafeInsideRoot(stagedDir, manifest.main);
      if (!resolvedEntry || !existsSync(resolvedEntry) || !statSync(resolvedEntry).isFile()) {
        removeDirSafe(stagedDir);
        return {
          ok: false,
          error: `插件入口文件不存在或路径非法：${manifest.main}`,
        };
      }
    }

    return {
      ok: true,
      manifest,
      stagedDir,
    };
  } catch (err) {
    removeDirSafe(stagedDir);
    return {
      ok: false,
      error: `解析插件包失败：${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export function promoteStagedPackage(
  stagedDir: string,
  packagesRoot: string,
  pluginId: string,
  version: string
): string {
  const safeVer = version.replace(/[^0-9A-Za-z._-]/g, "_");
  const pluginPkgRoot = join(packagesRoot, pluginId);
  mkdirSync(pluginPkgRoot, { recursive: true });
  const finalDir = resolve(pluginPkgRoot, `${safeVer}-${Date.now()}-${randomUUID().slice(0, 6)}`);
  renameSync(stagedDir, finalDir);
  return finalDir;
}
