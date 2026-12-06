import {
  checkReservedShortcutConflict,
  isSameShortcutSpec,
  parseElectronAcceleratorToSpec,
  type Shortcut,
  type ShortcutSpec,
} from "./shortcut.ts";

export const APP_SHORTCUT_SPECS = {
  createNew: { key: "n", mod: true } satisfies ShortcutSpec,
  openSettings: { key: ",", mod: true } satisfies ShortcutSpec,
  focusSearch: { key: "k", mod: true } satisfies ShortcutSpec,
  focusSearchSlash: { key: "/" } satisfies ShortcutSpec,
  prevCategory: { key: "ArrowUp", alt: true } satisfies ShortcutSpec,
  nextCategory: { key: "ArrowDown", alt: true } satisfies ShortcutSpec,
  showShortcuts: { key: "?", shift: true } satisfies ShortcutSpec,
} as const;

export type AppShortcutId = keyof typeof APP_SHORTCUT_SPECS;

export type CustomShortcutMap = Partial<Record<AppShortcutId, ShortcutSpec>>;

export interface AppShortcutDefinition {
  id: AppShortcutId;
  label: string;
  spec: ShortcutSpec;
  inEditable?: boolean;
  whenOverlay?: boolean;
}

export const APP_SHORTCUT_DEFS: readonly AppShortcutDefinition[] = [
  {
    id: "createNew",
    label: "新建日程或归档文件",
    spec: APP_SHORTCUT_SPECS.createNew,
    inEditable: true,
  },
  {
    id: "openSettings",
    label: "打开设置",
    spec: APP_SHORTCUT_SPECS.openSettings,
    inEditable: true,
    whenOverlay: true,
  },
  {
    id: "focusSearch",
    label: "聚焦搜索栏",
    spec: APP_SHORTCUT_SPECS.focusSearch,
    inEditable: true,
  },
  {
    id: "focusSearchSlash",
    label: "聚焦搜索栏",
    spec: APP_SHORTCUT_SPECS.focusSearchSlash,
  },
  {
    id: "prevCategory",
    label: "切换上一页面",
    spec: APP_SHORTCUT_SPECS.prevCategory,
    inEditable: true,
  },
  {
    id: "nextCategory",
    label: "切换下一页面",
    spec: APP_SHORTCUT_SPECS.nextCategory,
    inEditable: true,
  },
  {
    id: "showShortcuts",
    label: "快捷键列表",
    spec: APP_SHORTCUT_SPECS.showShortcuts,
    whenOverlay: true,
  },
];

export function resolveAppShortcutDefs(
  overrides?: CustomShortcutMap
): AppShortcutDefinition[] {
  if (!overrides) return APP_SHORTCUT_DEFS.map((d) => ({ ...d }));
  return APP_SHORTCUT_DEFS.map((def) => {
    const custom = overrides[def.id];
    if (!custom) return { ...def };
    const hasModifier = Boolean(custom.mod || custom.ctrl || custom.meta || custom.alt);
    return {
      ...def,
      spec: { ...custom },
      inEditable: hasModifier ? def.inEditable ?? true : false,
    };
  });
}

export function bindAppShortcuts(
  handlers: Record<AppShortcutId, () => void>,
  overrides?: CustomShortcutMap
): Shortcut[] {
  return resolveAppShortcutDefs(overrides).map((def) => ({
    ...def,
    run: handlers[def.id],
  }));
}

export type ShortcutConflictResult =
  | { ok: true }
  | { ok: false; reason: string; conflictWith?: string };

export function detectAppShortcutConflict(
  targetId: AppShortcutId | "globalLauncher",
  candidate: ShortcutSpec,
  defs: readonly AppShortcutDefinition[],
  globalLauncherAccelerator?: string
): ShortcutConflictResult {
  const reservedReason = checkReservedShortcutConflict(candidate, {
    isGlobal: targetId === "globalLauncher",
  });
  if (reservedReason) {
    return { ok: false, reason: reservedReason };
  }

  for (const def of defs) {
    if (def.id === targetId) continue;
    if (isSameShortcutSpec(candidate, def.spec)) {
      return {
        ok: false,
        reason: `与「${def.label}」快捷键冲突`,
        conflictWith: def.id,
      };
    }
  }

  if (targetId !== "globalLauncher" && globalLauncherAccelerator) {
    const globalSpec = parseElectronAcceleratorToSpec(globalLauncherAccelerator);
    if (globalSpec && isSameShortcutSpec(candidate, globalSpec)) {
      return {
        ok: false,
        reason: "与「快捷悬浮框」全局热键冲突",
        conflictWith: "globalLauncher",
      };
    }
  }

  return { ok: true };
}
