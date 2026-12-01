import { useEffect, useRef } from "react";

import {
  resolveShortcut,
  type RuntimeContext,
  type Shortcut,
} from "./shortcut";

export function useShortcuts(
  shortcuts: readonly Shortcut[],
  ctx: RuntimeContext,
  enabled = true
): void {
  const shortcutsRef = useRef(shortcuts);
  const ctxRef = useRef(ctx);

  useEffect(() => {
    shortcutsRef.current = shortcuts;
    ctxRef.current = ctx;
  });

  useEffect(() => {
    if (!enabled) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const hit = resolveShortcut(e, shortcutsRef.current, ctxRef.current);
      if (!hit) return;
      e.preventDefault();
      hit.run();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled]);
}
