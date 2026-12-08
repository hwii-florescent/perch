//! Tab, Shift-Tab, Return and Space in a screen that has the keyboard: the browser's default actions for keys the
//! source leaves alone (`renderer.mjs` `handle.key`, the order in `dom.mjs` `tabbables`).
import { test } from "node:test";
import assert from "node:assert/strict";
import * as path from "node:path";
import { pathToFileURL } from "node:url";
import { loadSidebar, mountSidebar, NEEDS_REFERENCES, repo } from "./support.mjs";

const settle = () => new Promise((r) => setTimeout(r, 0));
const find = (node, id) => {
  if (node.id === id) return node;
  for (const child of node.children ?? []) { const hit = find(child, id); if (hit) return hit; }
  return null;
};

/** Mounts `tree(h)` in a bare host; `options` go to `mount`. */
async function mountTree(tree, options = {}) {
  const { runtime } = await loadSidebar();
  const { createElement: h } = await import("react");
  const perch = { isMac: true, renders: 0, render() { perch.renders++; }, error: (e) => { throw e; } };
  const handle = runtime.mount(perch, () => tree(h), { container: { width: 300, height: 300 }, ...options });
  await settle();
  return { handle, perch };
}
const active = (handle) => handle.document.activeElement.props?.["data-testid"] ?? "body";
const tab = (handle, shift = false) => handle.key({ key: "Tab", shiftKey: shift });
/** The test ids Tab visits from the start, until it stops moving. */
function walk(handle, shift = false, limit = 30) {
  const seen = [];
  for (let i = 0; i < limit; i++) {
    if (tab(handle, shift) !== true) break;
    seen.push(active(handle));
  }
  return seen;
}
const el = (handle, id) => handle.document.querySelector(`[data-testid="${id}"]`);

test("Tab steps through buttons, fields, links and tabIndex 0 in document order, and skips what a browser skips", async () => {
  const { handle } = await mountTree((h) => h("div", {},
    h("button", { "data-testid": "a" }, "a"),
    h("button", { "data-testid": "off", disabled: true }, "off"),
    h("button", { "data-testid": "minus", tabIndex: -1 }, "minus"),
    h("input", { "data-testid": "field" }),
    h("input", { "data-testid": "hid", type: "hidden" }),
    h("a", { "data-testid": "link", href: "https://example.com" }, "link"),
    h("a", { "data-testid": "bare" }, "no href"),
    h("div", { "data-testid": "zero", tabIndex: 0 }, "zero"),
    h("button", { "data-testid": "gone", className: "hidden" }, "gone"),
    h("button", { "data-testid": "invisible", className: "invisible" }, "invisible"),
    h("div", { inert: true }, h("button", { "data-testid": "inert" }, "inert")),
    h("details", {}, h("summary", { "data-testid": "sum" }, "more"), h("button", { "data-testid": "inside" }, "inside")),
    h("button", { "data-testid": "z" }, "z")), { tabs: "edge" });
  try {
    assert.deepEqual(walk(handle), ["a", "field", "link", "zero", "sum", "z"]);
    assert.equal(tab(handle), "edge-next", "the end of the order is the window's to move past");
    assert.equal(active(handle), "z", "the focus stays where it was");
    assert.deepEqual(walk(handle, true), ["sum", "zero", "link", "field", "a"]);
    assert.equal(tab(handle, true), "edge-prev");
  } finally { handle.unmount(); }
});

test("a positive tabIndex comes first, lowest first; then the zeros in document order", async () => {
  const { handle } = await mountTree((h) => h("div", {},
    h("button", { "data-testid": "z1" }, "z1"),
    h("button", { "data-testid": "two", tabIndex: 2 }, "two"),
    h("button", { "data-testid": "z2" }, "z2"),
    h("button", { "data-testid": "one", tabIndex: 1 }, "one")), { tabs: "edge" });
  try {
    assert.deepEqual(walk(handle), ["one", "two", "z1", "z2"]);
  } finally { handle.unmount(); }
});

test("from a focused tabIndex -1 element, Tab goes to the next stop after it in document order", async () => {
  const { handle } = await mountTree((h) => h("div", {},
    h("button", { "data-testid": "a" }, "a"),
    h("div", { "data-testid": "mid", tabIndex: -1 }, "mid"),
    h("button", { "data-testid": "b" }, "b")));
  try {
    handle.focus(el(handle, "mid").id);
    assert.equal(tab(handle), true);
    assert.equal(active(handle), "b");
    handle.focus(el(handle, "mid").id);
    tab(handle, true);
    assert.equal(active(handle), "a");
  } finally { handle.unmount(); }
});

