import React, { useEffect, useMemo, useRef } from "react";
import { X } from "lucide-react";

import { formatShortcut, type Shortcut } from "../lib/shortcut";

interface ShortcutHelpDialogProps {
  open: boolean;
  shortcuts: readonly Shortcut[];
  isMac: boolean;
  onClose: () => void;
}

type Row = {
  label: string;
  keys: string[];
};

export const ShortcutHelpDialog: React.FC<ShortcutHelpDialogProps> = ({
  open,
  shortcuts,
  isMac,
  onClose,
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

  // 直接读取 App 的注册表，避免快捷键列表与实际绑定脱节。
  // 同一动作可能绑定多个按键（如 Ctrl+K 与 /），合并成一行展示。
  const rows = useMemo<Row[]>(() => {
    const merged = new Map<string, string[]>();
    for (const shortcut of shortcuts) {
      const keys = merged.get(shortcut.label) ?? [];
      keys.push(formatShortcut(shortcut.spec, isMac));
      merged.set(shortcut.label, keys);
    }
    return Array.from(merged, ([label, keys]) => ({ label, keys }));
  }, [shortcuts, isMac]);

  if (!open) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/30 p-5 backdrop-blur-[2px]"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="键盘快捷键"
        onClick={(e) => e.stopPropagation()}
        className="ui-dialog flex max-h-[80vh] w-full max-w-[400px] flex-col overflow-hidden rounded-[14px]"
      >
        <div className="flex h-[48px] shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-5 select-none">
          <h2 className="text-[14.5px] font-semibold tracking-[-0.01em] text-[var(--ink-primary)]">
            键盘快捷键
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭快捷键列表"
            className="flex h-7 w-7 items-center justify-center rounded-[7px] text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" strokeWidth={1.9} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
          {rows.map((row) => (
            <div
              key={row.label}
              className="flex items-center justify-between gap-4 rounded-[8px] px-2.5 py-2"
            >
              <span className="truncate text-[13px] text-[var(--ink-secondary)]">
                {row.label}
              </span>
              <span className="flex shrink-0 items-center gap-1">
                {row.keys.map((key) => (
                  <kbd
                    key={key}
                    className="rounded-[5px] border border-[var(--border-default)] bg-[var(--surface-subtle)] px-2 py-0.5 font-mono text-[11.5px] whitespace-nowrap text-[var(--ink-secondary)]"
                  >
                    {key}
                  </kbd>
                ))}
              </span>
            </div>
          ))}
        </div>

        <div className="shrink-0 border-t border-[var(--border-subtle)] px-5 py-2 text-[11.5px] text-[var(--ink-faint)] select-none">
          按 Esc 关闭
        </div>
      </div>
    </div>
  );
};
