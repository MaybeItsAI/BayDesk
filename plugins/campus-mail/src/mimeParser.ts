/**
 * Pure MIME, RFC 2047 header, and IMAP Modified UTF-7 decoding utilities
 * with zero external runtime dependencies (uses Node built-in TextDecoder).
 */

export function decodeCharsetBuffer(buf: Buffer, rawCharset?: string): string {
  const cs = (rawCharset || "utf-8").trim().toLowerCase().replace(/^["']|["']$/g, "");
  const normalized =
    cs === "gb2312" || cs === "gbk" || cs === "gb_2312-80" || cs === "x-gbk"
      ? "gb18030"
      : cs === "utf8"
        ? "utf-8"
        : cs === "us-ascii" || cs === "ascii"
          ? "utf-8"
          : cs;
  try {
    return new TextDecoder(normalized, { fatal: false }).decode(buf);
  } catch {
    return buf.toString("utf-8");
  }
}

/**
 * Decodes IMAP Modified UTF-7 folder names (RFC 3501 Section 5.1.3),
 * e.g. `&V4NXPpCuTvY-` -> `垃圾邮件`.
 */
export function decodeModifiedUtf7(input: string): string {
  let out = "";
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (ch !== "&") {
      out += ch;
      i += 1;
      continue;
    }
    const dash = input.indexOf("-", i + 1);
    if (dash === -1) {
      out += input.slice(i);
      break;
    }
    if (dash === i + 1) {
      out += "&";
      i = dash + 1;
      continue;
    }
    const b64 = input.slice(i + 1, dash).replace(/,/g, "/");
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    const bytes = Buffer.from(padded, "base64");
    // UTF-16BE decoding
    const codeUnits: number[] = [];
    for (let j = 0; j + 1 < bytes.length; j += 2) {
      codeUnits.push((bytes[j] << 8) | bytes[j + 1]);
    }
    out += String.fromCharCode(...codeUnits);
    i = dash + 1;
  }
  return out;
}

export function decodeQuotedPrintableToBuffer(input: string, isHeaderQ = false): Buffer {
  const cleaned = isHeaderQ ? input.replace(/_/g, " ") : input.replace(/=\r?\n/g, "");
  const bytes: number[] = [];
  for (let i = 0; i < cleaned.length; i += 1) {
    if (cleaned[i] === "=" && i + 2 < cleaned.length) {
      const hex = cleaned.slice(i + 1, i + 3);
      if (/^[0-9A-Fa-f]{2}$/.test(hex)) {
        bytes.push(parseInt(hex, 16));
        i += 2;
        continue;
      }
    }
    bytes.push(cleaned.charCodeAt(i) & 0xff);
  }
  return Buffer.from(bytes);
}

/**
 * Decodes RFC 2047 encoded-word header values like `=?UTF-8?B?...?=` or `=?GB18030?Q?...?=`.
 */
export function decodeRfc2047Header(raw: string): string {
  if (!raw) return "";
  // Unfold multiline headers and remove whitespace strictly between adjacent encoded words
  const unfolded = raw
    .replace(/\r?\n[ \t]+/g, " ")
    .replace(/\?=\s+=\?/g, "?==?");
  return unfolded
    .replace(/=\?([^?]+)\?([bBqQ])\?([^?]*)\?=/g, (_full, charset: string, enc: string, text: string) => {
      if (enc.toUpperCase() === "B") {
        const buf = Buffer.from(text.replace(/\s+/g, ""), "base64");
        return decodeCharsetBuffer(buf, charset);
      }
      const buf = decodeQuotedPrintableToBuffer(text, true);
      return decodeCharsetBuffer(buf, charset);
    })
    .trim();
}

export function parseHeaderBlock(rawHeaders: string): Record<string, string> {
  const unfolded = rawHeaders.replace(/\r?\n[ \t]+/g, " ");
  const headers: Record<string, string> = {};
  for (const line of unfolded.split(/\r?\n/)) {
    const idx = line.indexOf(":");
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const val = line.slice(idx + 1).trim();
    if (!headers[key]) {
      headers[key] = val;
    } else {
      headers[key] = `${headers[key]}, ${val}`;
    }
  }
  return headers;
}

export function stripHtmlToText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|li|tr|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function decodePartBody(bodyRaw: string, transferEncoding: string, charset: string): string {
  const enc = transferEncoding.trim().toLowerCase();
  let buf: Buffer;
  if (enc === "base64") {
    buf = Buffer.from(bodyRaw.replace(/\s+/g, ""), "base64");
  } else if (enc === "quoted-printable") {
    buf = decodeQuotedPrintableToBuffer(bodyRaw, false);
  } else {
    buf = Buffer.from(bodyRaw, "latin1");
  }
  return decodeCharsetBuffer(buf, charset);
}

function parseContentType(headerVal: string): {
  mimeType: string;
  charset: string;
  boundary: string | null;
} {
  const lower = (headerVal || "text/plain").trim();
  const mimeType = lower.split(";")[0].trim().toLowerCase() || "text/plain";
  const charsetMatch = lower.match(/charset\s*=\s*["']?([^"';\s]+)/i);
  const boundaryMatch = headerVal.match(/boundary\s*=\s*(?:"([^"]+)"|'([^']+)'|([^;\s]+))/i);
  return {
    mimeType,
    charset: charsetMatch?.[1] ?? "utf-8",
    boundary: boundaryMatch?.[1] ?? boundaryMatch?.[2] ?? boundaryMatch?.[3] ?? null,
  };
}

function extractTextFromEntity(rawEntity: string, depth = 0): { plain: string; html: string } {
  if (depth > 6) return { plain: "", html: "" };
  const sepIdx = rawEntity.search(/\r?\n\r?\n/);
  if (sepIdx === -1) {
    return { plain: rawEntity.trim(), html: "" };
  }
  const sepLen = rawEntity.slice(sepIdx).startsWith("\r\n\r\n") ? 4 : 2;
  const headerPart = rawEntity.slice(0, sepIdx);
  const bodyPart = rawEntity.slice(sepIdx + sepLen);
  const headers = parseHeaderBlock(headerPart);
  const ct = parseContentType(headers["content-type"] ?? "text/plain; charset=utf-8");
  const cte = headers["content-transfer-encoding"] ?? "8bit";

  if (ct.mimeType.startsWith("multipart/") && ct.boundary) {
    const marker = `--${ct.boundary}`;
    const chunks = bodyPart.split(marker);
    let bestPlain = "";
    let bestHtml = "";
    for (let i = 1; i < chunks.length; i += 1) {
      const part = chunks[i];
      if (part.startsWith("--")) break;
      const trimmed = part.replace(/^\r?\n/, "").replace(/\r?\n$/, "");
      if (!trimmed) continue;
      const sub = extractTextFromEntity(trimmed, depth + 1);
      if (sub.plain && !bestPlain) bestPlain = sub.plain;
      if (sub.html && !bestHtml) bestHtml = sub.html;
    }
    return { plain: bestPlain, html: bestHtml };
  }

  if (ct.mimeType === "text/plain") {
    return { plain: decodePartBody(bodyPart, cte, ct.charset).trim(), html: "" };
  }
  if (ct.mimeType === "text/html") {
    return { plain: "", html: stripHtmlToText(decodePartBody(bodyPart, cte, ct.charset)) };
  }
  return { plain: "", html: "" };
}

export interface ParsedMimeMessage {
  from: string;
  subject: string;
  date: string;
  messageId: string;
  bodyText: string;
}

export function parseRawMimeMessage(rawMessage: Buffer | string): ParsedMimeMessage {
  const latin = typeof rawMessage === "string" ? rawMessage : rawMessage.toString("latin1");
  const sepIdx = latin.search(/\r?\n\r?\n/);
  const headerPart = sepIdx >= 0 ? latin.slice(0, sepIdx) : latin;
  const headers = parseHeaderBlock(headerPart);
  const { plain, html } = extractTextFromEntity(latin, 0);

  return {
    from: decodeRfc2047Header(headers["from"] ?? ""),
    subject: decodeRfc2047Header(headers["subject"] ?? ""),
    date: (headers["date"] ?? "").trim(),
    messageId: (headers["message-id"] ?? "").trim(),
    bodyText: (plain || html || "").trim(),
  };
}
