import test from "node:test";
import assert from "node:assert/strict";

import {
  APP_SHORTCUT_DEFS,
  bindAppShortcuts,
  detectAppShortcutConflict,
  resolveAppShortcutDefs,
} from "../src/renderer/src/lib/appShortcuts.ts";
import {
  formatShortcut,
  groupShortcutRows,
  isEditableTarget,
  keyboardEventToShortcutSpec,
  matchesShortcut,
  parseElectronAcceleratorToSpec,
  resolveSearchEscapeAction,
  resolveShortcut,
  shortcutSpecToElectronAccelerator,
  type Shortcut,
} from "../src/renderer/src/lib/shortcut.ts";

function fakeElement(
  tagName: string,
  contentEditable: string | null = null
): EventTarget {
  return {
    tagName,
    isContentEditable: contentEditable !== null && contentEditable !== "false",
    getAttribute: (name: string) =>
      name === "contenteditable" ? contentEditable : null,
    closest: (selector: string) =>
      selector === "[contenteditable]" && contentEditable !== null
        ? {
            getAttribute: (name: string) =>
              name === "contenteditable" ? contentEditable : null,
          }
        : null,
  } as unknown as EventTarget;
}

const BODY = fakeElement("body");
const INPUT = fakeElement("input");

function makeShortcut(
  overrides: Partial<Shortcut> & Pick<Shortcut, "id" | "spec">
): Shortcut & { hits: number } {
  const shortcut = {
    label: overrides.id,
    run: () => {
      shortcut.hits += 1;
    },
    hits: 0,
    ...overrides,
  } as Shortcut & { hits: number };
  return shortcut;
}

test("isEditableTarget treats inputs, textareas, selects and contenteditable as editable", () => {
  assert.equal(isEditableTarget(fakeElement("input")), true);
  assert.equal(isEditableTarget(fakeElement("TEXTAREA")), true);
  assert.equal(isEditableTarget(fakeElement("select")), true);
  assert.equal(isEditableTarget(fakeElement("div", "true")), true);
  assert.equal(isEditableTarget(fakeElement("div", "")), true);
  assert.equal(isEditableTarget(fakeElement("div", "false")), false);
});

test("isEditableTarget ignores body, buttons and null targets", () => {
  assert.equal(isEditableTarget(fakeElement("body")), false);
  assert.equal(isEditableTarget(fakeElement("button")), false);
  assert.equal(isEditableTarget(new EventTarget()), false);
  assert.equal(isEditableTarget(null), false);
  assert.equal(isEditableTarget(undefined), false);
});

test("matchesShortcut requires an exact modifier match", () => {
  assert.equal(matchesShortcut({ key: "/" }, { key: "/" }), true);
  assert.equal(matchesShortcut({ key: "/", altKey: true }, { key: "/" }), false);
  assert.equal(matchesShortcut({ key: "/", ctrlKey: true }, { key: "/" }), false);
  assert.equal(matchesShortcut({ key: "/", shiftKey: true }, { key: "/" }), false);

  const openSettings = { key: ",", mod: true } as const;
  assert.equal(matchesShortcut({ key: ",", ctrlKey: true }, openSettings), true);
  assert.equal(matchesShortcut({ key: ",", metaKey: true }, openSettings), true);
  assert.equal(matchesShortcut({ key: "," }, openSettings), false);

  assert.equal(matchesShortcut({ key: "K", ctrlKey: true }, { key: "k", ctrl: true }), true);

  assert.equal(
    matchesShortcut({ key: "Process", code: "Slash" }, { code: "Slash" }),
    true
  );
});

test("resolveShortcut honours inEditable, whenOverlay and IME composition", () => {
  const slash = makeShortcut({ id: "slash", spec: { key: "/" } });
  const focusSearch = makeShortcut({
    id: "focus-search",
    spec: { key: "k", mod: true },
    inEditable: true,
    whenOverlay: true,
  });

  assert.equal(
    resolveShortcut({ key: "/", target: BODY }, [slash], { overlayOpen: false }),
    slash
  );

  assert.equal(
    resolveShortcut({ key: "/", target: INPUT }, [slash], { overlayOpen: false }),
    null
  );

  assert.equal(
    resolveShortcut({ key: "/", target: BODY }, [slash], { overlayOpen: true }),
    null
  );

  assert.equal(
    resolveShortcut({ key: "k", ctrlKey: true, target: INPUT }, [slash, focusSearch], {
      overlayOpen: false,
    }),
    focusSearch
  );
  assert.equal(
    resolveShortcut({ key: "k", ctrlKey: true, target: BODY }, [slash, focusSearch], {
      overlayOpen: true,
    }),
    focusSearch
  );

  assert.equal(
    resolveShortcut({ key: "/", target: BODY, isComposing: true }, [slash], {
      overlayOpen: false,
    }),
    null
  );

  const first = makeShortcut({ id: "first", spec: { key: "/" } });
  const second = makeShortcut({ id: "second", spec: { key: "/" } });
  assert.equal(
    resolveShortcut({ key: "/", target: BODY }, [first, second], { overlayOpen: false }),
    first
  );
});

