import React from "react";
import { Check } from "lucide-react";

/* -------------------------------------------------------------------------- */
/* Material 3 Switch (Outlined off-track + morphing handle + selected check)  */
/* -------------------------------------------------------------------------- */

interface M3SwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
}

export const M3Switch: React.FC<M3SwitchProps> = ({
  checked,
  onChange,
  disabled = false,
  ariaLabel,
  className = "",
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    data-checked={checked ? "true" : "false"}
    disabled={disabled}
    onClick={() => {
      if (!disabled) onChange(!checked);
    }}
    className={`m3-switch ${className}`}
  >
    <span className="m3-switch-thumb" aria-hidden="true">
      {checked && <Check className="h-3 w-3" strokeWidth={3} />}
    </span>
  </button>
);

/* -------------------------------------------------------------------------- */
/* Material 3 Filter / Choice Chip (Unified tonal active state + aria-pressed)*/
/* -------------------------------------------------------------------------- */

interface M3FilterChipProps {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
  showCheck?: boolean;
  leading?: React.ReactNode;
  surface?: "tonal" | "card";
  size?: "sm" | "md";
  selectedStyle?: React.CSSProperties;
  disabled?: boolean;
  title?: string;
  className?: string;
}

export const M3FilterChip: React.FC<M3FilterChipProps> = ({
  selected,
  onClick,
  children,
  showCheck = false,
  leading,
  surface = "tonal",
  size = "md",
  selectedStyle,
  disabled = false,
  title,
  className = "",
}) => {
  const sizeClass =
    size === "sm"
      ? "h-7.5 px-3 text-[12px]"
      : "h-8.5 px-3.5 text-[12.5px]";

  const idleSurfaceClass =
    surface === "card"
      ? "bg-[var(--surface-card)] text-[var(--ink-secondary)] shadow-[var(--shadow-xs)] hover:bg-[var(--surface-tonal)] hover:text-[var(--ink-primary)]"
      : "bg-[var(--surface-tonal)] text-[var(--ink-secondary)] hover:bg-[var(--surface-tonal-hover)] hover:text-[var(--ink-primary)]";

  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={disabled}
      title={title}
      onClick={onClick}
      style={selected ? selectedStyle : undefined}
      className={`m3-press inline-flex items-center justify-center gap-1.5 rounded-full transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${sizeClass} ${
        selected
          ? selectedStyle
            ? "font-semibold"
            : "bg-[var(--surface-primary-container)] font-semibold text-[var(--surface-primary-on-container)]"
          : `font-medium ${idleSurfaceClass}`
      } ${className}`}
    >
      {selected && showCheck ? (
        <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2.5} />
      ) : (
        leading
      )}
      {children}
    </button>
  );
};
