// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { Terminal } from "@xterm/xterm";
import { SHORTCUTS, bindableCombo, registerCommand, effectiveSpec, keybindEntries, shortcutsBoundTo, shortcutFor, terminalKeyHandler, useLeaderKey, nestShortcutHints, tabShortcutHints, useNestShortcutHints, useTabShortcutHints, shortcutAppliesTo } from "./keybinds";
import { IS_MAC, comboMatches, formatCombo, normalizeCombo, parseCombo, recordCombo } from "./keyCombo";
import { usePerchStore } from "./store";

it("a mod's command joins the table with a free default key, and a newer version replaces then restores it", () => {
  const ran: string[] = [];
  const key = IS_MAC ? "cmd+shift+y" : "ctrl+shift+y";
  const one = registerCommand("mod.t.go", "Go", key, () => ran.push("one"));
  const find = () => SHORTCUTS.find((s) => s.id === "mod.t.go")!;
  expect(effectiveSpec(find())).toBe(key);
  expect(keybindEntries().some((e) => e.description === "Go")).toBe(true);
  const two = registerCommand("mod.t.go", "Go again", undefined, () => ran.push("two"));
  expect(SHORTCUTS.filter((s) => s.id === "mod.t.go")).toHaveLength(1);
  one(); // the old version going away must not remove the newer one
  find().run({} as never);
  expect(ran).toEqual(["two"]);
  two(); // the older, already retired version does not come back
  expect(SHORTCUTS.some((s) => s.id === "mod.t.go")).toBe(false);
  // A new version that fails after registering gives the working one back.
  const old = registerCommand("mod.t.go", "Old", undefined, () => ran.push("old"));
  registerCommand("mod.t.go", "New", undefined, () => {})();
  expect(find().description).toBe("Old");
  old();
  // A key with no modifier, or one another command already uses, is dropped; the command stays.
  const plain = registerCommand("mod.t.plain", "Plain", "y", () => {});
  const owner = SHORTCUTS.find((s) => s.group === "tabs" && effectiveSpec(s) && bindableCombo(effectiveSpec(s)!))!;
  const taken = registerCommand("mod.t.taken", "Taken", effectiveSpec(owner)!, () => {});
  expect(effectiveSpec(SHORTCUTS.find((s) => s.id === "mod.t.plain")!)).toBeNull();
  // Each says why, and keeps what it asked for, so Settings > Keyboard can show the row unbound with the reason.
  expect(SHORTCUTS.find((s) => s.id === "mod.t.plain")).toMatchObject({ group: "mods", wanted: "y", conflict: expect.stringMatching(/cannot be bound/) });
  const takenRow = SHORTCUTS.find((s) => s.id === "mod.t.taken")!;
  expect(effectiveSpec(takenRow)).toBeNull();
  expect(takenRow.conflict).toContain(`is taken by "${owner.description}"`);
  expect(effectiveSpec(owner)).not.toBeNull(); // the built-in keeps its key
  expect(SHORTCUTS.find((s) => s.id === "mod.t.go")).toBeUndefined();
  expect(bindableCombo("y")).toBe(false);
  expect(bindableCombo("cmd+shift+y")).toBe(true);
  plain(); taken();
  // Released with its package: gone from the table, so from Settings > Keyboard and the key help too.
  expect(SHORTCUTS.some((s) => s.id === "mod.t.plain" || s.id === "mod.t.taken")).toBe(false);
});

