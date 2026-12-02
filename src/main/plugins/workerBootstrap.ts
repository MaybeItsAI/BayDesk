import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import type {
  HostToWorkerMessage,
  WorkerPluginHostApi,
  WorkerRpcMethod,
  WorkerToHostMessage,
} from "../../shared/pluginProtocol.ts";
import type { PluginCardViewModel, PluginNoticeSubmission } from "../../shared/pluginTypes.ts";

interface ParentPortLike {
  on(event: "message", listener: (ev: { data: unknown }) => void): void;
  postMessage(message: unknown): void;
  start?: () => void;
}

interface LoadedPluginInstance {
  getPanelState?: () => Promise<unknown> | unknown;
  saveConfig?: (patch: Record<string, unknown>) => Promise<unknown> | unknown;
  invokeAction?: (
    action: string,
    payload?: Record<string, unknown>
  ) => Promise<unknown> | unknown;
  deactivate?: () => Promise<void> | void;
}

interface LoadedPluginModule {
  activate?: (
    api: WorkerPluginHostApi
  ) => Promise<LoadedPluginInstance | void> | LoadedPluginInstance | void;
  deactivate?: () => Promise<void> | void;
  default?: LoadedPluginModule;
}

const parentPort = (process as unknown as { parentPort?: ParentPortLike }).parentPort;

function sendToHost(msg: WorkerToHostMessage): void {
  if (parentPort) {
    parentPort.postMessage(msg);
  } else if (typeof process.send === "function") {
    process.send(msg);
  }
}

let activeGeneration = 0;
let pluginInstance: LoadedPluginInstance | null = null;
let pluginModuleRef: LoadedPluginModule | null = null;
let shuttingDown = false;
let rpcCounter = 0;

const pendingRpc = new Map<
  string,
  {
    resolve: (val: unknown) => void;
    reject: (err: Error) => void;
  }
>();

function callHostRpc(method: WorkerRpcMethod, params?: unknown): Promise<unknown> {
  if (shuttingDown) {
    return Promise.reject(new Error("插件正在停止，拒绝发起宿主调用。"));
  }
  const requestId = `rpc-${++rpcCounter}`;
  return new Promise((resolve, reject) => {
    pendingRpc.set(requestId, { resolve, reject });
    sendToHost({
      type: "plugin:rpc-request",
      generation: activeGeneration,
      requestId,
      method,
      params,
    });
  });
}

function createHostApi(init: Extract<HostToWorkerMessage, { type: "host:init" }>): WorkerPluginHostApi {
  return {
    pluginId: init.pluginId,
    version: init.version,
    hostApiVersion: init.hostApiVersion,
    submitNotice: (submission: PluginNoticeSubmission) =>
      callHostRpc("notice.submit", submission) as Promise<{
        ok: boolean;
        persisted: boolean;
        acceptedCount: number;
        deduplicatedCount: number;
        ignored?: boolean;
        blockedByPrivacy?: boolean;
        candidateIds: string[];
        error?: string;
        code?: string;
      }>,
    getState: <T extends Record<string, unknown> = Record<string, unknown>>() =>
      callHostRpc("state.get") as Promise<T>,
    setState: (patch: Record<string, unknown>) =>
      callHostRpc("state.set", patch) as Promise<{ ok: boolean }>,
    getSecret: (key: string) =>
      callHostRpc("secrets.get", { key }) as Promise<{
        value: string | null;
        storageMode: string;
      }>,
    setSecret: (key: string, value: string) =>
      callHostRpc("secrets.set", { key, value }) as Promise<{
        ok: boolean;
        storageMode: string;
      }>,
    deleteSecret: (key: string) =>
      callHostRpc("secrets.delete", { key }) as Promise<{ ok: boolean }>,
    hasSecret: (key: string) =>
      callHostRpc("secrets.has", { key }) as Promise<{
        present: boolean;
        storageMode: string;
      }>,
    updateCardState: (cardId: string, viewModel: PluginCardViewModel) =>
      callHostRpc("card.updateState", { cardId, viewModel }) as Promise<{ ok: boolean }>,
    updateStatus: (status: { statusDetail?: string | null; lastSyncedAt?: string | null }) =>
      callHostRpc("ui.updateStatus", status) as Promise<{ ok: boolean }>,
    log: (level: "info" | "warn" | "error", message: string) => {
      void callHostRpc("log", { level, message }).catch(() => {
        // Logging failure should never crash worker execution
      });
    },
  };
}

