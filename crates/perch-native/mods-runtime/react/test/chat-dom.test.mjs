//! What the stock chat reads from the DOM the runtime gives it: `CSS.escape` (find reaches a hit's row by its id) and a
//! field's selection (the composer opens its slash and @file menus by the caret's place).
import { test } from "node:test";
import assert from "node:assert/strict";
import { cssEscape, HostElement } from "../dom.mjs";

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

test("a message's last block leaves the bottom margin a page lets out of its Markdown", async () => {
  const { trailingMargin } = await import("../markdown.mjs");
  assert.equal(trailingMargin("Done.\n\n- a\n- b"), 0.5);
  assert.equal(trailingMargin("| a |\n| - |\n| b |"), 0.5);
  assert.equal(trailingMargin("> quoted"), 0.4);
  assert.equal(trailingMargin("Text\n\n---"), 0.75);
  assert.equal(trailingMargin("- a\n\nNothing else."), 0);
  assert.equal(trailingMargin("```\n- not a list\n```"), 0);
});