it("cancels the leader on keyup without swallowing ordinary Space or text input", async () => {
  let navigations = 0;
  function Leader() {
    useLeaderKey({ openNavigator() { navigations++; }, openKeybindHelp() {}, toggleDrawer() {} });
    return null;
  }
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  const env = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const previous = env.IS_REACT_ACT_ENVIRONMENT;
  env.IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => { root.render(createElement(Leader)); });
  try {
    const button = document.createElement("button");
    const input = document.createElement("input");
    host.append(button, input);
    const release = (target: HTMLElement, ctrlKey: boolean) => target.dispatchEvent(new KeyboardEvent("keyup", {
      key: " ", code: "Space", ctrlKey, bubbles: true, cancelable: true,
    }));
    expect(release(button, true)).toBe(false);
    expect(release(button, false)).toBe(true);
    expect(release(input, true)).toBe(true);
    const editor = document.createElement("textarea");
    editor.dataset.testid = "workspace-file-editor";
    host.append(editor);
    const press = (target: HTMLElement, key: string, ctrlKey = false) => target.dispatchEvent(new KeyboardEvent("keydown", { key, ctrlKey, bubbles: true, cancelable: true }));
    expect(press(input, " ", true)).toBe(true); // forms still keep Ctrl+Space
    expect(press(editor, "?")).toBe(true); // ordinary editor text is untouched
    expect(press(editor, " ", true)).toBe(false);
    expect(release(editor, true)).toBe(false);
    expect(press(editor, "g")).toBe(false);
    expect(navigations).toBe(1);
    expect(press(editor, "n")).toBe(true); // no armed chord: normal typing
    // CodeMirror: the testid is on the editable area only, so the find panel's input (a sibling inside
    // the same .cm-editor) is still a plain form field that keeps Ctrl+Space.
    const cm = document.createElement("div");
    cm.className = "cm-editor";
    const content = document.createElement("div");
    content.className = "cm-content";
    content.contentEditable = "true";
    content.dataset.testid = "workspace-file-editor";
    const searchInput = document.createElement("input");
    const panel = document.createElement("div");
    panel.className = "cm-search";
    panel.append(searchInput);
    cm.append(content, panel);
    host.append(cm);
    expect(press(searchInput, " ", true)).toBe(true);
    expect(press(content, " ", true)).toBe(false);
  } finally {
    await act(async () => { root.unmount(); });
    env.IS_REACT_ACT_ENVIRONMENT = previous;
    host.remove();
  }
});

it("shows nest hints only for the held shortcut modifiers, including overrides", () => {
  const held = { ctrlKey: true, shiftKey: true, altKey: false, metaKey: false };
  const previous = usePerchStore.getState().settings;
  try {
    usePerchStore.setState({ settings: { keybindings: {} } as never });
    expect(nestShortcutHints(held, true)).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9"]);
    expect(nestShortcutHints({ ...held, shiftKey: false }, true)).toEqual(Array(9).fill(null));
    expect(nestShortcutHints(null, true)).toEqual(Array(9).fill(null));
    expect(nestShortcutHints(held, false)).toEqual(Array(9).fill(null));
    expect(nestShortcutHints({ ...held, ctrlKey: false, altKey: true }, false)[0]).toBe("1");
    usePerchStore.setState({ settings: { keybindings: { "nests.jump1": "", "nests.jump2": "ctrl+shift+f2", "nests.jump3": "cmd+3" } } as never });
    expect(nestShortcutHints(held, true).slice(0, 3)).toEqual([null, "F2", null]);
    expect(nestShortcutHints({ ...held, ctrlKey: false, shiftKey: false, metaKey: true }, true)[2]).toBe("3");
  } finally {
    usePerchStore.setState({ settings: previous });
  }
});

it("shows tab hints while the tab keys' modifiers are held: the first eight, then the last of a longer strip", () => {
  const cmd = { ctrlKey: false, shiftKey: false, altKey: false, metaKey: true };
  const previous = usePerchStore.getState().settings;
  try {
    usePerchStore.setState({ settings: { keybindings: {} } as never });
    expect(tabShortcutHints(cmd, 3, true)).toEqual(["1", "2", "3"]);
    expect(tabShortcutHints(cmd, 10, true)).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", null, "9"]);
    expect(tabShortcutHints({ ...cmd, shiftKey: true }, 3, true)).toEqual([null, null, null]);
    expect(tabShortcutHints(null, 2, true)).toEqual([null, null]);
  } finally {
    usePerchStore.setState({ settings: previous });
  }
});

