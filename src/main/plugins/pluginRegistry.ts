import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type {
  PluginCardViewModel,
  PluginManifest,
  PluginPermission,
  PluginStatus,
  PluginSummary,
} from "../../shared/pluginTypes.ts";
import { BUILTIN_PLUGIN_IDS, BUILTIN_PLUGIN_MANIFESTS } from "./builtinManifests.ts";

export interface InstalledExternalPluginRecord {
  id: string;
  manifest: PluginManifest;
  activeDir: string;
  enabled: boolean;
  installedAt: string;
  updatedAt: string;
  previousVersion?: string | null;
  lastError?: string | null;
  lastSyncedAt?: string | null;
  statusDetail?: string | null;
}

interface PersistedPluginRegistry {
  version: 1;
  plugins: InstalledExternalPluginRecord[];
}

/**
 * Manages persisted plugin metadata (`registry.json`), per-plugin state (`state.json`),
 * runtime status, declarative card view models, and summary projections.
 */
export class PluginRegistryStore {
  private readonly pluginsRoot: string;
  private readonly dataRoot: string;
  private readonly registryFile: string;
  readonly records = new Map<string, InstalledExternalPluginRecord>();
  readonly runtimeStatus = new Map<string, PluginStatus>();
  readonly cardStates = new Map<string, Record<string, PluginCardViewModel>>();

  constructor(pluginsRoot: string, dataRoot: string) {
    this.pluginsRoot = pluginsRoot;
    this.dataRoot = dataRoot;
    this.registryFile = join(pluginsRoot, "registry.json");
    this.loadRegistry();
  }

  private loadRegistry(): void {
    if (!existsSync(this.registryFile)) return;
    try {
      const parsed = JSON.parse(
        readFileSync(this.registryFile, "utf-8")
      ) as Partial<PersistedPluginRegistry>;
      if (!Array.isArray(parsed.plugins)) return;
      for (const rec of parsed.plugins) {
        if (!rec || typeof rec !== "object" || typeof rec.id !== "string") continue;
        if (BUILTIN_PLUGIN_IDS.has(rec.id)) continue;
        this.records.set(rec.id, rec);
        this.runtimeStatus.set(rec.id, "disabled");
      }
    } catch {
      // 注册表损坏时回退为空外部列表，确保主程序仍可正常启动
    }
  }

  saveRegistry(): void {
    mkdirSync(this.pluginsRoot, { recursive: true });
    const payload: PersistedPluginRegistry = {
      version: 1,
      plugins: Array.from(this.records.values()),
    };
    const tmp = `${this.registryFile}.tmp`;
    writeFileSync(tmp, JSON.stringify(payload, null, 2), "utf-8");
    renameSync(tmp, this.registryFile);
  }

  readPluginState(pluginId: string): Record<string, unknown> {
    const file = join(this.dataRoot, pluginId, "state.json");
    if (!existsSync(file)) return {};
    try {
      const parsed = JSON.parse(readFileSync(file, "utf-8"));
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      // 插件状态文件损坏时返回空对象以便重新初始化
      return {};
    }
  }

  writePluginState(pluginId: string, patch: Record<string, unknown>): void {
    const file = join(this.dataRoot, pluginId, "state.json");
    const current = this.readPluginState(pluginId);
    const next = { ...current, ...patch };
    mkdirSync(dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    writeFileSync(tmp, JSON.stringify(next, null, 2), "utf-8");
    renameSync(tmp, file);
  }

  hasPermission(pluginId: string, permission: PluginPermission): boolean {
    const rec = this.records.get(pluginId);
    return Boolean(rec && rec.manifest.permissions.includes(permission));
  }

  collectExternalCardOwners(excludePluginId?: string): Map<string, string> {
    const owners = new Map<string, string>();
    for (const rec of this.records.values()) {
      if (rec.id === excludePluginId) continue;
      for (const card of rec.manifest.contributions?.dashboardCards ?? []) {
        owners.set(card.id, rec.id);
      }
    }
    return owners;
  }

  buildBuiltinSummary(manifest: PluginManifest): PluginSummary {
    return {
      id: manifest.id,
      name: manifest.name,
      version: manifest.version,
      description: manifest.description,
      author: manifest.author,
      hostApiVersion: manifest.hostApiVersion,
      runtime: manifest.runtime,
      source: "builtin",
      status: "active",
      enabled: true,
      permissions: [...manifest.permissions],
      contributions: manifest.contributions ?? {},
      capabilities: {
        canEnable: false,
        canDisable: false,
        canUpdate: false,
        canUninstall: false,
        canConfigure: false,
      },
      lastError: null,
      statusDetail: "系统内置模块正常运行",
      lastSyncedAt: null,
    };
  }

  buildExternalSummary(rec: InstalledExternalPluginRecord): PluginSummary {
    const status = this.runtimeStatus.get(rec.id) ?? "disabled";
    const isRunning = status === "active" || status === "starting";
    return {
      id: rec.id,
      name: rec.manifest.name,
      version: rec.manifest.version,
      description: rec.manifest.description,
      author: rec.manifest.author,
      hostApiVersion: rec.manifest.hostApiVersion,
      runtime: rec.manifest.runtime,
      source: "local",
      status,
      enabled: rec.enabled && status === "active",
      permissions: [...rec.manifest.permissions],
      contributions: rec.manifest.contributions ?? {},
      capabilities: {
        canEnable: !isRunning,
        canDisable: isRunning || rec.enabled,
        canUpdate: true,
        canUninstall: true,
        canConfigure: rec.manifest.runtime === "worker",
      },
      lastError: rec.lastError ?? null,
      statusDetail: rec.statusDetail ?? null,
      lastSyncedAt: rec.lastSyncedAt ?? null,
      cardStates: this.cardStates.get(rec.id),
      installedAt: rec.installedAt,
      updatedAt: rec.updatedAt,
      previousVersion: rec.previousVersion ?? null,
    };
  }

  listPlugins(): PluginSummary[] {
    const builtins = BUILTIN_PLUGIN_MANIFESTS.map((m) => this.buildBuiltinSummary(m));
    const externals = Array.from(this.records.values())
      .sort((a, b) => a.installedAt.localeCompare(b.installedAt))
      .map((rec) => this.buildExternalSummary(rec));
    return [...builtins, ...externals];
  }

  getPluginSummary(pluginId: string): PluginSummary | null {
    const builtin = BUILTIN_PLUGIN_MANIFESTS.find((m) => m.id === pluginId);
    if (builtin) return this.buildBuiltinSummary(builtin);
    const rec = this.records.get(pluginId);
    return rec ? this.buildExternalSummary(rec) : null;
  }
}
