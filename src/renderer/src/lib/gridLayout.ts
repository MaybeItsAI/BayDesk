import {
  dashboardRegistry,
  getDashboardRegistrySnapshot,
  type RegisteredDashboardCard,
} from "./dashboardRegistry.ts";

export const GRID_COLS = 12;
export const GRID_GAP_PX = 16;

export type BuiltinFreeWidgetType =
  | "board"
  | "workspace"
  | "schedule"
  | "intake"
  | "course"
  | "note"
  | "files"
  | "workload"
  | "review"
  | "hero"
  | "todo"
  | "today";

/**
 * Open widget type string supporting both built-in host/plugin widgets and
 * dynamically installed external plugin dashboard cards.
 */
export type FreeWidgetType = BuiltinFreeWidgetType | (string & {});

export interface GridWidgetConfig {
  course?: string;
  courseIndex?: number;
  noteId?: string;
  pluginId?: string;
}

export interface GridWidgetItem {
  instanceId: string;
  type: FreeWidgetType;
  x: number;
  y: number;
  w: number;
  h: number;
  config?: GridWidgetConfig;
}

export interface GridRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FreeWidgetSpec {
  type: FreeWidgetType;
  pluginId?: string;
  source: "core" | "builtin" | "local";
  label: string;
  multiInstance: boolean;
  minW: number;
  minH: number;
  maxW: number;
  maxH: number;
  defaultW: number;
  defaultH: number;
}

export type ResizeEdge = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

export interface GridMetrics {
  cols: number;
  gap: number;
  colWidth: number;
  rowHeight: number;
  stepX: number;
  stepY: number;
}

const VALID_CARD_TYPE_RE = /^[a-z0-9][a-z0-9._:-]{1,63}$/;

const FALLBACK_UNKNOWN_SPEC: FreeWidgetSpec = {
  type: "unknown",
  source: "local",
  label: "插件卡片",
  multiInstance: false,
  minW: 2,
  minH: 2,
  maxW: 12,
  maxH: 12,
  defaultW: 4,
  defaultH: 2,
};

function cardToFreeSpec(card: RegisteredDashboardCard): FreeWidgetSpec {
  return {
    type: card.id,
    pluginId: card.pluginId,
    source: card.source,
    label: card.shortLabel || card.title,
    multiInstance: card.grid.multiInstance,
    minW: card.grid.minW,
    minH: card.grid.minH,
    maxW: card.grid.maxW,
    maxH: card.grid.maxH,
    defaultW: card.grid.defaultW,
    defaultH: card.grid.defaultH,
  };
}

/**
 * Returns live grid widget specs from the single unified dashboard registry,
 * including core cards, builtin Workload plugin, and active external plugin cards.
 */
export function getFreeWidgetSpecs(): FreeWidgetSpec[] {
  return getDashboardRegistrySnapshot().gridCards.map(cardToFreeSpec);
}

/** Static snapshot view kept for backward compatibility with existing callers. */
export const FREE_WIDGET_SPECS: readonly FreeWidgetSpec[] = getFreeWidgetSpecs();

export function isRegisteredGridWidget(type: string): boolean {
  return dashboardRegistry.hasGridCard(type);
}

export function getFreeWidgetSpec(type: FreeWidgetType): FreeWidgetSpec {
  const card = dashboardRegistry.getCard(type);
  if (card && card.surfaces.includes("grid")) {
    return cardToFreeSpec(card);
  }
  return { ...FALLBACK_UNKNOWN_SPEC, type };
}

// v8: Balanced 6:6 equal-width modular dashboard layout —
// Preserved at version 8 so existing users keep their custom positions/sizes on upgrade.
export const GRID_LAYOUT_VERSION = 8;

export function createDefaultGridLayout(): GridWidgetItem[] {
  return [
    { instanceId: "hero-main", type: "hero", x: 0, y: 0, w: 6, h: 2 },
    { instanceId: "board-main", type: "board", x: 0, y: 2, w: 6, h: 4 },
    { instanceId: "schedule-main", type: "schedule", x: 0, y: 6, w: 6, h: 6 },
    { instanceId: "workspace-main", type: "workspace", x: 6, y: 0, w: 6, h: 12 },
  ];
}

export function computeGridMetrics(
  containerWidth: number,
  cols = GRID_COLS,
  gap = GRID_GAP_PX
): GridMetrics {
  const safeWidth = Math.max(320, containerWidth);
  const colWidth = Math.max(24, (safeWidth - gap * (cols - 1)) / cols);
  const rowHeight = Math.max(60, Math.min(84, Math.round(colWidth * 0.8)));
  return {
    cols,
    gap,
    colWidth,
    rowHeight,
    stepX: colWidth + gap,
    stepY: rowHeight + gap,
  };
}

