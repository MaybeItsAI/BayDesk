import React from "react";

/* -------------------------------------------------------------------------- */
/* Shared widget chrome: one header + one empty-state language for every card */
/* -------------------------------------------------------------------------- */

interface WidgetHeaderProps {
  icon: React.ReactNode;
  title: string;
  /** Optional count rendered as a quiet pill next to the title. Hidden when 0/undefined. */
  count?: number;
  /** Optional muted caption rendered after the title (e.g. "未来 7 天"). */
  caption?: string;
  /** Icon chip colors; defaults to the accent family. */
  iconBg?: string;
  iconInk?: string;
  actions?: React.ReactNode;
  className?: string;
}

export const WidgetHeader: React.FC<WidgetHeaderProps> = ({
  icon,
  title,
  count,
  caption,
  iconBg = "var(--accent-soft)",
  iconInk = "var(--accent)",
  actions,
  className = "",
}) => (
  <div className={`flex shrink-0 items-center justify-between gap-2 ${className}`}>
    <div className="flex min-w-0 items-center gap-2">
      <span
        style={{ backgroundColor: iconBg, color: iconInk }}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px]"
      >
        {icon}
      </span>
      <span className="truncate text-[14px] font-semibold tracking-[-0.01em] text-[var(--ink-primary)]">
        {title}
      </span>
      {typeof count === "number" && count > 0 && (
        <span className="tabular-nums shrink-0 rounded-full bg-[var(--surface-tonal)] px-1.5 py-px text-[11px] font-semibold text-[var(--ink-secondary)]">
          {count}
        </span>
      )}
      {caption && (
        <span className="truncate text-[11.5px] font-medium text-[var(--ink-faint)]">
          {caption}
        </span>
      )}
    </div>
    {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
  </div>
);

interface WidgetIconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
}

export const WidgetIconButton: React.FC<WidgetIconButtonProps> = ({
  label,
  className = "",
  children,
  ...rest
}) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    data-widget-control="true"
    className={`apple-press flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-tonal)] hover:text-[var(--ink-primary)] disabled:opacity-40 cursor-pointer ${className}`}
    {...rest}
  >
    {children}
  </button>
);

interface WidgetEmptyProps {
  icon: React.ReactNode;
  title: string;
  hint?: string;
  actions?: React.ReactNode;
  /** Hide hint/actions in very small cards. */
  compact?: boolean;
}

export const WidgetEmpty: React.FC<WidgetEmptyProps> = ({
  icon,
  title,
  hint,
  actions,
  compact = false,
}) => (
  <div className="flex h-full min-h-[96px] flex-col items-center justify-center gap-1.5 px-3 text-center">
    <span className="mb-1 flex h-9 w-9 items-center justify-center rounded-[12px] bg-[var(--surface-tonal)] text-[var(--ink-muted)]">
      {icon}
    </span>
    <span className="text-[13px] font-semibold text-[var(--ink-secondary)]">{title}</span>
    {!compact && hint && (
      <span className="max-w-[240px] text-[11.5px] leading-[1.55] text-[var(--ink-faint)]">
        {hint}
      </span>
    )}
    {!compact && actions && (
      <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">{actions}</div>
    )}
  </div>
);

/** Small pill-shaped action used inside empty states. */
export const WidgetChipButton: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & { tone?: "accent" | "neutral" }
> = ({ tone = "neutral", className = "", children, ...rest }) => (
  <button
    type="button"
    data-widget-control="true"
    className={`apple-press inline-flex h-7 items-center gap-1 rounded-full px-3 text-[12px] font-medium cursor-pointer ${
      tone === "accent"
        ? "bg-[var(--accent-soft)] text-[var(--accent-ink)] hover:bg-[var(--accent-soft-strong)]"
        : "bg-[var(--surface-tonal)] text-[var(--ink-secondary)] hover:bg-[var(--surface-tonal-hover)] hover:text-[var(--ink-primary)]"
    } ${className}`}
    {...rest}
  >
    {children}
  </button>
);
