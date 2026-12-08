//! The cascade: the computed style of a host element from the app's own compiled stylesheet (`css-table.json`,
//! written at build time from Vite + Tailwind's output by `build.mjs`), WebKit's user-agent defaults for the tags a
//! stock screen uses, the element's inline `style`, and the theme tokens the `perch` host gives (set on the root as
//! `themes.ts` `applyTheme` sets them on `<html>`, so `var(--accent)` resolves as on the web).
//!
//! It is a CSS engine for exactly what the app's stylesheet needs: selectors through `selector.mjs`, layers, the
//! viewport media queries (evaluated against `perch.viewport()`, so `min-[701px]:` is the desktop variant), custom
//! properties with `var()` fallbacks and `@property` initial values, `calc()`/`min()`/`max()`, the shorthands the
//! utilities write, `color-mix()` and inheritance. A colour keeps the theme token it came from (`token`), as the web
//! reference's provenance does. Nothing here knows GPUI; `translate.mjs` turns a computed style into engine styles.
import { parseComplex, splitList, specificity, matchesComplex, SelectorError, unescapeIdent } from "./selector.mjs";

/** The 18 theme tokens the parity reference names (`themes.ts` `TOKEN_CSS_VARS` and the two derived ones). */
export const THEME_TOKENS = ["accent", "panel-bg", "surface-0", "surface-1", "surface-dim", "overlay-0", "overlay-1", "text", "subtext-0", "mauve", "green", "yellow", "red", "blue", "teal", "peach", "backdrop", "card-bg"];
const ROOT_FONT_SIZE = 16;
const INTERACTION = new Set(["hover", "focus", "focus-visible", "focus-within", "active"]);

/** WebKit's user-agent stylesheet for the tags a stock screen draws (`Source/WebCore/css/html.css`), trimmed to
 * them. `button` padding is WebKit's `2px 6px 3px` (the reference's host switcher shows it: chip at y 2, 5 px of
 * height around it). A control that sets no font size of its own is 11 px in the system face, as the reference
 * measures a field or a button (WebKit's small control). */
const UA_RULES = [
  ["html", { display: "block", "font-size": "16px", "font-family": "Times", color: "#000000", "line-height": "normal" }],
  ["body", { display: "block", margin: "8px" }],
  ["div, section, aside, p, nav, header, footer, main, ul, ol, li, form, label[hidden]", { display: "block" }],
  ["datalist, template, script, style, head, title", { display: "none" }],
  // WebKit's `<details>`: a block, its summary a list item that starts with a disclosure marker (`describe.mjs`).
  ["details", { display: "block" }],
  ["summary", { display: "list-item" }],
  ["p", { "margin-top": "1em", "margin-bottom": "1em" }],
  ["strong, b", { "font-weight": "bold" }],
  ["em, i", { "font-style": "italic" }],
  ["kbd, code, samp, pre", { "font-family": "monospace" }],
  ["button, input, select, textarea", {
    display: "inline-block", "font-family": "system-ui", "font-size": "11px", "font-weight": "400", "font-style": "normal",
    "line-height": "normal", "letter-spacing": "normal", "text-transform": "none", "text-indent": "0", "text-align": "start", margin: "0",
  }],
  ["button", {
    padding: "2px 6px 3px 6px", "border-width": "2px", "border-style": "outset", "border-color": "buttonborder", "background-color": "buttonface",
    color: "buttontext", "text-align": "center", cursor: "default", "box-sizing": "border-box",
  }],
  ["input", { padding: "1px 2px", "border-width": "2px", "border-style": "inset", "border-color": "buttonborder", "background-color": "field", color: "fieldtext" }],
  // A check box or radio button is WebKit's 12 px control with its margins (the reference's memory switch: 12 x 12,
  // 2 px from the label's edge, its row 18 px high).
  ['input[type="checkbox"], input[type="radio"]', { width: "12px", height: "12px", margin: "3px 2px", padding: "0", "border-width": "0", "box-sizing": "border-box", "border-radius": "3px" }],
  // A ticked one is the app's accent with a mark (`describe.mjs`), as the web's `accent-color: var(--accent)` draws it (the plain box
  // gave no sign it was ticked). A radio button is round.
  ['input[type="checkbox"]:checked, input[type="radio"]:checked', { "background-color": "var(--accent)", color: "var(--panel-bg)" }],
  ['input[type="radio"]', { "border-radius": "6px" }],
  // WebKit rings a focused check box or radio button with its system focus ring, which the web's own ring rule
  // (`base.css`) leaves alone. This is an approximation of it: the same 2px accent ring, just outside the box.
  ['input[type="checkbox"]:focus-visible, input[type="radio"]:focus-visible', { outline: "2px solid var(--accent)", "outline-offset": "1px" }],
  ["svg", { overflow: "hidden" }],
  ["[hidden]", { display: "none" }],
];
/** System colours as WebKit resolves them for `color-scheme: dark` (base.css sets it on `:root`). */
const SYSTEM_COLORS = {
  buttontext: [255, 255, 255, 1], buttonface: [107, 107, 107, 1], buttonborder: [107, 107, 107, 1], field: [59, 59, 59, 1], fieldtext: [255, 255, 255, 1],
  canvastext: [255, 255, 255, 1], canvas: [30, 30, 30, 1], black: [0, 0, 0, 1], white: [255, 255, 255, 1], red: [255, 0, 0, 1], transparent: [0, 0, 0, 0],
};

/** Properties that inherit (the ones a stock screen sets). */
export const INHERITED = new Set([
  "color", "font-family", "font-size", "font-weight", "font-style", "line-height", "letter-spacing", "word-spacing", "text-transform", "text-align",
  "text-indent", "white-space", "visibility", "cursor", "font-variant-numeric", "overflow-wrap", "word-break", "pointer-events", "-webkit-touch-callout",
  "user-select", "-webkit-user-select", "color-scheme", "-webkit-tap-highlight-color", "accent-color",
]);
/** Initial values of the non-inherited properties the translator reads. */
export const INITIAL = {
  display: "inline", position: "static", top: "auto", right: "auto", bottom: "auto", left: "auto", "z-index": "auto",
  "flex-direction": "row", "flex-wrap": "nowrap", "align-items": "normal", "align-self": "auto", "justify-content": "normal", "justify-items": "legacy",
  "align-content": "normal", "flex-grow": "0", "flex-shrink": "1", "flex-basis": "auto", "row-gap": "normal", "column-gap": "normal",
  width: "auto", height: "auto", "min-width": "auto", "min-height": "auto", "max-width": "none", "max-height": "none",
  "margin-top": "0", "margin-right": "0", "margin-bottom": "0", "margin-left": "0",
  "padding-top": "0", "padding-right": "0", "padding-bottom": "0", "padding-left": "0",
  "border-top-width": "medium", "border-right-width": "medium", "border-bottom-width": "medium", "border-left-width": "medium",
  "border-top-style": "none", "border-right-style": "none", "border-bottom-style": "none", "border-left-style": "none",
  "border-top-color": "currentcolor", "border-right-color": "currentcolor", "border-bottom-color": "currentcolor", "border-left-color": "currentcolor",
  "border-top-left-radius": "0", "border-top-right-radius": "0", "border-bottom-right-radius": "0", "border-bottom-left-radius": "0",
  "background-color": "transparent", "background-image": "none", opacity: "1", "overflow-x": "visible", "overflow-y": "visible", "text-overflow": "clip",
  "box-shadow": "none", "outline-style": "none", "outline-width": "medium", "outline-color": "currentcolor", "outline-offset": "0",
  "transition-property": "all", "transition-duration": "0s", "box-sizing": "content-box", "text-decoration-line": "none",
  "-webkit-line-clamp": "none", "-webkit-box-orient": "horizontal", "container-type": "normal",
};
const INHERITED_INITIAL = {
  color: "canvastext", "font-family": "Times", "font-size": "16px", "font-weight": "400", "font-style": "normal", "line-height": "normal",
  "letter-spacing": "normal", "word-spacing": "normal", "text-transform": "none", "text-align": "start", "text-indent": "0", "white-space": "normal",
  visibility: "visible", cursor: "auto", "font-variant-numeric": "normal", "overflow-wrap": "normal", "word-break": "normal", "pointer-events": "auto",
  "-webkit-touch-callout": "default", "user-select": "auto", "-webkit-user-select": "auto", "color-scheme": "normal", "-webkit-tap-highlight-color": "transparent",
  "accent-color": "auto",
};
/** The order properties are computed in: font-size first (em, line-height), then color (currentcolor). */
const ORDER = ["font-size", "color", ...new Set([...Object.keys(INITIAL), ...Object.keys(INHERITED_INITIAL)].filter((p) => p !== "font-size" && p !== "color"))];
const ORDER_SET = new Set(ORDER);

