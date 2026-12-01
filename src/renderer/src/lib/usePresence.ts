import { useEffect, useRef, useState } from "react";

/**
 * Keeps an overlay mounted during its exit animation and uses a double-rAF
 * frame on enter so CSS transitions always run smoothly on both open and close.
 */
export function usePresence(
  open: boolean,
  exitMs = 240
): { mounted: boolean; visible: boolean } {
  const [mounted, setMounted] = useState(open);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let raf1 = 0;
    let raf2 = 0;
    let exitTimer: ReturnType<typeof setTimeout> | null = null;

    if (open) {
      setMounted(true);
      raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          setVisible(true);
        });
      });
    } else {
      setVisible(false);
      exitTimer = setTimeout(() => {
        setMounted(false);
      }, exitMs);
    }

    return () => {
      if (raf1) cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
      if (exitTimer) clearTimeout(exitTimer);
    };
  }, [open, exitMs]);

  return { mounted, visible };
}

/**
 * Retains the last non-null value while a closing drawer or toast animates out.
 */
export function useStickyValue<T>(value: T | null, mounted: boolean): T | null {
  const ref = useRef<T | null>(value);
  if (value !== null) {
    ref.current = value;
  } else if (!mounted) {
    ref.current = null;
  }
  return value ?? (mounted ? ref.current : null);
}