test("radio buttons of one name in one form are one stop, the checked one; two forms give two stops", async () => {
  const radios = (h, form) => h("form", { key: form }, ["x", "y"].map((v) => h("input", { type: "radio", name: "g", key: v, defaultChecked: v === "y", "data-testid": `${form}-${v}` })));
  const { handle } = await mountTree((h) => h("div", {}, radios(h, "f1"), radios(h, "f2")), { tabs: "edge" });
  try {
    assert.deepEqual(walk(handle), ["f1-y", "f2-y"]);
  } finally { handle.unmount(); }
});

test("a screen that wraps goes round; one that reports the edge leaves the focus and renders nothing", async () => {
  const tree = (h) => h("div", {}, h("button", { "data-testid": "a" }, "a"), h("button", { "data-testid": "b" }, "b"));
  const wrap = await mountTree(tree, { tabs: "wrap" });
  try {
    walk(wrap.handle, false, 2);
    assert.equal(active(wrap.handle), "b");
    assert.equal(tab(wrap.handle), true);
    assert.equal(active(wrap.handle), "a", "Tab on the last stop focuses the first");
    assert.equal(tab(wrap.handle, true), true);
    assert.equal(active(wrap.handle), "b");
  } finally { wrap.handle.unmount(); }
  const edge = await mountTree(tree, { tabs: "edge" });
  try {
    walk(edge.handle, false, 2);
    const renders = edge.perch.renders;
    assert.equal(tab(edge.handle), "edge-next");
    await settle();
    assert.equal(active(edge.handle), "b");
    assert.equal(edge.perch.renders, renders, "the edge is the window's: nothing is drawn");
  } finally { edge.handle.unmount(); }
});

test("one Tab press describes the tree once", async () => {
  const { handle, perch } = await mountTree((h) => h("div", {}, h("button", { "data-testid": "a" }, "a"), h("button", { "data-testid": "b" }, "b")));
  try {
    tab(handle);
    await settle();
    const [renders, describes] = [perch.renders, handle.describes];
    tab(handle);
    await settle();
    await new Promise((r) => setTimeout(r, 5));
    assert.equal(perch.renders - renders, 1, "one perch.render");
    assert.equal(handle.describes - describes, 1, "one describe");
  } finally { handle.unmount(); }
});

test("a key puts a focus-visible look on the control, a press takes it off, and focusEdge puts it back", async () => {
  const { handle } = await mountTree((h) => h("div", {},
    h("input", { "data-testid": "field", autoFocus: true }),
    h("button", { "data-testid": "a", className: "text-fg focus-visible:text-accent" }, "a")));
  try {
    const look = () => JSON.stringify(find(handle.description.root, el(handle, "a").id).style);
    const rest = look();
    assert.equal(active(handle), "field", "autoFocus focused the field");
    assert.equal(tab(handle), true);
    assert.equal(active(handle), "a");
    const ring = look();
    assert.notEqual(ring, rest, "Tab gives the button its focus-visible style");
    handle.click(el(handle, "a").id);
    handle.pressFocus(el(handle, "a").id);
    assert.equal(active(handle), "a", "a press leaves the focus where it is");
    assert.equal(look(), rest, "and takes the ring off, as a click does in a browser");
    assert.equal(handle.focusEdge("last"), true);
    assert.equal(look(), ring, "focusEdge shows the ring even right after a press");
    assert.equal(handle.focusEdge("first"), true);
    assert.equal(active(handle), "field");
  } finally { handle.unmount(); }
});

test("Return presses a button once with detail 0, Space presses it once and a held Space nothing; Space ticks a check box", async () => {
  const clicks = [];
  const { handle } = await mountTree((h) => h("div", {},
    h("button", { "data-testid": "b", onClick: (e) => clicks.push(e.detail) }, "b"),
    h("input", { "data-testid": "box", type: "checkbox", onChange: () => clicks.push("box") }),
    h("form", { onSubmit: (e) => { e.preventDefault(); clicks.push("submit"); } }, h("input", { "data-testid": "text" }))));
  try {
    handle.focus(el(handle, "b").id);
    assert.equal(handle.key({ key: "Enter" }), true);
    assert.deepEqual(clicks, [0]);
    handle.key({ key: " " });
    assert.equal(clicks.length, 2);
    handle.key({ key: " ", repeat: true });
    assert.equal(clicks.length, 2, "a repeated Space fires nothing");
    handle.key({ key: "Enter", ctrlKey: true });
    assert.equal(clicks.length, 2, "a command key is not a press");
    handle.focus(el(handle, "box").id);
    assert.equal(handle.key({ key: " " }), true);
    assert.equal(el(handle, "box").checked, true);
    assert.equal(clicks.at(-1), "box");
    handle.focus(el(handle, "text").id);
    clicks.length = 0;
    handle.key({ key: " " });
    assert.deepEqual(clicks, [], "Space in a field types, it does not press");
    assert.equal(el(handle, "text").value, " ");
    handle.key({ key: "Enter" });
    assert.deepEqual(clicks, ["submit"], "Return in a field still submits its form and types nothing");
    assert.equal(el(handle, "text").value, " ");
  } finally { handle.unmount(); }
});

