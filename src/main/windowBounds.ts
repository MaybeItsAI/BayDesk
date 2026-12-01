export interface WindowBounds {
  x?: number;
  y?: number;
  width: number;
  height: number;
  isMaximized?: boolean;
}

export interface RectArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const DEFAULT_MAIN_WIDTH = 1220;
export const DEFAULT_MAIN_HEIGHT = 780;
export const MIN_MAIN_WIDTH = 940;
export const MIN_MAIN_HEIGHT = 620;

export function getInitialWindowBackground(
  theme: "light" | "dark" | "system" | undefined,
  systemDark: boolean,
  platform: string
): string {
  if (platform === "darwin") return "#00000000";
  const isDark = theme === "dark" || (theme !== "light" && systemDark);
  return isDark ? "#181c25" : "#ffffff";
}

function overlapsWorkArea(bounds: Required<Pick<WindowBounds, "x" | "y" | "width" | "height">>, area: RectArea): boolean {
  const minVisible = 80;
  const overlapX =
    Math.min(bounds.x + bounds.width, area.x + area.width) -
    Math.max(bounds.x, area.x);
  const overlapY =
    Math.min(bounds.y + bounds.height, area.y + area.height) -
    Math.max(bounds.y, area.y);
  return overlapX >= minVisible && overlapY >= minVisible;
}

export function resolveSafeWindowBounds(
  saved: WindowBounds | undefined,
  workAreas: readonly RectArea[]
): WindowBounds {
  const width = Math.max(
    MIN_MAIN_WIDTH,
    Math.round(saved?.width ?? DEFAULT_MAIN_WIDTH)
  );
  const height = Math.max(
    MIN_MAIN_HEIGHT,
    Math.round(saved?.height ?? DEFAULT_MAIN_HEIGHT)
  );
  const isMaximized = Boolean(saved?.isMaximized);

  if (
    typeof saved?.x === "number" &&
    typeof saved?.y === "number" &&
    Number.isFinite(saved.x) &&
    Number.isFinite(saved.y)
  ) {
    const candidate = {
      x: Math.round(saved.x),
      y: Math.round(saved.y),
      width,
      height,
    };
    if (
      workAreas.length === 0 ||
      workAreas.some((area) => overlapsWorkArea(candidate, area))
    ) {
      return { ...candidate, isMaximized };
    }
  }

  return { width, height, isMaximized };
}
