//! A select's trigger (an inline flex box sized by its text, `max-w-[12rem]`): its label ends in an ellipsis when it is
//! longer than the box, as in a browser, and is sized by its text, not collapsed, when it is shorter.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadSidebar } from "./support.mjs";

const settle = () => new Promise((r) => setTimeout(r, 20));
const find = (node, pick) => (pick(node) ? node : (node?.children ?? []).map((child) => find(child, pick)).find(Boolean));

test("a select trigger's label is sized by its text and still clips with an ellipsis at the box's maximum", async () => {
  const { runtime } = await loadSidebar();
  const { createElement: h } = await import("react");
  const perch = { isMac: true, render() {}, error: (e) => { throw e; } };
  // The stock select's trigger: the label `min-w-0 flex-1 truncate`, the chevron `shrink-0`.
  const trigger = (label) => h("button", { type: "button", className: "inline-flex items-center justify-between gap-2 min-w-0 max-w-[12rem] rounded-ui bg-surface-1 px-[0.4rem] py-[0.3rem] text-fg" },
    h("span", { className: "min-w-0 flex-1 truncate" }, label), h("span", { className: "shrink-0" }, "v"));
  const handle = runtime.mount(perch, () => trigger("A session title that is much longer than twelve rems"), { container: { width: 400, height: 100 } });
  try {
    await settle();
    const label = find(handle.description.root, (node) => node?.kind === "div" && node.style?.text_ellipsis);
    assert.ok(label, "the label is a box that asks for an ellipsis");
    assert.equal(label.style.overflow_x, "hidden", "it clips");
    assert.equal(label.style.min_w, 0, "it may shrink below its text");
    assert.equal(label.style.flex_grow, undefined, "it takes no share of room: the box is as wide as its text");
    assert.equal(label.style.flex_basis, undefined, "its basis is its text, not 0, which would collapse the box");
  } finally { handle.unmount?.(); }
});
