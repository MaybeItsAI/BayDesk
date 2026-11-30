export type ThemePreference = "light" | "dark" | "system";

const STORAGE_KEY = "baydesk-m3-theme";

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

export function applyThemeToDocument(pref: ThemePreference): boolean {
  const isDark = resolveDarkState(pref);
  document.documentElement.classList.toggle("dark", isDark);
  return isDark;
}