it("clears passive nest hints on key release, window blur and document hiding", async () => {
  function Hints() { return createElement("span", null, useNestShortcutHints().filter(Boolean).join(" ")); }
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  const env = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const previous = env.IS_REACT_ACT_ENVIRONMENT;
  const settings = usePerchStore.getState().settings;
  env.IS_REACT_ACT_ENVIRONMENT = true;
  usePerchStore.setState({ settings: { keybindings: { "nests.jump1": "ctrl+shift+1" } } as never });
  await act(async () => { root.render(createElement(Hints)); });
  const press = () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Shift", ctrlKey: true, shiftKey: true, cancelable: true }));
  try {
    await act(async () => { expect(press()).toBe(true); }); // never swallows the key
    expect(host.textContent).toBe("1");
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keyup", { key: "Shift", ctrlKey: true })); });
    expect(host.textContent).toBe("");
    await act(async () => { press(); });
    await act(async () => { window.dispatchEvent(new Event("blur")); });
    expect(host.textContent).toBe("");
    await act(async () => { press(); });
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(host.textContent).toBe("");
  } finally {
    delete (document as unknown as { hidden?: boolean }).hidden;
    await act(async () => { root.unmount(); });
    env.IS_REACT_ACT_ENVIRONMENT = previous;
    usePerchStore.setState({ settings });
    host.remove();
  }
});

it("re-renders a tab strip only when a held modifier changes its hints", async () => {
  let renders = 0;
  function Hints() { renders += 1; return createElement("span", null, useTabShortcutHints(2).filter(Boolean).join(" ")); }
  const host = document.createElement("div");
  const root = createRoot(host);
  const env = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const previous = env.IS_REACT_ACT_ENVIRONMENT;
  const settings = usePerchStore.getState().settings;
  env.IS_REACT_ACT_ENVIRONMENT = true;
  usePerchStore.setState({ settings: { keybindings: { "tabs.jump1": "ctrl+shift+1" } } as never });
  await act(async () => { root.render(createElement(Hints)); });
  const send = (type: string, init: KeyboardEventInit) => act(async () => { document.dispatchEvent(new KeyboardEvent(type, init)); });
  try {
    await send("keydown", { key: "Shift", shiftKey: true });
    await send("keyup", { key: "Shift" });
    expect(renders).toBe(1);
    await send("keydown", { key: "Shift", ctrlKey: true, shiftKey: true });
    expect(host.textContent).toBe("1");
    await send("keyup", { key: "Shift" });
    expect(host.textContent).toBe("");
    expect(renders).toBe(3);
  } finally {
    await act(async () => { root.unmount(); });
    env.IS_REACT_ACT_ENVIRONMENT = previous;
    usePerchStore.setState({ settings });
  }
});

function key(init: Partial<KeyboardEvent>): KeyboardEvent {
  return { type: "keydown", key: "", code: "", ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, preventDefault() {}, ...init } as KeyboardEvent;
}

describe("terminalKeyHandler", () => {
  it("keeps Ctrl+Space (the leader) away from the PTY and passes Enter variants to xterm", () => {
    expect(terminalKeyHandler(key({ key: " ", code: "Space", ctrlKey: true }))).toBe(false);
    const ctrlEnter = key({ key: "Enter", code: "Enter", ctrlKey: true });
    for (const mac of [true, false]) expect(shortcutFor(ctrlEnter, true, mac)).toBeUndefined();
    expect(terminalKeyHandler(ctrlEnter)).toBe(true);
    expect(terminalKeyHandler(key({ key: "Enter", shiftKey: true }))).toBe(true);
  });

  it("keeps Cmd combinations (copy, paste, find) with the app", () => {
    expect(terminalKeyHandler(key({ key: "v", code: "KeyV", metaKey: true }))).toBe(false);
    expect(terminalKeyHandler(key({ type: "keyup", key: "c", code: "KeyC", metaKey: true }))).toBe(false);
    expect(terminalKeyHandler(key({ key: "k", code: "KeyK", ctrlKey: true }))).toBe(true);
  });
});

describe("kitty keyboard protocol", () => {
  it.each([1, 7])("passes Ctrl/Shift+Enter through Perch with Kitty flags %i, and restores legacy Enter on pop", async (flags) => {
    // jsdom has no matchMedia or canvas; xterm only uses them to measure.
    HTMLCanvasElement.prototype.getContext = (() => ({ measureText: () => ({ width: 8 }) })) as never;
    window.matchMedia ??= (() => ({ matches: false, addListener() {}, removeListener() {} })) as never;
    const term = new Terminal({ vtExtensions: { kittyKeyboard: true } });
    term.open(document.createElement("div"));
    term.attachCustomKeyEventHandler(terminalKeyHandler);
    const sent: string[] = [];
    term.onData((d) => sent.push(d));
    const press = (init: KeyboardEventInit) =>
      term.textarea!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, bubbles: true, cancelable: true, ...init } as KeyboardEventInit));

    press({ ctrlKey: true });
    // Pi pushes flags 7 and queries support; other CLIs use flags 1.
    await new Promise<void>((r) => term.write(`\x1b[>${flags}u\x1b[?u`, r));
    expect(sent).toEqual(["\r", `\x1b[?${flags}u`]);
    sent.length = 0;
    press({});
    press({ ctrlKey: true });
    press({ shiftKey: true });
    await new Promise<void>((r) => term.write("\x1b[<u", r));
    press({ ctrlKey: true });
    expect(sent).toEqual(["\r", "\x1b[13;5u", "\x1b[13;2u", "\r"]);
    term.dispose();
  });
});

