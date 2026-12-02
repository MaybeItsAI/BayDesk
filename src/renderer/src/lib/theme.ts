export type ThemePreference = "light" | "dark" | "system";

const STORAGE_KEY = "baydesk-theme";

let cleanupRaf1: number | null = null;
let cleanupRaf2: number | null = null;
let cleanupFallbackTimer: ReturnType<typeof setTimeout> | null = null;

function clearScheduledCleanup(): void {
  if (cleanupRaf1 !== null) {
    cancelAnimationFrame(cleanupRaf1);
    cleanupRaf1 = null;
  }
  if (cleanupRaf2 !== null) {
    cancelAnimationFrame(cleanupRaf2);
    cleanupRaf2 = null;
  }
  if (cleanupFallbackTimer !== null) {
    clearTimeout(cleanupFallbackTimer);
    cleanupFallbackTimer = null;
  }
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
 * Suppresses all CSS transitions/animations for a single paint cycle while
 * mutating document-level theme or palette attributes so every box flips in
 * exact unison with zero staggered flicker.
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

  const finish = () => {
    clearScheduledCleanup();
    root.classList.remove("theme-switching");
  };

  cleanupRaf1 = requestAnimationFrame(() => {
    cleanupRaf1 = null;
    cleanupRaf2 = requestAnimationFrame(() => {
      cleanupRaf2 = null;
      finish();
    });
  });
  cleanupFallbackTimer = setTimeout(finish, 140);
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
