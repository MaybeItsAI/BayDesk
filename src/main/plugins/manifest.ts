import { isAbsolute, normalize, relative, resolve } from "node:path";
import { isHostApiCompatible, parseSemver } from "../../shared/pluginProtocol.ts";
import {
  ALL_PLUGIN_PERMISSIONS,
  HOST_PLUGIN_API_VERSION,
  type DashboardCardContribution,
  type NoticeSourceContribution,
  type PluginCardSurface,
  type PluginManifest,
  type PluginPermission,
  type PluginTonalKey,
  type PluginWidgetSize,
} from "../../shared/pluginTypes.ts";
import { BUILTIN_PLUGIN_IDS, RESERVED_CARD_IDS } from "./builtinManifests.ts";

const PLUGIN_ID_RE = /^[a-z0-9][a-z0-9._-]{1,63}$/;
const CARD_ID_RE = /^[a-z0-9][a-z0-9._:-]{1,63}$/;
const VALID_SIZES = new Set<PluginWidgetSize>(["sm", "md", "lg", "xl"]);
const VALID_TONALS = new Set<PluginTonalKey>([
  "mist",
  "sage",
  "sand",
  "mauve",
  "clay",
  "primary",
]);
const VALID_SURFACES = new Set<PluginCardSurface>(["grid", "workspace"]);
const VALID_PERMISSIONS = new Set<string>(ALL_PLUGIN_PERMISSIONS);

export interface ManifestValidationOptions {
  /** Whether the manifest comes from an external package rather than host builtins. */
  isExternal: boolean;
  /** Current BayDesk host plugin API version (defaults to HOST_PLUGIN_API_VERSION). */
  hostApiVersion?: string;
  /** Currently installed plugin IDs (for duplicate-install checks). */
  existingPluginIds?: ReadonlySet<string>;
  /** Expected plugin ID when validating an in-place update package. */
  expectedPluginId?: string;
  /** Card IDs already owned by other installed plugins. */
  existingCardOwners?: ReadonlyMap<string, string>;
}

export interface ManifestValidationResult {
  ok: boolean;
  manifest?: PluginManifest;
  error?: string;
}

export function isSafeRelativePackagePath(rawPath: string): boolean {
  if (!rawPath || typeof rawPath !== "string") return false;
  if (rawPath.includes("\0")) return false;
  const trimmed = rawPath.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/") || trimmed.startsWith("\\")) return false;
  if (/^[A-Za-z]:/.test(trimmed)) return false;
  const normalized = normalize(trimmed).replace(/\\/g, "/");
  if (
    normalized === ".." ||
    normalized.startsWith("../") ||
    normalized.includes("/../")
  ) {
    return false;
  }
  return !isAbsolute(trimmed);
}

/**
 * Validates that a relative path stays strictly inside `rootDir` after full path resolution.
 */
export function resolveSafeInsideRoot(rootDir: string, relativeEntry: string): string | null {
  if (!isSafeRelativePackagePath(relativeEntry)) return null;
  const resolvedRoot = resolve(rootDir);
  const resolvedTarget = resolve(resolvedRoot, relativeEntry);
  const rel = relative(resolvedRoot, resolvedTarget);
  if (!rel || rel.startsWith("..") || isAbsolute(rel)) {
    return null;
  }
  return resolvedTarget;
}

function defaultGridBoundsForSize(size: PluginWidgetSize) {
  switch (size) {
    case "sm":
      return { minW: 3, minH: 2, maxW: 6, maxH: 5, defaultW: 4, defaultH: 2 };
    case "md":
      return { minW: 3, minH: 2, maxW: 8, maxH: 6, defaultW: 6, defaultH: 3 };
    case "lg":
      return { minW: 4, minH: 2, maxW: 12, maxH: 8, defaultW: 8, defaultH: 3 };
    case "xl":
      return { minW: 6, minH: 2, maxW: 12, maxH: 8, defaultW: 12, defaultH: 3 };
  }
}

