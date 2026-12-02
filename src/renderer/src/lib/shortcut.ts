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
      : rawKey === " "
        ? "Space"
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

/* -------------------------------------------------------------------------- */
/* Custom Shortcut Normalization, Capture & Conflict Detection                */
/* -------------------------------------------------------------------------- */

const MODIFIER_ONLY_KEYS = new Set([
  "control",
  "meta",
  "alt",
  "shift",
  "altgraph",
  "capslock",
  "numlock",
  "scrolllock",
  "os",
  "dead",
  "process",
  "unidentified",
]);

const RESERVED_MOD_KEYS = new Set(["c", "v", "x", "a", "z", "y", "w", "q"]);
const BARE_NAVIGATION_KEYS = new Set([
  "escape",
  "enter",
  "tab",
  "backspace",
  "delete",
  " ",
  "space",
  "arrowup",
  "arrowdown",
  "arrowleft",
  "arrowright",
]);

function normalizeKeyToken(spec: ShortcutSpec): string {
  const raw = Array.isArray(spec.key) ? spec.key[0] : spec.key;
  if (raw) {
    if (raw === " " || raw.toLowerCase() === "spacebar") return "space";
    return raw.toLowerCase();
  }
  return (spec.code ?? "").toLowerCase();
}

export function isSameShortcutSpec(a: ShortcutSpec, b: ShortcutSpec): boolean {
  const keyA = normalizeKeyToken(a);
  const keyB = normalizeKeyToken(b);
  if (!keyA || keyA !== keyB) return false;

  const modA = Boolean(a.mod || a.ctrl || a.meta);
  const modB = Boolean(b.mod || b.ctrl || b.meta);
  if (modA !== modB) return false;
  if (Boolean(a.alt) !== Boolean(b.alt)) return false;
  if (Boolean(a.shift) !== Boolean(b.shift)) return false;
  return true;
}

export function keyboardEventToShortcutSpec(e: KeyEventLike): ShortcutSpec | null {
  if (e.isComposing) return null;
  const rawKey = e.key ?? "";
  if (!rawKey) return null;
  const lower = rawKey.toLowerCase();
  if (MODIFIER_ONLY_KEYS.has(lower)) return null;

  const hasMod = Boolean(e.ctrlKey || e.metaKey);
  const hasAlt = Boolean(e.altKey);
  const hasShift = Boolean(e.shiftKey);

  // Normalize key value (letters lowercase, Space -> "Space")
  let normalizedKey = rawKey;
  if (rawKey === " " || e.code === "Space") {
    normalizedKey = "Space";
  } else if (rawKey.length === 1 && /^[a-zA-Z]$/.test(rawKey)) {
    normalizedKey = rawKey.toLowerCase();
  } else if (
    hasMod &&
    e.code &&
    /^Key([A-Z])$/.test(e.code)
  ) {
    // Handle AltGr/macOS Option producing special characters when combined with Mod
    normalizedKey = e.code.slice(3).toLowerCase();
  }

  return {
    key: normalizedKey,
    ...(hasMod ? { mod: true } : {}),
    ...(hasAlt ? { alt: true } : {}),
    ...(hasShift ? { shift: true } : {}),
  };
}

export function parseElectronAcceleratorToSpec(acc: string): ShortcutSpec | null {
  const parts = acc
    .split("+")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;

  const spec: ShortcutSpec = {};
  let mainKey = "";

  for (const part of parts) {
    const lower = part.toLowerCase();
    if (
      lower === "commandorcontrol" ||
      lower === "cmdorctrl" ||
      lower === "ctrl" ||
      lower === "control" ||
      lower === "cmd" ||
      lower === "command" ||
      lower === "meta"
    ) {
      spec.mod = true;
    } else if (lower === "alt" || lower === "option") {
      spec.alt = true;
    } else if (lower === "shift") {
      spec.shift = true;
    } else if (lower === "up") {
      mainKey = "ArrowUp";
    } else if (lower === "down") {
      mainKey = "ArrowDown";
    } else if (lower === "left") {
      mainKey = "ArrowLeft";
    } else if (lower === "right") {
      mainKey = "ArrowRight";
    } else if (lower === "space") {
      mainKey = "Space";
    } else if (part.length === 1) {
      mainKey = part.toLowerCase();
    } else {
      mainKey = part;
    }
  }

  if (!mainKey) return null;
  spec.key = mainKey;
  return spec;
}

export function shortcutSpecToElectronAccelerator(spec: ShortcutSpec): string | null {
  const rawKey = Array.isArray(spec.key) ? spec.key[0] : spec.key;
  if (!rawKey) return null;

  const parts: string[] = [];
  if (spec.mod || spec.ctrl || spec.meta) parts.push("CommandOrControl");
  if (spec.alt) parts.push("Alt");
  if (spec.shift) parts.push("Shift");

  const lower = rawKey.toLowerCase();
  let keyPart: string;
  if (lower === "arrowup") keyPart = "Up";
  else if (lower === "arrowdown") keyPart = "Down";
  else if (lower === "arrowleft") keyPart = "Left";
  else if (lower === "arrowright") keyPart = "Right";
  else if (lower === " " || lower === "space") keyPart = "Space";
  else if (rawKey.length === 1) keyPart = rawKey.toUpperCase();
  else keyPart = rawKey;

  if (parts.length === 0) return null;
  parts.push(keyPart);
  return parts.join("+");
}

export function checkReservedShortcutConflict(
  spec: ShortcutSpec,
  options?: { isGlobal?: boolean }
): string | null {
  const key = normalizeKeyToken(spec);
  if (!key) return "请按下有效的按键组合";

  const hasMod = Boolean(spec.mod || spec.ctrl || spec.meta);
  const hasAlt = Boolean(spec.alt);
  const hasShift = Boolean(spec.shift);

  if (options?.isGlobal && !hasMod && !hasAlt) {
    return "全局快捷键必须包含 Ctrl/Cmd 或 Alt 修饰键";
  }

  // Pure navigation/editing keys cannot be bare shortcuts
  if (!hasMod && !hasAlt && BARE_NAVIGATION_KEYS.has(key)) {
    return "基础功能键不能单独作为快捷键";
  }

  // Plain alphanumeric keys need Ctrl/Cmd or Alt to avoid blocking typing
  if (!hasMod && !hasAlt && /^[a-z0-9]$/.test(key)) {
    return "字母与数字键请搭配 Ctrl/Cmd 或 Alt 组合使用";
  }

  // Standard clipboard / undo / window-close shortcuts
  if (hasMod && !hasAlt && !hasShift && RESERVED_MOD_KEYS.has(key)) {
    return "为系统或文本编辑保留热键，请更换组合";
  }

  // Alt+F4 closes Windows apps
  if (hasAlt && !hasMod && key === "f4") {
    return "Alt + F4 为系统关闭窗口热键";
  }

  return null;
}

export function isValidShortcutSpecObject(value: unknown): value is ShortcutSpec {
  if (!value || typeof value !== "object") return false;
  const v = value as ShortcutSpec;
  const hasKey =
    (typeof v.key === "string" && v.key.trim().length > 0) ||
    (Array.isArray(v.key) && v.key.length > 0 && v.key.every((k) => typeof k === "string"));
  const hasCode = typeof v.code === "string" && v.code.trim().length > 0;
  return hasKey || hasCode;
}
