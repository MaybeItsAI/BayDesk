import test from "node:test";
import assert from "node:assert/strict";
import { createServer, type AddressInfo } from "node:net";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createBackupPayload } from "../src/main/backup.ts";
import {
  commitPendingNoticeDecisions,
  ingestPluginNoticeSubmission,
  parseNoticeLocally,
} from "../src/main/noticeProcessor.ts";
import { PluginSecretStore } from "../src/main/plugins/secretStore.ts";
import { BayDeskStore, type SecretCipher } from "../src/main/store.ts";
import {
  extractBodyStructureFromFetch,
  selectBestTextParts,
} from "../plugins/campus-mail/src/bodyStructure.ts";
import {
  getMergedTlsCaCertificates,
  ReadOnlyImapClient,
  type ImapExamineResult,
  type ImapFolderInfo,
  type MailHeaderSummary,
  type MailTransport,
} from "../plugins/campus-mail/src/imapClient.ts";
import {
  DEFAULT_FILTER_CONFIG,
  isSourceAllowedForCloudAi,
  matchesLocalHeaderFilter,
} from "../plugins/campus-mail/src/mailFilter.ts";
import {
  decodeModifiedUtf7,
  decodeRfc2047Header,
  parseRawMimeMessage,
} from "../plugins/campus-mail/src/mimeParser.ts";
import {
  makeCursorKey,
  runMailSync,
  type FolderSyncCursor,
} from "../plugins/campus-mail/src/syncEngine.ts";

const NOOP_UNAVAILABLE_CIPHER: SecretCipher = {
  isAvailable: () => false,
  encrypt: () => {
    throw new Error("unavailable");
  },
  decrypt: () => {
    throw new Error("unavailable");
  },
};

const TEST_ENCRYPT_CIPHER: SecretCipher = {
  isAvailable: () => true,
  encrypt: (v) => Buffer.from(`SEALED::${v}`).toString("base64"),
  decrypt: (b) => Buffer.from(b, "base64").toString("utf-8").replace(/^SEALED::/, ""),
};

/**
 * Test-only in-memory MailTransport (lives strictly in tests/, never bundled in production .bdpkg).
 */
class InMemoryTestTransport implements MailTransport {
  private selectedFolder = "INBOX";
  private readonly folders = new Map<
    string,
    {
      rawName: string;
      displayName: string;
      isSpamCandidate: boolean;
      uidValidity: number;
      messages: Array<{
        uid: number;
        from: string;
        subject: string;
        date: string;
        messageId: string;
        body: string;
      }>;
    }
  >([
    [
      "INBOX",
      {
        rawName: "INBOX",
        displayName: "收件箱 (INBOX)",
        isSpamCandidate: false,
        uidValidity: 1001,
        messages: [
          {
            uid: 101,
            from: "promo@mall.example.com",
            subject: "双十二校园大促优惠券限时领取",
            date: "2026-12-01 08:00:00 +0800",
            messageId: "<promo-101@mall.example.com>",
            body: "广告内容",
          },
          {
            uid: 102,
            from: "教务处 <jwc@gbu.edu.cn>",
            subject: "【考试通知】《数据结构》期末考试安排",
            date: "2026-12-01 09:30:00 +0800",
            messageId: "<exam-ds-102@gbu.edu.cn>",
            body: "《数据结构》期末考试将于 2026-12-18 09:00-11:00 在教学楼 A201 举行。",
          },
          {
            uid: 103,
            from: "学生科创中心 <activity@gbu.edu.cn>",
            subject: "校园黑客松活动通知",
            date: "2026-12-01 11:00:00 +0800",
            messageId: "<hackathon-103@gbu.edu.cn>",
            body: "报名截止时间为明天 23:59。正式比赛将于下周一 09:00-17:00 在产研楼大厅举行。",
          },
          {
            uid: 104,
            from: "学术报告办公室 <lecture@gbu.edu.cn>",
            subject: "【学术讲座】人工智能前沿与大模型系统讲座",
            date: "2026-12-01 14:00:00 +0800",
            messageId: "<lecture-ai-104@gbu.edu.cn>",
            body: "本周五 14:30-16:30 在产研楼报告厅举办人工智能前沿与大模型系统讲座。",
          },
          {
            uid: 105,
            from: "学术报告办公室 <lecture@gbu.edu.cn>",
            subject: "【改期通知】人工智能前沿与大模型系统讲座",
            date: "2026-12-02 10:00:00 +0800",
            messageId: "<lecture-ai-resched-105@gbu.edu.cn>",
            body: "讲座时间调整至 2026-12-06 15:00-17:00，地点产研楼报告厅。",
          },
        ],
      },
    ],
  ]);

