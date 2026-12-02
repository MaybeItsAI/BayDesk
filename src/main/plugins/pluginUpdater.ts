import type { PluginOperationResult } from "../../shared/pluginTypes.ts";
import {
  promoteStagedPackage,
  removeDirSafe,
  stageAndValidatePluginPackage,
} from "./installer.ts";
import type { PluginRegistryStore } from "./pluginRegistry.ts";
import type { WorkerSessionManager } from "./workerSessionManager.ts";

export interface PluginUpdateContext {
  pluginId: string;
  sourcePath: string;
  stagingRoot: string;
  packagesRoot: string;
  hostApiVersion: string;
  registry: PluginRegistryStore;
  sessions: WorkerSessionManager;
  emitChanged: () => void;
}

/**
 * Validates a local plugin update package, stops the previous instance cleanly,
 * verifies startup of the new version, and automatically rolls back to the previous
 * working version if startup fails.
 */
export async function executePluginUpdateWithRollback(
  ctx: PluginUpdateContext
): Promise<PluginOperationResult> {
  const { pluginId, sourcePath, registry, sessions } = ctx;
  const rec = registry.records.get(pluginId);
  if (!rec) return { ok: false, error: `找不到已安装插件 "${pluginId}"。` };

  const staged = stageAndValidatePluginPackage(sourcePath, ctx.stagingRoot, {
    hostApiVersion: ctx.hostApiVersion,
    expectedPluginId: pluginId,
    existingCardOwners: registry.collectExternalCardOwners(pluginId),
  });
  if (!staged.ok || !staged.manifest || !staged.stagedDir) {
    return { ok: false, error: staged.error ?? "新版本插件包校验失败。" };
  }

  const nextManifest = staged.manifest;
  const nextDir = promoteStagedPackage(
    staged.stagedDir,
    ctx.packagesRoot,
    pluginId,
    nextManifest.version
  );
  const prevManifest = rec.manifest;
  const prevDir = rec.activeDir;
  const wasEnabled = rec.enabled;

  await sessions.stopWorker(pluginId, "updating", false);

  rec.manifest = nextManifest;
  rec.activeDir = nextDir;
  rec.previousVersion = prevManifest.version;
  rec.updatedAt = new Date().toISOString();
  rec.lastError = null;
  registry.saveRegistry();

  const startRes = await sessions.startWorkerForRecord(rec);
  if (!startRes.ok) {
    await sessions.stopWorker(pluginId, "rollback", false);
    removeDirSafe(nextDir);

    rec.manifest = prevManifest;
    rec.activeDir = prevDir;
    rec.enabled = wasEnabled;
    const rollbackErr = `更新到 v${nextManifest.version} 失败（${startRes.error ?? "启动异常"}），已自动恢复至上一可用版本 v${prevManifest.version}。`;
    rec.lastError = rollbackErr;
    registry.saveRegistry();

    if (wasEnabled) {
      const restored = await sessions.startWorkerForRecord(rec);
      if (restored.ok) {
        rec.lastError = rollbackErr;
        registry.saveRegistry();
      }
    } else {
      registry.runtimeStatus.set(pluginId, "disabled");
    }
    ctx.emitChanged();

    return {
      ok: false,
      rolledBack: true,
      restoredVersion: prevManifest.version,
      plugin: registry.buildExternalSummary(rec),
      error: rollbackErr,
    };
  }

  if (!wasEnabled) {
    await sessions.stopWorker(pluginId, "post-update-disabled", false);
    rec.enabled = false;
    registry.runtimeStatus.set(pluginId, "disabled");
    registry.saveRegistry();
  }
  if (prevDir !== nextDir) removeDirSafe(prevDir);
  ctx.emitChanged();

  return {
    ok: true,
    plugin: registry.buildExternalSummary(rec),
    message: `已将「${nextManifest.name}」从 v${prevManifest.version} 更新至 v${nextManifest.version}`,
  };
}
