import type { WorkerToHostMessage } from "../../shared/pluginProtocol.ts";
import type {
  PluginCardViewModel,
  PluginNoticeSubmission,
} from "../../shared/pluginTypes.ts";
import { ingestPluginNoticeSubmission } from "../noticeProcessor.ts";
import type { BayDeskStore } from "../store.ts";
import type { PluginRegistryStore } from "./pluginRegistry.ts";
import type { PluginSecretStore } from "./secretStore.ts";
import type { PluginWorkerProcess } from "./workerHost.ts";

export interface WorkerRpcContext {
  pluginId: string;
  generation: number;
  worker: PluginWorkerProcess;
  registry: PluginRegistryStore;
  secretStore: PluginSecretStore;
  store: BayDeskStore;
  isSessionEligible: (pluginId: string, generation: number) => boolean;
  emitChanged: () => void;
  onLog?: (entry: { pluginId: string; level: string; message: string }) => void;
}

/**
 * Dispatches scoped worker-to-host RPC calls with strict generation-token commit gating,
 * per-plugin manifest permission enforcement, and secret redaction.
 */
export async function handleWorkerRpcRequest(
  ctx: WorkerRpcContext,
  msg: Extract<WorkerToHostMessage, { type: "plugin:rpc-request" }>
): Promise<void> {
  const { pluginId, generation, worker, registry, secretStore, store } = ctx;
  const reply = (ok: boolean, result?: unknown, error?: string, code?: string) => {
    worker.send({
      type: "host:rpc-response",
      requestId: msg.requestId,
      ok,
      ...(result !== undefined ? { result } : {}),
      ...(error ? { error } : {}),
      ...(code ? { code } : {}),
    });
  };

  if (!ctx.isSessionEligible(pluginId, msg.generation) || msg.generation !== generation) {
    reply(false, undefined, "插件实例已停用，拒绝写入数据。", "INSTANCE_REVOKED");
    return;
  }

  try {
    switch (msg.method) {
      case "log": {
        const p = (msg.params ?? {}) as { level?: string; message?: string };
        ctx.onLog?.({
          pluginId,
          level: p.level || "info",
          message: secretStore.redactSecrets(String(p.message ?? "")),
        });
        reply(true, { ok: true });
        return;
      }

      case "state.get": {
        if (!registry.hasPermission(pluginId, "storage:state")) {
          reply(false, undefined, "缺少 storage:state 权限。", "PERMISSION_DENIED");
          return;
        }
        reply(true, registry.readPluginState(pluginId));
        return;
      }

      case "state.set": {
        if (!registry.hasPermission(pluginId, "storage:state")) {
          reply(false, undefined, "缺少 storage:state 权限。", "PERMISSION_DENIED");
          return;
        }
        if (!ctx.isSessionEligible(pluginId, generation)) {
          reply(false, undefined, "插件实例已停用，拒绝写入状态。", "INSTANCE_REVOKED");
          return;
        }
        const patch =
          msg.params && typeof msg.params === "object" && !Array.isArray(msg.params)
            ? (msg.params as Record<string, unknown>)
            : {};
        registry.writePluginState(pluginId, patch);
        reply(true, { ok: true });
        return;
      }

      case "secrets.get": {
        if (!registry.hasPermission(pluginId, "secrets:credential")) {
          reply(false, undefined, "缺少 secrets:credential 权限。", "PERMISSION_DENIED");
          return;
        }
        const { key } = (msg.params ?? {}) as { key?: string };
        reply(true, secretStore.getSecret(pluginId, String(key ?? "")));
        return;
      }

      case "secrets.set": {
        if (!registry.hasPermission(pluginId, "secrets:credential")) {
          reply(false, undefined, "缺少 secrets:credential 权限。", "PERMISSION_DENIED");
          return;
        }
        const { key, value } = (msg.params ?? {}) as { key?: string; value?: string };
        const res = secretStore.setSecret(pluginId, String(key ?? ""), String(value ?? ""));
        reply(true, { ok: true, storageMode: res.storageMode });
        return;
      }

      case "secrets.delete": {
        if (!registry.hasPermission(pluginId, "secrets:credential")) {
          reply(false, undefined, "缺少 secrets:credential 权限。", "PERMISSION_DENIED");
          return;
        }
        const { key } = (msg.params ?? {}) as { key?: string };
        secretStore.deleteSecret(pluginId, String(key ?? ""));
        reply(true, { ok: true });
        return;
      }

      case "secrets.has": {
        if (!registry.hasPermission(pluginId, "secrets:credential")) {
          reply(false, undefined, "缺少 secrets:credential 权限。", "PERMISSION_DENIED");
          return;
        }
        const { key } = (msg.params ?? {}) as { key?: string };
        reply(true, secretStore.hasSecret(pluginId, String(key ?? "")));
        return;
      }

      case "card.updateState": {
        const rec = registry.records.get(pluginId);
        const { cardId, viewModel } = (msg.params ?? {}) as {
          cardId?: string;
          viewModel?: PluginCardViewModel;
        };
        const declared = rec?.manifest.contributions?.dashboardCards?.some((c) => c.id === cardId);
        if (!declared || !cardId || !viewModel) {
          reply(false, undefined, `卡片 "${String(cardId)}" 未在插件清单中声明。`, "UNDECLARED_CARD");
          return;
        }
        if (!ctx.isSessionEligible(pluginId, generation)) {
          reply(false, undefined, "插件实例已停用。", "INSTANCE_REVOKED");
          return;
        }
        const current = registry.cardStates.get(pluginId) ?? {};
        current[cardId] = { ...viewModel, cardId };
        registry.cardStates.set(pluginId, current);
        ctx.emitChanged();
        reply(true, { ok: true });
        return;
      }

      case "ui.updateStatus": {
        if (!ctx.isSessionEligible(pluginId, generation)) {
          reply(false, undefined, "插件实例已停用。", "INSTANCE_REVOKED");
          return;
        }
        const rec = registry.records.get(pluginId);
        if (rec) {
          const p = (msg.params ?? {}) as {
            statusDetail?: string | null;
            lastSyncedAt?: string | null;
          };
          if (p.statusDetail !== undefined) {
            rec.statusDetail = p.statusDetail ? secretStore.redactSecrets(p.statusDetail) : null;
          }
          if (p.lastSyncedAt !== undefined) {
            rec.lastSyncedAt = p.lastSyncedAt;
          }
          registry.saveRegistry();
          ctx.emitChanged();
        }
        reply(true, { ok: true });
        return;
      }

      case "notice.submit": {
        if (!registry.hasPermission(pluginId, "notice:submit")) {
          reply(false, undefined, "缺少 notice:submit 权限。", "PERMISSION_DENIED");
          return;
        }
        const rawSubmission = (msg.params ?? {}) as PluginNoticeSubmission;
        const allowCloudAi =
          Boolean(rawSubmission.allowCloudAi) &&
          registry.hasPermission(pluginId, "ai:notice-parse");
        const ack = await ingestPluginNoticeSubmission({
          store,
          pluginId,
          submission: { ...rawSubmission, allowCloudAi },
          isStillEligible: () => ctx.isSessionEligible(pluginId, generation),
          onPersisted: () => ctx.emitChanged(),
        });
        reply(ack.ok, ack, ack.error, ack.code);
        return;
      }

      default:
        reply(false, undefined, `不支持的宿主 RPC 方法：${String(msg.method)}`, "UNKNOWN_METHOD");
    }
  } catch (err) {
    const safeErr = secretStore.redactSecrets(err instanceof Error ? err.message : String(err));
    reply(false, undefined, safeErr, "INTERNAL_ERROR");
  }
}
