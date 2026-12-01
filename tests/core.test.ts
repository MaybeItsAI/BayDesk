import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  buildCalendarLookupTable,
  detectSensitiveContent,
  postValidateNotice,
  type RawNoticeModelOutput,
} from "../src/main/aiEngine.ts";
import { archiveFileToCourseDir, undoArchivedFile } from "../src/main/archiver.ts";
import { extractLocalFileContext } from "../src/main/fileParser.ts";
import { generateIcsContent } from "../src/main/icsExporter.ts";
import { BayDeskStore, type SecretCipher } from "../src/main/store.ts";
import AdmZip from "adm-zip";

test("14-day calendar lookup table maps Monday 2026-11-30 accurately", () => {
  const table = buildCalendarLookupTable("2026-11-30");
  assert.match(table, /2026-11-30 \(周一\): 今天/);
  assert.match(table, /2026-12-04 \(周五\): 本周五/);
  assert.match(table, /2026-12-07 \(周一\): 下周一/);
  assert.match(table, /2026-12-08 \(周二\): 下周二/);
});

test("Privacy filter blocks tokens, API keys, passwords, and allows normal notices", () => {
  assert.equal(
    detectSensitiveContent("token: ghp_aBcDeFgHiJkLmNoPqRsTuVwXyZ1234567890").sensitive,
    true
  );
  assert.equal(
    detectSensitiveContent("DeepSeek key sk-1234567890abcdef1234567890").sensitive,
    true
  );
  assert.equal(detectSensitiveContent("校园网密码：Pass1234").sensitive, true);
  assert.equal(
    detectSensitiveContent("计算机系统基础 Lab3 下周二晚23:59前提交").sensitive,
    false
  );
});

test("Anti-hallucination guardrail wipes fabricated date when notice has no date cue", () => {
  const fabricated: RawNoticeModelOutput = {
    intent: "ddl",
    title: "光电效应实验报告",
    course_or_org: "大学物理实验",
    time_quote: null,
    due_datetime: "2026-12-05",
    location_or_link: "实验楼305",
    confidence: 0.9,
    needs_review: false,
    missing_fields: [],
    reason: "fabricated",
  };
  const warnings = postValidateNotice(
    fabricated,
    "提醒大家，大学物理实验的光电效应实验报告记得尽快交到实验楼305箱子里。",
    "2026-11-30"
  );
  assert.equal(fabricated.due_datetime, null);
  assert.equal(fabricated.needs_review, true);
  assert.ok(fabricated.missing_fields.includes("due_datetime"));
  assert.ok(warnings.length > 0);
});

test("Past date and low confidence force needs_review", () => {
  const past: RawNoticeModelOutput = {
    intent: "ddl",
    title: "旧作业",
    course_or_org: "线性代数",
    time_quote: "11月20日",
    due_datetime: "2026-11-20 20:00",
    location_or_link: null,
    confidence: 0.92,
    needs_review: false,
    missing_fields: [],
    reason: "test",
  };
  const warnings = postValidateNotice(past, "请在11月20日20:00前提交", "2026-11-30");
  assert.equal(past.needs_review, true);
  assert.ok(warnings.some((w) => w.includes("早于今天")));
});

test("File archive move, collision avoidance, and One-Click Undo work end-to-end", () => {
  const sandbox = mkdtempSync(join(tmpdir(), "baydesk-test-"));
  try {
    const downloadsDir = join(sandbox, "downloads");
    const archiveRoot = join(sandbox, "archive");
    const src1 = join(downloadsDir, "12345.pdf");
    const src2 = join(downloadsDir, "67890.pdf");

    // Seed two source files
    mkdirSync(downloadsDir, { recursive: true });
    writeFileSync(src1, "PDF_CONTENT_ONE");
    writeFileSync(src2, "PDF_CONTENT_TWO");

    const moved1 = archiveFileToCourseDir({
      sourcePath: src1,
      archiveRoot,
      course: "计算机系统基础",
      fileType: "Slides",
      suggestedFilename: "计算机系统基础_Slides_Pipelining.pdf",
    });

    assert.equal(existsSync(src1), false);
    assert.equal(existsSync(moved1.targetPath), true);
    assert.equal(readFileSync(moved1.targetPath, "utf-8"), "PDF_CONTENT_ONE");

    // Second file with same suggested name must NOT overwrite first
    const moved2 = archiveFileToCourseDir({
      sourcePath: src2,
      archiveRoot,
      course: "计算机系统基础",
      fileType: "Slides",
      suggestedFilename: "计算机系统基础_Slides_Pipelining.pdf",
    });
    assert.notEqual(moved1.targetPath, moved2.targetPath);
    assert.match(moved2.finalFilename, /_\(2\)\.pdf$/);
    assert.equal(readFileSync(moved1.targetPath, "utf-8"), "PDF_CONTENT_ONE");
    assert.equal(readFileSync(moved2.targetPath, "utf-8"), "PDF_CONTENT_TWO");

    // Undo moved1 restores exact original path and content
    const undone = undoArchivedFile({
      originalPath: src1,
      targetPath: moved1.targetPath,
    });
    assert.equal(undone.restoredPath, src1);
    assert.equal(existsSync(src1), true);
    assert.equal(existsSync(moved1.targetPath), false);
    assert.equal(readFileSync(src1, "utf-8"), "PDF_CONTENT_ONE");
  } finally {
    rmSync(sandbox, { recursive: true, force: true });
  }
});

