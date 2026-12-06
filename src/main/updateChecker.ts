import { createWriteStream, mkdirSync, renameSync, rmSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import type {
  UpdateAssetInfo,
  UpdateCheckResult,
  UpdateDownloadStatus,
} from "../shared/types";

export const DEFAULT_GITHUB_REPO = "MaybeItsAI/BayDesk";
export const DEFAULT_RELEASES_URL = `https://github.com/${DEFAULT_GITHUB_REPO}/releases`;

interface GithubReleaseAssetRaw {
  name?: string;
  browser_download_url?: string;
  size?: number;
}

export interface UpdateCheckOptions {
  platform?: NodeJS.Platform;
  arch?: string;
  isPortable?: boolean;
  fetchFn?: typeof fetch;
}

export function isPortableBuild(): boolean {
  return Boolean(
    process.env.PORTABLE_EXECUTABLE_DIR || process.env.PORTABLE_EXECUTABLE_FILE
  );
}

export function compareSemver(current: string, latest: string): number {
  const parse = (v: string) =>
    v
      .trim()
      .replace(/^v/i, "")
      .split("-")[0]
      .split(".")
      .map((seg) => Number.parseInt(seg, 10) || 0);

  const a = parse(current);
  const b = parse(latest);
  const len = Math.max(a.length, b.length, 3);
  for (let i = 0; i < len; i += 1) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    if (va !== vb) return va > vb ? 1 : -1;
  }
  return 0;
}

export function isTrustedReleaseDownloadUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === "github.com" ||
      host === "objects.githubusercontent.com" ||
      host === "release-assets.githubusercontent.com" ||
      host.endsWith(".githubusercontent.com")
    );
  } catch {
    return false;
  }
}

export function selectReleaseAsset(
  rawAssets: readonly GithubReleaseAssetRaw[],
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch,
  isPortable = false
): { asset: UpdateAssetInfo | null; canAutoInstall: boolean } {
  const assets: UpdateAssetInfo[] = rawAssets
    .filter(
      (a): a is Required<Pick<GithubReleaseAssetRaw, "name" | "browser_download_url">> & {
        size?: number;
      } =>
        typeof a.name === "string" &&
        a.name.trim().length > 0 &&
        typeof a.browser_download_url === "string" &&
        isTrustedReleaseDownloadUrl(a.browser_download_url)
    )
    .map((a) => ({
      name: a.name.trim(),
      downloadUrl: a.browser_download_url.trim(),
      sizeBytes: typeof a.size === "number" && a.size >= 0 ? a.size : 0,
    }));

  const findBy = (pred: (lower: string) => boolean): UpdateAssetInfo | null =>
    assets.find((a) => pred(a.name.toLowerCase())) ?? null;

  if (platform === "win32") {
    if (isPortable) {
      const portable =
        findBy((n) => n.endsWith(".exe") && n.includes("portable")) ??
        findBy((n) => n.endsWith(".exe"));
      return { asset: portable, canAutoInstall: false };
    }
    const nsis =
      findBy((n) => n.endsWith(".exe") && n.includes("nsis")) ??
      findBy((n) => n.endsWith(".exe") && !n.includes("portable")) ??
      findBy((n) => n.endsWith(".exe"));
    return { asset: nsis, canAutoInstall: Boolean(nsis && !nsis.name.toLowerCase().includes("portable")) };
  }

  if (platform === "darwin") {
    const macArch = arch === "arm64" ? "arm64" : "x64";
    const dmg =
      findBy((n) => n.endsWith(".dmg") && n.includes(macArch)) ??
      findBy((n) => n.endsWith(".dmg"));
    return { asset: dmg, canAutoInstall: false };
  }

  const linuxPkg =
    findBy((n) => n.endsWith(".appimage")) ??
    findBy((n) => n.endsWith(".deb"));
  return { asset: linuxPkg, canAutoInstall: false };
}