// --------------------------------------------------------------------------------------------------------------
// Values.

/** Splits `text` at top-level occurrences of `sep` (whitespace when `sep` is " "). */
export function splitTop(text, sep = " ") {
  const parts = [];
  let depth = 0, current = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "(") depth++;
    else if (c === ")") depth--;
    const split = depth === 0 && (sep === " " ? /\s/.test(c) : c === sep);
    if (split) { if (current.trim() || sep !== " ") parts.push(current.trim()); current = ""; continue; }
    current += c;
  }
  if (current.trim() || (sep !== " " && parts.length)) parts.push(current.trim());
  return parts;
}

/** `var()` substituted from `lookup(name)` (null: not defined); null when a reference without fallback is missing. */
export function substitute(text, lookup, depth = 0) {
  if (depth > 32) return null;
  let out = "";
  let at = 0;
  for (;;) {
    const start = text.indexOf("var(", at);
    if (start < 0) { out += text.slice(at); return out; }
    out += text.slice(at, start);
    let depthParen = 1, end = start + 4;
    for (; end < text.length && depthParen; end++) {
      if (text[end] === "(") depthParen++;
      else if (text[end] === ")") depthParen--;
    }
    const inner = text.slice(start + 4, end - 1);
    const comma = splitTop(inner, ",");
    const name = comma[0].trim();
    const fallback = comma.length > 1 ? inner.slice(inner.indexOf(",") + 1).trim() : null;
    let value = lookup(name);
    if (value === null || value === undefined || value === "initial") value = fallback;
    if (value === null || value === undefined) return null;
    const resolved = substitute(value, lookup, depth + 1);
    if (resolved === null) return null;
    out += resolved;
    at = end;
  }
}

// ---- lengths: a tiny calc() evaluator over { px, pct } terms --------------------------------------------------