describe("direct shortcuts", () => {
  const press = (init: Partial<KeyboardEvent>) => key({ type: "keydown", ...init });

  it("maps mod to Cmd on a Mac and Ctrl+Shift elsewhere, matching modifiers exactly", () => {
    const t = (e: KeyboardEvent, spec: string, mac: boolean) => comboMatches(e, parseCombo(spec, mac));
    expect(t(press({ key: "t", code: "KeyT", metaKey: true }), "mod+t", true)).toBe(true);
    expect(t(press({ key: "t", code: "KeyT", metaKey: true, shiftKey: true }), "mod+t", true)).toBe(false);
    expect(t(press({ key: "T", code: "KeyT", ctrlKey: true, shiftKey: true }), "mod+t", false)).toBe(true);
    expect(t(press({ key: "t", code: "KeyT", ctrlKey: true }), "mod+t", false)).toBe(false); // plain Ctrl+T is the shell's
    expect(t(press({ key: "}", code: "BracketRight", metaKey: true, shiftKey: true }), "cmd+shift+]", true)).toBe(true);
  });

  it("resolves every default to its original action in each platform and terminal context", () => {
    usePerchStore.setState({ settings: { keybindings: {} } as never });
    for (const mac of [true, false]) {
      for (const context of ["global", "terminal", "editor", "navigator", "directory", "leader", "resize"] as const) {
        for (const shortcut of SHORTCUTS) {
          if (!shortcutAppliesTo(shortcut, context)) continue;
          const spec = effectiveSpec(shortcut, mac);
          if (!spec) continue;
          const combo = parseCombo(spec, mac);
          const event = press({ code: combo.code, key: combo.letter ?? "", metaKey: combo.cmd, ctrlKey: combo.ctrl, altKey: combo.alt, shiftKey: combo.shift });
          expect(shortcutFor(event, context, mac)?.id, `${spec} mac=${mac} context=${context}`).toBe(shortcut.id);
        }
      }
    }
  });

  it("formats combos for each platform", () => {
    expect(formatCombo("cmd+shift+]", true)).toBe("⇧⌘]");
    expect(formatCombo("ctrl+shift+up", true)).toBe("⌃⇧↑");
    expect(formatCombo("mod+t", false)).toBe("Ctrl+Shift+T");
    expect(formatCombo("alt+f5", false)).toBe("Alt+F5");
  });

  it("never binds one key twice on a platform, and every default parses", () => {
    expect(new Set(SHORTCUTS.map((s) => s.id)).size).toBe(SHORTCUTS.length);
    for (const mac of [true, false]) {
      for (const context of ["global", "terminal", "editor", "navigator", "directory", "leader", "resize"] as const) {
        const seen = new Map<string, string>();
        for (const s of SHORTCUTS.filter((x) => shortcutAppliesTo(x, context))) {
          const spec = s.keys[mac ? 0 : 1];
          if (spec === null) continue;
          const c = normalizeCombo(spec, mac);
          expect(seen.get(c), `${c} (${mac ? "mac" : "other"}) is bound to both "${seen.get(c)}" and "${s.description}"`).toBeUndefined();
          seen.set(c, s.description);
        }
      }
    }
  });

  it("follows the user's overrides: a new key, no key, and a conflicting key", () => {
    const withOverrides = (keybindings: Record<string, string>) => usePerchStore.setState({ settings: { keybindings } as never });
    const newTab = SHORTCUTS.find((s) => s.id === "tabs.new")!;
    const cmdT = press({ key: "t", code: "KeyT", metaKey: true });
    const cmdJ = press({ key: "j", code: "KeyJ", metaKey: true });
    withOverrides({});
    expect(shortcutFor(cmdT, false, true)?.id).toBe("tabs.new");
    withOverrides({ "tabs.new": "cmd+j" });
    expect(shortcutFor(cmdT, false, true)).toBeUndefined();
    expect(shortcutFor(cmdJ, false, true)?.id).toBe("tabs.new");
    expect(shortcutsBoundTo("cmd+j", "tabs.close", true).map((x) => x.id)).toEqual(["tabs.new"]);
    withOverrides({ "tabs.new": "" });
    expect(effectiveSpec(newTab, true)).toBeNull();
    expect(shortcutFor(cmdT, false, true)).toBeUndefined();
    withOverrides({ "tabs.new": "not+a+key" }); // a hand-edited file must not break the keymap
    expect(effectiveSpec(newTab, true)).toBeNull();
    withOverrides({});
  });

  it("leaves plain Ctrl letters to the PTY and lets Ctrl+K through outside terminals only", () => {
    usePerchStore.setState({ settings: { keybindings: {} } as never });
    expect(terminalKeyHandler(press({ code: "KeyC", key: "c", ctrlKey: true }))).toBe(true);
    const ctrlK = press({ code: "KeyK", key: "k", ctrlKey: true });
    expect(shortcutFor(ctrlK, false, false)?.id).toBe("global.navigatorAlt");
    expect(shortcutFor(ctrlK, true, false)).toBeUndefined();
    if (!IS_MAC) expect(terminalKeyHandler(ctrlK)).toBe(true); // Ctrl+K is the shell's inside a terminal
    expect(shortcutFor(press({ code: "KeyK", key: "k", metaKey: true }), true, true)?.id).toBe("terminal.clear");
    expect(shortcutFor(press({ code: "KeyK", key: "k", metaKey: true }), false, true)?.id).toBe("global.navigatorAlt");
  });

  it("lists shortcuts in the help and collapses an untouched range", () => {
    usePerchStore.setState({ settings: { keybindings: {} } as never });
    const entries = keybindEntries(true);
    expect(entries.filter((k) => k.group === "tabs" && k.description.startsWith("Jump to tab")).map((k) => k.keys)).toEqual(["⌘1…8"]);
    expect(entries.some((k) => k.description === "New workspace (worktree)")).toBe(true);
    expect(entries.some((k) => k.group === "leader")).toBe(true);
    usePerchStore.setState({ settings: { keybindings: { "tabs.jump2": "cmd+alt+2" } } as never });
    expect(keybindEntries(true).filter((k) => k.group === "tabs" && /^Jump to tab \d$/.test(k.description))).toHaveLength(8);
    usePerchStore.setState({ settings: { keybindings: { "tabs.new": "" } } as never });
    expect(keybindEntries(true).some((k) => k.description.startsWith("New tab"))).toBe(false);
  });
});

