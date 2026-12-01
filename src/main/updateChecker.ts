import type { UpdateCheckResult } from "../shared/types";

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

export async function checkLatestGithubRelease(
  currentVersion: string,
  repo = "MaybeItsAI/BayDesk"
): Promise<UpdateCheckResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);

  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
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
        message: "当前尚未发布正式 Release 版本。",
      };
    }

    if (!res.ok) {
      return {
        ok: false,
        currentVersion,
        message: `检查更新失败（HTTP ${res.status}），请稍后重试。`,
      };
    }

    const payload = (await res.json()) as {
      tag_name?: string;
      html_url?: string;
      published_at?: string;
    };
    const latestVersion = (payload.tag_name ?? "").replace(/^v/i, "").trim();
    if (!latestVersion) {
      return {
        ok: false,
        currentVersion,
        message: "未能读取最新版本号。",
      };
    }

    const hasUpdate = compareSemver(currentVersion, latestVersion) < 0;
    return {
      ok: true,
      currentVersion,
      latestVersion,
      hasUpdate,
      releaseUrl: payload.html_url,
      publishedAt: payload.published_at,
      message: hasUpdate
        ? `发现新版本 v${latestVersion}（当前 v${currentVersion}）`
        : `当前已是最新版本（v${currentVersion}）`,
    };
  } catch (err) {
    return {
      ok: false,
      currentVersion,
      message:
        err instanceof Error && err.name === "AbortError"
          ? "检查更新超时，请检查网络连接。"
          : `检查更新失败：${err instanceof Error ? err.message : String(err)}`,
    };
  } finally {
    clearTimeout(timer);
  }
}
