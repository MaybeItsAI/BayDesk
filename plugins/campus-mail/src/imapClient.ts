import { connect as netConnect, type Socket } from "node:net";
import * as tls from "node:tls";
import {
  extractBodyStructureFromFetch,
  selectBestTextParts,
  type ImapBodyPartInfo,
} from "./bodyStructure.ts";
import {
  getMergedTlsCaCertificates,
  ImapLineFramer,
  parseHeaderSummariesFromFetch,
  parseListFolders,
  parseUidsFromFetchLines,
  parseUidsFromSearchLines,
  quoteImapString,
  type ImapExamineResult,
  type ImapFolderInfo,
  type MailHeaderSummary,
  type ParsedImapLine,
} from "./imapProtocol.ts";
import { decodePartBody, parseRawMimeMessage, stripHtmlToText } from "./mimeParser.ts";

export {
  getMergedTlsCaCertificates,
  quoteImapString,
  type ImapExamineResult,
  type ImapFolderInfo,
  type MailHeaderSummary,
};

export const MAX_TEXT_PART_BYTES = 512 * 1024;
export const MAX_FULL_RFC822_FALLBACK_BYTES = 512 * 1024;

export interface MailTransport {
  connect(): Promise<void>;
  listFolders(): Promise<ImapFolderInfo[]>;
  examine(folder: string): Promise<ImapExamineResult>;
  searchUidsAfter(lastUid: number): Promise<number[]>;
  searchRecentUids(limit: number): Promise<number[]>;
  fetchHeadersPeek(uids: readonly number[]): Promise<MailHeaderSummary[]>;
  fetchBodyPeek(uid: number): Promise<string>;
  disconnect(): Promise<void>;
}

export interface ImapConnectionConfig {
  host: string;
  port: number;
  username: string;
  password: string;
  useTls?: boolean;
  rejectUnauthorized?: boolean;
  timeoutMs?: number;
  maxBodyBytes?: number;
}

