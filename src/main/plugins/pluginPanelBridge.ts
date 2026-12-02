import type {
  PluginActionInvokeResult,
  PluginPanelState,
} from "../../shared/pluginTypes.ts";
import type { PluginRegistryStore } from "./pluginRegistry.ts";
import type { PluginSecretStore } from "./secretStore.ts";
import type { WorkerSessionManager } from "./workerSessionManager.ts";

export interface PluginPanelBridgeDeps {
  registry: PluginRegistryStore;
  secretStore: PluginSecretStore;
  sessions: WorkerSessionManager;
  emitChanged: () => void;
}

export async function readPluginPanelState(
  deps: PluginPanelBridgeDeps,
  pluginId: string
): Promise<PluginPanelState | null> {
  const rec = deps.registry.records.get(pluginId);
  if (!rec) return null;
  if (!deps.sessions.hasSession(pluginId)) {
    const isErr = deps.registry.runtimeStatus.get(pluginId) === "error";
    return {
      pluginId,
      title: rec.manifest.name,
      statusBanner: {
        tone: isErr ? "error" : "neutral",
        label: isErr ? "异常" : "已停用",
        ...(rec.lastError ? { detail: rec.lastError } : {}),
      },
      fields: [],
      values: {},
      secretStatus: {},
      actions: [],
    };
  }

  const raw = (await deps.sessions.invokeWorker(
    pluginId,
    "getPanelState"
  )) as PluginPanelState | null;
  if (!raw) return null;

  const secretStatus: PluginPanelState["secretStatus"] = {};
  for (const field of raw.fields ?? []) {
    if (field.type === "secret") {
      secretStatus[field.key] = deps.secretStore.hasSecret(pluginId, field.key);
    }
  }
  return { ...raw, pluginId, secretStatus };
}

export async function savePluginConfigViaBridge(
  deps: PluginPanelBridgeDeps,
  pluginId: string,
  configPatch: Record<string, unknown>,
  secretPatch?: Record<string, string>
): Promise<PluginActionInvokeResult> {
  if (!deps.registry.records.has(pluginId)) {
    return { ok: false, error: `找不到插件 "${pluginId}"。` };
  }
  try {
    if (secretPatch) {
      if (!deps.registry.hasPermission(pluginId, "secrets:credential")) {
        return { ok: false, error: "该插件未声明凭据存储权限。" };
      }
      for (const [k, v] of Object.entries(secretPatch)) {
        if (typeof v === "string" && v.trim().length > 0) {
          deps.secretStore.setSecret(pluginId, k, v);
        }
      }
    }

    const res = (await deps.sessions.invokeWorker(pluginId, "saveConfig", configPatch)) as
      | { ok?: boolean; message?: string; error?: string }
      | undefined;
    const panelState = (await readPluginPanelState(deps, pluginId)) ?? undefined;
    deps.emitChanged();
    return {
      ok: res?.ok !== false,
      message: res?.message ?? "已保存插件配置",
      panelState,
      ...(res?.error ? { error: res.error } : {}),
    };
  } catch (err) {
    return {
      ok: false,
      error: deps.secretStore.redactSecrets(err instanceof Error ? err.message : String(err)),
    };
  }
}

export async function clearPluginSecretViaBridge(
  deps: PluginPanelBridgeDeps,
  pluginId: string,
  key: string
): Promise<PluginActionInvokeResult> {
  if (!deps.registry.records.has(pluginId)) {
    return { ok: false, error: `找不到插件 "${pluginId}"。` };
  }
  deps.secretStore.deleteSecret(pluginId, key);
  try {
    if (deps.sessions.hasSession(pluginId)) {
      await deps.sessions
        .invokeWorker(pluginId, "invokeAction", { action: "secretCleared", payload: { key } })
        .catch(() => {
          // secretCleared 为可选钩子，未实现的插件可安全忽略
        });
    }
    const panelState = (await readPluginPanelState(deps, pluginId)) ?? undefined;
    deps.emitChanged();
    return { ok: true, message: "已清除本机保存的凭据", panelState };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function invokePluginActionViaBridge(
  deps: PluginPanelBridgeDeps,
  pluginId: string,
  action: string,
  payload?: Record<string, unknown>
): Promise<PluginActionInvokeResult> {
  if (!deps.registry.records.has(pluginId)) {
    return { ok: false, error: `找不到插件 "${pluginId}"。` };
  }
  try {
    const res = (await deps.sessions.invokeWorker(pluginId, "invokeAction", {
      action,
      payload,
    })) as { ok?: boolean; message?: string; data?: unknown; error?: string } | undefined;
    const panelState = (await readPluginPanelState(deps, pluginId)) ?? undefined;
    deps.emitChanged();
    return {
      ok: res?.ok !== false,
      message: res?.message,
      data: res?.data,
      panelState,
      ...(res?.error ? { error: res.error } : {}),
    };
  } catch (err) {
    return {
      ok: false,
      error: deps.secretStore.redactSecrets(err instanceof Error ? err.message : String(err)),
    };
  }
}
