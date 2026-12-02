import { mkdirSync } from "node:fs";
import { join } from "node:path";
import {
  HOST_PLUGIN_API_VERSION,
  type PluginActionInvokeResult,
  type PluginOperationResult,
  type PluginPanelState,
  type PluginSummary,
} from "../../shared/pluginTypes.ts";
import type { BayDeskStore, SecretCipher } from "../store.ts";
import { BUILTIN_PLUGIN_IDS } from "./builtinManifests.ts";
import {
  promoteStagedPackage,
  removeDirSafe,
  stageAndValidatePluginPackage,
} from "./installer.ts";
import {
  PluginRegistryStore,
  type InstalledExternalPluginRecord,
} from "./pluginRegistry.ts";
import {
  clearPluginSecretViaBridge,
  invokePluginActionViaBridge,
  readPluginPanelState,
  savePluginConfigViaBridge,
  type PluginPanelBridgeDeps,
} from "./pluginPanelBridge.ts";
import { executePluginUpdateWithRollback } from "./pluginUpdater.ts";
import { PluginSecretStore } from "./secretStore.ts";
import { WorkerSessionManager } from "./workerSessionManager.ts";

export interface PluginManagerOptions {
  userDataDir: string;
  cipher: SecretCipher;
  store: BayDeskStore;
  hostApiVersion?: string;
  bootstrapPath?: string;
  startupTimeoutMs?: number;
  shutdownTimeoutMs?: number;
  invokeTimeoutMs?: number;
  onChanged?: () => void;
  onLog?: (entry: { pluginId: string; level: string; message: string }) => void;
}

/**
 * Main-process plugin lifecycle orchestrator.
 * Serializes install/enable/disable/update/uninstall per `pluginId` via an internal mutex
 * so concurrent operations on the same plugin never interleave state or worker processes.
 */
export class PluginManager {
  private readonly pluginsRoot: string;
  private readonly packagesRoot: string;
  private readonly stagingRoot: string;
  private readonly dataRoot: string;
  private readonly store: BayDeskStore;
  private readonly secretStore: PluginSecretStore;
  private readonly registry: PluginRegistryStore;
  private readonly sessions: WorkerSessionManager;
  private readonly hostApiVersion: string;
  private readonly onChanged?: () => void;
  private readonly pluginLocks = new Map<string, Promise<unknown>>();

  constructor(options: PluginManagerOptions) {
    this.pluginsRoot = join(options.userDataDir, "plugins");
    this.packagesRoot = join(this.pluginsRoot, "packages");
    this.stagingRoot = join(this.pluginsRoot, "staging");
    this.dataRoot = join(this.pluginsRoot, "data");
    this.store = options.store;
    this.hostApiVersion = options.hostApiVersion ?? HOST_PLUGIN_API_VERSION;
    this.onChanged = options.onChanged;

    mkdirSync(this.packagesRoot, { recursive: true });
    mkdirSync(this.dataRoot, { recursive: true });

    this.secretStore = new PluginSecretStore(this.pluginsRoot, options.cipher);
    this.registry = new PluginRegistryStore(this.pluginsRoot, this.dataRoot);
    this.sessions = new WorkerSessionManager({
      registry: this.registry,
      secretStore: this.secretStore,
      store: this.store,
      hostApiVersion: this.hostApiVersion,
      bootstrapPath: options.bootstrapPath,
      startupTimeoutMs: options.startupTimeoutMs ?? 8000,
      shutdownTimeoutMs: options.shutdownTimeoutMs ?? 2000,
      invokeTimeoutMs: options.invokeTimeoutMs ?? 30_000,
      emitChanged: () => this.emitChanged(),
      onLog: options.onLog,
    });

    this.store.setPluginsProvider(() => this.listPlugins());
  }

  private emitChanged(): void {
    this.onChanged?.();
  }

  private withPluginLock<T>(pluginId: string, task: () => Promise<T>): Promise<T> {
    const prev = this.pluginLocks.get(pluginId) ?? Promise.resolve();
    const next = prev
      .catch(() => {
        // 前序操作异常不应阻塞同一插件后续排队操作
      })
      .then(task);
    const tail = next.finally(() => {
      if (this.pluginLocks.get(pluginId) === tail) {
        this.pluginLocks.delete(pluginId);
      }
    });
    this.pluginLocks.set(pluginId, tail);
    return next;
  }

