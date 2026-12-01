import type { Shortcut, ShortcutSpec } from "./shortcut";

// 应用级快捷键单一数据源：UI 提示、帮助弹窗、设置页与键盘注册表共用此定义。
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
    // 允许在设置弹窗自身打开时再按一次收起；其他弹窗打开时由 handler 拦截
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
    label: "上一个分类",
    spec: APP_SHORTCUT_SPECS.prevCategory,
    inEditable: true,
  },
  {
    id: "nextCategory",
    label: "下一个分类",
    spec: APP_SHORTCUT_SPECS.nextCategory,
    inEditable: true,
  },
  {
    id: "showShortcuts",
    label: "快捷键列表",
    spec: APP_SHORTCUT_SPECS.showShortcuts,
    // 允许在列表自身打开时再按一次收起；其他弹窗打开时由 handler 拦截
    whenOverlay: true,
  },
];

export function bindAppShortcuts(
  handlers: Record<AppShortcutId, () => void>
): Shortcut[] {
  return APP_SHORTCUT_DEFS.map((def) => ({
    ...def,
    run: handlers[def.id],
  }));
}