  async connect(): Promise<void> {}

  async listFolders(): Promise<ImapFolderInfo[]> {
    return Array.from(this.folders.values()).map((f) => ({
      rawName: f.rawName,
      displayName: f.displayName,
      attributes: f.isSpamCandidate ? ["\\Junk"] : [],
      isSpamCandidate: f.isSpamCandidate,
    }));
  }

  async examine(folder: string): Promise<ImapExamineResult> {
    this.selectedFolder = folder;
    const f = this.folders.get(folder) ?? this.folders.get("INBOX")!;
    const maxUid = f.messages.reduce((m, item) => Math.max(m, item.uid), 0);
    return { folder: f.rawName, uidValidity: f.uidValidity, uidNext: maxUid + 1, exists: f.messages.length };
  }

  async searchUidsAfter(lastUid: number): Promise<number[]> {
    const f = this.folders.get(this.selectedFolder)!;
    return f.messages.filter((m) => m.uid > lastUid).map((m) => m.uid);
  }

  async searchRecentUids(limit: number): Promise<number[]> {
    const f = this.folders.get(this.selectedFolder)!;
    return f.messages.map((m) => m.uid).slice(-Math.max(1, limit));
  }

  async fetchHeadersPeek(uids: readonly number[]): Promise<MailHeaderSummary[]> {
    const set = new Set(uids);
    const f = this.folders.get(this.selectedFolder)!;
    return f.messages
      .filter((m) => set.has(m.uid))
      .map((m) => ({
        uid: m.uid,
        from: m.from,
        subject: m.subject,
        date: m.date,
        messageId: m.messageId,
      }));
  }

  async fetchBodyPeek(uid: number): Promise<string> {
    const f = this.folders.get(this.selectedFolder)!;
    return f.messages.find((m) => m.uid === uid)?.body ?? "";
  }

  async disconnect(): Promise<void> {}
}

test("MIME, Modified UTF-7, BODYSTRUCTURE, and merged TLS CA helper work accurately", () => {
  assert.equal(decodeModifiedUtf7("&V4NXPpCuTvY-"), "垃圾邮件");
  assert.equal(decodeModifiedUtf7("&g0l6P3ux-"), "草稿箱");
  assert.equal(decodeModifiedUtf7("INBOX"), "INBOX");

  const b64Subject = Buffer.from("【讲座】系统架构前沿", "utf-8").toString("base64");
  assert.equal(decodeRfc2047Header(`=?UTF-8?B?${b64Subject}?=`), "【讲座】系统架构前沿");

  const rawMultipart = [
    `From: =?UTF-8?B?${Buffer.from("教务处", "utf-8").toString("base64")}?= <jwc@gbu.edu.cn>`,
    `Subject: =?UTF-8?B?${b64Subject}?=`,
    "Date: Tue, 01 Dec 2026 09:00:00 +0800",
    "Message-ID: <mime-test-1@gbu.edu.cn>",
    'Content-Type: multipart/alternative; boundary="bd-part"',
    "",
    "--bd-part",
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from("本周五 14:00-16:00 在教学楼 B102 举行学术讲座。", "utf-8").toString("base64"),
    "--bd-part--",
  ].join("\r\n");

  const parsed = parseRawMimeMessage(rawMultipart);
  assert.match(parsed.from, /教务处/);
  assert.equal(parsed.subject, "【讲座】系统架构前沿");
  assert.match(parsed.bodyText, /本周五 14:00-16:00/);

  // BODYSTRUCTURE selects 1.1 text/plain & 1.2 text/html while skipping part 2 (15MB PDF attachment)
  const bsLine =
    '* 2 FETCH (UID 11 RFC822.SIZE 15729999 BODYSTRUCTURE (((("TEXT" "PLAIN" ("CHARSET" "UTF-8") NIL NIL "BASE64" 180 4 NIL NIL NIL)("TEXT" "HTML" ("CHARSET" "UTF-8") NIL NIL "BASE64" 320 6 NIL NIL NIL) "ALTERNATIVE" ("BOUNDARY" "alt"))("APPLICATION" "PDF" ("NAME" "slides.pdf") NIL NIL "BASE64" 15728640 NIL ("ATTACHMENT" ("FILENAME" "slides.pdf")) NIL) "MIXED" ("BOUNDARY" "mix")))';
  const struct = extractBodyStructureFromFetch(bsLine, []);
  const selected = selectBestTextParts(struct);
  assert.equal(selected.plain?.section, "1.1.1");
  assert.equal(selected.html?.section, "1.1.2");

  const ca = getMergedTlsCaCertificates();
  if (ca !== undefined) {
    assert.ok(Array.isArray(ca) && ca.length > 0);
  }
});