  getPluginsRootDir(): string {
    return this.pluginsRoot;
  }

  getSecretStore(): PluginSecretStore {
    return this.secretStore;
  }

  listPlugins(): PluginSummary[] {
    return this.registry.listPlugins();
  }

  getPluginSummary(pluginId: string): PluginSummary | null {
    return this.registry.getPluginSummary(pluginId);
  }

  async startEnabledPlugins(): Promise<void> {
    for (const rec of this.registry.records.values()) {
      if (rec.enabled) {
        await this.withPluginLock(rec.id, async () => {
          const latest = this.registry.records.get(rec.id);
          if (latest?.enabled && !this.sessions.hasSession(rec.id)) {
            await this.sessions.startWorkerForRecord(latest);
          }
        });
      }
    }
    this.emitChanged();
  }

  async stopAllPlugins(): Promise<void> {
    await this.sessions.stopAll();
  }

  async installPluginFromPath(sourcePath: string): Promise<PluginOperationResult> {
    const staged = stageAndValidatePluginPackage(sourcePath, this.stagingRoot, {
      hostApiVersion: this.hostApiVersion,
      existingPluginIds: new Set<string>(this.registry.records.keys()),
      existingCardOwners: this.registry.collectExternalCardOwners(),
    });
    if (!staged.ok || !staged.manifest || !staged.stagedDir) {
      return { ok: false, error: staged.error ?? "插件校验失败。" };
    }

    const manifest = staged.manifest;
    const stagedDir = staged.stagedDir;

    return this.withPluginLock(manifest.id, async () => {
      // Re-check uniqueness inside the per-plugin lock in case a concurrent install won
      if (this.registry.records.has(manifest.id)) {
        removeDirSafe(stagedDir);
        return {
          ok: false,
          error: `插件 "${manifest.id}" 已安装，请使用「更新」功能替换版本。`,
        };
      }
      const owners = this.registry.collectExternalCardOwners();
      for (const card of manifest.contributions?.dashboardCards ?? []) {
        const owner = owners.get(card.id);
        if (owner) {
          removeDirSafe(stagedDir);
          return { ok: false, error: `卡片 ID "${card.id}" 已被插件 "${owner}" 占用。` };
        }
      }

      const activeDir = promoteStagedPackage(
        stagedDir,
        this.packagesRoot,
        manifest.id,
        manifest.version
      );
      const nowIso = new Date().toISOString();
      const record: InstalledExternalPluginRecord = {
        id: manifest.id,
        manifest,
        activeDir,
        enabled: true,
        installedAt: nowIso,
        updatedAt: nowIso,
        previousVersion: null,
        lastError: null,
        statusDetail: null,
        lastSyncedAt: null,
      };

      this.registry.records.set(manifest.id, record);
      this.registry.saveRegistry();

      const startRes = await this.sessions.startWorkerForRecord(record);
      if (!startRes.ok) {
        this.registry.records.delete(manifest.id);
        this.registry.runtimeStatus.delete(manifest.id);
        this.registry.saveRegistry();
        removeDirSafe(activeDir);
        this.emitChanged();
        return {
          ok: false,
          error: `插件安装校验通过，但启动失败：${startRes.error ?? "未知错误"}`,
        };
      }

      return {
        ok: true,
        plugin: this.registry.buildExternalSummary(record),
        message: `已安装并启用插件「${manifest.name}」v${manifest.version}`,
      };
    });
  }

  async enablePlugin(pluginId: string): Promise<PluginOperationResult> {
    if (BUILTIN_PLUGIN_IDS.has(pluginId)) {
      return { ok: false, error: "系统内置插件始终处于启用状态。" };
    }
    return this.withPluginLock(pluginId, async () => {
      const rec = this.registry.records.get(pluginId);
      if (!rec) return { ok: false, error: `找不到插件 "${pluginId}"。` };

      if (
        this.sessions.hasSession(pluginId) &&
        this.registry.runtimeStatus.get(pluginId) === "active"
      ) {
        return {
          ok: true,
          plugin: this.registry.buildExternalSummary(rec),
          message: "插件已在运行中。",
        };
      }

      rec.enabled = true;
      rec.lastError = null;
      this.registry.saveRegistry();

      const res = await this.sessions.startWorkerForRecord(rec);
      if (!res.ok) {
        return {
          ok: false,
          plugin: this.registry.buildExternalSummary(rec),
          error: res.error ?? "启用插件失败。",
        };
      }

      return {
        ok: true,
        plugin: this.registry.buildExternalSummary(rec),
        message: `已启用插件「${rec.manifest.name}」`,
      };
    });
  }