async function loadPluginEntry(entryPath: string): Promise<LoadedPluginModule> {
  if (entryPath.endsWith(".mjs")) {
    const imported = (await import(pathToFileURL(entryPath).href)) as LoadedPluginModule;
    return imported.default ?? imported;
  }
  const req = createRequire(entryPath);
  const loaded = req(entryPath) as LoadedPluginModule;
  return loaded.default ?? loaded;
}

async function handleMessage(raw: unknown): Promise<void> {
  if (!raw || typeof raw !== "object") return;
  const msg = raw as HostToWorkerMessage;

  if (msg.type === "host:rpc-response") {
    const waiter = pendingRpc.get(msg.requestId);
    if (!waiter) return;
    pendingRpc.delete(msg.requestId);
    if (msg.ok) {
      waiter.resolve(msg.result);
    } else {
      const err = new Error(msg.error || "宿主拒绝了插件调用");
      if (msg.code) {
        (err as Error & { code?: string }).code = msg.code;
      }
      waiter.reject(err);
    }
    return;
  }

  if (msg.type === "host:init") {
    activeGeneration = msg.generation;
    try {
      const mod = await loadPluginEntry(msg.entryPath);
      pluginModuleRef = mod;
      if (typeof mod.activate !== "function") {
        throw new Error("插件入口未导出 activate(hostApi) 函数。");
      }
      const api = createHostApi(msg);
      const instance = await mod.activate(api);
      pluginInstance = instance && typeof instance === "object" ? instance : {};
      sendToHost({
        type: "plugin:ready",
        generation: activeGeneration,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      sendToHost({
        type: "plugin:init-error",
        generation: activeGeneration,
        error: message,
      });
      setTimeout(() => process.exit(1), 20);
    }
    return;
  }

  if (msg.type === "host:invoke") {
    try {
      let result: unknown;
      if (msg.method === "ping") {
        result = { pong: true, generation: activeGeneration };
      } else if (msg.method === "getPanelState") {
        result =
          typeof pluginInstance?.getPanelState === "function"
            ? await pluginInstance.getPanelState()
            : null;
      } else if (msg.method === "saveConfig") {
        const patch =
          msg.payload && typeof msg.payload === "object"
            ? (msg.payload as Record<string, unknown>)
            : {};
        result =
          typeof pluginInstance?.saveConfig === "function"
            ? await pluginInstance.saveConfig(patch)
            : { ok: true };
      } else if (msg.method === "invokeAction") {
        const p =
          msg.payload && typeof msg.payload === "object"
            ? (msg.payload as { action?: string; payload?: Record<string, unknown> })
            : {};
        if (typeof pluginInstance?.invokeAction !== "function") {
          throw new Error("该插件未实现交互操作处理器。");
        }
        result = await pluginInstance.invokeAction(String(p.action ?? ""), p.payload);
      } else {
        throw new Error(`未知宿主调用方法：${String(msg.method)}`);
      }
      sendToHost({
        type: "plugin:invoke-response",
        generation: activeGeneration,
        callId: msg.callId,
        ok: true,
        result,
      });
    } catch (err) {
      sendToHost({
        type: "plugin:invoke-response",
        generation: activeGeneration,
        callId: msg.callId,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
    return;
  }

  if (msg.type === "host:shutdown") {
    shuttingDown = true;
    for (const [, waiter] of pendingRpc) {
      waiter.reject(new Error("插件已收到停用指令。"));
    }
    pendingRpc.clear();
    try {
      if (typeof pluginInstance?.deactivate === "function") {
        await pluginInstance.deactivate();
      } else if (typeof pluginModuleRef?.deactivate === "function") {
        await pluginModuleRef.deactivate();
      }
    } catch (err) {
      process.stderr.write(
        `[BayDesk plugin deactivate error] ${err instanceof Error ? err.message : String(err)}\n`
      );
    } finally {
      sendToHost({
        type: "plugin:shutdown-ack",
        generation: activeGeneration,
      });
      setImmediate(() => process.exit(0));
    }
  }
}

process.on("uncaughtException", (err) => {
  process.stderr.write(
    `[BayDesk plugin uncaughtException] ${err instanceof Error ? err.stack || err.message : String(err)}\n`
  );
  process.exit(1);
});

process.on("unhandledRejection", (reason) => {
  process.stderr.write(
    `[BayDesk plugin unhandledRejection] ${reason instanceof Error ? reason.stack || reason.message : String(reason)}\n`
  );
  process.exit(1);
});

if (parentPort) {
  parentPort.on("message", (ev) => {
    void handleMessage(ev.data);
  });
  parentPort.start?.();
} else {
  process.on("message", (msg) => {
    void handleMessage(msg);
  });
}
