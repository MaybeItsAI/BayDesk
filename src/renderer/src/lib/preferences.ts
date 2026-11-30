export type AccentPreference = "blue" | "indigo" | "teal" | "violet" | "slate";
export type FontPreference = "sans" | "serif" | "mono" | "system";
export type DensityPreference = "standard" | "compact";
export type DefaultNavPreference = "overview" | "calendar" | "files";

export interface UiPreferences {
  accent: AccentPreference;
  font: FontPreference;
  density: DensityPreference;
  defaultNav: DefaultNavPreference;
  showCoursesInSidebar: boolean;
}

const STORAGE_KEY = "baydesk-ui-preferences";

const DEFAULT_PREFS: UiPreferences = {
  accent: "blue",
  font: "sans",
  density: "standard",
  defaultNav: "overview",
  showCoursesInSidebar: true,
};

const VALID_ACCENTS: AccentPreference[] = ["blue", "indigo", "teal", "violet", "slate"];
const VALID_FONTS: FontPreference[] = ["sans", "serif", "mono", "system"];
const VALID_DENSITIES: DensityPreference[] = ["standard", "compact"];
const VALID_NAVS: DefaultNavPreference[] = ["overview", "calendar", "files"];

export function loadUiPreferences(): UiPreferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<UiPreferences>;
    return {
      accent:
        parsed.accent && VALID_ACCENTS.includes(parsed.accent)
          ? parsed.accent
          : DEFAULT_PREFS.accent,
      font:
        parsed.font && VALID_FONTS.includes(parsed.font)
          ? parsed.font
          : DEFAULT_PREFS.font,
      density:
        parsed.density && VALID_DENSITIES.includes(parsed.density)
          ? parsed.density
          : DEFAULT_PREFS.density,
      defaultNav:
        parsed.defaultNav && VALID_NAVS.includes(parsed.defaultNav)
          ? parsed.defaultNav
          : DEFAULT_PREFS.defaultNav,
      showCoursesInSidebar:
        typeof parsed.showCoursesInSidebar === "boolean"
          ? parsed.showCoursesInSidebar
          : DEFAULT_PREFS.showCoursesInSidebar,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function saveUiPreferences(prefs: UiPreferences): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export function applyUiPreferencesToDocument(prefs: UiPreferences): void {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.accent = prefs.accent;
  document.documentElement.dataset.font = prefs.font;
  document.documentElement.dataset.density = prefs.density;
}
