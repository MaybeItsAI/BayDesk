import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import type { BayDeskStore } from "../store.ts";
import { resolveSafeInsideRoot } from "./manifest.ts";
import type { InstalledExternalPluginRecord, PluginRegistryStore } from "./pluginRegistry.ts";
import type { PluginSecretStore } from "./secretStore.ts";
import { spawnPluginWorker, type PluginWorkerProcess } from "./workerHost.ts";
import { handleWorkerRpcRequest } from "./workerRpc.ts";

interface PendingHostInvoke {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface ActiveWorkerSession {
  pluginId: string;
  generation: number;
  worker: PluginWorkerProcess;
  stopping: boolean;
  ready: boolean;
  pendingInvokes: Map<string, PendingHostInvoke>;
  shutdownResolve?: () => void;
}

export interface WorkerSessionManagerOptions {
  registry: PluginRegistryStore;
  secretStore: PluginSecretStore;
  store: BayDeskStore;
  hostApiVersion: string;
  bootstrapPath?: string;
  startupTimeoutMs: number;
  shutdownTimeoutMs: number;
  invokeTimeoutMs: number;
  emitChanged: () => void;
  onLog?: (entry: { pluginId: string; level: string; message: string }) => void;
}

/**
 * Owns live plugin worker processes, generation tokens for commit gating,
 * crash isolation reporting, graceful shutdown, and host->worker invoke RPCs.
 */
export class WorkerSessionManager {
  private readonly opts: WorkerSessionManagerOptions;
  private readonly sessions = new Map<string, ActiveWorkerSession>();
  private generationCounter = 0;

  constructor(opts: WorkerSessionManagerOptions) {
    this.opts = opts;
  }

  hasSession(pluginId: string): boolean {
    return this.sessions.has(pluginId);
  }

  isSessionEligible(pluginId: string, generation: number): boolean {
    const session = this.sessions.get(pluginId);
    return Boolean(session && !session.stopping && session.generation === generation);
  }

  startWorkerForRecord(
    rec: InstalledExternalPluginRecord
  ): Promise<{ ok: boolean; error?: string }> {
    const { registry, secretStore } = this.opts;
    const entryRel = rec.manifest.main;
    if (!entryRel) {
      return Promise.resolve({ ok: false, error: "插件清单缺少入口文件（main）。" });
    }
    const entryPath = resolveSafeInsideRoot(rec.activeDir, entryRel);
    if (!entryPath || !existsSync(entryPath)) {
      const errMsg = `插件入口文件丢失：${entryRel}`;
      rec.lastError = errMsg;
      registry.runtimeStatus.set(rec.id, "error");
      registry.saveRegistry();
      return Promise.resolve({ ok: false, error: errMsg });
    }

    const generation = ++this.generationCounter;
    registry.runtimeStatus.set(rec.id, "starting");
    const worker = spawnPluginWorker({
      pluginId: rec.id,
      cwd: rec.activeDir,
      bootstrapPath: this.opts.bootstrapPath,
    });

    const session: ActiveWorkerSession = {
      pluginId: rec.id,
      generation,
      worker,
      stopping: false,
      ready: false,
      pendingInvokes: new Map(),
    };
    this.sessions.set(rec.id, session);

    return new Promise((resolveStart) => {
      let settled = false;
      const finishStart = (res: { ok: boolean; error?: string }) => {
        if (settled) return;
        settled = true;
        clearTimeout(startTimer);
        resolveStart(res);
      };

      const startTimer = setTimeout(() => {
        session.stopping = true;
        if (this.sessions.get(rec.id) === session) {
          this.sessions.delete(rec.id);
        }
        worker.kill();
        const errMsg = `插件启动超时（超过 ${Math.round(this.opts.startupTimeoutMs / 1000)} 秒未就绪）。`;
        rec.lastError = errMsg;
        registry.runtimeStatus.set(rec.id, "error");
        registry.saveRegistry();
        this.opts.emitChanged();
        finishStart({ ok: false, error: errMsg });
      }, this.opts.startupTimeoutMs);

      worker.onMessage((msg) => {
        if (msg.type === "plugin:ready" && msg.generation === generation) {
          session.ready = true;
          rec.lastError = null;
          if (msg.summary?.statusDetail !== undefined) {
            rec.statusDetail = msg.summary.statusDetail;
          }
          if (msg.summary?.lastSyncedAt !== undefined) {
            rec.lastSyncedAt = msg.summary.lastSyncedAt;
          }
          registry.runtimeStatus.set(rec.id, "active");
          registry.saveRegistry();
          this.opts.emitChanged();
          finishStart({ ok: true });
          return;
        }

        if (msg.type === "plugin:init-error" && msg.generation === generation) {
          const safeErr = secretStore.redactSecrets(msg.error || "插件初始化失败");
          session.stopping = true;
          if (this.sessions.get(rec.id) === session) {
            this.sessions.delete(rec.id);
          }
          rec.lastError = safeErr;
          registry.runtimeStatus.set(rec.id, "error");
          registry.saveRegistry();
          this.opts.emitChanged();
          finishStart({ ok: false, error: safeErr });
          return;
        }

        if (msg.type === "plugin:rpc-request") {
          void handleWorkerRpcRequest(
            {
              pluginId: session.pluginId,
              generation: session.generation,
              worker: session.worker,
              registry,
              secretStore,
              store: this.opts.store,
              isSessionEligible: (id, gen) => this.isSessionEligible(id, gen),
              emitChanged: this.opts.emitChanged,
              onLog: this.opts.onLog,
            },
            msg
          );
          return;
        }

        if (msg.type === "plugin:invoke-response" && msg.generation === generation) {
          const waiter = session.pendingInvokes.get(msg.callId);
          if (!waiter) return;
          session.pendingInvokes.delete(msg.callId);
          clearTimeout(waiter.timer);
          if (msg.ok) {
            waiter.resolve(msg.result);
          } else {
            waiter.reject(new Error(secretStore.redactSecrets(msg.error || "插件操作执行失败")));
          }
          return;
        }

        if (msg.type === "plugin:shutdown-ack" && msg.generation === generation) {
          // 等待真实操作系统进程退出事件，确保 Windows 下目录句柄释放干净
          return;
        }
      });

      worker.onExit((code, signal) => {
        for (const [, waiter] of session.pendingInvokes) {
          clearTimeout(waiter.timer);
          waiter.reject(new Error("插件进程已退出。"));
        }
        session.pendingInvokes.clear();
        session.shutdownResolve?.();

        if (this.sessions.get(rec.id) === session) {
          this.sessions.delete(rec.id);
        }

        if (session.stopping) {
          if (!settled) finishStart({ ok: false, error: "插件在启动过程中被停用。" });
          return;
        }

        // Unexpected crash: host and sibling plugins keep running unaffected
        const stderr = secretStore.redactSecrets(worker.getRecentStderr());
        const detail = stderr
          ? stderr.split(/\r?\n/).filter(Boolean).slice(-2).join(" | ").slice(0, 260)
          : `退出码 ${code ?? "未知"}${signal ? ` (${signal})` : ""}`;
        const errMsg = `插件进程异常退出：${detail}`;

        registry.cardStates.delete(rec.id);
        if (registry.records.has(rec.id)) {
          rec.lastError = errMsg;
          registry.runtimeStatus.set(rec.id, "error");
          registry.saveRegistry();
          this.opts.emitChanged();
        }
        finishStart({ ok: false, error: errMsg });
      });

      worker.send({
        type: "host:init",
        pluginId: rec.id,
        version: rec.manifest.version,
        generation,
        entryPath,
        pluginDir: rec.activeDir,
        hostApiVersion: this.opts.hostApiVersion,
        permissions: [...rec.manifest.permissions],
      });
    });
  }

