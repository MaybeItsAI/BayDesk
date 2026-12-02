import test, { after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import AdmZip from "adm-zip";

import { commitPendingNoticeDecisions } from "../src/main/noticeProcessor.ts";
import { BUILTIN_WORKLOAD_PLUGIN_ID } from "../src/main/plugins/builtinManifests.ts";
import { PluginManager } from "../src/main/plugins/pluginManager.ts";
import { computeReminderPlan } from "../src/main/reminderCalc.ts";
import { BayDeskStore, type SecretCipher } from "../src/main/store.ts";

const MOCK_CIPHER: SecretCipher = {
  isAvailable: () => true,
  encrypt: (s) => Buffer.from(`ENC:${s}`).toString("base64"),
  decrypt: (b) => Buffer.from(b, "base64").toString("utf-8").replace(/^ENC:/, ""),
};

function createTestPluginBdpkg(
  targetZipPath: string,
  manifest: Record<string, unknown>,
  workerCode: string
): void {
  const zip = new AdmZip();
  zip.addFile("manifest.json", Buffer.from(JSON.stringify(manifest, null, 2), "utf-8"));
  zip.addFile("worker.cjs", Buffer.from(workerCode, "utf-8"));
  zip.writeZip(targetZipPath);
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

interface DemoPluginPackages {
  v1Pkg: string;
  v2Pkg: string;
  brokenPkg: string;
  lecturesPkg: string;
}

let tempPackDir: string | null = null;
let cachedDemoPackages: DemoPluginPackages | null = null;

/**
 * Ensures demo `.bdpkg` fixtures exist for lifecycle tests.
 * Uses `dist/plugins` when already built; otherwise auto-packs into an isolated
 * temp directory so a fresh clone can run `npm test` cleanly with zero manual steps.
 */
function ensureDemoPluginPackages(): DemoPluginPackages {
  if (cachedDemoPackages) return cachedDemoPackages;

  const resolveFrom = (baseDir: string): DemoPluginPackages => ({
    v1Pkg: join(baseDir, "baydesk-plugin-campus-mail-1.0.0.bdpkg"),
    v2Pkg: join(baseDir, "baydesk-plugin-campus-mail-2.0.0.bdpkg"),
    brokenPkg: join(baseDir, "baydesk-plugin-campus-mail-2.0.1-broken.bdpkg"),
    lecturesPkg: join(baseDir, "baydesk-plugin-college-lectures-1.0.0.bdpkg"),
  });

  const distPackages = resolveFrom(join(process.cwd(), "dist", "plugins"));
  const allPresent = Object.values(distPackages).every((p) => existsSync(p));
  if (allPresent) {
    cachedDemoPackages = distPackages;
    return distPackages;
  }

  tempPackDir = mkdtempSync(join(tmpdir(), "baydesk-test-bdpkg-"));
  execFileSync(
    process.execPath,
    [join(process.cwd(), "scripts", "pack-plugins.mjs"), "--demo", "--out-dir", tempPackDir],
    { stdio: "pipe" }
  );
  cachedDemoPackages = resolveFrom(tempPackDir);
  return cachedDemoPackages;
}

after(() => {
  if (tempPackDir) {
    rmSync(tempPackDir, { recursive: true, force: true, maxRetries: 4, retryDelay: 40 });
    tempPackDir = null;
  }
});

test("builtin Workload plugin is host-identified as builtin and cannot be disabled, updated, or uninstalled", async () => {
  const dir = mkdtempSync(join(tmpdir(), "baydesk-plugin-builtin-"));
  try {
    const store = new BayDeskStore(dir, MOCK_CIPHER, "0.1.0");
    const pm = new PluginManager({ userDataDir: dir, cipher: MOCK_CIPHER, store });

    const workload = pm.listPlugins().find((p) => p.id === BUILTIN_WORKLOAD_PLUGIN_ID);
    assert.ok(workload);
    assert.equal(workload.source, "builtin");
    assert.equal(workload.status, "active");
    assert.equal(workload.capabilities.canDisable, false);
    assert.equal(workload.capabilities.canUninstall, false);
    assert.equal(workload.capabilities.canUpdate, false);

    assert.equal((await pm.disablePlugin(BUILTIN_WORKLOAD_PLUGIN_ID)).ok, false);
    assert.equal((await pm.uninstallPlugin(BUILTIN_WORKLOAD_PLUGIN_ID)).ok, false);
    assert.equal(
      (await pm.updatePluginFromPath(BUILTIN_WORKLOAD_PLUGIN_ID, join(dir, "any.bdpkg"))).ok,
      false
    );
    await pm.stopAllPlugins();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("late messages arriving after plugin disable are rejected with zero writes to store", async () => {
  const dir = mkdtempSync(join(tmpdir(), "baydesk-plugin-late-"));
  try {
    const store = new BayDeskStore(dir, MOCK_CIPHER, "0.1.0");
    const pm = new PluginManager({
      userDataDir: dir,
      cipher: MOCK_CIPHER,
      store,
      shutdownTimeoutMs: 1200,
    });

    const pkgPath = join(dir, "late-writer.bdpkg");
    createTestPluginBdpkg(
      pkgPath,
      {
        id: "edu.gbu.late-writer",
        name: "迟到写入测试插件",
        version: "1.0.0",
        description: "在 deactivate 阶段故意延迟尝试写入，验证宿主拦截",
        hostApiVersion: "^1.0.0",
        runtime: "worker",
        main: "worker.cjs",
        permissions: ["notice:submit", "storage:state"],
      },
      `"use strict";
exports.activate = async function (hostApi) {
  return {
    async invokeAction(action) {
      if (action === "scheduleDelayedWrite") {
        setTimeout(() => {
          hostApi.submitNotice({
            sourceId: "late:1",
            sourceLabel: "迟到测试",
            rawText: "不应写入的通知 2026-12-10 15:00",
          }).catch(() => {});
          hostApi.setState({ leakedAfterDisable: true }).catch(() => {});
        }, 120);
        return { ok: true };
      }
      return { ok: true };
    },
    async deactivate() {
      await new Promise((r) => setTimeout(r, 180));
      try {
        await hostApi.submitNotice({
          sourceId: "late:during-deactivate",
          sourceLabel: "停用期间迟到写入",
          rawText: "停用期间不应写入 2026-12-11 10:00",
        });
      } catch {
        // Expected INSTANCE_REVOKED
      }
    },
  };
};`
    );

    assert.equal((await pm.installPluginFromPath(pkgPath)).ok, true);
    await pm.invokePluginAction("edu.gbu.late-writer", "scheduleDelayedWrite");
    assert.equal((await pm.disablePlugin("edu.gbu.late-writer")).ok, true);

    await sleep(300);
    assert.equal(store.getPendingNoticeCandidates().length, 0);
    await pm.stopAllPlugins();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("plugin crash is isolated from host/sibling plugins, shows readable error, and recovers on re-enable", async () => {
  const dir = mkdtempSync(join(tmpdir(), "baydesk-plugin-crash-"));
  try {
    const store = new BayDeskStore(dir, MOCK_CIPHER, "0.1.0");
    const pm = new PluginManager({ userDataDir: dir, cipher: MOCK_CIPHER, store });

    const crashPkg = join(dir, "crashy.bdpkg");
    createTestPluginBdpkg(
      crashPkg,
      {
        id: "edu.gbu.crashy",
        name: "崩溃隔离测试",
        version: "1.0.0",
        description: "触发未捕获异常以验证崩溃隔离",
        hostApiVersion: "^1.0.0",
        runtime: "worker",
        main: "worker.cjs",
        permissions: ["notice:submit"],
      },
      `"use strict";
exports.activate = async function () {
  return {
    async invokeAction(action) {
      if (action === "boom") {
        setTimeout(() => { throw new Error("Simulated worker fatal crash!"); }, 20);
        return { ok: true };
      }
      if (action === "pingOk") return { ok: true, message: "alive" };
      return { ok: true };
    },
  };
};`
    );

    const siblingPkg = join(dir, "sibling.bdpkg");
    createTestPluginBdpkg(
      siblingPkg,
      {
        id: "edu.gbu.sibling",
        name: "同级健康插件",
        version: "1.0.0",
        description: "验证其他插件不受崩溃影响",
        hostApiVersion: "^1.0.0",
        runtime: "worker",
        main: "worker.cjs",
        permissions: ["notice:submit"],
      },
      `"use strict";
exports.activate = async function () {
  return {
    async invokeAction() { return { ok: true, message: "sibling-healthy" }; },
  };
};`
    );

    assert.equal((await pm.installPluginFromPath(crashPkg)).ok, true);
    assert.equal((await pm.installPluginFromPath(siblingPkg)).ok, true);

    await pm.invokePluginAction("edu.gbu.crashy", "boom");
    await sleep(350);

    const crashedSummary = pm.getPluginSummary("edu.gbu.crashy");
    assert.equal(crashedSummary?.status, "error");
    assert.match(crashedSummary?.lastError ?? "", /异常退出|Simulated worker fatal crash/);
    assert.equal(crashedSummary?.capabilities.canEnable, true);

    const siblingRes = await pm.invokePluginAction("edu.gbu.sibling", "health");
    assert.equal(siblingRes.ok, true);
    assert.equal(siblingRes.message, "sibling-healthy");

    assert.equal((await pm.enablePlugin("edu.gbu.crashy")).ok, true);
    assert.equal(pm.getPluginSummary("edu.gbu.crashy")?.status, "active");
    const pingRes = await pm.invokePluginAction("edu.gbu.crashy", "pingOk");
    assert.equal(pingRes.message, "alive");

    await pm.stopAllPlugins();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("Campus Mail real-IMAP package starts disconnected without mock seeding, hot-upgrades v1 -> v2, and rolls back broken v2.0.1", async () => {
  const dir = mkdtempSync(join(tmpdir(), "baydesk-plugin-upgrade-"));
  try {
    const store = new BayDeskStore(dir, MOCK_CIPHER, "0.1.0");
    const pm = new PluginManager({ userDataDir: dir, cipher: MOCK_CIPHER, store });

    const { v1Pkg, v2Pkg, brokenPkg } = ensureDemoPluginPackages();
    assert.equal(existsSync(v1Pkg), true);
    assert.equal(existsSync(v2Pkg), true);
    assert.equal(existsSync(brokenPkg), true);

    // 1. Install v1.0.0 -> starts cleanly in disconnected real-IMAP state with ZERO demo seeding
    const inst = await pm.installPluginFromPath(v1Pkg);
    assert.equal(inst.ok, true);
    assert.equal(inst.plugin?.version, "1.0.0");
    assert.equal(inst.plugin?.cardStates?.["campus-mail-status"]?.badge, "未连接");
    assert.equal(store.getPendingNoticeCandidates().length, 0);

    // Panel has NO mock mode selector, NO server/port technical fields, and NO triggerMockReschedule action
    const panel = await pm.getPluginPanelState("edu.gbu.campus-mail");
    assert.ok(panel);
    assert.equal(panel.fields.some((f) => f.key === "mode"), false);
    assert.equal(panel.fields.some((f) => f.key === "imapHost"), false);
    assert.equal(panel.fields.some((f) => f.key === "imapPort"), false);
    assert.equal(panel.actions.some((a) => a.id === "triggerMockReschedule"), false);

    // Save a secret then verify uninstall later clears it
    await pm.savePluginConfig(
      "edu.gbu.campus-mail",
      { email: "student@gbu.edu.cn" },
      { authCode: "ephemeral-real-imap-test-secret" }
    );
    assert.equal(
      pm.getSecretStore().hasSecret("edu.gbu.campus-mail", "authCode").present,
      true
    );

    // 2. Hot upgrade to v2.0.0 -> observable v2 difference
    const upg = await pm.updatePluginFromPath("edu.gbu.campus-mail", v2Pkg);
    assert.equal(upg.ok, true);
    assert.equal(upg.plugin?.version, "2.0.0");
    assert.equal(upg.plugin?.status, "active");
    assert.equal(upg.plugin?.cardStates?.["campus-mail-status"]?.title, "校园邮箱 v2");

    // 3. Upgrade to broken v2.0.1 -> fails startup and auto-rolls back to v2.0.0
    const failedUpg = await pm.updatePluginFromPath("edu.gbu.campus-mail", brokenPkg);
    assert.equal(failedUpg.ok, false);
    assert.equal(failedUpg.rolledBack, true);
    assert.equal(failedUpg.restoredVersion, "2.0.0");

    const afterRollback = pm.getPluginSummary("edu.gbu.campus-mail");
    assert.equal(afterRollback?.version, "2.0.0");
    assert.equal(afterRollback?.status, "active");
    assert.match(afterRollback?.lastError ?? "", /已自动恢复至上一可用版本 v2\.0\.0/);

    // 4. Uninstall wipes package dir, data dir, and credentials
    assert.equal((await pm.uninstallPlugin("edu.gbu.campus-mail")).ok, true);
    assert.equal(
      existsSync(join(pm.getPluginsRootDir(), "packages", "edu.gbu.campus-mail")),
      false
    );
    assert.equal(
      pm.getSecretStore().hasSecret("edu.gbu.campus-mail", "authCode").present,
      false
    );

    await pm.stopAllPlugins();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("mid-sync disable stops stale writes; re-enable delivers missed notice once; confirmed exam survives uninstall with active reminders", async () => {
  const dir = mkdtempSync(join(tmpdir(), "baydesk-plugin-e2e-"));
  try {
    const store = new BayDeskStore(dir, MOCK_CIPHER, "0.1.0");
    const pm = new PluginManager({ userDataDir: dir, cipher: MOCK_CIPHER, store });

    const noticePkg = join(dir, "slow-notice-source.bdpkg");
    createTestPluginBdpkg(
      noticePkg,
      {
        id: "edu.gbu.slow-notice-source",
        name: "慢速通知源测试插件",
        version: "1.0.0",
        description: "用于验证同步中途停用拦截与卸载后保留日程",
        hostApiVersion: "^1.0.0",
        runtime: "worker",
        main: "worker.cjs",
        permissions: ["notice:submit", "storage:state", "secrets:credential"],
      },
      `"use strict";
exports.activate = async function (hostApi) {
  let aborted = false;
  return {
    async invokeAction(action, payload) {
      if (action === "syncSlow") {
        await new Promise((r) => setTimeout(r, (payload && payload.delayMs) || 260));
        if (aborted) return { ok: false, error: "aborted" };
        const ack = await hostApi.submitNotice({
          sourceId: "slow:lecture-qc-106",
          sourceLabel: "测试通知源",
          sentAt: "2026-12-02",
          rawText: "主题：【学术讲座】量子计算与分布式系统前沿报告\\n明天 15:00-17:00 在学术报告厅 201 举行。",
        });
        return { ok: Boolean(ack.ok), data: ack };
      }
      if (action === "pushExam") {
        const ack = await hostApi.submitNotice({
          sourceId: "slow:exam-ds-102",
          sourceLabel: "测试通知源",
          sentAt: "2026-12-01",
          rawText: "主题：【考试通知】《数据结构》期末考试安排\\n《数据结构》期末考试将于 2026-12-18 09:00-11:00 在教学楼 A201 举行。",
        });
        return { ok: Boolean(ack.ok), data: ack };
      }
      return { ok: true };
    },
    async deactivate() { aborted = true; },
  };
};`
    );

    assert.equal((await pm.installPluginFromPath(noticePkg)).ok, true);

    // Trigger slow sync, then disable mid-flight -> zero writes
    const slowPromise = pm.invokePluginAction("edu.gbu.slow-notice-source", "syncSlow", {
      delayMs: 320,
    });
    await sleep(100);
    assert.equal((await pm.disablePlugin("edu.gbu.slow-notice-source")).ok, true);
    await slowPromise.catch(() => undefined);
    await sleep(360);
    assert.equal(store.getPendingNoticeCandidates().length, 0);

    // Re-enable and run twice -> missed notice appears exactly once
    assert.equal((await pm.enablePlugin("edu.gbu.slow-notice-source")).ok, true);
    assert.equal(
      (await pm.invokePluginAction("edu.gbu.slow-notice-source", "syncSlow", { delayMs: 10 })).ok,
      true
    );
    assert.equal(
      (await pm.invokePluginAction("edu.gbu.slow-notice-source", "syncSlow", { delayMs: 10 })).ok,
      true
    );
    assert.equal(
      store.getPendingNoticeCandidates().filter((c) => c.draft.title.includes("量子计算")).length,
      1
    );

    // Confirm exam -> uninstall plugin -> exam & reminders remain intact
    assert.equal((await pm.invokePluginAction("edu.gbu.slow-notice-source", "pushExam")).ok, true);
    const examCandidate = store
      .getPendingNoticeCandidates()
      .find((c) => c.draft.title.includes("数据结构") && c.draft.title.includes("考试"));
    assert.ok(examCandidate);

    const committed = commitPendingNoticeDecisions(store, [
      { candidateId: examCandidate.id, action: "create", draft: examCandidate.draft },
    ]);
    const confirmedExam = committed.tasks[0];

    assert.equal((await pm.uninstallPlugin("edu.gbu.slow-notice-source")).ok, true);
    const persistedExam = store.getTasks().find((t) => t.id === confirmedExam.id);
    assert.ok(persistedExam);
    assert.equal(persistedExam.dueDatetime, "2026-12-18 09:00");

    const reminderPlan = computeReminderPlan(
      store.getTasks(),
      [1440, 120, 30],
      new Date(2026, 11, 18, 8, 35).getTime()
    );
    assert.equal(
      reminderPlan.dueNow.some((r) => r.task.id === confirmedExam.id && r.minutesBefore === 30),
      true
    );

    // Developer guide example plugin installs cleanly without host edits
    const { lecturesPkg } = ensureDemoPluginPackages();
    assert.equal((await pm.installPluginFromPath(lecturesPkg)).ok, true);
    assert.equal((await pm.invokePluginAction("edu.gbu.college-lectures", "fetchNow")).ok, true);
    assert.equal(
      store.getPendingNoticeCandidates().some((c) => c.draft.title.includes("分布式存储")),
      true
    );

    await pm.stopAllPlugins();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("per-plugin lifecycle mutex serializes concurrent install/disable/enable/uninstall on the same pluginId", async () => {
  const dir = mkdtempSync(join(tmpdir(), "baydesk-plugin-mutex-"));
  try {
    const store = new BayDeskStore(dir, MOCK_CIPHER, "0.1.0");
    const pm = new PluginManager({ userDataDir: dir, cipher: MOCK_CIPHER, store });

    const pkgPath = join(dir, "mutex-demo.bdpkg");
    createTestPluginBdpkg(
      pkgPath,
      {
        id: "edu.gbu.mutex-demo",
        name: "并发互斥测试插件",
        version: "1.0.0",
        description: "验证同一 pluginId 并发操作严格串行",
        hostApiVersion: "^1.0.0",
        runtime: "worker",
        main: "worker.cjs",
        permissions: ["storage:state"],
      },
      `"use strict";
exports.activate = async function () {
  await new Promise((r) => setTimeout(r, 80));
  return {
    async invokeAction() { return { ok: true, message: "ok" }; },
    async deactivate() { await new Promise((r) => setTimeout(r, 60)); },
  };
};`
    );

    // 1. Concurrent installs of the same pluginId -> exactly 1 succeeds and 1 rejects as duplicate
    const [inst1, inst2] = await Promise.all([
      pm.installPluginFromPath(pkgPath),
      pm.installPluginFromPath(pkgPath),
    ]);
    assert.equal([inst1.ok, inst2.ok].filter(Boolean).length, 1);
    const failedInst = inst1.ok ? inst2 : inst1;
    assert.match(failedInst.error ?? "", /已安装/);

    // 2. Concurrent disable -> enable -> disable on the same pluginId executes strictly in FIFO order
    const order: string[] = [];
    const p1 = pm.disablePlugin("edu.gbu.mutex-demo").then((r) => {
      order.push(`disable1:${r.ok}`);
      return r;
    });
    const p2 = pm.enablePlugin("edu.gbu.mutex-demo").then((r) => {
      order.push(`enable:${r.ok}`);
      return r;
    });
    const p3 = pm.disablePlugin("edu.gbu.mutex-demo").then((r) => {
      order.push(`disable2:${r.ok}`);
      return r;
    });
    const results = await Promise.all([p1, p2, p3]);
    assert.deepEqual(
      results.map((r) => r.ok),
      [true, true, true]
    );
    assert.deepEqual(order, ["disable1:true", "enable:true", "disable2:true"]);
    assert.equal(pm.getPluginSummary("edu.gbu.mutex-demo")?.status, "disabled");

    // 3. Concurrent enable + uninstall -> uninstall runs strictly after enable finishes, leaving clean state
    const [enRes, uninstRes] = await Promise.all([
      pm.enablePlugin("edu.gbu.mutex-demo"),
      pm.uninstallPlugin("edu.gbu.mutex-demo"),
    ]);
    assert.equal(enRes.ok, true);
    assert.equal(uninstRes.ok, true);
    assert.equal(pm.getPluginSummary("edu.gbu.mutex-demo"), null);

    await pm.stopAllPlugins();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