test("adding a shortcut only requires a new registry entry", () => {
  const newOne = makeShortcut({
    id: "new-notice",
    spec: { key: "n", mod: true },
  });
  const hit = resolveShortcut(
    { key: "n", ctrlKey: true, target: BODY },
    [newOne],
    { overlayOpen: false }
  );
  assert.equal(hit, newOne);
  hit?.run();
  assert.equal(newOne.hits, 1);
});

test("app registry: Ctrl+N creates and Ctrl+, opens settings, never stacking on an overlay", () => {
  const createNew = makeShortcut({
    id: "create-new",
    spec: { key: "n", mod: true },
    inEditable: true,
  });
  const openSettings = makeShortcut({
    id: "open-settings",
    spec: { key: ",", mod: true },
    inEditable: true,
  });
  const registry = [createNew, openSettings];

  assert.equal(
    resolveShortcut({ key: "n", ctrlKey: true, target: BODY }, registry, { overlayOpen: false }),
    createNew
  );
  assert.equal(
    resolveShortcut({ key: "N", metaKey: true, target: INPUT }, registry, { overlayOpen: false }),
    createNew
  );
  assert.equal(
    resolveShortcut({ key: ",", ctrlKey: true, target: BODY }, registry, { overlayOpen: false }),
    openSettings
  );
  assert.equal(
    resolveShortcut({ key: ",", metaKey: true, target: INPUT }, registry, { overlayOpen: false }),
    openSettings
  );

  // 裸 N / 裸逗号必须继续作为普通输入，不能被当成快捷键
  assert.equal(resolveShortcut({ key: "n", target: BODY }, registry, { overlayOpen: false }), null);
  assert.equal(resolveShortcut({ key: ",", target: BODY }, registry, { overlayOpen: false }), null);

  // 已有弹窗时不叠加新弹窗
  assert.equal(
    resolveShortcut({ key: "n", ctrlKey: true, target: BODY }, registry, { overlayOpen: true }),
    null
  );
  assert.equal(
    resolveShortcut({ key: ",", ctrlKey: true, target: BODY }, registry, { overlayOpen: true }),
    null
  );
});

test("Alt+↑/↓ cycles categories and ? opens the shortcut list without stealing /", () => {
  const prevCategory = makeShortcut({
    id: "prev-category",
    spec: { key: "ArrowUp", alt: true },
    inEditable: true,
  });
  const nextCategory = makeShortcut({
    id: "next-category",
    spec: { key: "ArrowDown", alt: true },
    inEditable: true,
  });
  const showHelp = makeShortcut({
    id: "show-shortcuts",
    spec: { key: "?", shift: true },
    whenOverlay: true,
  });
  const focusSearch = makeShortcut({ id: "focus-search-slash", spec: { key: "/" } });
  const registry = [prevCategory, nextCategory, focusSearch, showHelp];

  assert.equal(
    resolveShortcut({ key: "ArrowUp", altKey: true, target: BODY }, registry, {
      overlayOpen: false,
    }),
    prevCategory
  );
  assert.equal(
    resolveShortcut({ key: "ArrowDown", altKey: true, target: INPUT }, registry, {
      overlayOpen: false,
    }),
    nextCategory
  );
  // 不带 Alt 的方向键仍归输入框自己（光标移动）
  assert.equal(
    resolveShortcut({ key: "ArrowDown", target: INPUT }, registry, { overlayOpen: false }),
    null
  );

  // "?" 必须带 Shift 才算数；"?" 有自己的快捷键，"?" 状态下也不能落到 "/" 上
  assert.equal(
    resolveShortcut({ key: "?", shiftKey: true, target: BODY }, registry, {
      overlayOpen: false,
    }),
    showHelp
  );
  assert.equal(
    resolveShortcut({ key: "/", target: BODY }, registry, { overlayOpen: false }),
    focusSearch
  );
  assert.equal(
    resolveShortcut({ key: "?", target: BODY }, registry, { overlayOpen: false }),
    null
  );
  // 在输入框里敲 "?" 是打字，不是快捷键
  assert.equal(
    resolveShortcut({ key: "?", shiftKey: true, target: INPUT }, registry, {
      overlayOpen: false,
    }),
    null
  );
  // 命令行列表可以在自己打开时再次按下收起
  assert.equal(
    resolveShortcut({ key: "?", shiftKey: true, target: BODY }, registry, {
      overlayOpen: true,
    }),
    showHelp
  );
});