  async stopWorker(pluginId: string, reason: string, broadcastAfter = true): Promise<void> {
    const session = this.sessions.get(pluginId);
    // Synchronously revoke commit eligibility BEFORE shutdown IPC
    if (session) {
      session.stopping = true;
      this.sessions.delete(pluginId);
      for (const [, waiter] of session.pendingInvokes) {
        clearTimeout(waiter.timer);
        waiter.reject(new Error("插件已停用。"));
      }
      session.pendingInvokes.clear();
    }
    this.opts.registry.cardStates.delete(pluginId);

    if (!session) return;

    await new Promise<void>((resolveStop) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(killTimer);
        resolveStop();
      };
      session.shutdownResolve = finish;
      const killTimer = setTimeout(() => {
        session.worker.kill();
        finish();
      }, this.opts.shutdownTimeoutMs);

      session.worker.send({ type: "host:shutdown", reason });
    });

    if (broadcastAfter) {
      this.opts.emitChanged();
    }
  }

  async stopAll(): Promise<void> {
    const ids = Array.from(this.sessions.keys());
    await Promise.all(ids.map((id) => this.stopWorker(id, "host-exit", false)));
  }

  invokeWorker(
    pluginId: string,
    method: "getPanelState" | "saveConfig" | "invokeAction" | "ping",
    payload?: unknown
  ): Promise<unknown> {
    const session = this.sessions.get(pluginId);
    if (!session || session.stopping || !session.ready) {
      return Promise.reject(new Error("插件当前未运行，请先启用插件。"));
    }

    const callId = `call-${randomUUID()}`;
    return new Promise((resolveCall, rejectCall) => {
      const timer = setTimeout(() => {
        session.pendingInvokes.delete(callId);
        rejectCall(new Error("插件响应超时，请稍后重试。"));
      }, this.opts.invokeTimeoutMs);

      session.pendingInvokes.set(callId, {
        resolve: resolveCall,
        reject: rejectCall,
        timer,
      });

      session.worker.send({
        type: "host:invoke",
        callId,
        method,
        payload,
      });
    });
  }
}
