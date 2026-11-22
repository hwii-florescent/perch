//! The cascade's value engine on the forms the app's compiled CSS uses.
import { test } from "node:test";
import assert from "node:assert/strict";
import { evalLength, expand, mediaMatches, parseColor, substitute, toHex } from "../css.mjs";

const desktop = { width: 1000, height: 800 };

test("media queries are evaluated for a desktop window", () => {
  assert.equal(mediaMatches("(min-width: 701px)", desktop), true);
  assert.equal(mediaMatches("not all and (min-width: 700px)", desktop), false);
  assert.equal(mediaMatches("(max-width: 700px)", desktop), false);
  assert.equal(mediaMatches("(width < 700px)", desktop), false);
  assert.equal(mediaMatches("(hover: hover)", desktop), true);
  assert.equal(mediaMatches("(hover: none)", desktop), false);
  assert.equal(mediaMatches("(prefers-reduced-motion: reduce)", desktop), false);
});

test("lengths: calc, min/max and Tailwind's infinite radius", () => {
  assert.deepEqual(evalLength("calc(.25rem * 2)", {}), { px: 8, pct: 0, num: 0, unitless: undefined });
  assert.equal(evalLength("calc(100% - 0.6rem)", {}).pct, 100);
  assert.equal(evalLength("max(4px, 1rem)", {}).px, 16);
  assert.equal(evalLength("calc(infinity * 1px)", {}).px, Infinity);
  assert.equal(evalLength("0.62rem", {}).px, 9.92);
});

test("colours keep the theme token through var() and a mix with transparent", () => {
  const theme = (name) => ({ accent: "#c8c8c8ff", teal: "#7fb8b8ff" })[name];
  const lookup = (name) => ({ "--accent": "perchtoken(accent)", "--teal": "perchtoken(teal)" })[name] ?? null;
  const mixed = parseColor(substitute("color-mix(in srgb, var(--accent) 15%, transparent)", lookup), theme);
  assert.deepEqual({ hex: toHex(mixed.rgba), token: mixed.token }, { hex: "#c8c8c826", token: "accent" });
  const fallback = parseColor(substitute("var(--missing, var(--teal))", lookup), theme);
  assert.deepEqual({ hex: toHex(fallback.rgba), token: fallback.token }, { hex: "#7fb8b8ff", token: "teal" });
});

test("font: inherit sets each font longhand to inherit; a full font value is kept", () => {
  assert.deepEqual(expand("font", "inherit").map(([p]) => p), ["font-family", "font-size", "font-weight", "font-style", "line-height"]);
  assert.ok(expand("font", "inherit").every(([, v]) => v === "inherit"));
  assert.deepEqual(expand("font", "12px serif"), [["font", "12px serif"]]);
});

test("rules are narrowed per tag and class list, not per id: a list of rows with unique ids shares one entry", async () => {
  const { StyleSheet } = await import("../css.mjs");
  const { HostElement } = await import("../dom.mjs");
  const sheet = new StyleSheet({ rules: [[".row", null, 0, [["color", "red"]]], ["#only", null, 0, [["color", "blue"]]], [":root", null, 0, [["color", "green"]]]] });
  const rows = Array.from({ length: 50 }, (_, i) => new HostElement("div", { className: "row", id: `row-${i}` }));
  const before = sheet.candidateCache.size;
  const sources = rows.map((row) => sheet.candidates(row).map((rule) => rule.source));
  assert.equal(sheet.candidateCache.size - before, 1);
  // The id rule is still a candidate (whether it matches is decided per element); `:root` is not, on a `div`.
  assert.ok(sources[0].some((s) => s.includes("#only")) && sources[0].includes("row"));
  assert.ok(!sources[0].some((s) => s.includes(":root")));
});

test("a state change restyles what lies below only when a rule may read that state on the element", async () => {
  const { StyleSheet } = await import("../css.mjs");
  const { HostElement, readStatesWith } = await import("../dom.mjs");
  const sheet = new StyleSheet({ rules: [
    [".list .row", null, 0, [["color", "red"]]],
    [".group:focus-within .mark", null, 0, [["color", "blue"]]],
    [".card:not(:hover) .tip", null, 0, [["opacity", "0"]]],
  ] });
  const el = (className) => new HostElement("div", { className });
  // An ancestor's class is read, not its focus: a list taking the focus leaves its rows' styles alone.
  assert.equal(sheet.readsStateAbove(el("list"), ["focus", "focus-visible", "focus-within"]), false);
  assert.equal(sheet.readsStateAbove(el("group"), ["focus-within"]), true);
  assert.equal(sheet.readsStateAbove(el("group"), ["hover"]), false);
  assert.equal(sheet.readsStateAbove(el("card"), ["hover"]), true, "inside :not() too");
  // A compound with no class may be any element.
  const loose = new StyleSheet({ rules: [["div:focus .x", null, 0, [["color", "red"]]]] });
  assert.equal(loose.readsStateAbove(el("list"), ["focus"]), true);
  // The element is styled again either way; what lies below it only when a rule reads the state.
  readStatesWith((element, states) => sheet.readsStateAbove(element, states));
  try {
    const list = el("list");
    const group = el("group");
    list.touchState(["focus-within"]);
    group.touchState(["focus-within"]);
    assert.deepEqual([list.version, list.attrStamp > 0, group.version, group.attrStamp > 0], [1, false, 1, true]);
  } finally {
    readStatesWith(null);
  }
});
