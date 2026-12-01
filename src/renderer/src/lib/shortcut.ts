type EditableLike = {
  tagName?: unknown;
  isContentEditable?: unknown;
  closest?: unknown;
  getAttribute?: unknown;
};

export function isEditableTarget(target: EventTarget | null | undefined): boolean {
  if (!target || typeof target !== "object") return false;

  const el = target as EditableLike;
  const tag = typeof el.tagName === "string" ? el.tagName.toLowerCase() : "";

  if (tag === "input" || tag === "textarea" || tag === "select") return true;
  if (el.isContentEditable === true) return true;

  if (typeof el.closest === "function") {
    const closest = (
      el.closest as (selector: string) => EditableLike | null
    )("[contenteditable]");
    if (closest && typeof closest.getAttribute === "function") {
      const attr = (closest.getAttribute as (name: string) => string | null)(
        "contenteditable"
      );
      if (attr !== "false") return true;
    }
  }

  return false;
}

export type KeyEventLike = {
  key: string;
  code?: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  isComposing?: boolean;
  target?: EventTarget | null;
};

export type ShortcutSpec = {
  key?: string | string[];
  code?: string;
  mod?: boolean;
  ctrl?: boolean;
  meta?: boolean;
  alt?: boolean;
  shift?: boolean;
};

export type RuntimeContext = {
  overlayOpen: boolean;
};

export type Shortcut = {
  id: string;
  label: string;
  spec: ShortcutSpec;
  run: () => void;
  inEditable?: boolean;
  whenOverlay?: boolean;
};

function keyMatches(e: KeyEventLike, spec: ShortcutSpec): boolean {
  if (spec.key !== undefined) {
    const wanted = Array.isArray(spec.key) ? spec.key : [spec.key];
    const pressed = e.key.toLowerCase();
    if (wanted.some((k) => k.toLowerCase() === pressed)) return true;
  }
  if (spec.code !== undefined && e.code === spec.code) return true;
  return false;
}

export function matchesShortcut(e: KeyEventLike, spec: ShortcutSpec): boolean {
  if (!keyMatches(e, spec)) return false;

  if (spec.mod) {
    if (!(e.ctrlKey || e.metaKey)) return false;
  } else {
    if (!!e.ctrlKey !== !!spec.ctrl) return false;
    if (!!e.metaKey !== !!spec.meta) return false;
  }

  if (!!e.altKey !== !!spec.alt) return false;
  if (!!e.shiftKey !== !!spec.shift) return false;

  return true;
}

export function resolveShortcut(
  e: KeyEventLike,
  shortcuts: readonly Shortcut[],
  ctx: RuntimeContext
): Shortcut | null {
  if (e.isComposing) return null;

  const inEditable = isEditableTarget(e.target);

  for (const shortcut of shortcuts) {
    if (!matchesShortcut(e, shortcut.spec)) continue;
    if (inEditable && !shortcut.inEditable) continue;
    if (ctx.overlayOpen && !shortcut.whenOverlay) continue;
    return shortcut;
  }

  return null;
}

export function resolveSearchEscapeAction(query: string): "clear" | "blur" {
  return query.length > 0 ? "clear" : "blur";
}

const ARROW_GLYPHS: Record<string, string> = {
  arrowup: "↑",
  arrowdown: "↓",
  arrowleft: "←",
  arrowright: "→",
};

// 这些符号本身就需要 Shift 才能敲出，标签里不必再前缀 Shift。
const SHIFT_SYMBOLS = "?!:@#$%^&*()_+{}|<>~\"";

export function formatShortcut(spec: ShortcutSpec, isMac: boolean): string {
  const parts: string[] = [];
  const rawKey = Array.isArray(spec.key) ? spec.key[0] : spec.key;
  const glyph =
    rawKey === undefined ? undefined : ARROW_GLYPHS[rawKey.toLowerCase()];
  const shiftImplied =
    rawKey !== undefined && rawKey.length === 1 && SHIFT_SYMBOLS.includes(rawKey);

  if (spec.mod) {
    parts.push(isMac ? "⌘" : "Ctrl");
  } else {
    if (spec.ctrl) parts.push("Ctrl");
    if (spec.meta) parts.push(isMac ? "⌘" : "Meta");
  }
  if (spec.alt) parts.push(isMac ? "⌥" : "Alt");
  if (spec.shift && !shiftImplied) parts.push(isMac ? "⇧" : "Shift");

  const prettyKey =
    glyph ??
    (rawKey === undefined
      ? (spec.code ?? "")
      : rawKey.length === 1
        ? rawKey.toUpperCase()
        : rawKey);

  if (prettyKey) parts.push(prettyKey);
  return parts.join(" + ");
}

export type ShortcutDescriptor = Pick<Shortcut, "label" | "spec">;

export interface ShortcutHelpRow {
  label: string;
  keys: string[];
}

export function groupShortcutRows(
  shortcuts: readonly ShortcutDescriptor[],
  isMac: boolean
): ShortcutHelpRow[] {
  const merged = new Map<string, string[]>();
  for (const shortcut of shortcuts) {
    const keys = merged.get(shortcut.label) ?? [];
    keys.push(formatShortcut(shortcut.spec, isMac));
    merged.set(shortcut.label, keys);
  }
  return Array.from(merged, ([label, keys]) => ({ label, keys }));
}
