//! The outline a focused control draws: described from the real stylesheet (`describe.mjs` `outlineOf`), and drawn by
//! `gpui.mjs` (tests in `gpui.test.mjs`).
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadSidebar } from "./support.mjs";

const settle = () => new Promise((r) => setTimeout(r, 0));
const find = (node, testid) => (node.meta?.attrs?.["data-testid"] === testid ? node : (node.children ?? []).map((c) => find(c, testid)).find(Boolean));

async function mountButton(props = {}) {
  const { runtime } = await loadSidebar();
  const { createElement: h } = await import("react");
  const perch = { isMac: true, theme: () => ({ accent: "#ff8800" }), render() {}, error: (e) => { throw e; } };
  const handle = runtime.mount(perch, () => h("div", {}, h("button", { "data-testid": "b", ...props }, "b")), { container: { width: 200, height: 100 } });
  await settle();
  return handle;
}

test("a button the keyboard focused has the web's 2px accent ring inside its box; one a press focused, or one that turns it off, has none", async () => {
  const handle = await mountButton();
  try {
    assert.equal(find(handle.description.root, "b").outline, undefined, "at rest nothing has a ring");
    handle.key({ key: "Tab" });
    const node = find(handle.description.root, "b");
    assert.deepEqual({ ...node.outline, color: undefined }, { w: 2, offset: -2, color: undefined });
    assert.equal(node.outline.color, "#ff8800ff");
    assert.equal(node.tokens.outline_color, "accent", "its colour follows the theme");
    handle.pressFocus(handle.document.activeElement.id);
    assert.equal(find(handle.description.root, "b").outline, undefined, "a press hides it");
    handle.key({ key: "Tab" });
    assert.ok(find(handle.description.root, "b").outline, "a key shows it again");
  } finally { handle.unmount(); }
  const off = await mountButton({ style: { outline: "none" } });
  try {
    off.key({ key: "Tab" });
    assert.equal(find(off.description.root, "b").outline, undefined);
  } finally { off.unmount(); }
});

test("a dashed outline is drawn solid and said so, and outline is no longer listed as unsupported", async () => {
  const handle = await mountButton({ style: { outline: "3px dashed red", outlineOffset: "1px" } });
  try {
    handle.key({ key: "Tab" });
    const node = find(handle.description.root, "b");
    assert.equal(node.outline.w, 3);
    assert.equal(node.outline.offset, 1);
    assert.deepEqual(handle.description.unsupported.filter((u) => u.property === "outline"), []);
    const approximated = handle.description.unsupported.find((u) => u.property === "outline-style");
    assert.equal(approximated.kind, "approximated");
    assert.equal(approximated.value, "dashed");
  } finally { handle.unmount(); }
});

test("a transparent outline draws nothing and an unreadable colour is reported", async () => {
  const clear = await mountButton({ style: { outline: "2px solid transparent" } });
  try {
    clear.key({ key: "Tab" });
    assert.equal(find(clear.description.root, "b").outline, undefined);
    assert.deepEqual(clear.description.unsupported.filter((u) => u.property.startsWith("outline")), []);
  } finally { clear.unmount(); }
  const odd = await mountButton({ style: { outline: "2px solid rebeccapurple" } });
  try {
    odd.key({ key: "Tab" });
    assert.equal(find(odd.description.root, "b").outline, undefined);
    assert.equal(odd.description.unsupported.filter((u) => u.property === "outline-color").length, 1);
  } finally { odd.unmount(); }
});