function validateDashboardCard(
  raw: unknown,
  pluginId: string,
  options: ManifestValidationOptions,
  seenInManifest: Set<string>
): { ok: true; card: DashboardCardContribution } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "dashboardCards 中包含格式无效的卡片声明。" };
  }
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === "string" ? obj.id.trim() : "";
  if (!CARD_ID_RE.test(id)) {
    return { ok: false, error: `卡片 ID "${id}" 格式不合法（仅允许小写字母、数字和 . _ - :）。` };
  }
  if (seenInManifest.has(id)) {
    return { ok: false, error: `清单内存在重复的卡片 ID "${id}"。` };
  }
  seenInManifest.add(id);

  if (options.isExternal && RESERVED_CARD_IDS.has(id)) {
    return { ok: false, error: `外部插件不能占用系统保留卡片 ID "${id}"。` };
  }

  const existingOwner = options.existingCardOwners?.get(id);
  if (existingOwner && existingOwner !== pluginId) {
    return {
      ok: false,
      error: `卡片 ID "${id}" 已被插件 "${existingOwner}" 占用。`,
    };
  }

  const title = typeof obj.title === "string" ? obj.title.trim() : "";
  if (!title) {
    return { ok: false, error: `卡片 "${id}" 缺少有效的标题（title）。` };
  }

  const defaultSize =
    typeof obj.defaultSize === "string" && VALID_SIZES.has(obj.defaultSize as PluginWidgetSize)
      ? (obj.defaultSize as PluginWidgetSize)
      : "md";

  const rawAllowed = Array.isArray(obj.allowedSizes) ? obj.allowedSizes : [defaultSize];
  const allowedSizes = Array.from(
    new Set(
      rawAllowed.filter(
        (s): s is PluginWidgetSize =>
          typeof s === "string" && VALID_SIZES.has(s as PluginWidgetSize)
      )
    )
  );
  if (allowedSizes.length === 0) {
    allowedSizes.push(defaultSize);
  }
  if (!allowedSizes.includes(defaultSize)) {
    allowedSizes.unshift(defaultSize);
  }

  const fallbackGrid = defaultGridBoundsForSize(defaultSize);
  let grid = { ...fallbackGrid, multiInstance: false };
  if (obj.grid && typeof obj.grid === "object" && !Array.isArray(obj.grid)) {
    const g = obj.grid as Record<string, unknown>;
    const num = (v: unknown, fb: number, min: number, max: number) =>
      typeof v === "number" && Number.isFinite(v)
        ? Math.max(min, Math.min(max, Math.round(v)))
        : fb;
    const minW = num(g.minW, fallbackGrid.minW, 2, 12);
    const maxW = num(g.maxW, fallbackGrid.maxW, minW, 12);
    const defaultW = num(g.defaultW, fallbackGrid.defaultW, minW, maxW);
    const minH = num(g.minH, fallbackGrid.minH, 2, 12);
    const maxH = num(g.maxH, fallbackGrid.maxH, minH, 14);
    const defaultH = num(g.defaultH, fallbackGrid.defaultH, minH, maxH);
    grid = {
      minW,
      minH,
      maxW,
      maxH,
      defaultW,
      defaultH,
      multiInstance: Boolean(g.multiInstance),
    };
  }

  const surfaces: PluginCardSurface[] = Array.isArray(obj.surfaces)
    ? obj.surfaces.filter(
        (s): s is PluginCardSurface =>
          typeof s === "string" && VALID_SURFACES.has(s as PluginCardSurface)
      )
    : ["grid", "workspace"];

  const tonal =
    typeof obj.tonal === "string" && VALID_TONALS.has(obj.tonal as PluginTonalKey)
      ? (obj.tonal as PluginTonalKey)
      : "mist";

  return {
    ok: true,
    card: {
      id,
      title,
      shortLabel:
        typeof obj.shortLabel === "string" && obj.shortLabel.trim()
          ? obj.shortLabel.trim()
          : title,
      description:
        typeof obj.description === "string" ? obj.description.trim() : "",
      category:
        obj.category === "focus" ||
        obj.category === "kanban" ||
        obj.category === "schedule" ||
        obj.category === "tools" ||
        obj.category === "plugin"
          ? obj.category
          : "plugin",
      tonal,
      accentSwatch:
        typeof obj.accentSwatch === "string" && obj.accentSwatch.trim()
          ? obj.accentSwatch.trim()
          : "#3b7bf8",
      defaultSize,
      allowedSizes,
      grid,
      surfaces: surfaces.length > 0 ? surfaces : ["grid"],
      defaultEnabled: typeof obj.defaultEnabled === "boolean" ? obj.defaultEnabled : false,
      requiredData: Array.isArray(obj.requiredData)
        ? obj.requiredData.filter((d): d is string => typeof d === "string" && d.trim().length > 0)
        : [],
      actions: Array.isArray(obj.actions)
        ? obj.actions.filter((a): a is string => typeof a === "string" && a.trim().length > 0)
        : [],
    },
  };
}