test("ReadOnlyImapClient uses single-line quoted LOGIN, EXAMINE+BODY.PEEK, BODYSTRUCTURE attachment skipping, and redacts auth code on error", async () => {
  const receivedCommands: string[] = [];
  const plainBodyB64 = Buffer.from(
    "明天 15:00-16:30 在产研楼 301 举行系统安全讲座。",
    "utf-8"
  ).toString("base64");

  const promoHeader = [
    "From: promo@ads.example",
    "Subject: =?UTF-8?B?" + Buffer.from("促销优惠券", "utf-8").toString("base64") + "?=",
    "Date: Tue, 01 Dec 2026 09:00:00 +0800",
    "Message-ID: <imap-10@ads.example>",
    "",
  ].join("\r\n");

  const lectureHeader = [
    "From: lecture@gbu.edu.cn",
    `Subject: =?UTF-8?B?${Buffer.from("【学术讲座】系统安全", "utf-8").toString("base64")}?=`,
    "Date: Tue, 01 Dec 2026 10:00:00 +0800",
    "Message-ID: <imap-11@gbu.edu.cn>",
    "",
  ].join("\r\n");

  const server = createServer((socket) => {
    socket.write("* OK Mock Tencent Exmail IMAP4rev1 ready\r\n");
    let buf = "";

    socket.on("data", (chunk) => {
      buf += chunk.toString("latin1");
      while (buf.includes("\r\n")) {
        const idx = buf.indexOf("\r\n");
        const line = buf.slice(0, idx);
        buf = buf.slice(idx + 2);

        const sp = line.indexOf(" ");
        const tag = line.slice(0, sp);
        const cmd = line.slice(sp + 1);
        receivedCommands.push(cmd);

        if (cmd.startsWith("LOGIN ")) {
          if (cmd.includes("bad-secret-code")) {
            socket.write(`${tag} NO LOGIN failed for bad-secret-code\r\n`);
          } else {
            socket.write(`${tag} OK LOGIN completed\r\n`);
          }
        } else if (cmd.startsWith("LIST ")) {
          socket.write('* LIST (\\HasNoChildren) "/" "INBOX"\r\n');
          socket.write('* LIST (\\Junk) "/" "&V4NXPpCuTvY-"\r\n');
          socket.write(`${tag} OK LIST completed\r\n`);
        } else if (cmd.startsWith("EXAMINE ")) {
          socket.write("* 2 EXISTS\r\n");
          socket.write("* OK [UIDVALIDITY 778899] UIDs valid\r\n");
          socket.write("* OK [UIDNEXT 12] Predicted next UID\r\n");
          socket.write(`${tag} OK [READ-ONLY] EXAMINE completed\r\n`);
        } else if (cmd.startsWith("UID SEARCH ")) {
          socket.write("* SEARCH 10 11\r\n");
          socket.write(`${tag} OK SEARCH completed\r\n`);
        } else if (cmd.includes("BODY.PEEK[HEADER.FIELDS")) {
          const b10 = Buffer.from(promoHeader, "latin1");
          const b11 = Buffer.from(lectureHeader, "latin1");
          socket.write(
            `* 1 FETCH (UID 10 BODY[HEADER.FIELDS (FROM SUBJECT DATE MESSAGE-ID)] {${b10.length}}\r\n`
          );
          socket.write(b10);
          socket.write(")\r\n");
          socket.write(
            `* 2 FETCH (UID 11 BODY[HEADER.FIELDS (FROM SUBJECT DATE MESSAGE-ID)] {${b11.length}}\r\n`
          );
          socket.write(b11);
          socket.write(")\r\n");
          socket.write(`${tag} OK FETCH completed\r\n`);
        } else if (cmd.includes("RFC822.SIZE BODYSTRUCTURE")) {
          // Email with a huge 20MB PDF attachment at part 2 and text/plain at part 1.1
          socket.write(
            '* 2 FETCH (UID 11 RFC822.SIZE 20971520 BODYSTRUCTURE ((("TEXT" "PLAIN" ("CHARSET" "UTF-8") NIL NIL "BASE64" 96 2 NIL NIL NIL)("TEXT" "HTML" ("CHARSET" "UTF-8") NIL NIL "BASE64" 180 4 NIL NIL NIL) "ALTERNATIVE" ("BOUNDARY" "a"))("APPLICATION" "PDF" ("NAME" "huge.pdf") NIL NIL "BASE64" 20971000 NIL ("ATTACHMENT" ("FILENAME" "huge.pdf")) NIL) "MIXED" ("BOUNDARY" "m")))\r\n'
          );
          socket.write(`${tag} OK FETCH completed\r\n`);
        } else if (cmd.includes("BODY.PEEK[1.1]")) {
          const b = Buffer.from(plainBodyB64, "latin1");
          socket.write(`* 2 FETCH (UID 11 BODY[1.1] {${b.length}}\r\n`);
          socket.write(b);
          socket.write(")\r\n");
          socket.write(`${tag} OK FETCH completed\r\n`);
        } else if (cmd === "LOGOUT") {
          socket.write("* BYE logging out\r\n");
          socket.write(`${tag} OK LOGOUT completed\r\n`);
          socket.end();
        } else {
          socket.write(`${tag} BAD unsupported: ${cmd}\r\n`);
        }
      }
    });
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;

  const client = new ReadOnlyImapClient({
    host: "127.0.0.1",
    port,
    username: "student@gbu.edu.cn",
    password: 'mock-auth-"quote"-code',
    useTls: false,
  });

  try {
    await client.connect();
    // Assert single-line quoted LOGIN (escaped quotes, ZERO literal {len} login)
    assert.equal(
      receivedCommands[0],
      'LOGIN "student@gbu.edu.cn" "mock-auth-\\"quote\\"-code"'
    );

    const folders = await client.listFolders();
    assert.equal(folders.length, 2);
    assert.equal(folders[1].displayName, "垃圾邮件");
    assert.equal(folders[1].isSpamCandidate, true);

    const cursors: Record<string, FolderSyncCursor> = {
      [makeCursorKey("student@gbu.edu.cn", "INBOX")]: {
        account: "student@gbu.edu.cn",
        folder: "INBOX",
        uidValidity: 778899,
        lastUid: 9,
        initializedAt: "2026-12-01T00:00:00.000Z",
      },
    };
    const submittedTexts: string[] = [];
    const report = await runMailSync(client, {
      account: "student@gbu.edu.cn",
      folders: ["INBOX"],
      mode: "incremental",
      filter: DEFAULT_FILTER_CONFIG,
      cursors,
      onSaveCursor: async (k, c) => {
        cursors[k] = c;
      },
      onSubmitNotice: async (sub) => {
        submittedTexts.push(sub.rawText ?? "");
        return {
          ok: true,
          persisted: true,
          acceptedCount: 1,
          deduplicatedCount: 0,
          candidateIds: ["cand-1"],
        };
      },
    });
    await client.disconnect();

    assert.equal(report.ok, true);
    assert.equal(report.scannedHeaders, 2);
    assert.equal(report.fetchedBodies, 1);
    assert.match(submittedTexts[0] ?? "", /系统安全讲座/);
    // Verify strictly EXAMINE + BODY.PEEK[1.1]; NEVER SELECT, NEVER BODY[], NEVER full BODY.PEEK[] or part 2
    assert.equal(receivedCommands.some((c) => c.startsWith("SELECT ")), false);
    assert.equal(receivedCommands.some((c) => /(?<!PEEK)BODY\[/.test(c)), false);
    assert.equal(receivedCommands.some((c) => c.includes("BODY.PEEK[1.1]")), true);
    assert.equal(receivedCommands.some((c) => c.includes("BODY.PEEK[]")), false);
    assert.equal(receivedCommands.some((c) => c.includes("BODY.PEEK[2]")), false);

    // Verify failed LOGIN error never leaks auth code
    const badClient = new ReadOnlyImapClient({
      host: "127.0.0.1",
      port,
      username: "student@gbu.edu.cn",
      password: "bad-secret-code",
      useTls: false,
    });
    await assert.rejects(
      () => badClient.connect(),
      (err: Error) => {
        assert.equal(err.message.includes("bad-secret-code"), false);
        assert.match(err.message, /\*\*\*REDACTED\*\*\*/);
        return true;
      }
    );
    await badClient.disconnect().catch(() => undefined);
  } finally {
    await client.disconnect().catch(() => undefined);
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("ReadOnlyImapClient handles missing UIDNEXT, tail sequence searchRecentUids without UID SEARCH ALL, and oversized RFC822.SIZE fallback cap", async () => {
  const receivedCommands: string[] = [];

  const server = createServer((socket) => {
    socket.write("* OK IMAP without UIDNEXT ready\r\n");
    let buf = "";
    socket.on("data", (chunk) => {
      buf += chunk.toString("latin1");
      while (buf.includes("\r\n")) {
        const idx = buf.indexOf("\r\n");
        const line = buf.slice(0, idx);
        buf = buf.slice(idx + 2);
        const sp = line.indexOf(" ");
        const tag = line.slice(0, sp);
        const cmd = line.slice(sp + 1);
        receivedCommands.push(cmd);

        if (cmd.startsWith("LOGIN ")) {
          socket.write(`${tag} OK LOGIN ok\r\n`);
        } else if (cmd === 'EXAMINE "INBOX"') {
          // Deliberately OMIT [UIDNEXT ...]
          socket.write("* 100 EXISTS\r\n");
          socket.write("* OK [UIDVALIDITY 4242]\r\n");
          socket.write(`${tag} OK [READ-ONLY] EXAMINE ok\r\n`);
        } else if (cmd === 'EXAMINE "EMPTY"') {
          socket.write("* 0 EXISTS\r\n");
          socket.write("* OK [UIDVALIDITY 4243]\r\n");
          socket.write(`${tag} OK [READ-ONLY] EXAMINE ok\r\n`);
        } else if (cmd === "FETCH 100 (UID)") {
          socket.write("* 100 FETCH (UID 508)\r\n");
          socket.write(`${tag} OK FETCH ok\r\n`);
        } else if (cmd === "FETCH 98:100 (UID)") {
          socket.write("* 98 FETCH (UID 506)\r\n");
          socket.write("* 99 FETCH (UID 507)\r\n");
          socket.write("* 100 FETCH (UID 508)\r\n");
          socket.write(`${tag} OK FETCH ok\r\n`);
        } else if (cmd === "UID FETCH 508 (UID RFC822.SIZE BODYSTRUCTURE)") {
          // Missing BODYSTRUCTURE + oversized 10MB RFC822.SIZE -> must trigger bounded partial fetch
          socket.write("* 100 FETCH (UID 508 RFC822.SIZE 10485760)\r\n");
          socket.write(`${tag} OK FETCH ok\r\n`);
        } else if (cmd === "UID FETCH 508 (UID BODY.PEEK[TEXT]<0.1024>)") {
          const snippet = Buffer.from("截断保护正文片段", "utf-8");
          socket.write(`* 100 FETCH (UID 508 BODY[TEXT]<0> {${snippet.length}}\r\n`);
          socket.write(snippet);
          socket.write(")\r\n");
          socket.write(`${tag} OK FETCH ok\r\n`);
        } else if (cmd === "LOGOUT") {
          socket.write(`${tag} OK BYE\r\n`);
          socket.end();
        } else {
          socket.write(`${tag} BAD unexpected: ${cmd}\r\n`);
        }
      }
    });
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;

  const client = new ReadOnlyImapClient({
    host: "127.0.0.1",
    port,
    username: "stu@gbu.edu.cn",
    password: "pw",
    useTls: false,
    maxBodyBytes: 1024,
  });

  try {
    await client.connect();

    // 1. Missing UIDNEXT on non-empty folder -> FETCH 100 (UID) -> uidNext = 509
    const ex = await client.examine("INBOX");
    assert.equal(ex.exists, 100);
    assert.equal(ex.uidNext, 509);
    assert.equal(receivedCommands.includes("FETCH 100 (UID)"), true);

    // 2. searchRecentUids(3) -> FETCH 98:100 (UID), NEVER UID SEARCH ALL
    const recent = await client.searchRecentUids(3);
    assert.deepEqual(recent, [506, 507, 508]);
    assert.equal(receivedCommands.includes("FETCH 98:100 (UID)"), true);
    assert.equal(receivedCommands.some((c) => c.includes("SEARCH ALL")), false);

    // 3. Oversized email without BODYSTRUCTURE -> bounded BODY.PEEK[TEXT]<0.1024>, NEVER BODY.PEEK[]
    const body = await client.fetchBodyPeek(508);
    assert.equal(body, "截断保护正文片段");
    assert.equal(
      receivedCommands.includes("UID FETCH 508 (UID BODY.PEEK[TEXT]<0.1024>)"),
      true
    );
    assert.equal(receivedCommands.some((c) => c.includes("BODY.PEEK[]")), false);

    // 4. Empty folder without UIDNEXT -> uidNext = 1 and searchRecentUids returns [] with no FETCH
    const emptyEx = await client.examine("EMPTY");
    assert.equal(emptyEx.uidNext, 1);
    assert.deepEqual(await client.searchRecentUids(20), []);
  } finally {
    await client.disconnect().catch(() => undefined);
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("noticeProcessor resolves relative dates from email sentAt, splits dual registration+activity notices, and matches reschedules", async () => {
  const dir = mkdtempSync(join(tmpdir(), "baydesk-mail-parse-"));
  try {
    const store = new BayDeskStore(dir, TEST_ENCRYPT_CIPHER, "0.1.0");

    const dualItems = parseNoticeLocally(
      "主题：校园黑客松活动通知\n报名截止时间为明天 23:59。正式比赛将于下周一 09:00-17:00 在产研楼大厅举行。",
      [],
      store.getEventTags(),
      "2026-12-01"
    );
    assert.equal(dualItems.length, 2);
    assert.equal(dualItems[0].parsed.due_datetime, "2026-12-02 23:59");
    assert.equal(dualItems[1].parsed.start_datetime, "2026-12-07 09:00");
    assert.equal(dualItems[1].parsed.end_datetime, "2026-12-07 17:00");

    const ack1 = await ingestPluginNoticeSubmission({
      store,
      pluginId: "edu.gbu.campus-mail",
      isStillEligible: () => true,
      submission: {
        sourceId: "imap:stu:INBOX:1001:104",
        sourceLabel: "校园邮箱 · lecture@gbu.edu.cn",
        sentAt: "2026-12-01",
        rawText: "主题：人工智能前沿与大模型系统讲座\n本周五 14:30-16:30 在产研楼报告厅举行。",
        allowCloudAi: false,
      },
    });
    assert.equal(ack1.ok, true);
    assert.equal(ack1.acceptedCount, 1);

    const lectureCand = store.getPendingNoticeCandidates()[0];
    assert.equal(lectureCand.draft.dueDatetime, "2026-12-04 14:30");

    const commit1 = commitPendingNoticeDecisions(store, [
      { candidateId: lectureCand.id, action: "create", draft: lectureCand.draft },
    ]);
    const lectureTaskId = commit1.tasks[0].id;

    const ack2 = await ingestPluginNoticeSubmission({
      store,
      pluginId: "edu.gbu.campus-mail",
      isStillEligible: () => true,
      submission: {
        sourceId: "imap:stu:INBOX:1001:105",
        sourceLabel: "校园邮箱 · lecture@gbu.edu.cn",
        sentAt: "2026-12-02",
        rawText:
          "主题：【改期通知】人工智能前沿与大模型系统讲座\n原定本周五的讲座时间调整至 2026-12-06 15:00-17:00，地点产研楼报告厅。",
        allowCloudAi: false,
      },
    });
    assert.equal(ack2.acceptedCount, 1);

    const reschedCand = store.getPendingNoticeCandidates()[0];
    assert.equal(reschedCand.matchedExisting?.taskId, lectureTaskId);
    assert.equal(reschedCand.matchedExisting?.isDateChanged, true);

    const commitUpdate = commitPendingNoticeDecisions(store, [
      {
        candidateId: reschedCand.id,
        action: "update",
        draft: reschedCand.draft,
        targetTaskId: lectureTaskId,
      },
    ]);
    assert.equal(commitUpdate.updatedCount, 1);
    assert.equal(
      store.getTasks().find((t) => t.id === lectureTaskId)?.dueDatetime,
      "2026-12-06 15:00"
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("syncEngine advances cursor only after host ACK, handles UIDVALIDITY bounded reconciliation, and gates Cloud AI consent", async () => {
  const dir = mkdtempSync(join(tmpdir(), "baydesk-mail-cursor-"));
  try {
    const store = new BayDeskStore(dir, TEST_ENCRYPT_CIPHER, "0.1.0");
    const transport = new InMemoryTestTransport();

    assert.equal(isSourceAllowedForCloudAi("lecture@gbu.edu.cn", "INBOX", []), false);
    assert.equal(
      isSourceAllowedForCloudAi("lecture@gbu.edu.cn", "INBOX", ["lecture@gbu.edu.cn"]),
      true
    );
    assert.equal(
      matchesLocalHeaderFilter(
        { from: "promo@ads.example", subject: "双十二促销优惠券" },
        DEFAULT_FILTER_CONFIG
      ).matched,
      false
    );

    const cursors: Record<string, FolderSyncCursor> = {};
    const firstReport = await runMailSync(transport, {
      account: "stu@gbu.edu.cn",
      folders: ["INBOX"],
      mode: "incremental",
      filter: DEFAULT_FILTER_CONFIG,
      cursors,
      onSaveCursor: async (k, c) => {
        cursors[k] = c;
      },
      onSubmitNotice: async () => {
        throw new Error("Should not submit historical mail on initial baseline");
      },
    });
    assert.deepEqual(firstReport.initializedBaselineFolders, ["INBOX"]);
    assert.equal(cursors[makeCursorKey("stu@gbu.edu.cn", "INBOX")].lastUid, 105);

    const inboxKey = makeCursorKey("stu@gbu.edu.cn", "INBOX");
    cursors[inboxKey] = { ...cursors[inboxKey], lastUid: 101 };
    let submitAttempts = 0;
    const partialReport = await runMailSync(transport, {
      account: "stu@gbu.edu.cn",
      folders: ["INBOX"],
      mode: "incremental",
      filter: DEFAULT_FILTER_CONFIG,
      cursors,
      onSaveCursor: async (k, c) => {
        cursors[k] = c;
      },
      onSubmitNotice: async (sub) => {
        submitAttempts += 1;
        if (submitAttempts === 2) {
          return {
            ok: false,
            persisted: false,
            acceptedCount: 0,
            deduplicatedCount: 0,
            candidateIds: [],
            error: "模拟磁盘写入中断",
          };
        }
        return ingestPluginNoticeSubmission({
          store,
          pluginId: "edu.gbu.campus-mail",
          submission: sub,
          isStillEligible: () => true,
        });
      },
    });
    assert.equal(partialReport.ok, false);
    assert.equal(cursors[inboxKey].lastUid, 102);

    const resumeReport = await runMailSync(transport, {
      account: "stu@gbu.edu.cn",
      folders: ["INBOX"],
      mode: "incremental",
      filter: DEFAULT_FILTER_CONFIG,
      cursors,
      onSaveCursor: async (k, c) => {
        cursors[k] = c;
      },
      onSubmitNotice: (sub) =>
        ingestPluginNoticeSubmission({
          store,
          pluginId: "edu.gbu.campus-mail",
          submission: sub,
          isStillEligible: () => true,
        }),
    });
    assert.equal(resumeReport.ok, true);
    assert.equal(cursors[inboxKey].lastUid, 105);

    cursors[inboxKey] = { ...cursors[inboxKey], uidValidity: 9999 };
    const reconcileReport = await runMailSync(transport, {
      account: "stu@gbu.edu.cn",
      folders: ["INBOX"],
      mode: "incremental",
      uidValidityReconcileLimit: 2,
      filter: DEFAULT_FILTER_CONFIG,
      cursors,
      onSaveCursor: async (k, c) => {
        cursors[k] = c;
      },
      onSubmitNotice: (sub) =>
        ingestPluginNoticeSubmission({
          store,
          pluginId: "edu.gbu.campus-mail",
          submission: sub,
          isStillEligible: () => true,
        }),
    });
    assert.equal(reconcileReport.uidValidityResets, 1);
    assert.equal(reconcileReport.scannedHeaders, 2);
    assert.equal(reconcileReport.submittedAccepted, 0);
    assert.ok(reconcileReport.submittedDeduplicated >= 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("PluginSecretStore encrypts on disk when available, uses session-only memory when unavailable, redacts logs, and never leaks into backups", () => {
  const dir = mkdtempSync(join(tmpdir(), "baydesk-secret-sec-"));
  try {
    const sec1 = new PluginSecretStore(join(dir, "enc-plugins"), TEST_ENCRYPT_CIPHER);
    const saved1 = sec1.setSecret("edu.gbu.campus-mail", "authCode", "super-secret-auth-9988");
    assert.equal(saved1.storageMode, "encrypted");

    const diskPath = join(dir, "enc-plugins", "data", "edu.gbu.campus-mail", "secrets.json");
    assert.equal(existsSync(diskPath), true);
    assert.equal(readFileSync(diskPath, "utf-8").includes("super-secret-auth-9988"), false);
    assert.equal(
      sec1.redactSecrets("Error with super-secret-auth-9988 failed"),
      "Error with ***REDACTED*** failed"
    );

    const sec1Reloaded = new PluginSecretStore(join(dir, "enc-plugins"), TEST_ENCRYPT_CIPHER);
    assert.equal(
      sec1Reloaded.getSecret("edu.gbu.campus-mail", "authCode").value,
      "super-secret-auth-9988"
    );

    const secSession = new PluginSecretStore(join(dir, "session-plugins"), NOOP_UNAVAILABLE_CIPHER);
    assert.equal(
      secSession.setSecret("edu.gbu.campus-mail", "authCode", "session-only-code-7766").storageMode,
      "session-only"
    );
    assert.equal(
      existsSync(join(dir, "session-plugins", "data", "edu.gbu.campus-mail", "secrets.json")),
      false
    );
    const secSessionRestart = new PluginSecretStore(
      join(dir, "session-plugins"),
      NOOP_UNAVAILABLE_CIPHER
    );
    assert.equal(secSessionRestart.getSecret("edu.gbu.campus-mail", "authCode").value, null);

    const store = new BayDeskStore(dir, TEST_ENCRYPT_CIPHER, "0.1.0");
    const backup = JSON.stringify(
      createBackupPayload(store.getSnapshot(), { includeSensitiveProfile: true })
    );
    assert.equal(backup.includes("super-secret-auth-9988"), false);
    assert.equal(backup.includes("session-only-code-7766"), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