export function rectToPixels(rect: GridRect, m: GridMetrics): {
  left: number;
  top: number;
  width: number;
  height: number;
} {
  return {
    left: Math.round(rect.x * m.stepX),
    top: Math.round(rect.y * m.stepY),
    width: Math.round(rect.w * m.colWidth + (rect.w - 1) * m.gap),
    height: Math.round(rect.h * m.rowHeight + (rect.h - 1) * m.gap),
  };
}

export function pixelsToGridPos(
  pxLeft: number,
  pxTop: number,
  w: number,
  m: GridMetrics,
  prev?: { x: number; y: number }
): { x: number; y: number } {
  const floatX = pxLeft / m.stepX;
  const floatY = pxTop / m.stepY;
  let rawX: number;
  let rawY: number;
  if (prev) {
    const dx = floatX - prev.x;
    const dy = floatY - prev.y;
    rawX = Math.abs(dx) < 0.62 ? prev.x : Math.round(floatX);
    rawY = Math.abs(dy) < 0.62 ? prev.y : Math.round(floatY);
  } else {
    rawX = Math.round(floatX);
    rawY = Math.round(floatY);
  }
  return {
    x: Math.max(0, Math.min(m.cols - w, rawX)),
    y: Math.max(0, rawY),
  };
}

export function rectsOverlap(a: GridRect, b: GridRect): boolean {
  return (
    a.x < b.x + b.w &&
    a.x + a.w > b.x &&
    a.y < b.y + b.h &&
    a.y + a.h > b.y
  );
}

export function clampRect(
  rect: GridRect,
  spec: FreeWidgetSpec,
  cols = GRID_COLS
): GridRect {
  const w = Math.max(spec.minW, Math.min(Math.min(spec.maxW, cols), Math.round(rect.w)));
  const h = Math.max(spec.minH, Math.min(spec.maxH, Math.round(rect.h)));
  const x = Math.max(0, Math.min(cols - w, Math.round(rect.x)));
  const y = Math.max(0, Math.round(rect.y));
  return { x, y, w, h };
}

export function resolveCollisions(
  baseItems: readonly GridWidgetItem[],
  activeId: string,
  targetRect: GridRect,
  cols = GRID_COLS
): GridWidgetItem[] {
  const activeOrig = baseItems.find((i) => i.instanceId === activeId) ?? null;
  const placed = new Map<string, GridWidgetItem>();
  for (const item of baseItems) {
    placed.set(item.instanceId, { ...item });
  }

  if (activeOrig) {
    placed.set(activeId, {
      ...activeOrig,
      x: Math.max(0, Math.min(cols - targetRect.w, targetRect.x)),
      y: Math.max(0, targetRect.y),
      w: targetRect.w,
      h: targetRect.h,
    });
  }

  const lockedIds = new Set<string>();
  const lockedRects: Array<{ id: string; rect: GridRect }> = [];
  const queue: Array<{ id: string; rect: GridRect }> = [];

  const clampedActive: GridRect = {
    x: Math.max(0, Math.min(cols - targetRect.w, targetRect.x)),
    y: Math.max(0, targetRect.y),
    w: targetRect.w,
    h: targetRect.h,
  };

  lockedIds.add(activeId);
  lockedRects.push({ id: activeId, rect: clampedActive });
  queue.push({ id: activeId, rect: clampedActive });

  while (queue.length > 0) {
    const blocker = queue.shift()!;

    const colliding = Array.from(placed.values())
      .filter((it) => !lockedIds.has(it.instanceId) && rectsOverlap(it, blocker.rect))
      .sort((a, b) => a.y - b.y || a.x - b.x);

    for (const neighbor of colliding) {
      if (
        blocker.id === activeId &&
        activeOrig &&
        blocker.rect.x === neighbor.x &&
        blocker.rect.y === neighbor.y &&
        activeOrig.w === neighbor.w &&
        activeOrig.h === neighbor.h
      ) {
        const swapRect: GridRect = {
          x: activeOrig.x,
          y: activeOrig.y,
          w: neighbor.w,
          h: neighbor.h,
        };
        const swapFree = !lockedRects.some((l) => rectsOverlap(swapRect, l.rect));
        if (swapFree) {
          const swappedNeighbor: GridWidgetItem = {
            ...neighbor,
            x: swapRect.x,
            y: swapRect.y,
          };
          placed.set(neighbor.instanceId, swappedNeighbor);
          lockedIds.add(neighbor.instanceId);
          lockedRects.push({ id: neighbor.instanceId, rect: swappedNeighbor });
          queue.push({ id: neighbor.instanceId, rect: swappedNeighbor });
          continue;
        }
      }

      const downY = blocker.rect.y + blocker.rect.h;
      const horizCandidates: Array<{ x: number; y: number }> = [];
      const rightX = blocker.rect.x + blocker.rect.w;
      if (rightX + neighbor.w <= cols) {
        horizCandidates.push({ x: rightX, y: neighbor.y });
      }
      const leftX = blocker.rect.x - neighbor.w;
      if (leftX >= 0) {
        horizCandidates.push({ x: leftX, y: neighbor.y });
      }

      const cleanHoriz = horizCandidates.filter((c) => {
        const test: GridRect = { x: c.x, y: c.y, w: neighbor.w, h: neighbor.h };
        const hitsLocked = lockedRects.some((l) => rectsOverlap(test, l.rect));
        if (hitsLocked) return false;
        const hitsOther = Array.from(placed.values()).some(
          (other) =>
            other.instanceId !== neighbor.instanceId &&
            !lockedIds.has(other.instanceId) &&
            rectsOverlap(test, other)
        );
        return !hitsOther;
      });

      let chosen: { x: number; y: number } | null = null;
      if (cleanHoriz.length > 0) {
        cleanHoriz.sort(
          (a, b) => Math.abs(a.x - neighbor.x) - Math.abs(b.x - neighbor.x)
        );
        if (Math.abs(cleanHoriz[0].x - neighbor.x) <= Math.max(neighbor.w, blocker.rect.w)) {
          chosen = cleanHoriz[0];
        }
      }

      if (!chosen) {
        let targetY = downY;
        while (
          lockedRects.some((l) =>
            rectsOverlap(
              { x: neighbor.x, y: targetY, w: neighbor.w, h: neighbor.h },
              l.rect
            )
          )
        ) {
          targetY += 1;
        }
        chosen = { x: neighbor.x, y: targetY };
      }

      const moved: GridWidgetItem = {
        ...neighbor,
        x: chosen.x,
        y: chosen.y,
      };
      placed.set(neighbor.instanceId, moved);
      lockedIds.add(neighbor.instanceId);
      lockedRects.push({ id: neighbor.instanceId, rect: moved });
      queue.push({ id: neighbor.instanceId, rect: moved });
    }
  }

  return baseItems.map((orig) => placed.get(orig.instanceId) ?? orig);
}

