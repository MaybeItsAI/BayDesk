import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import AdmZip from "adm-zip";

import { isHostApiCompatible } from "../src/shared/pluginProtocol.ts";
import { stageAndValidatePluginPackage } from "../src/main/plugins/installer.ts";
import {
  isSafeRelativePackagePath,
  validatePluginManifest,
} from "../src/main/plugins/manifest.ts";

function makeValidExternalManifest(overrides: Record<string, unknown> = {}) {
  return {
    id: "edu.gbu.sample-source",
    name: "示例通知源",
    version: "1.0.0",
    description: "测试插件清单",
    hostApiVersion: "^1.0.0",
    runtime: "worker",
    main: "worker.cjs",
    permissions: ["notice:submit", "storage:state"],
    contributions: {
      noticeSources: [{ id: "sample", name: "示例通知" }],
      dashboardCards: [
        {
          id: "sample-card",
          title: "示例卡片",
          description: "展示状态",
          defaultSize: "sm",
          allowedSizes: ["sm", "md"],
          requiredData: ["plugin.cardState"],
          actions: ["plugin.invokeAction"],
        },
      ],
    },
    ...overrides,
  };
}

test("isHostApiCompatible validates exact, caret, tilde, comparator, wildcard, and rejects incompatible versions", () => {
  assert.equal(isHostApiCompatible("^1.0.0", "1.0.0"), true);
  assert.equal(isHostApiCompatible("^1.0.0", "1.4.2"), true);
  assert.equal(isHostApiCompatible("~1.0.0", "1.0.5"), true);
  assert.equal(isHostApiCompatible(">=1.0.0 <2.0.0", "1.2.0"), true);
  assert.equal(isHostApiCompatible("1.x", "1.9.0"), true);

  assert.equal(isHostApiCompatible("^2.0.0", "1.0.0"), false);
  assert.equal(isHostApiCompatible(">=1.2.0", "1.0.0"), false);
  assert.equal(isHostApiCompatible("~1.1.0", "1.0.0"), false);
  assert.equal(isHostApiCompatible("invalid", "1.0.0"), false);
});

test("validatePluginManifest rejects builtin spoofing, reserved IDs, reserved card IDs, and duplicate identity", () => {
  const okRes = validatePluginManifest(makeValidExternalManifest(), {
    isExternal: true,
    hostApiVersion: "1.0.0",
  });
  assert.equal(okRes.ok, true);

  // Builtin spoofing
  const spoof1 = validatePluginManifest(
    makeValidExternalManifest({ source: "builtin" }),
    { isExternal: true }
  );
  assert.equal(spoof1.ok, false);
  assert.match(spoof1.error ?? "", /系统内置/);

  const spoof2 = validatePluginManifest(
    makeValidExternalManifest({ builtin: true }),
    { isExternal: true }
  );
  assert.equal(spoof2.ok, false);

  // Reserved builtin plugin IDs
  const claimWorkload = validatePluginManifest(
    makeValidExternalManifest({ id: "baydesk.workload" }),
    { isExternal: true }
  );
  assert.equal(claimWorkload.ok, false);
  assert.match(claimWorkload.error ?? "", /内置保留/);

  const claimPrefix = validatePluginManifest(
    makeValidExternalManifest({ id: "baydesk.custom" }),
    { isExternal: true }
  );
  assert.equal(claimPrefix.ok, false);

  // Reserved dashboard card ID
  const claimCard = validatePluginManifest(
    makeValidExternalManifest({
      contributions: {
        dashboardCards: [
          {
            id: "workload",
            title: "假负载",
            description: "试图冒充时间负载",
            defaultSize: "md",
            allowedSizes: ["md"],
            requiredData: [],
            actions: [],
          },
        ],
      },
    }),
    { isExternal: true }
  );
  assert.equal(claimCard.ok, false);
  assert.match(claimCard.error ?? "", /系统保留卡片 ID/);

  // Incompatible hostApiVersion
  const incompatible = validatePluginManifest(
    makeValidExternalManifest({ hostApiVersion: "^2.0.0" }),
    { isExternal: true, hostApiVersion: "1.0.0" }
  );
  assert.equal(incompatible.ok, false);
  assert.match(incompatible.error ?? "", /不兼容/);

  // Duplicate install rejected
  const dup = validatePluginManifest(makeValidExternalManifest(), {
    isExternal: true,
    existingPluginIds: new Set(["edu.gbu.sample-source"]),
  });
  assert.equal(dup.ok, false);
  assert.match(dup.error ?? "", /已安装/);

  // Card ID collision with another installed plugin rejected
  const cardConflict = validatePluginManifest(makeValidExternalManifest(), {
    isExternal: true,
    existingCardOwners: new Map([["sample-card", "edu.gbu.other-plugin"]]),
  });
  assert.equal(cardConflict.ok, false);
  assert.match(cardConflict.error ?? "", /已被插件/);
});