test("ICS exporter produces valid RFC 5545 calendar output", () => {
  const ics = generateIcsContent([
    {
      id: "t-1",
      intent: "ddl",
      tags: ["作业"],
      title: "Lab3 提交",
      courseOrOrg: "计算机系统基础",
      dueDatetime: "2026-12-08 23:59",
      locationOrLink: "课程网站",
      confidence: 0.95,
      status: "active",
      missingFields: [],
      validationWarnings: [],
      reason: "test",
      rawSourceText: "Lab3 下周二交",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  ]);

  assert.match(ics, /BEGIN:VCALENDAR/);
  assert.match(ics, /BEGIN:VTIMEZONE\r\nTZID:Asia\/Shanghai\r\nBEGIN:STANDARD/);
  assert.match(ics, /TZOFFSETFROM:\+0800\r\nTZOFFSETTO:\+0800/);
  assert.match(ics, /END:STANDARD\r\nEND:VTIMEZONE/);
  assert.match(ics, /BEGIN:VEVENT/);
  assert.match(ics, /DTSTART;TZID=Asia\/Shanghai:20261208T235900/);
  assert.match(ics, /DTEND;TZID=Asia\/Shanghai:20261209T002900/);
  assert.match(ics, /SUMMARY:\[计算机系统基础\] Lab3 提交/);
  assert.match(ics, /BEGIN:VALARM/);
  assert.match(ics, /END:VCALENDAR/);
});

test("ICS exporter uses exclusive next-day DTEND for all-day events across day, month, and year boundaries", () => {
  const now = new Date().toISOString();
  const makeAllDayTask = (id: string, title: string, dueDatetime: string) => ({
    id,
    intent: "ddl" as const,
    tags: ["作业"],
    title,
    courseOrOrg: null,
    dueDatetime,
    locationOrLink: null,
    confidence: 0.95,
    status: "active" as const,
    missingFields: [],
    validationWarnings: [],
    reason: "test",
    rawSourceText: title,
    createdAt: now,
    updatedAt: now,
  });

  const ics = generateIcsContent([
    makeAllDayTask("d-1", "普通全天", "2026-12-08"),
    makeAllDayTask("d-2", "跨月一月三十一", "2026-01-31"),
    makeAllDayTask("d-3", "跨月二月二十八", "2026-02-28"),
    makeAllDayTask("d-4", "跨年十二月三十一", "2026-12-31"),
  ]);

  assert.match(ics, /DTSTART;VALUE=DATE:20261208\r\nDTEND;VALUE=DATE:20261209/);
  assert.match(ics, /DTSTART;VALUE=DATE:20260131\r\nDTEND;VALUE=DATE:20260201/);
  assert.match(ics, /DTSTART;VALUE=DATE:20260228\r\nDTEND;VALUE=DATE:20260301/);
  assert.match(ics, /DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101/);
});

test("BayDeskStore persists encrypted API key and tasks atomically", () => {
  const sandbox = mkdtempSync(join(tmpdir(), "baydesk-store-"));
  const mockCipher: SecretCipher = {
    isAvailable: () => true,
    encrypt: (s) => Buffer.from(`ENC:${s}`).toString("base64"),
    decrypt: (b) => Buffer.from(b, "base64").toString("utf-8").replace(/^ENC:/, ""),
  };

  try {
    const store1 = new BayDeskStore(sandbox, mockCipher);
    store1.updateAiSettings({ apiKey: "sk-test-secret-9999" });

    // Confirm raw file on disk does NOT contain plaintext key
    const rawJson = readFileSync(join(sandbox, "baydesk-data.json"), "utf-8");
    assert.equal(rawJson.includes("sk-test-secret-9999"), false);

    // Reload from disk and verify decryption
    const store2 = new BayDeskStore(sandbox, mockCipher);
    assert.equal(store2.getAiRuntimeConfig().apiKey, "sk-test-secret-9999");
    assert.equal(store2.getSnapshot().settings.ai.hasApiKey, true);
    assert.equal(store2.getSnapshot().settings.ai.storageEncrypted, true);
  } finally {
    rmSync(sandbox, { recursive: true, force: true });
  }
});

test("Local file parser extracts zip entry list and markdown text cleanly", async () => {
  const sandbox = mkdtempSync(join(tmpdir(), "baydesk-parse-"));
  try {
    const zipPath = join(sandbox, "新建文件夹(2).zip");
    const zip = new AdmZip();
    zip.addFile("hw6_solutions.tex", Buffer.from("\\documentclass{article}"));
    zip.addFile("matrix_eigenvalues_svd.py", Buffer.from("import numpy as np"));
    zip.writeZip(zipPath);

    const parsedZip = await extractLocalFileContext(zipPath);
    assert.match(parsedZip.snippet, /hw6_solutions\.tex/);
    assert.match(parsedZip.snippet, /matrix_eigenvalues_svd\.py/);

    const mdPath = join(sandbox, "notes.md");
    writeFileSync(mdPath, "# CSAPP Chapter 4\nPipelining and Y86-64 processor design.");
    const parsedMd = await extractLocalFileContext(mdPath);
    assert.match(parsedMd.snippet, /Pipelining/);
  } finally {
    rmSync(sandbox, { recursive: true, force: true });
  }
});

test("Strict tag whitelist strips AI-invented tags outside configured list", () => {
  const sample: RawNoticeModelOutput = {
    intent: "admin",
    tags: ["行政", "问卷调研", "不存在的标签", "作业"],
    title: "提交调查问卷",
    course_or_org: "辅导员陈老师",
    time_quote: "今晚22:00",
    due_datetime: "2026-12-01 22:00",
    location_or_link: null,
    confidence: 0.94,
    needs_review: false,
    missing_fields: [],
    reason: "test",
  };
  postValidateNotice(
    sample,
    "请大家今晚22:00前提交调查问卷",
    "2026-12-01",
    ["作业", "讲座", "课程", "行政"]
  );
  assert.deepEqual(sample.tags, ["行政", "作业"]);
});

test("Fresh BayDeskStore starts blank and provides default event tags", () => {
  const sandbox = mkdtempSync(join(tmpdir(), "baydesk-blank-"));
  const mockCipher: SecretCipher = {
    isAvailable: () => false,
    encrypt: (s) => s,
    decrypt: (s) => s,
  };
  try {
    const store = new BayDeskStore(sandbox, mockCipher);
    const snap = store.getSnapshot();
    assert.equal(snap.tasks.length, 0);
    assert.equal(snap.archives.length, 0);
    assert.equal(snap.templates.length, 0);
    assert.equal(snap.settings.courses.length, 0);
    assert.ok(snap.profileFields.every((f) => f.value === ""));
    assert.ok(snap.settings.eventTags.length >= 4);
    assert.ok(snap.settings.eventTags.some((t) => t.name === "作业"));
    assert.ok(snap.settings.eventTags.some((t) => t.name === "行政"));
  } finally {
    rmSync(sandbox, { recursive: true, force: true });
  }
});

test("BayDeskStore encrypts sensitive profile fields on disk, decrypts on reload, and migrates legacy plaintext", () => {
  const sandbox = mkdtempSync(join(tmpdir(), "baydesk-profile-sec-"));
  const mockCipher: SecretCipher = {
    isAvailable: () => true,
    encrypt: (s) => Buffer.from(`ENC:${s}`).toString("base64"),
    decrypt: (b) => Buffer.from(b, "base64").toString("utf-8").replace(/^ENC:/, ""),
  };
  const unavailableCipher: SecretCipher = {
    isAvailable: () => false,
    encrypt: () => {
      throw new Error("should not encrypt when unavailable");
    },
    decrypt: () => {
      throw new Error("should not decrypt when unavailable");
    },
  };

  try {
    // 1. Sensitive non-empty fields are encrypted on disk and transparently decrypted in snapshot
    const store1 = new BayDeskStore(sandbox, mockCipher);
    store1.saveProfileFields([
      { id: "pf-name", key: "STUDENT_NAME", label: "姓名", value: "张三" },
      { id: "pf-phone", key: "PHONE", label: "联系电话", value: "13800138000", sensitive: true },
      { id: "pf-empty", key: "ID_CARD", label: "证件号", value: "", sensitive: true },
    ]);

    const dataFile = join(sandbox, "baydesk-data.json");
    const rawJson = readFileSync(dataFile, "utf-8");
    assert.equal(rawJson.includes("13800138000"), false);
    assert.equal(rawJson.includes("张三"), true);

    const parsedDisk = JSON.parse(rawJson) as {
      profileFields: Array<Record<string, unknown>>;
    };
    const diskPhone = parsedDisk.profileFields.find((f) => f.id === "pf-phone");
    const diskEmpty = parsedDisk.profileFields.find((f) => f.id === "pf-empty");
    assert.equal(diskPhone?.value, "");
    assert.equal(typeof diskPhone?.valueEncrypted, "string");
    assert.equal(diskEmpty?.valueEncrypted, undefined);

    // Snapshot exposes decrypted plaintext without leaking valueEncrypted
    const snap1 = store1.getSnapshot();
    const snapPhone1 = snap1.profileFields.find((f) => f.id === "pf-phone");
    assert.equal(snapPhone1?.value, "13800138000");
    assert.equal(snapPhone1?.sensitive, true);
    assert.equal("valueEncrypted" in (snapPhone1 ?? {}), false);

    // Reload from disk and verify transparent decryption
    const store2 = new BayDeskStore(sandbox, mockCipher);
    const snapPhone2 = store2.getSnapshot().profileFields.find((f) => f.id === "pf-phone");
    assert.equal(snapPhone2?.value, "13800138000");

    // 2. Backward compatibility with legacy plaintext JSON + auto-encryption on next save
    const legacySandbox = mkdtempSync(join(tmpdir(), "baydesk-profile-legacy-"));
    try {
      const legacyFile = join(legacySandbox, "baydesk-data.json");
      writeFileSync(
        legacyFile,
        JSON.stringify({
          version: 2,
          profileFields: [
            { id: "pf-name", key: "STUDENT_NAME", label: "姓名", value: "李四" },
            { id: "pf-phone", key: "PHONE", label: "联系电话", value: "13912345678", sensitive: true },
          ],
        }),
        "utf-8"
      );

      const legacyStore = new BayDeskStore(legacySandbox, mockCipher);
      const legacySnap = legacyStore.getSnapshot();
      assert.equal(
        legacySnap.profileFields.find((f) => f.id === "pf-phone")?.value,
        "13912345678"
      );

      // Any subsequent save automatically encrypts the legacy plaintext sensitive field
      legacyStore.updateCourses(["高等数学"]);
      const upgradedJson = readFileSync(legacyFile, "utf-8");
      assert.equal(upgradedJson.includes("13912345678"), false);

      const reloadedLegacy = new BayDeskStore(legacySandbox, mockCipher);
      assert.equal(
        reloadedLegacy.getSnapshot().profileFields.find((f) => f.id === "pf-phone")?.value,
        "13912345678"
      );
    } finally {
      rmSync(legacySandbox, { recursive: true, force: true });
    }

    // 3. Graceful downgrade when cipher is unavailable
    const plainSandbox = mkdtempSync(join(tmpdir(), "baydesk-profile-plain-"));
    try {
      const plainStore1 = new BayDeskStore(plainSandbox, unavailableCipher);
      plainStore1.saveProfileFields([
        { id: "pf-phone", key: "PHONE", label: "联系电话", value: "13700001111", sensitive: true },
      ]);
      const plainStore2 = new BayDeskStore(plainSandbox, unavailableCipher);
      assert.equal(
        plainStore2.getSnapshot().profileFields.find((f) => f.id === "pf-phone")?.value,
        "13700001111"
      );
    } finally {
      rmSync(plainSandbox, { recursive: true, force: true });
    }
  } finally {
    rmSync(sandbox, { recursive: true, force: true });
  }
});
