import React, { useEffect, useRef } from "react";
import { Check, RotateCcw, X } from "lucide-react";
import {
  FREE_WIDGET_SPECS,
  type FreeWidgetType,
  type GridWidgetConfig,
  type GridWidgetItem,
} from "../../lib/gridLayout";
import { getTonalSurface } from "../../lib/palette";
import { usePresence } from "../../lib/usePresence";

interface WidgetDrawerProps {
  open: boolean;
  items: GridWidgetItem[];
  courses: string[];
  onClose: () => void;
  onAddWidget: (type: FreeWidgetType, config?: GridWidgetConfig) => void;
  onStartExternalDrag: (
    type: FreeWidgetType,
    config: GridWidgetConfig | undefined,
    clientX: number,
    clientY: number
  ) => void;
  onResetLayout: () => void;
}

function WidgetMiniThumb({ type }: { type: FreeWidgetType }) {
  switch (type) {
    case "board":
      return (
        <div className="grid h-[68px] w-full grid-cols-3 gap-1 rounded-[14px] bg-[var(--surface-card)] p-2 shadow-[var(--shadow-xs)]">
          <div className="flex flex-col gap-1 rounded-[7px] bg-[var(--surface-subtle)] p-1">
            <span className="h-1.5 w-4 rounded-full bg-[var(--accent)]" />
            <span className="h-2.5 rounded-[4px] bg-[var(--surface-card)]" />
            <span className="h-2.5 rounded-[4px] bg-[var(--surface-card)]" />
          </div>
          <div className="flex flex-col gap-1 rounded-[7px] bg-[var(--surface-subtle)] p-1">
            <span className="h-1.5 w-4 rounded-full bg-[var(--tone-amber-dot)]" />
            <span className="h-3 rounded-[4px] bg-[var(--accent-soft)]" />
          </div>
          <div className="flex flex-col gap-1 rounded-[7px] bg-[var(--surface-subtle)] p-1">
            <span className="h-1.5 w-4 rounded-full bg-[var(--tone-success-ink)]" />
            <span className="h-2.5 rounded-[4px] bg-[var(--surface-card)] opacity-60" />
          </div>
        </div>
      );
    case "workspace":
      return (
        <div className="flex h-[68px] w-full flex-col gap-1.5 rounded-[14px] bg-[var(--surface-card)] p-2 shadow-[var(--shadow-xs)]">
          <div className="grid grid-cols-3 gap-1">
            <span className="h-3.5 rounded-full bg-[var(--accent-soft)]" />
            <span className="h-3.5 rounded-full bg-[var(--surface-tonal)]" />
            <span className="h-3.5 rounded-full bg-[var(--surface-tonal)]" />
          </div>
          <div className="flex-1 rounded-[8px] bg-[var(--surface-subtle)]" />
        </div>
      );
    case "hero":
      return (
        <div className="hero-widget flex h-[68px] w-full flex-col justify-between rounded-[14px] p-2.5">
          <div className="space-y-1">
            <span className="block h-2 w-12 rounded-full bg-[var(--surface-primary-on-container)]/65" />
            <span className="block h-1.5 w-16 rounded-full bg-[var(--surface-primary-on-container)]/30" />
          </div>
          <div className="flex h-5 w-full items-center justify-between rounded-[7px] bg-[var(--surface-card)] px-1.5 shadow-[var(--shadow-xs)]">
            <span className="h-1.5 w-10 rounded-full bg-[var(--ink-faint)]/45" />
            <span className="h-3 w-3 rounded-[4px] bg-[var(--accent)]" />
          </div>
        </div>
      );
    case "course":
      return (
        <div
          className="flex h-[68px] w-full flex-col justify-between rounded-[14px] p-2.5"
          style={{ backgroundColor: "var(--tonal-mist-bg)" }}
        >
          <div className="flex items-start justify-between">
            <span
              className="text-[19px] leading-none font-bold tabular-nums"
              style={{ color: "var(--tonal-mist-ink)" }}
            >
              3
            </span>
            <span
              className="h-4 w-4 rounded-full border-2"
              style={{
                borderColor: "var(--tonal-mist-bar)",
                borderTopColor: "transparent",
              }}
            />
          </div>
          <div
            className="h-1.5 w-12 rounded-full opacity-70"
            style={{ backgroundColor: "var(--tonal-mist-ink)" }}
          />
        </div>
      );
    case "todo":
      return (
        <div className="flex h-[68px] w-full flex-col justify-between rounded-[14px] bg-[var(--surface-card)] p-2.5 shadow-[var(--shadow-xs)]">
          <div className="flex items-center justify-between">
            <span className="text-[16px] leading-none font-bold tabular-nums text-[var(--ink-primary)]">
              5
            </span>
            <span className="h-3.5 w-3.5 rounded-full bg-[var(--accent-soft)]" />
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full border border-[var(--ink-faint)]" />
              <span className="h-1.5 flex-1 rounded-full bg-[var(--surface-tonal)]" />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full border border-[var(--ink-faint)]" />
              <span className="h-1.5 w-3/4 rounded-full bg-[var(--surface-tonal)]" />
            </div>
          </div>
        </div>
      );
    case "today":
      return (
        <div className="flex h-[68px] w-full flex-col justify-center gap-1.5 rounded-[14px] bg-[var(--surface-card)] p-2.5 shadow-[var(--shadow-xs)]">
          <div className="flex items-center gap-1.5">
            <span className="h-1.5 w-4 rounded-full bg-[var(--ink-faint)]/50" />
            <span
              className="h-4 flex-1 rounded-[5px]"
              style={{ backgroundColor: "var(--tonal-mist-bg)" }}
            />
          </div>
          <div className="flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
            <span className="h-[1.5px] flex-1 bg-[var(--accent)]/55" />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="h-1.5 w-4 rounded-full bg-[var(--ink-faint)]/50" />
            <span
              className="h-4 flex-1 rounded-[5px]"
              style={{ backgroundColor: "var(--tonal-sage-bg)" }}
            />
          </div>
        </div>
      );
    case "schedule":
      return (
        <div className="grid h-[68px] w-full grid-cols-4 gap-1 rounded-[14px] bg-[var(--surface-card)] p-2 shadow-[var(--shadow-xs)]">
          <div className="flex flex-col gap-1">
            <span
              className="h-7 rounded-[6px]"
              style={{ backgroundColor: "var(--tonal-mist-bg)" }}
            />
          </div>
          <div className="flex flex-col justify-center gap-1">
            <span
              className="h-6 rounded-[6px]"
              style={{ backgroundColor: "var(--tonal-sage-bg)" }}
            />
          </div>
          <div className="flex flex-col justify-end gap-1">
            <span
              className="h-7 rounded-[6px]"
              style={{ backgroundColor: "var(--tonal-sand-bg)" }}
            />
          </div>
          <div className="flex flex-col gap-1">
            <span
              className="h-5 rounded-[6px]"
              style={{ backgroundColor: "var(--tonal-mauve-bg)" }}
            />
          </div>
        </div>
      );
    case "review":
      return (
        <div className="flex h-[68px] w-full flex-col justify-between rounded-[14px] bg-[var(--surface-card)] p-2.5 shadow-[var(--shadow-xs)]">
          <span className="text-[16px] leading-none font-bold tabular-nums text-[var(--tone-amber-ink)]">
            2
          </span>
          <div className="flex items-center justify-between gap-1.5 rounded-[8px] bg-[var(--surface-tonal)] px-2 py-1.5">
            <span className="h-1.5 w-10 rounded-full bg-[var(--ink-faint)]/50" />
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--accent)]" />
          </div>
        </div>
      );
    case "files":
      return (
        <div className="flex h-[68px] w-full flex-col gap-1.5 rounded-[14px] bg-[var(--surface-card)] p-2.5 shadow-[var(--shadow-xs)]">
          <div className="flex-1 rounded-[8px] bg-[var(--surface-tonal)]" />
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-xs bg-[var(--ink-faint)]/60" />
            <span className="h-1.5 flex-1 rounded-full bg-[var(--surface-tonal)]" />
          </div>
        </div>
      );
    case "note":
      return (
        <div
          style={{ backgroundColor: "var(--surface-note-bg)" }}
          className="flex h-[68px] w-full flex-col justify-center gap-2 rounded-[14px] p-3 shadow-[var(--shadow-xs)]"
        >
          <span
            style={{ backgroundColor: "var(--surface-note-ink)" }}
            className="h-1.5 w-4/5 rounded-full opacity-25"
          />
          <span
            style={{ backgroundColor: "var(--surface-note-tonal)" }}
            className="h-1.5 w-full rounded-full"
          />
          <span
            style={{ backgroundColor: "var(--surface-note-tonal)" }}
            className="h-1.5 w-2/3 rounded-full"
          />
        </div>
      );
    case "workload":
      return (
        <div className="flex h-[68px] w-full items-end justify-between gap-1 rounded-[14px] bg-[var(--surface-card)] px-2.5 pt-4 pb-2.5 shadow-[var(--shadow-xs)]">
          {[35, 65, 25, 90, 50, 75, 30].map((h, i) => (
            <span
              key={i}
              style={{ height: `${h}%` }}
              className={`flex-1 rounded-full ${
                i === 3 ? "bg-[var(--accent)]" : "bg-[var(--surface-tonal)]"
              }`}
            />
          ))}
        </div>
      );
    case "intake":
      return (
        <div className="flex h-[68px] w-full items-center rounded-[14px] bg-[var(--surface-card)] p-2.5 shadow-[var(--shadow-xs)]">
          <div className="flex h-7 w-full items-center justify-between rounded-full bg-[var(--surface-tonal)] px-2.5">
            <span className="h-1.5 w-10 rounded-full bg-[var(--ink-faint)]/50" />
            <span className="h-4 w-4 rounded-full bg-[var(--accent)]" />
          </div>
        </div>
      );
  }
}

