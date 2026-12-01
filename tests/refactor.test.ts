import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  extractLocalFileContext,
  FILE_EXTRACTORS,
  findFileExtractor,
  type FileExtractor,
} from "../src/main/fileParser.ts";
import {
  appendOcrText,
  classifyNoticeIngestResult,
  isImageFilename,
  summarizeFileIngestResults,
} from "../src/renderer/src/lib/noticeComposer.ts";
import type { TaskItem } from "../src/shared/types.ts";

function makeTask(patch: Partial<TaskItem> = {}): TaskItem {
  return {
    id: "task-1",
    intent: "ddl",
    tags: ["作业"],
    title: "Lab3 实验报告",
    courseOrOrg: "计算机系统基础",
    dueDatetime: "2026-12-05 23:59",
    locationOrLink: null,
    confidence: 0.92,
    status: "active",
    missingFields: [],
    validationWarnings: [],
    reason: "test",
    rawSourceText: "test",
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...patch,
  };
}

test("FILE_EXTRACTORS registry locates built-in extractors case-insensitively", () => {
  assert.equal(findFileExtractor(".PDF")?.id, "pdf");
  assert.equal(findFileExtractor(".docx")?.id, "docx");
  assert.equal(findFileExtractor(".PPTX")?.id, "pptx");
  assert.equal(findFileExtractor(".zip")?.id, "zip");
  assert.equal(findFileExtractor(".py")?.id, "plain-text");
  assert.equal(findFileExtractor(".bin"), undefined);
  assert.ok(FILE_EXTRACTORS.length >= 5);
});

test("extractLocalFileContext supports registering a new extractor without modifying core flow", async () => {
  const sandbox = mkdtempSync(join(tmpdir(), "baydesk-registry-"));
  try {
    const customFile = join(sandbox, "demo.nb");
    writeFileSync(customFile, "Notebook Cell 1", "utf-8");

    const nbExtractor: FileExtractor = {
      id: "notebook",
      extensions: [".nb"],
      extract: ({ filePath }) => ({
        snippet: `NB:${readFileSync(filePath, "utf-8")}`,
        extractorNote: "已通过自定义注册器提取",
      }),
    };

    const res = await extractLocalFileContext(customFile, [
      ...FILE_EXTRACTORS,
      nbExtractor,
    ]);
    assert.equal(res.snippet, "NB:Notebook Cell 1");
    assert.equal(res.extractorNote, "已通过自定义注册器提取");

    const unsupported = await extractLocalFileContext(customFile, FILE_EXTRACTORS);
    assert.equal(unsupported.snippet, "");
    assert.match(unsupported.extractorNote, /暂不支持直接解析/);
  } finally {
    rmSync(sandbox, { recursive: true, force: true });
  }
});

test("isImageFilename and appendOcrText handle edge cases cleanly", () => {
  assert.equal(isImageFilename("notice.PNG"), true);
  assert.equal(isImageFilename("scan.jpeg"), true);
  assert.equal(isImageFilename("blob", "image/webp"), true);
  assert.equal(isImageFilename("slides.pdf", "application/pdf"), false);

  assert.equal(appendOcrText("", "  明天交作业  "), "明天交作业");
  assert.equal(appendOcrText("补充备注", "明天交作业"), "补充备注\n明天交作业");
  assert.equal(appendOcrText("已有内容", "   "), "已有内容");
});

test("classifyNoticeIngestResult distinguishes privacy, ignored, review, and active tasks", () => {
  const blocked = classifyNoticeIngestResult(
    { ok: false, blockedByPrivacy: true, privacyReason: "检测到 API Key" },
    "modal"
  );
  assert.equal(blocked.kind, "blocked");
  assert.equal(blocked.shouldClear, false);
  assert.equal(blocked.message, "检测到 API Key");

  const ignored = classifyNoticeIngestResult(
    { ok: true, ignored: true, ignoreReason: "群聊灌水" },
    "launcher"
  );
  assert.equal(ignored.kind, "ignored");
  assert.equal(ignored.tone, "warn");
  assert.equal(ignored.shouldClear, true);

  const review = classifyNoticeIngestResult(
    { ok: true, task: makeTask({ status: "needs_review", tags: ["作业", "课程"] }) },
    "modal"
  );
  assert.equal(review.kind, "task");
  assert.equal(review.tone, "warn");
  assert.equal(review.message, "已加入待确认：[作业·课程] Lab3 实验报告");

  const active = classifyNoticeIngestResult(
    { ok: true, task: makeTask({ status: "active", tags: [] }) },
    "launcher"
  );
  assert.equal(active.kind, "task");
  assert.equal(active.tone, "ok");
  assert.equal(active.message, "已添加：Lab3 实验报告");
});

test("summarizeFileIngestResults aggregates archived, needs_review, and privacy errors", () => {
  const summary = summarizeFileIngestResults([
    {
      ok: true,
      record: {
        id: "1",
        originalPath: "/a.pdf",
        originalName: "a.pdf",
        targetPath: "/out/a.pdf",
        suggestedName: "a.pdf",
        course: "高数",
        fileType: "Slides",
        topicSlug: "Ch1",
        confidence: 0.9,
        status: "archived",
        reason: "ok",
        snippetPreview: "",
        validationWarnings: [],
        createdAt: "2026-12-01T00:00:00.000Z",
      },
    },
    {
      ok: true,
      record: {
        id: "2",
        originalPath: "/b.pdf",
        originalName: "b.pdf",
        targetPath: null,
        suggestedName: "b.pdf",
        course: null,
        fileType: "Unknown",
        topicSlug: "待确认",
        confidence: 0.2,
        status: "needs_review",
        reason: "low",
        snippetPreview: "",
        validationWarnings: [],
        createdAt: "2026-12-01T00:00:00.000Z",
      },
    },
    {
      ok: false,
      blockedByPrivacy: true,
      privacyReason: "检测到疑似明文密码",
    },
  ]);

  assert.equal(summary.archivedCount, 1);
  assert.equal(summary.reviewCount, 1);
  assert.equal(summary.firstError, "检测到疑似明文密码");
});

test("Chain C profile IPC module strictly excludes AI and network imports", () => {
  const source = readFileSync(
    join(process.cwd(), "src/main/ipc/profile.ts"),
    "utf-8"
  );
  assert.doesNotMatch(source, /aiEngine|ocrEngine|fetch\(|https?:\/\//);
});