test("a source's preventDefault on Tab keeps the focus where it was", async () => {
  const { handle } = await mountTree((h) => h("div", {},
    h("button", { "data-testid": "a", onKeyDown: (e) => e.preventDefault() }, "a"),
    h("button", { "data-testid": "b" }, "b")));
  try {
    handle.focus(el(handle, "a").id);
    assert.equal(tab(handle), true);
    assert.equal(active(handle), "a");
  } finally { handle.unmount(); }
});

test("the real sidebar: Tab reaches the bots fold, and Return folds them", NEEDS_REFERENCES, async () => {
  const { handle } = await mountSidebar("bots", "dark", { tabs: "edge" });
  try {
    await settle();
    let reached = false;
    for (let i = 0; i < 80 && !reached; i++) {
      if (tab(handle) !== true) break;
      reached = active(handle) === "workspace-bots-collapse";
    }
    assert.ok(reached, "Tab reaches workspace-bots-collapse");
    const fold = el(handle, "workspace-bots-collapse");
    const before = fold.props["aria-expanded"];
    assert.equal(handle.key({ key: "Enter" }), true);
    await settle();
    assert.notEqual(el(handle, "workspace-bots-collapse").props["aria-expanded"], before, "Return flips aria-expanded");
  } finally { handle.unmount(); }
});

test("the close guard: Return on Cancel cancels, and on its box ticks nothing and confirms nothing", async () => {
  const { runtime } = await loadSidebar();
  const { default: CloseGuard } = await import(pathToFileURL(path.join(repo, "crates/perch-native/mods/confirm/close-guard/main.js")).href);
  const { default: Confirm } = await import(pathToFileURL(path.join(repo, "crates/perch-native/mods/confirm/confirm/main.js")).href);
  // The confirm screen's `main.js` does this: the close guard's question is the confirmation drawn in place.
  runtime.sdk.drawConfirmationsInPlace(Confirm);
  const { createElement: h } = await import("react");
  const calls = [];
  const perch = { isMac: true, render() {}, error: (e) => { throw e; } };
  const handle = runtime.mount(perch, () => h(CloseGuard, { label: "x", subSessions: 0, onStop: () => calls.push("stop"), onCancel: () => calls.push("cancel") }), { container: { width: 400, height: 300 } });
  try {
    await settle();
    assert.equal(active(handle), "confirm-accept", "the accept button took the focus when it opened");
    handle.key({ key: "Tab", shiftKey: true });
    assert.equal(active(handle), "confirm-cancel");
    handle.key({ key: "Enter" });
    await settle();
    assert.deepEqual(calls, ["cancel"], "Return on Cancel presses Cancel and does not stop the agent");
    handle.key({ key: "Tab", shiftKey: true });
    assert.equal(active(handle), "close-agent-never");
    handle.key({ key: " " });
    await settle();
    assert.equal(el(handle, "close-agent-never").checked, true, "Space ticks the box");
    assert.equal(active(handle), "close-agent-never", "and the focus stays on it");
    handle.key({ key: "Enter" });
    await settle();
    assert.deepEqual(calls, ["cancel"], "Return on the box confirms nothing");
  } finally { handle.unmount(); }
});

test("Return after the focused control was removed presses nothing (the focus went with it)", async () => {
  const { useState } = await import("react");
  let presses = 0;
  const { handle } = await mountTree((h) => {
    const [open, setOpen] = useState(true);
    return h("div", {}, open ? h("button", { "data-testid": "ok", onClick: () => { presses++; setOpen(false); } }, "ok") : null);
  });
  try {
    tab(handle);
    handle.key({ key: "Enter" });
    handle.key({ key: "Enter" });
    assert.equal(presses, 1);
  } finally { handle.unmount(); }
});

test("a blur that sets state and the focus move that follows it are described once", async () => {
  const { useState } = await import("react");
  const { handle } = await mountTree((h) => {
    const [n, setN] = useState(0);
    return h("div", {}, h("button", { "data-testid": "a", onBlur: () => setN(n + 1) }, "a" + n), h("button", { "data-testid": "b" }, "b"));
  });
  try {
    tab(handle);
    const before = handle.describes;
    tab(handle);
    assert.equal(handle.describes - before, 1);
    assert.equal(active(handle), "b");
  } finally { handle.unmount(); }
});

