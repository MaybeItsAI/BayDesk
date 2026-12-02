import React from "react";

/* -------------------------------------------------------------------------- */
/* Material 3 Expressive Widget Chrome — Content-first editorial card headers */
/* -------------------------------------------------------------------------- */

interface WidgetHeaderProps {
  /** Optional subtle icon; omitted in editorial headers to avoid SaaS chrome clutter. */
  icon?: React.ReactNode;
  title: string;
  /** Optional count rendered as a calm tonal pill next to the title. Hidden when 0/undefined. */
  count?: number;
  /** Optional muted caption rendered after the title. */
  caption?: string;
  /** Optional color overrides when icon is shown in a tonal pill. */
  iconBg?: string;
  iconInk?: string;
  /** "editorial" = pure clean typography (default); "badge" = circular tonal icon + title. */
  variant?: "editorial" | "badge";
  actions?: React.ReactNode;
  className?: string;
}

export const WidgetHeader: React.FC<WidgetHeaderProps> = ({
  icon,
  title,
  count,
  caption,
  iconBg = "var(--surface-primary-container)",
  iconInk = "var(--surface-primary-on-container)",
  variant = "editorial",
  actions,
  className = "",
}) => (
  <div className={`flex shrink-0 items-center justify-between gap-2.5 ${className}`}>
    <div className="flex min-w-0 items-center gap-2.5">
      {variant === "badge" && icon && (
        <span
          style={{ backgroundColor: iconBg, color: iconInk }}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
        >
          {icon}
        </span>
      )}
      <h3 className="truncate text-[16px] leading-snug font-semibold tracking-[-0.018em] text-[var(--ink-primary)]">
        {title}
      </h3>
      {typeof count === "number" && count > 0 && (
        <span className="tabular-nums shrink-0 rounded-full bg-[var(--surface-tonal)] px-2 py-0.5 text-[11.5px] font-semibold text-[var(--ink-secondary)]">
          {count}
        </span>
      )}
      {caption && (
        <span className="truncate text-[12px] font-medium text-[var(--ink-muted)]">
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
    className={`m3-icon-btn h-8 w-8 disabled:opacity-40 ${className}`}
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
  <div className="flex h-full min-h-[96px] flex-col items-center justify-center gap-2 px-4 text-center">
    <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--surface-tonal)] text-[var(--ink-muted)]">
      {icon}
    </span>
    <span className="text-[13.5px] font-semibold text-[var(--ink-secondary)]">{title}</span>
    {!compact && hint && (
      <span className="max-w-[240px] text-[12px] leading-[1.55] text-[var(--ink-muted)]">
        {hint}
      </span>
    )}
    {!compact && actions && (
      <div className="mt-1.5 flex flex-wrap items-center justify-center gap-2">{actions}</div>
    )}
  </div>
);

/** Pill-shaped M3 tonal action used inside empty states. */
export const WidgetChipButton: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & { tone?: "accent" | "neutral" }
> = ({ tone = "neutral", className = "", children, ...rest }) => (
  <button
    type="button"
    data-widget-control="true"
    className={`m3-press inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-semibold cursor-pointer ${
      tone === "accent"
        ? "bg-[var(--surface-primary-container)] text-[var(--surface-primary-on-container)] hover:brightness-95"
        : "bg-[var(--surface-tonal)] text-[var(--ink-secondary)] hover:bg-[var(--surface-tonal-hover)] hover:text-[var(--ink-primary)]"
    } ${className}`}
    {...rest}
  >
    {children}
  </button>
);
