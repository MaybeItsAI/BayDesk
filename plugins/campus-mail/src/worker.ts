import type { WorkerPluginHostApi } from "../../../src/shared/pluginProtocol.ts";
import type { PluginPanelState } from "../../../src/shared/pluginTypes.ts";
import { ReadOnlyImapClient, type MailTransport } from "./imapClient.ts";
import { DEFAULT_FILTER_CONFIG } from "./mailFilter.ts";
import {
  buildCampusMailCardViewModel,
  buildCampusMailPanelState,
  DEFAULT_FOLDERS,
  normalizePersistedState,
  type CampusMailPersistedState,
} from "./panelBuilder.ts";
import { makeCursorKey, runMailSync } from "./syncEngine.ts";

export async function activate(hostApi: WorkerPluginHostApi) {
  const isV2 = hostApi.version.startsWith("2.");
  const loaded = await hostApi.getState<Partial<CampusMailPersistedState>>();
  const state: CampusMailPersistedState = normalizePersistedState(loaded);

  let activeAbort: AbortController | null = null;
  let activeTransport: MailTransport | null = null;
  let syncTimer: ReturnType<typeof setInterval> | null = null;
  let syncing = false;
  let deactivated = false;

  async function persistState(): Promise<void> {
    if (deactivated) return;
    await hostApi.setState(state);
  }

  async function pushCardAndStatus(): Promise<void> {
    if (deactivated) return;
    const { viewModel, statusDetail } = buildCampusMailCardViewModel({
      state,
      version: hostApi.version,
      isV2,
      syncing,
    });
    await hostApi.updateCardState("campus-mail-status", viewModel).catch(() => {
      // 插件正在停用时忽略界面状态更新失败
    });
    await hostApi
      .updateStatus({ statusDetail, lastSyncedAt: state.lastSyncedAt })
      .catch(() => {
        // 插件正在停用时忽略状态栏更新失败
      });
  }

  async function createTransport(): Promise<MailTransport> {
    const email = state.email.trim();
    if (!email) {
      throw new Error("请先填写完整的校园邮箱地址。");
    }
    const secret = await hostApi.getSecret("authCode");
    if (!secret.value) {
      throw new Error("请先在本机输入腾讯企业邮客户端授权码。");
    }
    return new ReadOnlyImapClient({
      host: state.imapHost.trim() || "imap.exmail.qq.com",
      port: Number(state.imapPort) || 993,
      username: email,
      password: secret.value,
      useTls: true,
      rejectUnauthorized: true,
    });
  }

  async function executeSync(
    syncMode: "incremental" | "import_recent"
  ): Promise<{ ok: boolean; message?: string; error?: string }> {
    if (deactivated) return { ok: false, error: "插件已停用。" };
    if (syncing) return { ok: false, error: "当前已有同步任务正在进行。" };
    if (!state.connected) return { ok: false, error: "请先点击「连接邮箱」。" };

    syncing = true;
    activeAbort = new AbortController();
    await pushCardAndStatus();

    let transport: MailTransport | null = null;
    try {
      transport = await createTransport();
      activeTransport = transport;
      await transport.connect();

      const report = await runMailSync(transport, {
        account: state.email.trim(),
        folders: state.selectedFolders,
        mode: syncMode,
        recentLimit: 20,
        uidValidityReconcileLimit: 30,
        filter: {
          senderKeywords: state.senderKeywords,
          subjectKeywords: state.subjectKeywords,
          excludeSubjectKeywords: DEFAULT_FILTER_CONFIG.excludeSubjectKeywords,
          cloudAiAllowedSources: state.cloudAiAllowedSources,
        },
        cursors: state.cursors,
        signal: activeAbort.signal,
        onSaveCursor: async (cursorKey, cursor) => {
          if (deactivated || activeAbort?.signal.aborted) return;
          state.cursors[cursorKey] = cursor;
          await persistState();
        },
        onSubmitNotice: (submission) => hostApi.submitNotice(submission),
      });

      if (report.aborted) {
        return { ok: false, error: "同步已被中断。" };
      }
      if (!report.ok) {
        state.lastSyncSummary = report.error || "同步未完成";
        await persistState();
        return { ok: false, error: report.error };
      }

      state.lastSyncedAt = report.syncedAt;
      state.lastSyncSummary =
        report.submittedAccepted > 0
          ? `新增 ${report.submittedAccepted} 条候选（扫描 ${report.scannedHeaders} 封头，拉取 ${report.fetchedBodies} 封正文）`
          : report.initializedBaselineFolders.length > 0
            ? "已完成首次基线初始化，后续将仅同步新邮件"
            : `同步完成，无新增候选（已扫描 ${report.scannedHeaders} 封邮件头）`;

      await persistState();
      return { ok: true, message: state.lastSyncSummary };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      state.lastSyncSummary = `同步失败：${msg}`;
      await persistState();
      return { ok: false, error: msg };
    } finally {
      syncing = false;
      activeAbort = null;
      if (transport) {
        await transport.disconnect().catch(() => {
          // 断开清理阶段忽略底层连接关闭异常
        });
      }
      activeTransport = null;
      await pushCardAndStatus();
    }
  }

  function resetBackgroundTimer(): void {
    if (syncTimer) {
      clearInterval(syncTimer);
      syncTimer = null;
    }
    if (deactivated || !state.connected) return;
    const mins = Math.max(5, Number(state.autoSyncMinutes) || 15);
    syncTimer = setInterval(() => {
      if (!deactivated && state.connected && !syncing) {
        void executeSync("incremental");
      }
    }, mins * 60_000);
  }

  resetBackgroundTimer();
  await pushCardAndStatus();

  return {
    async getPanelState(): Promise<PluginPanelState> {
      const secretInfo = await hostApi.hasSecret("authCode");
      return buildCampusMailPanelState({
        pluginId: hostApi.pluginId,
        version: hostApi.version,
        isV2,
        state,
        syncing,
        secretStorageMode: secretInfo.storageMode,
      });
    },

    async saveConfig(patch: Record<string, unknown>) {
      if (typeof patch.email === "string") state.email = patch.email.trim();
      if (typeof patch.imapHost === "string" && patch.imapHost.trim()) {
        state.imapHost = patch.imapHost.trim();
      }
      if (
        typeof patch.imapPort === "number" &&
        Number.isFinite(patch.imapPort) &&
        patch.imapPort > 0
      ) {
        state.imapPort = Math.round(patch.imapPort);
      }
      if (Array.isArray(patch.selectedFolders)) {
        const clean = patch.selectedFolders.map((s) => String(s).trim()).filter(Boolean);
        state.selectedFolders = clean.length > 0 ? clean : ["INBOX"];
      }
      if (Array.isArray(patch.senderKeywords)) {
        state.senderKeywords = patch.senderKeywords.map((s) => String(s).trim()).filter(Boolean);
      }
      if (Array.isArray(patch.subjectKeywords)) {
        state.subjectKeywords = patch.subjectKeywords
          .map((s) => String(s).trim())
          .filter(Boolean);
      }
      if (Array.isArray(patch.cloudAiAllowedSources)) {
        state.cloudAiAllowedSources = patch.cloudAiAllowedSources
          .map((s) => String(s).trim())
          .filter(Boolean);
      }
      await persistState();
      await pushCardAndStatus();
      return { ok: true, message: "已保存校园邮箱配置" };
    },

    async invokeAction(action: string) {
      if (action === "secretCleared") {
        state.connected = false;
        state.lastSyncSummary = "授权码已清除，连接已断开";
        resetBackgroundTimer();
        await persistState();
        await pushCardAndStatus();
        return { ok: true };
      }

      if (action === "connect") {
        let transport: MailTransport | null = null;
        try {
          transport = await createTransport();
          await transport.connect();
          const folders = await transport.listFolders();
          if (folders.length > 0) state.availableFolders = folders;

          const account = state.email.trim();
          for (const folder of state.selectedFolders) {
            const key = makeCursorKey(account, folder);
            if (!state.cursors[key]) {
              const ex = await transport.examine(folder);
              state.cursors[key] = {
                account,
                folder,
                uidValidity: ex.uidValidity,
                lastUid: Math.max(0, ex.uidNext - 1),
                initializedAt: new Date().toISOString(),
              };
            }
          }
          state.connected = true;
          state.lastSyncSummary = "已连接邮箱（默认从新邮件开始）";
          await persistState();
          resetBackgroundTimer();
          await pushCardAndStatus();
          return { ok: true, message: "连接邮箱成功（只读模式，默认从新邮件开始）" };
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          state.connected = false;
          state.lastSyncSummary = `连接失败：${msg}`;
          await persistState();
          await pushCardAndStatus();
          return { ok: false, error: msg };
        } finally {
          if (transport) {
            await transport.disconnect().catch(() => {
              // 忽略连接探测结束后的断开异常
            });
          }
        }
      }

      if (action === "refreshFolders") {
        let transport: MailTransport | null = null;
        try {
          transport = await createTransport();
          await transport.connect();
          const folders = await transport.listFolders();
          state.availableFolders = folders.length > 0 ? folders : DEFAULT_FOLDERS;
          await persistState();
          return { ok: true, message: `已读取 ${state.availableFolders.length} 个邮箱文件夹` };
        } catch (err) {
          return { ok: false, error: err instanceof Error ? err.message : String(err) };
        } finally {
          if (transport) {
            await transport.disconnect().catch(() => {
              // 忽略文件夹探测结束后的断开异常
            });
          }
        }
      }

      if (action === "syncNow") return executeSync("incremental");
      if (action === "importRecent") return executeSync("import_recent");

      if (action === "disconnect") {
        activeAbort?.abort();
        if (activeTransport) {
          await activeTransport.disconnect().catch(() => {
            // 主动断开时忽略底层连接重置
          });
        }
        state.connected = false;
        state.lastSyncSummary = "已断开邮箱连接";
        resetBackgroundTimer();
        await persistState();
        await pushCardAndStatus();
        return { ok: true, message: "已断开邮箱连接" };
      }

      return { ok: false, error: `未知操作：${action}` };
    },

    async deactivate(): Promise<void> {
      deactivated = true;
      if (syncTimer) {
        clearInterval(syncTimer);
        syncTimer = null;
      }
      if (activeAbort) {
        activeAbort.abort();
        activeAbort = null;
      }
      if (activeTransport) {
        await activeTransport.disconnect().catch(() => {
          // 停用退出时忽略底层连接关闭错误
        });
        activeTransport = null;
      }
    },
  };
}
