import type {
  PluginNoticeSubmission,
  PluginNoticeSubmitAck,
} from "../../../src/shared/pluginTypes.ts";
import type { MailHeaderSummary, MailTransport } from "./imapClient.ts";
import {
  isSourceAllowedForCloudAi,
  matchesLocalHeaderFilter,
  type LocalHeaderFilterConfig,
} from "./mailFilter.ts";

export interface FolderSyncCursor {
  account: string;
  folder: string;
  uidValidity: number;
  lastUid: number;
  initializedAt: string;
  lastSyncedAt?: string;
}

export interface SyncRunOptions {
  account: string;
  folders: readonly string[];
  mode: "incremental" | "import_recent";
  recentLimit?: number;
  uidValidityReconcileLimit?: number;
  filter: LocalHeaderFilterConfig;
  cursors: Record<string, FolderSyncCursor>;
  perMessageDelayMs?: number;
  signal?: AbortSignal;
  onSaveCursor: (cursorKey: string, cursor: FolderSyncCursor) => Promise<void>;
  onSubmitNotice: (submission: PluginNoticeSubmission) => Promise<PluginNoticeSubmitAck>;
}

export interface SyncRunReport {
  ok: boolean;
  aborted: boolean;
  scannedHeaders: number;
  fetchedBodies: number;
  submittedAccepted: number;
  submittedDeduplicated: number;
  uidValidityResets: number;
  initializedBaselineFolders: string[];
  syncedAt: string;
  error?: string;
}

export function makeCursorKey(account: string, folder: string): string {
  return `${account.trim().toLowerCase()}::${folder}`;
}

export function buildMailSourceId(
  account: string,
  folder: string,
  uidValidity: number,
  uid: number
): string {
  return `imap:${account.trim().toLowerCase()}:${folder}:${uidValidity}:${uid}`;
}

function buildContentFingerprint(account: string, header: MailHeaderSummary): string | undefined {
  const mid = header.messageId.trim();
  if (mid) {
    return `${account.trim().toLowerCase()}::mid::${mid.toLowerCase()}`;
  }
  if (header.subject && header.date) {
    return `${account.trim().toLowerCase()}::hdr::${header.from.toLowerCase()}::${header.subject.toLowerCase()}::${header.date}`;
  }
  return undefined;
}

