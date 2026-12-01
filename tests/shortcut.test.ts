import test from "node:test";
import assert from "node:assert/strict";

import {
  formatShortcut,
  isEditableTarget,
  matchesShortcut,
  resolveSearchEscapeAction,
  resolveShortcut,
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

test("formatShortcut renders platform-appropriate labels", () => {
  assert.equal(formatShortcut({ key: "k", mod: true }, false), "Ctrl + K");
  assert.equal(formatShortcut({ key: "k", mod: true }, true), "⌘ + K");
  assert.equal(formatShortcut({ key: "/" }, false), "/");
  assert.equal(formatShortcut({ key: "ArrowDown", alt: true }, false), "Alt + ArrowDown");
});

test("Esc clears a non-empty search box, and blurs once it is already empty", () => {
  assert.equal(resolveSearchEscapeAction("课程"), "clear");
  assert.equal(resolveSearchEscapeAction("/"), "clear");
  assert.equal(resolveSearchEscapeAction("  "), "clear");
  assert.equal(resolveSearchEscapeAction(""), "blur");
});
