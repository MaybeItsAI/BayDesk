import type {
  PluginCardViewModel,
  PluginPanelState,
} from "../../../src/shared/pluginTypes.ts";
import type { ImapFolderInfo } from "./imapClient.ts";
import { DEFAULT_FILTER_CONFIG } from "./mailFilter.ts";
import type { FolderSyncCursor } from "./syncEngine.ts";

export interface CampusMailPersistedState {
  email: string;
  imapHost: string;
  imapPort: number;
  connected: boolean;
  selectedFolders: string[];
  availableFolders: ImapFolderInfo[];
  senderKeywords: string[];
  subjectKeywords: string[];
  cloudAiAllowedSources: string[];
  autoSyncMinutes: number;
  lastSyncedAt: string | null;
  lastSyncSummary: string;
  cursors: Record<string, FolderSyncCursor>;
  [key: string]: unknown;
}

export const DEFAULT_FOLDERS: ImapFolderInfo[] = [
  {
    rawName: "INBOX",
    displayName: "收件箱",
    attributes: [],
    isSpamCandidate: false,
  },
  {
    rawName: "&V4NXPpCuTvY-",
    displayName: "垃圾邮件",
    attributes: ["\\Junk"],
    isSpamCandidate: true,
  },
];

export function createDefaultState(): CampusMailPersistedState {
  return {
    email: "",
    imapHost: "imap.exmail.qq.com",
    imapPort: 993,
    connected: false,
    selectedFolders: ["INBOX"],
    availableFolders: DEFAULT_FOLDERS,
    senderKeywords: [...DEFAULT_FILTER_CONFIG.senderKeywords],
    subjectKeywords: [...DEFAULT_FILTER_CONFIG.subjectKeywords],
    cloudAiAllowedSources: [],
    autoSyncMinutes: 15,
    lastSyncedAt: null,
    lastSyncSummary: "",
    cursors: {},
  };
}

export function normalizePersistedState(
  loaded: Partial<CampusMailPersistedState>
): CampusMailPersistedState {
  const defaults = createDefaultState();
  return {
    email: typeof loaded.email === "string" ? loaded.email.trim() : defaults.email,
    imapHost:
      typeof loaded.imapHost === "string" && loaded.imapHost.trim()
        ? loaded.imapHost.trim()
        : defaults.imapHost,
    imapPort:
      typeof loaded.imapPort === "number" && Number.isFinite(loaded.imapPort) && loaded.imapPort > 0
        ? Math.round(loaded.imapPort)
        : defaults.imapPort,
    connected: Boolean(loaded.connected),
    selectedFolders:
      Array.isArray(loaded.selectedFolders) && loaded.selectedFolders.length > 0
        ? loaded.selectedFolders.map(String)
        : defaults.selectedFolders,
    availableFolders:
      Array.isArray(loaded.availableFolders) && loaded.availableFolders.length > 0
        ? loaded.availableFolders
        : defaults.availableFolders,
    senderKeywords: Array.isArray(loaded.senderKeywords)
      ? loaded.senderKeywords.map(String)
      : defaults.senderKeywords,
    subjectKeywords: Array.isArray(loaded.subjectKeywords)
      ? loaded.subjectKeywords.map(String)
      : defaults.subjectKeywords,
    cloudAiAllowedSources: Array.isArray(loaded.cloudAiAllowedSources)
      ? loaded.cloudAiAllowedSources.map(String)
      : defaults.cloudAiAllowedSources,
    autoSyncMinutes:
      typeof loaded.autoSyncMinutes === "number" && loaded.autoSyncMinutes >= 5
        ? loaded.autoSyncMinutes
        : defaults.autoSyncMinutes,
    lastSyncedAt: typeof loaded.lastSyncedAt === "string" ? loaded.lastSyncedAt : null,
    lastSyncSummary: typeof loaded.lastSyncSummary === "string" ? loaded.lastSyncSummary : "",
    cursors:
      loaded.cursors && typeof loaded.cursors === "object" ? { ...loaded.cursors } : {},
  };
}

