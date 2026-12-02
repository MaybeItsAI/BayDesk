import {
  HOST_PLUGIN_API_VERSION,
  type PluginCardViewModel,
  type PluginNoticeSubmission,
  type PluginPermission,
} from "./pluginTypes.ts";

export interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: string;
}

const SEMVER_RE = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;

export function parseSemver(raw: string): ParsedSemver | null {
  const m = raw.trim().match(SEMVER_RE);
  if (!m) return null;
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
    prerelease: m[4] ?? "",
  };
}

export function compareParsedSemver(a: ParsedSemver, b: ParsedSemver): -1 | 0 | 1 {
  if (a.major !== b.major) return a.major > b.major ? 1 : -1;
  if (a.minor !== b.minor) return a.minor > b.minor ? 1 : -1;
  if (a.patch !== b.patch) return a.patch > b.patch ? 1 : -1;
  if (a.prerelease === b.prerelease) return 0;
  if (!a.prerelease) return 1;
  if (!b.prerelease) return -1;
  return a.prerelease > b.prerelease ? 1 : -1;
}

function matchSingleRange(expr: string, host: ParsedSemver): boolean {
  const clean = expr.trim();
  if (!clean) return false;
  if (clean === "*") return true;

  // Wildcard forms like 1.x or 1.0.x
  const wild = clean.match(/^v?(\d+)(?:\.(\d+|x|\*))?(?:\.(x|\*))?$/i);
  if (wild && (clean.includes("x") || clean.includes("*") || wild[2] === undefined)) {
    const reqMajor = Number(wild[1]);
    if (host.major !== reqMajor) return false;
    if (wild[2] && wild[2] !== "x" && wild[2] !== "*") {
      return host.minor === Number(wild[2]);
    }
    return true;
  }

  // Caret range ^X.Y.Z
  if (clean.startsWith("^")) {
    const base = parseSemver(clean.slice(1));
    if (!base) return false;
    if (compareParsedSemver(host, base) < 0) return false;
    if (base.major > 0) return host.major === base.major;
    if (base.minor > 0) return host.major === 0 && host.minor === base.minor;
    return host.major === 0 && host.minor === 0 && host.patch === base.patch;
  }

  // Tilde range ~X.Y.Z
  if (clean.startsWith("~")) {
    const base = parseSemver(clean.slice(1));
    if (!base) return false;
    if (compareParsedSemver(host, base) < 0) return false;
    return host.major === base.major && host.minor === base.minor;
  }

  // Comparator ranges (>=, <=, >, <, =)
  const compMatch = clean.match(/^(>=|<=|>|<|=)\s*(.+)$/);
  if (compMatch) {
    const op = compMatch[1];
    const target = parseSemver(compMatch[2]);
    if (!target) return false;
    const cmp = compareParsedSemver(host, target);
    if (op === ">=") return cmp >= 0;
    if (op === "<=") return cmp <= 0;
    if (op === ">") return cmp > 0;
    if (op === "<") return cmp < 0;
    return cmp === 0;
  }

  // Exact match
  const exact = parseSemver(clean);
  if (!exact) return false;
  return compareParsedSemver(host, exact) === 0;
}

/**
 * Checks whether a plugin's declared `hostApiVersion` semver range is compatible
 * with the current BayDesk host API version. Supports exact, ^, ~, comparators,
 * space-separated AND clauses, and || OR clauses.
 */
export function isHostApiCompatible(
  rangeExpr: string,
  hostVersion = HOST_PLUGIN_API_VERSION
): boolean {
  const host = parseSemver(hostVersion);
  if (!host || typeof rangeExpr !== "string" || !rangeExpr.trim()) return false;

  const orClauses = rangeExpr
    .split("||")
    .map((s) => s.trim())
    .filter(Boolean);
  if (orClauses.length === 0) return false;

  return orClauses.some((clause) => {
    const andParts = clause
      .split(/\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (andParts.length === 0) return false;
    return andParts.every((part) => matchSingleRange(part, host));
  });
}

export type WorkerRpcMethod =
  | "notice.submit"
  | "state.get"
  | "state.set"
  | "secrets.get"
  | "secrets.set"
  | "secrets.delete"
  | "secrets.has"
  | "card.updateState"
  | "ui.updateStatus"
  | "log";

export type HostInvokeMethod =
  | "getPanelState"
  | "saveConfig"
  | "invokeAction"
  | "ping";

export type HostToWorkerMessage =
  | {
      type: "host:init";
      pluginId: string;
      version: string;
      generation: number;
      entryPath: string;
      pluginDir: string;
      hostApiVersion: string;
      permissions: PluginPermission[];
    }
  | {
      type: "host:rpc-response";
      requestId: string;
      ok: boolean;
      result?: unknown;
      error?: string;
      code?: string;
    }
  | {
      type: "host:invoke";
      callId: string;
      method: HostInvokeMethod;
      payload?: unknown;
    }
  | {
      type: "host:shutdown";
      reason: string;
    };

export type WorkerToHostMessage =
  | {
      type: "plugin:ready";
      generation: number;
      summary?: {
        statusDetail?: string | null;
        lastSyncedAt?: string | null;
      };
    }
  | {
      type: "plugin:init-error";
      generation: number;
      error: string;
    }
  | {
      type: "plugin:rpc-request";
      generation: number;
      requestId: string;
      method: WorkerRpcMethod;
      params?: unknown;
    }
  | {
      type: "plugin:invoke-response";
      generation: number;
      callId: string;
      ok: boolean;
      result?: unknown;
      error?: string;
    }
  | {
      type: "plugin:shutdown-ack";
      generation: number;
    };

export interface WorkerPluginHostApi {
  readonly pluginId: string;
  readonly version: string;
  readonly hostApiVersion: string;
  submitNotice: (submission: PluginNoticeSubmission) => Promise<{
    ok: boolean;
    persisted: boolean;
    acceptedCount: number;
    deduplicatedCount: number;
    ignored?: boolean;
    blockedByPrivacy?: boolean;
    candidateIds: string[];
    error?: string;
    code?: string;
  }>;
  getState: <T extends Record<string, unknown> = Record<string, unknown>>() => Promise<T>;
  setState: (patch: Record<string, unknown>) => Promise<{ ok: boolean }>;
  getSecret: (key: string) => Promise<{ value: string | null; storageMode: string }>;
  setSecret: (
    key: string,
    value: string
  ) => Promise<{ ok: boolean; storageMode: string }>;
  deleteSecret: (key: string) => Promise<{ ok: boolean }>;
  hasSecret: (key: string) => Promise<{ present: boolean; storageMode: string }>;
  updateCardState: (cardId: string, viewModel: PluginCardViewModel) => Promise<{ ok: boolean }>;
  updateStatus: (status: {
    statusDetail?: string | null;
    lastSyncedAt?: string | null;
  }) => Promise<{ ok: boolean }>;
  log: (level: "info" | "warn" | "error", message: string) => void;
}
