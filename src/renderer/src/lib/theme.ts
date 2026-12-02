export type ThemePreference = "light" | "dark" | "system";

export interface ThemeTransitionOrigin {
  x: number;
  y: number;
}

const STORAGE_KEY = "baydesk-theme";

interface ViewTransitionLike {
  ready: Promise<void>;
  finished: Promise<void>;
  skipTransition: () => void;
}

type DocumentWithViewTransition = Document & {
  startViewTransition?: (updateCallback: () => void) => ViewTransitionLike;
};

let cleanupTimer: ReturnType<typeof setTimeout> | null = null;
let activeTransition: ViewTransitionLike | null = null;

function clearScheduledCleanup(): void {
  if (cleanupTimer !== null) {
    clearTimeout(cleanupTimer);
    cleanupTimer = null;
  }
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Extracts a crisp Circular Reveal epicenter from a click or keyboard event.
 * Compact controls (icon buttons / color circles) snap to their exact geometric
 * center; wider cards use the pointer coordinate (or center when keyboard-fired).
 */
export function getTransitionOriginFromEvent(e?: {
  clientX?: number;
  clientY?: number;
  currentTarget?: EventTarget | null;
}): ThemeTransitionOrigin | undefined {
  if (!e) return undefined;
  const el =
    e.currentTarget &&
    typeof (e.currentTarget as Element).getBoundingClientRect === "function"
      ? (e.currentTarget as Element)
      : null;

  if (el) {
    const rect = el.getBoundingClientRect();
    const isCompact = rect.width <= 72 && rect.height <= 72;
    const hasPointer =
      typeof e.clientX === "number" &&
      typeof e.clientY === "number" &&
      (e.clientX !== 0 || e.clientY !== 0);
    if (isCompact || !hasPointer) {
      return {
        x: Math.round(rect.left + rect.width / 2),
        y: Math.round(rect.top + rect.height / 2),
      };
    }
  }

  if (
    typeof e.clientX === "number" &&
    typeof e.clientY === "number" &&
    (e.clientX !== 0 || e.clientY !== 0)
  ) {
    return { x: Math.round(e.clientX), y: Math.round(e.clientY) };
  }

  return undefined;
}

export function loadThemePreference(): ThemePreference {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "light" || saved === "dark" || saved === "system") {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return "light";
}

export function saveThemePreference(pref: ThemePreference): void {
  try {
    localStorage.setItem(STORAGE_KEY, pref);
  } catch {
    // ignore storage errors
  }
}

export function resolveDarkState(pref: ThemePreference): boolean {
  if (pref === "dark") return true;
  if (pref === "light") return false;
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
  );
}

/**
 * Suppresses individual CSS transitions (without touching keyframe animations)
 * so every surface flips atomically in the exact same frame with zero stagger.
 */
export function runWithAtomicThemeUpdate(mutate: () => void): void {
  if (typeof document === "undefined") {
    mutate();
    return;
  }

  const root = document.documentElement;
  clearScheduledCleanup();
  root.classList.add("theme-switching");
  mutate();
  // Force synchronous style recalculation while transitions are disabled
  void window.getComputedStyle(root).backgroundColor;
  void root.offsetHeight;

  cleanupTimer = setTimeout(() => {
    cleanupTimer = null;
    root.classList.remove("theme-switching");
  }, 110);
}

/**
 * Runs a whole-window GPU-composited View Transition for Light <-> Dark and
 * Material You palette switches. When an `origin` is provided, expands a smooth
 * circular reveal from the clicked control; otherwise cross-fades cleanly.
 * Individual CSS transitions stay disabled during the flip so zero boxes flicker.
 */
export function runWithSmoothThemeTransition(
  mutate: () => void,
  origin?: ThemeTransitionOrigin
): void {
  if (typeof document === "undefined") {
    mutate();
    return;
  }

  const doc = document as DocumentWithViewTransition;
  if (typeof doc.startViewTransition !== "function" || prefersReducedMotion()) {
    runWithAtomicThemeUpdate(mutate);
    return;
  }

  const root = document.documentElement;
  const useRipple = Boolean(origin && typeof root.animate === "function");
  clearScheduledCleanup();

  if (activeTransition) {
    try {
      activeTransition.skipTransition();
    } catch {
      // ignore if already finished
    }
    activeTransition = null;
  }

  if (useRipple) {
    root.dataset.themeTransition = "ripple";
  } else {
    delete root.dataset.themeTransition;
  }

  let transition: ViewTransitionLike;
  try {
    transition = doc.startViewTransition(() => {
      root.classList.add("theme-switching");
      mutate();
      void window.getComputedStyle(root).backgroundColor;
      void root.offsetHeight;
    });
  } catch {
    delete root.dataset.themeTransition;
    runWithAtomicThemeUpdate(mutate);
    return;
  }

  activeTransition = transition;

  if (useRipple && origin) {
    const endRadius = Math.hypot(
      Math.max(origin.x, window.innerWidth - origin.x),
      Math.max(origin.y, window.innerHeight - origin.y)
    );
    void transition.ready
      .then(() => {
        if (activeTransition !== transition) return;
        root.animate(
          {
            clipPath: [
              `circle(0px at ${origin.x}px ${origin.y}px)`,
              `circle(${Math.ceil(endRadius)}px at ${origin.x}px ${origin.y}px)`,
            ],
          },
          {
            duration: 440,
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
            pseudoElement: "::view-transition-new(root)",
          }
        );
      })
      .catch(() => {
        // ignore aborted transition
      });
  }

  const finishCleanup = () => {
    if (activeTransition === transition) {
      activeTransition = null;
    }
    clearScheduledCleanup();
    root.classList.remove("theme-switching");
    delete root.dataset.themeTransition;
  };

  // Safety timeout in case a transition promise is interrupted
  cleanupTimer = setTimeout(finishCleanup, 620);
  void transition.finished.then(finishCleanup, finishCleanup);
}

export function applyThemeToDocument(pref: ThemePreference): boolean {
  const isDark = resolveDarkState(pref);
  if (typeof document === "undefined") return isDark;

  const root = document.documentElement;
  const wasDark = root.classList.contains("dark");
  if (wasDark === isDark) return isDark;

  runWithAtomicThemeUpdate(() => {
    root.classList.toggle("dark", isDark);
  });
  return isDark;
}