test("formatShortcut renders platform-appropriate labels", () => {
  assert.equal(formatShortcut({ key: "k", mod: true }, false), "Ctrl + K");
  assert.equal(formatShortcut({ key: "k", mod: true }, true), "⌘ + K");
  assert.equal(formatShortcut({ key: "/" }, false), "/");
  assert.equal(formatShortcut({ key: "ArrowDown", alt: true }, false), "Alt + ↓");
  assert.equal(formatShortcut({ key: "ArrowUp", alt: true }, true), "⌥ + ↑");
  assert.equal(formatShortcut({ key: "n", mod: true }, false), "Ctrl + N");
  assert.equal(formatShortcut({ key: "n", mod: true }, true), "⌘ + N");
  assert.equal(formatShortcut({ key: ",", mod: true }, false), "Ctrl + ,");
  assert.equal(formatShortcut({ key: ",", mod: true }, true), "⌘ + ,");
  // "?" 本身已隐含 Shift，不再重复标注；普通符号仍保留 Shift
  assert.equal(formatShortcut({ key: "?", shift: true }, false), "?");
  assert.equal(formatShortcut({ key: "?", shift: true }, true), "?");
  assert.equal(formatShortcut({ key: "-", shift: true }, false), "Shift + -");
});

test("Esc clears a non-empty search box, and blurs once it is already empty", () => {
  assert.equal(resolveSearchEscapeAction("课程"), "clear");
  assert.equal(resolveSearchEscapeAction("/"), "clear");
  assert.equal(resolveSearchEscapeAction("  "), "clear");
  assert.equal(resolveSearchEscapeAction(""), "blur");
});

test("groupShortcutRows merges bindings with the same label and preserves order", () => {
  const rows = groupShortcutRows(APP_SHORTCUT_DEFS, false);
  const searchRow = rows.find((r) => r.label === "聚焦搜索栏");
  assert.deepEqual(searchRow, { label: "聚焦搜索栏", keys: ["Ctrl + K", "/"] });
});

test("APP_SHORTCUT_DEFS blocks Ctrl+K when an overlay is open while allowing self-toggle modals", () => {
  const noop = () => {};
  const registry = bindAppShortcuts({
    createNew: noop,
    openSettings: noop,
    focusSearch: noop,
    focusSearchSlash: noop,
    prevCategory: noop,
    nextCategory: noop,
    showShortcuts: noop,
  });

  // Ctrl+K 不穿透已打开的弹窗
  assert.equal(
    resolveShortcut({ key: "k", ctrlKey: true, target: BODY }, registry, { overlayOpen: true }),
    null
  );
  // Ctrl+, 与 ? 在自身弹窗打开时可触发（由 handler 负责避免跨弹窗叠加）
  assert.equal(
    resolveShortcut({ key: ",", ctrlKey: true, target: BODY }, registry, { overlayOpen: true })?.id,
    "openSettings"
  );
  assert.equal(
    resolveShortcut({ key: "?", shiftKey: true, target: BODY }, registry, { overlayOpen: true })?.id,
    "showShortcuts"
  );
});

test("custom shortcuts detect in-app, global launcher, and reserved OS/editing conflicts", () => {
  const defs = resolveAppShortcutDefs({
    createNew: { key: "j", mod: true },
  });
  assert.equal(defs.find((d) => d.id === "createNew")?.spec.key, "j");

  // Conflicts with another app shortcut (openSettings = Mod+,)
  const appConflict = detectAppShortcutConflict(
    "createNew",
    { key: ",", mod: true },
    defs,
    "CommandOrControl+Shift+B"
  );
  assert.equal(appConflict.ok, false);
  if (!appConflict.ok) {
    assert.equal(appConflict.conflictWith, "openSettings");
  }

  // Conflicts with global Quick Launcher shortcut
  const globalConflict = detectAppShortcutConflict(
    "createNew",
    { key: "b", mod: true, shift: true },
    defs,
    "CommandOrControl+Shift+B"
  );
  assert.equal(globalConflict.ok, false);
  if (!globalConflict.ok) {
    assert.equal(globalConflict.conflictWith, "globalLauncher");
  }

  // Reserved editing shortcut (Ctrl/Cmd + C) is rejected
  const reservedConflict = detectAppShortcutConflict(
    "createNew",
    { key: "c", mod: true },
    defs,
    "CommandOrControl+Shift+B"
  );
  assert.equal(reservedConflict.ok, false);

  // Bare letter without modifier is rejected
  const bareLetter = detectAppShortcutConflict(
    "createNew",
    { key: "a" },
    defs,
    "CommandOrControl+Shift+B"
  );
  assert.equal(bareLetter.ok, false);

  // Clean custom combo succeeds and converts cleanly to Electron accelerator
  const cleanSpec = keyboardEventToShortcutSpec({
    key: "L",
    ctrlKey: true,
    shiftKey: true,
  });
  assert.deepEqual(cleanSpec, { key: "l", mod: true, shift: true });
  assert.equal(
    detectAppShortcutConflict("createNew", cleanSpec!, defs, "CommandOrControl+Shift+B").ok,
    true
  );
  assert.equal(
    shortcutSpecToElectronAccelerator(cleanSpec!),
    "CommandOrControl+Shift+L"
  );
  assert.deepEqual(parseElectronAcceleratorToSpec("CommandOrControl+Shift+L"), {
    key: "l",
    mod: true,
    shift: true,
  });
});
