import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import AdmZip from "adm-zip";
import { rolldown } from "rolldown";

function createBdpkg(outputFile, files) {
  const zip = new AdmZip();
  for (const [entryName, content] of Object.entries(files)) {
    zip.addFile(
      entryName,
      Buffer.isBuffer(content) ? content : Buffer.from(content, "utf-8")
    );
  }
  zip.writeZip(outputFile);
}

async function bundleCampusMailWorker(rootDir, outFile) {
  const build = await rolldown({
    input: join(rootDir, "plugins", "campus-mail", "src", "worker.ts"),
    platform: "node",
    external: [],
  });
  await build.write({
    file: outFile,
    format: "cjs",
    exports: "named",
  });
  await build.close();
}

/**
 * Bundles standalone BayDesk plugin packages (.bdpkg) into `outDir`.
 * Reusable from both CLI (`npm run plugin:pack[:demo]`) and self-contained tests.
 */
export async function packPlugins(options = {}) {
  const rootDir = resolve(options.rootDir ?? process.cwd());
  const outDir = resolve(options.outDir ?? join(rootDir, "dist", "plugins"));
  const includeDemo = Boolean(options.includeDemo);
  const quiet = Boolean(options.quiet);

  mkdirSync(outDir, { recursive: true });
  const tmpDir = mkdtempSync(join(tmpdir(), "baydesk-plugin-pack-"));

  try {
    const workerBundlePath = join(tmpDir, "campus-mail-worker.cjs");
    await bundleCampusMailWorker(rootDir, workerBundlePath);
    const workerBundle = readFileSync(workerBundlePath);

    const v1Manifest = JSON.parse(
      readFileSync(join(rootDir, "plugins", "campus-mail", "manifest.json"), "utf-8")
    );

    const v1Out = join(outDir, `baydesk-plugin-campus-mail-${v1Manifest.version}.bdpkg`);
    createBdpkg(v1Out, {
      "manifest.json": JSON.stringify(v1Manifest, null, 2),
      "worker.cjs": workerBundle,
    });
    if (!quiet) console.log(`[plugin:pack] Built ${v1Out}`);

    const outputs = { v1Pkg: v1Out, v2Pkg: null, brokenPkg: null, lecturesPkg: null };

    if (includeDemo) {
      const v2Manifest = {
        ...v1Manifest,
        version: "2.0.0",
        description:
          "v2 增强版：支持运行中热升级状态展示，只读接入腾讯企业邮（imap.exmail.qq.com:993）并推送待确认日程候选。",
        contributions: {
          ...v1Manifest.contributions,
          dashboardCards: (v1Manifest.contributions?.dashboardCards ?? []).map((c) => ({
            ...c,
            title: "校园邮箱 v2",
            shortLabel: "校园邮箱 v2",
          })),
        },
      };
      const v2Out = join(outDir, "baydesk-plugin-campus-mail-2.0.0.bdpkg");
      createBdpkg(v2Out, {
        "manifest.json": JSON.stringify(v2Manifest, null, 2),
        "worker.cjs": workerBundle,
      });
      if (!quiet) console.log(`[plugin:pack] Built ${v2Out}`);
      outputs.v2Pkg = v2Out;

      const v2BrokenManifest = {
        ...v2Manifest,
        version: "2.0.1",
        description: "故障演示包：模拟新版本启动失败以验证 BayDesk 自动恢复上一可用版本。",
      };
      const brokenWorker = `"use strict";
exports.activate = async function () {
  throw new Error("模拟 v2.0.1 启动失败：初始化异常（用于验证自动回滚）");
};
`;
      const v2BrokenOut = join(outDir, "baydesk-plugin-campus-mail-2.0.1-broken.bdpkg");
      createBdpkg(v2BrokenOut, {
        "manifest.json": JSON.stringify(v2BrokenManifest, null, 2),
        "worker.cjs": brokenWorker,
      });
      if (!quiet) console.log(`[plugin:pack] Built ${v2BrokenOut}`);
      outputs.brokenPkg = v2BrokenOut;

      const lecturesDir = join(rootDir, "plugins", "examples", "college-lectures");
      const lecturesManifest = JSON.parse(
        readFileSync(join(lecturesDir, "manifest.json"), "utf-8")
      );
      const lecturesWorker = readFileSync(join(lecturesDir, "worker.cjs"));
      const lecturesOut = join(
        outDir,
        `baydesk-plugin-college-lectures-${lecturesManifest.version}.bdpkg`
      );
      createBdpkg(lecturesOut, {
        "manifest.json": JSON.stringify(lecturesManifest, null, 2),
        "worker.cjs": lecturesWorker,
      });
      if (!quiet) console.log(`[plugin:pack] Built ${lecturesOut}`);
      outputs.lecturesPkg = lecturesOut;
    }

    return outputs;
  } finally {
    rmSync(tmpDir, { recursive: true, force: true, maxRetries: 4, retryDelay: 40 });
  }
}

const isDirectCli =
  Boolean(process.argv[1]) && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectCli) {
  const outIdx = process.argv.indexOf("--out-dir");
  const outDir = outIdx >= 0 ? process.argv[outIdx + 1] : undefined;
  packPlugins({
    includeDemo: process.argv.includes("--demo"),
    ...(outDir ? { outDir } : {}),
  }).catch((err) => {
    console.error("[plugin:pack] Failed:", err);
    process.exit(1);
  });
}
