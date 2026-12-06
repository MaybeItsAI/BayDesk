import React, {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { X } from "lucide-react";
import {
  computeGridMetrics,
  computeResizedRect,
  createGridWidgetInstance,
  getFreeWidgetSpec,
  getGridContentRows,
  GRID_COLS,
  pixelsToGridPos,
  projectLayoutToCols,
  rectsOverlap,
  rectToPixels,
  resolveCollisions,
  type FreeWidgetType,
  type GridRect,
  type GridWidgetConfig,
  type GridWidgetItem,
  type ResizeEdge,
} from "../../lib/gridLayout";

export interface ExternalDragPayload {
  type: FreeWidgetType;
  config?: GridWidgetConfig;
  clientX: number;
  clientY: number;
}

export interface FreeformGridHandle {
  commitExternalDrop: (payload: ExternalDragPayload) => boolean;
}

interface FreeformGridProps {
  items: GridWidgetItem[];
  editMode: boolean;
  selectedId: string | null;
  externalDrag: ExternalDragPayload | null;
  onSelectId: (id: string | null) => void;
  onEnterEditMode: () => void;
  onChangeLayout: (next: GridWidgetItem[]) => void;
  onRemoveItem: (instanceId: string) => void;
  renderItem: (
    item: GridWidgetItem,
    meta: { isLifted: boolean; isSelected: boolean }
  ) => React.ReactNode;
}

interface ActiveDragState {
  instanceId: string;
  baseItems: GridWidgetItem[];
  startClientX: number;
  startClientY: number;
  origLeft: number;
  origTop: number;
  liveLeft: number;
  liveTop: number;
  w: number;
  h: number;
  hoverX: number;
  hoverY: number;
  previewItems: GridWidgetItem[];
}

interface ActiveResizeState {
  instanceId: string;
  edge: ResizeEdge;
  baseItems: GridWidgetItem[];
  startClientX: number;
  startClientY: number;
  startRect: GridRect;
  startPx: { left: number; top: number; width: number; height: number };
  livePx: { left: number; top: number; width: number; height: number };
  targetRect: GridRect;
  previewItems: GridWidgetItem[];
}

interface PendingPressState {
  instanceId: string;
  pointerId: number;
  startClientX: number;
  startClientY: number;
  chargeTimer: ReturnType<typeof setTimeout> | null;
  liftTimer: ReturnType<typeof setTimeout> | null;
}

const CHARGE_START_MS = 65;
const LONG_PRESS_MS = 320;
const MOVE_CANCEL_PX = 6;
const EDIT_DRAG_THRESHOLD_PX = 5;
const NEIGHBOR_DWELL_MS = 175;

function isInteractiveInput(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(
    target.closest(
      "input, textarea, select, [contenteditable='true'], [data-no-drag='true']"
    )
  );
}

function overlapsAnyNeighbor(
  items: readonly GridWidgetItem[],
  excludeId: string,
  rect: GridRect
): boolean {
  return items.some(
    (it) => it.instanceId !== excludeId && rectsOverlap(it, rect)
  );
}

export const FreeformGrid = React.forwardRef<FreeformGridHandle, FreeformGridProps>(
  (
    {
      items,
      editMode,
      selectedId,
      externalDrag,
      onSelectId,
      onEnterEditMode,
      onChangeLayout,
      onRemoveItem,
      renderItem,
    },
    ref
  ) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const [containerWidth, setContainerWidth] = useState(1120);
    const [chargingId, setChargingId] = useState<string | null>(null);
    const [dragState, setDragState] = useState<ActiveDragState | null>(null);
    const [resizeState, setResizeState] = useState<ActiveResizeState | null>(null);
    const [settledExternalGhost, setSettledExternalGhost] = useState<GridRect | null>(
      null
    );

    const pendingRef = useRef<PendingPressState | null>(null);
    const dwellTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const externalDwellRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const suppressNextClickRef = useRef(false);

    useEffect(() => {
      const el = containerRef.current;
      if (!el) return;
      const update = () => {
        const w = el.clientWidth;
        if (w > 0) setContainerWidth(w);
      };
      update();
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => ro.disconnect();
    }, []);

    const displayCols =
      containerWidth >= 820 ? GRID_COLS : containerWidth >= 540 ? 6 : 4;
    const isFullGrid = displayCols === GRID_COLS;
    const metrics = useMemo(
      () => computeGridMetrics(containerWidth, displayCols),
      [containerWidth, displayCols]
    );
    const canonicalMetrics = useMemo(
      () => computeGridMetrics(containerWidth, GRID_COLS),
      [containerWidth]
    );

    const clearDwellTimer = useCallback(() => {
      if (dwellTimerRef.current) {
        clearTimeout(dwellTimerRef.current);
        dwellTimerRef.current = null;
      }
    }, []);

    // Live Drop Ghost for dragging a new widget out of WidgetDrawer
    const rawExternalGhost = useMemo<GridRect | null>(() => {
      if (!externalDrag || !containerRef.current) return null;
      const bounds = containerRef.current.getBoundingClientRect();
      const inside =
        externalDrag.clientX >= bounds.left - 24 &&
        externalDrag.clientX <= bounds.right + 24 &&
        externalDrag.clientY >= bounds.top - 24 &&
        externalDrag.clientY <= bounds.bottom + 140;
      if (!inside) return null;

      const spec = getFreeWidgetSpec(externalDrag.type);
      const activeMetrics = isFullGrid ? canonicalMetrics : metrics;
      const w = Math.min(spec.defaultW, activeMetrics.cols);
      const h = spec.defaultH;
      const pxW = w * activeMetrics.colWidth + (w - 1) * activeMetrics.gap;
      const pxH = h * activeMetrics.rowHeight + (h - 1) * activeMetrics.gap;
      const relLeft = externalDrag.clientX - bounds.left - pxW / 2;
      const relTop = externalDrag.clientY - bounds.top - pxH / 2;
      const pos = pixelsToGridPos(relLeft, relTop, w, activeMetrics);
      return { x: pos.x, y: pos.y, w, h };
    }, [externalDrag, isFullGrid, canonicalMetrics, metrics]);

    const rawExtKey = rawExternalGhost
      ? `${rawExternalGhost.x},${rawExternalGhost.y},${rawExternalGhost.w},${rawExternalGhost.h}`
      : null;

    useEffect(() => {
      if (externalDwellRef.current) {
        clearTimeout(externalDwellRef.current);
        externalDwellRef.current = null;
      }
      if (!rawExternalGhost) {
        setSettledExternalGhost(null);
        return;
      }
      const base = isFullGrid ? items : projectLayoutToCols(items, displayCols);
      if (!overlapsAnyNeighbor(base, "__external_incoming__", rawExternalGhost)) {
        setSettledExternalGhost(rawExternalGhost);
        return;
      }
      externalDwellRef.current = setTimeout(() => {
        setSettledExternalGhost(rawExternalGhost);
      }, NEIGHBOR_DWELL_MS);
      return () => {
        if (externalDwellRef.current) {
          clearTimeout(externalDwellRef.current);
          externalDwellRef.current = null;
        }
      };
    }, [rawExtKey, isFullGrid, displayCols]); // eslint-disable-line react-hooks/exhaustive-deps

    const externalPreview = useMemo<{
      ghost: GridRect;
      items: GridWidgetItem[];
    } | null>(() => {
      if (!rawExternalGhost) return null;
      const activeMetrics = isFullGrid ? canonicalMetrics : metrics;
      const base = isFullGrid ? items : projectLayoutToCols(items, displayCols);
      const settledMatches =
        settledExternalGhost &&
        settledExternalGhost.x === rawExternalGhost.x &&
        settledExternalGhost.y === rawExternalGhost.y;
      const resolved = settledMatches
        ? resolveCollisions(
            base,
            "__external_incoming__",
            rawExternalGhost,
            activeMetrics.cols
          )
        : base;
      return { ghost: rawExternalGhost, items: resolved };
    }, [
      rawExternalGhost,
      settledExternalGhost,
      isFullGrid,
      canonicalMetrics,
      metrics,
      items,
      displayCols,
    ]);

    useImperativeHandle(
      ref,
      () => ({
        commitExternalDrop(payload: ExternalDragPayload): boolean {
          if (!containerRef.current) return false;
          const bounds = containerRef.current.getBoundingClientRect();
          const inside =
            payload.clientX >= bounds.left - 24 &&
            payload.clientX <= bounds.right + 24 &&
            payload.clientY >= bounds.top - 24 &&
            payload.clientY <= bounds.bottom + 140;
          if (!inside) return false;

          const spec = getFreeWidgetSpec(payload.type);
          const w = Math.min(spec.defaultW, GRID_COLS);
          const h = spec.defaultH;
          const pxW = w * canonicalMetrics.colWidth + (w - 1) * canonicalMetrics.gap;
          const pxH = h * canonicalMetrics.rowHeight + (h - 1) * canonicalMetrics.gap;
          const relLeft = payload.clientX - bounds.left - pxW / 2;
          const relTop = payload.clientY - bounds.top - pxH / 2;
          const pos = pixelsToGridPos(relLeft, relTop, w, canonicalMetrics);

          const newItem = createGridWidgetInstance(
            payload.type,
            items,
            pos,
            payload.config,
            GRID_COLS
          );
          const withNew = [...items, newItem];
          const resolved = resolveCollisions(
            withNew,
            newItem.instanceId,
            { x: newItem.x, y: newItem.y, w: newItem.w, h: newItem.h },
            GRID_COLS
          );
          onChangeLayout(resolved);
          onSelectId(newItem.instanceId);
          return true;
        },
      }),
      [canonicalMetrics, items, onChangeLayout, onSelectId]
    );

    const startWidgetDrag = useCallback(
      (item: GridWidgetItem, clientX: number, clientY: number) => {
        if (!isFullGrid) return;
        clearDwellTimer();
        setChargingId(null);
        const px = rectToPixels(item, canonicalMetrics);
        const snapshot = items.map((i) => ({ ...i }));
        suppressNextClickRef.current = true;
        onSelectId(item.instanceId);
        setDragState({
          instanceId: item.instanceId,
          baseItems: snapshot,
          startClientX: clientX,
          startClientY: clientY,
          origLeft: px.left,
          origTop: px.top,
          liveLeft: px.left,
          liveTop: px.top,
          w: item.w,
          h: item.h,
          hoverX: item.x,
          hoverY: item.y,
          previewItems: snapshot,
        });
      },
      [isFullGrid, canonicalMetrics, items, onSelectId, clearDwellTimer]
    );

    const clearPending = useCallback(() => {
      if (pendingRef.current?.chargeTimer) {
        clearTimeout(pendingRef.current.chargeTimer);
      }
      if (pendingRef.current?.liftTimer) {
        clearTimeout(pendingRef.current.liftTimer);
      }
      pendingRef.current = null;
      setChargingId(null);
    }, []);

    // Global Pointer Move / Up listeners
    useEffect(() => {
      const handlePointerMove = (e: PointerEvent) => {
        // 1. Pending press threshold
        const pending = pendingRef.current;
        if (pending && e.pointerId === pending.pointerId) {
          const dist = Math.hypot(
            e.clientX - pending.startClientX,
            e.clientY - pending.startClientY
          );
          if (editMode) {
            if (dist >= EDIT_DRAG_THRESHOLD_PX) {
              const targetItem = items.find(
                (i) => i.instanceId === pending.instanceId
              );
              clearPending();
              if (targetItem) {
                startWidgetDrag(
                  targetItem,
                  pending.startClientX,
                  pending.startClientY
                );
              }
            }
          } else if (dist > MOVE_CANCEL_PX) {
            clearPending();
          }
        }

        // 2. Active Drag — 0-latency GPU pointer follow + 175ms dwell neighbor push
        setDragState((cur) => {
          if (!cur) return null;
          const liveLeft = cur.origLeft + (e.clientX - cur.startClientX);
          const liveTop = Math.max(-16, cur.origTop + (e.clientY - cur.startClientY));
          const nextPos = pixelsToGridPos(
            liveLeft,
            liveTop,
            cur.w,
            canonicalMetrics,
            { x: cur.hoverX, y: cur.hoverY }
          );

          if (nextPos.x === cur.hoverX && nextPos.y === cur.hoverY) {
            return { ...cur, liveLeft, liveTop };
          }

          clearDwellTimer();
          const probeRect: GridRect = {
            x: nextPos.x,
            y: nextPos.y,
            w: cur.w,
            h: cur.h,
          };
          const hitsNeighbor = overlapsAnyNeighbor(
            cur.baseItems,
            cur.instanceId,
            probeRect
          );

          if (!hitsNeighbor) {
            const calmItems = cur.baseItems.map((it) =>
              it.instanceId === cur.instanceId
                ? { ...it, x: nextPos.x, y: nextPos.y }
                : it
            );
            return {
              ...cur,
              liveLeft,
              liveTop,
              hoverX: nextPos.x,
              hoverY: nextPos.y,
              previewItems: calmItems,
            };
          }

          const targetSnapX = nextPos.x;
          const targetSnapY = nextPos.y;
          const activeIdSnap = cur.instanceId;
          dwellTimerRef.current = setTimeout(() => {
            dwellTimerRef.current = null;
            setDragState((latest) => {
              if (
                !latest ||
                latest.instanceId !== activeIdSnap ||
                latest.hoverX !== targetSnapX ||
                latest.hoverY !== targetSnapY
              ) {
                return latest;
              }
              const previewItems = resolveCollisions(
                latest.baseItems,
                latest.instanceId,
                {
                  x: targetSnapX,
                  y: targetSnapY,
                  w: latest.w,
                  h: latest.h,
                },
                GRID_COLS
              );
              return { ...latest, previewItems };
            });
          }, NEIGHBOR_DWELL_MS);

          return {
            ...cur,
            liveLeft,
            liveTop,
            hoverX: nextPos.x,
            hoverY: nextPos.y,
            previewItems: cur.baseItems,
          };
        });

        // 3. Active Resize — pixel-smooth pointer stretch + snapped Drop Ghost & neighbor glide
        setResizeState((cur) => {
          if (!cur) return null;
          const item = cur.baseItems.find((i) => i.instanceId === cur.instanceId);
          if (!item) return null;
          const spec = getFreeWidgetSpec(item.type);
          const dxPx = e.clientX - cur.startClientX;
          const dyPx = e.clientY - cur.startClientY;

          const minPxW =
            spec.minW * canonicalMetrics.colWidth +
            (spec.minW - 1) * canonicalMetrics.gap;
          const maxPxW =
            Math.min(spec.maxW, GRID_COLS) * canonicalMetrics.colWidth +
            (Math.min(spec.maxW, GRID_COLS) - 1) * canonicalMetrics.gap;
          const minPxH =
            spec.minH * canonicalMetrics.rowHeight +
            (spec.minH - 1) * canonicalMetrics.gap;
          const maxPxH =
            spec.maxH * canonicalMetrics.rowHeight +
            (spec.maxH - 1) * canonicalMetrics.gap;
          const canvasMaxW =
            GRID_COLS * canonicalMetrics.colWidth +
            (GRID_COLS - 1) * canonicalMetrics.gap;

          let { left, top, width, height } = cur.startPx;

          if (cur.edge.includes("e")) {
            width = Math.max(
              minPxW,
              Math.min(maxPxW, Math.min(canvasMaxW - left, cur.startPx.width + dxPx))
            );
          }
          if (cur.edge.includes("w")) {
            const rightEdge = cur.startPx.left + cur.startPx.width;
            const rawW = cur.startPx.width - dxPx;
            width = Math.max(minPxW, Math.min(maxPxW, Math.min(rightEdge, rawW)));
            left = rightEdge - width;
          }
          if (cur.edge.includes("s")) {
            height = Math.max(minPxH, Math.min(maxPxH, cur.startPx.height + dyPx));
          }
          if (cur.edge.includes("n")) {
            const bottomEdge = cur.startPx.top + cur.startPx.height;
            const rawH = cur.startPx.height - dyPx;
            height = Math.max(minPxH, Math.min(maxPxH, Math.min(bottomEdge, rawH)));
            top = bottomEdge - height;
          }

          const livePx = {
            left: Math.round(left),
            top: Math.round(top),
            width: Math.round(width),
            height: Math.round(height),
          };

          const deltaCols = Math.round(dxPx / canonicalMetrics.stepX);
          const deltaRows = Math.round(dyPx / canonicalMetrics.stepY);
          const nextRect = computeResizedRect(
            cur.startRect,
            cur.edge,
            deltaCols,
            deltaRows,
            spec,
            GRID_COLS
          );

          if (
            nextRect.x === cur.targetRect.x &&
            nextRect.y === cur.targetRect.y &&
            nextRect.w === cur.targetRect.w &&
            nextRect.h === cur.targetRect.h
          ) {
            return { ...cur, livePx };
          }

          const previewItems = resolveCollisions(
            cur.baseItems,
            cur.instanceId,
            nextRect,
            GRID_COLS
          );
          return { ...cur, livePx, targetRect: nextRect, previewItems };
        });
      };

      const handlePointerUp = () => {
        clearPending();
        clearDwellTimer();

        setDragState((cur) => {
          if (!cur) return null;
          const finalLayout = resolveCollisions(
            cur.baseItems,
            cur.instanceId,
            { x: cur.hoverX, y: cur.hoverY, w: cur.w, h: cur.h },
            GRID_COLS
          );
          onChangeLayout(finalLayout);
          return null;
        });

        setResizeState((cur) => {
          if (!cur) return null;
          onChangeLayout(cur.previewItems);
          return null;
        });

        if (suppressNextClickRef.current) {
          setTimeout(() => {
            suppressNextClickRef.current = false;
          }, 40);
        }
      };

      window.addEventListener("pointermove", handlePointerMove, { passive: true });
      window.addEventListener("pointerup", handlePointerUp);
      window.addEventListener("pointercancel", handlePointerUp);
      return () => {
        window.removeEventListener("pointermove", handlePointerMove);
        window.removeEventListener("pointerup", handlePointerUp);
        window.removeEventListener("pointercancel", handlePointerUp);
      };
    }, [
      editMode,
      items,
      canonicalMetrics,
      clearPending,
      clearDwellTimer,
      startWidgetDrag,
      onChangeLayout,
    ]);

    useEffect(
      () => () => {
        clearPending();
        clearDwellTimer();
      },
      [clearPending, clearDwellTimer]
    );

    function handleWidgetPointerDown(item: GridWidgetItem, e: React.PointerEvent) {
      if (e.button !== 0 || !isFullGrid) return;
      const target = e.target as HTMLElement | null;
      if (
        target?.closest(
          "[data-resize-handle='true'], [data-widget-control='true']"
        )
      ) {
        return;
      }
      if (!editMode && isInteractiveInput(target)) {
        return;
      }

      if (editMode) {
        onSelectId(item.instanceId);
        pendingRef.current = {
          instanceId: item.instanceId,
          pointerId: e.pointerId,
          startClientX: e.clientX,
          startClientY: e.clientY,
          chargeTimer: null,
          liftTimer: null,
        };
        return;
      }

      // Browse mode: 45ms tactile press-in anticipation -> 220ms soft lift
      const startX = e.clientX;
      const startY = e.clientY;
      const pointerId = e.pointerId;
      clearPending();
      const chargeTimer = setTimeout(() => {
        setChargingId(item.instanceId);
      }, CHARGE_START_MS);
      const liftTimer = setTimeout(() => {
        pendingRef.current = null;
        onEnterEditMode();
        startWidgetDrag(item, startX, startY);
      }, LONG_PRESS_MS);
      pendingRef.current = {
        instanceId: item.instanceId,
        pointerId,
        startClientX: startX,
        startClientY: startY,
        chargeTimer,
        liftTimer,
      };
    }

    function handleResizePointerDown(
      item: GridWidgetItem,
      edge: ResizeEdge,
      e: React.PointerEvent
    ) {
      if (e.button !== 0 || !isFullGrid) return;
      e.stopPropagation();
      e.preventDefault();
      clearPending();
      clearDwellTimer();
      const snapshot = items.map((i) => ({ ...i }));
      const startRect: GridRect = { x: item.x, y: item.y, w: item.w, h: item.h };
      const startPx = rectToPixels(startRect, canonicalMetrics);
      setResizeState({
        instanceId: item.instanceId,
        edge,
        baseItems: snapshot,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startRect,
        startPx,
        livePx: startPx,
        targetRect: startRect,
        previewItems: snapshot,
      });
    }

    const activeItems = useMemo(() => {
      if (dragState) return dragState.previewItems;
      if (resizeState) return resizeState.previewItems;
      if (externalPreview) return externalPreview.items;
      return isFullGrid ? items : projectLayoutToCols(items, displayCols);
    }, [dragState, resizeState, externalPreview, isFullGrid, items, displayCols]);

    const activeMetrics = isFullGrid ? canonicalMetrics : metrics;
    const isInteracting = Boolean(dragState || resizeState || externalPreview);
    const totalRows = useMemo(() => {
      const baseRows = getGridContentRows(activeItems);
      const ghostRows = externalPreview
        ? externalPreview.ghost.y + externalPreview.ghost.h
        : dragState
          ? dragState.hoverY + dragState.h
          : resizeState
            ? resizeState.targetRect.y + resizeState.targetRect.h
            : 0;
      const padRows = editMode || isInteracting ? 3 : 0;
      return Math.max(6, baseRows + padRows, ghostRows + (isInteracting ? 2 : 0));
    }, [activeItems, externalPreview, dragState, resizeState, editMode, isInteracting]);

    const canvasHeightPx = Math.max(
      activeMetrics.rowHeight,
      totalRows * activeMetrics.stepY - activeMetrics.gap
    );

    const dropGhostRect: GridRect | null = dragState
      ? { x: dragState.hoverX, y: dragState.hoverY, w: dragState.w, h: dragState.h }
      : resizeState
        ? resizeState.targetRect
        : externalPreview
          ? externalPreview.ghost
          : null;

    const dropGhostPx = dropGhostRect
      ? rectToPixels(dropGhostRect, activeMetrics)
      : null;

    return (
      <div
        ref={containerRef}
        onPointerDown={(e) => {
          if (e.target === e.currentTarget) {
            onSelectId(null);
          }
        }}
        onClickCapture={(e) => {
          if (suppressNextClickRef.current) {
            e.stopPropagation();
            e.preventDefault();
          }
        }}
        style={{ height: `${canvasHeightPx}px` }}
        className={`relative w-full transition-[height] duration-300 ${
          isInteracting ? "select-none" : ""
        }`}
      >
        {/* Subtle Dot Matrix Backdrop */}
        <div
          aria-hidden="true"
          style={{
            backgroundImage: `radial-gradient(circle, var(--grid-dot-color) 1.5px, transparent 1.5px)`,
            backgroundSize: `${activeMetrics.stepX}px ${activeMetrics.stepY}px`,
            backgroundPosition: `${activeMetrics.colWidth / 2}px ${activeMetrics.rowHeight / 2}px`,
          }}
          className={`pointer-events-none absolute inset-0 rounded-[var(--radius-xl)] transition-opacity duration-300 ${
            editMode || isInteracting ? "opacity-100" : "opacity-0"
          }`}
        />

        {/* Calm Translucent Drop Ghost */}
        {dropGhostPx && (
          <div
            aria-hidden="true"
            style={{
              width: `${dropGhostPx.width}px`,
              height: `${dropGhostPx.height}px`,
              transform: `translate3d(${dropGhostPx.left}px, ${dropGhostPx.top}px, 0)`,
            }}
            className="freeform-ghost pointer-events-none absolute top-0 left-0 z-10 rounded-[var(--radius-xl)] border-2 border-dashed border-[var(--accent)]/45 bg-[var(--accent-soft)]/50"
          />
        )}

        {/* Freeform Positioned Widgets */}
        {(() => {
          const visualOrderMap = new Map<string, number>();
          [...activeItems]
            .sort((a, b) => a.y - b.y || a.x - b.x)
            .forEach((it, idx) => visualOrderMap.set(it.instanceId, Math.min(idx, 6)));

          return activeItems.map((item) => {
          const staggerIndex = visualOrderMap.get(item.instanceId) ?? 0;
          const isLifted = dragState?.instanceId === item.instanceId;
          const isResizing = resizeState?.instanceId === item.instanceId;
          const isCharging = !isLifted && chargingId === item.instanceId;
          const isSelected = editMode && selectedId === item.instanceId;
          const px = rectToPixels(item, activeMetrics);

          const left = isLifted
            ? dragState!.liveLeft
            : isResizing
              ? resizeState!.livePx.left
              : px.left;
          const top = isLifted
            ? dragState!.liveTop
            : isResizing
              ? resizeState!.livePx.top
              : px.top;
          const width = isResizing ? resizeState!.livePx.width : px.width;
          const height = isResizing ? resizeState!.livePx.height : px.height;

          const scale = isLifted ? 1.028 : isCharging ? 0.982 : 1;
          const motionClass = isLifted
            ? "freeform-item-dragging cursor-grabbing"
            : isResizing
              ? "freeform-item-resizing"
              : isCharging
                ? "freeform-item-charging"
                : "freeform-item-spring";

          return (
            <div
              key={item.instanceId}
              onPointerDown={(e) => handleWidgetPointerDown(item, e)}
              style={{
                width: `${width}px`,
                height: `${height}px`,
                transform: `translate3d(${left}px, ${top}px, 0) scale(${scale})`,
                zIndex: isLifted ? 40 : isResizing ? 35 : isSelected ? 25 : 15,
              }}
              className={`absolute top-0 left-0 will-change-transform ${motionClass} ${
                editMode && !isLifted && !isResizing ? "cursor-grab" : ""
              }`}
            >
              <div
                style={{ "--stagger-i": staggerIndex } as React.CSSProperties}
                className={`ui-stagger-item h-full w-full overflow-hidden rounded-[var(--radius-xl)] transition-shadow duration-200 ${
                  isLifted ? "native-widget-lifted" : ""
                }`}
              >
                {renderItem(item, { isLifted, isSelected })}
              </div>

              {/* Android 12+ Pixel-Fluid Resize Frame & Handles */}
              {editMode && isFullGrid && (
                <>
                  <div
                    aria-hidden="true"
                    className={`pointer-events-none absolute -inset-[3px] rounded-[calc(var(--radius-xl)_+_3px)] transition-opacity duration-200 ${
                      isSelected || isResizing
                        ? "border-2 border-[var(--accent)] opacity-100"
                        : "border border-dashed border-[var(--border-strong)]/65 opacity-80"
                    }`}
                  />

                  {items.length > 1 && (
                    <button
                      type="button"
                      data-widget-control="true"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveItem(item.instanceId);
                      }}
                      aria-label="移除组件"
                      className="m3-press absolute -top-2.5 -right-2.5 z-30 flex h-6 w-6 items-center justify-center rounded-full bg-[var(--surface-card)] text-[var(--ink-secondary)] shadow-[var(--shadow-sm)] ring-1 ring-[var(--border-default)] transition-colors hover:bg-[var(--tone-danger-bg)] hover:text-[var(--tone-danger-ink)] cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" strokeWidth={2.2} />
                    </button>
                  )}

                  {(isSelected || isResizing) && (
                    <>
                      <div
                        data-resize-handle="true"
                        onPointerDown={(e) => handleResizePointerDown(item, "e", e)}
                        className="absolute top-1/2 -right-[7px] z-30 flex h-10 w-3.5 -translate-y-1/2 cursor-ew-resize items-center justify-center"
                      >
                        <span className="h-6 w-[5px] rounded-full bg-[var(--surface-card)] ring-2 ring-[var(--accent)] transition-transform hover:scale-110" />
                      </div>
                      <div
                        data-resize-handle="true"
                        onPointerDown={(e) => handleResizePointerDown(item, "w", e)}
                        className="absolute top-1/2 -left-[7px] z-30 flex h-10 w-3.5 -translate-y-1/2 cursor-ew-resize items-center justify-center"
                      >
                        <span className="h-6 w-[5px] rounded-full bg-[var(--surface-card)] ring-2 ring-[var(--accent)] transition-transform hover:scale-110" />
                      </div>
                      <div
                        data-resize-handle="true"
                        onPointerDown={(e) => handleResizePointerDown(item, "s", e)}
                        className="absolute -bottom-[7px] left-1/2 z-30 flex h-3.5 w-10 -translate-x-1/2 cursor-ns-resize items-center justify-center"
                      >
                        <span className="h-[5px] w-6 rounded-full bg-[var(--surface-card)] ring-2 ring-[var(--accent)] transition-transform hover:scale-110" />
                      </div>
                      <div
                        data-resize-handle="true"
                        onPointerDown={(e) => handleResizePointerDown(item, "n", e)}
                        className="absolute -top-[7px] left-1/2 z-30 flex h-3.5 w-10 -translate-x-1/2 cursor-ns-resize items-center justify-center"
                      >
                        <span className="h-[5px] w-6 rounded-full bg-[var(--surface-card)] ring-2 ring-[var(--accent)] transition-transform hover:scale-110" />
                      </div>
                      <div
                        data-resize-handle="true"
                        onPointerDown={(e) => handleResizePointerDown(item, "se", e)}
                        className="absolute -right-[7px] -bottom-[7px] z-30 flex h-4.5 w-4.5 cursor-nwse-resize items-center justify-center"
                      >
                        <span className="h-3 w-3 rounded-full bg-[var(--surface-card)] ring-2 ring-[var(--accent)] transition-transform hover:scale-115" />
                      </div>
                    </>
                  )}
                </>
              )}
            </div>
          );
          });
        })()}
      </div>
    );
  }
);

FreeformGrid.displayName = "FreeformGrid";