export function computeResizedRect(
  startRect: GridRect,
  edge: ResizeEdge,
  deltaCols: number,
  deltaRows: number,
  spec: FreeWidgetSpec,
  cols = GRID_COLS
): GridRect {
  let { x, y, w, h } = startRect;
  const maxW = Math.min(spec.maxW, cols);

  if (edge.includes("e")) {
    w = Math.max(spec.minW, Math.min(maxW, Math.min(cols - x, startRect.w + deltaCols)));
  }
  if (edge.includes("w")) {
    const rightEdge = startRect.x + startRect.w;
    const rawW = startRect.w - deltaCols;
    w = Math.max(spec.minW, Math.min(maxW, Math.min(rightEdge, rawW)));
    x = rightEdge - w;
  }
  if (edge.includes("s")) {
    h = Math.max(spec.minH, Math.min(spec.maxH, startRect.h + deltaRows));
  }
  if (edge.includes("n")) {
    const bottomEdge = startRect.y + startRect.h;
    const rawH = startRect.h - deltaRows;
    h = Math.max(spec.minH, Math.min(spec.maxH, Math.min(bottomEdge, rawH)));
    y = bottomEdge - h;
  }

  return { x, y, w, h };
}

export function findOpenSlot(
  items: readonly GridWidgetItem[],
  w: number,
  h: number,
  cols = GRID_COLS
): { x: number; y: number } {
  const maxY = items.reduce((m, it) => Math.max(m, it.y + it.h), 0);
  for (let y = 0; y <= maxY + 2; y++) {
    for (let x = 0; x <= cols - w; x++) {
      const probe: GridRect = { x, y, w, h };
      if (!items.some((it) => rectsOverlap(probe, it))) {
        return { x, y };
      }
    }
  }
  return { x: 0, y: maxY };
}

export function createGridWidgetInstance(
  type: FreeWidgetType,
  items: readonly GridWidgetItem[],
  pos?: { x: number; y: number },
  config?: GridWidgetConfig,
  cols = GRID_COLS
): GridWidgetItem {
  const spec = getFreeWidgetSpec(type);
  const w = Math.min(spec.defaultW, cols);
  const h = spec.defaultH;
  const slot = pos
    ? {
        x: Math.max(0, Math.min(cols - w, pos.x)),
        y: Math.max(0, pos.y),
      }
    : findOpenSlot(items, w, h, cols);
  const instanceId = `${type}-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 6)}`;
  const mergedConfig: GridWidgetConfig | undefined =
    config || spec.pluginId
      ? { ...(spec.pluginId ? { pluginId: spec.pluginId } : {}), ...(config ?? {}) }
      : undefined;
  return {
    instanceId,
    type,
    x: slot.x,
    y: slot.y,
    w,
    h,
    ...(mergedConfig ? { config: mergedConfig } : {}),
  };
}

