import React from "react";
import { ScanText, X } from "lucide-react";
import type { NoticeImageInput } from "../../../shared/types";

interface AttachedImageBannerProps {
  image: NoticeImageInput;
  subtitle: string;
  ocrBusy: boolean;
  disabled: boolean;
  compact?: boolean;
  onExtractOcr: () => void;
  onRemove: () => void;
}

export const AttachedImageBanner: React.FC<AttachedImageBannerProps> = ({
  image,
  subtitle,
  ocrBusy,
  disabled,
  compact = false,
  onExtractOcr,
  onRemove,
}) => {
  return (
    <div
      className={`flex items-center justify-between gap-2.5 rounded-[9px] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-2 ${
        compact ? "shrink-0" : ""
      }`}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <img
          src={image.dataUrl}
          alt={image.name ?? "通知图片"}
          className={`${
            compact ? "h-10 w-10" : "h-11 w-11"
          } shrink-0 rounded-[6px] border border-[var(--border-subtle)] object-cover`}
        />
        <div className="min-w-0">
          <div className="truncate text-[12.5px] font-[520] text-[var(--ink-primary)]">
            {image.name ?? "图片通知"}
          </div>
          <div className="text-[11px] text-[var(--ink-muted)]">{subtitle}</div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          disabled={disabled}
          onClick={onExtractOcr}
          className="btn-secondary !h-7 !rounded-[6px] !px-2 !text-[11.5px]"
        >
          <ScanText className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.9} />
          <span>{ocrBusy ? "识别中…" : "提取文字"}</span>
        </button>
        <button
          type="button"
          onClick={onRemove}
          aria-label="移除图片"
          className="flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
        >
          <X className="h-3.5 w-3.5" strokeWidth={2} />
        </button>
      </div>
    </div>
  );
};
