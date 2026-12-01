import type {
  FileIngestResult,
  NoticeCandidate,
  NoticeIngestResult,
  TaskItem,
} from "../../../shared/types";

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|bmp)$/i;

export type NoticeFeedbackTone = "ok" | "warn" | "err" | "info";
export type NoticeCopyStyle = "launcher" | "modal";

export interface NoticeIngestOutcome {
  kind: "blocked" | "error" | "ignored" | "task" | "confirm";
  tone: NoticeFeedbackTone;
  message: string;
  shouldClear: boolean;
  task?: TaskItem;
  candidates?: NoticeCandidate[];
}

export interface FileIngestSummary {
  archivedCount: number;
  reviewCount: number;
  firstError: string | null;
}

export function isImageFilename(name: string, mimeType = ""): boolean {
  return mimeType.startsWith("image/") || IMAGE_EXT_RE.test(name);
}

export function appendOcrText(existing: string, ocrText: string): string {
  const prev = existing.trim();
  const next = ocrText.trim();
  if (!next) return existing;
  return prev ? `${prev}\n${next}` : next;
}

export function classifyNoticeIngestResult(
  res: NoticeIngestResult,
  style: NoticeCopyStyle = "launcher"
): NoticeIngestOutcome {
  if (res.blockedByPrivacy) {
    return {
      kind: "blocked",
      tone: "err",
      message:
        res.privacyReason ??
        (style === "modal" ? "检测到敏感信息，已拦截" : "已拦截敏感内容"),
      shouldClear: false,
    };
  }

  if (!res.ok) {
    return {
      kind: "error",
      tone: "err",
      message: res.error ?? "解析失败",
      shouldClear: false,
    };
  }

  if (res.ignored) {
    return {
      kind: "ignored",
      tone: style === "modal" ? "info" : "warn",
      message:
        res.ignoreReason ??
        (style === "modal" ? "非待办通知，已忽略" : "非待办消息，已忽略"),
      shouldClear: true,
    };
  }

  if (res.pendingConfirmation && res.candidates && res.candidates.length > 0) {
    const hasMatch = res.candidates.some((c) => Boolean(c.matchedExisting));
    const msg =
      res.candidates.length > 1
        ? `识别到 ${res.candidates.length} 条事项，请确认入库`
        : hasMatch
          ? "检测到相似或时间变更日程，请确认合并方式"
          : "请确认以下识别结果";
    return {
      kind: "confirm",
      tone: "info",
      message: msg,
      shouldClear: false,
      candidates: res.candidates,
    };
  }

  if (res.task) {
    const tagPrefix =
      res.task.tags.length > 0 ? `[${res.task.tags.join("·")}] ` : "";
    const isReview = res.task.status === "needs_review";
    const prefix =
      style === "modal"
        ? isReview
          ? "已加入待确认："
          : "已添加日程："
        : isReview
          ? "已进入待确认："
          : "已添加：";
    return {
      kind: "task",
      tone: isReview ? "warn" : "ok",
      message: `${prefix}${tagPrefix}${res.task.title}`,
      shouldClear: true,
      task: res.task,
    };
  }

  return {
    kind: "error",
    tone: "err",
    message: "解析失败",
    shouldClear: false,
  };
}

export function summarizeFileIngestResults(
  results: readonly FileIngestResult[]
): FileIngestSummary {
  let archivedCount = 0;
  let reviewCount = 0;
  let firstError: string | null = null;

  for (const r of results) {
    if (r.record?.status === "archived") archivedCount += 1;
    else if (r.record?.status === "needs_review") reviewCount += 1;

    if (!r.ok && firstError === null) {
      firstError = r.blockedByPrivacy
        ? (r.privacyReason ?? "已拦截敏感文件")
        : (r.error ?? "归档失败");
    }
  }

  return { archivedCount, reviewCount, firstError };
}