export async function checkLatestGithubRelease(
  currentVersion: string,
  repo = DEFAULT_GITHUB_REPO,
  options: UpdateCheckOptions = {}
): Promise<UpdateCheckResult> {
  const fetchFn = options.fetchFn ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);

  try {
    const res = await fetchFn(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": `BayDesk/${currentVersion}`,
      },
      signal: controller.signal,
    });

    if (res.status === 404) {
      return {
        ok: true,
        currentVersion,
        hasUpdate: false,
        releaseUrl: `https://github.com/${repo}/releases`,
        message: "当前尚未发布正式 Release 版本。",
      };
    }

    if (!res.ok) {
      return {
        ok: false,
        currentVersion,
        releaseUrl: `https://github.com/${repo}/releases`,
        message: `检查更新失败（HTTP ${res.status}），请稍后重试。`,
      };
    }

    const payload = (await res.json()) as {
      tag_name?: string;
      html_url?: string;
      published_at?: string;
      body?: string;
      assets?: GithubReleaseAssetRaw[];
    };
    const latestVersion = (payload.tag_name ?? "").replace(/^v/i, "").trim();
    if (!latestVersion) {
      return {
        ok: false,
        currentVersion,
        releaseUrl: payload.html_url || `https://github.com/${repo}/releases`,
        message: "未能读取最新版本号。",
      };
    }

    const hasUpdate = compareSemver(currentVersion, latestVersion) < 0;
    const { asset, canAutoInstall } = selectReleaseAsset(
      Array.isArray(payload.assets) ? payload.assets : [],
      options.platform ?? process.platform,
      options.arch ?? process.arch,
      options.isPortable ?? isPortableBuild()
    );

    return {
      ok: true,
      currentVersion,
      latestVersion,
      hasUpdate,
      releaseUrl: payload.html_url || `https://github.com/${repo}/releases`,
      releaseNotes:
        typeof payload.body === "string" && payload.body.trim()
          ? payload.body.trim().slice(0, 1200)
          : undefined,
      publishedAt: payload.published_at,
      asset,
      canAutoInstall,
      message: hasUpdate
        ? `发现新版本 v${latestVersion}（当前 v${currentVersion}）`
        : `当前已是最新版本（v${currentVersion}）`,
    };
  } catch (err) {
    return {
      ok: false,
      currentVersion,
      releaseUrl: `https://github.com/${repo}/releases`,
      message:
        err instanceof Error && err.name === "AbortError"
          ? "检查更新超时，请检查网络连接。"
          : `检查更新失败：${err instanceof Error ? err.message : String(err)}`,
    };
  } finally {
    clearTimeout(timer);
  }
}

function sanitizeInstallerFilename(rawName: string): string {
  const base = basename(rawName).replace(/[^A-Za-z0-9._-]/g, "_");
  if (!base || !/\.(?:exe|dmg|AppImage|deb)$/i.test(base)) {
    throw new Error("不支持的安装包文件格式。");
  }
  return base;
}

export async function downloadReleaseAsset(params: {
  asset: UpdateAssetInfo;
  version: string;
  targetDir: string;
  canAutoInstall: boolean;
  onProgress?: (status: UpdateDownloadStatus) => void;
  signal?: AbortSignal;
  fetchFn?: typeof fetch;
}): Promise<{ filePath: string; fileName: string }> {
  if (!isTrustedReleaseDownloadUrl(params.asset.downloadUrl)) {
    throw new Error("下载地址不在受信任的 GitHub Release 域名范围内。");
  }

  const fileName = sanitizeInstallerFilename(params.asset.name);
  mkdirSync(params.targetDir, { recursive: true });
  const finalPath = join(params.targetDir, fileName);
  const partPath = `${finalPath}.part`;

  const fetchFn = params.fetchFn ?? fetch;
  const res = await fetchFn(params.asset.downloadUrl, {
    headers: {
      "User-Agent": `BayDesk-Updater/${params.version}`,
    },
    redirect: "follow",
    signal: params.signal,
  });

  if (!res.ok || !res.body) {
    throw new Error(`下载安装包失败（HTTP ${res.status}）`);
  }

  const headerLen = Number(res.headers.get("content-length") ?? "0");
  const totalBytes =
    Number.isFinite(headerLen) && headerLen > 0 ? headerLen : params.asset.sizeBytes;

  let receivedBytes = 0;
  let lastEmitMs = 0;
  const writer = createWriteStream(partPath);
  const reader = res.body.getReader();

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        receivedBytes += value.byteLength;
        await new Promise<void>((resolve, reject) => {
          writer.write(Buffer.from(value), (err) => (err ? reject(err) : resolve()));
        });
        const now = Date.now();
        if (now - lastEmitMs >= 120 || (totalBytes > 0 && receivedBytes >= totalBytes)) {
          lastEmitMs = now;
          const percent =
            totalBytes > 0
              ? Math.min(99, Math.round((receivedBytes / totalBytes) * 100))
              : undefined;
          params.onProgress?.({
            phase: "downloading",
            version: params.version,
            fileName,
            receivedBytes,
            totalBytes,
            percent,
            canAutoInstall: params.canAutoInstall,
          });
        }
      }
    }

    await new Promise<void>((resolve, reject) => {
      writer.end((err?: Error | null) => (err ? reject(err) : resolve()));
    });

    if (statSync(partPath).size <= 0) {
      throw new Error("下载的安装包为空，请重试或手动下载。");
    }

    rmSync(finalPath, { force: true });
    renameSync(partPath, finalPath);

    params.onProgress?.({
      phase: "downloaded",
      version: params.version,
      fileName,
      filePath: finalPath,
      receivedBytes,
      totalBytes: totalBytes || receivedBytes,
      percent: 100,
      canAutoInstall: params.canAutoInstall,
    });

    return { filePath: finalPath, fileName };
  } catch (err) {
    writer.destroy();
    try {
      rmSync(partPath, { force: true });
    } catch {
    }
    throw err;
  }
}