export const WidgetDrawer: React.FC<WidgetDrawerProps> = ({
  open,
  items,
  courses,
  onClose,
  onAddWidget,
  onStartExternalDrag,
  onResetLayout,
}) => {
  const dragProbeRef = useRef<{
    type: FreeWidgetType;
    config?: GridWidgetConfig;
    startX: number;
    startY: number;
    started: boolean;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const p = dragProbeRef.current;
      if (!p || p.started) return;
      if (Math.hypot(e.clientX - p.startX, e.clientY - p.startY) >= 6) {
        p.started = true;
        onStartExternalDrag(p.type, p.config, e.clientX, e.clientY);
      }
    };
    const onUp = () => {
      const p = dragProbeRef.current;
      if (p && !p.started) {
        onAddWidget(p.type, p.config);
      }
      dragProbeRef.current = null;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", () => {
      dragProbeRef.current = null;
    });
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [onAddWidget, onStartExternalDrag]);

  const presence = usePresence(open, 300);

  if (!presence.mounted) return null;

  const existingSingletons = new Set<FreeWidgetType>(
    items.map((i) => i.type)
  );

  function handleCardPointerDown(
    type: FreeWidgetType,
    config: GridWidgetConfig | undefined,
    disabled: boolean,
    e: React.PointerEvent
  ) {
    if (disabled || e.button !== 0) return;
    e.preventDefault();
    dragProbeRef.current = {
      type,
      config,
      startX: e.clientX,
      startY: e.clientY,
      started: false,
    };
  }

  return (
    <aside
      role="dialog"
      aria-label="添加小组件"
      data-visible={presence.visible ? "true" : "false"}
      className="ui-sheet-drawer fixed top-0 right-0 bottom-0 z-40 flex w-[316px] flex-col select-none"
    >
      {/* Minimal Header */}
      <div className="flex h-[60px] shrink-0 items-center justify-between px-5">
        <span className="text-[15px] font-semibold text-[var(--ink-primary)]">
          小组件
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onResetLayout}
            title="恢复默认"
            aria-label="恢复默认"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-tonal)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={2} />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-tonal)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>
      </div>

      {/* Miniature Visual Gallery (Zero Descriptions) */}
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pb-6">
        {courses.length > 0 && (
          <div className="space-y-2">
            <div className="px-1 text-[11.5px] font-medium text-[var(--ink-muted)]">
              课程
            </div>
            <div className="grid grid-cols-2 gap-2">
              {courses.map((course, idx) => {
                const tonal = getTonalSurface(course, courses, idx);
                return (
                  <div
                    key={course}
                    onPointerDown={(e) =>
                      handleCardPointerDown("course", { course }, false, e)
                    }
                    style={{ backgroundColor: tonal.bg }}
                    className="flex h-[58px] cursor-grab flex-col justify-between rounded-[16px] p-3 transition-transform active:scale-95"
                  >
                    <span
                      className="truncate text-[12.5px] font-semibold"
                      style={{ color: tonal.ink }}
                    >
                      {course}
                    </span>
                    <span className="h-1 w-full rounded-full bg-black/8">
                      <span
                        className="block h-full w-1/2 rounded-full"
                        style={{ backgroundColor: tonal.bar }}
                      />
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="space-y-2">
          <div className="px-1 text-[11.5px] font-medium text-[var(--ink-muted)]">
            组件
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {FREE_WIDGET_SPECS.map((spec) => {
              const added = !spec.multiInstance && existingSingletons.has(spec.type);
              return (
                <div
                  key={spec.type}
                  onPointerDown={(e) =>
                    handleCardPointerDown(spec.type, undefined, added, e)
                  }
                  className={`flex flex-col gap-1.5 rounded-[18px] bg-[var(--surface-app)] p-2 transition-all ${
                    added
                      ? "opacity-45"
                      : "cursor-grab hover:bg-[var(--surface-tonal)] active:scale-95"
                  }`}
                >
                  <WidgetMiniThumb type={spec.type} />
                  <div className="flex items-center justify-between px-1">
                    <span className="text-[12px] font-medium text-[var(--ink-primary)]">
                      {spec.label}
                    </span>
                    {added && (
                      <Check
                        className="h-3.5 w-3.5 text-[var(--ink-muted)]"
                        strokeWidth={2.2}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </aside>
  );
};