describe("recordCombo", () => {
  it("turns a keydown into a spec, waits on bare modifiers and refuses plain keys", () => {
    const rec = (init: Partial<KeyboardEvent>) => recordCombo(key(init));
    expect(rec({ key: "Meta", code: "MetaLeft", metaKey: true })).toBeNull();
    expect(rec({ key: "t", code: "KeyT", metaKey: true, shiftKey: true })).toEqual({ spec: "cmd+shift+t" });
    expect(rec({ key: "ArrowUp", code: "ArrowUp", ctrlKey: true, shiftKey: true })).toEqual({ spec: "ctrl+shift+up" });
    expect(rec({ key: "}", code: "BracketRight", metaKey: true, shiftKey: true })).toEqual({ spec: "cmd+shift+]" });
    expect(rec({ key: "¬", code: "KeyL", altKey: true })).toEqual({ spec: "alt+l" }); // by position, not the typed character
    expect(rec({ key: "F5", code: "F5" })).toEqual({ spec: "f5" });
    expect(rec({ key: "t", code: "KeyT" })).toHaveProperty("error");
    expect(rec({ key: "t", code: "KeyT", shiftKey: true })).toHaveProperty("error");
    expect(rec({ key: "Escape", code: "Escape", metaKey: true })).toHaveProperty("error");
  });
});