export function formatSyncTime(iso: string | null): string {
  if (!iso) return "尚未同步";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function buildCampusMailCardViewModel(params: {
  state: CampusMailPersistedState;
  version: string;
  isV2: boolean;
  syncing: boolean;
}): { viewModel: PluginCardViewModel; statusDetail: string } {
  const { state, version, isV2, syncing } = params;
  const statusText = syncing ? "同步中" : state.connected ? "已连接" : "未连接";

  const viewModel: PluginCardViewModel = {
    cardId: "campus-mail-status",
    title: isV2 ? "校园邮箱 v2" : "校园邮箱",
    badge: isV2 ? (state.connected ? "v2 已连接" : "v2 未连接") : statusText,
    badgeTone: state.connected ? "success" : "default",
    metrics: [
      { label: "上次同步", value: formatSyncTime(state.lastSyncedAt) },
      {
        label: isV2 ? "版本" : "文件夹",
        value: isV2 ? `v${version}` : `${state.selectedFolders.length} 个`,
      },
    ],
    actions: state.connected
      ? [
          {
            id: "syncNow",
            label: syncing ? "同步中…" : "立即同步",
            tone: "primary",
            disabled: syncing,
          },
          { id: "__open_config__", label: "设置", tone: "secondary" },
        ]
      : [{ id: "__open_config__", label: "连接邮箱", tone: "primary" }],
    updatedAt: new Date().toISOString(),
  };

  return { viewModel, statusDetail: statusText };
}

export function buildCampusMailPanelState(params: {
  pluginId: string;
  version: string;
  isV2: boolean;
  state: CampusMailPersistedState;
  syncing: boolean;
  secretStorageMode: string;
}): PluginPanelState {
  const { pluginId, version, isV2, state, syncing } = params;
  const folderOptions = state.availableFolders.map((f) => ({
    value: f.rawName,
    label: f.rawName.toUpperCase() === "INBOX" ? "收件箱" : f.displayName,
  }));

  const isErrorSummary =
    state.lastSyncSummary.startsWith("连接失败") || state.lastSyncSummary.startsWith("同步失败");

  return {
    pluginId,
    title: isV2 ? "校园邮箱 v2" : "校园邮箱",
    statusBanner: {
      tone: isErrorSummary ? "error" : state.connected ? "success" : "neutral",
      label: state.connected ? "已连接" : "未连接",
      ...(isErrorSummary ? { detail: state.lastSyncSummary } : {}),
    },
    stats: state.connected
      ? [
          { label: "上次成功同步时间", value: formatSyncTime(state.lastSyncedAt) },
          ...(isV2 ? [{ label: "版本", value: `v${version}` }] : []),
        ]
      : isV2
        ? [{ label: "版本", value: `v${version}` }]
        : [],
    actions: state.connected
      ? [
          {
            id: "syncNow",
            label: syncing ? "同步中…" : "立即同步",
            tone: "primary",
            disabled: syncing,
          },
          {
            id: "importRecent",
            label: "导入近期邮件",
            tone: "secondary",
            disabled: syncing,
          },
          {
            id: "refreshFolders",
            label: "刷新文件夹",
            tone: "secondary",
            disabled: syncing,
          },
          {
            id: "disconnect",
            label: "断开邮箱",
            tone: "danger",
            disabled: syncing,
          },
        ]
      : [
          {
            id: "connect",
            label: "连接邮箱",
            tone: "primary",
            disabled: syncing,
          },
        ],
    fields: [
      {
        key: "email",
        label: "校园邮箱",
        type: "text",
        placeholder: "name@gbu.edu.cn",
      },
      {
        key: "authCode",
        label: "客户端授权码",
        type: "secret",
        placeholder: "输入客户端授权码",
      },
      {
        key: "selectedFolders",
        label: "同步文件夹",
        type: "multiselect",
        options: folderOptions,
      },
      {
        key: "cloudAiAllowedSources",
        label: "允许云端 AI 解析",
        type: "string-list",
        section: "筛选与云端 AI",
        placeholder: "输入发件人或域名后回车，留空仅本地解析",
      },
      {
        key: "senderKeywords",
        label: "发件人筛选",
        type: "string-list",
        section: "筛选与云端 AI",
        placeholder: "输入关键词后回车，如 gbu.edu.cn",
      },
      {
        key: "subjectKeywords",
        label: "主题筛选",
        type: "string-list",
        section: "筛选与云端 AI",
        placeholder: "输入关键词后回车，如 讲座",
      },
    ],
    values: {
      email: state.email,
      selectedFolders: state.selectedFolders,
      senderKeywords: state.senderKeywords,
      subjectKeywords: state.subjectKeywords,
      cloudAiAllowedSources: state.cloudAiAllowedSources,
    },
    secretStatus: {},
  };
}
