import React from "react";
import { ScanText, X } from "lucide-react";
import type { NoticeImageInput } from "../../../shared/types";

interface AttachedImageBannerProps {
  image: NoticeImageInput;
  ocrBusy: boolean;
  disabled: boolean;
  compact?: boolean;
  onExtractOcr: () => void;
  onRemove: () => void;
}

export const AttachedImageBanner: React.FC<AttachedImageBannerProps> = ({
  image,
  ocrBusy,
  disabled,
  compact = false,
  onExtractOcr,
  onRemove,
}) => {
  return (
    <div
      className={`flex items-center justify-between gap-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-2 ${
        compact ? "shrink-0" : ""
      }`}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <img
          src={image.dataUrl}
          alt={image.name ?? "通知图片"}
          className={`${
            compact ? "h-9 w-9" : "h-10 w-10"
          } shrink-0 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] object-cover`}
        />
        <div className="min-w-0 truncate text-[12.5px] font-medium text-[var(--ink-primary)]">
          {image.name ?? "图片通知"}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          disabled={disabled}
          onClick={onExtractOcr}
          className="btn-secondary m3-press !h-7.5 !px-3 !text-[11.5px]"
        >
          <ScanText className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.9} />
          <span>{ocrBusy ? "识别中…" : "提取文字"}</span>
        </button>
        <button
          type="button"
          onClick={onRemove}
          aria-label="移除图片"
          className="m3-icon-btn h-7.5 w-7.5"
        >
          <X className="h-3.5 w-3.5" strokeWidth={2} />
        </button>
      </div>
    </div>
  );
};
