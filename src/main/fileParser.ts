import { readFileSync, statSync } from "node:fs";
import { basename, extname } from "node:path";
import AdmZip from "adm-zip";
import iconv from "iconv-lite";
import mammoth from "mammoth";
import { extractText } from "unpdf";

export interface ExtractedFileContext {
  originalPath: string;
  originalName: string;
  ext: string;
  sizeBytes: number;
  snippet: string;
  extractorNote: string;
}

export interface FileExtractorInput {
  filePath: string;
  originalName: string;
  ext: string;
  sizeBytes: number;
  maxChars: number;
}

export interface FileExtractorOutput {
  snippet: string;
  extractorNote: string;
}

export interface FileExtractor {
  id: string;
  extensions: readonly string[];
  extract: (
    input: FileExtractorInput
  ) => Promise<FileExtractorOutput> | FileExtractorOutput;
}

const MAX_SNIPPET_CHARS = 2000;

const PLAIN_TEXT_EXTENSIONS = [
  ".md",
  ".txt",
  ".tex",
  ".csv",
  ".json",
  ".py",
  ".js",
  ".ts",
  ".tsx",
  ".jsx",
  ".java",
  ".c",
  ".cpp",
  ".h",
  ".html",
  ".css",
] as const;

function decodeZipEntryName(rawName: Buffer, fallbackName: string): string {
  // Check UTF-8 roundtrip; if replacement character appears, decode as GBK (common in Windows zips)
  const utf8 = rawName.toString("utf8");
  if (!utf8.includes("\uFFFD")) {
    return utf8;
  }
  try {
    return iconv.decode(rawName, "gbk");
  } catch {
    // 异常编码条目安全回退到压缩包原始条目名
    return fallbackName;
  }
}

function extractPptxSlides(filePath: string, maxChars: number): string {
  const zip = new AdmZip(filePath);
  const slideEntries = zip
    .getEntries()
    .filter((e) => /^ppt\/slides\/slide\d+\.xml$/i.test(e.entryName))
    .sort((a, b) => {
      const na = Number(a.entryName.match(/slide(\d+)\.xml/i)?.[1] ?? 0);
      const nb = Number(b.entryName.match(/slide(\d+)\.xml/i)?.[1] ?? 0);
      return na - nb;
    })
    .slice(0, 5);

  const chunks: string[] = [];
  for (const entry of slideEntries) {
    const xml = entry.getData().toString("utf8");
    const texts = [...xml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)].map((m) =>
      m[1]
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
    );
    if (texts.length > 0) {
      chunks.push(texts.join(" "));
    }
  }
  return chunks.join("\n").slice(0, maxChars);
}

function extractZipListing(filePath: string, maxChars: number): string {
  const zip = new AdmZip(filePath);
  const entries = zip
    .getEntries()
    .filter((e) => !e.isDirectory && !e.entryName.startsWith("__MACOSX/"))
    .slice(0, 40)
    .map((e) => decodeZipEntryName(e.rawEntryName, e.entryName));

  if (entries.length === 0) return "";
  return `Archive entries (${entries.length}):\n${entries.join("\n")}`.slice(
    0,
    maxChars
  );
}

const pdfExtractor: FileExtractor = {
  id: "pdf",
  extensions: [".pdf"],
  async extract({ filePath, maxChars }) {
    const buf = readFileSync(filePath);
    const { text, totalPages } = await extractText(new Uint8Array(buf), {
      mergePages: false,
    });
    const snippet = (Array.isArray(text) ? text.slice(0, 2).join("\n") : String(text))
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, maxChars);
    return {
      snippet,
      extractorNote: `PDF 共 ${totalPages} 页，已本地提取前 ${Math.min(2, totalPages)} 页文本摘要`,
    };
  },
};

const docxExtractor: FileExtractor = {
  id: "docx",
  extensions: [".docx"],
  async extract({ filePath, maxChars }) {
    const result = await mammoth.extractRawText({ path: filePath });
    const snippet = result.value
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, maxChars);
    return {
      snippet,
      extractorNote: "已本地提取 Word (.docx) 前部正文摘要",
    };
  },
};

const pptxExtractor: FileExtractor = {
  id: "pptx",
  extensions: [".pptx"],
  extract({ filePath, maxChars }) {
    return {
      snippet: extractPptxSlides(filePath, maxChars),
      extractorNote: "已本地提取 PPT (.pptx) 前 5 页文本摘要",
    };
  },
};

const zipExtractor: FileExtractor = {
  id: "zip",
  extensions: [".zip"],
  extract({ filePath, maxChars }) {
    return {
      snippet: extractZipListing(filePath, maxChars),
      extractorNote: "已本地读取压缩包内部文件目录列表（含 GBK/UTF-8 编码兼容）",
    };
  },
};

const plainTextExtractor: FileExtractor = {
  id: "plain-text",
  extensions: PLAIN_TEXT_EXTENSIONS,
  extract({ filePath, ext, maxChars }) {
    const raw = readFileSync(filePath, "utf-8");
    return {
      snippet: raw.trim().slice(0, maxChars),
      extractorNote: `已本地读取纯文本文件 (${ext}) 前部摘要`,
    };
  },
};

// 文件解析器注册表：新增文件格式时只需追加提取器对象，避免长 if/else 分支。
export const FILE_EXTRACTORS: readonly FileExtractor[] = [
  pdfExtractor,
  docxExtractor,
  pptxExtractor,
  zipExtractor,
  plainTextExtractor,
];

export function findFileExtractor(
  ext: string,
  extractors: readonly FileExtractor[] = FILE_EXTRACTORS
): FileExtractor | undefined {
  const normalized = ext.trim().toLowerCase();
  if (!normalized) return undefined;
  return extractors.find((item) => item.extensions.includes(normalized));
}

export async function extractLocalFileContext(
  filePath: string,
  extractors: readonly FileExtractor[] = FILE_EXTRACTORS
): Promise<ExtractedFileContext> {
  const stat = statSync(filePath);
  const originalName = basename(filePath);
  const ext = extname(filePath).toLowerCase();
  const base = {
    originalPath: filePath,
    originalName,
    ext,
    sizeBytes: stat.size,
  };

  try {
    const extractor = findFileExtractor(ext, extractors);
    if (!extractor) {
      return {
        ...base,
        snippet: "",
        extractorNote: `暂不支持直接解析 ${ext || "未知格式"} 正文，将交由人工确认归档`,
      };
    }

    const { snippet, extractorNote } = await extractor.extract({
      filePath,
      originalName,
      ext,
      sizeBytes: stat.size,
      maxChars: MAX_SNIPPET_CHARS,
    });
    return {
      ...base,
      snippet,
      extractorNote,
    };
  } catch (err) {
    return {
      ...base,
      snippet: "",
      extractorNote: `本地解析失败（${err instanceof Error ? err.message : String(err)}），已安全降级为人工确认`,
    };
  }
}
