import type React from "react";
import { useCallback, useRef, useState } from "react";
import type {
  NoticeCandidate,
  NoticeImageInput,
  TaskItem,
} from "../../../shared/types";
import {
  appendOcrText,
  classifyNoticeIngestResult,
  isImageFilename,
  type NoticeCopyStyle,
  type NoticeFeedbackTone,
} from "./noticeComposer";

export function isImageFile(file: File): boolean {
  return isImageFilename(file.name, file.type);
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("读取图片失败"));
    reader.readAsDataURL(file);
  });
}

export interface NoticeFeedback {
  tone: NoticeFeedbackTone;
  message: string;
  taskId?: string;
}

interface UseNoticeComposerOptions {
  style: NoticeCopyStyle;
  onFeedback: (feedback: NoticeFeedback | null) => void;
  onTaskCreated?: (payload: {
    task: TaskItem;
    tone: "ok" | "warn";
    message: string;
  }) => void;
}

export function useNoticeComposer({
  style,
  onFeedback,
  onTaskCreated,
}: UseNoticeComposerOptions) {
  const [text, setText] = useState("");
  const [attachedImage, setAttachedImage] = useState<NoticeImageInput | null>(null);
  const [pendingCandidates, setPendingCandidates] = useState<NoticeCandidate[] | null>(
    null
  );
  const [busy, setBusy] = useState(false);
  const [ocrBusy, setOcrBusy] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const canSubmit =
    !busy && !ocrBusy && (text.trim().length > 0 || Boolean(attachedImage));

  const focusTextarea = useCallback(() => {
    textareaRef.current?.focus();
  }, []);

  const submitNotice = useCallback(
    async (rawText: string, img?: NoticeImageInput | null) => {
      const clean = rawText.trim();
      const targetImage = img === undefined ? attachedImage : img;
      if (!clean && !targetImage) return;

      setBusy(true);
      onFeedback(null);
      try {
        const res = await window.baydesk.analyzeNotice(
          clean,
          targetImage ?? undefined
        );
        const outcome = classifyNoticeIngestResult(res, style);

        if (outcome.shouldClear) {
          setText("");
          setAttachedImage(null);
          setPendingCandidates(null);
        }

        if (outcome.kind === "confirm" && outcome.candidates) {
          setPendingCandidates(outcome.candidates);
          onFeedback({ tone: "info", message: outcome.message });
          return;
        }

        if (outcome.kind === "task" && outcome.task && onTaskCreated) {
          onTaskCreated({
            task: outcome.task,
            tone: outcome.tone === "warn" ? "warn" : "ok",
            message: outcome.message,
          });
          return;
        }

        onFeedback({
          tone: outcome.tone,
          message: outcome.message,
          taskId: outcome.task?.id,
        });
      } finally {
        setBusy(false);
      }
    },
    [attachedImage, onFeedback, onTaskCreated, style]
  );

  const handleExtractOcr = useCallback(async () => {
    if (!attachedImage || ocrBusy || busy) return;
    setOcrBusy(true);
    onFeedback(null);
    try {
      const res = await window.baydesk.ocrImage(attachedImage.dataUrl);
      if (res.ok && res.text) {
        const recognized = res.text;
        setText((prev) => appendOcrText(prev, recognized));
        onFeedback({
          tone: style === "modal" ? "info" : "ok",
          message:
            style === "modal"
              ? "已识别图片文字，可直接编辑或开始解析"
              : "已提取图片文字，可直接编辑或解析",
        });
        textareaRef.current?.focus();
      } else {
        onFeedback({ tone: "err", message: res.error ?? "图片文字识别失败" });
      }
    } finally {
      setOcrBusy(false);
    }
  }, [attachedImage, busy, ocrBusy, onFeedback, style]);

  const handlePickImage = useCallback(async () => {
    const picked = await window.baydesk.pickNoticeImage();
    if (!picked) return;
    setAttachedImage(picked);
    onFeedback(null);
    textareaRef.current?.focus();
  }, [onFeedback]);

  const handleReadClipboard = useCallback(async () => {
    const isMac =
      typeof window !== "undefined" && window.baydesk?.platform === "darwin";
    const submitHint = isMac ? "⌘+Enter" : "Ctrl+Enter";

    const clipImg = await window.baydesk.readClipboardImage();
    if (clipImg) {
      setAttachedImage(clipImg);
      onFeedback({
        tone: style === "modal" ? "info" : "ok",
        message:
          style === "modal"
            ? "已读取剪贴板图片，可点击「提取文字」或直接解析"
            : "已读取剪贴板图片，点击「解析」或「提取文字」",
      });
      textareaRef.current?.focus();
      return;
    }
    const clip = await window.baydesk.readClipboard();
    if (!clip.trim()) {
      onFeedback({ tone: "warn", message: "剪贴板为空" });
      return;
    }
    setText(clip);
    onFeedback({
      tone: "info",
      message: `已填入剪贴板文本，核对后按 ${submitHint} 解析`,
    });
    textareaRef.current?.focus();
  }, [onFeedback, style]);

  const attachImageFile = useCallback(
    async (file: File, fallbackName: string, errorMessage: string) => {
      try {
        const dataUrl = await readFileAsDataUrl(file);
        setAttachedImage({ dataUrl, name: file.name || fallbackName });
        onFeedback(null);
      } catch {
        onFeedback({ tone: "err", message: errorMessage });
      }
    },
    [onFeedback]
  );

  const handlePaste = useCallback(
    async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
      const items = Array.from(e.clipboardData.items);
      const imgItem = items.find((item) => item.type.startsWith("image/"));
      if (!imgItem) return;
      const file = imgItem.getAsFile();
      if (!file) return;
      e.preventDefault();
      await attachImageFile(file, "粘贴截图.png", "读取粘贴图片失败");
    },
    [attachImageFile]
  );

  const clearComposer = useCallback(() => {
    setText("");
    setAttachedImage(null);
    setPendingCandidates(null);
  }, []);

  return {
    text,
    setText,
    attachedImage,
    setAttachedImage,
    pendingCandidates,
    setPendingCandidates,
    clearComposer,
    busy,
    ocrBusy,
    canSubmit,
    textareaRef,
    focusTextarea,
    submitNotice,
    handleExtractOcr,
    handlePickImage,
    handleReadClipboard,
    handlePaste,
    attachImageFile,
  };
}
