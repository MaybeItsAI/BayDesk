export type ThemePreference = "light" | "dark" | "system";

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
 * Runs a whole-window GPU-composited View Transition cross-fade for Light <-> Dark
 * and Material You palette switches while keeping individual element CSS transitions
 * disabled during the snapshot flip so zero boxes flicker or lag out of sync.
 */
export function runWithSmoothThemeTransition(mutate: () => void): void {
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
  clearScheduledCleanup();

  if (activeTransition) {
    try {
      activeTransition.skipTransition();
    } catch {
      // ignore if already finished
    }
    activeTransition = null;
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
    runWithAtomicThemeUpdate(mutate);
    return;
  }

  activeTransition = transition;

  const finishCleanup = () => {
    if (activeTransition === transition) {
      activeTransition = null;
    }
    clearScheduledCleanup();
    root.classList.remove("theme-switching");
  };

  // Safety timeout in case a transition promise is interrupted
  cleanupTimer = setTimeout(finishCleanup, 420);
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