/**
 * Normalizes persisted grid layouts while PRESERVING valid unknown/unloaded plugin card
 * IDs so disabling or restarting before plugins hydrate never deletes user card positions.
 */
export function normalizeGridLayout(raw: unknown): GridWidgetItem[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return createDefaultGridLayout();
  }

  const seenIds = new Set<string>();
  const seenSingletons = new Set<string>();
  const valid: GridWidgetItem[] = [];

  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const c = entry as Partial<GridWidgetItem>;
    if (typeof c.type !== "string" || !VALID_CARD_TYPE_RE.test(c.type.trim())) {
      continue;
    }
    const type = c.type.trim() as FreeWidgetType;
    const isRegistered = isRegisteredGridWidget(type);
    const spec = getFreeWidgetSpec(type);

    if (isRegistered && !spec.multiInstance && seenSingletons.has(type)) continue;

    const instanceId =
      typeof c.instanceId === "string" && c.instanceId.trim() && !seenIds.has(c.instanceId)
        ? c.instanceId
        : `${type}-${valid.length}`;
    seenIds.add(instanceId);
    if (isRegistered && !spec.multiInstance) seenSingletons.add(type);

    const clamped = clampRect(
      {
        x: typeof c.x === "number" && Number.isFinite(c.x) ? c.x : 0,
        y: typeof c.y === "number" && Number.isFinite(c.y) ? c.y : 0,
        w: typeof c.w === "number" && Number.isFinite(c.w) ? c.w : spec.defaultW,
        h: typeof c.h === "number" && Number.isFinite(c.h) ? c.h : spec.defaultH,
      },
      spec,
      GRID_COLS
    );

    const item: GridWidgetItem = {
      instanceId,
      type,
      ...clamped,
      ...(c.config && typeof c.config === "object" ? { config: c.config } : {}),
    };
    valid.push(item);
  }

  if (valid.length === 0) {
    return createDefaultGridLayout();
  }

  // Only de-overlap currently registered visible items; keep inactive plugin items intact
  const visible: GridWidgetItem[] = [];
  const inactivePreserved: GridWidgetItem[] = [];
  for (const item of valid) {
    if (!isRegisteredGridWidget(item.type)) {
      inactivePreserved.push(item);
      continue;
    }
    if (visible.some((other) => rectsOverlap(other, item))) {
      const slot = findOpenSlot(visible, item.w, item.h, GRID_COLS);
      visible.push({ ...item, x: slot.x, y: slot.y });
    } else {
      visible.push(item);
    }
  }
  return [...visible, ...inactivePreserved];
}

/**
 * Splits a persisted grid layout into active visible items (registered now) and
 * preserved items belonging to temporarily disabled/unloaded plugins.
 */
export function partitionGridLayout(items: readonly GridWidgetItem[]): {
  visible: GridWidgetItem[];
  preservedInactive: GridWidgetItem[];
} {
  const visible: GridWidgetItem[] = [];
  const preservedInactive: GridWidgetItem[] = [];
  for (const item of items) {
    if (isRegisteredGridWidget(item.type)) {
      visible.push(item);
    } else {
      preservedInactive.push(item);
    }
  }
  return { visible, preservedInactive };
}

export function mergeVisibleGridLayoutUpdate(
  fullLayout: readonly GridWidgetItem[],
  nextVisible: readonly GridWidgetItem[]
): GridWidgetItem[] {
  const { preservedInactive } = partitionGridLayout(fullLayout);
  return [...nextVisible, ...preservedInactive];
}

export function projectLayoutToCols(
  items: readonly GridWidgetItem[],
  displayCols: number
): GridWidgetItem[] {
  if (displayCols >= GRID_COLS) return [...items];
  const sorted = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
  const placed: GridWidgetItem[] = [];
  for (const item of sorted) {
    const w = Math.max(2, Math.min(displayCols, Math.round((item.w / GRID_COLS) * displayCols)));
    const slot = findOpenSlot(placed, w, item.h, displayCols);
    placed.push({ ...item, x: slot.x, y: slot.y, w });
  }
  return placed;
}

export function getGridContentRows(items: readonly GridWidgetItem[]): number {
  return items.reduce((max, it) => Math.max(max, it.y + it.h), 6);
}
