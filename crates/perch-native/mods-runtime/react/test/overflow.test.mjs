//! A box that scrolls or clips along one axis clips the other too, as CSS computes it (`visible` becomes `auto`): its
//! automatic minimum size is then 0, so a horizontal tab strip in a fixed-height row shrinks to the row instead of
//! growing to its tallest child (the tab strip drew 46.5 px in a 44 px head).
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadSidebar } from "./support.mjs";

const settle = () => new Promise((r) => setTimeout(r, 20));
const find = (node, id) => (node?.meta?.attrs?.id === id ? node : (node?.children ?? []).map((c) => find(c, id)).find(Boolean));

test("overflow on one axis clips the other, except `clip` and a box that does not overflow", async () => {
  const { runtime } = await loadSidebar();
  const { createElement: h } = await import("react");
  const perch = { isMac: true, render() {}, error: (e) => { throw e; } };
  const handle = runtime.mount(perch, () => h("div", null,
    h("div", { id: "xauto", style: { overflowX: "auto" } }, "a"),
    h("div", { id: "xhidden", style: { overflowX: "hidden" } }, "b"),
    h("div", { id: "yscroll", style: { overflowY: "scroll" } }, "c"),
    h("div", { id: "xclip", style: { overflowX: "clip" } }, "d"),
    h("div", { id: "plain" }, "e"),
  ), { container: { width: 300, height: 200 } });
  try {
    await settle();
    const style = (id) => find(handle.description.root, id).style;
    assert.deepEqual([style("xauto").overflow_x, style("xauto").overflow_y], ["scroll", "hidden"]);
    assert.deepEqual([style("xhidden").overflow_x, style("xhidden").overflow_y], ["hidden", "hidden"]);
    assert.deepEqual([style("yscroll").overflow_x, style("yscroll").overflow_y], ["hidden", "scroll"]);
    assert.deepEqual([style("xclip").overflow_x, style("xclip").overflow_y], ["hidden", undefined]);
    assert.deepEqual([style("plain").overflow_x, style("plain").overflow_y], [undefined, undefined]);
  } finally { handle.unmount?.(); }
});