  async disablePlugin(pluginId: string): Promise<PluginOperationResult> {
    if (BUILTIN_PLUGIN_IDS.has(pluginId)) {
      return { ok: false, error: "系统内置插件不可停用，如需隐藏请从首页布局移除卡片。" };
    }
    return this.withPluginLock(pluginId, async () => {
      const rec = this.registry.records.get(pluginId);
      if (!rec) return { ok: false, error: `找不到插件 "${pluginId}"。` };

      rec.enabled = false;
      this.registry.runtimeStatus.set(pluginId, "disabled");
      this.registry.saveRegistry();

      await this.sessions.stopWorker(pluginId, "user-disabled", false);
      this.registry.runtimeStatus.set(pluginId, "disabled");
      this.emitChanged();

      return {
        ok: true,
        plugin: this.registry.buildExternalSummary(rec),
        message: `已停用插件「${rec.manifest.name}」`,
      };
    });
  }

  async updatePluginFromPath(
    pluginId: string,
    sourcePath: string
  ): Promise<PluginOperationResult> {
    if (BUILTIN_PLUGIN_IDS.has(pluginId)) {
      return { ok: false, error: "系统内置插件随 BayDesk 版本升级，不支持本地覆盖更新。" };
    }
    return this.withPluginLock(pluginId, () =>
      executePluginUpdateWithRollback({
        pluginId,
        sourcePath,
        stagingRoot: this.stagingRoot,
        packagesRoot: this.packagesRoot,
        hostApiVersion: this.hostApiVersion,
        registry: this.registry,
        sessions: this.sessions,
        emitChanged: () => this.emitChanged(),
      })
    );
  }

  async uninstallPlugin(pluginId: string): Promise<PluginOperationResult> {
    if (BUILTIN_PLUGIN_IDS.has(pluginId)) {
      return { ok: false, error: "系统内置插件不可卸载。" };
    }
    return this.withPluginLock(pluginId, async () => {
      const rec = this.registry.records.get(pluginId);
      if (!rec) return { ok: false, error: `找不到插件 "${pluginId}"。` };

      const name = rec.manifest.name;
      await this.sessions.stopWorker(pluginId, "uninstalled", false);

      this.registry.records.delete(pluginId);
      this.registry.runtimeStatus.delete(pluginId);
      this.registry.cardStates.delete(pluginId);
      this.registry.saveRegistry();

      // Remove plugin package, state, credentials & unconfirmed drafts; confirmed user tasks stay intact
      this.secretStore.clearPluginSecrets(pluginId);
      removeDirSafe(join(this.packagesRoot, pluginId));
      removeDirSafe(join(this.dataRoot, pluginId));
      this.store.clearPluginPendingNoticeData(pluginId);
      this.emitChanged();

      return {
        ok: true,
        message: `已卸载插件「${name}」并清理本地插件包与凭据`,
      };
    });
  }

  private get panelBridgeDeps(): PluginPanelBridgeDeps {
    return {
      registry: this.registry,
      secretStore: this.secretStore,
      sessions: this.sessions,
      emitChanged: () => this.emitChanged(),
    };
  }

  getPluginPanelState(pluginId: string): Promise<PluginPanelState | null> {
    return readPluginPanelState(this.panelBridgeDeps, pluginId);
  }

  savePluginConfig(
    pluginId: string,
    configPatch: Record<string, unknown>,
    secretPatch?: Record<string, string>
  ): Promise<PluginActionInvokeResult> {
    return savePluginConfigViaBridge(this.panelBridgeDeps, pluginId, configPatch, secretPatch);
  }

  clearPluginSecret(pluginId: string, key: string): Promise<PluginActionInvokeResult> {
    return clearPluginSecretViaBridge(this.panelBridgeDeps, pluginId, key);
  }

  invokePluginAction(
    pluginId: string,
    action: string,
    payload?: Record<string, unknown>
  ): Promise<PluginActionInvokeResult> {
    return invokePluginActionViaBridge(this.panelBridgeDeps, pluginId, action, payload);
  }
}
