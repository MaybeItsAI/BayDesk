import React, { useEffect, useMemo, useRef } from "react";
import { X } from "lucide-react";

import {
  groupShortcutRows,
  type ShortcutDescriptor,
} from "../lib/shortcut";
import { usePresence } from "../lib/usePresence";

interface ShortcutHelpDialogProps {
  open: boolean;
  shortcuts: readonly ShortcutDescriptor[];
  isMac: boolean;
  onClose: () => void;
  onOpenCustomize?: () => void;
}

export const ShortcutHelpDialog: React.FC<ShortcutHelpDialogProps> = ({
  open,
  shortcuts,
  isMac,
  onClose,
  onOpenCustomize,
}) => {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  // 直接读取应用快捷键定义表，避免快捷键列表与实际绑定脱节。
  // 同一动作可能绑定多个按键（如 Ctrl+K 与 /），合并成一行展示。
  const rows = useMemo(
    () => groupShortcutRows(shortcuts, isMac),
    [shortcuts, isMac]
  );

  const presence = usePresence(open, 240);

  if (!presence.mounted) return null;

  return (
    <div
      onClick={onClose}
      data-visible={presence.visible ? "true" : "false"}
      className="ui-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-950/25 p-5"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="键盘快捷键"
        onClick={(e) => e.stopPropagation()}
        data-visible={presence.visible ? "true" : "false"}
        className="ui-sheet-dialog flex max-h-[80vh] w-full max-w-[420px] flex-col overflow-hidden rounded-[var(--radius-xl)]"
      >
        <div className="flex h-[56px] shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-6 select-none">
          <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
            键盘快捷键
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭快捷键列表"
            className="m3-icon-btn h-8 w-8"
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          {rows.map((row) => (
            <div
              key={row.label}
              className="flex items-center justify-between gap-4 rounded-[var(--radius-sm)] px-3 py-2"
            >
              <span className="truncate text-[13px] font-medium text-[var(--ink-secondary)]">
                {row.label}
              </span>
              <span className="flex shrink-0 items-center gap-1.5">
                {row.keys.map((key) => (
                  <kbd
                    key={key}
                    className="rounded-full bg-[var(--surface-tonal)] px-2.5 py-0.5 font-mono text-[11.5px] font-semibold whitespace-nowrap text-[var(--ink-primary)]"
                  >
                    {key}
                  </kbd>
                ))}
              </span>
            </div>
          ))}
        </div>

        <div className="flex shrink-0 items-center justify-between border-t border-[var(--border-subtle)] px-6 py-2.5 text-[12px] text-[var(--ink-muted)] select-none">
          <span>按 Esc 关闭</span>
          {onOpenCustomize && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenCustomize();
              }}
              className="font-semibold text-[var(--accent-ink)] hover:underline cursor-pointer"
            >
              自定义快捷键
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
