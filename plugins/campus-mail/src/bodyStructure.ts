/**
 * Pure RFC 3501 BODYSTRUCTURE S-expression parser & text-part selector.
 * Allows ReadOnlyImapClient to fetch ONLY text/plain or text/html MIME sections
 * via BODY.PEEK[<section>] while completely skipping large binary attachments.
 */

export type ImapSExpr = string | null | ImapSExpr[];

export interface ImapBodyPartInfo {
  section: string;
  type: string;
  subtype: string;
  charset: string;
  encoding: string;
  size: number;
  disposition: string | null;
}

export interface SelectedTextParts {
  plain: ImapBodyPartInfo | null;
  html: ImapBodyPartInfo | null;
}

/**
 * Extracts and parses the S-expression following `BODYSTRUCTURE ` inside an IMAP FETCH line.
 * Resolves `{LITERAL:n}` placeholders against `literals` buffers when present.
 */
export function extractBodyStructureFromFetch(
  fetchLineText: string,
  literals: readonly Buffer[]
): ImapSExpr | null {
  const match = fetchLineText.match(/\bBODYSTRUCTURE\s+\(/i);
  if (!match || match.index === undefined) return null;
  const openIdx = match.index + match[0].length - 1;
  const { node } = parseSExprAt(fetchLineText, openIdx, literals);
  return node;
}

function parseSExprAt(
  src: string,
  startIdx: number,
  literals: readonly Buffer[]
): { node: ImapSExpr; nextIdx: number } {
  let i = startIdx;
  while (i < src.length && /\s/.test(src[i])) i += 1;
  if (i >= src.length) return { node: null, nextIdx: i };

  if (src[i] === "(") {
    const items: ImapSExpr[] = [];
    i += 1;
    while (i < src.length) {
      while (i < src.length && /\s/.test(src[i])) i += 1;
      if (i >= src.length) break;
      if (src[i] === ")") {
        return { node: items, nextIdx: i + 1 };
      }
      const parsed = parseSExprAt(src, i, literals);
      items.push(parsed.node);
      i = parsed.nextIdx;
    }
    return { node: items, nextIdx: i };
  }

  if (src[i] === '"') {
    let out = "";
    i += 1;
    while (i < src.length) {
      if (src[i] === "\\" && i + 1 < src.length) {
        out += src[i + 1];
        i += 2;
        continue;
      }
      if (src[i] === '"') {
        return { node: out, nextIdx: i + 1 };
      }
      out += src[i];
      i += 1;
    }
    return { node: out, nextIdx: i };
  }

  if (src.startsWith("{LITERAL:", i)) {
    const endBrace = src.indexOf("}", i);
    if (endBrace !== -1) {
      const idx = Number(src.slice(i + 9, endBrace));
      const buf = literals[idx];
      return { node: buf ? buf.toString("latin1") : "", nextIdx: endBrace + 1 };
    }
  }

  const atomStart = i;
  while (i < src.length && !/[\s()]/.test(src[i])) i += 1;
  const atom = src.slice(atomStart, i);
  if (atom.toUpperCase() === "NIL") {
    return { node: null, nextIdx: i };
  }
  return { node: atom, nextIdx: i };
}

function readParamsMap(node: ImapSExpr): Record<string, string> {
  const map: Record<string, string> = {};
  if (!Array.isArray(node)) return map;
  for (let i = 0; i + 1 < node.length; i += 2) {
    const k = typeof node[i] === "string" ? (node[i] as string).toLowerCase() : "";
    const v = typeof node[i + 1] === "string" ? (node[i + 1] as string) : "";
    if (k) map[k] = v;
  }
  return map;
}

function readDisposition(node: ImapSExpr | undefined): string | null {
  if (!node) return null;
  if (Array.isArray(node) && typeof node[0] === "string") {
    return node[0].toLowerCase();
  }
  if (typeof node === "string") {
    return node.toLowerCase();
  }
  return null;
}

function walkBodyStructure(
  node: ImapSExpr,
  sectionPrefix: string,
  parts: ImapBodyPartInfo[],
  depth = 0
): void {
  if (!Array.isArray(node) || node.length === 0 || depth > 8) return;

  // Multipart structure: starts with one or more nested part arrays followed by subtype string
  if (Array.isArray(node[0])) {
    let childIdx = 0;
    for (const item of node) {
      if (!Array.isArray(item)) break;
      childIdx += 1;
      const childSection = sectionPrefix ? `${sectionPrefix}.${childIdx}` : String(childIdx);
      walkBodyStructure(item, childSection, parts, depth + 1);
    }
    return;
  }

  // Leaf body part: (type subtype params id description encoding size [lines/md5/disposition...])
  const type = typeof node[0] === "string" ? node[0].toLowerCase() : "";
  const subtype = typeof node[1] === "string" ? node[1].toLowerCase() : "";
  if (!type || !subtype) return;

  const params = readParamsMap(node[2] ?? null);
  const encoding = typeof node[5] === "string" ? node[5].toLowerCase() : "7bit";
  const size = typeof node[6] === "string" ? Number(node[6]) || 0 : 0;

  // RFC 3501 extension positions differ slightly by media type:
  // - text/*: [7]=lines, [8]=md5, [9]=disposition
  // - message/rfc822: [7]=envelope, [8]=nested-bodystructure, [9]=lines, [10]=md5, [11]=disposition
  // - other: [7]=md5, [8]=disposition
  if (type === "message" && subtype === "rfc822" && Array.isArray(node[8])) {
    if (readDisposition(node[11]) === "attachment") return;
    walkBodyStructure(node[8], sectionPrefix || "1", parts, depth + 1);
    return;
  }

  const dispIndex = type === "text" ? 9 : 8;
  const disposition = readDisposition(node[dispIndex]);
  const section = sectionPrefix || "1";

  parts.push({
    section,
    type,
    subtype,
    charset: params["charset"] || "utf-8",
    encoding,
    size,
    disposition,
  });
}

/**
 * Inspects a parsed BODYSTRUCTURE tree and returns the best non-attachment
 * `text/plain` and `text/html` part descriptors for selective BODY.PEEK retrieval.
 */
export function selectBestTextParts(structure: ImapSExpr | null): SelectedTextParts {
  if (!structure) return { plain: null, html: null };
  const parts: ImapBodyPartInfo[] = [];
  walkBodyStructure(structure, "", parts, 0);

  let plain: ImapBodyPartInfo | null = null;
  let html: ImapBodyPartInfo | null = null;

  for (const part of parts) {
    if (part.disposition === "attachment") continue;
    if (part.type !== "text") continue;
    if (part.subtype === "plain" && !plain) {
      plain = part;
    } else if (part.subtype === "html" && !html) {
      html = part;
    }
  }

  return { plain, html };
}
