export type ThemePreference = "light" | "dark" | "system";

const STORAGE_KEY = "baydesk-theme";

let cleanupTimer: ReturnType<typeof setTimeout> | null = null;

function clearScheduledCleanup(): void {
  if (cleanupTimer !== null) {
    clearTimeout(cleanupTimer);
    cleanupTimer = null;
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
 * Suppresses CSS transitions (without touching keyframe animations) across both
 * the immediate paint frame and Electron's async nativeTheme IPC round-trip so
 * Light <-> Dark and palette switches flip every surface cleanly in unison.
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
