import {
  APP_SHORTCUT_SPECS,
  type AppShortcutId,
  type CustomShortcutMap,
} from "./appShortcuts";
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
import { isValidShortcutSpecObject } from "./shortcut";
import { runWithAtomicThemeUpdate } from "./theme";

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
  customShortcuts?: CustomShortcutMap;
  enabledWorkspaceModules?: string[];
}

const STORAGE_KEY = "baydesk-ui-preferences";

const DEFAULT_PREFS: UiPreferences = {
  accent: "blue",
  font: "sans",
  density: "standard",
  defaultNav: "overview",
  showCoursesInSidebar: false,
  dashboardWidgets: DEFAULT_DASHBOARD_WIDGETS.map((w) => ({ ...w })),
  gridLayout: createDefaultGridLayout(),
  gridLayoutVersion: GRID_LAYOUT_VERSION,
  customShortcuts: {},
};

const VALID_ACCENTS: AccentPreference[] = ["blue", "teal", "violet", "amber", "slate", "indigo"];
const VALID_FONTS: FontPreference[] = ["sans", "serif", "mono", "system"];
const VALID_DENSITIES: DensityPreference[] = ["standard", "compact"];
const VALID_SHORTCUT_IDS = new Set<string>(Object.keys(APP_SHORTCUT_SPECS));

function sanitizeCustomShortcuts(raw: unknown): CustomShortcutMap {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const result: CustomShortcutMap = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!VALID_SHORTCUT_IDS.has(k)) continue;
    if (isValidShortcutSpecObject(v)) {
      result[k as AppShortcutId] = { ...v };
    }
  }
  return result;
}

export function loadUiPreferences(): UiPreferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        ...DEFAULT_PREFS,
        dashboardWidgets: DEFAULT_DASHBOARD_WIDGETS.map((w) => ({ ...w })),
        gridLayout: createDefaultGridLayout(),
        customShortcuts: {},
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
      showCoursesInSidebar: false,
      dashboardWidgets: normalizeDashboardWidgets(parsed.dashboardWidgets),
      gridLayout:
        parsed.gridLayoutVersion === GRID_LAYOUT_VERSION
          ? normalizeGridLayout(parsed.gridLayout)
          : createDefaultGridLayout(),
      gridLayoutVersion: GRID_LAYOUT_VERSION,
      customShortcuts: sanitizeCustomShortcuts(parsed.customShortcuts),
      enabledWorkspaceModules: Array.isArray(parsed.enabledWorkspaceModules)
        ? parsed.enabledWorkspaceModules.filter(
            (id): id is string => typeof id === "string" && id.trim().length > 0
          )
        : undefined,
    };
  } catch {
    return {
      ...DEFAULT_PREFS,
      dashboardWidgets: DEFAULT_DASHBOARD_WIDGETS.map((w) => ({ ...w })),
      gridLayout: createDefaultGridLayout(),
      customShortcuts: {},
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
  const root = document.documentElement;
  const accentChanged = root.dataset.accent && root.dataset.accent !== prefs.accent;
  const apply = () => {
    root.dataset.accent = prefs.accent;
    root.dataset.font = prefs.font;
    root.dataset.density = prefs.density;
  };
  if (accentChanged) {
    runWithAtomicThemeUpdate(apply);
  } else {
    apply();
  }
}
