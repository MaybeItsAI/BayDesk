export const GRID_COLS = 12;
export const GRID_GAP_PX = 16;

export type FreeWidgetType =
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

export interface GridWidgetConfig {
  course?: string;
  courseIndex?: number;
  noteId?: string;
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

export const FREE_WIDGET_SPECS: readonly FreeWidgetSpec[] = [
  {
    type: "board",
    label: "今日看板",
    multiInstance: false,
    minW: 4,
    minH: 3,
    maxW: 12,
    maxH: 6,
    defaultW: 7,
    defaultH: 3,
  },
  {
    type: "workspace",
    label: "工作区",
    multiInstance: false,
    minW: 4,
    minH: 4,
    maxW: 7,
    maxH: 7,
    defaultW: 5,
    defaultH: 5,
  },
  {
    type: "schedule",
    label: "日程",
    multiInstance: false,
    minW: 5,
    minH: 4,
    maxW: 12,
    maxH: 9,
    defaultW: 7,
    defaultH: 5,
  },
  {
    type: "intake",
    label: "AI 速录",
    multiInstance: false,
    minW: 4,
    minH: 2,
    maxW: 12,
    maxH: 3,
    defaultW: 6,
    defaultH: 2,
  },
  {
    type: "course",
    label: "课程",
    multiInstance: true,
    minW: 2,
    minH: 2,
    maxW: 6,
    maxH: 3,
    defaultW: 3,
    defaultH: 3,
  },
  {
    type: "note",
    label: "便签",
    multiInstance: true,
    minW: 3,
    minH: 2,
    maxW: 6,
    maxH: 5,
    defaultW: 3,
    defaultH: 3,
  },
  {
    type: "files",
    label: "文件",
    multiInstance: false,
    minW: 3,
    minH: 2,
    maxW: 8,
    maxH: 5,
    defaultW: 4,
    defaultH: 3,
  },
  {
    type: "workload",
    label: "负载",
    multiInstance: false,
    minW: 3,
    minH: 2,
    maxW: 12,
    maxH: 3,
    defaultW: 5,
    defaultH: 2,
  },
  {
    type: "review",
    label: "待确认",
    multiInstance: false,
    minW: 3,
    minH: 2,
    maxW: 6,
    maxH: 5,
    defaultW: 4,
    defaultH: 3,
  },
  {
    type: "hero",
    label: "今日概览",
    multiInstance: false,
    minW: 5,
    minH: 2,
    maxW: 12,
    maxH: 3,
    defaultW: 7,
    defaultH: 2,
  },
  {
    type: "todo",
    label: "待办",
    multiInstance: false,
    minW: 3,
    minH: 2,
    maxW: 12,
    maxH: 7,
    defaultW: 4,
    defaultH: 3,
  },
  {
    type: "today",
    label: "今日",
    multiInstance: false,
    minW: 3,
    minH: 2,
    maxW: 6,
    maxH: 6,
    defaultW: 4,
    defaultH: 3,
  },
] as const;

const SPEC_BY_TYPE = new Map<FreeWidgetType, FreeWidgetSpec>(
  FREE_WIDGET_SPECS.map((s) => [s.type, s])
);

export function getFreeWidgetSpec(type: FreeWidgetType): FreeWidgetSpec {
  return SPEC_BY_TYPE.get(type) ?? FREE_WIDGET_SPECS[0];
}

// v6: Material You Expressive 7:5 asymmetric Bento collage —
// Left 7 cols: Primary Container Hero AI capture + 3-column Board + Golden-Hours Schedule;
// Right 5 cols: Workspace panel + Tertiary Container Workload Pulse + 2 pastel Course Tiles.
export const GRID_LAYOUT_VERSION = 6;

export function createDefaultGridLayout(): GridWidgetItem[] {
  return [
    { instanceId: "hero-main", type: "hero", x: 0, y: 0, w: 7, h: 2 },
    { instanceId: "board-main", type: "board", x: 0, y: 2, w: 7, h: 3 },
    { instanceId: "schedule-main", type: "schedule", x: 0, y: 5, w: 7, h: 5 },
    { instanceId: "workspace-main", type: "workspace", x: 7, y: 0, w: 5, h: 5 },
    { instanceId: "workload-main", type: "workload", x: 7, y: 5, w: 5, h: 2 },
    { instanceId: "course-0", type: "course", x: 7, y: 7, w: 3, h: 3, config: { courseIndex: 0 } },
    { instanceId: "course-1", type: "course", x: 10, y: 7, w: 2, h: 3, config: { courseIndex: 1 } },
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
  // Hysteresis dead-zone (±0.62) prevents boundary flickering at cell midpoints
  let rawX: number;
  let rawY: number;
  if (prev) {
    const dx = floatX - prev.x;
    const dy = floatY - prev.y;
    rawX =
      Math.abs(dx) < 0.62
        ? prev.x
        : Math.round(floatX);
    rawY =
      Math.abs(dy) < 0.62
        ? prev.y
        : Math.round(floatY);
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

/**
 * Resolves collisions when `activeId` moves or resizes to `targetRect` (or when
 * a new external item is previewed at `targetRect`), pushing only overlapping
 * neighbors aside along the shortest displacement without auto-compacting whitespace.
 */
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

    // Collect unlocked items overlapping this blocker (sorted by top-left for stability)
    const colliding = Array.from(placed.values())
      .filter((it) => !lockedIds.has(it.instanceId) && rectsOverlap(it, blocker.rect))
      .sort((a, b) => a.y - b.y || a.x - b.x);

    for (const neighbor of colliding) {
      // 1. Direct 1-to-1 swap into active item's original slot when landing directly on a same-sized card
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

      // 2. Calm, predictable displacement:
      //    - Never jump a neighbor upward behind the cursor
      //    - Only nudge horizontally if it stays in bounds AND causes 0 secondary collisions
      //    - Otherwise calmly slide straight down below the blocker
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
        // Pick the closest horizontal slot (only when shift is modest, <= neighbor.w)
        cleanHoriz.sort(
          (a, b) => Math.abs(a.x - neighbor.x) - Math.abs(b.x - neighbor.x)
        );
        if (Math.abs(cleanHoriz[0].x - neighbor.x) <= Math.max(neighbor.w, blocker.rect.w)) {
          chosen = cleanHoriz[0];
        }
      }

      // Default serene displacement: slide directly down below the blocker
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

/**
 * Computes clamped new (x, y, w, h) when dragging one of the 8 Android-style resize handles.
 */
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

/**
 * Scans rows top-to-bottom for the first open slot fitting (w, h).
 */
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
  return {
    instanceId,
    type,
    x: slot.x,
    y: slot.y,
    w,
    h,
    ...(config ? { config } : {}),
  };
}

export function normalizeGridLayout(raw: unknown): GridWidgetItem[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return createDefaultGridLayout();
  }

  const seenIds = new Set<string>();
  const seenSingletons = new Set<FreeWidgetType>();
  const valid: GridWidgetItem[] = [];

  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const c = entry as Partial<GridWidgetItem>;
    if (typeof c.type !== "string" || !SPEC_BY_TYPE.has(c.type as FreeWidgetType)) {
      continue;
    }
    const type = c.type as FreeWidgetType;
    const spec = getFreeWidgetSpec(type);
    if (!spec.multiInstance && seenSingletons.has(type)) continue;

    const instanceId =
      typeof c.instanceId === "string" && c.instanceId.trim() && !seenIds.has(c.instanceId)
        ? c.instanceId
        : `${type}-${valid.length}`;
    seenIds.add(instanceId);
    if (!spec.multiInstance) seenSingletons.add(type);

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

  // Ensure zero residual overlaps on loaded layouts
  let clean: GridWidgetItem[] = [];
  for (const item of valid) {
    if (clean.some((other) => rectsOverlap(other, item))) {
      const slot = findOpenSlot(clean, item.w, item.h, GRID_COLS);
      clean.push({ ...item, x: slot.x, y: slot.y });
    } else {
      clean.push(item);
    }
  }
  return clean;
}

/**
 * Projects a canonical 12-column layout onto a narrower viewport (e.g. 6 cols)
 * without mutating the persisted 12-column coordinates.
 */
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