export function validatePluginManifest(
  raw: unknown,
  options: ManifestValidationOptions
): ManifestValidationResult {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "插件清单 manifest.json 必须是合法的 JSON 对象。" };
  }

  const obj = raw as Record<string, unknown>;
  const hostVersion = options.hostApiVersion ?? HOST_PLUGIN_API_VERSION;

  // Reject explicit builtin spoofing attempts in external packages
  if (
    options.isExternal &&
    (obj.source === "builtin" || obj.builtin === true || obj.systemBuiltin === true)
  ) {
    return {
      ok: false,
      error: "外部插件包不能在清单中声明为系统内置插件（内置身份仅由宿主认定）。",
    };
  }

  const id = typeof obj.id === "string" ? obj.id.trim() : "";
  if (!PLUGIN_ID_RE.test(id)) {
    return {
      ok: false,
      error: `插件 ID "${id}" 格式不合法（需 2–64 位小写字母、数字及 . _ -）。`,
    };
  }

  if (options.isExternal) {
    if (BUILTIN_PLUGIN_IDS.has(id) || id.startsWith("baydesk.")) {
      return {
        ok: false,
        error: `插件 ID "${id}" 属于系统内置保留命名空间，外部插件不可占用。`,
      };
    }
    if (options.expectedPluginId && id !== options.expectedPluginId) {
      return {
        ok: false,
        error: `更新包 ID "${id}" 与目标插件 "${options.expectedPluginId}" 不一致。`,
      };
    }
    if (!options.expectedPluginId && options.existingPluginIds?.has(id)) {
      return {
        ok: false,
        error: `插件 "${id}" 已安装，请使用「更新」操作或卸载后再安装。`,
      };
    }
  }

  const name = typeof obj.name === "string" ? obj.name.trim() : "";
  if (!name) {
    return { ok: false, error: "插件清单缺少名称（name）。" };
  }

  const version = typeof obj.version === "string" ? obj.version.trim() : "";
  if (!parseSemver(version)) {
    return { ok: false, error: `插件版本 "${version}" 不是有效的语义化版本号（如 1.0.0）。` };
  }

  const hostApiVersion =
    typeof obj.hostApiVersion === "string" ? obj.hostApiVersion.trim() : "";
  if (!hostApiVersion) {
    return { ok: false, error: "插件清单缺少兼容的宿主 API 版本声明（hostApiVersion）。" };
  }
  if (!isHostApiCompatible(hostApiVersion, hostVersion)) {
    return {
      ok: false,
      error: `插件要求的宿主 API 版本（${hostApiVersion}）与当前 BayDesk（${hostVersion}）不兼容。`,
    };
  }

  const runtime =
    obj.runtime === "worker" || obj.runtime === "renderer" ? obj.runtime : null;
  if (!runtime) {
    return { ok: false, error: '插件清单缺少有效的运行模式（runtime 需为 "worker" 或 "renderer"）。' };
  }
  if (options.isExternal && runtime !== "worker") {
    return {
      ok: false,
      error: '第一版外部插件仅支持独立进程模式（runtime: "worker"）。',
    };
  }

  let main: string | undefined;
  if (runtime === "worker") {
    const rawMain = typeof obj.main === "string" ? obj.main.trim() : "";
    if (!rawMain) {
      return { ok: false, error: "后台插件清单必须指定入口文件（main）。" };
    }
    if (!isSafeRelativePackagePath(rawMain)) {
      return {
        ok: false,
        error: `插件入口路径 "${rawMain}" 不合法，禁止使用绝对路径或上级目录穿越。`,
      };
    }
    main = rawMain.replace(/\\/g, "/");
  }

  if (!Array.isArray(obj.permissions)) {
    return { ok: false, error: "插件清单必须声明权限列表（permissions 数组）。" };
  }
  const permissions: PluginPermission[] = [];
  for (const p of obj.permissions) {
    if (typeof p !== "string" || !VALID_PERMISSIONS.has(p)) {
      return { ok: false, error: `插件请求了宿主不支持的权限："${String(p)}"。` };
    }
    if (!permissions.includes(p as PluginPermission)) {
      permissions.push(p as PluginPermission);
    }
  }

  const contributions: PluginManifest["contributions"] = {};
  if (obj.contributions && typeof obj.contributions === "object" && !Array.isArray(obj.contributions)) {
    const contrib = obj.contributions as Record<string, unknown>;
    if (Array.isArray(contrib.dashboardCards)) {
      const cards: DashboardCardContribution[] = [];
      const seenCards = new Set<string>();
      for (const rawCard of contrib.dashboardCards) {
        const res = validateDashboardCard(rawCard, id, options, seenCards);
        if (!res.ok) return { ok: false, error: res.error };
        cards.push(res.card);
      }
      if (cards.length > 0) contributions.dashboardCards = cards;
    }

    if (Array.isArray(contrib.noticeSources)) {
      const sources: NoticeSourceContribution[] = [];
      for (const rawSource of contrib.noticeSources) {
        if (!rawSource || typeof rawSource !== "object" || Array.isArray(rawSource)) {
          return { ok: false, error: "noticeSources 中包含无效的通知来源声明。" };
        }
        const s = rawSource as Record<string, unknown>;
        const sid = typeof s.id === "string" ? s.id.trim() : "";
        const sname = typeof s.name === "string" ? s.name.trim() : "";
        if (!sid || !sname) {
          return { ok: false, error: "noticeSources 的每条声明必须包含 id 与 name。" };
        }
        sources.push({
          id: sid,
          name: sname,
          ...(typeof s.description === "string" && s.description.trim()
            ? { description: s.description.trim() }
            : {}),
        });
      }
      if (sources.length > 0) contributions.noticeSources = sources;
    }
  }

  return {
    ok: true,
    manifest: {
      id,
      name,
      version,
      description: typeof obj.description === "string" ? obj.description.trim() : "",
      ...(typeof obj.author === "string" && obj.author.trim()
        ? { author: obj.author.trim() }
        : {}),
      hostApiVersion,
      runtime,
      ...(main ? { main } : {}),
      permissions,
      contributions,
    },
  };
}