function parseSentDateYmd(rawDate: string): string | undefined {
  const trimmed = (rawDate || "").trim();
  if (!trimmed) return undefined;
  const iso = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const ts = Date.parse(trimmed);
  if (Number.isNaN(ts)) return undefined;
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export async function runMailSync(
  transport: MailTransport,
  options: SyncRunOptions
): Promise<SyncRunReport> {
  const recentLimit = options.recentLimit ?? 20;
  const reconcileLimit = options.uidValidityReconcileLimit ?? 30;
  const report: SyncRunReport = {
    ok: true,
    aborted: false,
    scannedHeaders: 0,
    fetchedBodies: 0,
    submittedAccepted: 0,
    submittedDeduplicated: 0,
    uidValidityResets: 0,
    initializedBaselineFolders: [],
    syncedAt: new Date().toISOString(),
  };

  for (const folder of options.folders) {
    if (options.signal?.aborted) {
      report.aborted = true;
      break;
    }

    const examine = await transport.examine(folder);
    const cursorKey = makeCursorKey(options.account, folder);
    let cursor = options.cursors[cursorKey];

    if (!cursor && options.mode === "incremental") {
      const baselineUid = Math.max(0, examine.uidNext - 1);
      cursor = {
        account: options.account,
        folder,
        uidValidity: examine.uidValidity,
        lastUid: baselineUid,
        initializedAt: new Date().toISOString(),
        lastSyncedAt: new Date().toISOString(),
      };
      await options.onSaveCursor(cursorKey, cursor);
      report.initializedBaselineFolders.push(folder);
      continue;
    }

    let targetUids: number[] = [];
    let isReconcilingUidValidity = false;

    if (options.mode === "import_recent") {
      targetUids = await transport.searchRecentUids(recentLimit);
    } else if (cursor && cursor.uidValidity !== examine.uidValidity) {
      isReconcilingUidValidity = true;
      report.uidValidityResets += 1;
      targetUids = await transport.searchRecentUids(reconcileLimit);
      cursor = {
        ...cursor,
        uidValidity: examine.uidValidity,
        lastUid: 0,
      };
    } else if (cursor) {
      targetUids = await transport.searchUidsAfter(cursor.lastUid);
    }

    if (targetUids.length === 0) {
      const updated: FolderSyncCursor = cursor
        ? {
            ...cursor,
            uidValidity: examine.uidValidity,
            lastSyncedAt: new Date().toISOString(),
          }
        : {
            account: options.account,
            folder,
            uidValidity: examine.uidValidity,
            lastUid: Math.max(0, examine.uidNext - 1),
            initializedAt: new Date().toISOString(),
            lastSyncedAt: new Date().toISOString(),
          };
      await options.onSaveCursor(cursorKey, updated);
      continue;
    }

    const headers = await transport.fetchHeadersPeek(targetUids);
    report.scannedHeaders += headers.length;

    for (const hdr of headers) {
      if (options.signal?.aborted) {
        report.aborted = true;
        break;
      }

      if (options.perMessageDelayMs && options.perMessageDelayMs > 0) {
        await sleepAbortable(options.perMessageDelayMs, options.signal);
        if (options.signal?.aborted) {
          report.aborted = true;
          break;
        }
      }

      const filterRes = matchesLocalHeaderFilter(hdr, options.filter);
      if (filterRes.matched) {
        const bodyText = await transport.fetchBodyPeek(hdr.uid);
        report.fetchedBodies += 1;

        if (options.signal?.aborted) {
          report.aborted = true;
          break;
        }

        const allowCloudAi = isSourceAllowedForCloudAi(
          hdr.from,
          folder,
          options.filter.cloudAiAllowedSources
        );

        const rawText = [
          `主题：${hdr.subject}`,
          hdr.from ? `发件人：${hdr.from}` : "",
          bodyText,
        ]
          .filter(Boolean)
          .join("\n");

        const ack = await options.onSubmitNotice({
          sourceId: buildMailSourceId(options.account, folder, examine.uidValidity, hdr.uid),
          sourceLabel: `校园邮箱 · ${hdr.from || folder}`,
          sentAt: parseSentDateYmd(hdr.date),
          contentFingerprint: buildContentFingerprint(options.account, hdr),
          rawText,
          allowCloudAi,
        });

        if (!ack.ok || !ack.persisted) {
          if (ack.code === "INSTANCE_REVOKED") {
            report.aborted = true;
            return report;
          }
          if (!ack.blockedByPrivacy) {
            report.ok = false;
            report.error = ack.error || "宿主未能持久化候选通知，已暂停推进游标。";
            return report;
          }
        } else {
          report.submittedAccepted += ack.acceptedCount;
          report.submittedDeduplicated += ack.deduplicatedCount;
        }
      }

      if (options.mode === "incremental" || isReconcilingUidValidity) {
        const nextLastUid = Math.max(cursor?.lastUid ?? 0, hdr.uid);
        cursor = {
          account: options.account,
          folder,
          uidValidity: examine.uidValidity,
          lastUid: nextLastUid,
          initializedAt: cursor?.initializedAt ?? new Date().toISOString(),
          lastSyncedAt: new Date().toISOString(),
        };
        await options.onSaveCursor(cursorKey, cursor);
      } else if (!cursor) {
        const nextLastUid = Math.max(examine.uidNext - 1, hdr.uid);
        cursor = {
          account: options.account,
          folder,
          uidValidity: examine.uidValidity,
          lastUid: nextLastUid,
          initializedAt: new Date().toISOString(),
          lastSyncedAt: new Date().toISOString(),
        };
        await options.onSaveCursor(cursorKey, cursor);
      }
    }

    if (report.aborted) break;
  }

  report.syncedAt = new Date().toISOString();
  return report;
}
