//! What the stock chat reads from the DOM the runtime gives it: `CSS.escape` (find reaches a hit's row by its id) and a
//! field's selection (the composer opens its slash and @file menus by the caret's place).
import { test } from "node:test";
import assert from "node:assert/strict";
import { cssEscape, HostElement } from "../dom.mjs";
import { loadSidebar } from "./support.mjs";

test("CSS.escape serializes an identifier as CSSOM does", () => {
  const cases = [["r1", "r1"], ["a b", "a\\ b"], ["1x", "\\31 x"], ["-", "\\-"], ["-1a", "-\\31 a"], ['x"y', 'x\\"y'], ["\0", "\uFFFD"], ["é_-", "é_-"], ["\x7f", "\\7f "]];
  for (const [input, want] of cases) assert.equal(cssEscape(input), want, JSON.stringify(input));
});

test("a field's caret is at the end of its text, and a full selection starts at 0", () => {
  const field = new HostElement("textarea", { value: "/re" }, null);
  assert.deepEqual([field.selectionStart, field.selectionEnd], [3, 3]);
  field.setSelectionRange(0, 3);
  assert.deepEqual([field.selectionStart, field.selectionEnd], [0, 3]);
});

test("a message's first and last blocks let out the margins a page gives them", async () => {
  const { edgeMargins } = await import("../markdown.mjs");
  assert.deepEqual(edgeMargins("Done.\n\n- a\n- b"), { top: 0, bottom: 0.5 });
  assert.deepEqual(edgeMargins("| a |\n| - |\n| b |\n\nNothing else."), { top: 0.46, bottom: 0 });
  assert.deepEqual(edgeMargins("> quoted"), { top: 0.4, bottom: 0.4 });
  assert.deepEqual(edgeMargins("## Title\n\nText\n\n---"), { top: 0.672, bottom: 0.75 });
  assert.deepEqual(edgeMargins("```\n- not a list\n```"), { top: 0, bottom: 0 });
});

test("coloured inline elements on a line that cannot wrap keep their colours", async () => {
  const { runtime } = await loadSidebar();
  const { createElement: h } = await import("react");
  const perch = { isMac: true, render() {}, error: (e) => { throw e; } };
  const Stat = () => h("span", { style: { flexShrink: 0 } }, h("span", { style: { color: "#00ff00" } }, "+3"), " ", h("span", { style: { color: "#ff0000" } }, "−2"));
  const handle = runtime.mount(perch, () => h("div", { style: { display: "flex" } }, h(Stat)), { container: { width: 300, height: 100 } });
  try {
    await new Promise((r) => setTimeout(r, 20));
    const colours = [];
    const walk = (node, colour) => {
      colour = node.style?.text_color ?? colour;
      if (node.kind === "text" && node.text.trim()) colours.push([node.text, colour]);
      for (const kid of node.children ?? []) walk(kid, colour);
    };
    walk(handle.description.root, null);
    assert.deepEqual(colours.map(([text]) => text), ["+3", "−2"]);
    assert.deepEqual(colours.map(([, colour]) => colour), ["#00ff00ff", "#ff0000ff"]);
  } finally { handle.unmount?.(); }
});
