import * as tls from "node:tls";
import {
  decodeModifiedUtf7,
  decodeRfc2047Header,
  parseHeaderBlock,
} from "./mimeParser.ts";

export interface ImapFolderInfo {
  rawName: string;
  displayName: string;
  attributes: string[];
  isSpamCandidate: boolean;
}

export interface ImapExamineResult {
  folder: string;
  uidValidity: number;
  uidNext: number;
  exists: number;
}

export interface MailHeaderSummary {
  uid: number;
  from: string;
  subject: string;
  date: string;
  messageId: string;
}

export interface ParsedImapLine {
  text: string;
  literals: Buffer[];
}

type TlsWithCaGetter = typeof tls & {
  getCACertificates?: (type?: "default" | "system" | "bundled" | "extra") => string[];
};

export function quoteImapString(val: string): string {
  return `"${val.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/**
 * Merges Node's default CA bundle with OS system root certificates when supported
 * so TLS verification succeeds behind campus proxies or antivirus root CAs (e.g. Kaspersky)
 * while keeping `rejectUnauthorized: true`.
 */
export function getMergedTlsCaCertificates(): string[] | undefined {
  const getter = (tls as TlsWithCaGetter).getCACertificates;
  if (typeof getter !== "function") return undefined;
  try {
    const merged = new Set<string>([...getter("default"), ...getter("system")]);
    return merged.size > 0 ? Array.from(merged) : undefined;
  } catch {
    // 某些运行环境不支持枚举系统证书库，回退默认 CA 信任根
    return undefined;
  }
}

export function isSpamFolder(displayName: string, rawName: string, attrs: string[]): boolean {
  const joined = `${displayName} ${rawName} ${attrs.join(" ")}`.toLowerCase();
  return (
    attrs.some((a) => a.toLowerCase() === "\\junk") ||
    /(?:junk|spam|垃圾|广告|bulk)/.test(joined)
  );
}

export function parseListFolders(lines: readonly ParsedImapLine[]): ImapFolderInfo[] {
  const folders: ImapFolderInfo[] = [];
  for (const line of lines) {
    const m = line.text.match(/^\*\s+LIST\s+\(([^)]*)\)\s+(?:"[^"]*"|NIL)\s+(.+)$/i);
    if (!m) continue;
    const attrs = m[1].split(/\s+/).map((a) => a.trim()).filter(Boolean);
    let rawName = m[2].trim();
    const litRef = rawName.match(/^\{LITERAL:(\d+)\}$/);
    if (litRef) {
      rawName = line.literals[Number(litRef[1])]?.toString("latin1") ?? "";
    } else if (rawName.startsWith('"') && rawName.endsWith('"')) {
      rawName = rawName.slice(1, -1).replace(/\\(["\\])/g, "$1");
    }
    if (!rawName) continue;
    const displayName =
      rawName.toUpperCase() === "INBOX" ? "收件箱 (INBOX)" : decodeModifiedUtf7(rawName);
    folders.push({
      rawName,
      displayName,
      attributes: attrs,
      isSpamCandidate: isSpamFolder(displayName, rawName, attrs),
    });
  }
  return folders;
}

export function parseUidsFromFetchLines(lines: readonly ParsedImapLine[]): number[] {
  const uids: number[] = [];
  for (const line of lines) {
    if (!/^\*\s+\d+\s+FETCH\b/i.test(line.text)) continue;
    const m = line.text.match(/\bUID\s+(\d+)\b/i);
    if (!m) continue;
    const uid = Number(m[1]);
    if (Number.isInteger(uid) && uid > 0) uids.push(uid);
  }
  return Array.from(new Set(uids)).sort((a, b) => a - b);
}

export function parseUidsFromSearchLines(
  lines: readonly ParsedImapLine[],
  minExclusiveUid = 0
): number[] {
  const uids: number[] = [];
  for (const line of lines) {
    const m = line.text.match(/^\*\s+SEARCH\s*(.*)$/i);
    if (!m) continue;
    for (const tok of m[1].trim().split(/\s+/)) {
      const n = Number(tok);
      if (Number.isInteger(n) && n > minExclusiveUid) uids.push(n);
    }
  }
  return Array.from(new Set(uids)).sort((a, b) => a - b);
}

export function parseHeaderSummariesFromFetch(lines: readonly ParsedImapLine[]): MailHeaderSummary[] {
  const summaries: MailHeaderSummary[] = [];
  for (const line of lines) {
    if (!/^\*\s+\d+\s+FETCH\b/i.test(line.text)) continue;
    const uidMatch = line.text.match(/\bUID\s+(\d+)\b/i);
    if (!uidMatch) continue;
    const headerBuf = line.literals[0] ?? Buffer.alloc(0);
    const headers = parseHeaderBlock(headerBuf.toString("latin1"));
    summaries.push({
      uid: Number(uidMatch[1]),
      from: decodeRfc2047Header(headers["from"] ?? ""),
      subject: decodeRfc2047Header(headers["subject"] ?? ""),
      date: (headers["date"] ?? "").trim(),
      messageId: (headers["message-id"] ?? "").trim(),
    });
  }
  return summaries.sort((a, b) => a.uid - b.uid);
}

/**
 * Byte-accurate IMAP line & `{len}\r\n` literal stream framer.
 */
export class ImapLineFramer {
  private rxBuf = Buffer.alloc(0);
  private pendingLiteralBytes = 0;
  private currentLineText = "";
  private currentLiterals: Buffer[] = [];

  reset(): void {
    this.rxBuf = Buffer.alloc(0);
    this.pendingLiteralBytes = 0;
    this.currentLineText = "";
    this.currentLiterals = [];
  }

  push(chunk: Buffer, onLine: (line: ParsedImapLine) => void): void {
    this.rxBuf = Buffer.concat([this.rxBuf, chunk]);
    while (this.rxBuf.length > 0) {
      if (this.pendingLiteralBytes > 0) {
        if (this.rxBuf.length < this.pendingLiteralBytes) return;
        const lit = Buffer.from(this.rxBuf.subarray(0, this.pendingLiteralBytes));
        this.rxBuf = this.rxBuf.subarray(this.pendingLiteralBytes);
        this.pendingLiteralBytes = 0;
        this.currentLiterals.push(lit);
        this.currentLineText += `{LITERAL:${this.currentLiterals.length - 1}}`;
        continue;
      }

      const crlfIdx = this.rxBuf.indexOf("\r\n");
      if (crlfIdx === -1) return;

      const segment = this.rxBuf.subarray(0, crlfIdx).toString("latin1");
      this.rxBuf = this.rxBuf.subarray(crlfIdx + 2);

      const litMatch = segment.match(/\{(\d+)\}$/);
      if (litMatch) {
        this.currentLineText += segment.slice(0, segment.length - litMatch[0].length);
        this.pendingLiteralBytes = Number(litMatch[1]);
        continue;
      }

      const completeLine: ParsedImapLine = {
        text: this.currentLineText + segment,
        literals: this.currentLiterals,
      };
      this.currentLineText = "";
      this.currentLiterals = [];
      onLine(completeLine);
    }
  }
}