test("Space on a radio button turns its group's others off; the key press is not a pointer click", async () => {
  const clicks = [];
  const { handle } = await mountTree((h) => h("form", {},
    h("input", { "data-testid": "r1", type: "radio", name: "g", defaultChecked: true, onClick: (e) => clicks.push(e.detail) }),
    h("input", { "data-testid": "r2", type: "radio", name: "g", onClick: (e) => clicks.push(e.detail) })));
  try {
    handle.focus(el(handle, "r2").id);
    handle.key({ key: " " });
    assert.equal(el(handle, "r2").checked, true);
    assert.equal(el(handle, "r1").checked, false);
    assert.deepEqual(clicks, [0]);
    assert.deepEqual(walk(handle).slice(0, 1), ["r2"], "the checked one is the stop");
  } finally { handle.unmount(); }
});

test("a disabled fieldset's controls are skipped but its first legend's are not; only a details's first summary is a stop", async () => {
  const { handle } = await mountTree((h) => h("div", {},
    h("fieldset", { disabled: true },
      h("legend", {}, h("button", { "data-testid": "legend" }, "l")),
      h("button", { "data-testid": "inside" }, "i")),
    h("summary", { "data-testid": "loose" }, "loose"),
    h("details", { open: true }, h("summary", { "data-testid": "first" }, "1"), h("summary", { "data-testid": "second" }, "2")),
    h("button", { "data-testid": "end" }, "end")), { tabs: "edge" });
  try {
    assert.deepEqual(walk(handle), ["legend", "first", "end"]);
  } finally { handle.unmount(); }
});

test("a lone stop that wraps onto itself shows its ring again after a press", async () => {
  const { handle } = await mountTree((h) => h("button", { "data-testid": "only", className: "focus-visible:outline-2" }, "only"));
  try {
    tab(handle);
    handle.pressFocus(el(handle, "only").id);
    assert.equal(el(handle, "only").state.pointerFocus, true);
    tab(handle);
    assert.equal(el(handle, "only").state.pointerFocus, false);
  } finally { handle.unmount(); }
});

test("a keydown that removes the focused button leaves its Return unpressed; a blur that removes the next stop lands on the one in its place", async () => {
  const { useState } = await import("react");
  let clicks = 0;
  const first = await mountTree((h) => {
    const [open, setOpen] = useState(true);
    return h("div", {}, open ? h("button", { "data-testid": "x", onKeyDown: () => setOpen(false), onClick: () => { clicks++; } }, "x") : null);
  });
  try {
    tab(first.handle);
    first.handle.key({ key: "Enter" });
    assert.equal(clicks, 0);
  } finally { first.handle.unmount(); }
  const second = await mountTree((h) => {
    const [shown, setShown] = useState(true);
    return h("div", {}, h("button", { "data-testid": "a", onBlur: () => setShown(false) }, "a"), shown ? h("button", { "data-testid": "b" }, "b") : null, h("button", { "data-testid": "c" }, "c"));
  });
  try {
    tab(second.handle);
    tab(second.handle);
    assert.equal(active(second.handle), "c");
  } finally { second.handle.unmount(); }
});

test("a first legend's button is enabled in a disabled fieldset; a lone stop gets one focus event however often Tab wraps onto it; controlled radios see their peers off during change", async () => {
  const seen = [];
  let focuses = 0;
  const { handle } = await mountTree((h) => h("div", {},
    h("fieldset", { disabled: true }, h("legend", {}, h("button", { "data-testid": "leg", onClick: () => focuses++ }, "l"))),
    h("form", {},
      h("input", { "data-testid": "r1", type: "radio", name: "g", checked: true, onChange: () => seen.push(["r1", el(handle, "r1").checked, el(handle, "r2").checked]) }),
      h("input", { "data-testid": "r2", type: "radio", name: "g", checked: false, onChange: () => seen.push(["r2", el(handle, "r1").checked, el(handle, "r2").checked]) }))));
  try {
    handle.focus(el(handle, "leg").id);
    handle.key({ key: "Enter" });
    assert.equal(focuses, 1);
    handle.focus(el(handle, "r2").id);
    handle.key({ key: " " });
    assert.deepEqual(seen, [["r2", false, true]]);
  } finally { handle.unmount(); }
  let onFocus = 0;
  const lone = await mountTree((h) => h("button", { "data-testid": "only", onFocus: () => onFocus++ }, "only"));
  try {
    tab(lone.handle); tab(lone.handle); tab(lone.handle);
    assert.equal(onFocus, 1);
  } finally { lone.handle.unmount(); }
});

