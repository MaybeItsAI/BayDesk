import {
  DEFAULT_DASHBOARD_WIDGETS,
  normalizeDashboardWidgets,
  normalizeDefaultNav,
  type DashboardWidgetConfig,
  type DefaultNavPreference,
} from "./dashboardWidgets";
import {
  createDefaultGridLayout,
  GRID_LAYOUT_VERSION,
  normalizeGridLayout,
  type GridWidgetItem,
} from "./gridLayout";

export type { DefaultNavPreference };
export { normalizeDefaultNav };
export type AccentPreference = "blue" | "teal" | "violet" | "amber" | "slate" | "indigo";
export type FontPreference = "sans" | "serif" | "mono" | "system";
export type DensityPreference = "standard" | "compact";

export interface UiPreferences {
  accent: AccentPreference;
  font: FontPreference;
  density: DensityPreference;
  defaultNav: DefaultNavPreference;
  showCoursesInSidebar: boolean;
  dashboardWidgets: DashboardWidgetConfig[];
  gridLayout: GridWidgetItem[];
  gridLayoutVersion?: number;
}

const STORAGE_KEY = "baydesk-ui-preferences";

const DEFAULT_PREFS: UiPreferences = {
  accent: "blue",
  font: "sans",
  density: "standard",
  defaultNav: "overview",
  showCoursesInSidebar: true,
  dashboardWidgets: DEFAULT_DASHBOARD_WIDGETS.map((w) => ({ ...w })),
  gridLayout: createDefaultGridLayout(),
  gridLayoutVersion: GRID_LAYOUT_VERSION,
};

const VALID_ACCENTS: AccentPreference[] = ["blue", "teal", "violet", "amber", "slate", "indigo"];
const VALID_FONTS: FontPreference[] = ["sans", "serif", "mono", "system"];
const VALID_DENSITIES: DensityPreference[] = ["standard", "compact"];

export function loadUiPreferences(): UiPreferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        ...DEFAULT_PREFS,
        dashboardWidgets: DEFAULT_DASHBOARD_WIDGETS.map((w) => ({ ...w })),
        gridLayout: createDefaultGridLayout(),
      };
    }
    const parsed = JSON.parse(raw) as Partial<UiPreferences> & { defaultNav?: string };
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
      defaultNav: normalizeDefaultNav(parsed.defaultNav),
      showCoursesInSidebar:
        typeof parsed.showCoursesInSidebar === "boolean"
          ? parsed.showCoursesInSidebar
          : DEFAULT_PREFS.showCoursesInSidebar,
      dashboardWidgets: normalizeDashboardWidgets(parsed.dashboardWidgets),
      gridLayout:
        parsed.gridLayoutVersion === GRID_LAYOUT_VERSION
          ? normalizeGridLayout(parsed.gridLayout)
          : createDefaultGridLayout(),
      gridLayoutVersion: GRID_LAYOUT_VERSION,
    };
  } catch {
    return {
      ...DEFAULT_PREFS,
      dashboardWidgets: DEFAULT_DASHBOARD_WIDGETS.map((w) => ({ ...w })),
      gridLayout: createDefaultGridLayout(),
    };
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