function tokenizeExpr(text) {
  const tokens = [];
  const re = /\s*(?:(-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(%|[a-z]+)?|([a-z-]+)\(|(infinity)|([()+*/,])|(-)(?=\s))/giy;
  let m;
  let at = 0;
  while (at < text.length) {
    re.lastIndex = at;
    m = re.exec(text);
    if (!m || m.index !== at) {
      if (/^\s+$/.test(text.slice(at))) break;
      return null;
    }
    at = re.lastIndex;
    if (m[1] !== undefined) tokens.push({ num: parseFloat(m[1]), unit: (m[2] ?? "").toLowerCase() });
    else if (m[3]) tokens.push({ fn: m[3].toLowerCase() });
    else if (m[4]) tokens.push({ num: Infinity, unit: "" });
    else tokens.push({ op: m[5] ?? m[6] });
  }
  return tokens;
}

/** Evaluates a length expression: `{ px, pct, num }` (a percentage stays apart), or null. */
export function evalLength(text, ctx) {
  // A window on a desktop has no safe area: `env(safe-area-inset-*)` is 0 there.
  const tokens = tokenizeExpr(text.trim().replace(/env\(\s*safe-area-inset-(?:top|right|bottom|left)\s*(?:,[^()]*)?\)/gi, "0px"));
  if (!tokens) return null;
  let i = 0;
  const unitValue = ({ num, unit }) => {
    switch (unit) {
      case "": return { px: 0, pct: 0, num, unitless: true };
      case "px": return { px: num, pct: 0, num: 0 };
      case "rem": return { px: num * ROOT_FONT_SIZE, pct: 0, num: 0 };
      case "em": return { px: num * (ctx.fontSize ?? ROOT_FONT_SIZE), pct: 0, num: 0 };
      case "%": return { px: 0, pct: num, num: 0 };
      case "vh": case "dvh": case "svh": case "lvh": return { px: (num / 100) * (ctx.viewport?.height ?? 800), pct: 0, num: 0 };
      case "vw": case "dvw": case "svw": case "lvw": return { px: (num / 100) * (ctx.viewport?.width ?? 1000), pct: 0, num: 0 };
      case "pt": return { px: num * (4 / 3), pct: 0, num: 0 };
      default: return null;
    }
  };
  const add = (a, b, sign) => (a && b ? { px: a.px + sign * b.px, pct: a.pct + sign * b.pct, num: a.num + sign * b.num, unitless: a.unitless && b.unitless } : null);
  const scale = (a, k) => (a ? { px: a.px * k, pct: a.pct * k, num: a.num * k, unitless: a.unitless } : null);
  const isNumber = (a) => a && a.unitless;
  function primary() {
    const t = tokens[i++];
    if (!t) return null;
    if (t.num !== undefined) return unitValue(t);
    if (t.op === "(") { const v = sum(); if (tokens[i]?.op !== ")") return null; i++; return v; }
    if (t.op === "-" || t.op === "+") { const v = primary(); return t.op === "-" ? scale(v, -1) : v; }
    if (t.fn) {
      const args = [];
      for (;;) {
        args.push(sum());
        const next = tokens[i++];
        if (!next) return null;
        if (next.op === ")") break;
        if (next.op !== ",") return null;
      }
      if (args.some((a) => !a)) return null;
      if (t.fn === "calc") return args[0];
      const comparable = args.every((a) => !a.pct) || args.every((a) => !a.px && !a.num);
      if (!comparable) return null;
      const key = (a) => a.px + a.pct + a.num;
      if (t.fn === "min") return args.reduce((a, b) => (key(b) < key(a) ? b : a));
      if (t.fn === "max") return args.reduce((a, b) => (key(b) > key(a) ? b : a));
      if (t.fn === "clamp" && args.length === 3) return key(args[1]) < key(args[0]) ? args[0] : key(args[1]) > key(args[2]) ? args[2] : args[1];
      return null;
    }
    return null;
  }
  function product() {
    let v = primary();
    while (tokens[i] && (tokens[i].op === "*" || tokens[i].op === "/")) {
      const op = tokens[i++].op;
      const r = primary();
      if (!v || !r) return null;
      if (op === "*") v = isNumber(r) ? scale(v, r.num) : isNumber(v) ? scale(r, v.num) : null;
      else v = isNumber(r) && r.num !== 0 ? scale(v, 1 / r.num) : null;
    }
    return v;
  }
  function sum() {
    let v = product();
    while (tokens[i] && (tokens[i].op === "+" || tokens[i].op === "-")) {
      const op = tokens[i++].op;
      v = add(v, product(), op === "-" ? -1 : 1);
    }
    return v;
  }
  const v = sum();
  if (i !== tokens.length || !v) return null;
  return v;
}

/** A length as the translator reads it: `{ px }`, `{ pct }`, a keyword, or `{ expr }` when it cannot be reduced to
 * one of those (a percentage plus pixels, `fit-content`, ...). */
export function parseLength(text, ctx) {
  const t = text.trim().toLowerCase();
  if (/^(auto|none|normal|fit-content|max-content|min-content|medium|thin|thick)$/.test(t)) {
    if (t === "thin") return { px: 1 };
    if (t === "medium") return { px: 3 };
    if (t === "thick") return { px: 5 };
    return t;
  }
  const v = evalLength(t, ctx);
  if (!v) return { expr: text.trim() };
  if (v.unitless) return v.num === 0 ? { px: 0 } : { expr: text.trim() };
  if (v.pct && (v.px || v.num)) return { expr: text.trim() };
  if (v.pct) return { pct: v.pct };
  return { px: clampPx(v.px) };
}
const clampPx = (px) => (Number.isFinite(px) ? px : px > 0 ? 3.4e38 : -3.4e38);

// ---- colours ----------------------------------------------------------------------------------------------------

const hex2 = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
/** `#rrggbbaa`, lower case, alpha as `round(a * 255)` (the reference's serialisation). */
export const toHex = ([r, g, b, a]) => `#${hex2(r)}${hex2(g)}${hex2(b)}${hex2(a * 255)}`;

function parseHex(hex) {
  const h = hex.slice(1);
  const full = h.length <= 4 ? h.split("").map((c) => c + c).join("") : h;
  if (!/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(full)) return null;
  const n = (i) => parseInt(full.slice(i, i + 2), 16);
  return [n(0), n(2), n(4), full.length === 8 ? n(6) / 255 : 1];
}

/** A colour: `{ rgba: [r, g, b, a], token }` (`token`: the theme token it came from, or null), `"currentcolor"`, or
 * null when unreadable. `theme(name)` is a token's hex. */
export function parseColor(text, theme) {
  const t = text.trim().toLowerCase();
  if (t === "currentcolor") return "currentcolor";
  const token = /^perchtoken\(([a-z0-9-]+)\)$/.exec(t);
  if (token) {
    const hex = theme(token[1]);
    const rgba = hex && parseHex(hex);
    return rgba ? { rgba, token: token[1] } : null;
  }
  if (t.startsWith("#")) { const rgba = parseHex(t); return rgba ? { rgba, token: null } : null; }
  if (SYSTEM_COLORS[t]) return { rgba: [...SYSTEM_COLORS[t]], token: null };
  const fn = /^(rgba?|color-mix)\((.*)\)$/s.exec(t);
  if (!fn) return null;
  if (fn[1] === "color-mix") {
    const parts = splitTop(fn[2], ",");
    if (parts.length !== 3 || !/^in\s+(srgb|srgb-linear|oklab|lab|oklch|lch|hsl|xyz)/.test(parts[0])) return null;
    const read = (part) => {
      const pieces = splitTop(part);
      const pctAt = pieces.findIndex((p) => /%$/.test(p));
      const pct = pctAt >= 0 ? parseFloat(pieces[pctAt]) / 100 : null;
      const color = parseColor(pieces.filter((_, k) => k !== pctAt).join(" "), theme);
      return { color, pct };
    };
    const a = read(parts[1]), b = read(parts[2]);
    if (!a.color || !b.color || a.color === "currentcolor" || b.color === "currentcolor") return null;
    let p1 = a.pct, p2 = b.pct;
    if (p1 === null && p2 === null) { p1 = 0.5; p2 = 0.5; } else if (p1 === null) p1 = 1 - p2; else if (p2 === null) p2 = 1 - p1;
    const sum = p1 + p2;
    const scaleAlpha = sum < 1 ? sum : 1;
    p1 /= sum; p2 /= sum;
    const [r1, g1, b1, a1] = a.color.rgba, [r2, g2, b2, a2] = b.color.rgba;
    const alpha = a1 * p1 + a2 * p2;
    // Premultiplied interpolation: mixing with transparent keeps the other colour's channels.
    const ch = (c1, c2) => (alpha === 0 ? 0 : (c1 * a1 * p1 + c2 * a2 * p2) / alpha);
    const rgba = [ch(r1, r2), ch(g1, g2), ch(b1, b2), alpha * scaleAlpha];
    const tokenOf = a2 === 0 ? a.color.token : a1 === 0 ? b.color.token : null;
    return { rgba, token: tokenOf };
  }
  const args = fn[2].includes(",") ? splitTop(fn[2], ",") : splitTop(fn[2].replace("/", " / ")).filter((p) => p !== "/");
  if (args.length < 3) return null;
  const channel = (v) => (v.endsWith("%") ? (parseFloat(v) / 100) * 255 : parseFloat(v));
  const alpha = args[3] === undefined ? 1 : args[3].endsWith("%") ? parseFloat(args[3]) / 100 : parseFloat(args[3]);
  const rgba = [channel(args[0]), channel(args[1]), channel(args[2]), alpha];
  return rgba.some((n) => Number.isNaN(n)) ? null : { rgba, token: null };
}

// ---- shorthands ----------------------------------------------------------------------------------------------------

const SIDES = ["top", "right", "bottom", "left"];
const CORNERS = ["top-left", "top-right", "bottom-right", "bottom-left"];
const four = (parts) => [parts[0], parts[1] ?? parts[0], parts[2] ?? parts[0], parts[3] ?? parts[1] ?? parts[0]];
const BORDER_STYLES = new Set(["none", "hidden", "solid", "dashed", "dotted", "double", "groove", "ridge", "inset", "outset"]);

/** The longhands a declaration sets, as `[property, value]` pairs; a property this engine does not expand is kept. */
export function expand(prop, value) {
  const v = value.trim();
  const parts = () => splitTop(v);
  switch (prop) {
    case "padding": case "margin": { const p = four(parts()); return SIDES.map((s, k) => [`${prop}-${s}`, p[k]]); }
    case "padding-inline": case "margin-inline": { const p = parts(); const base = prop.split("-")[0]; return [[`${base}-left`, p[0]], [`${base}-right`, p[1] ?? p[0]]]; }
    case "padding-block": case "margin-block": { const p = parts(); const base = prop.split("-")[0]; return [[`${base}-top`, p[0]], [`${base}-bottom`, p[1] ?? p[0]]]; }
    case "padding-inline-start": case "margin-inline-start": return [[`${prop.split("-")[0]}-left`, v]];
    case "padding-inline-end": case "margin-inline-end": return [[`${prop.split("-")[0]}-right`, v]];
    case "padding-block-start": case "margin-block-start": return [[`${prop.split("-")[0]}-top`, v]];
    case "padding-block-end": case "margin-block-end": return [[`${prop.split("-")[0]}-bottom`, v]];
    case "inset": { const p = four(parts()); return SIDES.map((s, k) => [s, p[k]]); }
    case "inset-inline": { const p = parts(); return [["left", p[0]], ["right", p[1] ?? p[0]]]; }
    case "inset-block": { const p = parts(); return [["top", p[0]], ["bottom", p[1] ?? p[0]]]; }
    case "inset-inline-start": return [["left", v]];
    case "inset-inline-end": return [["right", v]];
    case "border-width": case "border-style": case "border-color": {
      const kind = prop.split("-")[1];
      const p = four(parts());
      return SIDES.map((s, k) => [`border-${s}-${kind}`, p[k]]);
    }
    case "border": case "border-top": case "border-right": case "border-bottom": case "border-left":
    case "border-inline": case "border-block": case "border-inline-start": case "border-inline-end": {
      const sides = prop === "border" ? SIDES : prop === "border-inline" ? ["left", "right"] : prop === "border-block" ? ["top", "bottom"]
        : prop === "border-inline-start" ? ["left"] : prop === "border-inline-end" ? ["right"] : [prop.slice(7)];
      let width = "medium", style = "none", color = "currentcolor";
      if (v !== "none" && v !== "0") {
        for (const p of parts()) {
          if (BORDER_STYLES.has(p)) style = p;
          else if (/^(thin|medium|thick|-?[\d.]|calc\()/.test(p)) width = p;
          else color = p;
        }
      } else if (v === "0") width = "0";
      return sides.flatMap((s) => [[`border-${s}-width`, width], [`border-${s}-style`, style], [`border-${s}-color`, color]]);
    }
    case "border-inline-width": { const p = parts(); return [["border-left-width", p[0]], ["border-right-width", p[1] ?? p[0]]]; }
    case "border-block-width": { const p = parts(); return [["border-top-width", p[0]], ["border-bottom-width", p[1] ?? p[0]]]; }
    case "border-inline-style": { const p = parts(); return [["border-left-style", p[0]], ["border-right-style", p[1] ?? p[0]]]; }
    case "border-inline-color": { const p = parts(); return [["border-left-color", p[0]], ["border-right-color", p[1] ?? p[0]]]; }
    case "border-radius": { const p = four(splitTop(v.split("/")[0])); return CORNERS.map((c, k) => [`border-${c}-radius`, p[k]]); }
    case "border-start-start-radius": return [["border-top-left-radius", v]];
    case "border-start-end-radius": return [["border-top-right-radius", v]];
    case "border-end-start-radius": return [["border-bottom-left-radius", v]];
    case "border-end-end-radius": return [["border-bottom-right-radius", v]];
    case "background": {
      if (v === "none") return [["background-color", "transparent"], ["background-image", "none"]];
      const color = parseColor(v, () => "#000000");
      return color ? [["background-color", v], ["background-image", "none"]] : [["background-color", "transparent"], ["background-image", v]];
    }
    // ponytail: only the CSS-wide keywords (`[font:inherit]` on a button); a full `font` value is kept unexpanded.
    case "font": {
      if (!/^(inherit|initial|unset|revert|revert-layer)$/.test(v)) return [[prop, v]];
      return ["font-family", "font-size", "font-weight", "font-style", "line-height"].map((p) => [p, v]);
    }
    case "overflow": { const p = parts(); return [["overflow-x", p[0]], ["overflow-y", p[1] ?? p[0]]]; }
    case "gap": { const p = parts(); return [["row-gap", p[0]], ["column-gap", p[1] ?? p[0]]]; }
    case "grid-gap": return expand("gap", v);
    case "place-items": { const p = parts(); return [["align-items", p[0]], ["justify-items", p[1] ?? p[0]]]; }
    case "place-self": { const p = parts(); return [["align-self", p[0]], ["justify-self", p[1] ?? p[0]]]; }
    case "place-content": { const p = parts(); return [["align-content", p[0]], ["justify-content", p[1] ?? p[0]]]; }
    case "flex": {
      if (v === "none") return [["flex-grow", "0"], ["flex-shrink", "0"], ["flex-basis", "auto"]];
      if (v === "auto") return [["flex-grow", "1"], ["flex-shrink", "1"], ["flex-basis", "auto"]];
      if (v === "initial") return [["flex-grow", "0"], ["flex-shrink", "1"], ["flex-basis", "auto"]];
      const p = parts();
      const nums = p.filter((x) => /^[\d.]+$/.test(x));
      const basis = p.find((x) => !/^[\d.]+$/.test(x));
      return [["flex-grow", nums[0] ?? "1"], ["flex-shrink", nums[1] ?? "1"], ["flex-basis", basis ?? (nums.length ? "0%" : "auto")]];
    }
    case "flex-flow": {
      const out = [];
      for (const p of parts()) out.push(/wrap/.test(p) ? ["flex-wrap", p] : ["flex-direction", p]);
      return out;
    }
    case "outline": {
      if (v === "none" || v === "0") return [["outline-style", "none"], ["outline-width", "medium"], ["outline-color", "currentcolor"]];
      let width = "medium", style = "none", color = "currentcolor";
      for (const p of parts()) {
        if (BORDER_STYLES.has(p) || p === "auto") style = p;
        else if (/^(thin|medium|thick|-?[\d.]|calc\()/.test(p)) width = p;
        else color = p;
      }
      return [["outline-width", width], ["outline-style", style], ["outline-color", color]];
    }
    case "transition": {
      if (v === "none") return [["transition-property", "none"], ["transition-duration", "0s"]];
      const items = splitTop(v, ",");
      const props = items.map((item) => splitTop(item).find((p) => !/^[\d.]+m?s$/.test(p) && !/^(ease|linear|step|cubic)/.test(p)) ?? "all");
      const durations = items.map((item) => splitTop(item).find((p) => /^[\d.]+m?s$/.test(p)) ?? "0s");
      return [["transition-property", props.join(", ")], ["transition-duration", durations.join(", ")]];
    }
    case "text-decoration": return [["text-decoration-line", parts()[0] ?? "none"]];
    case "-webkit-user-select": return [["user-select", v]];
    case "word-wrap": return [["overflow-wrap", v]];
    default: return [[prop, v]];
  }
}

// --------------------------------------------------------------------------------------------------------------
// Media and the stylesheet.

/** Whether a media query list holds for `viewport` (a desktop pointer: `hover: hover`, `pointer: fine`, screen). */
export function mediaMatches(query, viewport) {
  if (!query) return true;
  return splitTop(query, ",").some((one) => {
    let text = one.trim().toLowerCase();
    let negate = false;
    if (text.startsWith("not ")) { negate = true; text = text.slice(4); }
    if (text.startsWith("only ")) text = text.slice(5);
    const result = text.split(/\s+and\s+/).every((part) => {
      part = part.trim();
      if (part === "all" || part === "screen") return true;
      if (part === "print") return false;
      const m = /^\((.+)\)$/.exec(part);
      if (!m) return false;
      const inner = m[1].trim();
      const feature = /^([a-z-]+)\s*:\s*(.+)$/.exec(inner);
      if (feature) {
        const [, name, raw] = feature;
        const px = (x) => { const l = parseLength(x, { viewport }); return typeof l === "object" && "px" in l ? l.px : NaN; };
        switch (name) {
          case "min-width": return viewport.width >= px(raw);
          case "max-width": return viewport.width <= px(raw);
          case "min-height": return viewport.height >= px(raw);
          case "max-height": return viewport.height <= px(raw);
          case "hover": case "any-hover": return raw.trim() === "hover";
          case "pointer": case "any-pointer": return raw.trim() === "fine";
          case "prefers-reduced-motion": return raw.trim() === "no-preference";
          case "prefers-color-scheme": return raw.trim() === (viewport.dark === false ? "light" : "dark");
          default: return false;
        }
      }
      const range = /^(width|height)\s*(>=|<=|>|<|=)\s*(.+)$/.exec(inner);
      if (range) {
        const size = range[1] === "width" ? viewport.width : viewport.height;
        const limit = parseLength(range[3], { viewport });
        const n = typeof limit === "object" && "px" in limit ? limit.px : NaN;
        switch (range[2]) {
          case ">=": return size >= n;
          case "<=": return size <= n;
          case ">": return size > n;
          case "<": return size < n;
          default: return size === n;
        }
      }
      return false;
    });
    return negate ? !result : result;
  });
}

/** The class a selector's subject names first, for the unsupported list (`hover:bg-surface-1`), or the selector. */
function sourceName(selectorText, steps) {
  const subject = steps[steps.length - 1].compound;
  return compoundClasses(subject)[0] ?? selectorText;
}

/** Interaction pseudo-classes a complex selector uses, on its subject and on an ancestor. */
/** Whether the state assumed on the element (`Cascade.matching`'s `assume`) can change whether `steps` match it: an
 * interaction pseudo-class on its subject compound, at any depth (`:not(:hover)` too). */
function readsAssumed(steps) {
  const inPseudos = (pseudos) => pseudos.some((p) => INTERACTION.has(p.name) || (p.list ?? []).some((inner) => inner.some(({ compound }) => inPseudos(compound.pseudos))));
  return inPseudos(steps[steps.length - 1].compound.pseudos);
}

function statesOf(steps) {
  const subject = new Set(), ancestor = new Set();
  const visit = (list, isSubjectCompound) => {
    list.forEach(({ compound }, k) => {
      const subjectHere = isSubjectCompound && k === list.length - 1;
      for (const pseudo of compound.pseudos) {
        if (INTERACTION.has(pseudo.name)) (subjectHere ? subject : ancestor).add(pseudo.name);
        if (pseudo.list && pseudo.name !== "not") for (const inner of pseudo.list) visit(inner, subjectHere);
      }
    });
  };
  visit(steps, true);
  return { subject, ancestor };
}

/** A compound's classes, with those of a one-compound `:is()`/`:where()` inside it (`:where(.group\/ph):hover`). */
function compoundClasses(compound) {
  const out = [...compound.classes];
  for (const pseudo of compound.pseudos) {
    if (pseudo.name !== "is" && pseudo.name !== "where") continue;
    for (const inner of pseudo.list) if (inner.length === 1) out.push(...compoundClasses(inner[0].compound));
  }
  return out;
}

/** `state:class` for every compound that carries an ancestor interaction state (`.group\/row:hover *` gives
 * `hover:group/row`). */
function ancestorStateClasses(steps, out) {
  const visit = (list, isSubjectCompound) => {
    list.forEach(({ compound }, k) => {
      const subjectHere = isSubjectCompound && k === list.length - 1;
      const own = compound.pseudos.filter((p) => INTERACTION.has(p.name)).map((p) => p.name);
      if (!subjectHere) for (const state of own) for (const cls of compoundClasses(compound)) out.add(`${state}:${cls}`);
      for (const pseudo of compound.pseudos) if (pseudo.list && pseudo.name !== "not") for (const inner of pseudo.list) visit(inner, subjectHere);
    });
  };
  visit(steps, true);
}

/** `state:class` for every compound other than the subject that reads an interaction state (inside `:not()` too), and
 * `state:*` for one that carries no class: an element whose state changes restyles its descendants only when one of
 * these may be it (`StyleSheet.readsStateAbove`). Such a compound is an ancestor: sibling combinators are not read. */
function stateReadsAbove(steps, out) {
  const states = (compound, into = new Set()) => {
    for (const p of compound.pseudos) {
      if (INTERACTION.has(p.name)) into.add(p.name);
      for (const inner of p.list ?? []) for (const step of inner) states(step.compound, into);
    }
    return into;
  };
  const visit = (list, isSubjectList) => {
    list.forEach(({ compound }, k) => {
      if (isSubjectList && k === list.length - 1) {
        for (const p of compound.pseudos) for (const inner of p.list ?? []) visit(inner, true);
        return;
      }
      const classes = compoundClasses(compound);
      for (const state of states(compound)) for (const cls of classes.length ? classes : ["*"]) out.add(`${state}:${cls}`);
    });
  };
  visit(steps, true);
}

/**
 * The compiled stylesheet, ready to match. `table` is what `build.mjs` writes: `rules` as `[selector, media, layer,
 * decls]` (`media`: the media query lists the rule sits in, all of which must hold, or null; `layer`: the cascade
 * layer's rank, higher wins, unlayered rules above every layer; `decls`: `[property, value, important]`),
 * `properties` (`@property` initial values) and `layers` (names, for diagnostics). A selector list is matched one
 * complex selector at a time, so one this engine cannot read (`::before`, `:host`) costs only itself (`skipped`).
 */
export class StyleSheet {
  constructor(table) {
    this.properties = table.properties ?? {};
    this.rules = [];
    this.skipped = 0;
    this.index = new Map();
    /** `state:class` pairs whose element's interaction state a descendant's rule reads (`hover:group/row`). */
    this.trackedStates = new Set();
    /** `state:class` (or `state:*`) pairs some rule may read on an element other than its subject (`stateReadsAbove`). */
    this.stateReads = new Set();
    this.dependsCache = new Map();
    this.candidateCache = new Map();
    /** Every attribute name a selector reads, on any element (`describe.mjs` keys a shared part on their values). */
    this.selectorAttrs = new Set();
    /** The attribute names a rule's subject compound needs (`StyleSheet.depends`). */
    this.subjectAttrs = new Set();
    const add = (entry, steps) => {
      const subject = steps[steps.length - 1].compound;
      for (const attr of subject.attrs) this.subjectAttrs.add(attr.name);
      const key = subject.classes.length ? `.${subject.classes[0]}` : subject.tag && subject.tag !== "*" ? subject.tag : "*";
      if (!this.index.has(key)) this.index.set(key, []);
      this.index.get(key).push(entry);
    };
    let order = 0;
    const ingest = (rules, origin) => {
      for (const [selectorText, media, layer, decls] of rules) {
        for (const part of splitList(selectorText)) {
          let steps;
          try { steps = parseComplex(part); } catch (error) {
            if (error instanceof SelectorError) { this.skipped++; continue; }
            throw error;
          }
          const states = statesOf(steps);
          collectAttrs(steps, this.selectorAttrs);
          ancestorStateClasses(steps, this.trackedStates);
          stateReadsAbove(steps, this.stateReads);
          const pseudo = steps[steps.length - 1].compound.pseudoElement;
          const entry = { steps, media, layer, origin, order: order++, specificity: specificity(steps), decls, states, pseudo, own: ownOnly(steps), assumed: readsAssumed(steps), above: classesAbove(steps), source: origin === 0 ? `ua:${steps[steps.length - 1].compound.tag ?? "*"}` : sourceName(part, steps) };
          this.rules.push(entry);
          add(entry, steps);
        }
      }
    };
    ingest(UA_RULES.map(([selector, decls]) => [selector, null, 0, Object.entries(decls)]), 0);
    ingest(table.rules, 1);
  }

  /** Rules that may match `element` (by its classes, its tag, and the universal ones), or its `pseudo` box
   * (`before`, `after`). */
  candidates(element, pseudo = null, live = null) {
    const key = `${element.tagName} ${element.className}|${pseudo ?? ""}|${live ?? ""}`;
    const known = this.candidateCache.get(key);
    if (known) return known;
    if (live !== null) {
      // Those that read descendants (`:has()`) or the focused element (`:focus-within`), or the others.
      const out = this.candidates(element, pseudo).filter((rule) => {
        const d = (rule.reads ??= reads(rule.steps));
        return (d.has || d.focusWithin) === live;
      });
      this.candidateCache.set(key, out);
      return out;
    }
    const out = [];
    const seen = new Set();
    const classes = new Set(element.classList);
    const push = (list) => { if (list) for (const rule of list) if (!seen.has(rule) && rule.pseudo === pseudo) { seen.add(rule); if (subjectMayMatch(rule.steps[rule.steps.length - 1].compound, element.tagName, classes)) out.push(rule); } };
    for (const cls of element.classList) push(this.index.get(`.${cls}`));
    push(this.index.get(element.tagName));
    push(this.index.get("*"));
    this.candidateCache.set(key, out);
    return out;
  }

  /** What the rules that may match `element` (any pseudo-element) read besides the element and its parent's computed
   * style: `anc`, an ancestor's attributes or state; `pos`, whether it is its parent's first or last child; `nth`, its
   * index; `ancPos`, an ancestor's position. The description's cache keys on exactly these (`describe.mjs`). */
  depends(element) {
    // Asked for several times per element in a describe pass: kept on it until it changes (`HostElement.version`).
    const kept = element.dependsIn;
    if (kept && kept.sheet === this && kept.version === element.version) return kept.deps;
    const deps = this.dependsOf(element);
    if (element.version !== undefined) element.dependsIn = { sheet: this, version: element.version, deps };
    return deps;
  }

  dependsOf(element) {
    // A rule whose subject needs an attribute the element lacks (`... > [data-none]`) cannot match it: what it reads
    // does not count. The attributes such rules need are part of the key.
    const present = (name) => element.getAttribute?.(name) != null;
    let key = `${element.tagName} ${element.className}`;
    for (const name of this.subjectAttrs) if (present(name)) key += ` [${name}]`;
    let deps = this.dependsCache.get(key);
    if (deps) return deps;
    deps = { anc: false, pos: false, nth: false, ancPos: false, has: false, focusWithin: false };
    const seen = new Set();
    const read = (list) => {
      for (const rule of list ?? []) {
        if (seen.has(rule)) continue;
        if (!rule.steps[rule.steps.length - 1].compound.attrs.every((attr) => present(attr.name))) continue;
        seen.add(rule);
        const d = (rule.reads ??= reads(rule.steps));
        deps.anc ||= d.anc; deps.pos ||= d.pos; deps.nth ||= d.nth; deps.ancPos ||= d.ancPos; deps.has ||= d.has; deps.focusWithin ||= d.focusWithin;
      }
    };
    for (const cls of element.classList) read(this.index.get(`.${cls}`));
    read(this.index.get(element.tagName));
    read(this.index.get("*"));
    this.dependsCache.set(key, deps);
    return deps;
  }

  /** Whether a rule that may match `element` reads interaction `state` on one of its ancestors (`group-hover:`). */
  readsAncestor(element, state) {
    return this.candidates(element).some((rule) => rule.states.ancestor.has(state));
  }

  /** Whether a rule may read one of the interaction `states` of `element` from another element (an ancestor's
   * `group-hover:`, `group-focus-within:`): only then does a change of them restyle what lies below it. */
  readsStateAbove(element, states) {
    for (const state of states) {
      if (this.stateReads.has(`${state}:*`)) return true;
      for (const cls of element.classList) if (this.stateReads.has(`${state}:${cls}`)) return true;
    }
    return false;
  }

  /** Whether `element` carries a class whose interaction state some rule reads on an ancestor. */
  tracks(element, state) {
    for (const cls of element.classList) if (this.trackedStates.has(`${state}:${cls}`)) return true;
    return false;
  }
}

/** Whether a subject compound may match an element with this tag and classes: false only when its tag or classes
 * rule it out (not its id: the candidates are kept per tag and class list, and ids are often unique), or `:root` (the document's `html`), or a `:where()`/`:is()` of compounds that all do. Checks
 * nothing `compoundMatches` would reach after a pseudo-class with an effect (`:has()` marks the element). */
function subjectMayMatch(compound, tag, classes) {
  if (compound.tag && compound.tag !== "*" && compound.tag !== tag) return false;
  for (const name of compound.classes) if (!classes.has(name)) return false;
  for (const p of compound.pseudos) {
    if (p.name === "has") return true;
    if (p.name === "root" && tag !== "html") return false;
    if ((p.name === "where" || p.name === "is") && p.list.every((steps) => steps.length === 1 && !subjectMayMatch(steps[0].compound, tag, classes))) return false;
  }
  return true;
}

const STRUCTURAL = new Set(["first-child", "last-child", "only-child", "nth-child"]);

/** The classes a selector needs on the subject's ancestors (its compounds joined to the subject by descendant and
 * child combinators only): an element none of whose ancestors carries one of them cannot match. */
function classesAbove(steps) {
  const out = [];
  for (let i = steps.length - 1; i > 0; i--) {
    if (steps[i].combinator !== " " && steps[i].combinator !== ">") break;
    out.push(...steps[i - 1].compound.classes);
  }
  return out;
}

/** The classes on `element`'s ancestors, kept on it while its parent and the parent's classes stay the same. */
function ancestorClasses(element) {
  const parent = element.parentElement;
  if (!parent) return EMPTY;
  const base = ancestorClasses(parent);
  const kept = element.aboveCache;
  if (kept && kept.parent === parent && kept.name === parent.className && kept.base === base) return kept.set;
  const own = parent.classSet;
  const set = own.size === 0 ? base : new Set([...base, ...own]);
  element.aboveCache = { parent, name: parent.className, base, set };
  return set;
}
const EMPTY = new Set();

/** Whether a selector reads only the element's tag and classes, and the interaction state assumed on it (`hover:x`):
 * whether it matches is then the same for every element with that tag and class list. */
function ownOnly(steps) {
  if (steps.length !== 1) return false;
  const { compound } = steps[0];
  return !compound.id && !compound.attrs.length && compound.pseudos.every((p) => INTERACTION.has(p.name) && p.name !== "focus-within");
}
/** What a selector reads beyond its subject's own attributes and state (`StyleSheet.depends`); `:has()` reads
 * descendants, which touch their watcher (`HostElement.touchWatchers`). */
/** The attribute names `steps` read, in any compound and any pseudo-class's list. */
function collectAttrs(steps, into) {
  for (const { compound } of steps) {
    for (const attr of compound.attrs) into.add(attr.name);
    for (const pseudo of compound.pseudos) for (const inner of pseudo.list ?? []) collectAttrs(inner, into);
  }
}

function reads(steps, subjectLevel = true, out = { anc: false, pos: false, nth: false, ancPos: false, has: false, focusWithin: false }) {
  steps.forEach((step, i) => {
    const subject = subjectLevel && i === steps.length - 1;
    if (!subject) out.anc = true;
    for (const pseudo of step.compound.pseudos) {
      if (STRUCTURAL.has(pseudo.name)) {
        if (subject) out.pos = true;
        else out.ancPos = true;
        if (pseudo.name === "nth-child" && subject) out.nth = true;
      }
      if (pseudo.name === "has") out.has = true;
      if (pseudo.name === "focus-within") out.focusWithin = true;
      if (pseudo.list && pseudo.name !== "has") for (const inner of pseudo.list) reads(inner, subject, out);
    }
  });
  return out;
}

// --------------------------------------------------------------------------------------------------------------
// Computing a style.

const UNITLESS = new Set(["opacity", "z-index", "flex-grow", "flex-shrink", "font-weight", "line-height", "flex", "order", "-webkit-line-clamp", "zoom"]);
/** React's inline `style` object as declarations (`minWidth: 200` is `min-width: 200px`). */
export function inlineDeclarations(style) {
  if (!style || typeof style !== "object") return [];
  const out = [];
  for (const [key, raw] of Object.entries(style)) {
    if (raw === null || raw === undefined || raw === "" || typeof raw === "boolean") continue;
    const prop = key.startsWith("--") ? key : key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`).replace(/^(webkit|moz|ms)-/, "-$1-");
    const value = typeof raw === "number" && raw !== 0 && !UNITLESS.has(prop) && !prop.startsWith("--") ? `${raw}px` : String(raw);
    out.push([prop, value]);
  }
  return out;
}

/** The attribute a prop is written as, where the two names differ (`HostElement.getAttribute`). */
const ATTR_OF_PROP = { className: "class", htmlFor: "for", tabIndex: "tabindex" };

/** SVG presentation attributes that size an `<svg>` (below every author rule). */
function presentational(element) {
  if (element.tagName !== "svg") return [];
  const out = [];
  for (const name of ["width", "height"]) {
    const value = element.getAttribute(name);
    if (value !== null) out.push([name, /^[\d.]+$/.test(value) ? `${value}px` : value]);
  }
  return out;
}

const compareRank = (a, b) => (a.important - b.important) || (a.origin - b.origin) || (a.layer - b.layer)
  || (a.specificity[0] - b.specificity[0]) || (a.specificity[1] - b.specificity[1]) || (a.specificity[2] - b.specificity[2]) || (a.order - b.order);

/**
 * Computes element styles against one sheet, theme and viewport. `compute(element, parentStyle, states)` gives the
 * element's computed style: `values` (property -> parsed value), `sources` (property -> where the winning declaration
 * came from: a class, `style`, or `ua:<tag>`), `own` (properties the element declares itself), `customs` (custom
 * properties) and `rules` (every rule that matched, with the interaction states it needed).
 */
export class Cascade {
  constructor(sheet, { theme, viewport }) {
    this.sheet = sheet;
    this.theme = theme;
    this.viewport = viewport;
    this.parsed = new Map();
    // Computed styles by the parent's (its `values`, shared by every element that computed it) and then by what else
    // decides one: the rules, svg size attributes and inline style. Rows of a list compute their cascade once.
    this.computed = new WeakMap();
    this.rootComputed = new Map();
    // Media query results: the viewport is fixed for the cascade's life.
    this.media = new Map();
    // For each tag, class list, pseudo-element and assumed state: the rules reading only those that match (`own`).
    this.ownMatches = new Map();
    /** Matched rules by what selectors can see of an element and its ancestors (`signature`), kept across passes: a
     * tree mounted again (the sidebar after its settings changed elsewhere) matches nothing again. Only while a
     * describe pass has set `pass`. */
    this.pass = null;
    this.matched = new Map();
    this.signatures = new Map();
    this.nextSignature = 0;
  }

  mediaHolds(rule) {
    if (!rule.media) return true;
    for (const query of rule.media) {
      let holds = this.media.get(query);
      if (holds === undefined) this.media.set(query, (holds = mediaMatches(query, this.viewport)));
      if (!holds) return false;
    }
    return true;
  }

  themeHex(name) { return this.theme?.[name] ?? null; }

  /** Rules matching `element`; `assume` is the set of interaction states assumed on the element itself
   * (`"*"`: any, for finding variant rules). Ancestors use their real state. */
  matching(element, assume, pseudo = null, memo = null) {
    if (!this.pass) return this.match(element, assume, pseudo, memo);
    const key = `${this.signature(element)}|${pseudo ?? ""}|${assume === "*" ? "*" : [...assume].sort().join(",")}`;
    let rules = this.matched.get(key);
    if (!rules) {
      // ponytail: dropped whole past a bound (new session ids and titles add signatures); a finer eviction if it churns.
      if (this.matched.size > 20000) { this.matched.clear(); this.signatures.clear(); }
      this.matched.set(key, (rules = this.match(element, assume, pseudo, memo, false)));
    }
    // `:has()` reads descendants and `:focus-within` the focused element, neither of which the signature holds: those
    // rules are matched every time.
    const live = this.match(element, assume, pseudo, memo, true);
    return live.length ? [...rules, ...live] : rules;
  }

  /** A number for what a selector can read of `element` and its ancestors (tag, classes, id, the attributes some
   * selector reads, state, position among its siblings, being the root): equal numbers match the same rules. Worked
   * out once per element per describe pass. */
  signature(element) {
    if (!element) return -1;
    const kept = element.signatureIn;
    if (kept && kept.pass === this.pass) return kept.id;
    const parent = element.parentElement;
    // Its place among its siblings, and its ancestors' places, only when a rule that may match it reads them: the rows
    // of a list then share their signatures, and their rules are matched once.
    const deps = this.sheet.depends(element);
    const place = (n) => {
      let kids = n.parentElement.kidsIn;
      if (!kids || kids.pass !== this.pass) n.parentElement.kidsIn = kids = { pass: this.pass, list: n.parentElement.children };
      return `${kids.list.indexOf(n)}/${kids.list.length}.`;
    };
    let position = deps.pos && parent ? place(element) : "";
    if (deps.ancPos) for (let n = parent; n?.parentElement; n = n.parentElement) position += place(n);
    // The attributes some selector reads, found from the element's own props (a handful) rather than by asking for
    // each such name (dozens): `getAttribute` reads exactly these props.
    let attrs = "";
    for (const prop in element.props ?? {}) {
      const name = ATTR_OF_PROP[prop] ?? prop;
      if (!this.sheet.selectorAttrs.has(name)) continue;
      const value = element.getAttribute(name);
      if (value !== null) attrs += `${name}=${value}\u0001`;
    }
    // A details' `open` is also what a click on its summary made it, with or without an `open` prop to read it from.
    if (element.tagName === "details" && !("open" in (element.props ?? {})) && this.sheet.selectorAttrs.has("open") && element.getAttribute("open") !== null) attrs += "open=\u0001";
    const s = element.state;
    const props = element.props ?? {};
    const own = `${this.signature(parent)}\u0000${element.tagName} ${element.className}#${element.getAttribute?.("id") ?? ""}[${attrs}]` +
      `${+!!s?.hover}${+!!s?.focus}${+!!s?.active}${+!!s?.pointerFocus}${+!!props.disabled}${+!!props.checked}${+!!element.isDocumentRoot}@${position}`;
    let id = this.signatures.get(own);
    if (id === undefined) this.signatures.set(own, (id = this.nextSignature++));
    element.signatureIn = { pass: this.pass, id };
    return id;
  }

  /** Everything of `element` its own style is computed from, its parent's style aside (`signature`, presentational
   * attributes, inline style, `hidden`): elements with equal keys under one parent style compute alike. */
  partKey(element) {
    const attrs = presentational(element);
    const inline = inlineDeclarations(element.inlineStyle ?? element.props?.style);
    return `${this.signature(element)}|${attrs.length ? JSON.stringify(attrs) : ""}|${inline.length ? JSON.stringify(inline) : ""}|${+!!element.hidden}`;
  }

  /** `matching` without the memo; with `live` true only the rules that read descendants or focus, false the others. */
  match(element, assume, pseudo = null, memo = null, live = null) {
    const state = (el, name, isSubject) => {
      if (name === "disabled") return !!el.props?.disabled && ["button", "input", "select", "textarea", "fieldset"].includes(el.tagName);
      if (name === "enabled") return !el.props?.disabled && ["button", "input", "select", "textarea"].includes(el.tagName);
      if (name === "checked") return !!el.props?.checked;
      if (assume === "*") return true;
      if (name === "focus-within") {
        // From the focused element, on the subject too: the engine has no focus-within style.
        const active = el.ownerDocument?.activeElement;
        return !!active && active !== el.ownerDocument.body && typeof el.contains === "function" && el.contains(active);
      }
      if (isSubject) return assume.has(name);
      if (name === "focus-visible") return !!el.state?.focus && !el.state?.pointerFocus;
      return !!el.state?.[name];
    };
    const options = { state, pseudo };
    const candidates = live === null ? this.sheet.candidates(element, pseudo) : this.sheet.candidates(element, pseudo, live);
    const key = `${element.tagName} ${element.className}|${pseudo ?? ""}|${live ?? ""}|${assume === "*" ? "*" : [...assume].sort().join(",")}`;
    let own = this.ownMatches.get(key);
    if (!own) {
      own = new Set(candidates.filter((rule) => rule.own && this.mediaHolds(rule) && matchesComplex(element, rule.steps, options)));
      this.ownMatches.set(key, own);
    }
    let above = null;
    const ancestorsHave = (rule) => {
      if (!rule.above.length) return true;
      above ??= ancestorClasses(element);
      return rule.above.every((name) => above.has(name));
    };
    // `memo` (one element's, within one pass over it): a rule that reads no assumed state matches the same under every
    // assumed state but `*` (which assumes every state on the ancestors too), so it is matched once.
    const fixed = memo && assume !== "*" ? (memo[pseudo ?? ""] ??= new Map()) : null;
    const test = (rule) => this.mediaHolds(rule) && ancestorsHave(rule) && matchesComplex(element, rule.steps, options);
    return candidates.filter((rule) => {
      if (rule.own) return own.has(rule);
      if (!fixed || rule.assumed) return test(rule);
      let hit = fixed.get(rule);
      if (hit === undefined) fixed.set(rule, (hit = test(rule)));
      return hit;
    });
  }

  /** `element`'s computed style, or with `pseudo` (`before`, `after`) that of its pseudo-element's box, whose parent
   * is the element (pass the element's own computed style as `parent`). */
  compute(element, parent, assume = new Set(), pseudo = null, memo = null) {
    const rules = this.matching(element, assume, pseudo, memo);
    const attrs = pseudo ? [] : presentational(element);
    const inline = pseudo ? [] : inlineDeclarations(element.inlineStyle ?? element.props?.style);
    let known = this.rootComputed;
    if (parent) {
      known = this.computed.get(parent.values);
      if (!known) this.computed.set(parent.values, (known = new Map()));
    }
    const key = `${rules.map((rule) => rule.order).join(",")}|${attrs.length ? JSON.stringify(attrs) : ""}|${inline.length ? JSON.stringify(inline) : ""}`;
    let style = known.get(key);
    if (!style) known.set(key, (style = this.cascade(rules, attrs, inline, parent)));
    // `shared`: the computed style itself, the same object for every element computed alike.
    return { ...style, rules, element, shared: style };
  }

  /** The computed style from the matched `rules`, presentational `attrs`, `inline` declarations and the parent's. */
  cascade(rules, attrs, inline, parent) {
    const declared = [];
    for (const rule of rules) {
      for (const [prop, value, important] of rule.decls) declared.push({ prop, value, important: important ? 1 : 0, origin: rule.origin === 0 ? 0 : 2, layer: rule.layer, specificity: rule.specificity, order: rule.order, source: rule.source });
    }
    for (const [prop, value] of attrs) declared.push({ prop, value, important: 0, origin: 1, layer: 0, specificity: [0, 0, 0], order: 0, source: `attr:${prop}` });
    for (const [prop, value] of inline) declared.push({ prop, value, important: 0, origin: 3, layer: 0, specificity: [1, 0, 0], order: 0, source: "style" });
    declared.sort(compareRank);

    // Custom properties. Inheriting ones chain to the parent's (a prototype chain, so nothing is copied); a
    // registered non-inheriting one (`@property ... inherits: false`, Tailwind's `--tw-*`) is the element's own
    // value or its initial value, never the parent's.
    const registered = this.sheet.properties;
    const customs = Object.create(parent?.customs ?? null);
    const local = new Map();
    const rawCustoms = new Map();
    for (const d of declared) if (d.prop.startsWith("--")) rawCustoms.set(d.prop, d.value);
    // The theme is set on the root's inline style (applyTheme), above any rule.
    if (!parent && this.theme) for (const name of THEME_TOKENS) if (this.theme[name]) rawCustoms.set(`--${name}`, `perchtoken(${name})`);
    const lookup = (name) => {
      if (local.has(name)) return local.get(name);
      const def = registered[name];
      if (def && !def.inherits) return def.initial ?? null;
      return name in customs ? customs[name] : (def?.initial ?? null);
    };
    const resolving = new Set();
    const resolveCustom = (name) => {
      if (!rawCustoms.has(name)) return lookup(name);
      if (resolving.has(name)) return null;
      resolving.add(name);
      const out = substitute(rawCustoms.get(name), resolveCustom);
      resolving.delete(name);
      rawCustoms.delete(name);
      local.set(name, out);
      if (!registered[name] || registered[name].inherits) customs[name] = out;
      return out;
    };
    for (const name of [...rawCustoms.keys()]) resolveCustom(name);

    // Longhands, in cascade order: later wins.
    const specified = new Map();
    for (const d of declared) {
      if (d.prop.startsWith("--")) continue;
      const value = substitute(d.value, lookup);
      if (value === null) {
        for (const [prop] of expand(d.prop, "unset")) specified.set(prop, { value: "unset", source: d.source, origin: d.origin });
        continue;
      }
      for (const [prop, v] of expand(d.prop, value)) specified.set(prop, { value: v, source: d.source, origin: d.origin });
    }

    const values = {};
    const sources = {};
    const own = new Set();
    const inherited = new Set();
    const parentValues = parent?.values;
    // font-size first: em and line-height depend on it.
    const ctx = { fontSize: parentValues?.["font-size"] ?? ROOT_FONT_SIZE, viewport: this.viewport };
    const parse = (prop, text) => {
      // Most values repeat (`0`, `auto`, a utility's length): parse each once per font size. A colour that reads
      // `currentcolor` depends on the element, so it is parsed every time.
      if (/currentcolor/i.test(text)) return this.parseValue(prop, text, ctx, values, parentValues);
      const key = `${prop}\u0000${text}\u0000${ctx.fontSize}`;
      let value = this.parsed.get(key);
      if (value === undefined) this.parsed.set(key, (value = this.parseValue(prop, text, ctx, values, parentValues)));
      return value;
    };
    const ordered = specified.size ? [...ORDER, ...[...specified.keys()].filter((p) => !ORDER_SET.has(p))] : ORDER;
    for (const prop of ordered) {
      const spec = specified.get(prop);
      let text = spec?.value;
      const inherits = INHERITED.has(prop);
      if (text === undefined || text === "unset" || text === "revert" || text === "revert-layer") text = inherits ? "inherit" : "initial";
      if (spec) { sources[prop] = spec.source; if (spec.origin !== 0) own.add(prop); }
      if (text === "inherit" && parentValues && prop in parentValues) {
        values[prop] = parentValues[prop];
        inherited.add(prop);
        continue;
      }
      if (text === "inherit" || text === "initial") text = inherits ? INHERITED_INITIAL[prop] : INITIAL[prop];
      values[prop] = parse(prop, text);
      if (prop === "font-size") ctx.fontSize = values["font-size"];
    }
    // Used values that depend on others.
    for (const side of SIDES) {
      const style = values[`border-${side}-style`];
      if (style === "none" || style === "hidden") values[`border-${side}-width`] = { px: 0 };
    }
    if (values["outline-style"] === "none") values["outline-width"] = { px: 0 };
    const parentDisplay = parentValues?.display;
    if ((parentDisplay === "flex" || parentDisplay === "inline-flex" || parentDisplay === "grid" || parentDisplay === "inline-grid") && values.position !== "absolute" && values.position !== "fixed") {
      values.display = blockify(values.display);
    }
    if (values.position === "absolute" || values.position === "fixed") values.display = blockify(values.display);
    return { values, sources, own, inherited, customs };
  }

  parseValue(prop, text, ctx, values, parentValues) {
    const t = String(text).trim();
    switch (prop) {
      case "font-size": {
        const lower = t.toLowerCase();
        const keywords = { "xx-small": 9, "x-small": 10, small: 13, medium: 16, large: 18, "x-large": 24, "xx-large": 32 };
        if (keywords[lower]) return keywords[lower];
        if (lower === "smaller") return ctx.fontSize / 1.2;
        if (lower === "larger") return ctx.fontSize * 1.2;
        const v = evalLength(lower, { fontSize: ctx.fontSize, viewport: ctx.viewport });
        if (!v || v.num) return ctx.fontSize;
        return v.px + (v.pct / 100) * ctx.fontSize;
      }
      case "font-weight": {
        const lower = t.toLowerCase();
        if (lower === "normal") return 400;
        if (lower === "bold") return 700;
        if (lower === "bolder") return (parentValues?.["font-weight"] ?? 400) >= 600 ? 900 : 700;
        if (lower === "lighter") return (parentValues?.["font-weight"] ?? 400) >= 600 ? 400 : 100;
        const n = parseFloat(lower);
        return Number.isFinite(n) ? n : 400;
      }
      case "line-height": {
        const lower = t.toLowerCase();
        if (lower === "normal") return { normal: true };
        const v = evalLength(lower, { fontSize: ctx.fontSize, viewport: ctx.viewport });
        if (!v) return { normal: true };
        if (v.unitless) return { factor: v.num };
        return { px: v.px + (v.pct / 100) * ctx.fontSize };
      }
      case "font-family": return t;
      case "opacity": case "flex-grow": case "flex-shrink": {
        const n = t.endsWith("%") ? parseFloat(t) / 100 : parseFloat(t);
        return Number.isFinite(n) ? n : parseFloat(prop === "flex-shrink" ? 1 : prop === "opacity" ? 1 : 0);
      }
      case "color": {
        const c = parseColor(t, (name) => this.themeHex(name));
        if (c === "currentcolor" || !c) return parentValues?.color ?? { rgba: [0, 0, 0, 1], token: null };
        return c;
      }
      case "background-color": case "border-top-color": case "border-right-color": case "border-bottom-color": case "border-left-color":
      case "outline-color": {
        const c = parseColor(t, (name) => this.themeHex(name));
        if (c === "currentcolor") return values.color;
        return c ?? { rgba: [0, 0, 0, 0], token: null, unreadable: t };
      }
      case "width": case "height": case "min-width": case "min-height": case "max-width": case "max-height":
      case "flex-basis": case "row-gap": case "column-gap": case "top": case "right": case "bottom": case "left":
      case "margin-top": case "margin-right": case "margin-bottom": case "margin-left":
      case "padding-top": case "padding-right": case "padding-bottom": case "padding-left":
      case "border-top-width": case "border-right-width": case "border-bottom-width": case "border-left-width":
      case "border-top-left-radius": case "border-top-right-radius": case "border-bottom-right-radius": case "border-bottom-left-radius":
      case "outline-width": case "outline-offset": case "letter-spacing": case "word-spacing": case "text-indent":
        return parseLength(t, ctx);
      default: return t.toLowerCase().startsWith("var(") ? t : (/^[a-z-]+$/i.test(t) ? t.toLowerCase() : t);
    }
  }
}

function blockify(display) {
  if (display === "inline" || display === "inline-block" || display === "contents") return "block";
  if (display === "inline-flex") return "flex";
  if (display === "inline-grid") return "grid";
  return display;
}

/** A computed colour as the reference writes it: `{ value: "#rrggbbaa", token }`. */
export const colorOut = (c) => (c && c.rgba ? { value: toHex(c.rgba), token: c.token ?? null } : null);

/** WebKit's `line-height: normal` for the system UI face, measured in the reference (font size -> px). Other sizes
 * use 1.2x; the engine measures the real face (`perch` reports it) once it draws text. */
const NORMAL_LINE_HEIGHT = { 9.28: 11, 9.92: 12, 10.4: 12, 10.88: 13, 11: 13, 11.2: 13, 11.52: 13, 12: 15, 12.5: 15, 13: 16, 14: 17, 16: 19 };
export function normalLineHeight(size, measure) {
  const measured = measure?.(size);
  if (Number.isFinite(measured)) return measured;
  const key = Math.round(size * 100) / 100;
  return NORMAL_LINE_HEIGHT[key] ?? Math.round(size * 1.2);
}

/** The used line height in px. */
export function lineHeightPx(values, measure) {
  const lh = values["line-height"];
  const size = values["font-size"];
  if (lh.normal) return normalLineHeight(size, measure);
  if (lh.factor !== undefined) return lh.factor * size;
  return lh.px;
}

/** The family list as WebKit serialises it (quotes dropped). */
export const familyOut = (family) => splitTop(family, ",").map((f) => f.trim().replace(/^["']|["']$/g, "")).join(", ");

export { unescapeIdent };