interface ActiveCommand {
  tag: string;
  lines: ParsedImapLine[];
  resolve: (res: { status: string; message: string; lines: ParsedImapLine[] }) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

/**
 * Pure Node read-only IMAP4rev1 client over TLS (e.g. Tencent Exmail imap.exmail.qq.com:993).
 * Strictly uses EXAMINE (never SELECT) and BODY.PEEK (never BODY[]) so unread flags are preserved.
 */
export class ReadOnlyImapClient implements MailTransport {
  private readonly cfg: ImapConnectionConfig;
  private readonly framer = new ImapLineFramer();
  private socket: Socket | tls.TLSSocket | null = null;
  private tagCounter = 0;
  private activeCmd: ActiveCommand | null = null;
  private greetingWaiter: {
    resolve: () => void;
    reject: (err: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  } | null = null;
  private closed = false;
  private currentFolderExists = 0;

  constructor(cfg: ImapConnectionConfig) {
    this.cfg = cfg;
  }

  private get timeoutMs(): number {
    return this.cfg.timeoutMs ?? 20_000;
  }

  private get maxBodyBytes(): number {
    return this.cfg.maxBodyBytes ?? MAX_TEXT_PART_BYTES;
  }

  private sanitizeSecret(text: string): string {
    return this.cfg.password ? text.split(this.cfg.password).join("***REDACTED***") : text;
  }

  private rejectInFlight(err: Error): void {
    const safeErr = new Error(this.sanitizeSecret(err.message));
    if (this.greetingWaiter) {
      clearTimeout(this.greetingWaiter.timer);
      const w = this.greetingWaiter;
      this.greetingWaiter = null;
      w.reject(safeErr);
    }
    if (this.activeCmd) {
      clearTimeout(this.activeCmd.timer);
      const cmd = this.activeCmd;
      this.activeCmd = null;
      cmd.reject(safeErr);
    }
  }

  private handleCompleteLine(line: ParsedImapLine): void {
    const text = line.text;
    if (this.greetingWaiter) {
      if (text.startsWith("* OK") || text.startsWith("* PREAUTH")) {
        clearTimeout(this.greetingWaiter.timer);
        const w = this.greetingWaiter;
        this.greetingWaiter = null;
        w.resolve();
        return;
      }
      if (text.startsWith("* BYE")) {
        this.rejectInFlight(new Error(`IMAP 服务器拒绝连接：${text}`));
      }
      return;
    }

    const cmd = this.activeCmd;
    if (!cmd) return;

    const tagPrefix = `${cmd.tag} `;
    if (text.startsWith(tagPrefix)) {
      const rest = text.slice(tagPrefix.length).trim();
      const spaceIdx = rest.indexOf(" ");
      const status = (spaceIdx === -1 ? rest : rest.slice(0, spaceIdx)).toUpperCase();
      const message = spaceIdx === -1 ? "" : rest.slice(spaceIdx + 1).trim();
      clearTimeout(cmd.timer);
      this.activeCmd = null;
      if (status === "OK") {
        cmd.resolve({ status, message, lines: cmd.lines });
      } else {
        const safeMsg = this.sanitizeSecret(message || "请检查账号、授权码或文件夹");
        cmd.reject(new Error(`IMAP 命令失败（${status}）：${safeMsg}`));
      }
      return;
    }

    cmd.lines.push(line);
  }

  private sendCommand(
    commandText: string
  ): Promise<{ status: string; message: string; lines: ParsedImapLine[] }> {
    if (!this.socket || this.closed) {
      return Promise.reject(new Error("IMAP 连接尚未建立或已关闭。"));
    }
    if (this.activeCmd) {
      return Promise.reject(new Error("存在未完成的 IMAP 命令。"));
    }

    const tag = `B${++this.tagCounter}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.activeCmd?.tag === tag) this.activeCmd = null;
        reject(new Error("IMAP 服务器响应超时。"));
      }, this.timeoutMs);

      this.activeCmd = { tag, lines: [], resolve, reject, timer };
      this.socket!.write(`${tag} ${commandText}\r\n`);
    });
  }

  async connect(): Promise<void> {
    if (/[\r\n]/.test(this.cfg.username) || /[\r\n]/.test(this.cfg.password)) {
      throw new Error("邮箱地址或客户端授权码包含非法换行字符。");
    }

    this.closed = false;
    this.currentFolderExists = 0;
    this.framer.reset();

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.greetingWaiter = null;
        this.socket?.destroy();
        reject(new Error(`连接邮箱服务器 ${this.cfg.host}:${this.cfg.port} 超时。`));
      }, this.timeoutMs);

      this.greetingWaiter = { resolve, reject, timer };

      const useTls = this.cfg.useTls !== false;
      const ca = useTls ? getMergedTlsCaCertificates() : undefined;
      const sock = useTls
        ? tls.connect({
            host: this.cfg.host,
            port: this.cfg.port,
            servername: this.cfg.host,
            rejectUnauthorized: this.cfg.rejectUnauthorized !== false,
            ...(ca ? { ca } : {}),
          })
        : netConnect({ host: this.cfg.host, port: this.cfg.port });

      this.socket = sock;
      sock.on("data", (chunk: Buffer) => {
        this.framer.push(chunk, (line) => this.handleCompleteLine(line));
      });
      sock.on("error", (err) => {
        this.rejectInFlight(new Error(`IMAP 网络错误：${err.message}`));
      });
      sock.on("close", () => {
        this.closed = true;
        this.rejectInFlight(new Error("IMAP 连接已断开。"));
      });
    });

    // Standard single-line quoted LOGIN compatible with Tencent Exmail IMAP
    await this.sendCommand(
      `LOGIN ${quoteImapString(this.cfg.username)} ${quoteImapString(this.cfg.password)}`
    );
  }

  async listFolders(): Promise<ImapFolderInfo[]> {
    const res = await this.sendCommand('LIST "" "*"');
    return parseListFolders(res.lines);
  }

  async examine(folder: string): Promise<ImapExamineResult> {
    // Strictly read-only EXAMINE — never SELECT
    const res = await this.sendCommand(`EXAMINE ${quoteImapString(folder)}`);
    let uidValidity = 0;
    let uidNext: number | null = null;
    let exists = 0;

    const inspectText = (text: string) => {
      const uv = text.match(/\[UIDVALIDITY\s+(\d+)\]/i);
      if (uv) uidValidity = Number(uv[1]);
      const un = text.match(/\[UIDNEXT\s+(\d+)\]/i);
      if (un) uidNext = Number(un[1]);
      const ex = text.match(/^\*\s+(\d+)\s+EXISTS\b/i);
      if (ex) exists = Number(ex[1]);
    };

    for (const line of res.lines) inspectText(line.text);
    inspectText(res.message);
    this.currentFolderExists = exists;

    // Fallback when server omits [UIDNEXT N]: query newest message UID instead of defaulting to 0
    if (uidNext === null) {
      if (exists > 0) {
        const tip = await this.sendCommand(`FETCH ${exists} (UID)`);
        const tipUids = parseUidsFromFetchLines(tip.lines);
        const maxUid = tipUids.length > 0 ? tipUids[tipUids.length - 1] : 0;
        uidNext = maxUid > 0 ? maxUid + 1 : 1;
      } else {
        uidNext = 1;
      }
    }

    return { folder, uidValidity, uidNext, exists };
  }

  async searchUidsAfter(lastUid: number): Promise<number[]> {
    const startUid = Math.max(1, lastUid + 1);
    const res = await this.sendCommand(`UID SEARCH UID ${startUid}:*`);
    return parseUidsFromSearchLines(res.lines, lastUid);
  }

  async searchRecentUids(limit: number): Promise<number[]> {
    if (this.currentFolderExists <= 0) return [];
    const count = Math.max(1, Math.floor(limit));
    const startSeq = Math.max(1, this.currentFolderExists - count + 1);
    const res = await this.sendCommand(`FETCH ${startSeq}:${this.currentFolderExists} (UID)`);
    return parseUidsFromFetchLines(res.lines).slice(-count);
  }

  async fetchHeadersPeek(uids: readonly number[]): Promise<MailHeaderSummary[]> {
    if (uids.length === 0) return [];
    const res = await this.sendCommand(
      `UID FETCH ${uids.join(",")} (UID BODY.PEEK[HEADER.FIELDS (FROM SUBJECT DATE MESSAGE-ID)])`
    );
    return parseHeaderSummariesFromFetch(res.lines);
  }

  private async fetchDecodedTextPart(uid: number, part: ImapBodyPartInfo): Promise<string> {
    const partialSuffix = part.size > this.maxBodyBytes ? `<0.${this.maxBodyBytes}>` : "";
    const res = await this.sendCommand(
      `UID FETCH ${uid} (UID BODY.PEEK[${part.section}]${partialSuffix})`
    );
    for (const line of res.lines) {
      if (!/^\*\s+\d+\s+FETCH\b/i.test(line.text)) continue;
      const buf = line.literals[0];
      if (!buf) continue;
      const decoded = decodePartBody(buf.toString("latin1"), part.encoding, part.charset);
      return part.subtype === "html" ? stripHtmlToText(decoded) : decoded.trim();
    }
    return "";
  }

  async fetchBodyPeek(uid: number): Promise<string> {
    // Step 1: Inspect RFC822.SIZE + BODYSTRUCTURE so large binary attachments are never downloaded
    const meta = await this.sendCommand(`UID FETCH ${uid} (UID RFC822.SIZE BODYSTRUCTURE)`);
    let rfc822Size: number | null = null;
    let selectedParts = { plain: null as ImapBodyPartInfo | null, html: null as ImapBodyPartInfo | null };

    for (const line of meta.lines) {
      if (!/^\*\s+\d+\s+FETCH\b/i.test(line.text)) continue;
      const sizeMatch = line.text.match(/\bRFC822\.SIZE\s+(\d+)\b/i);
      if (sizeMatch) rfc822Size = Number(sizeMatch[1]);
      const struct = extractBodyStructureFromFetch(line.text, line.literals);
      if (struct) {
        selectedParts = selectBestTextParts(struct);
        break;
      }
    }

    // Step 2: Fetch ONLY text/plain (preferred) or text/html via BODY.PEEK[<section>]
    if (selectedParts.plain) {
      const text = await this.fetchDecodedTextPart(uid, selectedParts.plain);
      if (text) return text;
    }
    if (selectedParts.html) {
      const text = await this.fetchDecodedTextPart(uid, selectedParts.html);
      if (text) return text;
    }

    // Step 3: Safe fallback when BODYSTRUCTURE was absent/unparsed — enforce byte ceiling
    const fallbackCap = Math.min(this.maxBodyBytes, MAX_FULL_RFC822_FALLBACK_BYTES);
    const fetchSpec =
      rfc822Size !== null && rfc822Size > fallbackCap
        ? `BODY.PEEK[TEXT]<0.${fallbackCap}>`
        : "BODY.PEEK[]";
    const res = await this.sendCommand(`UID FETCH ${uid} (UID ${fetchSpec})`);
    for (const line of res.lines) {
      if (!/^\*\s+\d+\s+FETCH\b/i.test(line.text)) continue;
      const rawBuf = line.literals[0];
      if (!rawBuf) continue;
      if (fetchSpec === "BODY.PEEK[]") return parseRawMimeMessage(rawBuf).bodyText;
      return rawBuf.toString("utf-8").trim();
    }
    return "";
  }

  async disconnect(): Promise<void> {
    if (!this.socket || this.closed) return;
    const sock = this.socket;
    try {
      await Promise.race([
        this.sendCommand("LOGOUT").catch(() => {
          // 断开阶段忽略远端超时或关闭报错，确保尽快释放连接
        }),
        new Promise((r) => setTimeout(r, 600)),
      ]);
    } finally {
      this.closed = true;
      sock.destroy();
      this.socket = null;
    }
  }
}