test("a wrapping Tab whose blur removes the destination, and a keydown that unmounts a form, leave nothing stale", async () => {
  const { useState } = await import("react");
  const wrap = await mountTree((h) => {
    const [shown, setShown] = useState(true);
    return h("div", {}, shown ? h("button", { "data-testid": "a" }, "a") : null, h("button", { "data-testid": "b" }, "b"), h("button", { "data-testid": "c", onBlur: () => setShown(false) }, "c"));
  });
  try {
    tab(wrap.handle); tab(wrap.handle); tab(wrap.handle);
    assert.equal(tab(wrap.handle), true);
    assert.equal(active(wrap.handle), "b", "the stop in A's place, not the removed A");
  } finally { wrap.handle.unmount(); }
  let submits = 0;
  const form = await mountTree((h) => {
    const [open, setOpen] = useState(true);
    return h("div", {}, open ? h("form", { onSubmit: () => { submits++; } }, h("input", { "data-testid": "f", onKeyDown: () => setOpen(false) })) : null);
  });
  try {
    tab(form.handle);
    form.handle.key({ key: "Enter" });
    assert.equal(submits, 0);
  } finally { form.handle.unmount(); }
});
test("Escape with nothing to cancel is reported by a screen that shares the window's keyboard, not by a modal one or from a text field", async () => {
  const tree = (h) => h("div", {},
    h("button", { "data-testid": "b" }, "b"),
    h("input", { "data-testid": "field" }),
    h("input", { "data-testid": "cancels", onKeyDown: (e) => { if (e.key === "Escape") e.preventDefault(); } }));
  const edge = await mountTree(tree, { tabs: "edge" });
  const wrap = await mountTree(tree, { tabs: "wrap" });
  try {
    for (const { handle } of [edge, wrap]) tab(handle);
    assert.equal(active(edge.handle), "b");
    assert.equal(edge.handle.key({ key: "Escape" }), "escape", "a button has nothing to cancel");
    assert.equal(edge.handle.key({ key: "Escape", repeat: true }), false, "a held key is not a second Escape");
    assert.equal(wrap.handle.key({ key: "Escape" }), false, "a modal screen's Escape is the window's, before the screen");
    tab(edge.handle);
    assert.equal(active(edge.handle), "field");
    assert.equal(edge.handle.key({ key: "Escape" }), false, "a text field keeps its Escape");
    tab(edge.handle);
    assert.equal(edge.handle.key({ key: "Escape" }), true, "a handler that took it keeps it");
  } finally { edge.handle.unmount(); wrap.handle.unmount(); }
});
test("Escape that closed something without preventing the key is taken: the keyboard stays where it was", async () => {
  const { createElement: h, useState } = await import("react");
  const Menu = () => {
    const [open, setOpen] = useState(true);
    return h("div", { onKeyDown: (e) => { if (e.key === "Escape") setOpen(false); } },
      h("button", { "data-testid": "trigger" }, "menu"),
      open ? h("div", { "data-testid": "popup" }, "items") : null);
  };
  const { runtime } = await loadSidebar();
  const perch = { isMac: true, renders: 0, render() { perch.renders++; }, error: (e) => { throw e; } };
  const handle = runtime.mount(perch, () => h(Menu), { container: { width: 300, height: 300 }, tabs: "edge" });
  await settle();
  try {
    tab(handle);
    assert.equal(active(handle), "trigger");
    assert.ok(el(handle, "popup"));
    assert.notEqual(handle.key({ key: "Escape" }), "escape", "the menu closed: the key was spent");
    assert.equal(el(handle, "popup"), null);
    assert.equal(handle.key({ key: "Escape" }), "escape", "with nothing left to close, it leaves");
  } finally { handle.unmount(); }
});
test("focus() on a disabled control does nothing, as in a browser", async () => {
  const { createElement: h } = await import("react");
  const { runtime } = await loadSidebar();
  const perch = { isMac: true, renders: 0, render() { perch.renders++; }, error: (e) => { throw e; } };
  const handle = runtime.mount(perch, () => h("div", null, h("button", { "data-testid": "busy", disabled: true }, "busy"), h("button", { "data-testid": "ok" }, "ok")), { container: { width: 300, height: 300 }, tabs: "wrap" });
  await settle();
  try {
    handle.document.focus(el(handle, "busy"));
    assert.notEqual(active(handle), "busy", "a disabled button takes no focus");
    tab(handle);
    assert.equal(active(handle), "ok");
  } finally { handle.unmount(); }
});