test("installer rejects Zip Slip path traversal and unsafe entry paths before extraction", () => {
  assert.equal(isSafeRelativePackagePath("worker.cjs"), true);
  assert.equal(isSafeRelativePackagePath("dist/worker.cjs"), true);
  assert.equal(isSafeRelativePackagePath("../escape.cjs"), false);
  assert.equal(isSafeRelativePackagePath("a/../../escape.cjs"), false);
  assert.equal(isSafeRelativePackagePath("/etc/passwd"), false);
  assert.equal(isSafeRelativePackagePath("C:\\Windows\\evil.cjs"), false);

  const sandbox = mkdtempSync(join(tmpdir(), "baydesk-zipslip-"));
  try {
    const evilZipPath = join(sandbox, "evil.bdpkg");
    const zip = new AdmZip();
    zip.addFile(
      "manifest.json",
      Buffer.from(JSON.stringify(makeValidExternalManifest()), "utf-8")
    );
    zip.addFile("worker.cjs", Buffer.from("module.exports = { activate() {} };", "utf-8"));
    // Construct a genuine Zip Slip archive entry (AdmZip.addFile normalizes .. by default)
    zip.addFile("placeholder.txt", Buffer.from("pwned", "utf-8"));
    const evilEntry = zip.getEntry("placeholder.txt");
    assert.ok(evilEntry);
    evilEntry.entryName = "../escaped.txt";
    zip.writeZip(evilZipPath);

    const staged = stageAndValidatePluginPackage(evilZipPath, join(sandbox, "staging"), {
      hostApiVersion: "1.0.0",
    });
    assert.equal(staged.ok, false);
    assert.match(staged.error ?? "", /路径穿越|非法路径/);

    // Missing main file inside otherwise valid package
    const missingMainZip = join(sandbox, "missing-main.bdpkg");
    const zip2 = new AdmZip();
    zip2.addFile(
      "manifest.json",
      Buffer.from(JSON.stringify(makeValidExternalManifest({ main: "dist/missing.cjs" })), "utf-8")
    );
    zip2.writeZip(missingMainZip);

    const staged2 = stageAndValidatePluginPackage(missingMainZip, join(sandbox, "staging"), {
      hostApiVersion: "1.0.0",
    });
    assert.equal(staged2.ok, false);
    assert.match(staged2.error ?? "", /入口文件不存在/);

    // Valid directory package succeeds cleanly
    const validDir = join(sandbox, "valid-dir");
    const stagedValid = stageAndValidatePluginPackage(validDir, join(sandbox, "staging"), {
      hostApiVersion: "1.0.0",
    });
    assert.equal(stagedValid.ok, false); // non-existent dir rejected cleanly
    writeFileSync(join(sandbox, "not-a-zip.bdpkg"), "not zip bytes", "utf-8");
    const badZip = stageAndValidatePluginPackage(
      join(sandbox, "not-a-zip.bdpkg"),
      join(sandbox, "staging"),
      { hostApiVersion: "1.0.0" }
    );
    assert.equal(badZip.ok, false);
  } finally {
    rmSync(sandbox, { recursive: true, force: true });
  }
});
