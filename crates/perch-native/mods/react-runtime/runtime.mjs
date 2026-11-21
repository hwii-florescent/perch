function Cc(n, a) {
  for (var r = 0; r < a.length; r++) {
    const i = a[r];
    if (typeof i != "string" && !Array.isArray(i)) {
      for (const o in i)
        if (o !== "default" && !(o in n)) {
          const u = Object.getOwnPropertyDescriptor(i, o);
          u && Object.defineProperty(n, o, u.get ? u : {
            enumerable: !0,
            get: () => i[o]
          });
        }
    }
  }
  return Object.freeze(Object.defineProperty(n, Symbol.toStringTag, { value: "Module" }));
}
//! A small CSS selector engine over the renderer's host elements (`dom.mjs`). It serves three callers with one
//! grammar: the DOM shim (`closest`, `matches`, `querySelectorAll`), the style cascade (every rule of the app's
//! compiled stylesheet, `css.mjs`) and the tests (the web reference's named-element selectors).
//!
//! Supported: type, `*`, `.class`, `#id`, `[attr]`, `[attr=v]`, `[attr^=v]`, `[attr$=v]`, `[attr*=v]`, `[attr~=v]`,
//! `:first-child`, `:last-child`, `:only-child`, `:nth-child(n)`, `:not()`, `:is()`, `:where()`, `:has()` (of a compound: a descendant that matches), `:root`, the state pseudo-classes
//! (`:hover`, `:focus`, `:focus-visible`, `:focus-within`, `:active`, `:disabled`, `:enabled`, `:checked`), and the
//! descendant and child combinators. Anything else (`+`, `~`, `:has()` of a longer selector, pseudo-elements, ...) throws a
//! `SelectorError`, so a caller can skip a rule it cannot evaluate instead of guessing.
//!
//! An element is anything with `tagName` (lower case), `getAttribute(name)`, `parentElement` and `children`
//! (elements only). State pseudo-classes ask `options.state(element, name, isSubject)`; without it they never match.
class he extends Error {
}
const Y0 = /* @__PURE__ */ new Set(["hover", "focus", "focus-visible", "focus-within", "active", "disabled", "enabled", "checked"]), V0 = /* @__PURE__ */ new Set(["not", "is", "where", "has", "nth-child"]), Q0 = /* @__PURE__ */ new Set(["first-child", "last-child", "only-child", "root", ...Y0]);
function ec(n) {
  return n.replace(/\\(?:([0-9a-fA-F]{1,6})\s?|([\s\S]))/g, (a, r, i) => r ? String.fromCodePoint(parseInt(r, 16)) : i);
}
function Pl(n, a) {
  let r = a;
  for (; r < n.length; ) {
    const i = n[r];
    if (i === "\\") {
      r += 2;
      continue;
    }
    if (/[A-Za-z0-9_\- -￿]/.test(i)) {
      r++;
      continue;
    }
    break;
  }
  if (r === a) throw new he(`expected a name at ${a} in ${JSON.stringify(n)}`);
  return [ec(n.slice(a, r)), r];
}
function K0(n, a) {
  let r = 1;
  for (let i = a; i < n.length; i++) {
    const o = n[i];
    if (o === "\\") {
      i++;
      continue;
    }
    if (o === '"' || o === "'") {
      if (i = n.indexOf(o, i + 1), i < 0) break;
      continue;
    }
    if (o === "(") r++;
    else if (o === ")" && --r === 0) return i;
  }
  throw new he(`unbalanced parenthesis in ${JSON.stringify(n)}`);
}
function Mc(n) {
  const a = [];
  let r = 0, i = 0;
  for (let o = 0; o < n.length; o++) {
    const u = n[o];
    if (u === "\\") {
      o++;
      continue;
    }
    if (u === '"' || u === "'") {
      if (o = n.indexOf(u, o + 1), o < 0) break;
      continue;
    }
    u === "(" || u === "[" ? r++ : u === ")" || u === "]" ? r-- : u === "," && r === 0 && (a.push(n.slice(i, o).trim()), i = o + 1);
  }
  return a.push(n.slice(i).trim()), a.filter(Boolean);
}
function X0(n, a) {
  const r = { tag: null, id: null, classes: [], attrs: [], pseudos: [], pseudoElement: null };
  let i = !1;
  for (; a < n.length; ) {
    const o = n[a];
    if (o === "*") {
      r.tag = "*", a++, i = !0;
      continue;
    }
    if (o === ".") {
      const [u, f] = Pl(n, a + 1);
      r.classes.push(u), a = f, i = !0;
      continue;
    }
    if (o === "#") {
      const [u, f] = Pl(n, a + 1);
      r.id = u, a = f, i = !0;
      continue;
    }
    if (o === "[") {
      const u = n.indexOf("]", a);
      if (u < 0) throw new he(`unclosed [ in ${JSON.stringify(n)}`);
      const f = n.slice(a + 1, u).trim(), d = /^([^\s~^$*|=]+)\s*(?:([~^$*|]?=)\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([^\s"'\]]+)))?\s*(i)?$/.exec(f);
      if (!d) throw new he(`cannot read the attribute selector [${f}]`);
      const p = d[3] ?? d[4] ?? d[5];
      r.attrs.push({ name: ec(d[1]).toLowerCase(), op: d[2] ?? null, value: p === void 0 ? null : ec(p) }), a = u + 1, i = !0;
      continue;
    }
    if (o === ":") {
      if (n[a + 1] === ":") {
        const [p, v] = Pl(n, a + 2), g = p.toLowerCase();
        if (g !== "before" && g !== "after") throw new he(`::${g} is not supported`);
        if (r.pseudoElement = g, a = v, i = !0, a < n.length && !/[\s>]/.test(n[a])) throw new he(`nothing may follow ::${g} in ${JSON.stringify(n)}`);
        break;
      }
      const [u, f] = Pl(n, a + 1);
      a = f;
      const d = u.toLowerCase();
      if ((d === "before" || d === "after") && n[a] !== "(") {
        if (r.pseudoElement = d, i = !0, a < n.length && !/[\s>]/.test(n[a])) throw new he(`nothing may follow :${d} in ${JSON.stringify(n)}`);
        break;
      }
      if (n[a] === "(") {
        if (!V0.has(d)) throw new he(`:${d}() is not supported`);
        const p = K0(n, a + 1), v = n.slice(a + 1, p).trim();
        if (a = p + 1, d === "nth-child") {
          if (!/^\d+$/.test(v)) throw new he(`:nth-child(${v}) is not supported (only a number)`);
          r.pseudos.push({ name: d, n: Number(v) });
        } else {
          const g = Mc(v).map(Ac);
          if (d === "has" && g.some((b) => b.length !== 1)) throw new he(`:has(${v}) is not supported (only a compound selector)`);
          r.pseudos.push({ name: d, list: g });
        }
      } else {
        if (!Q0.has(d)) throw new he(`:${d} is not supported`);
        r.pseudos.push({ name: d });
      }
      i = !0;
      continue;
    }
    if (/[A-Za-z_\-\\]/.test(o) && !i) {
      const [u, f] = Pl(n, a);
      r.tag = u.toLowerCase(), a = f, i = !0;
      continue;
    }
    break;
  }
  if (!i) throw new he(`empty compound selector at ${a} in ${JSON.stringify(n)}`);
  return [r, a];
}
function Ac(n) {
  const a = [];
  let r = 0, i = null;
  for (n = n.trim(); r < n.length; ) {
    const [o, u] = X0(n, r);
    if (a.at(-1)?.compound.pseudoElement) throw new he(`::${a.at(-1).compound.pseudoElement} must end ${JSON.stringify(n)}`);
    a.push({ compound: o, combinator: i }), r = u;
    let f = !1;
    for (; n[r] === " " || n[r] === `
` || n[r] === "	"; )
      r++, f = !0;
    if (r >= n.length) break;
    const d = n[r];
    if (d === ">")
      for (i = ">", r++; n[r] === " "; ) r++;
    else {
      if (d === "+" || d === "~") throw new he(`the ${d} combinator is not supported`);
      if (f) i = " ";
      else throw new he(`unexpected ${JSON.stringify(d)} in ${JSON.stringify(n)}`);
    }
  }
  if (!a.length) throw new he("empty selector");
  return a;
}
const Cf = /* @__PURE__ */ new Map();
function $i(n) {
  let a = Cf.get(n);
  return a || (a = Mc(n).map(Ac), Cf.set(n, a)), a;
}
function Qm(n) {
  const a = [0, 0, 0], r = (i) => {
    a[0] += i[0], a[1] += i[1], a[2] += i[2];
  };
  for (const { compound: i } of n) {
    i.id && a[0]++, a[1] += i.classes.length + i.attrs.length, i.tag && i.tag !== "*" && a[2]++, i.pseudoElement && a[2]++;
    for (const o of i.pseudos)
      if (o.name !== "where")
        if (o.list) {
          const u = o.list.map(Qm).sort((f, d) => d[0] - f[0] || d[1] - f[1] || d[2] - f[2])[0];
          r(u);
        } else a[1]++;
  }
  return a;
}
function Z0(n, { name: a, op: r, value: i }) {
  const o = n.getAttribute(a);
  if (o == null) return !1;
  if (r === null) return !0;
  switch (r) {
    case "=":
      return o === i;
    case "^=":
      return i !== "" && o.startsWith(i);
    case "$=":
      return i !== "" && o.endsWith(i);
    case "*=":
      return i !== "" && o.includes(i);
    case "~=":
      return o.split(/\s+/).includes(i);
    case "|=":
      return o === i || o.startsWith(`${i}-`);
    default:
      return !1;
  }
}
function bi(n) {
  return n.parentElement ? n.parentElement.children : [n];
}
function Km(n, a) {
  for (const r of n.children) if (a(r) || Km(r, a)) return !0;
  return !1;
}
function Xm(n, a, r, i) {
  if ((a.pseudoElement ?? null) !== (i ? r.pseudo ?? null : null) || a.tag && a.tag !== "*" && n.tagName !== a.tag || a.id && n.getAttribute("id") !== a.id) return !1;
  if (a.classes.length) {
    const o = n.classSet ?? new Set(n.classList ?? []);
    for (const u of a.classes) if (!o.has(u)) return !1;
  }
  for (const o of a.attrs) if (!Z0(n, o)) return !1;
  for (const o of a.pseudos)
    switch (o.name) {
      case "first-child":
        if (bi(n)[0] !== n) return !1;
        break;
      case "only-child":
        if (bi(n).length !== 1) return !1;
        break;
      case "last-child": {
        const u = bi(n);
        if (u[u.length - 1] !== n) return !1;
        break;
      }
      case "nth-child":
        if (bi(n).indexOf(n) !== o.n - 1) return !1;
        break;
      case "root":
        if (!n.isDocumentRoot) return !1;
        break;
      case "not":
        if (o.list.some((u) => ml(n, u, r, i))) return !1;
        break;
      case "has":
        if (n.watchesDescendants = !0, !o.list.some(([{ compound: u }]) => Km(n, (f) => Xm(f, u, r, !1)))) return !1;
        break;
      case "is":
      case "where":
        if (!o.list.some((u) => ml(n, u, r, i))) return !1;
        break;
      default:
        if (!r.state || !r.state(n, o.name, i)) return !1;
    }
  return !0;
}
function ml(n, a, r, i = !0) {
  const o = (u, f, d) => {
    const { compound: p, combinator: v } = a[f];
    if (!Xm(u, p, r, d)) return !1;
    if (f === 0) return !0;
    if (v === ">") return !!u.parentElement && o(u.parentElement, f - 1, !1);
    for (let g = u.parentElement; g; g = g.parentElement) if (o(g, f - 1, !1)) return !0;
    return !1;
  };
  return o(n, a.length - 1, i);
}
function J0(n, a, r = {}) {
  return (typeof a == "string" ? $i(a) : a).some((o) => ml(n, o, r));
}
function nc(n, a, r = {}) {
  return ml(n, a, r);
}
function ur(n, a, r = {}) {
  const i = $i(a), o = [], u = (f) => {
    for (const d of f.children)
      i.some((p) => ml(d, p, r)) && o.push(d), u(d);
  };
  return u(n), o;
}
function Zm(n, a, r = {}) {
  const i = $i(a);
  for (let o = n; o; o = o.parentElement) if (i.some((u) => ml(o, u, r))) return o;
  return null;
}
//! The DOM, as much of it as a stock screen's source touches (the web reference's findings, section 9) and no more.
//! The renderer's host instances are `HostElement`s, so a `ref`, `event.currentTarget` and `event.target` are these
//! objects: `closest`, `contains`, `parentElement`, `children`, `dataset`, `getAttribute`, `getBoundingClientRect`.
//! `document` (with `body`, the portal target) and `window` keep listeners for the capture and bubble phases the
//! source registers; `localStorage`, timers, `window.location` and `navigator.clipboard` go to the `perch` host.
//!
//! `installGlobals(perch)` puts `window`, `document`, `localStorage`, `HTMLElement`, `DOMRect`, `getComputedStyle`
//! and (where the engine has none) `setTimeout`/`clearTimeout`/`queueMicrotask` on `globalThis`, so a module that
//! names them as globals runs unchanged. `window`, `document`, `localStorage` and `HTMLElement` read the record at
//! `globalThis[GLOBALS]`, which each mount sets to its own and a host running several screens in one script context
//! sets to the running screen's.
let W0 = 1;
class ac {
  constructor(a = 0, r = 0, i = 0, o = 0) {
    this.x = a, this.y = r, this.width = i, this.height = o;
  }
  get left() {
    return this.x;
  }
  get top() {
    return this.y;
  }
  get right() {
    return this.x + this.width;
  }
  get bottom() {
    return this.y + this.height;
  }
  toJSON() {
    return { x: this.x, y: this.y, width: this.width, height: this.height };
  }
}
class jc {
  constructor() {
    this.listeners = [];
  }
  addEventListener(a, r, i) {
    const o = i === !0 || !!i?.capture;
    this.listeners.some((u) => u.type === a && u.listener === r && u.capture === o) || this.listeners.push({ type: a, listener: r, capture: o });
  }
  removeEventListener(a, r, i) {
    const o = i === !0 || !!i?.capture;
    this.listeners = this.listeners.filter((u) => !(u.type === a && u.listener === r && u.capture === o));
  }
}
let $0 = 0;
const lc = () => ++$0;
class Fi {
  constructor(a) {
    this.nodeType = 3, this.parentNode = null, this.chars = String(a), this.hide = !1;
  }
  /** A text's change re-describes its element (`HostElement.mark`), not its style. */
  get data() {
    return this.chars;
  }
  set data(a) {
    this.chars = String(a), this.parentNode?.mark?.();
  }
  get hidden() {
    return this.hide;
  }
  set hidden(a) {
    this.hide = a, this.parentNode?.mark?.();
  }
  get parentElement() {
    return this.parentNode;
  }
  get textContent() {
    return this.data;
  }
}
class le extends jc {
  constructor(a, r = {}, i = null) {
    super(), this.nodeType = 1, this.id = `n${W0++}`, this.tagName = a.toLowerCase(), this.props = r, this.childNodes = [], this.parentNode = null, this.ownerDocument = i, this.hidden = !1, this.state = { hover: !1, focus: !1, active: !1 }, this.bounds = null, this.version = 0, this.attrStamp = 0, this.stamp = 0;
  }
  /** Its props, attributes or state changed. */
  touch() {
    this.version++, this.attrStamp = lc(), this.mark();
  }
  /** Its subtree changed: it and its ancestors are described again (their styles are kept unless they changed). */
  mark() {
    const a = lc();
    for (let r = this; r instanceof le; r = r.parentNode) r.stamp = a;
  }
  /** Its children changed: its own style (`:empty`-like reads, `:has()` below) and every ancestor whose style asked what
   * lies below it (`:has()`, `selector.mjs`). Its descendants keep theirs: a sibling moving changes only the first and
   * last children's positions, which their own cache keys read. */
  touchWatchers() {
    this.version++, this.mark();
    for (let a = this.parentElement; a; a = a.parentElement) a.watchesDescendants && a.touch();
  }
  get nodeName() {
    return this.tagName.toUpperCase();
  }
  get parentElement() {
    return this.parentNode instanceof le ? this.parentNode : null;
  }
  get children() {
    return this.childNodes.filter((a) => a instanceof le);
  }
  get firstChild() {
    return this.childNodes[0] ?? null;
  }
  get isDocumentRoot() {
    return !!this.ownerDocument && this.ownerDocument.documentElement === this;
  }
  get className() {
    return typeof this.props.className == "string" ? this.props.className : "";
  }
  get classList() {
    const a = this.className;
    if (this.classCache?.name !== a) {
      const r = a.split(/\s+/).filter(Boolean);
      this.classCache = { name: a, list: r, set: new Set(r) };
    }
    return this.classCache.list;
  }
  /** The classes as a set, for selector matching. */
  get classSet() {
    return this.classList, this.classCache.set;
  }
  get textContent() {
    return this.childNodes.map((a) => a.textContent).join("");
  }
  get dataset() {
    const a = {};
    for (const [r, i] of Object.entries(this.props))
      r.startsWith("data-") && i != null && i !== !1 && (a[r.slice(5).replace(/-([a-z])/g, (o, u) => u.toUpperCase())] = String(i));
    return a;
  }
  /** The DOM attribute React would write for `name`, or null. */
  getAttribute(a) {
    const r = this.props;
    if (a === "class") return this.className || null;
    if (a === "id") return r.id != null ? String(r.id) : null;
    if (a === "style") return null;
    if (a === "open" && this.tagName === "details") return this.open ? "" : null;
    const o = r[a === "for" ? "htmlFor" : a === "tabindex" ? "tabIndex" : a];
    return o == null || typeof o == "function" ? null : typeof o == "boolean" ? a.startsWith("aria-") || a.startsWith("data-") ? String(o) : o ? "" : null : String(o);
  }
  hasAttribute(a) {
    return this.getAttribute(a) !== null;
  }
  appendChild(a) {
    return a.parentNode && a.parentNode.removeChild(a), a.parentNode = this, this.childNodes.push(a), this.touchWatchers(), a;
  }
  insertBefore(a, r) {
    a.parentNode && a.parentNode.removeChild(a);
    const i = this.childNodes.indexOf(r);
    return a.parentNode = this, i < 0 ? this.childNodes.push(a) : this.childNodes.splice(i, 0, a), this.touchWatchers(), a;
  }
  removeChild(a) {
    const r = this.childNodes.indexOf(a);
    return r >= 0 && this.childNodes.splice(r, 1), a.parentNode = null, this.touchWatchers(), a;
  }
  contains(a) {
    for (let r = a; r; r = r.parentNode) if (r === this) return !0;
    return !1;
  }
  matches(a) {
    return J0(this, a);
  }
  closest(a) {
    return Zm(this, a);
  }
  querySelectorAll(a) {
    return ur(this, a);
  }
  querySelector(a) {
    return ur(this, a)[0] ?? null;
  }
  /** Where the engine last laid this element out (`HostDocument.measure`); else, before its first layout, a box the
   * engine reported another way (the direct children of a scroll area, a pressed element); else a zero box. */
  getBoundingClientRect() {
    const a = this.ownerDocument?.measure?.(this) ?? this.ownerDocument?.itemBounds?.(this.id) ?? this.bounds;
    return a ? new ac(a.x, a.y, a.width, a.height) : new ac();
  }
  // The DOM's measurement properties, from the same boxes. An offset is from the parent's box (the nearest box the
  // engine lays this one out in); a scroll size is the box's own, as nothing is measured inside a scroller.
  get offsetWidth() {
    return this.getBoundingClientRect().width;
  }
  get offsetHeight() {
    return this.getBoundingClientRect().height;
  }
  get offsetLeft() {
    return this.getBoundingClientRect().x - (this.parentElement?.getBoundingClientRect().x ?? 0);
  }
  get offsetTop() {
    return this.getBoundingClientRect().y - (this.parentElement?.getBoundingClientRect().y ?? 0);
  }
  get offsetParent() {
    return this.parentElement;
  }
  get clientWidth() {
    return this.getBoundingClientRect().width;
  }
  get clientHeight() {
    return this.getBoundingClientRect().height;
  }
  get scrollWidth() {
    return this.getBoundingClientRect().width;
  }
  get scrollHeight() {
    return this.getBoundingClientRect().height;
  }
  getClientRects() {
    return [this.getBoundingClientRect()];
  }
  focus() {
    this.ownerDocument?.focus(this);
  }
  blur() {
    this.ownerDocument?.blur(this);
  }
  /** A field's text: what is being typed into it (`edit`, during the change event it causes), else its props'. */
  get value() {
    return this.edit ?? String(this.props.value ?? this.props.defaultValue ?? "");
  }
  set value(a) {
    this.edit = String(a);
  }
  /** A box's tick: what a click just made it (`ticked`, during the change event it causes), else its props'. */
  get checked() {
    return this.ticked ?? !!(this.props.checked ?? this.props.defaultChecked);
  }
  /** A `<details>`'s state: what a click on its summary last made it (`opened`, until its `open` prop changes), else its
   * props'. */
  get open() {
    return this.opened ?? !!this.props.open;
  }
  set checked(a) {
    this.ticked = !!a;
  }
  /** Selection in a field: the caret stays at the end of its text, and the one selection kept is all of it
   * (`selectedAll`: the next character typed replaces the text). `select()` focuses the field first, as WebKit and
   * Chromium do: a source that only selects (the tab strip's rename) expects the keyboard there. */
  select() {
    this.focus(), this.selectedAll = !0;
  }
  setSelectionRange(a, r) {
    this.selectedAll = a === 0 && r >= this.value.length && r > 0;
  }
  /** Asks the scroll area around this element to show it (`toGpui`, on the next frame: the engine scrolls by the
   * fewest pixels, as `{ inline: "nearest", block: "nearest" }`, whatever the options). */
  scrollIntoView() {
    this.ownerDocument && (this.ownerDocument.scrollTarget = this);
  }
  /** `element.style`: a write (`el.style.transform = ...`, `setProperty`) is kept on the element over its props'
   * `style` until the source writes that property again, and the next frame draws it, as in a page; a read is the
   * written value, else the props'. */
  get style() {
    if (this.styleView) return this.styleView;
    const a = this, r = (f) => String(f).startsWith("--") ? String(f) : String(f).replace(/-([a-z])/g, (d, p) => p.toUpperCase()), i = (f) => {
      const d = a.props.style?.[f];
      return d == null || typeof d == "boolean" ? "" : typeof d == "number" && d !== 0 ? `${d}px` : String(d);
    }, o = (f) => a.inline && f in a.inline ? a.inline[f] : i(f), u = (f, d) => {
      const p = d == null ? "" : String(d);
      o(f) !== p && (a.inline ??= {}, p === i(f) ? delete a.inline[f] : a.inline[f] = p, a.touch(), a.ownerDocument?.restyled());
    };
    return this.styleView = new Proxy({}, {
      get: (f, d) => {
        if (typeof d == "string")
          return d === "setProperty" ? (p, v) => u(r(p), v) : d === "removeProperty" ? (p) => {
            const v = o(r(p));
            return u(r(p), ""), v;
          } : d === "getPropertyValue" ? (p) => o(r(p)) : o(d);
      },
      set: (f, d, p) => (typeof d == "string" && u(d, p), !0)
    }), this.styleView;
  }
  /** What the cascade reads as this element's inline style: its props' `style` under what was written to `style`. */
  get inlineStyle() {
    return this.inline ? { ...this.props.style, ...this.inline } : this.props.style;
  }
  /** This element and what is in it, as this shim's own markup (`markup`), which `dangerouslySetInnerHTML` takes. */
  get outerHTML() {
    return Mf(this);
  }
  /** `outerHTML` without the attributes named in `omit` (by their DOM names), as the web's drag strips its copy. */
  copyMarkup(a = []) {
    return Mf(this, a);
  }
}
const Jm = Symbol("perch.stale-layout"), Wm = 3;
let Mi = !1;
function $m(n) {
  return () => {
    let a, r = !1;
    const i = (o) => {
      const u = Mi;
      Mi = o < Wm;
      try {
        a = n();
      } catch (f) {
        const d = f?.[Jm];
        if (!d) throw f;
        d.retries.push(() => {
          r || i(o + 1);
        });
      } finally {
        Mi = u;
      }
    };
    return i(0), () => {
      r = !0, typeof a == "function" && a();
    };
  };
}
const rc = "perch-dom:", F0 = /* @__PURE__ */ new Set(["children", "key", "ref", "dangerouslySetInnerHTML"]), I0 = { class: "className", for: "htmlFor", tabindex: "tabIndex" };
function Mf(n, a = []) {
  const r = new Set(a.map((o) => I0[o] ?? o)), i = (o) => {
    if (!(o instanceof le)) return { x: o.data, ...o.hidden ? { h: 1 } : {} };
    const u = {};
    for (const [f, d] of Object.entries(o.props))
      F0.has(f) || r.has(f) || d == null || typeof d == "function" || typeof d == "symbol" || (u[f] = d);
    return { t: o.tagName, p: u, c: o.childNodes.map(i), ...o.hidden ? { h: 1 } : {} };
  };
  return rc + JSON.stringify(i(n));
}
function P0(n, a) {
  if (typeof n != "string" || !n.startsWith(rc)) return null;
  let r;
  try {
    r = JSON.parse(n.slice(rc.length));
  } catch {
    return null;
  }
  const i = (u) => !!u && typeof u == "object" && !Array.isArray(u), o = (u) => {
    if (!i(u)) throw new Error("not a node");
    let f;
    if (typeof u.x == "string") f = new Fi(u.x);
    else {
      if (typeof u.t != "string" || !/^[a-z][a-z0-9-]*$/i.test(u.t) || !i(u.p) || !Array.isArray(u.c)) throw new Error("not an element");
      f = new le(u.t, u.p, a);
      for (const d of u.c) f.appendChild(o(d));
    }
    return f.hidden = u.h === 1, f;
  };
  try {
    return [o(r)];
  } catch {
    return null;
  }
}
class tb {
  observe() {
  }
  unobserve() {
  }
  disconnect() {
  }
}
class eb {
  constructor(a = {}) {
    this.map = new Map(Object.entries(a));
  }
  get length() {
    return this.map.size;
  }
  key(a) {
    return [...this.map.keys()][a] ?? null;
  }
  getItem(a) {
    return this.map.has(a) ? this.map.get(a) : null;
  }
  setItem(a, r) {
    this.map.set(a, String(r));
  }
  removeItem(a) {
    this.map.delete(a);
  }
  clear() {
    this.map.clear();
  }
}
function Af(n) {
  for (let a = n; a instanceof le; a = a.parentElement) a.touch();
}
class nb extends jc {
  constructor(a) {
    super(), this.perch = a, this.documentElement = new le("html", {}, this), this.body = new le("body", {}, this), this.documentElement.appendChild(this.body), this.activeElement = this.body, this.retries = [];
  }
  createElement(a) {
    return new le(a, {}, this);
  }
  /** `element`'s box as the engine last laid it out, or null before its first layout or without an engine that
   * reports boxes (`perch.bounds`). The first ask marks the element to be measured from the next frame on. Inside an
   * effect (`measured`) a box older than the tree, or none yet, puts the effect off until the next frame. */
  measure(a) {
    const r = this.perch?.bounds;
    if (typeof r != "function" || !this.measureKey) return null;
    a.measured || (a.measured = !0, a.touch(), this.restyled());
    const i = r(this.measureKey(a));
    if (Mi && (!i || this.stale?.())) throw { [Jm]: this };
    return i ?? null;
  }
  /** An element's `style` was written: the tree is described again once the writing script is done. */
  restyled() {
    this.restyling || (this.restyling = !0, queueMicrotask(() => {
      this.restyling = !1, this.afterCommit?.();
    }));
  }
  focus(a) {
    (this.activeElement !== a || !a.state.focus) && (this.activeElement && this.activeElement !== a && this.blur(this.activeElement), this.activeElement = a, a.state.focus = !0, a.state.pointerFocus = !1, Af(a), this.restyled()), this.perch?.focused?.(a);
  }
  blur(a) {
    a.state.focus = !1, Af(a), this.restyled(), this.activeElement === a && (this.activeElement = this.body);
  }
  querySelectorAll(a) {
    return ur(this.documentElement, a);
  }
  querySelector(a) {
    return this.querySelectorAll(a)[0] ?? null;
  }
  /** The element whose `id` prop is `id` (React's `useId` ids are not selectors). */
  getElementById(a) {
    return ur(this.documentElement, "*").find((r) => r.props?.id === a) ?? null;
  }
}
class ab extends jc {
  constructor(a, r) {
    super(), this.perch = a, this.document = r, this.location = { get hostname() {
      return a.hostname ?? "localhost";
    } };
  }
  get innerWidth() {
    return this.perch.viewport?.().width ?? 1e3;
  }
  get innerHeight() {
    return this.perch.viewport?.().height ?? 800;
  }
  setTimeout(a, r, ...i) {
    return globalThis.setTimeout(a, r, ...i);
  }
  clearTimeout(a) {
    return globalThis.clearTimeout(a);
  }
}
function Fm(n) {
  return {
    setTimeout: (a, r = 0, ...i) => n.setTimeout(() => a(...i), Math.max(0, Number(r) || 0)),
    clearTimeout: (a) => {
      a != null && n.clearTimeout(a);
    }
  };
}
const jf = Symbol.for("perch.react.globals");
function hn(n, a, r) {
  Object.defineProperty(n, a, { value: r, configurable: !0, writable: !0, enumerable: !1 });
}
function lb(n, a = globalThis) {
  const r = new nb(n), i = new ab(n, r);
  r.defaultView = i;
  const o = n.storage ?? new eb();
  if (typeof a.setTimeout != "function") {
    if (typeof n.setTimeout != "function") throw new Error("the engine has no setTimeout and the perch host gives none (perch.setTimeout)");
    const d = Fm(n);
    hn(a, "setTimeout", d.setTimeout), hn(a, "clearTimeout", d.clearTimeout);
  }
  typeof a.queueMicrotask != "function" && hn(a, "queueMicrotask", (d) => {
    Promise.resolve().then(d);
  }), hn(a, "requestAnimationFrame", (d) => a.setTimeout(() => d(Date.now()), 0)), hn(a, "cancelAnimationFrame", (d) => a.clearTimeout(d));
  const u = { document: r, window: i, localStorage: o, HTMLElement: le, Element: le };
  for (const d of Object.keys(u))
    Object.defineProperty(a, d, { get: () => a[jf]?.[d], configurable: !0, enumerable: !1 });
  a[jf] = u, hn(a, "DOMRect", ac), hn(a, "getComputedStyle", rb), typeof a.ResizeObserver != "function" && hn(a, "ResizeObserver", tb);
  const f = a.navigator && typeof a.navigator == "object" ? a.navigator : {};
  if (!f.clipboard && n.clipboard)
    try {
      hn(f, "clipboard", n.clipboard);
    } catch {
    }
  return a.navigator || hn(a, "navigator", f), { document: r, window: i, globals: u };
}
function rb(n) {
  const a = n?.ownerDocument?.computed?.(n) ?? {}, r = (i) => {
    const o = a[i];
    return typeof o == "string" || typeof o == "number" ? String(o) : "";
  };
  return new Proxy({}, {
    get: (i, o) => {
      if (typeof o == "string")
        return o === "getPropertyValue" ? (u) => r(String(u)) : r(o.replace(/[A-Z]/g, (u) => `-${u.toLowerCase()}`));
    }
  });
}
function ic(n, a = !1) {
  if (!(a ? n?.tagName === "input" && Im(n) : n?.tagName === "button" && !/^(button|reset)$/.test(String(n.props.type ?? "submit")) && !n.props.disabled)) return null;
  for (let i = n.parentElement; i; i = i.parentElement) if (i.tagName === "form") return i;
  return null;
}
const Im = (n) => n?.tagName === "textarea" || n?.tagName === "input" && /^(text|search|url|email|tel|password|number|)$/.test(String(n.props.type ?? ""));
//! Evaluated before anything else in the runtime bundle: React's scheduler reads `setTimeout` and `queueMicrotask`
//! once, when it loads, so an engine without them (QuickJS) gets the host's (`perch.setTimeout`) first.
const Of = globalThis.perch;
if (typeof globalThis.setTimeout != "function" && typeof Of?.setTimeout == "function") {
  const n = Fm(Of);
  globalThis.setTimeout = n.setTimeout, globalThis.clearTimeout = n.clearTimeout;
}
typeof globalThis.queueMicrotask != "function" && (globalThis.queueMicrotask = (n) => {
  Promise.resolve().then(n);
});
function Oc(n) {
  return n && n.__esModule && Object.prototype.hasOwnProperty.call(n, "default") ? n.default : n;
}
function ib(n) {
  if (Object.prototype.hasOwnProperty.call(n, "__esModule")) return n;
  var a = n.default;
  if (typeof a == "function") {
    var r = function i() {
      return this instanceof i ? Reflect.construct(a, arguments, this.constructor) : a.apply(this, arguments);
    };
    r.prototype = a.prototype;
  } else r = {};
  return Object.defineProperty(r, "__esModule", { value: !0 }), Object.keys(n).forEach(function(i) {
    var o = Object.getOwnPropertyDescriptor(n, i);
    Object.defineProperty(r, i, o.get ? o : {
      enumerable: !0,
      get: function() {
        return n[i];
      }
    });
  }), r;
}
var Us = { exports: {} }, vt = {};
/**
 * @license React
 * react.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var Rf;
function ob() {
  if (Rf) return vt;
  Rf = 1;
  var n = Symbol.for("react.transitional.element"), a = Symbol.for("react.portal"), r = Symbol.for("react.fragment"), i = Symbol.for("react.strict_mode"), o = Symbol.for("react.profiler"), u = Symbol.for("react.consumer"), f = Symbol.for("react.context"), d = Symbol.for("react.forward_ref"), p = Symbol.for("react.suspense"), v = Symbol.for("react.memo"), g = Symbol.for("react.lazy"), b = Symbol.for("react.activity"), h = Symbol.iterator;
  function S(M) {
    return M === null || typeof M != "object" ? null : (M = h && M[h] || M["@@iterator"], typeof M == "function" ? M : null);
  }
  var C = {
    isMounted: function() {
      return !1;
    },
    enqueueForceUpdate: function() {
    },
    enqueueReplaceState: function() {
    },
    enqueueSetState: function() {
    }
  }, E = Object.assign, T = {};
  function L(M, F, at) {
    this.props = M, this.context = F, this.refs = T, this.updater = at || C;
  }
  L.prototype.isReactComponent = {}, L.prototype.setState = function(M, F) {
    if (typeof M != "object" && typeof M != "function" && M != null)
      throw Error(
        "takes an object of state variables to update or a function which returns an object of state variables."
      );
    this.updater.enqueueSetState(this, M, F, "setState");
  }, L.prototype.forceUpdate = function(M) {
    this.updater.enqueueForceUpdate(this, M, "forceUpdate");
  };
  function N() {
  }
  N.prototype = L.prototype;
  function D(M, F, at) {
    this.props = M, this.context = F, this.refs = T, this.updater = at || C;
  }
  var Z = D.prototype = new N();
  Z.constructor = D, E(Z, L.prototype), Z.isPureReactComponent = !0;
  var J = Array.isArray;
  function R() {
  }
  var y = { H: null, A: null, T: null, S: null }, w = Object.prototype.hasOwnProperty;
  function x(M, F, at) {
    var lt = at.ref;
    return {
      $$typeof: n,
      type: M,
      key: F,
      ref: lt !== void 0 ? lt : null,
      props: at
    };
  }
  function k(M, F) {
    return x(M.type, F, M.props);
  }
  function z(M) {
    return typeof M == "object" && M !== null && M.$$typeof === n;
  }
  function O(M) {
    var F = { "=": "=0", ":": "=2" };
    return "$" + M.replace(/[=:]/g, function(at) {
      return F[at];
    });
  }
  var q = /\/+/g;
  function H(M, F) {
    return typeof M == "object" && M !== null && M.key != null ? O("" + M.key) : F.toString(36);
  }
  function V(M) {
    switch (M.status) {
      case "fulfilled":
        return M.value;
      case "rejected":
        throw M.reason;
      default:
        switch (typeof M.status == "string" ? M.then(R, R) : (M.status = "pending", M.then(
          function(F) {
            M.status === "pending" && (M.status = "fulfilled", M.value = F);
          },
          function(F) {
            M.status === "pending" && (M.status = "rejected", M.reason = F);
          }
        )), M.status) {
          case "fulfilled":
            return M.value;
          case "rejected":
            throw M.reason;
        }
    }
    throw M;
  }
  function j(M, F, at, lt, ut) {
    var ft = typeof M;
    (ft === "undefined" || ft === "boolean") && (M = null);
    var St = !1;
    if (M === null) St = !0;
    else
      switch (ft) {
        case "bigint":
        case "string":
        case "number":
          St = !0;
          break;
        case "object":
          switch (M.$$typeof) {
            case n:
            case a:
              St = !0;
              break;
            case g:
              return St = M._init, j(
                St(M._payload),
                F,
                at,
                lt,
                ut
              );
          }
      }
    if (St)
      return ut = ut(M), St = lt === "" ? "." + H(M, 0) : lt, J(ut) ? (at = "", St != null && (at = St.replace(q, "$&/") + "/"), j(ut, F, at, "", function(rn) {
        return rn;
      })) : ut != null && (z(ut) && (ut = k(
        ut,
        at + (ut.key == null || M && M.key === ut.key ? "" : ("" + ut.key).replace(
          q,
          "$&/"
        ) + "/") + St
      )), F.push(ut)), 1;
    St = 0;
    var $t = lt === "" ? "." : lt + ":";
    if (J(M))
      for (var gt = 0; gt < M.length; gt++)
        lt = M[gt], ft = $t + H(lt, gt), St += j(
          lt,
          F,
          at,
          ft,
          ut
        );
    else if (gt = S(M), typeof gt == "function")
      for (M = gt.call(M), gt = 0; !(lt = M.next()).done; )
        lt = lt.value, ft = $t + H(lt, gt++), St += j(
          lt,
          F,
          at,
          ft,
          ut
        );
    else if (ft === "object") {
      if (typeof M.then == "function")
        return j(
          V(M),
          F,
          at,
          lt,
          ut
        );
      throw F = String(M), Error(
        "Objects are not valid as a React child (found: " + (F === "[object Object]" ? "object with keys {" + Object.keys(M).join(", ") + "}" : F) + "). If you meant to render a collection of children, use an array instead."
      );
    }
    return St;
  }
  function G(M, F, at) {
    if (M == null) return M;
    var lt = [], ut = 0;
    return j(M, lt, "", "", function(ft) {
      return F.call(at, ft, ut++);
    }), lt;
  }
  function $(M) {
    if (M._status === -1) {
      var F = M._result;
      F = F(), F.then(
        function(at) {
          (M._status === 0 || M._status === -1) && (M._status = 1, M._result = at);
        },
        function(at) {
          (M._status === 0 || M._status === -1) && (M._status = 2, M._result = at);
        }
      ), M._status === -1 && (M._status = 0, M._result = F);
    }
    if (M._status === 1) return M._result.default;
    throw M._result;
  }
  var Q = typeof reportError == "function" ? reportError : function(M) {
    if (typeof window == "object" && typeof window.ErrorEvent == "function") {
      var F = new window.ErrorEvent("error", {
        bubbles: !0,
        cancelable: !0,
        message: typeof M == "object" && M !== null && typeof M.message == "string" ? String(M.message) : String(M),
        error: M
      });
      if (!window.dispatchEvent(F)) return;
    } else if (typeof process == "object" && typeof process.emit == "function") {
      process.emit("uncaughtException", M);
      return;
    }
    console.error(M);
  }, W = {
    map: G,
    forEach: function(M, F, at) {
      G(
        M,
        function() {
          F.apply(this, arguments);
        },
        at
      );
    },
    count: function(M) {
      var F = 0;
      return G(M, function() {
        F++;
      }), F;
    },
    toArray: function(M) {
      return G(M, function(F) {
        return F;
      }) || [];
    },
    only: function(M) {
      if (!z(M))
        throw Error(
          "React.Children.only expected to receive a single React element child."
        );
      return M;
    }
  };
  return vt.Activity = b, vt.Children = W, vt.Component = L, vt.Fragment = r, vt.Profiler = o, vt.PureComponent = D, vt.StrictMode = i, vt.Suspense = p, vt.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE = y, vt.__COMPILER_RUNTIME = {
    __proto__: null,
    c: function(M) {
      return y.H.useMemoCache(M);
    }
  }, vt.cache = function(M) {
    return function() {
      return M.apply(null, arguments);
    };
  }, vt.cacheSignal = function() {
    return null;
  }, vt.cloneElement = function(M, F, at) {
    if (M == null)
      throw Error(
        "The argument must be a React element, but you passed " + M + "."
      );
    var lt = E({}, M.props), ut = M.key;
    if (F != null)
      for (ft in F.key !== void 0 && (ut = "" + F.key), F)
        !w.call(F, ft) || ft === "key" || ft === "__self" || ft === "__source" || ft === "ref" && F.ref === void 0 || (lt[ft] = F[ft]);
    var ft = arguments.length - 2;
    if (ft === 1) lt.children = at;
    else if (1 < ft) {
      for (var St = Array(ft), $t = 0; $t < ft; $t++)
        St[$t] = arguments[$t + 2];
      lt.children = St;
    }
    return x(M.type, ut, lt);
  }, vt.createContext = function(M) {
    return M = {
      $$typeof: f,
      _currentValue: M,
      _currentValue2: M,
      _threadCount: 0,
      Provider: null,
      Consumer: null
    }, M.Provider = M, M.Consumer = {
      $$typeof: u,
      _context: M
    }, M;
  }, vt.createElement = function(M, F, at) {
    var lt, ut = {}, ft = null;
    if (F != null)
      for (lt in F.key !== void 0 && (ft = "" + F.key), F)
        w.call(F, lt) && lt !== "key" && lt !== "__self" && lt !== "__source" && (ut[lt] = F[lt]);
    var St = arguments.length - 2;
    if (St === 1) ut.children = at;
    else if (1 < St) {
      for (var $t = Array(St), gt = 0; gt < St; gt++)
        $t[gt] = arguments[gt + 2];
      ut.children = $t;
    }
    if (M && M.defaultProps)
      for (lt in St = M.defaultProps, St)
        ut[lt] === void 0 && (ut[lt] = St[lt]);
    return x(M, ft, ut);
  }, vt.createRef = function() {
    return { current: null };
  }, vt.forwardRef = function(M) {
    return { $$typeof: d, render: M };
  }, vt.isValidElement = z, vt.lazy = function(M) {
    return {
      $$typeof: g,
      _payload: { _status: -1, _result: M },
      _init: $
    };
  }, vt.memo = function(M, F) {
    return {
      $$typeof: v,
      type: M,
      compare: F === void 0 ? null : F
    };
  }, vt.startTransition = function(M) {
    var F = y.T, at = {};
    y.T = at;
    try {
      var lt = M(), ut = y.S;
      ut !== null && ut(at, lt), typeof lt == "object" && lt !== null && typeof lt.then == "function" && lt.then(R, Q);
    } catch (ft) {
      Q(ft);
    } finally {
      F !== null && at.types !== null && (F.types = at.types), y.T = F;
    }
  }, vt.unstable_useCacheRefresh = function() {
    return y.H.useCacheRefresh();
  }, vt.use = function(M) {
    return y.H.use(M);
  }, vt.useActionState = function(M, F, at) {
    return y.H.useActionState(M, F, at);
  }, vt.useCallback = function(M, F) {
    return y.H.useCallback(M, F);
  }, vt.useContext = function(M) {
    return y.H.useContext(M);
  }, vt.useDebugValue = function() {
  }, vt.useDeferredValue = function(M, F) {
    return y.H.useDeferredValue(M, F);
  }, vt.useEffect = function(M, F) {
    return y.H.useEffect(M, F);
  }, vt.useEffectEvent = function(M) {
    return y.H.useEffectEvent(M);
  }, vt.useId = function() {
    return y.H.useId();
  }, vt.useImperativeHandle = function(M, F, at) {
    return y.H.useImperativeHandle(M, F, at);
  }, vt.useInsertionEffect = function(M, F) {
    return y.H.useInsertionEffect(M, F);
  }, vt.useLayoutEffect = function(M, F) {
    return y.H.useLayoutEffect(M, F);
  }, vt.useMemo = function(M, F) {
    return y.H.useMemo(M, F);
  }, vt.useOptimistic = function(M, F) {
    return y.H.useOptimistic(M, F);
  }, vt.useReducer = function(M, F, at) {
    return y.H.useReducer(M, F, at);
  }, vt.useRef = function(M) {
    return y.H.useRef(M);
  }, vt.useState = function(M) {
    return y.H.useState(M);
  }, vt.useSyncExternalStore = function(M, F, at) {
    return y.H.useSyncExternalStore(
      M,
      F,
      at
    );
  }, vt.useTransition = function() {
    return y.H.useTransition();
  }, vt.version = "19.2.8", vt;
}
var Df;
function sb() {
  return Df || (Df = 1, Us.exports = ob()), Us.exports;
}
var B = sb();
const Pm = /* @__PURE__ */ Oc(B), cb = /* @__PURE__ */ Cc({
  __proto__: null,
  default: Pm
}, [B]);
//! "react" as the runtime bundles it, for its own code, the stock screens and every screen's `react` import: React
//! itself, with `useEffect` and `useLayoutEffect` run through `measured` (`dom.mjs`), so an effect that measures a
//! box the engine has not laid out yet runs again once it has (layout readback).
const ub = Pm ?? cb;
function bt(n, a) {
  return B.useEffect($m(n), a);
}
function Da(n, a) {
  return B.useLayoutEffect($m(n), a);
}
const db = /* @__PURE__ */ Cc({
  __proto__: null,
  default: ub,
  useEffect: bt,
  useLayoutEffect: Da
}, [B]);
var qs = { exports: {} }, tr = {};
/**
 * @license React
 * react-jsx-runtime.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var Hf;
function fb() {
  if (Hf) return tr;
  Hf = 1;
  var n = Symbol.for("react.transitional.element"), a = Symbol.for("react.fragment");
  function r(i, o, u) {
    var f = null;
    if (u !== void 0 && (f = "" + u), o.key !== void 0 && (f = "" + o.key), "key" in o) {
      u = {};
      for (var d in o)
        d !== "key" && (u[d] = o[d]);
    } else u = o;
    return o = u.ref, {
      $$typeof: n,
      type: i,
      key: f,
      ref: o !== void 0 ? o : null,
      props: u
    };
  }
  return tr.Fragment = a, tr.jsx = r, tr.jsxs = r, tr;
}
var Bf;
function mb() {
  return Bf || (Bf = 1, qs.exports = fb()), qs.exports;
}
var P = mb();
const pb = /* @__PURE__ */ Oc(P), _2 = /* @__PURE__ */ Cc({
  __proto__: null,
  default: pb
}, [P]);
var Ls = { exports: {} }, Gs = { exports: {} };
const hb = /* @__PURE__ */ ib(db);
var Ys = { exports: {} }, Vs = {};
/**
 * @license React
 * scheduler.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var Uf;
function gb() {
  return Uf || (Uf = 1, (function(n) {
    function a(j, G) {
      var $ = j.length;
      j.push(G);
      t: for (; 0 < $; ) {
        var Q = $ - 1 >>> 1, W = j[Q];
        if (0 < o(W, G))
          j[Q] = G, j[$] = W, $ = Q;
        else break t;
      }
    }
    function r(j) {
      return j.length === 0 ? null : j[0];
    }
    function i(j) {
      if (j.length === 0) return null;
      var G = j[0], $ = j.pop();
      if ($ !== G) {
        j[0] = $;
        t: for (var Q = 0, W = j.length, M = W >>> 1; Q < M; ) {
          var F = 2 * (Q + 1) - 1, at = j[F], lt = F + 1, ut = j[lt];
          if (0 > o(at, $))
            lt < W && 0 > o(ut, at) ? (j[Q] = ut, j[lt] = $, Q = lt) : (j[Q] = at, j[F] = $, Q = F);
          else if (lt < W && 0 > o(ut, $))
            j[Q] = ut, j[lt] = $, Q = lt;
          else break t;
        }
      }
      return G;
    }
    function o(j, G) {
      var $ = j.sortIndex - G.sortIndex;
      return $ !== 0 ? $ : j.id - G.id;
    }
    if (n.unstable_now = void 0, typeof performance == "object" && typeof performance.now == "function") {
      var u = performance;
      n.unstable_now = function() {
        return u.now();
      };
    } else {
      var f = Date, d = f.now();
      n.unstable_now = function() {
        return f.now() - d;
      };
    }
    var p = [], v = [], g = 1, b = null, h = 3, S = !1, C = !1, E = !1, T = !1, L = typeof setTimeout == "function" ? setTimeout : null, N = typeof clearTimeout == "function" ? clearTimeout : null, D = typeof setImmediate < "u" ? setImmediate : null;
    function Z(j) {
      for (var G = r(v); G !== null; ) {
        if (G.callback === null) i(v);
        else if (G.startTime <= j)
          i(v), G.sortIndex = G.expirationTime, a(p, G);
        else break;
        G = r(v);
      }
    }
    function J(j) {
      if (E = !1, Z(j), !C)
        if (r(p) !== null)
          C = !0, R || (R = !0, O());
        else {
          var G = r(v);
          G !== null && V(J, G.startTime - j);
        }
    }
    var R = !1, y = -1, w = 5, x = -1;
    function k() {
      return T ? !0 : !(n.unstable_now() - x < w);
    }
    function z() {
      if (T = !1, R) {
        var j = n.unstable_now();
        x = j;
        var G = !0;
        try {
          t: {
            C = !1, E && (E = !1, N(y), y = -1), S = !0;
            var $ = h;
            try {
              e: {
                for (Z(j), b = r(p); b !== null && !(b.expirationTime > j && k()); ) {
                  var Q = b.callback;
                  if (typeof Q == "function") {
                    b.callback = null, h = b.priorityLevel;
                    var W = Q(
                      b.expirationTime <= j
                    );
                    if (j = n.unstable_now(), typeof W == "function") {
                      b.callback = W, Z(j), G = !0;
                      break e;
                    }
                    b === r(p) && i(p), Z(j);
                  } else i(p);
                  b = r(p);
                }
                if (b !== null) G = !0;
                else {
                  var M = r(v);
                  M !== null && V(
                    J,
                    M.startTime - j
                  ), G = !1;
                }
              }
              break t;
            } finally {
              b = null, h = $, S = !1;
            }
            G = void 0;
          }
        } finally {
          G ? O() : R = !1;
        }
      }
    }
    var O;
    if (typeof D == "function")
      O = function() {
        D(z);
      };
    else if (typeof MessageChannel < "u") {
      var q = new MessageChannel(), H = q.port2;
      q.port1.onmessage = z, O = function() {
        H.postMessage(null);
      };
    } else
      O = function() {
        L(z, 0);
      };
    function V(j, G) {
      y = L(function() {
        j(n.unstable_now());
      }, G);
    }
    n.unstable_IdlePriority = 5, n.unstable_ImmediatePriority = 1, n.unstable_LowPriority = 4, n.unstable_NormalPriority = 3, n.unstable_Profiling = null, n.unstable_UserBlockingPriority = 2, n.unstable_cancelCallback = function(j) {
      j.callback = null;
    }, n.unstable_forceFrameRate = function(j) {
      0 > j || 125 < j ? console.error(
        "forceFrameRate takes a positive int between 0 and 125, forcing frame rates higher than 125 fps is not supported"
      ) : w = 0 < j ? Math.floor(1e3 / j) : 5;
    }, n.unstable_getCurrentPriorityLevel = function() {
      return h;
    }, n.unstable_next = function(j) {
      switch (h) {
        case 1:
        case 2:
        case 3:
          var G = 3;
          break;
        default:
          G = h;
      }
      var $ = h;
      h = G;
      try {
        return j();
      } finally {
        h = $;
      }
    }, n.unstable_requestPaint = function() {
      T = !0;
    }, n.unstable_runWithPriority = function(j, G) {
      switch (j) {
        case 1:
        case 2:
        case 3:
        case 4:
        case 5:
          break;
        default:
          j = 3;
      }
      var $ = h;
      h = j;
      try {
        return G();
      } finally {
        h = $;
      }
    }, n.unstable_scheduleCallback = function(j, G, $) {
      var Q = n.unstable_now();
      switch (typeof $ == "object" && $ !== null ? ($ = $.delay, $ = typeof $ == "number" && 0 < $ ? Q + $ : Q) : $ = Q, j) {
        case 1:
          var W = -1;
          break;
        case 2:
          W = 250;
          break;
        case 5:
          W = 1073741823;
          break;
        case 4:
          W = 1e4;
          break;
        default:
          W = 5e3;
      }
      return W = $ + W, j = {
        id: g++,
        callback: G,
        priorityLevel: j,
        startTime: $,
        expirationTime: W,
        sortIndex: -1
      }, $ > Q ? (j.sortIndex = $, a(v, j), r(p) === null && j === r(v) && (E ? (N(y), y = -1) : E = !0, V(J, $ - Q))) : (j.sortIndex = W, a(p, j), C || S || (C = !0, R || (R = !0, O()))), j;
    }, n.unstable_shouldYield = k, n.unstable_wrapCallback = function(j) {
      var G = h;
      return function() {
        var $ = h;
        h = G;
        try {
          return j.apply(this, arguments);
        } finally {
          h = $;
        }
      };
    }, n.unstable_recoverFromCut = function() {
      !S && !R || (S = !1, b = null, C = !1, R = !1, r(p) !== null && (C = !0, R = !0, O()));
    };
  })(Vs)), Vs;
}
var qf;
function tp() {
  return qf || (qf = 1, Ys.exports = gb()), Ys.exports;
}
/**
 * @license React
 * react-reconciler.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var Lf;
function bb() {
  return Lf || (Lf = 1, (function(n) {
    n.exports = function(a) {
      function r(t, e, l, s) {
        return new Zh(t, e, l, s);
      }
      function i() {
      }
      function o(t) {
        var e = "https://react.dev/errors/" + t;
        if (1 < arguments.length) {
          e += "?args[]=" + encodeURIComponent(arguments[1]);
          for (var l = 2; l < arguments.length; l++)
            e += "&args[]=" + encodeURIComponent(arguments[l]);
        }
        return "Minified React error #" + t + "; visit " + e + " for the full message or use the non-minified dev environment for full errors and additional helpful warnings.";
      }
      function u(t) {
        var e = t, l = t;
        if (t.alternate) for (; e.return; ) e = e.return;
        else {
          t = e;
          do
            e = t, (e.flags & 4098) !== 0 && (l = e.return), t = e.return;
          while (t);
        }
        return e.tag === 3 ? l : null;
      }
      function f(t) {
        if (u(t) !== t)
          throw Error(o(188));
      }
      function d(t) {
        var e = t.alternate;
        if (!e) {
          if (e = u(t), e === null) throw Error(o(188));
          return e !== t ? null : t;
        }
        for (var l = t, s = e; ; ) {
          var c = l.return;
          if (c === null) break;
          var m = c.alternate;
          if (m === null) {
            if (s = c.return, s !== null) {
              l = s;
              continue;
            }
            break;
          }
          if (c.child === m.child) {
            for (m = c.child; m; ) {
              if (m === l) return f(c), t;
              if (m === s) return f(c), e;
              m = m.sibling;
            }
            throw Error(o(188));
          }
          if (l.return !== s.return) l = c, s = m;
          else {
            for (var _ = !1, A = c.child; A; ) {
              if (A === l) {
                _ = !0, l = c, s = m;
                break;
              }
              if (A === s) {
                _ = !0, s = c, l = m;
                break;
              }
              A = A.sibling;
            }
            if (!_) {
              for (A = m.child; A; ) {
                if (A === l) {
                  _ = !0, l = m, s = c;
                  break;
                }
                if (A === s) {
                  _ = !0, s = m, l = c;
                  break;
                }
                A = A.sibling;
              }
              if (!_) throw Error(o(189));
            }
          }
          if (l.alternate !== s) throw Error(o(190));
        }
        if (l.tag !== 3) throw Error(o(188));
        return l.stateNode.current === l ? t : e;
      }
      function p(t) {
        var e = t.tag;
        if (e === 5 || e === 26 || e === 27 || e === 6) return t;
        for (t = t.child; t !== null; ) {
          if (e = p(t), e !== null) return e;
          t = t.sibling;
        }
        return null;
      }
      function v(t) {
        var e = t.tag;
        if (e === 5 || e === 26 || e === 27 || e === 6) return t;
        for (t = t.child; t !== null; ) {
          if (t.tag !== 4 && (e = v(t), e !== null))
            return e;
          t = t.sibling;
        }
        return null;
      }
      function g(t) {
        return t === null || typeof t != "object" ? null : (t = Zd && t[Zd] || t["@@iterator"], typeof t == "function" ? t : null);
      }
      function b(t) {
        if (t == null) return null;
        if (typeof t == "function")
          return t.$$typeof === Ih ? null : t.displayName || t.name || null;
        if (typeof t == "string") return t;
        switch (t) {
          case Va:
            return "Fragment";
          case ls:
            return "Profiler";
          case Kd:
            return "StrictMode";
          case is:
            return "Suspense";
          case os:
            return "SuspenseList";
          case cs:
            return "Activity";
        }
        if (typeof t == "object")
          switch (t.$$typeof) {
            case Ya:
              return "Portal";
            case Xn:
              return t.displayName || "Context";
            case Xd:
              return (t._context.displayName || "Context") + ".Consumer";
            case rs:
              var e = t.render;
              return t = t.displayName, t || (t = e.displayName || e.name || "", t = t !== "" ? "ForwardRef(" + t + ")" : "ForwardRef"), t;
            case ss:
              return e = t.displayName || null, e !== null ? e : b(t.type) || "Memo";
            case Zn:
              e = t._payload, t = t._init;
              try {
                return b(t(e));
              } catch {
              }
          }
        return null;
      }
      function h(t) {
        return { current: t };
      }
      function S(t) {
        0 > Xa || (t.current = hs[Xa], hs[Xa] = null, Xa--);
      }
      function C(t, e) {
        Xa++, hs[Xa] = t.current, t.current = e;
      }
      function E(t) {
        return t >>>= 0, t === 0 ? 32 : 31 - (z0(t) / N0 | 0) | 0;
      }
      function T(t) {
        var e = t & 42;
        if (e !== 0) return e;
        switch (t & -t) {
          case 1:
            return 1;
          case 2:
            return 2;
          case 4:
            return 4;
          case 8:
            return 8;
          case 16:
            return 16;
          case 32:
            return 32;
          case 64:
            return 64;
          case 128:
            return 128;
          case 256:
          case 512:
          case 1024:
          case 2048:
          case 4096:
          case 8192:
          case 16384:
          case 32768:
          case 65536:
          case 131072:
            return t & 261888;
          case 262144:
          case 524288:
          case 1048576:
          case 2097152:
            return t & 3932160;
          case 4194304:
          case 8388608:
          case 16777216:
          case 33554432:
            return t & 62914560;
          case 67108864:
            return 67108864;
          case 134217728:
            return 134217728;
          case 268435456:
            return 268435456;
          case 536870912:
            return 536870912;
          case 1073741824:
            return 0;
          default:
            return t;
        }
      }
      function L(t, e, l) {
        var s = t.pendingLanes;
        if (s === 0) return 0;
        var c = 0, m = t.suspendedLanes, _ = t.pingedLanes;
        t = t.warmLanes;
        var A = s & 134217727;
        return A !== 0 ? (s = A & ~m, s !== 0 ? c = T(s) : (_ &= A, _ !== 0 ? c = T(_) : l || (l = A & ~t, l !== 0 && (c = T(l))))) : (A = s & ~m, A !== 0 ? c = T(A) : _ !== 0 ? c = T(_) : l || (l = s & ~t, l !== 0 && (c = T(l)))), c === 0 ? 0 : e !== 0 && e !== c && (e & m) === 0 && (m = c & -c, l = e & -e, m >= l || m === 32 && (l & 4194048) !== 0) ? e : c;
      }
      function N(t, e) {
        return (t.pendingLanes & ~(t.suspendedLanes & ~t.pingedLanes) & e) === 0;
      }
      function D(t, e) {
        switch (t) {
          case 1:
          case 2:
          case 4:
          case 8:
          case 64:
            return e + 250;
          case 16:
          case 32:
          case 128:
          case 256:
          case 512:
          case 1024:
          case 2048:
          case 4096:
          case 8192:
          case 16384:
          case 32768:
          case 65536:
          case 131072:
          case 262144:
          case 524288:
          case 1048576:
          case 2097152:
            return e + 5e3;
          case 4194304:
          case 8388608:
          case 16777216:
          case 33554432:
            return -1;
          case 67108864:
          case 134217728:
          case 268435456:
          case 536870912:
          case 1073741824:
            return -1;
          default:
            return -1;
        }
      }
      function Z() {
        var t = Ir;
        return Ir <<= 1, (Ir & 62914560) === 0 && (Ir = 4194304), t;
      }
      function J(t) {
        for (var e = [], l = 0; 31 > l; l++) e.push(t);
        return e;
      }
      function R(t, e) {
        t.pendingLanes |= e, e !== 268435456 && (t.suspendedLanes = 0, t.pingedLanes = 0, t.warmLanes = 0);
      }
      function y(t, e, l, s, c, m) {
        var _ = t.pendingLanes;
        t.pendingLanes = l, t.suspendedLanes = 0, t.pingedLanes = 0, t.warmLanes = 0, t.expiredLanes &= l, t.entangledLanes &= l, t.errorRecoveryDisabledLanes &= l, t.shellSuspendCounter = 0;
        var A = t.entanglements, X = t.expirationTimes, I = t.hiddenUpdates;
        for (l = _ & ~l; 0 < l; ) {
          var nt = 31 - De(l), tt = 1 << nt;
          A[nt] = 0, X[nt] = -1;
          var it = I[nt];
          if (it !== null)
            for (I[nt] = null, nt = 0; nt < it.length; nt++) {
              var xt = it[nt];
              xt !== null && (xt.lane &= -536870913);
            }
          l &= ~tt;
        }
        s !== 0 && w(t, s, 0), m !== 0 && c === 0 && t.tag !== 0 && (t.suspendedLanes |= m & ~(_ & ~e));
      }
      function w(t, e, l) {
        t.pendingLanes |= e, t.suspendedLanes &= ~e;
        var s = 31 - De(e);
        t.entangledLanes |= e, t.entanglements[s] = t.entanglements[s] | 1073741824 | l & 261930;
      }
      function x(t, e) {
        var l = t.entangledLanes |= e;
        for (t = t.entanglements; l; ) {
          var s = 31 - De(l), c = 1 << s;
          c & e | t[s] & e && (t[s] |= e), l &= ~c;
        }
      }
      function k(t, e) {
        var l = e & -e;
        return l = (l & 42) !== 0 ? 1 : z(l), (l & (t.suspendedLanes | e)) !== 0 ? 0 : l;
      }
      function z(t) {
        switch (t) {
          case 2:
            t = 1;
            break;
          case 8:
            t = 4;
            break;
          case 32:
            t = 16;
            break;
          case 256:
          case 512:
          case 1024:
          case 2048:
          case 4096:
          case 8192:
          case 16384:
          case 32768:
          case 65536:
          case 131072:
          case 262144:
          case 524288:
          case 1048576:
          case 2097152:
          case 4194304:
          case 8388608:
          case 16777216:
          case 33554432:
            t = 128;
            break;
          case 268435456:
            t = 134217728;
            break;
          default:
            t = 0;
        }
        return t;
      }
      function O(t) {
        return t &= -t, 2 < t ? 8 < t ? (t & 134217727) !== 0 ? 32 : 268435456 : 8 : 2;
      }
      function q(t) {
        if (typeof j0 == "function" && O0(t), He && typeof He.setStrictMode == "function")
          try {
            He.setStrictMode(Gl, t);
          } catch {
          }
      }
      function H(t, e) {
        return t === e && (t !== 0 || 1 / t === 1 / e) || t !== t && e !== e;
      }
      function V(t) {
        if (vs === void 0)
          try {
            throw Error();
          } catch (l) {
            var e = l.stack.trim().match(/\n( *(at )?)/);
            vs = e && e[1] || "", xf = -1 < l.stack.indexOf(`
    at`) ? " (<anonymous>)" : -1 < l.stack.indexOf("@") ? "@unknown:0:0" : "";
          }
        return `
` + vs + t + xf;
      }
      function j(t, e) {
        if (!t || ys) return "";
        ys = !0;
        var l = Error.prepareStackTrace;
        Error.prepareStackTrace = void 0;
        try {
          var s = {
            DetermineComponentFrameRoot: function() {
              try {
                if (e) {
                  var tt = function() {
                    throw Error();
                  };
                  if (Object.defineProperty(tt.prototype, "props", {
                    set: function() {
                      throw Error();
                    }
                  }), typeof Reflect == "object" && Reflect.construct) {
                    try {
                      Reflect.construct(tt, []);
                    } catch (xt) {
                      var it = xt;
                    }
                    Reflect.construct(t, [], tt);
                  } else {
                    try {
                      tt.call();
                    } catch (xt) {
                      it = xt;
                    }
                    t.call(tt.prototype);
                  }
                } else {
                  try {
                    throw Error();
                  } catch (xt) {
                    it = xt;
                  }
                  (tt = t()) && typeof tt.catch == "function" && tt.catch(function() {
                  });
                }
              } catch (xt) {
                if (xt && it && typeof xt.stack == "string")
                  return [xt.stack, it.stack];
              }
              return [null, null];
            }
          };
          s.DetermineComponentFrameRoot.displayName = "DetermineComponentFrameRoot";
          var c = Object.getOwnPropertyDescriptor(
            s.DetermineComponentFrameRoot,
            "name"
          );
          c && c.configurable && Object.defineProperty(
            s.DetermineComponentFrameRoot,
            "name",
            { value: "DetermineComponentFrameRoot" }
          );
          var m = s.DetermineComponentFrameRoot(), _ = m[0], A = m[1];
          if (_ && A) {
            var X = _.split(`
`), I = A.split(`
`);
            for (c = s = 0; s < X.length && !X[s].includes("DetermineComponentFrameRoot"); )
              s++;
            for (; c < I.length && !I[c].includes(
              "DetermineComponentFrameRoot"
            ); )
              c++;
            if (s === X.length || c === I.length)
              for (s = X.length - 1, c = I.length - 1; 1 <= s && 0 <= c && X[s] !== I[c]; )
                c--;
            for (; 1 <= s && 0 <= c; s--, c--)
              if (X[s] !== I[c]) {
                if (s !== 1 || c !== 1)
                  do
                    if (s--, c--, 0 > c || X[s] !== I[c]) {
                      var nt = `
` + X[s].replace(" at new ", " at ");
                      return t.displayName && nt.includes("<anonymous>") && (nt = nt.replace("<anonymous>", t.displayName)), nt;
                    }
                  while (1 <= s && 0 <= c);
                break;
              }
          }
        } finally {
          ys = !1, Error.prepareStackTrace = l;
        }
        return (l = t ? t.displayName || t.name : "") ? V(l) : "";
      }
      function G(t, e) {
        switch (t.tag) {
          case 26:
          case 27:
          case 5:
            return V(t.type);
          case 16:
            return V("Lazy");
          case 13:
            return t.child !== e && e !== null ? V("Suspense Fallback") : V("Suspense");
          case 19:
            return V("SuspenseList");
          case 0:
          case 15:
            return j(t.type, !1);
          case 11:
            return j(t.type.render, !1);
          case 1:
            return j(t.type, !0);
          case 31:
            return V("Activity");
          default:
            return "";
        }
      }
      function $(t) {
        try {
          var e = "", l = null;
          do
            e += G(t, l), l = t, t = t.return;
          while (t);
          return e;
        } catch (s) {
          return `
Error generating stack: ` + s.message + `
` + s.stack;
        }
      }
      function Q(t, e) {
        if (typeof t == "object" && t !== null) {
          var l = wf.get(t);
          return l !== void 0 ? l : (e = {
            value: t,
            source: e,
            stack: $(e)
          }, wf.set(t, e), e);
        }
        return {
          value: t,
          source: e,
          stack: $(e)
        };
      }
      function W(t, e) {
        Ja[Wa++] = Yl, Ja[Wa++] = ti, ti = t, Yl = e;
      }
      function M(t, e, l) {
        Ve[Qe++] = mn, Ve[Qe++] = pn, Ve[Qe++] = Jn, Jn = t;
        var s = mn;
        t = pn;
        var c = 32 - De(s) - 1;
        s &= ~(1 << c), l += 1;
        var m = 32 - De(e) + c;
        if (30 < m) {
          var _ = c - c % 5;
          m = (s & (1 << _) - 1).toString(32), s >>= _, c -= _, mn = 1 << 32 - De(e) + c | l << c | s, pn = m + t;
        } else
          mn = 1 << m | l << c | s, pn = t;
      }
      function F(t) {
        t.return !== null && (W(t, 1), M(t, 1, 0));
      }
      function at(t) {
        for (; t === ti; )
          ti = Ja[--Wa], Ja[Wa] = null, Yl = Ja[--Wa], Ja[Wa] = null;
        for (; t === Jn; )
          Jn = Ve[--Qe], Ve[Qe] = null, pn = Ve[--Qe], Ve[Qe] = null, mn = Ve[--Qe], Ve[Qe] = null;
      }
      function lt(t, e) {
        Ve[Qe++] = mn, Ve[Qe++] = pn, Ve[Qe++] = Jn, mn = e.id, pn = e.overflow, Jn = t;
      }
      function ut(t, e) {
        C(Wn, e), C(Vl, t), C(fe, null), t = eg(e), S(fe), C(fe, t);
      }
      function ft() {
        S(fe), S(Vl), S(Wn);
      }
      function St(t) {
        t.memoizedState !== null && C(ei, t);
        var e = fe.current, l = ng(e, t.type);
        e !== l && (C(Vl, t), C(fe, l));
      }
      function $t(t) {
        Vl.current === t && (S(fe), S(Vl)), ei.current === t && (S(ei), En ? ka._currentValue = Qa : ka._currentValue2 = Qa);
      }
      function gt(t) {
        var e = Error(
          o(
            418,
            1 < arguments.length && arguments[1] !== void 0 && arguments[1] ? "text" : "HTML",
            ""
          )
        );
        throw ma(Q(e, t)), xs;
      }
      function rn(t, e) {
        if (!xe) throw Error(o(175));
        n0(
          t.stateNode,
          t.type,
          t.memoizedProps,
          e,
          t
        ) || gt(t, !0);
      }
      function on(t) {
        for (me = t.return; me; )
          switch (me.tag) {
            case 5:
            case 31:
            case 13:
              Ke = !1;
              return;
            case 27:
            case 3:
              Ke = !0;
              return;
            default:
              me = me.return;
          }
      }
      function be(t) {
        if (!xe || t !== me) return !1;
        if (!Ct) return on(t), Ct = !0, !1;
        var e = t.tag;
        if (re ? e !== 3 && e !== 27 && (e !== 5 || of(t.type) && !Wr(t.type, t.memoizedProps)) && Gt && gt(t) : e !== 3 && (e !== 5 || of(t.type) && !Wr(t.type, t.memoizedProps)) && Gt && gt(t), on(t), e === 13) {
          if (!xe) throw Error(o(316));
          if (t = t.memoizedState, t = t !== null ? t.dehydrated : null, !t) throw Error(o(317));
          Gt = o0(t);
        } else if (e === 31) {
          if (t = t.memoizedState, t = t !== null ? t.dehydrated : null, !t) throw Error(o(317));
          Gt = i0(t);
        } else
          Gt = re && e === 27 ? Xg(
            t.type,
            Gt
          ) : me ? rf(t.stateNode) : null;
        return !0;
      }
      function Me() {
        xe && (Gt = me = null, Ct = !1);
      }
      function sn() {
        var t = $n;
        return t !== null && (Ce === null ? Ce = t : Ce.push.apply(
          Ce,
          t
        ), $n = null), t;
      }
      function ma(t) {
        $n === null ? $n = [t] : $n.push(t);
      }
      function Ot(t, e, l) {
        En ? (C(ni, e._currentValue), e._currentValue = l) : (C(ni, e._currentValue2), e._currentValue2 = l);
      }
      function We(t) {
        var e = ni.current;
        En ? t._currentValue = e : t._currentValue2 = e, S(ni);
      }
      function pa(t, e, l) {
        for (; t !== null; ) {
          var s = t.alternate;
          if ((t.childLanes & e) !== e ? (t.childLanes |= e, s !== null && (s.childLanes |= e)) : s !== null && (s.childLanes & e) !== e && (s.childLanes |= e), t === l) break;
          t = t.return;
        }
      }
      function _l(t, e, l, s) {
        var c = t.child;
        for (c !== null && (c.return = t); c !== null; ) {
          var m = c.dependencies;
          if (m !== null) {
            var _ = c.child;
            m = m.firstContext;
            t: for (; m !== null; ) {
              var A = m;
              m = c;
              for (var X = 0; X < e.length; X++)
                if (A.context === e[X]) {
                  m.lanes |= l, A = m.alternate, A !== null && (A.lanes |= l), pa(
                    m.return,
                    l,
                    t
                  ), s || (_ = null);
                  break t;
                }
              m = A.next;
            }
          } else if (c.tag === 18) {
            if (_ = c.return, _ === null) throw Error(o(341));
            _.lanes |= l, m = _.alternate, m !== null && (m.lanes |= l), pa(_, l, t), _ = null;
          } else _ = c.child;
          if (_ !== null) _.return = c;
          else
            for (_ = c; _ !== null; ) {
              if (_ === t) {
                _ = null;
                break;
              }
              if (c = _.sibling, c !== null) {
                c.return = _.return, _ = c;
                break;
              }
              _ = _.return;
            }
          c = _;
        }
      }
      function Hn(t, e, l, s) {
        t = null;
        for (var c = e, m = !1; c !== null; ) {
          if (!m) {
            if ((c.flags & 524288) !== 0) m = !0;
            else if ((c.flags & 262144) !== 0) break;
          }
          if (c.tag === 10) {
            var _ = c.alternate;
            if (_ === null) throw Error(o(387));
            if (_ = _.memoizedProps, _ !== null) {
              var A = c.type;
              Be(c.pendingProps.value, _.value) || (t !== null ? t.push(A) : t = [A]);
            }
          } else if (c === ei.current) {
            if (_ = c.alternate, _ === null) throw Error(o(387));
            _.memoizedState.memoizedState !== c.memoizedState.memoizedState && (t !== null ? t.push(ka) : t = [ka]);
          }
          c = c.return;
        }
        t !== null && _l(
          e,
          t,
          l,
          s
        ), e.flags |= 262144;
      }
      function ha(t) {
        for (t = t.firstContext; t !== null; ) {
          var e = t.context;
          if (!Be(
            En ? e._currentValue : e._currentValue2,
            t.memoizedValue
          ))
            return !0;
          t = t.next;
        }
        return !1;
      }
      function cn(t) {
        Sa = t, Nn = null, t = t.dependencies, t !== null && (t.firstContext = null);
      }
      function Zt(t) {
        return $e(Sa, t);
      }
      function un(t, e) {
        return Sa === null && cn(t), $e(t, e);
      }
      function $e(t, e) {
        var l = En ? e._currentValue : e._currentValue2;
        if (e = { context: e, memoizedValue: l, next: null }, Nn === null) {
          if (t === null) throw Error(o(308));
          Nn = e, t.dependencies = { lanes: 0, firstContext: e }, t.flags |= 524288;
        } else Nn = Nn.next = e;
        return l;
      }
      function Bn() {
        return {
          controller: new D0(),
          data: /* @__PURE__ */ new Map(),
          refCount: 0
        };
      }
      function Un(t) {
        t.refCount--, t.refCount === 0 && H0(B0, function() {
          t.controller.abort();
        });
      }
      function Ba() {
      }
      function Ye(t) {
        t !== $a && t.next === null && ($a === null ? ai = $a = t : $a = $a.next = t), li = !0, ws || (ws = !0, no());
      }
      function Ae(t, e) {
        if (!_s && li) {
          _s = !0;
          do
            for (var l = !1, s = ai; s !== null; ) {
              if (t !== 0) {
                var c = s.pendingLanes;
                if (c === 0) var m = 0;
                else {
                  var _ = s.suspendedLanes, A = s.pingedLanes;
                  m = (1 << 31 - De(42 | t) + 1) - 1, m &= c & ~(_ & ~A), m = m & 201326741 ? m & 201326741 | 1 : m ? m | 2 : 0;
                }
                m !== 0 && (l = !0, wr(s, m));
              } else
                m = Tt, m = L(
                  s,
                  s === Bt ? m : 0,
                  s.cancelPendingCommit !== null || s.timeoutHandle !== _a
                ), (m & 3) === 0 || N(s, m) || (l = !0, wr(s, m));
              s = s.next;
            }
          while (l);
          _s = !1;
        }
      }
      function br() {
        vr();
      }
      function vr() {
        li = ws = !1;
        var t = 0;
        Ea !== 0 && dg() && (t = Ea);
        for (var e = Ne(), l = null, s = ai; s !== null; ) {
          var c = s.next, m = yr(s, e);
          m === 0 ? (s.next = null, l === null ? ai = c : l.next = c, c === null && ($a = l)) : (l = s, (t !== 0 || (m & 3) !== 0) && (li = !0)), s = c;
        }
        ie !== 0 && ie !== 5 || Ae(t), Ea !== 0 && (Ea = 0);
      }
      function yr(t, e) {
        for (var l = t.suspendedLanes, s = t.pingedLanes, c = t.expirationTimes, m = t.pendingLanes & -62914561; 0 < m; ) {
          var _ = 31 - De(m), A = 1 << _, X = c[_];
          X === -1 ? ((A & l) === 0 || (A & s) !== 0) && (c[_] = D(A, e)) : X <= e && (t.expiredLanes |= A), m &= ~A;
        }
        if (e = Bt, l = Tt, l = L(
          t,
          t === e ? l : 0,
          t.cancelPendingCommit !== null || t.timeoutHandle !== _a
        ), s = t.callbackNode, l === 0 || t === e && (Rt === 2 || Rt === 9) || t.cancelPendingCommit !== null)
          return s !== null && s !== null && gs(s), t.callbackNode = null, t.callbackPriority = 0;
        if ((l & 3) === 0 || N(t, l)) {
          if (e = l & -l, e === t.callbackPriority) return e;
          switch (s !== null && gs(s), O(l)) {
            case 2:
            case 8:
              l = M0;
              break;
            case 32:
              l = bs;
              break;
            case 268435456:
              l = A0;
              break;
            default:
              l = bs;
          }
          return s = xr.bind(null, t), l = Pr(l, s), t.callbackPriority = e, t.callbackNode = l, e;
        }
        return s !== null && s !== null && gs(s), t.callbackPriority = 2, t.callbackNode = null, 2;
      }
      function xr(t, e) {
        if (ie !== 0 && ie !== 5)
          return t.callbackNode = null, t.callbackPriority = 0, null;
        var l = t.callbackNode;
        if (Bl() && t.callbackNode !== l)
          return null;
        var s = Tt;
        return s = L(
          t,
          t === Bt ? s : 0,
          t.cancelPendingCommit !== null || t.timeoutHandle !== _a
        ), s === 0 ? null : (xd(t, s, e), yr(t, Ne()), t.callbackNode != null && t.callbackNode === l ? xr.bind(null, t) : null);
      }
      function wr(t, e) {
        if (Bl()) return null;
        xd(t, e, !0);
      }
      function no() {
        vg ? yg(function() {
          (zt & 6) !== 0 ? Pr(
            vf,
            br
          ) : vr();
        }) : Pr(
          vf,
          br
        );
      }
      function kl() {
        if (Ea === 0) {
          var t = Fa;
          t === 0 && (t = $r, $r <<= 1, ($r & 261888) === 0 && ($r = 256)), Ea = t;
        }
        return Ea;
      }
      function ao(t, e) {
        if (Ql === null) {
          var l = Ql = [];
          ks = 0, Fa = kl(), Ia = {
            status: "pending",
            value: void 0,
            then: function(s) {
              l.push(s);
            }
          };
        }
        return ks++, e.then(_r, _r), e;
      }
      function _r() {
        if (--ks === 0 && Ql !== null) {
          Ia !== null && (Ia.status = "fulfilled");
          var t = Ql;
          Ql = null, Fa = 0, Ia = null;
          for (var e = 0; e < t.length; e++) (0, t[e])();
        }
      }
      function lo(t, e) {
        var l = [], s = {
          status: "pending",
          value: null,
          reason: null,
          then: function(c) {
            l.push(c);
          }
        };
        return t.then(
          function() {
            s.status = "fulfilled", s.value = e;
            for (var c = 0; c < l.length; c++) (0, l[c])(e);
          },
          function(c) {
            for (s.status = "rejected", s.reason = c, c = 0; c < l.length; c++)
              (0, l[c])(void 0);
          }
        ), s;
      }
      function Sl() {
        var t = za.current;
        return t !== null ? t : Bt.pooledCache;
      }
      function ga(t, e) {
        e === null ? C(za, za.current) : C(za, e.pool);
      }
      function rt() {
        var t = Sl();
        return t === null ? null : {
          parent: En ? Yt._currentValue : Yt._currentValue2,
          pool: t
        };
      }
      function yt(t, e) {
        if (Be(t, e)) return !0;
        if (typeof t != "object" || t === null || typeof e != "object" || e === null)
          return !1;
        var l = Object.keys(t), s = Object.keys(e);
        if (l.length !== s.length) return !1;
        for (s = 0; s < l.length; s++) {
          var c = l[s];
          if (!R0.call(e, c) || !Be(t[c], e[c]))
            return !1;
        }
        return !0;
      }
      function _t(t) {
        return t = t.status, t === "fulfilled" || t === "rejected";
      }
      function Lt(t, e, l) {
        switch (l = t[l], l === void 0 ? t.push(e) : l !== e && (e.then(Ba, Ba), e = l), e.status) {
          case "fulfilled":
            return e.value;
          case "rejected":
            throw t = e.reason, qn(t), t;
          default:
            if (typeof e.status == "string") e.then(Ba, Ba);
            else {
              if (t = Bt, t !== null && 100 < t.shellSuspendCounter)
                throw Error(o(482));
              t = e, t.status = "pending", t.then(
                function(s) {
                  if (e.status === "pending") {
                    var c = e;
                    c.status = "fulfilled", c.value = s;
                  }
                },
                function(s) {
                  if (e.status === "pending") {
                    var c = e;
                    c.status = "rejected", c.reason = s;
                  }
                }
              );
            }
            switch (e.status) {
              case "fulfilled":
                return e.value;
              case "rejected":
                throw t = e.reason, qn(t), t;
            }
            throw Na = e, Pa;
        }
      }
      function Ee(t) {
        try {
          var e = t._init;
          return e(t._payload);
        } catch (l) {
          throw l !== null && typeof l == "object" && typeof l.then == "function" ? (Na = l, Pa) : l;
        }
      }
      function Pt() {
        if (Na === null) throw Error(o(459));
        var t = Na;
        return Na = null, t;
      }
      function qn(t) {
        if (t === Pa || t === ri)
          throw Error(o(483));
      }
      function kr(t) {
        var e = Kl;
        return Kl += 1, tl === null && (tl = []), Lt(tl, t, e);
      }
      function El(t, e) {
        e = e.props.ref, t.ref = e !== void 0 ? e : null;
      }
      function Sr(t, e) {
        throw e.$$typeof === $h ? Error(o(525)) : (t = Object.prototype.toString.call(e), Error(
          o(
            31,
            t === "[object Object]" ? "object with keys {" + Object.keys(e).join(", ") + "}" : t
          )
        ));
      }
      function Kc(t) {
        function e(Y, U) {
          if (t) {
            var K = Y.deletions;
            K === null ? (Y.deletions = [U], Y.flags |= 16) : K.push(U);
          }
        }
        function l(Y, U) {
          if (!t) return null;
          for (; U !== null; )
            e(Y, U), U = U.sibling;
          return null;
        }
        function s(Y) {
          for (var U = /* @__PURE__ */ new Map(); Y !== null; )
            Y.key !== null ? U.set(Y.key, Y) : U.set(Y.index, Y), Y = Y.sibling;
          return U;
        }
        function c(Y, U) {
          return Y = Sn(Y, U), Y.index = 0, Y.sibling = null, Y;
        }
        function m(Y, U, K) {
          return Y.index = K, t ? (K = Y.alternate, K !== null ? (K = K.index, K < U ? (Y.flags |= 67108866, U) : K) : (Y.flags |= 67108866, U)) : (Y.flags |= 1048576, U);
        }
        function _(Y) {
          return t && Y.alternate === null && (Y.flags |= 67108866), Y;
        }
        function A(Y, U, K, et) {
          return U === null || U.tag !== 6 ? (U = ts(K, Y.mode, et), U.return = Y, U) : (U = c(U, K), U.return = Y, U);
        }
        function X(Y, U, K, et) {
          var pt = K.type;
          return pt === Va ? nt(
            Y,
            U,
            K.props.children,
            et,
            K.key
          ) : U !== null && (U.elementType === pt || typeof pt == "object" && pt !== null && pt.$$typeof === Zn && Ee(pt) === U.type) ? (U = c(U, K.props), El(U, K), U.return = Y, U) : (U = Xr(
            K.type,
            K.key,
            K.props,
            null,
            Y.mode,
            et
          ), El(U, K), U.return = Y, U);
        }
        function I(Y, U, K, et) {
          return U === null || U.tag !== 4 || U.stateNode.containerInfo !== K.containerInfo || U.stateNode.implementation !== K.implementation ? (U = es(K, Y.mode, et), U.return = Y, U) : (U = c(U, K.children || []), U.return = Y, U);
        }
        function nt(Y, U, K, et, pt) {
          return U === null || U.tag !== 7 ? (U = wa(
            K,
            Y.mode,
            et,
            pt
          ), U.return = Y, U) : (U = c(U, K), U.return = Y, U);
        }
        function tt(Y, U, K) {
          if (typeof U == "string" && U !== "" || typeof U == "number" || typeof U == "bigint")
            return U = ts(
              "" + U,
              Y.mode,
              K
            ), U.return = Y, U;
          if (typeof U == "object" && U !== null) {
            switch (U.$$typeof) {
              case Zr:
                return K = Xr(
                  U.type,
                  U.key,
                  U.props,
                  null,
                  Y.mode,
                  K
                ), El(K, U), K.return = Y, K;
              case Ya:
                return U = es(
                  U,
                  Y.mode,
                  K
                ), U.return = Y, U;
              case Zn:
                return U = Ee(U), tt(Y, U, K);
            }
            if (Jr(U) || g(U))
              return U = wa(
                U,
                Y.mode,
                K,
                null
              ), U.return = Y, U;
            if (typeof U.then == "function")
              return tt(Y, kr(U), K);
            if (U.$$typeof === Xn)
              return tt(
                Y,
                un(Y, U),
                K
              );
            Sr(Y, U);
          }
          return null;
        }
        function it(Y, U, K, et) {
          var pt = U !== null ? U.key : null;
          if (typeof K == "string" && K !== "" || typeof K == "number" || typeof K == "bigint")
            return pt !== null ? null : A(Y, U, "" + K, et);
          if (typeof K == "object" && K !== null) {
            switch (K.$$typeof) {
              case Zr:
                return K.key === pt ? X(Y, U, K, et) : null;
              case Ya:
                return K.key === pt ? I(Y, U, K, et) : null;
              case Zn:
                return K = Ee(K), it(Y, U, K, et);
            }
            if (Jr(K) || g(K))
              return pt !== null ? null : nt(Y, U, K, et, null);
            if (typeof K.then == "function")
              return it(
                Y,
                U,
                kr(K),
                et
              );
            if (K.$$typeof === Xn)
              return it(
                Y,
                U,
                un(Y, K),
                et
              );
            Sr(Y, K);
          }
          return null;
        }
        function xt(Y, U, K, et, pt) {
          if (typeof et == "string" && et !== "" || typeof et == "number" || typeof et == "bigint")
            return Y = Y.get(K) || null, A(U, Y, "" + et, pt);
          if (typeof et == "object" && et !== null) {
            switch (et.$$typeof) {
              case Zr:
                return Y = Y.get(
                  et.key === null ? K : et.key
                ) || null, X(U, Y, et, pt);
              case Ya:
                return Y = Y.get(
                  et.key === null ? K : et.key
                ) || null, I(U, Y, et, pt);
              case Zn:
                return et = Ee(et), xt(
                  Y,
                  U,
                  K,
                  et,
                  pt
                );
            }
            if (Jr(et) || g(et))
              return Y = Y.get(K) || null, nt(U, Y, et, pt, null);
            if (typeof et.then == "function")
              return xt(
                Y,
                U,
                K,
                kr(et),
                pt
              );
            if (et.$$typeof === Xn)
              return xt(
                Y,
                U,
                K,
                un(U, et),
                pt
              );
            Sr(U, et);
          }
          return null;
        }
        function pe(Y, U, K, et) {
          for (var pt = null, Vt = null, ht = U, At = U = 0, ue = null; ht !== null && At < K.length; At++) {
            ht.index > At ? (ue = ht, ht = null) : ue = ht.sibling;
            var jt = it(
              Y,
              ht,
              K[At],
              et
            );
            if (jt === null) {
              ht === null && (ht = ue);
              break;
            }
            t && ht && jt.alternate === null && e(Y, ht), U = m(jt, U, At), Vt === null ? pt = jt : Vt.sibling = jt, Vt = jt, ht = ue;
          }
          if (At === K.length)
            return l(Y, ht), Ct && W(Y, At), pt;
          if (ht === null) {
            for (; At < K.length; At++)
              ht = tt(Y, K[At], et), ht !== null && (U = m(
                ht,
                U,
                At
              ), Vt === null ? pt = ht : Vt.sibling = ht, Vt = ht);
            return Ct && W(Y, At), pt;
          }
          for (ht = s(ht); At < K.length; At++)
            ue = xt(
              ht,
              Y,
              At,
              K[At],
              et
            ), ue !== null && (t && ue.alternate !== null && ht.delete(
              ue.key === null ? At : ue.key
            ), U = m(
              ue,
              U,
              At
            ), Vt === null ? pt = ue : Vt.sibling = ue, Vt = ue);
          return t && ht.forEach(function(na) {
            return e(Y, na);
          }), Ct && W(Y, At), pt;
        }
        function Il(Y, U, K, et) {
          if (K == null) throw Error(o(151));
          for (var pt = null, Vt = null, ht = U, At = U = 0, ue = null, jt = K.next(); ht !== null && !jt.done; At++, jt = K.next()) {
            ht.index > At ? (ue = ht, ht = null) : ue = ht.sibling;
            var na = it(Y, ht, jt.value, et);
            if (na === null) {
              ht === null && (ht = ue);
              break;
            }
            t && ht && na.alternate === null && e(Y, ht), U = m(na, U, At), Vt === null ? pt = na : Vt.sibling = na, Vt = na, ht = ue;
          }
          if (jt.done)
            return l(Y, ht), Ct && W(Y, At), pt;
          if (ht === null) {
            for (; !jt.done; At++, jt = K.next())
              jt = tt(Y, jt.value, et), jt !== null && (U = m(
                jt,
                U,
                At
              ), Vt === null ? pt = jt : Vt.sibling = jt, Vt = jt);
            return Ct && W(Y, At), pt;
          }
          for (ht = s(ht); !jt.done; At++, jt = K.next())
            jt = xt(
              ht,
              Y,
              At,
              jt.value,
              et
            ), jt !== null && (t && jt.alternate !== null && ht.delete(jt.key === null ? At : jt.key), U = m(jt, U, At), Vt === null ? pt = jt : Vt.sibling = jt, Vt = jt);
          return t && ht.forEach(function(G0) {
            return e(Y, G0);
          }), Ct && W(Y, At), pt;
        }
        function Aa(Y, U, K, et) {
          if (typeof K == "object" && K !== null && K.type === Va && K.key === null && (K = K.props.children), typeof K == "object" && K !== null) {
            switch (K.$$typeof) {
              case Zr:
                t: {
                  for (var pt = K.key; U !== null; ) {
                    if (U.key === pt) {
                      if (pt = K.type, pt === Va) {
                        if (U.tag === 7) {
                          l(
                            Y,
                            U.sibling
                          ), et = c(
                            U,
                            K.props.children
                          ), et.return = Y, Y = et;
                          break t;
                        }
                      } else if (U.elementType === pt || typeof pt == "object" && pt !== null && pt.$$typeof === Zn && Ee(pt) === U.type) {
                        l(
                          Y,
                          U.sibling
                        ), et = c(U, K.props), El(et, K), et.return = Y, Y = et;
                        break t;
                      }
                      l(Y, U);
                      break;
                    } else e(Y, U);
                    U = U.sibling;
                  }
                  K.type === Va ? (et = wa(
                    K.props.children,
                    Y.mode,
                    et,
                    K.key
                  ), et.return = Y, Y = et) : (et = Xr(
                    K.type,
                    K.key,
                    K.props,
                    null,
                    Y.mode,
                    et
                  ), El(et, K), et.return = Y, Y = et);
                }
                return _(Y);
              case Ya:
                t: {
                  for (pt = K.key; U !== null; ) {
                    if (U.key === pt)
                      if (U.tag === 4 && U.stateNode.containerInfo === K.containerInfo && U.stateNode.implementation === K.implementation) {
                        l(
                          Y,
                          U.sibling
                        ), et = c(
                          U,
                          K.children || []
                        ), et.return = Y, Y = et;
                        break t;
                      } else {
                        l(Y, U);
                        break;
                      }
                    else e(Y, U);
                    U = U.sibling;
                  }
                  et = es(K, Y.mode, et), et.return = Y, Y = et;
                }
                return _(Y);
              case Zn:
                return K = Ee(K), Aa(
                  Y,
                  U,
                  K,
                  et
                );
            }
            if (Jr(K))
              return pe(
                Y,
                U,
                K,
                et
              );
            if (g(K)) {
              if (pt = g(K), typeof pt != "function")
                throw Error(o(150));
              return K = pt.call(K), Il(
                Y,
                U,
                K,
                et
              );
            }
            if (typeof K.then == "function")
              return Aa(
                Y,
                U,
                kr(K),
                et
              );
            if (K.$$typeof === Xn)
              return Aa(
                Y,
                U,
                un(Y, K),
                et
              );
            Sr(Y, K);
          }
          return typeof K == "string" && K !== "" || typeof K == "number" || typeof K == "bigint" ? (K = "" + K, U !== null && U.tag === 6 ? (l(Y, U.sibling), et = c(U, K), et.return = Y, Y = et) : (l(Y, U), et = ts(K, Y.mode, et), et.return = Y, Y = et), _(Y)) : l(Y, U);
        }
        return function(Y, U, K, et) {
          try {
            Kl = 0;
            var pt = Aa(
              Y,
              U,
              K,
              et
            );
            return tl = null, pt;
          } catch (ht) {
            if (ht === Pa || ht === ri) throw ht;
            var Vt = r(29, ht, null, Y.mode);
            return Vt.lanes = et, Vt.return = Y, Vt;
          } finally {
          }
        };
      }
      function Er() {
        for (var t = el, e = Es = el = 0; e < t; ) {
          var l = Xe[e];
          Xe[e++] = null;
          var s = Xe[e];
          Xe[e++] = null;
          var c = Xe[e];
          Xe[e++] = null;
          var m = Xe[e];
          if (Xe[e++] = null, s !== null && c !== null) {
            var _ = s.pending;
            _ === null ? c.next = c : (c.next = _.next, _.next = c), s.pending = c;
          }
          m !== 0 && Xc(l, c, m);
        }
      }
      function zr(t, e, l, s) {
        Xe[el++] = t, Xe[el++] = e, Xe[el++] = l, Xe[el++] = s, Es |= s, t.lanes |= s, t = t.alternate, t !== null && (t.lanes |= s);
      }
      function ro(t, e, l, s) {
        return zr(t, e, l, s), Nr(t);
      }
      function ba(t, e) {
        return zr(t, null, null, e), Nr(t);
      }
      function Xc(t, e, l) {
        t.lanes |= l;
        var s = t.alternate;
        s !== null && (s.lanes |= l);
        for (var c = !1, m = t.return; m !== null; )
          m.childLanes |= l, s = m.alternate, s !== null && (s.childLanes |= l), m.tag === 22 && (t = m.stateNode, t === null || t._visibility & 1 || (c = !0)), t = m, m = m.return;
        return t.tag === 3 ? (m = t.stateNode, c && e !== null && (c = 31 - De(l), t = m.hiddenUpdates, s = t[c], s === null ? t[c] = [e] : s.push(e), e.lane = l | 536870912), m) : null;
      }
      function Nr(t) {
        if (50 < Fl)
          throw Fl = 0, Bs = null, Error(o(185));
        for (var e = t.return; e !== null; )
          t = e, e = t.return;
        return t.tag === 3 ? t.stateNode : null;
      }
      function io(t) {
        t.updateQueue = {
          baseState: t.memoizedState,
          firstBaseUpdate: null,
          lastBaseUpdate: null,
          shared: { pending: null, lanes: 0, hiddenCallbacks: null },
          callbacks: null
        };
      }
      function oo(t, e) {
        t = t.updateQueue, e.updateQueue === t && (e.updateQueue = {
          baseState: t.baseState,
          firstBaseUpdate: t.firstBaseUpdate,
          lastBaseUpdate: t.lastBaseUpdate,
          shared: t.shared,
          callbacks: null
        });
      }
      function Ln(t) {
        return { lane: t, tag: 0, payload: null, callback: null, next: null };
      }
      function Gn(t, e, l) {
        var s = t.updateQueue;
        if (s === null) return null;
        if (s = s.shared, (zt & 2) !== 0) {
          var c = s.pending;
          return c === null ? e.next = e : (e.next = c.next, c.next = e), s.pending = e, e = Nr(t), Xc(t, null, l), e;
        }
        return zr(t, s, e, l), Nr(t);
      }
      function zl(t, e, l) {
        if (e = e.updateQueue, e !== null && (e = e.shared, (l & 4194048) !== 0)) {
          var s = e.lanes;
          s &= t.pendingLanes, l |= s, e.lanes = l, x(t, l);
        }
      }
      function so(t, e) {
        var l = t.updateQueue, s = t.alternate;
        if (s !== null && (s = s.updateQueue, l === s)) {
          var c = null, m = null;
          if (l = l.firstBaseUpdate, l !== null) {
            do {
              var _ = {
                lane: l.lane,
                tag: l.tag,
                payload: l.payload,
                callback: null,
                next: null
              };
              m === null ? c = m = _ : m = m.next = _, l = l.next;
            } while (l !== null);
            m === null ? c = m = e : m = m.next = e;
          } else c = m = e;
          l = {
            baseState: s.baseState,
            firstBaseUpdate: c,
            lastBaseUpdate: m,
            shared: s.shared,
            callbacks: s.callbacks
          }, t.updateQueue = l;
          return;
        }
        t = l.lastBaseUpdate, t === null ? l.firstBaseUpdate = e : t.next = e, l.lastBaseUpdate = e;
      }
      function Nl() {
        if (zs) {
          var t = Ia;
          if (t !== null) throw t;
        }
      }
      function Tl(t, e, l, s) {
        zs = !1;
        var c = t.updateQueue;
        Fn = !1;
        var m = c.firstBaseUpdate, _ = c.lastBaseUpdate, A = c.shared.pending;
        if (A !== null) {
          c.shared.pending = null;
          var X = A, I = X.next;
          X.next = null, _ === null ? m = I : _.next = I, _ = X;
          var nt = t.alternate;
          nt !== null && (nt = nt.updateQueue, A = nt.lastBaseUpdate, A !== _ && (A === null ? nt.firstBaseUpdate = I : A.next = I, nt.lastBaseUpdate = X));
        }
        if (m !== null) {
          var tt = c.baseState;
          _ = 0, nt = I = X = null, A = m;
          do {
            var it = A.lane & -536870913, xt = it !== A.lane;
            if (xt ? (Tt & it) === it : (s & it) === it) {
              it !== 0 && it === Fa && (zs = !0), nt !== null && (nt = nt.next = {
                lane: 0,
                tag: A.tag,
                payload: A.payload,
                callback: null,
                next: null
              });
              t: {
                var pe = t, Il = A;
                it = e;
                var Aa = l;
                switch (Il.tag) {
                  case 1:
                    if (pe = Il.payload, typeof pe == "function") {
                      tt = pe.call(
                        Aa,
                        tt,
                        it
                      );
                      break t;
                    }
                    tt = pe;
                    break t;
                  case 3:
                    pe.flags = pe.flags & -65537 | 128;
                  case 0:
                    if (pe = Il.payload, it = typeof pe == "function" ? pe.call(Aa, tt, it) : pe, it == null) break t;
                    tt = as({}, tt, it);
                    break t;
                  case 2:
                    Fn = !0;
                }
              }
              it = A.callback, it !== null && (t.flags |= 64, xt && (t.flags |= 8192), xt = c.callbacks, xt === null ? c.callbacks = [it] : xt.push(it));
            } else
              xt = {
                lane: it,
                tag: A.tag,
                payload: A.payload,
                callback: A.callback,
                next: null
              }, nt === null ? (I = nt = xt, X = tt) : nt = nt.next = xt, _ |= it;
            if (A = A.next, A === null) {
              if (A = c.shared.pending, A === null)
                break;
              xt = A, A = xt.next, xt.next = null, c.lastBaseUpdate = xt, c.shared.pending = null;
            }
          } while (!0);
          nt === null && (X = tt), c.baseState = X, c.firstBaseUpdate = I, c.lastBaseUpdate = nt, m === null && (c.shared.lanes = 0), Pn |= _, t.lanes = _, t.memoizedState = tt;
        }
      }
      function Zc(t, e) {
        if (typeof t != "function")
          throw Error(o(191, t));
        t.call(e);
      }
      function Jc(t, e) {
        var l = t.callbacks;
        if (l !== null)
          for (t.callbacks = null, t = 0; t < l.length; t++)
            Zc(l[t], e);
      }
      function Wc(t, e) {
        t = Mn, C(oi, t), C(nl, e), Mn = t | e.baseLanes;
      }
      function co() {
        C(oi, Mn), C(nl, nl.current);
      }
      function uo() {
        Mn = oi.current, S(nl), S(oi);
      }
      function Yn(t) {
        var e = t.alternate;
        C(It, It.current & 1), C(Ue, t), Ze === null && (e === null || nl.current !== null || e.memoizedState !== null) && (Ze = t);
      }
      function fo(t) {
        C(It, It.current), C(Ue, t), Ze === null && (Ze = t);
      }
      function $c(t) {
        t.tag === 22 ? (C(It, It.current), C(Ue, t), Ze === null && (Ze = t)) : Vn();
      }
      function Vn() {
        C(It, It.current), C(Ue, Ue.current);
      }
      function je(t) {
        S(Ue), Ze === t && (Ze = null), S(It);
      }
      function Tr(t) {
        for (var e = t; e !== null; ) {
          if (e.tag === 13) {
            var l = e.memoizedState;
            if (l !== null && (l = l.dehydrated, l === null || fs(l) || ms(l)))
              return e;
          } else if (e.tag === 19 && (e.memoizedProps.revealOrder === "forwards" || e.memoizedProps.revealOrder === "backwards" || e.memoizedProps.revealOrder === "unstable_legacy-backwards" || e.memoizedProps.revealOrder === "together")) {
            if ((e.flags & 128) !== 0) return e;
          } else if (e.child !== null) {
            e.child.return = e, e = e.child;
            continue;
          }
          if (e === t) break;
          for (; e.sibling === null; ) {
            if (e.return === null || e.return === t) return null;
            e = e.return;
          }
          e.sibling.return = e.return, e = e.sibling;
        }
        return null;
      }
      function Jt() {
        throw Error(o(321));
      }
      function mo(t, e) {
        if (e === null) return !1;
        for (var l = 0; l < e.length && l < t.length; l++)
          if (!Be(t[l], e[l])) return !1;
        return !0;
      }
      function po(t, e, l, s, c, m) {
        return Tn = m, wt = e, e.memoizedState = null, e.updateQueue = null, e.lanes = 0, mt.H = t === null || t.memoizedState === null ? Sf : Ns, Ca = !1, m = l(s, c), Ca = !1, al && (m = Ic(
          e,
          l,
          s,
          c
        )), Fc(t), m;
      }
      function Fc(t) {
        mt.H = Zl;
        var e = Dt !== null && Dt.next !== null;
        if (Tn = 0, te = Dt = wt = null, si = !1, Xl = 0, ll = null, e) throw Error(o(300));
        t === null || ee || (t = t.dependencies, t !== null && ha(t) && (ee = !0));
      }
      function Ic(t, e, l, s) {
        wt = t;
        var c = 0;
        do {
          if (al && (ll = null), Xl = 0, al = !1, 25 <= c) throw Error(o(301));
          if (c += 1, te = Dt = null, t.updateQueue != null) {
            var m = t.updateQueue;
            m.lastEffect = null, m.events = null, m.stores = null, m.memoCache != null && (m.memoCache.index = 0);
          }
          mt.H = Ef, m = e(l, s);
        } while (al);
        return m;
      }
      function zh() {
        var t = mt.H, e = t.useState()[0];
        return e = typeof e.then == "function" ? Cl(e) : e, t = t.useState()[0], (Dt !== null ? Dt.memoizedState : null) !== t && (wt.flags |= 1024), e;
      }
      function ho() {
        var t = ci !== 0;
        return ci = 0, t;
      }
      function go(t, e, l) {
        e.updateQueue = t.updateQueue, e.flags &= -2053, t.lanes &= ~l;
      }
      function bo(t) {
        if (si) {
          for (t = t.memoizedState; t !== null; ) {
            var e = t.queue;
            e !== null && (e.pending = null), t = t.next;
          }
          si = !1;
        }
        Tn = 0, te = Dt = wt = null, al = !1, Xl = ci = 0, ll = null;
      }
      function _e() {
        var t = {
          memoizedState: null,
          baseState: null,
          baseQueue: null,
          queue: null,
          next: null
        };
        return te === null ? wt.memoizedState = te = t : te = te.next = t, te;
      }
      function Ft() {
        if (Dt === null) {
          var t = wt.alternate;
          t = t !== null ? t.memoizedState : null;
        } else t = Dt.next;
        var e = te === null ? wt.memoizedState : te.next;
        if (e !== null)
          te = e, Dt = t;
        else {
          if (t === null)
            throw wt.alternate === null ? Error(o(467)) : Error(o(310));
          Dt = t, t = {
            memoizedState: Dt.memoizedState,
            baseState: Dt.baseState,
            baseQueue: Dt.baseQueue,
            queue: Dt.queue,
            next: null
          }, te === null ? wt.memoizedState = te = t : te = te.next = t;
        }
        return te;
      }
      function Cr() {
        return { lastEffect: null, events: null, stores: null, memoCache: null };
      }
      function Cl(t) {
        var e = Xl;
        return Xl += 1, ll === null && (ll = []), t = Lt(ll, t, e), e = wt, (te === null ? e.memoizedState : te.next) === null && (e = e.alternate, mt.H = e === null || e.memoizedState === null ? Sf : Ns), t;
      }
      function Mr(t) {
        if (t !== null && typeof t == "object") {
          if (typeof t.then == "function") return Cl(t);
          if (t.$$typeof === Xn) return Zt(t);
        }
        throw Error(o(438, String(t)));
      }
      function vo(t) {
        var e = null, l = wt.updateQueue;
        if (l !== null && (e = l.memoCache), e == null) {
          var s = wt.alternate;
          s !== null && (s = s.updateQueue, s !== null && (s = s.memoCache, s != null && (e = {
            data: s.data.map(function(c) {
              return c.slice();
            }),
            index: 0
          })));
        }
        if (e == null && (e = { data: [], index: 0 }), l === null && (l = Cr(), wt.updateQueue = l), l.memoCache = e, l = e.data[e.index], l === void 0)
          for (l = e.data[e.index] = Array(t), s = 0; s < t; s++)
            l[s] = Fh;
        return e.index++, l;
      }
      function xn(t, e) {
        return typeof e == "function" ? e(t) : e;
      }
      function Ar(t) {
        var e = Ft();
        return yo(e, Dt, t);
      }
      function yo(t, e, l) {
        var s = t.queue;
        if (s === null) throw Error(o(311));
        s.lastRenderedReducer = l;
        var c = t.baseQueue, m = s.pending;
        if (m !== null) {
          if (c !== null) {
            var _ = c.next;
            c.next = m.next, m.next = _;
          }
          e.baseQueue = c = m, s.pending = null;
        }
        if (m = t.baseState, c === null) t.memoizedState = m;
        else {
          e = c.next;
          var A = _ = null, X = null, I = e, nt = !1;
          do {
            var tt = I.lane & -536870913;
            if (tt !== I.lane ? (Tt & tt) === tt : (Tn & tt) === tt) {
              var it = I.revertLane;
              if (it === 0)
                X !== null && (X = X.next = {
                  lane: 0,
                  revertLane: 0,
                  gesture: null,
                  action: I.action,
                  hasEagerState: I.hasEagerState,
                  eagerState: I.eagerState,
                  next: null
                }), tt === Fa && (nt = !0);
              else if ((Tn & it) === it) {
                I = I.next, it === Fa && (nt = !0);
                continue;
              } else
                tt = {
                  lane: 0,
                  revertLane: I.revertLane,
                  gesture: null,
                  action: I.action,
                  hasEagerState: I.hasEagerState,
                  eagerState: I.eagerState,
                  next: null
                }, X === null ? (A = X = tt, _ = m) : X = X.next = tt, wt.lanes |= it, Pn |= it;
              tt = I.action, Ca && l(m, tt), m = I.hasEagerState ? I.eagerState : l(m, tt);
            } else
              it = {
                lane: tt,
                revertLane: I.revertLane,
                gesture: I.gesture,
                action: I.action,
                hasEagerState: I.hasEagerState,
                eagerState: I.eagerState,
                next: null
              }, X === null ? (A = X = it, _ = m) : X = X.next = it, wt.lanes |= tt, Pn |= tt;
            I = I.next;
          } while (I !== null && I !== e);
          if (X === null ? _ = m : X.next = A, !Be(m, t.memoizedState) && (ee = !0, nt && (l = Ia, l !== null)))
            throw l;
          t.memoizedState = m, t.baseState = _, t.baseQueue = X, s.lastRenderedState = m;
        }
        return c === null && (s.lanes = 0), [t.memoizedState, s.dispatch];
      }
      function xo(t) {
        var e = Ft(), l = e.queue;
        if (l === null) throw Error(o(311));
        l.lastRenderedReducer = t;
        var s = l.dispatch, c = l.pending, m = e.memoizedState;
        if (c !== null) {
          l.pending = null;
          var _ = c = c.next;
          do
            m = t(m, _.action), _ = _.next;
          while (_ !== c);
          Be(m, e.memoizedState) || (ee = !0), e.memoizedState = m, e.baseQueue === null && (e.baseState = m), l.lastRenderedState = m;
        }
        return [m, s];
      }
      function Pc(t, e, l) {
        var s = wt, c = Ft(), m = Ct;
        if (m) {
          if (l === void 0)
            throw Error(o(407));
          l = l();
        } else l = e();
        var _ = !Be(
          (Dt || c).memoizedState,
          l
        );
        if (_ && (c.memoizedState = l, ee = !0), c = c.queue, ko(nu.bind(null, s, c, t), [
          t
        ]), c.getSnapshot !== e || _ || te !== null && te.memoizedState.tag & 1) {
          if (s.flags |= 2048, Ua(
            9,
            { destroy: void 0 },
            eu.bind(
              null,
              s,
              c,
              l,
              e
            ),
            null
          ), Bt === null) throw Error(o(349));
          m || (Tn & 127) !== 0 || tu(s, e, l);
        }
        return l;
      }
      function tu(t, e, l) {
        t.flags |= 16384, t = { getSnapshot: e, value: l }, e = wt.updateQueue, e === null ? (e = Cr(), wt.updateQueue = e, e.stores = [t]) : (l = e.stores, l === null ? e.stores = [t] : l.push(t));
      }
      function eu(t, e, l, s) {
        e.value = l, e.getSnapshot = s, au(e) && lu(t);
      }
      function nu(t, e, l) {
        return l(function() {
          au(e) && lu(t);
        });
      }
      function au(t) {
        var e = t.getSnapshot;
        t = t.value;
        try {
          var l = e();
          return !Be(t, l);
        } catch {
          return !0;
        }
      }
      function lu(t) {
        var e = ba(t, 2);
        e !== null && ze(e, t, 2);
      }
      function wo(t) {
        var e = _e();
        if (typeof t == "function") {
          var l = t;
          if (t = l(), Ca) {
            q(!0);
            try {
              l();
            } finally {
              q(!1);
            }
          }
        }
        return e.memoizedState = e.baseState = t, e.queue = {
          pending: null,
          lanes: 0,
          dispatch: null,
          lastRenderedReducer: xn,
          lastRenderedState: t
        }, e;
      }
      function ru(t, e, l, s) {
        return t.baseState = l, yo(
          t,
          Dt,
          typeof s == "function" ? s : xn
        );
      }
      function Nh(t, e, l, s, c) {
        if (Rr(t)) throw Error(o(485));
        if (t = e.action, t !== null) {
          var m = {
            payload: c,
            action: t,
            next: null,
            isTransition: !0,
            status: "pending",
            value: null,
            reason: null,
            listeners: [],
            then: function(_) {
              m.listeners.push(_);
            }
          };
          mt.T !== null ? l(!0) : m.isTransition = !1, s(m), l = e.pending, l === null ? (m.next = e.pending = m, iu(e, m)) : (m.next = l.next, e.pending = l.next = m);
        }
      }
      function iu(t, e) {
        var l = e.action, s = e.payload, c = t.state;
        if (e.isTransition) {
          var m = mt.T, _ = {};
          mt.T = _;
          try {
            var A = l(c, s), X = mt.S;
            X !== null && X(_, A), ou(t, e, A);
          } catch (I) {
            _o(t, e, I);
          } finally {
            m !== null && _.types !== null && (m.types = _.types), mt.T = m;
          }
        } else
          try {
            m = l(c, s), ou(t, e, m);
          } catch (I) {
            _o(t, e, I);
          }
      }
      function ou(t, e, l) {
        l !== null && typeof l == "object" && typeof l.then == "function" ? l.then(
          function(s) {
            su(t, e, s);
          },
          function(s) {
            return _o(t, e, s);
          }
        ) : su(t, e, l);
      }
      function su(t, e, l) {
        e.status = "fulfilled", e.value = l, cu(e), t.state = l, e = t.pending, e !== null && (l = e.next, l === e ? t.pending = null : (l = l.next, e.next = l, iu(t, l)));
      }
      function _o(t, e, l) {
        var s = t.pending;
        if (t.pending = null, s !== null) {
          s = s.next;
          do
            e.status = "rejected", e.reason = l, cu(e), e = e.next;
          while (e !== s);
        }
        t.action = null;
      }
      function cu(t) {
        t = t.listeners;
        for (var e = 0; e < t.length; e++) (0, t[e])();
      }
      function uu(t, e) {
        return e;
      }
      function du(t, e) {
        if (Ct) {
          var l = Bt.formState;
          if (l !== null) {
            t: {
              var s = wt;
              if (Ct) {
                if (Gt) {
                  var c = Qg(
                    Gt,
                    Ke
                  );
                  if (c) {
                    Gt = rf(c), s = Kg(c);
                    break t;
                  }
                }
                gt(s);
              }
              s = !1;
            }
            s && (e = l[0]);
          }
        }
        l = _e(), l.memoizedState = l.baseState = e, s = {
          pending: null,
          lanes: 0,
          dispatch: null,
          lastRenderedReducer: uu,
          lastRenderedState: e
        }, l.queue = s, l = Cu.bind(
          null,
          wt,
          s
        ), s.dispatch = l, s = wo(!1);
        var m = No.bind(
          null,
          wt,
          !1,
          s.queue
        );
        return s = _e(), c = {
          state: e,
          dispatch: null,
          action: t,
          pending: null
        }, s.queue = c, l = Nh.bind(
          null,
          wt,
          c,
          m,
          l
        ), c.dispatch = l, s.memoizedState = t, [e, l, !1];
      }
      function fu(t) {
        var e = Ft();
        return mu(e, Dt, t);
      }
      function mu(t, e, l) {
        if (e = yo(
          t,
          e,
          uu
        )[0], t = Ar(xn)[0], typeof e == "object" && e !== null && typeof e.then == "function")
          try {
            var s = Cl(e);
          } catch (_) {
            throw _ === Pa ? ri : _;
          }
        else s = e;
        e = Ft();
        var c = e.queue, m = c.dispatch;
        return l !== e.memoizedState && (wt.flags |= 2048, Ua(
          9,
          { destroy: void 0 },
          Th.bind(null, c, l),
          null
        )), [s, m, t];
      }
      function Th(t, e) {
        t.action = e;
      }
      function pu(t) {
        var e = Ft(), l = Dt;
        if (l !== null)
          return mu(e, l, t);
        Ft(), e = e.memoizedState, l = Ft();
        var s = l.queue.dispatch;
        return l.memoizedState = t, [e, s, !1];
      }
      function Ua(t, e, l, s) {
        return t = { tag: t, create: l, deps: s, inst: e, next: null }, e = wt.updateQueue, e === null && (e = Cr(), wt.updateQueue = e), l = e.lastEffect, l === null ? e.lastEffect = t.next = t : (s = l.next, l.next = t, t.next = s, e.lastEffect = t), t;
      }
      function hu() {
        return Ft().memoizedState;
      }
      function jr(t, e, l, s) {
        var c = _e();
        wt.flags |= t, c.memoizedState = Ua(
          1 | e,
          { destroy: void 0 },
          l,
          s === void 0 ? null : s
        );
      }
      function Or(t, e, l, s) {
        var c = Ft();
        s = s === void 0 ? null : s;
        var m = c.memoizedState.inst;
        Dt !== null && s !== null && mo(s, Dt.memoizedState.deps) ? c.memoizedState = Ua(e, m, l, s) : (wt.flags |= t, c.memoizedState = Ua(
          1 | e,
          m,
          l,
          s
        ));
      }
      function gu(t, e) {
        jr(8390656, 8, t, e);
      }
      function ko(t, e) {
        Or(2048, 8, t, e);
      }
      function Ch(t) {
        wt.flags |= 4;
        var e = wt.updateQueue;
        if (e === null)
          e = Cr(), wt.updateQueue = e, e.events = [t];
        else {
          var l = e.events;
          l === null ? e.events = [t] : l.push(t);
        }
      }
      function bu(t) {
        var e = Ft().memoizedState;
        return Ch({ ref: e, nextImpl: t }), function() {
          if ((zt & 2) !== 0)
            throw Error(o(440));
          return e.impl.apply(void 0, arguments);
        };
      }
      function vu(t, e) {
        return Or(4, 2, t, e);
      }
      function yu(t, e) {
        return Or(4, 4, t, e);
      }
      function xu(t, e) {
        if (typeof e == "function") {
          t = t();
          var l = e(t);
          return function() {
            typeof l == "function" ? l() : e(null);
          };
        }
        if (e != null)
          return t = t(), e.current = t, function() {
            e.current = null;
          };
      }
      function wu(t, e, l) {
        l = l != null ? l.concat([t]) : null, Or(
          4,
          4,
          xu.bind(null, e, t),
          l
        );
      }
      function So() {
      }
      function _u(t, e) {
        var l = Ft();
        e = e === void 0 ? null : e;
        var s = l.memoizedState;
        return e !== null && mo(e, s[1]) ? s[0] : (l.memoizedState = [t, e], t);
      }
      function ku(t, e) {
        var l = Ft();
        e = e === void 0 ? null : e;
        var s = l.memoizedState;
        if (e !== null && mo(e, s[1]))
          return s[0];
        if (s = t(), Ca) {
          q(!0);
          try {
            t();
          } finally {
            q(!1);
          }
        }
        return l.memoizedState = [s, e], s;
      }
      function Eo(t, e, l) {
        return l === void 0 || (Tn & 1073741824) !== 0 && (Tt & 261930) === 0 ? t.memoizedState = e : (t.memoizedState = l, t = yd(), wt.lanes |= t, Pn |= t, l);
      }
      function Su(t, e, l, s) {
        return Be(l, e) ? l : nl.current !== null ? (t = Eo(t, l, s), Be(t, e) || (ee = !0), t) : (Tn & 42) === 0 || (Tn & 1073741824) !== 0 && (Tt & 261930) === 0 ? (ee = !0, t.memoizedState = l) : (t = yd(), wt.lanes |= t, Pn |= t, e);
      }
      function Eu(t, e, l, s, c) {
        var m = zn();
        se(
          m !== 0 && 8 > m ? m : 8
        );
        var _ = mt.T, A = {};
        mt.T = A, No(t, !1, e, l);
        try {
          var X = c(), I = mt.S;
          if (I !== null && I(A, X), X !== null && typeof X == "object" && typeof X.then == "function") {
            var nt = lo(
              X,
              s
            );
            Ml(
              t,
              e,
              nt,
              Oe(t)
            );
          } else
            Ml(
              t,
              e,
              s,
              Oe(t)
            );
        } catch (tt) {
          Ml(
            t,
            e,
            { then: function() {
            }, status: "rejected", reason: tt },
            Oe()
          );
        } finally {
          se(m), _ !== null && A.types !== null && (_.types = A.types), mt.T = _;
        }
      }
      function zu(t) {
        var e = t.memoizedState;
        if (e !== null) return e;
        e = {
          memoizedState: Qa,
          baseState: Qa,
          baseQueue: null,
          queue: {
            pending: null,
            lanes: 0,
            dispatch: null,
            lastRenderedReducer: xn,
            lastRenderedState: Qa
          },
          next: null
        };
        var l = {};
        return e.next = {
          memoizedState: l,
          baseState: l,
          baseQueue: null,
          queue: {
            pending: null,
            lanes: 0,
            dispatch: null,
            lastRenderedReducer: xn,
            lastRenderedState: l
          },
          next: null
        }, t.memoizedState = e, t = t.alternate, t !== null && (t.memoizedState = e), e;
      }
      function zo() {
        return Zt(ka);
      }
      function Nu() {
        return Ft().memoizedState;
      }
      function Tu() {
        return Ft().memoizedState;
      }
      function Mh(t) {
        for (var e = t.return; e !== null; ) {
          switch (e.tag) {
            case 24:
            case 3:
              var l = Oe();
              t = Ln(l);
              var s = Gn(e, t, l);
              s !== null && (ze(s, e, l), zl(s, e, l)), e = { cache: Bn() }, t.payload = e;
              return;
          }
          e = e.return;
        }
      }
      function Ah(t, e, l) {
        var s = Oe();
        l = {
          lane: s,
          revertLane: 0,
          gesture: null,
          action: l,
          hasEagerState: !1,
          eagerState: null,
          next: null
        }, Rr(t) ? Mu(e, l) : (l = ro(t, e, l, s), l !== null && (ze(l, t, s), Au(l, e, s)));
      }
      function Cu(t, e, l) {
        var s = Oe();
        Ml(t, e, l, s);
      }
      function Ml(t, e, l, s) {
        var c = {
          lane: s,
          revertLane: 0,
          gesture: null,
          action: l,
          hasEagerState: !1,
          eagerState: null,
          next: null
        };
        if (Rr(t)) Mu(e, c);
        else {
          var m = t.alternate;
          if (t.lanes === 0 && (m === null || m.lanes === 0) && (m = e.lastRenderedReducer, m !== null))
            try {
              var _ = e.lastRenderedState, A = m(_, l);
              if (c.hasEagerState = !0, c.eagerState = A, Be(A, _))
                return zr(t, e, c, 0), Bt === null && Er(), !1;
            } catch {
            } finally {
            }
          if (l = ro(t, e, c, s), l !== null)
            return ze(l, t, s), Au(l, e, s), !0;
        }
        return !1;
      }
      function No(t, e, l, s) {
        if (s = {
          lane: 2,
          revertLane: kl(),
          gesture: null,
          action: s,
          hasEagerState: !1,
          eagerState: null,
          next: null
        }, Rr(t)) {
          if (e) throw Error(o(479));
        } else
          e = ro(
            t,
            l,
            s,
            2
          ), e !== null && ze(e, t, 2);
      }
      function Rr(t) {
        var e = t.alternate;
        return t === wt || e !== null && e === wt;
      }
      function Mu(t, e) {
        al = si = !0;
        var l = t.pending;
        l === null ? e.next = e : (e.next = l.next, l.next = e), t.pending = e;
      }
      function Au(t, e, l) {
        if ((l & 4194048) !== 0) {
          var s = e.lanes;
          s &= t.pendingLanes, l |= s, e.lanes = l, x(t, l);
        }
      }
      function To(t, e, l, s) {
        e = t.memoizedState, l = l(s, e), l = l == null ? e : as({}, e, l), t.memoizedState = l, t.lanes === 0 && (t.updateQueue.baseState = l);
      }
      function ju(t, e, l, s, c, m, _) {
        return t = t.stateNode, typeof t.shouldComponentUpdate == "function" ? t.shouldComponentUpdate(s, m, _) : e.prototype && e.prototype.isPureReactComponent ? !yt(l, s) || !yt(c, m) : !0;
      }
      function Ou(t, e, l, s) {
        t = e.state, typeof e.componentWillReceiveProps == "function" && e.componentWillReceiveProps(l, s), typeof e.UNSAFE_componentWillReceiveProps == "function" && e.UNSAFE_componentWillReceiveProps(l, s), e.state !== t && Ts.enqueueReplaceState(e, e.state, null);
      }
      function va(t, e) {
        var l = e;
        if ("ref" in e) {
          l = {};
          for (var s in e)
            s !== "ref" && (l[s] = e[s]);
        }
        if (t = t.defaultProps) {
          l === e && (l = as({}, l));
          for (var c in t)
            l[c] === void 0 && (l[c] = t[c]);
        }
        return l;
      }
      function Dr(t, e) {
        try {
          var l = t.onUncaughtError;
          l(e.value, { componentStack: e.stack });
        } catch (s) {
          setTimeout(function() {
            throw s;
          });
        }
      }
      function Ru(t, e, l) {
        try {
          var s = t.onCaughtError;
          s(l.value, {
            componentStack: l.stack,
            errorBoundary: e.tag === 1 ? e.stateNode : null
          });
        } catch (c) {
          setTimeout(function() {
            throw c;
          });
        }
      }
      function Co(t, e, l) {
        return l = Ln(l), l.tag = 3, l.payload = { element: null }, l.callback = function() {
          Dr(t, e);
        }, l;
      }
      function Du(t) {
        return t = Ln(t), t.tag = 3, t;
      }
      function Hu(t, e, l, s) {
        var c = l.type.getDerivedStateFromError;
        if (typeof c == "function") {
          var m = s.value;
          t.payload = function() {
            return c(m);
          }, t.callback = function() {
            Ru(e, l, s);
          };
        }
        var _ = l.stateNode;
        _ !== null && typeof _.componentDidCatch == "function" && (t.callback = function() {
          Ru(e, l, s), typeof c != "function" && (ta === null ? ta = /* @__PURE__ */ new Set([this]) : ta.add(this));
          var A = s.stack;
          this.componentDidCatch(s.value, {
            componentStack: A !== null ? A : ""
          });
        });
      }
      function jh(t, e, l, s, c) {
        if (l.flags |= 32768, s !== null && typeof s == "object" && typeof s.then == "function") {
          if (e = l.alternate, e !== null && Hn(
            e,
            l,
            c,
            !0
          ), l = Ue.current, l !== null) {
            switch (l.tag) {
              case 31:
              case 13:
                return Ze === null ? Qr() : l.alternate === null && Wt === 0 && (Wt = 3), l.flags &= -257, l.flags |= 65536, l.lanes = c, s === ii ? l.flags |= 16384 : (e = l.updateQueue, e === null ? l.updateQueue = /* @__PURE__ */ new Set([s]) : e.add(s), Io(t, s, c)), !1;
              case 22:
                return l.flags |= 65536, s === ii ? l.flags |= 16384 : (e = l.updateQueue, e === null ? (e = {
                  transitions: null,
                  markerInstances: null,
                  retryQueue: /* @__PURE__ */ new Set([s])
                }, l.updateQueue = e) : (l = e.retryQueue, l === null ? e.retryQueue = /* @__PURE__ */ new Set([s]) : l.add(s)), Io(t, s, c)), !1;
            }
            throw Error(o(435, l.tag));
          }
          return Io(t, s, c), Qr(), !1;
        }
        if (Ct)
          return e = Ue.current, e !== null ? ((e.flags & 65536) === 0 && (e.flags |= 256), e.flags |= 65536, e.lanes = c, s !== xs && (t = Error(o(422), { cause: s }), ma(
            Q(t, l)
          ))) : (s !== xs && (e = Error(o(423), {
            cause: s
          }), ma(
            Q(e, l)
          )), t = t.current.alternate, t.flags |= 65536, c &= -c, t.lanes |= c, s = Q(s, l), c = Co(
            t.stateNode,
            s,
            c
          ), so(t, c), Wt !== 4 && (Wt = 2)), !1;
        var m = Error(o(520), { cause: s });
        if (m = Q(m, l), Wl === null ? Wl = [m] : Wl.push(m), Wt !== 4 && (Wt = 2), e === null) return !0;
        s = Q(s, l), l = e;
        do {
          switch (l.tag) {
            case 3:
              return l.flags |= 65536, t = c & -c, l.lanes |= t, t = Co(l.stateNode, s, t), so(l, t), !1;
            case 1:
              if (e = l.type, m = l.stateNode, (l.flags & 128) === 0 && (typeof e.getDerivedStateFromError == "function" || m !== null && typeof m.componentDidCatch == "function" && (ta === null || !ta.has(
                m
              ))))
                return l.flags |= 65536, c &= -c, l.lanes |= c, c = Du(c), Hu(
                  c,
                  t,
                  l,
                  s
                ), so(l, c), !1;
          }
          l = l.return;
        } while (l !== null);
        return !1;
      }
      function de(t, e, l, s) {
        e.child = t === null ? kf(e, null, l, s) : Ta(
          e,
          t.child,
          l,
          s
        );
      }
      function Bu(t, e, l, s, c) {
        l = l.render;
        var m = e.ref;
        if ("ref" in s) {
          var _ = {};
          for (var A in s)
            A !== "ref" && (_[A] = s[A]);
        } else _ = s;
        return cn(e), s = po(
          t,
          e,
          l,
          _,
          m,
          c
        ), A = ho(), t !== null && !ee ? (go(t, e, c), wn(t, e, c)) : (Ct && A && F(e), e.flags |= 1, de(t, e, s, c), e.child);
      }
      function Uu(t, e, l, s, c) {
        if (t === null) {
          var m = l.type;
          return typeof m == "function" && !Po(m) && m.defaultProps === void 0 && l.compare === null ? (e.tag = 15, e.type = m, qu(
            t,
            e,
            m,
            s,
            c
          )) : (t = Xr(
            l.type,
            null,
            s,
            e,
            e.mode,
            c
          ), t.ref = e.ref, t.return = e, e.child = t);
        }
        if (m = t.child, !Ho(t, c)) {
          var _ = m.memoizedProps;
          if (l = l.compare, l = l !== null ? l : yt, l(_, s) && t.ref === e.ref)
            return wn(
              t,
              e,
              c
            );
        }
        return e.flags |= 1, t = Sn(m, s), t.ref = e.ref, t.return = e, e.child = t;
      }
      function qu(t, e, l, s, c) {
        if (t !== null) {
          var m = t.memoizedProps;
          if (yt(m, s) && t.ref === e.ref)
            if (ee = !1, e.pendingProps = s = m, Ho(t, c))
              (t.flags & 131072) !== 0 && (ee = !0);
            else
              return e.lanes = t.lanes, wn(t, e, c);
        }
        return Mo(
          t,
          e,
          l,
          s,
          c
        );
      }
      function Lu(t, e, l, s) {
        var c = s.children, m = t !== null ? t.memoizedState : null;
        if (t === null && e.stateNode === null && (e.stateNode = {
          _visibility: 1,
          _pendingMarkers: null,
          _retryCache: null,
          _transitions: null
        }), s.mode === "hidden") {
          if ((e.flags & 128) !== 0) {
            if (m = m !== null ? m.baseLanes | l : l, t !== null) {
              for (s = e.child = t.child, c = 0; s !== null; )
                c = c | s.lanes | s.childLanes, s = s.sibling;
              s = c & ~m;
            } else s = 0, e.child = null;
            return Gu(
              t,
              e,
              m,
              l,
              s
            );
          }
          if ((l & 536870912) !== 0)
            e.memoizedState = { baseLanes: 0, cachePool: null }, t !== null && ga(
              e,
              m !== null ? m.cachePool : null
            ), m !== null ? Wc(e, m) : co(), $c(e);
          else
            return s = e.lanes = 536870912, Gu(
              t,
              e,
              m !== null ? m.baseLanes | l : l,
              l,
              s
            );
        } else
          m !== null ? (ga(e, m.cachePool), Wc(e, m), Vn(), e.memoizedState = null) : (t !== null && ga(e, null), co(), Vn());
        return de(t, e, c, l), e.child;
      }
      function Al(t, e) {
        return t !== null && t.tag === 22 || e.stateNode !== null || (e.stateNode = {
          _visibility: 1,
          _pendingMarkers: null,
          _retryCache: null,
          _transitions: null
        }), e.sibling;
      }
      function Gu(t, e, l, s, c) {
        var m = Sl();
        return m = m === null ? null : {
          parent: En ? Yt._currentValue : Yt._currentValue2,
          pool: m
        }, e.memoizedState = {
          baseLanes: l,
          cachePool: m
        }, t !== null && ga(e, null), co(), $c(e), t !== null && Hn(t, e, s, !0), e.childLanes = c, null;
      }
      function Hr(t, e) {
        return e = Ur(
          { mode: e.mode, children: e.children },
          t.mode
        ), e.ref = t.ref, t.child = e, e.return = t, e;
      }
      function Yu(t, e, l) {
        return Ta(e, t.child, null, l), t = Hr(
          e,
          e.pendingProps
        ), t.flags |= 2, je(e), e.memoizedState = null, t;
      }
      function Oh(t, e, l) {
        var s = e.pendingProps, c = (e.flags & 128) !== 0;
        if (e.flags &= -129, t === null) {
          if (Ct) {
            if (s.mode === "hidden")
              return t = Hr(e, s), e.lanes = 536870912, Al(null, t);
            if (fo(e), (t = Gt) ? (t = t0(
              t,
              Ke
            ), t !== null && (e.memoizedState = {
              dehydrated: t,
              treeContext: Jn !== null ? { id: mn, overflow: pn } : null,
              retryLane: 536870912,
              hydrationErrors: null
            }, l = qd(t), l.return = e, e.child = l, me = e, Gt = null)) : t = null, t === null) throw gt(e);
            return e.lanes = 536870912, null;
          }
          return Hr(e, s);
        }
        var m = t.memoizedState;
        if (m !== null) {
          var _ = m.dehydrated;
          if (fo(e), c)
            if (e.flags & 256)
              e.flags &= -257, e = Yu(
                t,
                e,
                l
              );
            else if (e.memoizedState !== null)
              e.child = t.child, e.flags |= 128, e = null;
            else throw Error(o(558));
          else if (ee || Hn(
            t,
            e,
            l,
            !1
          ), c = (l & t.childLanes) !== 0, ee || c) {
            if (s = Bt, s !== null && (_ = k(s, l), _ !== 0 && _ !== m.retryLane))
              throw m.retryLane = _, ba(t, _), ze(s, t, _), Cs;
            Qr(), e = Yu(
              t,
              e,
              l
            );
          } else
            t = m.treeContext, xe && (Gt = Wg(_), me = e, Ct = !0, $n = null, Ke = !1, t !== null && lt(e, t)), e = Hr(e, s), e.flags |= 4096;
          return e;
        }
        return t = Sn(t.child, {
          mode: s.mode,
          children: s.children
        }), t.ref = e.ref, e.child = t, t.return = e, t;
      }
      function Br(t, e) {
        var l = e.ref;
        if (l === null)
          t !== null && t.ref !== null && (e.flags |= 4194816);
        else {
          if (typeof l != "function" && typeof l != "object")
            throw Error(o(284));
          (t === null || t.ref !== l) && (e.flags |= 4194816);
        }
      }
      function Mo(t, e, l, s, c) {
        return cn(e), l = po(
          t,
          e,
          l,
          s,
          void 0,
          c
        ), s = ho(), t !== null && !ee ? (go(t, e, c), wn(t, e, c)) : (Ct && s && F(e), e.flags |= 1, de(t, e, l, c), e.child);
      }
      function Vu(t, e, l, s, c, m) {
        return cn(e), e.updateQueue = null, l = Ic(
          e,
          s,
          l,
          c
        ), Fc(t), s = ho(), t !== null && !ee ? (go(t, e, m), wn(t, e, m)) : (Ct && s && F(e), e.flags |= 1, de(t, e, l, m), e.child);
      }
      function Qu(t, e, l, s, c) {
        if (cn(e), e.stateNode === null) {
          var m = Za, _ = l.contextType;
          typeof _ == "object" && _ !== null && (m = Zt(_)), m = new l(s, m), e.memoizedState = m.state !== null && m.state !== void 0 ? m.state : null, m.updater = Ts, e.stateNode = m, m._reactInternals = e, m = e.stateNode, m.props = s, m.state = e.memoizedState, m.refs = {}, io(e), _ = l.contextType, m.context = typeof _ == "object" && _ !== null ? Zt(_) : Za, m.state = e.memoizedState, _ = l.getDerivedStateFromProps, typeof _ == "function" && (To(
            e,
            l,
            _,
            s
          ), m.state = e.memoizedState), typeof l.getDerivedStateFromProps == "function" || typeof m.getSnapshotBeforeUpdate == "function" || typeof m.UNSAFE_componentWillMount != "function" && typeof m.componentWillMount != "function" || (_ = m.state, typeof m.componentWillMount == "function" && m.componentWillMount(), typeof m.UNSAFE_componentWillMount == "function" && m.UNSAFE_componentWillMount(), _ !== m.state && Ts.enqueueReplaceState(
            m,
            m.state,
            null
          ), Tl(e, s, m, c), Nl(), m.state = e.memoizedState), typeof m.componentDidMount == "function" && (e.flags |= 4194308), s = !0;
        } else if (t === null) {
          m = e.stateNode;
          var A = e.memoizedProps, X = va(l, A);
          m.props = X;
          var I = m.context, nt = l.contextType;
          _ = Za, typeof nt == "object" && nt !== null && (_ = Zt(nt));
          var tt = l.getDerivedStateFromProps;
          nt = typeof tt == "function" || typeof m.getSnapshotBeforeUpdate == "function", A = e.pendingProps !== A, nt || typeof m.UNSAFE_componentWillReceiveProps != "function" && typeof m.componentWillReceiveProps != "function" || (A || I !== _) && Ou(
            e,
            m,
            s,
            _
          ), Fn = !1;
          var it = e.memoizedState;
          m.state = it, Tl(e, s, m, c), Nl(), I = e.memoizedState, A || it !== I || Fn ? (typeof tt == "function" && (To(
            e,
            l,
            tt,
            s
          ), I = e.memoizedState), (X = Fn || ju(
            e,
            l,
            X,
            s,
            it,
            I,
            _
          )) ? (nt || typeof m.UNSAFE_componentWillMount != "function" && typeof m.componentWillMount != "function" || (typeof m.componentWillMount == "function" && m.componentWillMount(), typeof m.UNSAFE_componentWillMount == "function" && m.UNSAFE_componentWillMount()), typeof m.componentDidMount == "function" && (e.flags |= 4194308)) : (typeof m.componentDidMount == "function" && (e.flags |= 4194308), e.memoizedProps = s, e.memoizedState = I), m.props = s, m.state = I, m.context = _, s = X) : (typeof m.componentDidMount == "function" && (e.flags |= 4194308), s = !1);
        } else {
          m = e.stateNode, oo(t, e), _ = e.memoizedProps, nt = va(l, _), m.props = nt, tt = e.pendingProps, it = m.context, I = l.contextType, X = Za, typeof I == "object" && I !== null && (X = Zt(I)), A = l.getDerivedStateFromProps, (I = typeof A == "function" || typeof m.getSnapshotBeforeUpdate == "function") || typeof m.UNSAFE_componentWillReceiveProps != "function" && typeof m.componentWillReceiveProps != "function" || (_ !== tt || it !== X) && Ou(
            e,
            m,
            s,
            X
          ), Fn = !1, it = e.memoizedState, m.state = it, Tl(e, s, m, c), Nl();
          var xt = e.memoizedState;
          _ !== tt || it !== xt || Fn || t !== null && t.dependencies !== null && ha(t.dependencies) ? (typeof A == "function" && (To(
            e,
            l,
            A,
            s
          ), xt = e.memoizedState), (nt = Fn || ju(
            e,
            l,
            nt,
            s,
            it,
            xt,
            X
          ) || t !== null && t.dependencies !== null && ha(t.dependencies)) ? (I || typeof m.UNSAFE_componentWillUpdate != "function" && typeof m.componentWillUpdate != "function" || (typeof m.componentWillUpdate == "function" && m.componentWillUpdate(s, xt, X), typeof m.UNSAFE_componentWillUpdate == "function" && m.UNSAFE_componentWillUpdate(
            s,
            xt,
            X
          )), typeof m.componentDidUpdate == "function" && (e.flags |= 4), typeof m.getSnapshotBeforeUpdate == "function" && (e.flags |= 1024)) : (typeof m.componentDidUpdate != "function" || _ === t.memoizedProps && it === t.memoizedState || (e.flags |= 4), typeof m.getSnapshotBeforeUpdate != "function" || _ === t.memoizedProps && it === t.memoizedState || (e.flags |= 1024), e.memoizedProps = s, e.memoizedState = xt), m.props = s, m.state = xt, m.context = X, s = nt) : (typeof m.componentDidUpdate != "function" || _ === t.memoizedProps && it === t.memoizedState || (e.flags |= 4), typeof m.getSnapshotBeforeUpdate != "function" || _ === t.memoizedProps && it === t.memoizedState || (e.flags |= 1024), s = !1);
        }
        return m = s, Br(t, e), s = (e.flags & 128) !== 0, m || s ? (m = e.stateNode, l = s && typeof l.getDerivedStateFromError != "function" ? null : m.render(), e.flags |= 1, t !== null && s ? (e.child = Ta(
          e,
          t.child,
          null,
          c
        ), e.child = Ta(
          e,
          null,
          l,
          c
        )) : de(t, e, l, c), e.memoizedState = m.state, t = e.child) : t = wn(
          t,
          e,
          c
        ), t;
      }
      function Ku(t, e, l, s) {
        return Me(), e.flags |= 256, de(t, e, l, s), e.child;
      }
      function Ao(t) {
        return { baseLanes: t, cachePool: rt() };
      }
      function jo(t, e, l) {
        return t = t !== null ? t.childLanes & ~l : 0, e && (t |= Le), t;
      }
      function Xu(t, e, l) {
        var s = e.pendingProps, c = !1, m = (e.flags & 128) !== 0, _;
        if ((_ = m) || (_ = t !== null && t.memoizedState === null ? !1 : (It.current & 2) !== 0), _ && (c = !0, e.flags &= -129), _ = (e.flags & 32) !== 0, e.flags &= -33, t === null) {
          if (Ct) {
            if (c ? Yn(e) : Vn(), (t = Gt) ? (t = e0(
              t,
              Ke
            ), t !== null && (e.memoizedState = {
              dehydrated: t,
              treeContext: Jn !== null ? { id: mn, overflow: pn } : null,
              retryLane: 536870912,
              hydrationErrors: null
            }, l = qd(t), l.return = e, e.child = l, me = e, Gt = null)) : t = null, t === null) throw gt(e);
            return ms(t) ? e.lanes = 32 : e.lanes = 536870912, null;
          }
          var A = s.children;
          return s = s.fallback, c ? (Vn(), c = e.mode, A = Ur(
            { mode: "hidden", children: A },
            c
          ), s = wa(
            s,
            c,
            l,
            null
          ), A.return = e, s.return = e, A.sibling = s, e.child = A, s = e.child, s.memoizedState = Ao(l), s.childLanes = jo(
            t,
            _,
            l
          ), e.memoizedState = Ms, Al(null, s)) : (Yn(e), Oo(e, A));
        }
        var X = t.memoizedState;
        if (X !== null && (A = X.dehydrated, A !== null)) {
          if (m)
            e.flags & 256 ? (Yn(e), e.flags &= -257, e = Ro(
              t,
              e,
              l
            )) : e.memoizedState !== null ? (Vn(), e.child = t.child, e.flags |= 128, e = null) : (Vn(), A = s.fallback, c = e.mode, s = Ur(
              { mode: "visible", children: s.children },
              c
            ), A = wa(
              A,
              c,
              l,
              null
            ), A.flags |= 2, s.return = e, A.return = e, s.sibling = A, e.child = s, Ta(
              e,
              t.child,
              null,
              l
            ), s = e.child, s.memoizedState = Ao(l), s.childLanes = jo(
              t,
              _,
              l
            ), e.memoizedState = Ms, e = Al(null, s));
          else if (Yn(e), ms(A))
            _ = Yg(A).digest, s = Error(o(419)), s.stack = "", s.digest = _, ma({ value: s, source: null, stack: null }), e = Ro(
              t,
              e,
              l
            );
          else if (ee || Hn(
            t,
            e,
            l,
            !1
          ), _ = (l & t.childLanes) !== 0, ee || _) {
            if (_ = Bt, _ !== null && (s = k(
              _,
              l
            ), s !== 0 && s !== X.retryLane))
              throw X.retryLane = s, ba(t, s), ze(_, t, s), Cs;
            fs(A) || Qr(), e = Ro(
              t,
              e,
              l
            );
          } else
            fs(A) ? (e.flags |= 192, e.child = t.child, e = null) : (t = X.treeContext, xe && (Gt = $g(
              A
            ), me = e, Ct = !0, $n = null, Ke = !1, t !== null && lt(e, t)), e = Oo(
              e,
              s.children
            ), e.flags |= 4096);
          return e;
        }
        return c ? (Vn(), A = s.fallback, c = e.mode, X = t.child, m = X.sibling, s = Sn(X, {
          mode: "hidden",
          children: s.children
        }), s.subtreeFlags = X.subtreeFlags & 65011712, m !== null ? A = Sn(
          m,
          A
        ) : (A = wa(
          A,
          c,
          l,
          null
        ), A.flags |= 2), A.return = e, s.return = e, s.sibling = A, e.child = s, Al(null, s), s = e.child, A = t.child.memoizedState, A === null ? A = Ao(l) : (c = A.cachePool, c !== null ? (X = En ? Yt._currentValue : Yt._currentValue2, c = c.parent !== X ? { parent: X, pool: X } : c) : c = rt(), A = {
          baseLanes: A.baseLanes | l,
          cachePool: c
        }), s.memoizedState = A, s.childLanes = jo(
          t,
          _,
          l
        ), e.memoizedState = Ms, Al(t.child, s)) : (Yn(e), l = t.child, t = l.sibling, l = Sn(l, {
          mode: "visible",
          children: s.children
        }), l.return = e, l.sibling = null, t !== null && (_ = e.deletions, _ === null ? (e.deletions = [t], e.flags |= 16) : _.push(t)), e.child = l, e.memoizedState = null, l);
      }
      function Oo(t, e) {
        return e = Ur(
          { mode: "visible", children: e },
          t.mode
        ), e.return = t, t.child = e;
      }
      function Ur(t, e) {
        return t = r(22, t, null, e), t.lanes = 0, t;
      }
      function Ro(t, e, l) {
        return Ta(e, t.child, null, l), t = Oo(
          e,
          e.pendingProps.children
        ), t.flags |= 2, e.memoizedState = null, t;
      }
      function Zu(t, e, l) {
        t.lanes |= e;
        var s = t.alternate;
        s !== null && (s.lanes |= e), pa(t.return, e, l);
      }
      function Do(t, e, l, s, c, m) {
        var _ = t.memoizedState;
        _ === null ? t.memoizedState = {
          isBackwards: e,
          rendering: null,
          renderingStartTime: 0,
          last: s,
          tail: l,
          tailMode: c,
          treeForkCount: m
        } : (_.isBackwards = e, _.rendering = null, _.renderingStartTime = 0, _.last = s, _.tail = l, _.tailMode = c, _.treeForkCount = m);
      }
      function Ju(t, e, l) {
        var s = e.pendingProps, c = s.revealOrder, m = s.tail;
        s = s.children;
        var _ = It.current, A = (_ & 2) !== 0;
        if (A ? (_ = _ & 1 | 2, e.flags |= 128) : _ &= 1, C(It, _), de(t, e, s, l), s = Ct ? Yl : 0, !A && t !== null && (t.flags & 128) !== 0)
          t: for (t = e.child; t !== null; ) {
            if (t.tag === 13)
              t.memoizedState !== null && Zu(t, l, e);
            else if (t.tag === 19)
              Zu(t, l, e);
            else if (t.child !== null) {
              t.child.return = t, t = t.child;
              continue;
            }
            if (t === e) break t;
            for (; t.sibling === null; ) {
              if (t.return === null || t.return === e)
                break t;
              t = t.return;
            }
            t.sibling.return = t.return, t = t.sibling;
          }
        switch (c) {
          case "forwards":
            for (l = e.child, c = null; l !== null; )
              t = l.alternate, t !== null && Tr(t) === null && (c = l), l = l.sibling;
            l = c, l === null ? (c = e.child, e.child = null) : (c = l.sibling, l.sibling = null), Do(
              e,
              !1,
              c,
              l,
              m,
              s
            );
            break;
          case "backwards":
          case "unstable_legacy-backwards":
            for (l = null, c = e.child, e.child = null; c !== null; ) {
              if (t = c.alternate, t !== null && Tr(t) === null) {
                e.child = c;
                break;
              }
              t = c.sibling, c.sibling = l, l = c, c = t;
            }
            Do(
              e,
              !0,
              l,
              null,
              m,
              s
            );
            break;
          case "together":
            Do(
              e,
              !1,
              null,
              null,
              void 0,
              s
            );
            break;
          default:
            e.memoizedState = null;
        }
        return e.child;
      }
      function wn(t, e, l) {
        if (t !== null && (e.dependencies = t.dependencies), Pn |= e.lanes, (l & e.childLanes) === 0)
          if (t !== null) {
            if (Hn(
              t,
              e,
              l,
              !1
            ), (l & e.childLanes) === 0)
              return null;
          } else return null;
        if (t !== null && e.child !== t.child)
          throw Error(o(153));
        if (e.child !== null) {
          for (t = e.child, l = Sn(t, t.pendingProps), e.child = l, l.return = e; t.sibling !== null; )
            t = t.sibling, l = l.sibling = Sn(t, t.pendingProps), l.return = e;
          l.sibling = null;
        }
        return e.child;
      }
      function Ho(t, e) {
        return (t.lanes & e) !== 0 ? !0 : (t = t.dependencies, !!(t !== null && ha(t)));
      }
      function Rh(t, e, l) {
        switch (e.tag) {
          case 3:
            ut(
              e,
              e.stateNode.containerInfo
            ), Ot(e, Yt, t.memoizedState.cache), Me();
            break;
          case 27:
          case 5:
            St(e);
            break;
          case 4:
            ut(
              e,
              e.stateNode.containerInfo
            );
            break;
          case 10:
            Ot(
              e,
              e.type,
              e.memoizedProps.value
            );
            break;
          case 31:
            if (e.memoizedState !== null)
              return e.flags |= 128, fo(e), null;
            break;
          case 13:
            var s = e.memoizedState;
            if (s !== null)
              return s.dehydrated !== null ? (Yn(e), e.flags |= 128, null) : (l & e.child.childLanes) !== 0 ? Xu(
                t,
                e,
                l
              ) : (Yn(e), t = wn(
                t,
                e,
                l
              ), t !== null ? t.sibling : null);
            Yn(e);
            break;
          case 19:
            var c = (t.flags & 128) !== 0;
            if (s = (l & e.childLanes) !== 0, s || (Hn(
              t,
              e,
              l,
              !1
            ), s = (l & e.childLanes) !== 0), c) {
              if (s)
                return Ju(
                  t,
                  e,
                  l
                );
              e.flags |= 128;
            }
            if (c = e.memoizedState, c !== null && (c.rendering = null, c.tail = null, c.lastEffect = null), C(It, It.current), s) break;
            return null;
          case 22:
            return e.lanes = 0, Lu(
              t,
              e,
              l,
              e.pendingProps
            );
          case 24:
            Ot(e, Yt, t.memoizedState.cache);
        }
        return wn(t, e, l);
      }
      function Wu(t, e, l) {
        if (t !== null)
          if (t.memoizedProps !== e.pendingProps)
            ee = !0;
          else {
            if (!Ho(t, l) && (e.flags & 128) === 0)
              return ee = !1, Rh(
                t,
                e,
                l
              );
            ee = (t.flags & 131072) !== 0;
          }
        else
          ee = !1, Ct && (e.flags & 1048576) !== 0 && M(e, Yl, e.index);
        switch (e.lanes = 0, e.tag) {
          case 16:
            t: {
              var s = e.pendingProps;
              if (t = Ee(e.elementType), e.type = t, typeof t == "function")
                Po(t) ? (s = va(t, s), e.tag = 1, e = Qu(
                  null,
                  e,
                  t,
                  s,
                  l
                )) : (e.tag = 0, e = Mo(
                  null,
                  e,
                  t,
                  s,
                  l
                ));
              else {
                if (t != null) {
                  var c = t.$$typeof;
                  if (c === rs) {
                    e.tag = 11, e = Bu(
                      null,
                      e,
                      t,
                      s,
                      l
                    );
                    break t;
                  } else if (c === ss) {
                    e.tag = 14, e = Uu(
                      null,
                      e,
                      t,
                      s,
                      l
                    );
                    break t;
                  }
                }
                throw e = b(t) || t, Error(o(306, e, ""));
              }
            }
            return e;
          case 0:
            return Mo(
              t,
              e,
              e.type,
              e.pendingProps,
              l
            );
          case 1:
            return s = e.type, c = va(
              s,
              e.pendingProps
            ), Qu(
              t,
              e,
              s,
              c,
              l
            );
          case 3:
            t: {
              if (ut(
                e,
                e.stateNode.containerInfo
              ), t === null) throw Error(o(387));
              var m = e.pendingProps;
              c = e.memoizedState, s = c.element, oo(t, e), Tl(e, m, null, l);
              var _ = e.memoizedState;
              if (m = _.cache, Ot(e, Yt, m), m !== c.cache && _l(
                e,
                [Yt],
                l,
                !0
              ), Nl(), m = _.element, xe && c.isDehydrated)
                if (c = {
                  element: m,
                  isDehydrated: !1,
                  cache: _.cache
                }, e.updateQueue.baseState = c, e.memoizedState = c, e.flags & 256) {
                  e = Ku(
                    t,
                    e,
                    m,
                    l
                  );
                  break t;
                } else if (m !== s) {
                  s = Q(
                    Error(o(424)),
                    e
                  ), ma(s), e = Ku(
                    t,
                    e,
                    m,
                    l
                  );
                  break t;
                } else
                  for (xe && (Gt = Jg(
                    e.stateNode.containerInfo
                  ), me = e, Ct = !0, $n = null, Ke = !0), l = kf(
                    e,
                    null,
                    m,
                    l
                  ), e.child = l; l; )
                    l.flags = l.flags & -3 | 4096, l = l.sibling;
              else {
                if (Me(), m === s) {
                  e = wn(
                    t,
                    e,
                    l
                  );
                  break t;
                }
                de(t, e, m, l);
              }
              e = e.child;
            }
            return e;
          case 26:
            if (tn)
              return Br(t, e), t === null ? (l = cf(
                e.type,
                null,
                e.pendingProps,
                null
              )) ? e.memoizedState = l : Ct || (e.stateNode = w0(
                e.type,
                e.pendingProps,
                Wn.current,
                e
              )) : e.memoizedState = cf(
                e.type,
                t.memoizedProps,
                e.pendingProps,
                t.memoizedState
              ), null;
          case 27:
            if (re)
              return St(e), t === null && re && Ct && (s = e.stateNode = hf(
                e.type,
                e.pendingProps,
                Wn.current,
                fe.current,
                !1
              ), me = e, Ke = !0, Gt = Fg(
                e.type,
                s,
                Gt
              )), de(
                t,
                e,
                e.pendingProps.children,
                l
              ), Br(t, e), t === null && (e.flags |= 4194304), e.child;
          case 5:
            return t === null && Ct && (v0(
              e.type,
              e.pendingProps,
              fe.current
            ), (c = s = Gt) && (s = Ig(
              s,
              e.type,
              e.pendingProps,
              Ke
            ), s !== null ? (e.stateNode = s, me = e, Gt = Zg(s), Ke = !1, c = !0) : c = !1), c || gt(e)), St(e), c = e.type, m = e.pendingProps, _ = t !== null ? t.memoizedProps : null, s = m.children, Wr(c, m) ? s = null : _ !== null && Wr(c, _) && (e.flags |= 32), e.memoizedState !== null && (c = po(
              t,
              e,
              zh,
              null,
              null,
              l
            ), En ? ka._currentValue = c : ka._currentValue2 = c), Br(t, e), de(t, e, s, l), e.child;
          case 6:
            return t === null && Ct && (y0(
              e.pendingProps,
              fe.current
            ), (t = l = Gt) && (l = Pg(
              l,
              e.pendingProps,
              Ke
            ), l !== null ? (e.stateNode = l, me = e, Gt = null, t = !0) : t = !1), t || gt(e)), null;
          case 13:
            return Xu(t, e, l);
          case 4:
            return ut(
              e,
              e.stateNode.containerInfo
            ), s = e.pendingProps, t === null ? e.child = Ta(
              e,
              null,
              s,
              l
            ) : de(t, e, s, l), e.child;
          case 11:
            return Bu(
              t,
              e,
              e.type,
              e.pendingProps,
              l
            );
          case 7:
            return de(
              t,
              e,
              e.pendingProps,
              l
            ), e.child;
          case 8:
            return de(
              t,
              e,
              e.pendingProps.children,
              l
            ), e.child;
          case 12:
            return de(
              t,
              e,
              e.pendingProps.children,
              l
            ), e.child;
          case 10:
            return s = e.pendingProps, Ot(e, e.type, s.value), de(
              t,
              e,
              s.children,
              l
            ), e.child;
          case 9:
            return c = e.type._context, s = e.pendingProps.children, cn(e), c = Zt(c), s = s(c), e.flags |= 1, de(t, e, s, l), e.child;
          case 14:
            return Uu(
              t,
              e,
              e.type,
              e.pendingProps,
              l
            );
          case 15:
            return qu(
              t,
              e,
              e.type,
              e.pendingProps,
              l
            );
          case 19:
            return Ju(
              t,
              e,
              l
            );
          case 31:
            return Oh(t, e, l);
          case 22:
            return Lu(
              t,
              e,
              l,
              e.pendingProps
            );
          case 24:
            return cn(e), s = Zt(Yt), t === null ? (c = Sl(), c === null && (c = Bt, m = Bn(), c.pooledCache = m, m.refCount++, m !== null && (c.pooledCacheLanes |= l), c = m), e.memoizedState = {
              parent: s,
              cache: c
            }, io(e), Ot(e, Yt, c)) : ((t.lanes & l) !== 0 && (oo(t, e), Tl(e, null, null, l), Nl()), c = t.memoizedState, m = e.memoizedState, c.parent !== s ? (c = { parent: s, cache: s }, e.memoizedState = c, e.lanes === 0 && (e.memoizedState = e.updateQueue.baseState = c), Ot(e, Yt, s)) : (s = m.cache, Ot(e, Yt, s), s !== c.cache && _l(
              e,
              [Yt],
              l,
              !0
            ))), de(
              t,
              e,
              e.pendingProps.children,
              l
            ), e.child;
          case 29:
            throw e.pendingProps;
        }
        throw Error(o(156, e.tag));
      }
      function Fe(t) {
        t.flags |= 4;
      }
      function qr(t) {
        fn && (t.flags |= 8);
      }
      function $u(t, e) {
        if (t !== null && t.child === e.child) return !1;
        if ((e.flags & 16) !== 0) return !0;
        for (t = e.child; t !== null; ) {
          if ((t.flags & 8218) !== 0 || (t.subtreeFlags & 8218) !== 0)
            return !0;
          t = t.sibling;
        }
        return !1;
      }
      function Bo(t, e, l, s) {
        if (ye)
          for (l = e.child; l !== null; ) {
            if (l.tag === 5 || l.tag === 6)
              us(t, l.stateNode);
            else if (!(l.tag === 4 || re && l.tag === 27) && l.child !== null) {
              l.child.return = l, l = l.child;
              continue;
            }
            if (l === e) break;
            for (; l.sibling === null; ) {
              if (l.return === null || l.return === e)
                return;
              l = l.return;
            }
            l.sibling.return = l.return, l = l.sibling;
          }
        else if (fn)
          for (var c = e.child; c !== null; ) {
            if (c.tag === 5) {
              var m = c.stateNode;
              l && s && (m = af(
                m,
                c.type,
                c.memoizedProps
              )), us(t, m);
            } else if (c.tag === 6)
              m = c.stateNode, l && s && (m = lf(
                m,
                c.memoizedProps
              )), us(t, m);
            else if (c.tag !== 4) {
              if (c.tag === 22 && c.memoizedState !== null)
                m = c.child, m !== null && (m.return = c), Bo(t, c, !0, !0);
              else if (c.child !== null) {
                c.child.return = c, c = c.child;
                continue;
              }
            }
            if (c === e) break;
            for (; c.sibling === null; ) {
              if (c.return === null || c.return === e)
                return;
              c = c.return;
            }
            c.sibling.return = c.return, c = c.sibling;
          }
      }
      function Fu(t, e, l, s) {
        var c = !1;
        if (fn)
          for (var m = e.child; m !== null; ) {
            if (m.tag === 5) {
              var _ = m.stateNode;
              l && s && (_ = af(
                _,
                m.type,
                m.memoizedProps
              )), ef(t, _);
            } else if (m.tag === 6)
              _ = m.stateNode, l && s && (_ = lf(
                _,
                m.memoizedProps
              )), ef(t, _);
            else if (m.tag !== 4) {
              if (m.tag === 22 && m.memoizedState !== null)
                c = m.child, c !== null && (c.return = m), Fu(t, m, !0, !0), c = !0;
              else if (m.child !== null) {
                m.child.return = m, m = m.child;
                continue;
              }
            }
            if (m === e) break;
            for (; m.sibling === null; ) {
              if (m.return === null || m.return === e)
                return c;
              m = m.return;
            }
            m.sibling.return = m.return, m = m.sibling;
          }
        return c;
      }
      function Iu(t, e) {
        if (fn && $u(t, e)) {
          t = e.stateNode;
          var l = t.containerInfo, s = tf();
          Fu(s, e, !1, !1), t.pendingChildren = s, Fe(e), Gg(l, s);
        }
      }
      function Uo(t, e, l, s) {
        if (ye)
          t.memoizedProps !== s && Fe(e);
        else if (fn) {
          var c = t.stateNode, m = t.memoizedProps;
          if ((t = $u(t, e)) || m !== s) {
            var _ = fe.current;
            m = Lg(
              c,
              l,
              m,
              s,
              !t,
              null
            ), m === c ? e.stateNode = c : (qr(e), Wd(
              m,
              l,
              s,
              _
            ) && Fe(e), e.stateNode = m, t && Bo(m, e, !1, !1));
          } else e.stateNode = c;
        }
      }
      function qo(t, e, l, s, c) {
        if ((t.mode & 32) !== 0 && (l === null ? mg(e, s) : pg(e, l, s))) {
          if (t.flags |= 16777216, (c & 335544128) === c || ds(e, s))
            if (Fd(t.stateNode, e, s))
              t.flags |= 8192;
            else if (Sd()) t.flags |= 8192;
            else
              throw Na = ii, Ss;
        } else t.flags &= -16777217;
      }
      function Pu(t, e) {
        if (k0(e)) {
          if (t.flags |= 16777216, !pf(e))
            if (Sd()) t.flags |= 8192;
            else
              throw Na = ii, Ss;
        } else t.flags &= -16777217;
      }
      function Lr(t, e) {
        e !== null && (t.flags |= 4), t.flags & 16384 && (e = t.tag !== 22 ? Z() : 536870912, t.lanes |= e, ol |= e);
      }
      function jl(t, e) {
        if (!Ct)
          switch (t.tailMode) {
            case "hidden":
              e = t.tail;
              for (var l = null; e !== null; )
                e.alternate !== null && (l = e), e = e.sibling;
              l === null ? t.tail = null : l.sibling = null;
              break;
            case "collapsed":
              l = t.tail;
              for (var s = null; l !== null; )
                l.alternate !== null && (s = l), l = l.sibling;
              s === null ? e || t.tail === null ? t.tail = null : t.tail.sibling = null : s.sibling = null;
          }
      }
      function Ut(t) {
        var e = t.alternate !== null && t.alternate.child === t.child, l = 0, s = 0;
        if (e)
          for (var c = t.child; c !== null; )
            l |= c.lanes | c.childLanes, s |= c.subtreeFlags & 65011712, s |= c.flags & 65011712, c.return = t, c = c.sibling;
        else
          for (c = t.child; c !== null; )
            l |= c.lanes | c.childLanes, s |= c.subtreeFlags, s |= c.flags, c.return = t, c = c.sibling;
        return t.subtreeFlags |= s, t.childLanes = l, e;
      }
      function Dh(t, e, l) {
        var s = e.pendingProps;
        switch (at(e), e.tag) {
          case 16:
          case 15:
          case 0:
          case 11:
          case 7:
          case 8:
          case 12:
          case 9:
          case 14:
            return Ut(e), null;
          case 1:
            return Ut(e), null;
          case 3:
            return l = e.stateNode, s = null, t !== null && (s = t.memoizedState.cache), e.memoizedState.cache !== s && (e.flags |= 2048), We(Yt), ft(), l.pendingContext && (l.context = l.pendingContext, l.pendingContext = null), (t === null || t.child === null) && (be(e) ? Fe(e) : t === null || t.memoizedState.isDehydrated && (e.flags & 256) === 0 || (e.flags |= 1024, sn())), Iu(t, e), Ut(e), null;
          case 26:
            if (tn) {
              var c = e.type, m = e.memoizedState;
              return t === null ? (Fe(e), m !== null ? (Ut(e), Pu(
                e,
                m
              )) : (Ut(e), qo(
                e,
                c,
                null,
                s,
                l
              ))) : m ? m !== t.memoizedState ? (Fe(e), Ut(e), Pu(
                e,
                m
              )) : (Ut(e), e.flags &= -16777217) : (m = t.memoizedProps, ye ? m !== s && Fe(e) : Uo(
                t,
                e,
                c,
                s
              ), Ut(e), qo(
                e,
                c,
                m,
                s,
                l
              )), null;
            }
          case 27:
            if (re) {
              if ($t(e), l = Wn.current, c = e.type, t !== null && e.stateNode != null)
                ye ? t.memoizedProps !== s && Fe(e) : Uo(t, e, c, s);
              else {
                if (!s) {
                  if (e.stateNode === null)
                    throw Error(o(166));
                  return Ut(e), null;
                }
                t = fe.current, be(e) ? rn(e, t) : (t = hf(
                  c,
                  s,
                  l,
                  t,
                  !0
                ), e.stateNode = t, Fe(e));
              }
              return Ut(e), null;
            }
          case 5:
            if ($t(e), c = e.type, t !== null && e.stateNode != null)
              Uo(t, e, c, s);
            else {
              if (!s) {
                if (e.stateNode === null)
                  throw Error(o(166));
                return Ut(e), null;
              }
              if (m = fe.current, be(e))
                rn(e, m), f0(
                  e.stateNode,
                  c,
                  s,
                  m
                ) && (e.flags |= 64);
              else {
                var _ = rg(
                  c,
                  s,
                  Wn.current,
                  m,
                  e
                );
                qr(e), Bo(_, e, !1, !1), e.stateNode = _, Wd(
                  _,
                  c,
                  s,
                  m
                ) && Fe(e);
              }
            }
            return Ut(e), qo(
              e,
              e.type,
              t === null ? null : t.memoizedProps,
              e.pendingProps,
              l
            ), null;
          case 6:
            if (t && e.stateNode != null)
              l = t.memoizedProps, ye ? l !== s && Fe(e) : fn && (l !== s ? (t = Wn.current, l = fe.current, qr(e), e.stateNode = $d(
                s,
                t,
                l,
                e
              )) : e.stateNode = t.stateNode);
            else {
              if (typeof s != "string" && e.stateNode === null)
                throw Error(o(166));
              if (t = Wn.current, l = fe.current, be(e)) {
                if (!xe) throw Error(o(176));
                if (t = e.stateNode, l = e.memoizedProps, s = null, c = me, c !== null)
                  switch (c.tag) {
                    case 27:
                    case 5:
                      s = c.memoizedProps;
                  }
                a0(
                  t,
                  l,
                  e,
                  s
                ) || gt(e, !0);
              } else
                qr(e), e.stateNode = $d(
                  s,
                  t,
                  l,
                  e
                );
            }
            return Ut(e), null;
          case 31:
            if (l = e.memoizedState, t === null || t.memoizedState !== null) {
              if (s = be(e), l !== null) {
                if (t === null) {
                  if (!s) throw Error(o(318));
                  if (!xe) throw Error(o(556));
                  if (t = e.memoizedState, t = t !== null ? t.dehydrated : null, !t) throw Error(o(557));
                  l0(t, e);
                } else
                  Me(), (e.flags & 128) === 0 && (e.memoizedState = null), e.flags |= 4;
                Ut(e), t = !1;
              } else
                l = sn(), t !== null && t.memoizedState !== null && (t.memoizedState.hydrationErrors = l), t = !0;
              if (!t)
                return e.flags & 256 ? (je(e), e) : (je(e), null);
              if ((e.flags & 128) !== 0)
                throw Error(o(558));
            }
            return Ut(e), null;
          case 13:
            if (s = e.memoizedState, t === null || t.memoizedState !== null && t.memoizedState.dehydrated !== null) {
              if (c = be(e), s !== null && s.dehydrated !== null) {
                if (t === null) {
                  if (!c) throw Error(o(318));
                  if (!xe) throw Error(o(344));
                  if (c = e.memoizedState, c = c !== null ? c.dehydrated : null, !c) throw Error(o(317));
                  r0(c, e);
                } else
                  Me(), (e.flags & 128) === 0 && (e.memoizedState = null), e.flags |= 4;
                Ut(e), c = !1;
              } else
                c = sn(), t !== null && t.memoizedState !== null && (t.memoizedState.hydrationErrors = c), c = !0;
              if (!c)
                return e.flags & 256 ? (je(e), e) : (je(e), null);
            }
            return je(e), (e.flags & 128) !== 0 ? (e.lanes = l, e) : (l = s !== null, t = t !== null && t.memoizedState !== null, l && (s = e.child, c = null, s.alternate !== null && s.alternate.memoizedState !== null && s.alternate.memoizedState.cachePool !== null && (c = s.alternate.memoizedState.cachePool.pool), m = null, s.memoizedState !== null && s.memoizedState.cachePool !== null && (m = s.memoizedState.cachePool.pool), m !== c && (s.flags |= 2048)), l !== t && l && (e.child.flags |= 8192), Lr(e, e.updateQueue), Ut(e), null);
          case 4:
            return ft(), Iu(t, e), t === null && cg(e.stateNode.containerInfo), Ut(e), null;
          case 10:
            return We(e.type), Ut(e), null;
          case 19:
            if (S(It), s = e.memoizedState, s === null) return Ut(e), null;
            if (c = (e.flags & 128) !== 0, m = s.rendering, m === null)
              if (c) jl(s, !1);
              else {
                if (Wt !== 0 || t !== null && (t.flags & 128) !== 0)
                  for (t = e.child; t !== null; ) {
                    if (m = Tr(t), m !== null) {
                      for (e.flags |= 128, jl(s, !1), t = m.updateQueue, e.updateQueue = t, Lr(e, t), e.subtreeFlags = 0, t = l, l = e.child; l !== null; )
                        Ud(l, t), l = l.sibling;
                      return C(
                        It,
                        It.current & 1 | 2
                      ), Ct && W(e, s.treeForkCount), e.child;
                    }
                    t = t.sibling;
                  }
                s.tail !== null && Ne() > $l && (e.flags |= 128, c = !0, jl(s, !1), e.lanes = 4194304);
              }
            else {
              if (!c)
                if (t = Tr(m), t !== null) {
                  if (e.flags |= 128, c = !0, t = t.updateQueue, e.updateQueue = t, Lr(e, t), jl(s, !0), s.tail === null && s.tailMode === "hidden" && !m.alternate && !Ct)
                    return Ut(e), null;
                } else
                  2 * Ne() - s.renderingStartTime > $l && l !== 536870912 && (e.flags |= 128, c = !0, jl(s, !1), e.lanes = 4194304);
              s.isBackwards ? (m.sibling = e.child, e.child = m) : (t = s.last, t !== null ? t.sibling = m : e.child = m, s.last = m);
            }
            return s.tail !== null ? (t = s.tail, s.rendering = t, s.tail = t.sibling, s.renderingStartTime = Ne(), t.sibling = null, l = It.current, C(
              It,
              c ? l & 1 | 2 : l & 1
            ), Ct && W(e, s.treeForkCount), t) : (Ut(e), null);
          case 22:
          case 23:
            return je(e), uo(), s = e.memoizedState !== null, t !== null ? t.memoizedState !== null !== s && (e.flags |= 8192) : s && (e.flags |= 8192), s ? (l & 536870912) !== 0 && (e.flags & 128) === 0 && (Ut(e), e.subtreeFlags & 6 && (e.flags |= 8192)) : Ut(e), l = e.updateQueue, l !== null && Lr(e, l.retryQueue), l = null, t !== null && t.memoizedState !== null && t.memoizedState.cachePool !== null && (l = t.memoizedState.cachePool.pool), s = null, e.memoizedState !== null && e.memoizedState.cachePool !== null && (s = e.memoizedState.cachePool.pool), s !== l && (e.flags |= 2048), t !== null && S(za), null;
          case 24:
            return l = null, t !== null && (l = t.memoizedState.cache), e.memoizedState.cache !== l && (e.flags |= 2048), We(Yt), Ut(e), null;
          case 25:
            return null;
          case 30:
            return null;
        }
        throw Error(o(156, e.tag));
      }
      function Hh(t, e) {
        switch (at(e), e.tag) {
          case 1:
            return t = e.flags, t & 65536 ? (e.flags = t & -65537 | 128, e) : null;
          case 3:
            return We(Yt), ft(), t = e.flags, (t & 65536) !== 0 && (t & 128) === 0 ? (e.flags = t & -65537 | 128, e) : null;
          case 26:
          case 27:
          case 5:
            return $t(e), null;
          case 31:
            if (e.memoizedState !== null) {
              if (je(e), e.alternate === null)
                throw Error(o(340));
              Me();
            }
            return t = e.flags, t & 65536 ? (e.flags = t & -65537 | 128, e) : null;
          case 13:
            if (je(e), t = e.memoizedState, t !== null && t.dehydrated !== null) {
              if (e.alternate === null)
                throw Error(o(340));
              Me();
            }
            return t = e.flags, t & 65536 ? (e.flags = t & -65537 | 128, e) : null;
          case 19:
            return S(It), null;
          case 4:
            return ft(), null;
          case 10:
            return We(e.type), null;
          case 22:
          case 23:
            return je(e), uo(), t !== null && S(za), t = e.flags, t & 65536 ? (e.flags = t & -65537 | 128, e) : null;
          case 24:
            return We(Yt), null;
          case 25:
            return null;
          default:
            return null;
        }
      }
      function td(t, e) {
        switch (at(e), e.tag) {
          case 3:
            We(Yt), ft();
            break;
          case 26:
          case 27:
          case 5:
            $t(e);
            break;
          case 4:
            ft();
            break;
          case 31:
            e.memoizedState !== null && je(e);
            break;
          case 13:
            je(e);
            break;
          case 19:
            S(It);
            break;
          case 10:
            We(e.type);
            break;
          case 22:
          case 23:
            je(e), uo(), t !== null && S(za);
            break;
          case 24:
            We(Yt);
        }
      }
      function Ol(t, e) {
        try {
          var l = e.updateQueue, s = l !== null ? l.lastEffect : null;
          if (s !== null) {
            var c = s.next;
            l = c;
            do {
              if ((l.tag & t) === t) {
                s = void 0;
                var m = l.create, _ = l.inst;
                s = m(), _.destroy = s;
              }
              l = l.next;
            } while (l !== c);
          }
        } catch (A) {
          Mt(e, e.return, A);
        }
      }
      function Qn(t, e, l) {
        try {
          var s = e.updateQueue, c = s !== null ? s.lastEffect : null;
          if (c !== null) {
            var m = c.next;
            s = m;
            do {
              if ((s.tag & t) === t) {
                var _ = s.inst, A = _.destroy;
                if (A !== void 0) {
                  _.destroy = void 0, c = e;
                  var X = l, I = A;
                  try {
                    I();
                  } catch (nt) {
                    Mt(
                      c,
                      X,
                      nt
                    );
                  }
                }
              }
              s = s.next;
            } while (s !== m);
          }
        } catch (nt) {
          Mt(e, e.return, nt);
        }
      }
      function ed(t) {
        var e = t.updateQueue;
        if (e !== null) {
          var l = t.stateNode;
          try {
            Jc(e, l);
          } catch (s) {
            Mt(t, t.return, s);
          }
        }
      }
      function nd(t, e, l) {
        l.props = va(
          t.type,
          t.memoizedProps
        ), l.state = t.memoizedState;
        try {
          l.componentWillUnmount();
        } catch (s) {
          Mt(t, e, s);
        }
      }
      function Rl(t, e) {
        try {
          var l = t.ref;
          if (l !== null) {
            switch (t.tag) {
              case 26:
              case 27:
              case 5:
                var s = Ul(t.stateNode);
                break;
              case 30:
                s = t.stateNode;
                break;
              default:
                s = t.stateNode;
            }
            typeof l == "function" ? t.refCleanup = l(s) : l.current = s;
          }
        } catch (c) {
          Mt(t, e, c);
        }
      }
      function dn(t, e) {
        var l = t.ref, s = t.refCleanup;
        if (l !== null)
          if (typeof s == "function")
            try {
              s();
            } catch (c) {
              Mt(t, e, c);
            } finally {
              t.refCleanup = null, t = t.alternate, t != null && (t.refCleanup = null);
            }
          else if (typeof l == "function")
            try {
              l(null);
            } catch (c) {
              Mt(t, e, c);
            }
          else l.current = null;
      }
      function ad(t) {
        var e = t.type, l = t.memoizedProps, s = t.stateNode;
        try {
          Cg(s, e, l, t);
        } catch (c) {
          Mt(t, t.return, c);
        }
      }
      function Lo(t, e, l) {
        try {
          Mg(
            t.stateNode,
            t.type,
            l,
            e,
            t
          );
        } catch (s) {
          Mt(t, t.return, s);
        }
      }
      function ld(t) {
        return t.tag === 5 || t.tag === 3 || (tn ? t.tag === 26 : !1) || (re ? t.tag === 27 && Ka(t.type) : !1) || t.tag === 4;
      }
      function Go(t) {
        t: for (; ; ) {
          for (; t.sibling === null; ) {
            if (t.return === null || ld(t.return)) return null;
            t = t.return;
          }
          for (t.sibling.return = t.return, t = t.sibling; t.tag !== 5 && t.tag !== 6 && t.tag !== 18; ) {
            if (re && t.tag === 27 && Ka(t.type) || t.flags & 2 || t.child === null || t.tag === 4) continue t;
            t.child.return = t, t = t.child;
          }
          if (!(t.flags & 2)) return t.stateNode;
        }
      }
      function Yo(t, e, l) {
        var s = t.tag;
        if (s === 5 || s === 6)
          t = t.stateNode, e ? jg(l, t, e) : Ng(l, t);
        else if (s !== 4 && (re && s === 27 && Ka(t.type) && (l = t.stateNode, e = null), t = t.child, t !== null))
          for (Yo(t, e, l), t = t.sibling; t !== null; )
            Yo(t, e, l), t = t.sibling;
      }
      function Gr(t, e, l) {
        var s = t.tag;
        if (s === 5 || s === 6)
          t = t.stateNode, e ? Ag(l, t, e) : zg(l, t);
        else if (s !== 4 && (re && s === 27 && Ka(t.type) && (l = t.stateNode), t = t.child, t !== null))
          for (Gr(t, e, l), t = t.sibling; t !== null; )
            Gr(t, e, l), t = t.sibling;
      }
      function rd(t, e, l) {
        t = t.containerInfo;
        try {
          nf(t, l);
        } catch (s) {
          Mt(e, e.return, s);
        }
      }
      function id(t) {
        var e = t.stateNode, l = t.memoizedProps;
        try {
          E0(
            t.type,
            l,
            e,
            t
          );
        } catch (s) {
          Mt(t, t.return, s);
        }
      }
      function Bh(t, e) {
        for (ag(t.containerInfo), ce = e; ce !== null; )
          if (t = ce, e = t.child, (t.subtreeFlags & 1028) !== 0 && e !== null)
            e.return = t, ce = e;
          else
            for (; ce !== null; ) {
              t = ce;
              var l = t.alternate;
              switch (e = t.flags, t.tag) {
                case 0:
                  if ((e & 4) !== 0 && (e = t.updateQueue, e = e !== null ? e.events : null, e !== null))
                    for (var s = 0; s < e.length; s++) {
                      var c = e[s];
                      c.ref.impl = c.nextImpl;
                    }
                  break;
                case 11:
                case 15:
                  break;
                case 1:
                  if ((e & 1024) !== 0 && l !== null) {
                    e = void 0, s = t, c = l.memoizedProps, l = l.memoizedState;
                    var m = s.stateNode;
                    try {
                      var _ = va(
                        s.type,
                        c
                      );
                      e = m.getSnapshotBeforeUpdate(
                        _,
                        l
                      ), m.__reactInternalSnapshotBeforeUpdate = e;
                    } catch (A) {
                      Mt(s, s.return, A);
                    }
                  }
                  break;
                case 3:
                  (e & 1024) !== 0 && ye && qg(t.stateNode.containerInfo);
                  break;
                case 5:
                case 26:
                case 27:
                case 6:
                case 4:
                case 17:
                  break;
                default:
                  if ((e & 1024) !== 0)
                    throw Error(o(163));
              }
              if (e = t.sibling, e !== null) {
                e.return = t.return, ce = e;
                break;
              }
              ce = t.return;
            }
      }
      function od(t, e, l) {
        var s = l.flags;
        switch (l.tag) {
          case 0:
          case 11:
          case 15:
            _n(t, l), s & 4 && Ol(5, l);
            break;
          case 1:
            if (_n(t, l), s & 4)
              if (t = l.stateNode, e === null)
                try {
                  t.componentDidMount();
                } catch (_) {
                  Mt(l, l.return, _);
                }
              else {
                var c = va(
                  l.type,
                  e.memoizedProps
                );
                e = e.memoizedState;
                try {
                  t.componentDidUpdate(
                    c,
                    e,
                    t.__reactInternalSnapshotBeforeUpdate
                  );
                } catch (_) {
                  Mt(
                    l,
                    l.return,
                    _
                  );
                }
              }
            s & 64 && ed(l), s & 512 && Rl(l, l.return);
            break;
          case 3:
            if (_n(t, l), s & 64 && (s = l.updateQueue, s !== null)) {
              if (t = null, l.child !== null)
                switch (l.child.tag) {
                  case 27:
                  case 5:
                    t = Ul(l.child.stateNode);
                    break;
                  case 1:
                    t = l.child.stateNode;
                }
              try {
                Jc(s, t);
              } catch (_) {
                Mt(l, l.return, _);
              }
            }
            break;
          case 27:
            re && e === null && s & 4 && id(l);
          case 26:
          case 5:
            if (_n(t, l), e === null) {
              if (s & 4) ad(l);
              else if (s & 64) {
                t = l.type, e = l.memoizedProps, c = l.stateNode;
                try {
                  s0(
                    c,
                    t,
                    e,
                    l
                  );
                } catch (_) {
                  Mt(l, l.return, _);
                }
              }
            }
            s & 512 && Rl(l, l.return);
            break;
          case 12:
            _n(t, l);
            break;
          case 31:
            _n(t, l), s & 4 && cd(t, l);
            break;
          case 13:
            _n(t, l), s & 4 && ud(t, l), s & 64 && (s = l.memoizedState, s !== null && (s = s.dehydrated, s !== null && (l = Qh.bind(
              null,
              l
            ), Vg(s, l))));
            break;
          case 22:
            if (s = l.memoizedState !== null || Cn, !s) {
              e = e !== null && e.memoizedState !== null || ne, c = Cn;
              var m = ne;
              Cn = s, (ne = e) && !m ? kn(
                t,
                l,
                (l.subtreeFlags & 8772) !== 0
              ) : _n(t, l), Cn = c, ne = m;
            }
            break;
          case 30:
            break;
          default:
            _n(t, l);
        }
      }
      function sd(t) {
        var e = t.alternate;
        e !== null && (t.alternate = null, sd(e)), t.child = null, t.deletions = null, t.sibling = null, t.tag === 5 && (e = t.stateNode, e !== null && fg(e)), t.stateNode = null, t.return = null, t.dependencies = null, t.memoizedProps = null, t.memoizedState = null, t.pendingProps = null, t.stateNode = null, t.updateQueue = null;
      }
      function Ie(t, e, l) {
        for (l = l.child; l !== null; )
          Vo(
            t,
            e,
            l
          ), l = l.sibling;
      }
      function Vo(t, e, l) {
        if (He && typeof He.onCommitFiberUnmount == "function")
          try {
            He.onCommitFiberUnmount(Gl, l);
          } catch {
          }
        switch (l.tag) {
          case 26:
            if (tn) {
              ne || dn(l, e), Ie(
                t,
                e,
                l
              ), l.memoizedState ? df(l.memoizedState) : l.stateNode && mf(l.stateNode);
              break;
            }
          case 27:
            if (re) {
              ne || dn(l, e);
              var s = ae, c = Te;
              Ka(l.type) && (ae = l.stateNode, Te = !1), Ie(
                t,
                e,
                l
              ), gf(l.stateNode), ae = s, Te = c;
              break;
            }
          case 5:
            ne || dn(l, e);
          case 6:
            if (ye) {
              if (s = ae, c = Te, ae = null, Ie(
                t,
                e,
                l
              ), ae = s, Te = c, ae !== null)
                if (Te)
                  try {
                    Rg(ae, l.stateNode);
                  } catch (m) {
                    Mt(
                      l,
                      e,
                      m
                    );
                  }
                else
                  try {
                    Og(ae, l.stateNode);
                  } catch (m) {
                    Mt(
                      l,
                      e,
                      m
                    );
                  }
            } else
              Ie(
                t,
                e,
                l
              );
            break;
          case 18:
            ye && ae !== null && (Te ? h0(
              ae,
              l.stateNode
            ) : p0(ae, l.stateNode));
            break;
          case 4:
            ye ? (s = ae, c = Te, ae = l.stateNode.containerInfo, Te = !0, Ie(
              t,
              e,
              l
            ), ae = s, Te = c) : (fn && rd(
              l.stateNode,
              l,
              tf()
            ), Ie(
              t,
              e,
              l
            ));
            break;
          case 0:
          case 11:
          case 14:
          case 15:
            Qn(2, l, e), ne || Qn(4, l, e), Ie(
              t,
              e,
              l
            );
            break;
          case 1:
            ne || (dn(l, e), s = l.stateNode, typeof s.componentWillUnmount == "function" && nd(
              l,
              e,
              s
            )), Ie(
              t,
              e,
              l
            );
            break;
          case 21:
            Ie(
              t,
              e,
              l
            );
            break;
          case 22:
            ne = (s = ne) || l.memoizedState !== null, Ie(
              t,
              e,
              l
            ), ne = s;
            break;
          default:
            Ie(
              t,
              e,
              l
            );
        }
      }
      function cd(t, e) {
        if (xe && e.memoizedState === null && (t = e.alternate, t !== null && (t = t.memoizedState, t !== null))) {
          t = t.dehydrated;
          try {
            u0(t);
          } catch (l) {
            Mt(e, e.return, l);
          }
        }
      }
      function ud(t, e) {
        if (xe && e.memoizedState === null && (t = e.alternate, t !== null && (t = t.memoizedState, t !== null && (t = t.dehydrated, t !== null))))
          try {
            d0(t);
          } catch (l) {
            Mt(e, e.return, l);
          }
      }
      function Uh(t) {
        switch (t.tag) {
          case 31:
          case 13:
          case 19:
            var e = t.stateNode;
            return e === null && (e = t.stateNode = new zf()), e;
          case 22:
            return t = t.stateNode, e = t._retryCache, e === null && (e = t._retryCache = new zf()), e;
          default:
            throw Error(o(435, t.tag));
        }
      }
      function Yr(t, e) {
        var l = Uh(t);
        e.forEach(function(s) {
          if (!l.has(s)) {
            l.add(s);
            var c = Kh.bind(null, t, s);
            s.then(c, c);
          }
        });
      }
      function ve(t, e) {
        var l = e.deletions;
        if (l !== null)
          for (var s = 0; s < l.length; s++) {
            var c = l[s], m = t, _ = e;
            if (ye) {
              var A = _;
              t: for (; A !== null; ) {
                switch (A.tag) {
                  case 27:
                    if (re) {
                      if (Ka(A.type)) {
                        ae = A.stateNode, Te = !1;
                        break t;
                      }
                      break;
                    }
                  case 5:
                    ae = A.stateNode, Te = !1;
                    break t;
                  case 3:
                  case 4:
                    ae = A.stateNode.containerInfo, Te = !0;
                    break t;
                }
                A = A.return;
              }
              if (ae === null) throw Error(o(160));
              Vo(m, _, c), ae = null, Te = !1;
            } else Vo(m, _, c);
            m = c.alternate, m !== null && (m.return = null), c.return = null;
          }
        if (e.subtreeFlags & 13886)
          for (e = e.child; e !== null; )
            dd(e, t), e = e.sibling;
      }
      function dd(t, e) {
        var l = t.alternate, s = t.flags;
        switch (t.tag) {
          case 0:
          case 11:
          case 14:
          case 15:
            ve(e, t), ke(t), s & 4 && (Qn(3, t, t.return), Ol(3, t), Qn(5, t, t.return));
            break;
          case 1:
            ve(e, t), ke(t), s & 512 && (ne || l === null || dn(l, l.return)), s & 64 && Cn && (t = t.updateQueue, t !== null && (s = t.callbacks, s !== null && (l = t.shared.hiddenCallbacks, t.shared.hiddenCallbacks = l === null ? s : l.concat(s))));
            break;
          case 26:
            if (tn) {
              var c = en;
              if (ve(e, t), ke(t), s & 512 && (ne || l === null || dn(l, l.return)), s & 4) {
                s = l !== null ? l.memoizedState : null;
                var m = t.memoizedState;
                l === null ? m === null ? t.stateNode === null ? t.stateNode = x0(
                  c,
                  t.type,
                  t.memoizedProps,
                  t
                ) : ff(
                  c,
                  t.type,
                  t.stateNode
                ) : t.stateNode = uf(
                  c,
                  m,
                  t.memoizedProps
                ) : s !== m ? (s === null ? l.stateNode !== null && mf(l.stateNode) : df(s), m === null ? ff(
                  c,
                  t.type,
                  t.stateNode
                ) : uf(
                  c,
                  m,
                  t.memoizedProps
                )) : m === null && t.stateNode !== null && Lo(
                  t,
                  t.memoizedProps,
                  l.memoizedProps
                );
              }
              break;
            }
          case 27:
            if (re) {
              ve(e, t), ke(t), s & 512 && (ne || l === null || dn(l, l.return)), l !== null && s & 4 && Lo(
                t,
                t.memoizedProps,
                l.memoizedProps
              );
              break;
            }
          case 5:
            if (ve(e, t), ke(t), s & 512 && (ne || l === null || dn(l, l.return)), ye) {
              if (t.flags & 32) {
                c = t.stateNode;
                try {
                  Pd(c);
                } catch (tt) {
                  Mt(t, t.return, tt);
                }
              }
              s & 4 && t.stateNode != null && (c = t.memoizedProps, Lo(
                t,
                c,
                l !== null ? l.memoizedProps : c
              )), s & 1024 && (As = !0);
            } else
              fn && t.alternate !== null && (t.alternate.stateNode = t.stateNode);
            break;
          case 6:
            if (ve(e, t), ke(t), s & 4 && ye) {
              if (t.stateNode === null)
                throw Error(o(162));
              s = t.memoizedProps, l = l !== null ? l.memoizedProps : s, c = t.stateNode;
              try {
                Tg(c, l, s);
              } catch (tt) {
                Mt(t, t.return, tt);
              }
            }
            break;
          case 3:
            if (tn ? (_0(), c = en, en = ps(e.containerInfo), ve(e, t), en = c) : ve(e, t), ke(t), s & 4) {
              if (ye && xe && l !== null && l.memoizedState.isDehydrated)
                try {
                  c0(e.containerInfo);
                } catch (tt) {
                  Mt(t, t.return, tt);
                }
              if (fn) {
                s = e.containerInfo, l = e.pendingChildren;
                try {
                  nf(s, l);
                } catch (tt) {
                  Mt(t, t.return, tt);
                }
              }
            }
            As && (As = !1, fd(t));
            break;
          case 4:
            tn ? (l = en, en = ps(
              t.stateNode.containerInfo
            ), ve(e, t), ke(t), en = l) : (ve(e, t), ke(t)), s & 4 && fn && rd(
              t.stateNode,
              t,
              t.stateNode.pendingChildren
            );
            break;
          case 12:
            ve(e, t), ke(t);
            break;
          case 31:
            ve(e, t), ke(t), s & 4 && (s = t.updateQueue, s !== null && (t.updateQueue = null, Yr(t, s)));
            break;
          case 13:
            ve(e, t), ke(t), t.child.flags & 8192 && t.memoizedState !== null != (l !== null && l.memoizedState !== null) && (hi = Ne()), s & 4 && (s = t.updateQueue, s !== null && (t.updateQueue = null, Yr(t, s)));
            break;
          case 22:
            c = t.memoizedState !== null;
            var _ = l !== null && l.memoizedState !== null, A = Cn, X = ne;
            if (Cn = A || c, ne = X || _, ve(e, t), ne = X, Cn = A, ke(t), s & 8192 && (e = t.stateNode, e._visibility = c ? e._visibility & -2 : e._visibility | 1, c && (l === null || _ || Cn || ne || ya(t)), ye)) {
              t: if (l = null, ye)
                for (e = t; ; ) {
                  if (e.tag === 5 || tn && e.tag === 26) {
                    if (l === null) {
                      _ = l = e;
                      try {
                        m = _.stateNode, c ? Dg(m) : Bg(
                          _.stateNode,
                          _.memoizedProps
                        );
                      } catch (tt) {
                        Mt(_, _.return, tt);
                      }
                    }
                  } else if (e.tag === 6) {
                    if (l === null) {
                      _ = e;
                      try {
                        var I = _.stateNode;
                        c ? Hg(I) : Ug(I, _.memoizedProps);
                      } catch (tt) {
                        Mt(_, _.return, tt);
                      }
                    }
                  } else if (e.tag === 18) {
                    if (l === null) {
                      _ = e;
                      try {
                        var nt = _.stateNode;
                        c ? g0(nt) : b0(_.stateNode);
                      } catch (tt) {
                        Mt(_, _.return, tt);
                      }
                    }
                  } else if ((e.tag !== 22 && e.tag !== 23 || e.memoizedState === null || e === t) && e.child !== null) {
                    e.child.return = e, e = e.child;
                    continue;
                  }
                  if (e === t) break t;
                  for (; e.sibling === null; ) {
                    if (e.return === null || e.return === t)
                      break t;
                    l === e && (l = null), e = e.return;
                  }
                  l === e && (l = null), e.sibling.return = e.return, e = e.sibling;
                }
            }
            s & 4 && (s = t.updateQueue, s !== null && (l = s.retryQueue, l !== null && (s.retryQueue = null, Yr(t, l))));
            break;
          case 19:
            ve(e, t), ke(t), s & 4 && (s = t.updateQueue, s !== null && (t.updateQueue = null, Yr(t, s)));
            break;
          case 30:
            break;
          case 21:
            break;
          default:
            ve(e, t), ke(t);
        }
      }
      function ke(t) {
        var e = t.flags;
        if (e & 2) {
          try {
            for (var l, s = t.return; s !== null; ) {
              if (ld(s)) {
                l = s;
                break;
              }
              s = s.return;
            }
            if (ye) {
              if (l == null) throw Error(o(160));
              switch (l.tag) {
                case 27:
                  if (re) {
                    var c = l.stateNode, m = Go(t);
                    Gr(t, m, c);
                    break;
                  }
                case 5:
                  var _ = l.stateNode;
                  l.flags & 32 && (Pd(_), l.flags &= -33);
                  var A = Go(t);
                  Gr(t, A, _);
                  break;
                case 3:
                case 4:
                  var X = l.stateNode.containerInfo, I = Go(t);
                  Yo(
                    t,
                    I,
                    X
                  );
                  break;
                default:
                  throw Error(o(161));
              }
            }
          } catch (nt) {
            Mt(t, t.return, nt);
          }
          t.flags &= -3;
        }
        e & 4096 && (t.flags &= -4097);
      }
      function fd(t) {
        if (t.subtreeFlags & 1024)
          for (t = t.child; t !== null; ) {
            var e = t;
            fd(e), e.tag === 5 && e.flags & 1024 && bg(e.stateNode), t = t.sibling;
          }
      }
      function _n(t, e) {
        if (e.subtreeFlags & 8772)
          for (e = e.child; e !== null; )
            od(t, e.alternate, e), e = e.sibling;
      }
      function ya(t) {
        for (t = t.child; t !== null; ) {
          var e = t;
          switch (e.tag) {
            case 0:
            case 11:
            case 14:
            case 15:
              Qn(4, e, e.return), ya(e);
              break;
            case 1:
              dn(e, e.return);
              var l = e.stateNode;
              typeof l.componentWillUnmount == "function" && nd(
                e,
                e.return,
                l
              ), ya(e);
              break;
            case 27:
              re && gf(e.stateNode);
            case 26:
            case 5:
              dn(e, e.return), ya(e);
              break;
            case 22:
              e.memoizedState === null && ya(e);
              break;
            case 30:
              ya(e);
              break;
            default:
              ya(e);
          }
          t = t.sibling;
        }
      }
      function kn(t, e, l) {
        for (l = l && (e.subtreeFlags & 8772) !== 0, e = e.child; e !== null; ) {
          var s = e.alternate, c = t, m = e, _ = m.flags;
          switch (m.tag) {
            case 0:
            case 11:
            case 15:
              kn(
                c,
                m,
                l
              ), Ol(4, m);
              break;
            case 1:
              if (kn(
                c,
                m,
                l
              ), s = m, c = s.stateNode, typeof c.componentDidMount == "function")
                try {
                  c.componentDidMount();
                } catch (I) {
                  Mt(s, s.return, I);
                }
              if (s = m, c = s.updateQueue, c !== null) {
                var A = s.stateNode;
                try {
                  var X = c.shared.hiddenCallbacks;
                  if (X !== null)
                    for (c.shared.hiddenCallbacks = null, c = 0; c < X.length; c++)
                      Zc(X[c], A);
                } catch (I) {
                  Mt(s, s.return, I);
                }
              }
              l && _ & 64 && ed(m), Rl(m, m.return);
              break;
            case 27:
              re && id(m);
            case 26:
            case 5:
              kn(
                c,
                m,
                l
              ), l && s === null && _ & 4 && ad(m), Rl(m, m.return);
              break;
            case 12:
              kn(
                c,
                m,
                l
              );
              break;
            case 31:
              kn(
                c,
                m,
                l
              ), l && _ & 4 && cd(c, m);
              break;
            case 13:
              kn(
                c,
                m,
                l
              ), l && _ & 4 && ud(c, m);
              break;
            case 22:
              m.memoizedState === null && kn(
                c,
                m,
                l
              ), Rl(m, m.return);
              break;
            case 30:
              break;
            default:
              kn(
                c,
                m,
                l
              );
          }
          e = e.sibling;
        }
      }
      function Qo(t, e) {
        var l = null;
        t !== null && t.memoizedState !== null && t.memoizedState.cachePool !== null && (l = t.memoizedState.cachePool.pool), t = null, e.memoizedState !== null && e.memoizedState.cachePool !== null && (t = e.memoizedState.cachePool.pool), t !== l && (t != null && t.refCount++, l != null && Un(l));
      }
      function Ko(t, e) {
        t = null, e.alternate !== null && (t = e.alternate.memoizedState.cache), e = e.memoizedState.cache, e !== t && (e.refCount++, t != null && Un(t));
      }
      function Pe(t, e, l, s) {
        if (e.subtreeFlags & 10256)
          for (e = e.child; e !== null; )
            md(
              t,
              e,
              l,
              s
            ), e = e.sibling;
      }
      function md(t, e, l, s) {
        var c = e.flags;
        switch (e.tag) {
          case 0:
          case 11:
          case 15:
            Pe(
              t,
              e,
              l,
              s
            ), c & 2048 && Ol(9, e);
            break;
          case 1:
            Pe(
              t,
              e,
              l,
              s
            );
            break;
          case 3:
            Pe(
              t,
              e,
              l,
              s
            ), c & 2048 && (t = null, e.alternate !== null && (t = e.alternate.memoizedState.cache), e = e.memoizedState.cache, e !== t && (e.refCount++, t != null && Un(t)));
            break;
          case 12:
            if (c & 2048) {
              Pe(
                t,
                e,
                l,
                s
              ), t = e.stateNode;
              try {
                var m = e.memoizedProps, _ = m.id, A = m.onPostCommit;
                typeof A == "function" && A(
                  _,
                  e.alternate === null ? "mount" : "update",
                  t.passiveEffectDuration,
                  -0
                );
              } catch (X) {
                Mt(e, e.return, X);
              }
            } else
              Pe(
                t,
                e,
                l,
                s
              );
            break;
          case 31:
            Pe(
              t,
              e,
              l,
              s
            );
            break;
          case 13:
            Pe(
              t,
              e,
              l,
              s
            );
            break;
          case 23:
            break;
          case 22:
            m = e.stateNode, _ = e.alternate, e.memoizedState !== null ? m._visibility & 2 ? Pe(
              t,
              e,
              l,
              s
            ) : Dl(
              t,
              e
            ) : m._visibility & 2 ? Pe(
              t,
              e,
              l,
              s
            ) : (m._visibility |= 2, qa(
              t,
              e,
              l,
              s,
              (e.subtreeFlags & 10256) !== 0 || !1
            )), c & 2048 && Qo(_, e);
            break;
          case 24:
            Pe(
              t,
              e,
              l,
              s
            ), c & 2048 && Ko(e.alternate, e);
            break;
          default:
            Pe(
              t,
              e,
              l,
              s
            );
        }
      }
      function qa(t, e, l, s, c) {
        for (c = c && ((e.subtreeFlags & 10256) !== 0 || !1), e = e.child; e !== null; ) {
          var m = t, _ = e, A = l, X = s, I = _.flags;
          switch (_.tag) {
            case 0:
            case 11:
            case 15:
              qa(
                m,
                _,
                A,
                X,
                c
              ), Ol(8, _);
              break;
            case 23:
              break;
            case 22:
              var nt = _.stateNode;
              _.memoizedState !== null ? nt._visibility & 2 ? qa(
                m,
                _,
                A,
                X,
                c
              ) : Dl(
                m,
                _
              ) : (nt._visibility |= 2, qa(
                m,
                _,
                A,
                X,
                c
              )), c && I & 2048 && Qo(
                _.alternate,
                _
              );
              break;
            case 24:
              qa(
                m,
                _,
                A,
                X,
                c
              ), c && I & 2048 && Ko(_.alternate, _);
              break;
            default:
              qa(
                m,
                _,
                A,
                X,
                c
              );
          }
          e = e.sibling;
        }
      }
      function Dl(t, e) {
        if (e.subtreeFlags & 10256)
          for (e = e.child; e !== null; ) {
            var l = t, s = e, c = s.flags;
            switch (s.tag) {
              case 22:
                Dl(l, s), c & 2048 && Qo(
                  s.alternate,
                  s
                );
                break;
              case 24:
                Dl(l, s), c & 2048 && Ko(
                  s.alternate,
                  s
                );
                break;
              default:
                Dl(l, s);
            }
            e = e.sibling;
          }
      }
      function xa(t, e, l) {
        if (t.subtreeFlags & rl)
          for (t = t.child; t !== null; )
            pd(
              t,
              e,
              l
            ), t = t.sibling;
      }
      function pd(t, e, l) {
        switch (t.tag) {
          case 26:
            if (xa(
              t,
              e,
              l
            ), t.flags & rl)
              if (t.memoizedState !== null)
                S0(
                  l,
                  en,
                  t.memoizedState,
                  t.memoizedProps
                );
              else {
                var s = t.stateNode, c = t.type;
                t = t.memoizedProps, ((e & 335544128) === e || ds(c, t)) && Id(l, s, c, t);
              }
            break;
          case 5:
            xa(
              t,
              e,
              l
            ), t.flags & rl && (s = t.stateNode, c = t.type, t = t.memoizedProps, ((e & 335544128) === e || ds(c, t)) && Id(l, s, c, t));
            break;
          case 3:
          case 4:
            tn ? (s = en, en = ps(
              t.stateNode.containerInfo
            ), xa(
              t,
              e,
              l
            ), en = s) : xa(
              t,
              e,
              l
            );
            break;
          case 22:
            t.memoizedState === null && (s = t.alternate, s !== null && s.memoizedState !== null ? (s = rl, rl = 16777216, xa(
              t,
              e,
              l
            ), rl = s) : xa(
              t,
              e,
              l
            ));
            break;
          default:
            xa(
              t,
              e,
              l
            );
        }
      }
      function hd(t) {
        var e = t.alternate;
        if (e !== null && (t = e.child, t !== null)) {
          e.child = null;
          do
            e = t.sibling, t.sibling = null, t = e;
          while (t !== null);
        }
      }
      function Hl(t) {
        var e = t.deletions;
        if ((t.flags & 16) !== 0) {
          if (e !== null)
            for (var l = 0; l < e.length; l++) {
              var s = e[l];
              ce = s, bd(
                s,
                t
              );
            }
          hd(t);
        }
        if (t.subtreeFlags & 10256)
          for (t = t.child; t !== null; )
            gd(t), t = t.sibling;
      }
      function gd(t) {
        switch (t.tag) {
          case 0:
          case 11:
          case 15:
            Hl(t), t.flags & 2048 && Qn(9, t, t.return);
            break;
          case 3:
            Hl(t);
            break;
          case 12:
            Hl(t);
            break;
          case 22:
            var e = t.stateNode;
            t.memoizedState !== null && e._visibility & 2 && (t.return === null || t.return.tag !== 13) ? (e._visibility &= -3, Vr(t)) : Hl(t);
            break;
          default:
            Hl(t);
        }
      }
      function Vr(t) {
        var e = t.deletions;
        if ((t.flags & 16) !== 0) {
          if (e !== null)
            for (var l = 0; l < e.length; l++) {
              var s = e[l];
              ce = s, bd(
                s,
                t
              );
            }
          hd(t);
        }
        for (t = t.child; t !== null; ) {
          switch (e = t, e.tag) {
            case 0:
            case 11:
            case 15:
              Qn(8, e, e.return), Vr(e);
              break;
            case 22:
              l = e.stateNode, l._visibility & 2 && (l._visibility &= -3, Vr(e));
              break;
            default:
              Vr(e);
          }
          t = t.sibling;
        }
      }
      function bd(t, e) {
        for (; ce !== null; ) {
          var l = ce;
          switch (l.tag) {
            case 0:
            case 11:
            case 15:
              Qn(8, l, e);
              break;
            case 23:
            case 22:
              if (l.memoizedState !== null && l.memoizedState.cachePool !== null) {
                var s = l.memoizedState.cachePool.pool;
                s != null && s.refCount++;
              }
              break;
            case 24:
              Un(l.memoizedState.cache);
          }
          if (s = l.child, s !== null) s.return = l, ce = s;
          else
            t: for (l = t; ce !== null; ) {
              s = ce;
              var c = s.sibling, m = s.return;
              if (sd(s), s === l) {
                ce = null;
                break t;
              }
              if (c !== null) {
                c.return = m, ce = c;
                break t;
              }
              ce = m;
            }
        }
      }
      function Xo(t) {
        var e = sg(t);
        if (e != null) {
          if (typeof e.memoizedProps["data-testname"] != "string")
            throw Error(o(364));
          return e;
        }
        if (t = xg(t), t === null) throw Error(o(362));
        return t.stateNode.current;
      }
      function Zo(t, e) {
        var l = t.tag;
        switch (e.$$typeof) {
          case ui:
            if (t.type === e.value) return !0;
            break;
          case di:
            t: {
              for (e = e.value, t = [t, 0], l = 0; l < t.length; ) {
                var s = t[l++], c = s.tag, m = t[l++], _ = e[m];
                if (c !== 5 && c !== 26 && c !== 27 || !Ll(s)) {
                  for (; _ != null && Zo(s, _); )
                    m++, _ = e[m];
                  if (m === e.length) {
                    e = !0;
                    break t;
                  } else
                    for (s = s.child; s !== null; )
                      t.push(s, m), s = s.sibling;
                }
              }
              e = !1;
            }
            return e;
          case fi:
            if ((l === 5 || l === 26 || l === 27) && kg(t.stateNode, e.value))
              return !0;
            break;
          case pi:
            if ((l === 5 || l === 6 || l === 26 || l === 27) && (t = _g(t), t !== null && 0 <= t.indexOf(e.value)))
              return !0;
            break;
          case mi:
            if ((l === 5 || l === 26 || l === 27) && (t = t.memoizedProps["data-testname"], typeof t == "string" && t.toLowerCase() === e.value.toLowerCase()))
              return !0;
            break;
          default:
            throw Error(o(365));
        }
        return !1;
      }
      function Jo(t) {
        switch (t.$$typeof) {
          case ui:
            return "<" + (b(t.value) || "Unknown") + ">";
          case di:
            return ":has(" + (Jo(t) || "") + ")";
          case fi:
            return '[role="' + t.value + '"]';
          case pi:
            return '"' + t.value + '"';
          case mi:
            return '[data-testname="' + t.value + '"]';
          default:
            throw Error(o(365));
        }
      }
      function vd(t, e) {
        var l = [];
        t = [t, 0];
        for (var s = 0; s < t.length; ) {
          var c = t[s++], m = c.tag, _ = t[s++], A = e[_];
          if (m !== 5 && m !== 26 && m !== 27 || !Ll(c)) {
            for (; A != null && Zo(c, A); )
              _++, A = e[_];
            if (_ === e.length) l.push(c);
            else
              for (c = c.child; c !== null; )
                t.push(c, _), c = c.sibling;
          }
        }
        return l;
      }
      function Wo(t, e) {
        if (!ql) throw Error(o(363));
        t = Xo(t), t = vd(t, e), e = [], t = Array.from(t);
        for (var l = 0; l < t.length; ) {
          var s = t[l++], c = s.tag;
          if (c === 5 || c === 26 || c === 27)
            Ll(s) || e.push(s.stateNode);
          else
            for (s = s.child; s !== null; )
              t.push(s), s = s.sibling;
        }
        return e;
      }
      function Oe() {
        return (zt & 2) !== 0 && Tt !== 0 ? Tt & -Tt : mt.T !== null ? kl() : ug();
      }
      function yd() {
        if (Le === 0)
          if ((Tt & 536870912) === 0 || Ct) {
            var t = Fr;
            Fr <<= 1, (Fr & 3932160) === 0 && (Fr = 262144), Le = t;
          } else Le = 536870912;
        return t = Ue.current, t !== null && (t.flags |= 32), Le;
      }
      function ze(t, e, l) {
        (t === Bt && (Rt === 2 || Rt === 9) || t.cancelPendingCommit !== null) && (La(t, 0), Kn(
          t,
          Tt,
          Le,
          !1
        )), R(t, l), ((zt & 2) === 0 || t !== Bt) && (t === Bt && ((zt & 2) === 0 && (Ma |= l), Wt === 4 && Kn(
          t,
          Tt,
          Le,
          !1
        )), Ye(t));
      }
      function xd(t, e, l) {
        if ((zt & 6) !== 0) throw Error(o(327));
        var s = !l && (e & 127) === 0 && (e & t.expiredLanes) === 0 || N(t, e), c = s ? Gh(t, e) : Fo(t, e, !0), m = s;
        do {
          if (c === 0) {
            il && !s && Kn(t, e, 0, !1);
            break;
          } else {
            if (l = t.current.alternate, m && !qh(l)) {
              c = Fo(t, e, !1), m = !1;
              continue;
            }
            if (c === 2) {
              if (m = e, t.errorRecoveryDisabledLanes & m)
                var _ = 0;
              else
                _ = t.pendingLanes & -536870913, _ = _ !== 0 ? _ : _ & 536870912 ? 536870912 : 0;
              if (_ !== 0) {
                e = _;
                t: {
                  var A = t;
                  c = Wl;
                  var X = xe && A.current.memoizedState.isDehydrated;
                  if (X && (La(A, _).flags |= 256), _ = Fo(
                    A,
                    _,
                    !1
                  ), _ !== 2) {
                    if (js && !X) {
                      A.errorRecoveryDisabledLanes |= m, Ma |= m, c = 4;
                      break t;
                    }
                    m = Ce, Ce = c, m !== null && (Ce === null ? Ce = m : Ce.push.apply(
                      Ce,
                      m
                    ));
                  }
                  c = _;
                }
                if (m = !1, c !== 2) continue;
              }
            }
            if (c === 1) {
              La(t, 0), Kn(t, e, 0, !0);
              break;
            }
            t: {
              switch (s = t, m = c, m) {
                case 0:
                case 1:
                  throw Error(o(345));
                case 4:
                  if ((e & 4194048) !== e) break;
                case 6:
                  Kn(
                    s,
                    e,
                    Le,
                    !In
                  );
                  break t;
                case 2:
                  Ce = null;
                  break;
                case 3:
                case 5:
                  break;
                default:
                  throw Error(o(329));
              }
              if ((e & 62914560) === e && (c = hi + 300 - Ne(), 10 < c)) {
                if (Kn(
                  s,
                  e,
                  Le,
                  !In
                ), L(s, 0, !0) !== 0) break t;
                An = e, s.timeoutHandle = ig(
                  wd.bind(
                    null,
                    s,
                    l,
                    Ce,
                    gi,
                    Rs,
                    e,
                    Le,
                    Ma,
                    ol,
                    In,
                    m,
                    "Throttled",
                    -0,
                    0
                  ),
                  c
                );
                break t;
              }
              wd(
                s,
                l,
                Ce,
                gi,
                Rs,
                e,
                Le,
                Ma,
                ol,
                In,
                m,
                null,
                -0,
                0
              );
            }
          }
          break;
        } while (!0);
        Ye(t);
      }
      function wd(t, e, l, s, c, m, _, A, X, I, nt, tt, it, xt) {
        if (t.timeoutHandle = _a, tt = e.subtreeFlags, tt & 8192 || (tt & 16785408) === 16785408) {
          tt = hg(), pd(
            e,
            m,
            tt
          );
          var pe = (m & 62914560) === m ? hi - Ne() : (m & 4194048) === m ? Nf - Ne() : 0;
          if (pe = gg(
            tt,
            pe
          ), pe !== null) {
            An = m, t.cancelPendingCommit = pe(
              Md.bind(
                null,
                t,
                e,
                m,
                l,
                s,
                c,
                _,
                A,
                X,
                nt,
                tt,
                null,
                it,
                xt
              )
            ), Kn(t, m, _, !I);
            return;
          }
        }
        Md(
          t,
          e,
          m,
          l,
          s,
          c,
          _,
          A,
          X
        );
      }
      function qh(t) {
        for (var e = t; ; ) {
          var l = e.tag;
          if ((l === 0 || l === 11 || l === 15) && e.flags & 16384 && (l = e.updateQueue, l !== null && (l = l.stores, l !== null)))
            for (var s = 0; s < l.length; s++) {
              var c = l[s], m = c.getSnapshot;
              c = c.value;
              try {
                if (!Be(m(), c)) return !1;
              } catch {
                return !1;
              }
            }
          if (l = e.child, e.subtreeFlags & 16384 && l !== null)
            l.return = e, e = l;
          else {
            if (e === t) break;
            for (; e.sibling === null; ) {
              if (e.return === null || e.return === t) return !0;
              e = e.return;
            }
            e.sibling.return = e.return, e = e.sibling;
          }
        }
        return !0;
      }
      function Kn(t, e, l, s) {
        e &= ~Os, e &= ~Ma, t.suspendedLanes |= e, t.pingedLanes &= ~e, s && (t.warmLanes |= e), s = t.expirationTimes;
        for (var c = e; 0 < c; ) {
          var m = 31 - De(c), _ = 1 << m;
          s[m] = -1, c &= ~_;
        }
        l !== 0 && w(t, l, e);
      }
      function _d() {
        return (zt & 6) === 0 ? (Ae(0), !1) : !0;
      }
      function $o() {
        if (Nt !== null) {
          if (Rt === 0)
            var t = Nt.return;
          else
            t = Nt, Nn = Sa = null, bo(t), tl = null, Kl = 0, t = Nt;
          for (; t !== null; )
            td(t.alternate, t), t = t.return;
          Nt = null;
        }
      }
      function La(t, e) {
        var l = t.timeoutHandle;
        l !== _a && (t.timeoutHandle = _a, og(l)), l = t.cancelPendingCommit, l !== null && (t.cancelPendingCommit = null, l()), An = 0, $o(), Bt = t, Nt = l = Sn(t.current, null), Tt = e, Rt = 0, qe = null, In = !1, il = N(t, e), js = !1, ol = Le = Os = Ma = Pn = Wt = 0, Ce = Wl = null, Rs = !1, (e & 8) !== 0 && (e |= e & 32);
        var s = t.entangledLanes;
        if (s !== 0)
          for (t = t.entanglements, s &= e; 0 < s; ) {
            var c = 31 - De(s), m = 1 << c;
            e |= t[c], s &= ~m;
          }
        return Mn = e, Er(), l;
      }
      function kd(t, e) {
        wt = null, mt.H = Zl, e === Pa || e === ri ? (e = Pt(), Rt = 3) : e === Ss ? (e = Pt(), Rt = 4) : Rt = e === Cs ? 8 : e !== null && typeof e == "object" && typeof e.then == "function" ? 6 : 1, qe = e, Nt === null && (Wt = 1, Dr(
          t,
          Q(e, t.current)
        ));
      }
      function Sd() {
        var t = Ue.current;
        return t === null ? !0 : (Tt & 4194048) === Tt ? Ze === null : (Tt & 62914560) === Tt || (Tt & 536870912) !== 0 ? t === Ze : !1;
      }
      function Ed() {
        var t = mt.H;
        return mt.H = Zl, t === null ? Zl : t;
      }
      function zd() {
        var t = mt.A;
        return mt.A = q0, t;
      }
      function Qr() {
        Wt = 4, In || (Tt & 4194048) !== Tt && Ue.current !== null || (il = !0), (Pn & 134217727) === 0 && (Ma & 134217727) === 0 || Bt === null || Kn(
          Bt,
          Tt,
          Le,
          !1
        );
      }
      function Fo(t, e, l) {
        var s = zt;
        zt |= 2;
        var c = Ed(), m = zd();
        (Bt !== t || Tt !== e) && (gi = null, La(t, e)), e = !1;
        var _ = Wt;
        t: do
          try {
            if (Rt !== 0 && Nt !== null) {
              var A = Nt, X = qe;
              switch (Rt) {
                case 8:
                  $o(), _ = 6;
                  break t;
                case 3:
                case 2:
                case 9:
                case 6:
                  Ue.current === null && (e = !0);
                  var I = Rt;
                  if (Rt = 0, qe = null, Ga(t, A, X, I), l && il) {
                    _ = 0;
                    break t;
                  }
                  break;
                default:
                  I = Rt, Rt = 0, qe = null, Ga(t, A, X, I);
              }
            }
            Lh(), _ = Wt;
            break;
          } catch (nt) {
            kd(t, nt);
          }
        while (!0);
        return e && t.shellSuspendCounter++, Nn = Sa = null, zt = s, mt.H = c, mt.A = m, Nt === null && (Bt = null, Tt = 0, Er()), _;
      }
      function Lh() {
        for (; Nt !== null; ) Nd(Nt);
      }
      function Gh(t, e) {
        var l = zt;
        zt |= 2;
        var s = Ed(), c = zd();
        Bt !== t || Tt !== e ? (gi = null, $l = Ne() + 500, La(t, e)) : il = N(
          t,
          e
        );
        t: do
          try {
            if (Rt !== 0 && Nt !== null) {
              e = Nt;
              var m = qe;
              e: switch (Rt) {
                case 1:
                  Rt = 0, qe = null, Ga(t, e, m, 1);
                  break;
                case 2:
                case 9:
                  if (_t(m)) {
                    Rt = 0, qe = null, Td(e);
                    break;
                  }
                  e = function() {
                    Rt !== 2 && Rt !== 9 || Bt !== t || (Rt = 7), Ye(t);
                  }, m.then(e, e);
                  break t;
                case 3:
                  Rt = 7;
                  break t;
                case 4:
                  Rt = 5;
                  break t;
                case 7:
                  _t(m) ? (Rt = 0, qe = null, Td(e)) : (Rt = 0, qe = null, Ga(t, e, m, 7));
                  break;
                case 5:
                  var _ = null;
                  switch (Nt.tag) {
                    case 26:
                      _ = Nt.memoizedState;
                    case 5:
                    case 27:
                      var A = Nt, X = A.type, I = A.pendingProps;
                      if (_ ? pf(_) : Fd(A.stateNode, X, I)) {
                        Rt = 0, qe = null;
                        var nt = A.sibling;
                        if (nt !== null) Nt = nt;
                        else {
                          var tt = A.return;
                          tt !== null ? (Nt = tt, Kr(tt)) : Nt = null;
                        }
                        break e;
                      }
                  }
                  Rt = 0, qe = null, Ga(t, e, m, 5);
                  break;
                case 6:
                  Rt = 0, qe = null, Ga(t, e, m, 6);
                  break;
                case 8:
                  $o(), Wt = 6;
                  break t;
                default:
                  throw Error(o(462));
              }
            }
            Yh();
            break;
          } catch (it) {
            kd(t, it);
          }
        while (!0);
        return Nn = Sa = null, mt.H = s, mt.A = c, zt = l, Nt !== null ? 0 : (Bt = null, Tt = 0, Er(), Wt);
      }
      function Yh() {
        for (; Nt !== null && !T0(); )
          Nd(Nt);
      }
      function Nd(t) {
        var e = Wu(
          t.alternate,
          t,
          Mn
        );
        t.memoizedProps = t.pendingProps, e === null ? Kr(t) : Nt = e;
      }
      function Td(t) {
        var e = t, l = e.alternate;
        switch (e.tag) {
          case 15:
          case 0:
            e = Vu(
              l,
              e,
              e.pendingProps,
              e.type,
              void 0,
              Tt
            );
            break;
          case 11:
            e = Vu(
              l,
              e,
              e.pendingProps,
              e.type.render,
              e.ref,
              Tt
            );
            break;
          case 5:
            bo(e);
          default:
            td(l, e), e = Nt = Ud(e, Mn), e = Wu(l, e, Mn);
        }
        t.memoizedProps = t.pendingProps, e === null ? Kr(t) : Nt = e;
      }
      function Ga(t, e, l, s) {
        Nn = Sa = null, bo(e), tl = null, Kl = 0;
        var c = e.return;
        try {
          if (jh(
            t,
            c,
            e,
            l,
            Tt
          )) {
            Wt = 1, Dr(
              t,
              Q(l, t.current)
            ), Nt = null;
            return;
          }
        } catch (m) {
          if (c !== null) throw Nt = c, m;
          Wt = 1, Dr(
            t,
            Q(l, t.current)
          ), Nt = null;
          return;
        }
        e.flags & 32768 ? (Ct || s === 1 ? t = !0 : il || (Tt & 536870912) !== 0 ? t = !1 : (In = t = !0, (s === 2 || s === 9 || s === 3 || s === 6) && (s = Ue.current, s !== null && s.tag === 13 && (s.flags |= 16384))), Cd(e, t)) : Kr(e);
      }
      function Kr(t) {
        var e = t;
        do {
          if ((e.flags & 32768) !== 0) {
            Cd(
              e,
              In
            );
            return;
          }
          t = e.return;
          var l = Dh(
            e.alternate,
            e,
            Mn
          );
          if (l !== null) {
            Nt = l;
            return;
          }
          if (e = e.sibling, e !== null) {
            Nt = e;
            return;
          }
          Nt = e = t;
        } while (e !== null);
        Wt === 0 && (Wt = 5);
      }
      function Cd(t, e) {
        do {
          var l = Hh(t.alternate, t);
          if (l !== null) {
            l.flags &= 32767, Nt = l;
            return;
          }
          if (l = t.return, l !== null && (l.flags |= 32768, l.subtreeFlags = 0, l.deletions = null), !e && (t = t.sibling, t !== null)) {
            Nt = t;
            return;
          }
          Nt = t = l;
        } while (t !== null);
        Wt = 6, Nt = null;
      }
      function Md(t, e, l, s, c, m, _, A, X) {
        t.cancelPendingCommit = null;
        do
          Bl();
        while (ie !== 0);
        if ((zt & 6) !== 0) throw Error(o(327));
        if (e !== null) {
          if (e === t.current)
            throw Error(o(177));
          if (m = e.lanes | e.childLanes, m |= Es, y(
            t,
            l,
            m,
            _,
            A,
            X
          ), t === Bt && (Nt = Bt = null, Tt = 0), sl = e, ea = t, An = l, Ds = m, Hs = c, Tf = s, (e.subtreeFlags & 10256) !== 0 || (e.flags & 10256) !== 0 ? (t.callbackNode = null, t.callbackPriority = 0, Xh(bs, function() {
            return Dd(), null;
          })) : (t.callbackNode = null, t.callbackPriority = 0), s = (e.flags & 13878) !== 0, (e.subtreeFlags & 13878) !== 0 || s) {
            s = mt.T, mt.T = null, c = zn(), se(2), _ = zt, zt |= 4;
            try {
              Bh(t, e, l);
            } finally {
              zt = _, se(c), mt.T = s;
            }
          }
          ie = 1, Ad(), jd(), Od();
        }
      }
      function Ad() {
        if (ie === 1) {
          ie = 0;
          var t = ea, e = sl, l = (e.flags & 13878) !== 0;
          if ((e.subtreeFlags & 13878) !== 0 || l) {
            l = mt.T, mt.T = null;
            var s = zn();
            se(2);
            var c = zt;
            zt |= 4;
            try {
              dd(e, t), lg(t.containerInfo);
            } finally {
              zt = c, se(s), mt.T = l;
            }
          }
          t.current = e, ie = 2;
        }
      }
      function jd() {
        if (ie === 2) {
          ie = 0;
          var t = ea, e = sl, l = (e.flags & 8772) !== 0;
          if ((e.subtreeFlags & 8772) !== 0 || l) {
            l = mt.T, mt.T = null;
            var s = zn();
            se(2);
            var c = zt;
            zt |= 4;
            try {
              od(t, e.alternate, e);
            } finally {
              zt = c, se(s), mt.T = l;
            }
          }
          ie = 3;
        }
      }
      function Od() {
        if (ie === 4 || ie === 3) {
          ie = 0, C0();
          var t = ea, e = sl, l = An, s = Tf;
          (e.subtreeFlags & 10256) !== 0 || (e.flags & 10256) !== 0 ? ie = 5 : (ie = 0, sl = ea = null, Rd(t, t.pendingLanes));
          var c = t.pendingLanes;
          if (c === 0 && (ta = null), O(l), e = e.stateNode, He && typeof He.onCommitFiberRoot == "function")
            try {
              He.onCommitFiberRoot(
                Gl,
                e,
                void 0,
                (e.current.flags & 128) === 128
              );
            } catch {
            }
          if (s !== null) {
            e = mt.T, c = zn(), se(2), mt.T = null;
            try {
              for (var m = t.onRecoverableError, _ = 0; _ < s.length; _++) {
                var A = s[_];
                m(A.value, {
                  componentStack: A.stack
                });
              }
            } finally {
              mt.T = e, se(c);
            }
          }
          (An & 3) !== 0 && Bl(), Ye(t), c = t.pendingLanes, (l & 261930) !== 0 && (c & 42) !== 0 ? t === Bs ? Fl++ : (Fl = 0, Bs = t) : Fl = 0, xe && m0(), Ae(0);
        }
      }
      function Rd(t, e) {
        (t.pooledCacheLanes &= e) === 0 && (e = t.pooledCache, e != null && (t.pooledCache = null, Un(e)));
      }
      function Bl() {
        return Ad(), jd(), Od(), Dd();
      }
      function Dd() {
        if (ie !== 5) return !1;
        var t = ea, e = Ds;
        Ds = 0;
        var l = O(An), s = 32 > l ? 32 : l;
        l = mt.T;
        var c = zn();
        try {
          se(s), mt.T = null, s = Hs, Hs = null;
          var m = ea, _ = An;
          if (ie = 0, sl = ea = null, An = 0, (zt & 6) !== 0)
            throw Error(o(331));
          var A = zt;
          if (zt |= 4, gd(m.current), md(
            m,
            m.current,
            _,
            s
          ), zt = A, Ae(0, !1), He && typeof He.onPostCommitFiberRoot == "function")
            try {
              He.onPostCommitFiberRoot(Gl, m);
            } catch {
            }
          return !0;
        } finally {
          se(c), mt.T = l, Rd(t, e);
        }
      }
      function Hd(t, e, l) {
        e = Q(l, e), e = Co(t.stateNode, e, 2), t = Gn(t, e, 2), t !== null && (R(t, 2), Ye(t));
      }
      function Mt(t, e, l) {
        if (t.tag === 3)
          Hd(t, t, l);
        else
          for (; e !== null; ) {
            if (e.tag === 3) {
              Hd(
                e,
                t,
                l
              );
              break;
            } else if (e.tag === 1) {
              var s = e.stateNode;
              if (typeof e.type.getDerivedStateFromError == "function" || typeof s.componentDidCatch == "function" && (ta === null || !ta.has(s))) {
                t = Q(l, t), l = Du(2), s = Gn(e, l, 2), s !== null && (Hu(
                  l,
                  s,
                  e,
                  t
                ), R(s, 2), Ye(s));
                break;
              }
            }
            e = e.return;
          }
      }
      function Io(t, e, l) {
        var s = t.pingCache;
        if (s === null) {
          s = t.pingCache = new L0();
          var c = /* @__PURE__ */ new Set();
          s.set(e, c);
        } else
          c = s.get(e), c === void 0 && (c = /* @__PURE__ */ new Set(), s.set(e, c));
        c.has(l) || (js = !0, c.add(l), t = Vh.bind(null, t, e, l), e.then(t, t));
      }
      function Vh(t, e, l) {
        var s = t.pingCache;
        s !== null && s.delete(e), t.pingedLanes |= t.suspendedLanes & l, t.warmLanes &= ~l, Bt === t && (Tt & l) === l && (Wt === 4 || Wt === 3 && (Tt & 62914560) === Tt && 300 > Ne() - hi ? (zt & 2) === 0 && La(t, 0) : Os |= l, ol === Tt && (ol = 0)), Ye(t);
      }
      function Bd(t, e) {
        e === 0 && (e = Z()), t = ba(t, e), t !== null && (R(t, e), Ye(t));
      }
      function Qh(t) {
        var e = t.memoizedState, l = 0;
        e !== null && (l = e.retryLane), Bd(t, l);
      }
      function Kh(t, e) {
        var l = 0;
        switch (t.tag) {
          case 31:
          case 13:
            var s = t.stateNode, c = t.memoizedState;
            c !== null && (l = c.retryLane);
            break;
          case 19:
            s = t.stateNode;
            break;
          case 22:
            s = t.stateNode._retryCache;
            break;
          default:
            throw Error(o(314));
        }
        s !== null && s.delete(e), Bd(t, l);
      }
      function Xh(t, e) {
        return Pr(t, e);
      }
      function Zh(t, e, l, s) {
        this.tag = t, this.key = l, this.sibling = this.child = this.return = this.stateNode = this.type = this.elementType = null, this.index = 0, this.refCleanup = this.ref = null, this.pendingProps = e, this.dependencies = this.memoizedState = this.updateQueue = this.memoizedProps = null, this.mode = s, this.subtreeFlags = this.flags = 0, this.deletions = null, this.childLanes = this.lanes = 0, this.alternate = null;
      }
      function Po(t) {
        return t = t.prototype, !(!t || !t.isReactComponent);
      }
      function Sn(t, e) {
        var l = t.alternate;
        return l === null ? (l = r(
          t.tag,
          e,
          t.key,
          t.mode
        ), l.elementType = t.elementType, l.type = t.type, l.stateNode = t.stateNode, l.alternate = t, t.alternate = l) : (l.pendingProps = e, l.type = t.type, l.flags = 0, l.subtreeFlags = 0, l.deletions = null), l.flags = t.flags & 65011712, l.childLanes = t.childLanes, l.lanes = t.lanes, l.child = t.child, l.memoizedProps = t.memoizedProps, l.memoizedState = t.memoizedState, l.updateQueue = t.updateQueue, e = t.dependencies, l.dependencies = e === null ? null : {
          lanes: e.lanes,
          firstContext: e.firstContext
        }, l.sibling = t.sibling, l.index = t.index, l.ref = t.ref, l.refCleanup = t.refCleanup, l;
      }
      function Ud(t, e) {
        t.flags &= 65011714;
        var l = t.alternate;
        return l === null ? (t.childLanes = 0, t.lanes = e, t.child = null, t.subtreeFlags = 0, t.memoizedProps = null, t.memoizedState = null, t.updateQueue = null, t.dependencies = null, t.stateNode = null) : (t.childLanes = l.childLanes, t.lanes = l.lanes, t.child = l.child, t.subtreeFlags = 0, t.deletions = null, t.memoizedProps = l.memoizedProps, t.memoizedState = l.memoizedState, t.updateQueue = l.updateQueue, t.type = l.type, e = l.dependencies, t.dependencies = e === null ? null : {
          lanes: e.lanes,
          firstContext: e.firstContext
        }), t;
      }
      function Xr(t, e, l, s, c, m) {
        var _ = 0;
        if (s = t, typeof t == "function") Po(t) && (_ = 1);
        else if (typeof t == "string")
          _ = tn && re ? sf(t, l, fe.current) ? 26 : bf(t) ? 27 : 5 : tn ? sf(
            t,
            l,
            fe.current
          ) ? 26 : 5 : re && bf(t) ? 27 : 5;
        else
          t: switch (t) {
            case cs:
              return t = r(31, l, e, c), t.elementType = cs, t.lanes = m, t;
            case Va:
              return wa(
                l.children,
                c,
                m,
                e
              );
            case Kd:
              _ = 8, c |= 24;
              break;
            case ls:
              return t = r(12, l, e, c | 2), t.elementType = ls, t.lanes = m, t;
            case is:
              return t = r(13, l, e, c), t.elementType = is, t.lanes = m, t;
            case os:
              return t = r(19, l, e, c), t.elementType = os, t.lanes = m, t;
            default:
              if (typeof t == "object" && t !== null)
                switch (t.$$typeof) {
                  case Xn:
                    _ = 10;
                    break t;
                  case Xd:
                    _ = 9;
                    break t;
                  case rs:
                    _ = 11;
                    break t;
                  case ss:
                    _ = 14;
                    break t;
                  case Zn:
                    _ = 16, s = null;
                    break t;
                }
              _ = 29, l = Error(
                o(
                  130,
                  t === null ? "null" : typeof t,
                  ""
                )
              ), s = null;
          }
        return e = r(_, l, e, c), e.elementType = t, e.type = s, e.lanes = m, e;
      }
      function wa(t, e, l, s) {
        return t = r(7, t, s, e), t.lanes = l, t;
      }
      function ts(t, e, l) {
        return t = r(6, t, null, e), t.lanes = l, t;
      }
      function qd(t) {
        var e = r(18, null, null, 0);
        return e.stateNode = t, e;
      }
      function es(t, e, l) {
        return e = r(
          4,
          t.children !== null ? t.children : [],
          t.key,
          e
        ), e.lanes = l, e.stateNode = {
          containerInfo: t.containerInfo,
          pendingChildren: null,
          implementation: t.implementation
        }, e;
      }
      function Jh(t, e, l, s, c, m, _, A, X) {
        this.tag = 1, this.containerInfo = t, this.pingCache = this.current = this.pendingChildren = null, this.timeoutHandle = _a, this.callbackNode = this.next = this.pendingContext = this.context = this.cancelPendingCommit = null, this.callbackPriority = 0, this.expirationTimes = J(-1), this.entangledLanes = this.shellSuspendCounter = this.errorRecoveryDisabledLanes = this.expiredLanes = this.warmLanes = this.pingedLanes = this.suspendedLanes = this.pendingLanes = 0, this.entanglements = J(0), this.hiddenUpdates = J(null), this.identifierPrefix = s, this.onUncaughtError = c, this.onCaughtError = m, this.onRecoverableError = _, this.pooledCache = null, this.pooledCacheLanes = 0, this.formState = X, this.incompleteTransitions = /* @__PURE__ */ new Map();
      }
      function Ld(t, e, l, s, c, m, _, A, X, I, nt, tt) {
        return t = new Jh(
          t,
          e,
          l,
          _,
          X,
          I,
          nt,
          tt,
          A
        ), e = 1, m === !0 && (e |= 24), m = r(3, null, null, e), t.current = m, m.stateNode = t, e = Bn(), e.refCount++, t.pooledCache = e, e.refCount++, m.memoizedState = {
          element: s,
          isDehydrated: l,
          cache: e
        }, io(m), t;
      }
      function Gd(t) {
        return t ? (t = Za, t) : Za;
      }
      function Yd(t) {
        var e = t._reactInternals;
        if (e === void 0)
          throw typeof t.render == "function" ? Error(o(188)) : (t = Object.keys(t).join(","), Error(o(268, t)));
        return t = d(e), t = t !== null ? p(t) : null, t === null ? null : Ul(t.stateNode);
      }
      function Vd(t, e, l, s, c, m) {
        c = Gd(c), s.context === null ? s.context = c : s.pendingContext = c, s = Ln(e), s.payload = { element: l }, m = m === void 0 ? null : m, m !== null && (s.callback = m), l = Gn(t, s, e), l !== null && (ze(l, t, e), zl(l, t, e));
      }
      function Qd(t, e) {
        if (t = t.memoizedState, t !== null && t.dehydrated !== null) {
          var l = t.retryLane;
          t.retryLane = l !== 0 && l < e ? l : e;
        }
      }
      function ns(t, e) {
        Qd(t, e), (t = t.alternate) && Qd(t, e);
      }
      var Et = {}, Wh = hb, Re = tp(), as = Object.assign, $h = Symbol.for("react.element"), Zr = Symbol.for("react.transitional.element"), Ya = Symbol.for("react.portal"), Va = Symbol.for("react.fragment"), Kd = Symbol.for("react.strict_mode"), ls = Symbol.for("react.profiler"), Xd = Symbol.for("react.consumer"), Xn = Symbol.for("react.context"), rs = Symbol.for("react.forward_ref"), is = Symbol.for("react.suspense"), os = Symbol.for("react.suspense_list"), ss = Symbol.for("react.memo"), Zn = Symbol.for("react.lazy"), cs = Symbol.for("react.activity"), Fh = Symbol.for("react.memo_cache_sentinel"), Zd = Symbol.iterator, Ih = Symbol.for("react.client.reference"), Jr = Array.isArray, mt = Wh.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE, Ph = a.rendererVersion, tg = a.rendererPackageName, Jd = a.extraDevToolsConfig, Ul = a.getPublicInstance, eg = a.getRootHostContext, ng = a.getChildHostContext, ag = a.prepareForCommit, lg = a.resetAfterCommit, rg = a.createInstance;
      a.cloneMutableInstance;
      var us = a.appendInitialChild, Wd = a.finalizeInitialChildren, Wr = a.shouldSetTextContent, $d = a.createTextInstance;
      a.cloneMutableTextInstance;
      var ig = a.scheduleTimeout, og = a.cancelTimeout, _a = a.noTimeout, En = a.isPrimaryRenderer;
      a.warnsIfNotActing;
      var ye = a.supportsMutation, fn = a.supportsPersistence, xe = a.supportsHydration, sg = a.getInstanceFromNode;
      a.beforeActiveInstanceBlur;
      var cg = a.preparePortalMount;
      a.prepareScopeUpdate, a.getInstanceFromScope;
      var se = a.setCurrentUpdatePriority, zn = a.getCurrentUpdatePriority, ug = a.resolveUpdatePriority;
      a.trackSchedulerEvent, a.resolveEventType, a.resolveEventTimeStamp;
      var dg = a.shouldAttemptEagerTransition, fg = a.detachDeletedInstance;
      a.requestPostPaintCallback;
      var mg = a.maySuspendCommit, pg = a.maySuspendCommitOnUpdate, ds = a.maySuspendCommitInSyncRender, Fd = a.preloadInstance, hg = a.startSuspendingCommit, Id = a.suspendInstance;
      a.suspendOnActiveViewTransition;
      var gg = a.waitForCommitToBeReady;
      a.getSuspendedCommitReason;
      var Qa = a.NotPendingTransition, ka = a.HostTransitionContext, bg = a.resetFormInstance;
      a.bindToConsole;
      var vg = a.supportsMicrotasks, yg = a.scheduleMicrotask, ql = a.supportsTestSelectors, xg = a.findFiberRoot, wg = a.getBoundingRect, _g = a.getTextContent, Ll = a.isHiddenSubtree, kg = a.matchAccessibilityRole, Sg = a.setFocusIfFocusable, Eg = a.setupIntersectionObserver, zg = a.appendChild, Ng = a.appendChildToContainer, Tg = a.commitTextUpdate, Cg = a.commitMount, Mg = a.commitUpdate, Ag = a.insertBefore, jg = a.insertInContainerBefore, Og = a.removeChild, Rg = a.removeChildFromContainer, Pd = a.resetTextContent, Dg = a.hideInstance, Hg = a.hideTextInstance, Bg = a.unhideInstance, Ug = a.unhideTextInstance;
      a.cancelViewTransitionName, a.cancelRootViewTransitionName, a.restoreRootViewTransitionName, a.cloneRootViewTransitionContainer, a.removeRootViewTransitionClone, a.measureClonedInstance, a.hasInstanceChanged, a.hasInstanceAffectedParent, a.startViewTransition, a.startGestureTransition, a.stopViewTransition, a.getCurrentGestureOffset, a.createViewTransitionInstance;
      var qg = a.clearContainer;
      a.createFragmentInstance, a.updateFragmentInstanceFiber, a.commitNewChildToFragmentInstance, a.deleteChildFromFragmentInstance;
      var Lg = a.cloneInstance, tf = a.createContainerChildSet, ef = a.appendChildToContainerChildSet, Gg = a.finalizeContainerChildren, nf = a.replaceContainerChildren, af = a.cloneHiddenInstance, lf = a.cloneHiddenTextInstance, fs = a.isSuspenseInstancePending, ms = a.isSuspenseInstanceFallback, Yg = a.getSuspenseInstanceFallbackErrorDetails, Vg = a.registerSuspenseInstanceRetry, Qg = a.canHydrateFormStateMarker, Kg = a.isFormStateMarkerMatching, rf = a.getNextHydratableSibling, Xg = a.getNextHydratableSiblingAfterSingleton, Zg = a.getFirstHydratableChild, Jg = a.getFirstHydratableChildWithinContainer, Wg = a.getFirstHydratableChildWithinActivityInstance, $g = a.getFirstHydratableChildWithinSuspenseInstance, Fg = a.getFirstHydratableChildWithinSingleton, Ig = a.canHydrateInstance, Pg = a.canHydrateTextInstance, t0 = a.canHydrateActivityInstance, e0 = a.canHydrateSuspenseInstance, n0 = a.hydrateInstance, a0 = a.hydrateTextInstance, l0 = a.hydrateActivityInstance, r0 = a.hydrateSuspenseInstance, i0 = a.getNextHydratableInstanceAfterActivityInstance, o0 = a.getNextHydratableInstanceAfterSuspenseInstance, s0 = a.commitHydratedInstance, c0 = a.commitHydratedContainer, u0 = a.commitHydratedActivityInstance, d0 = a.commitHydratedSuspenseInstance, f0 = a.finalizeHydratedChildren, m0 = a.flushHydrationEvents;
      a.clearActivityBoundary;
      var p0 = a.clearSuspenseBoundary;
      a.clearActivityBoundaryFromContainer;
      var h0 = a.clearSuspenseBoundaryFromContainer, g0 = a.hideDehydratedBoundary, b0 = a.unhideDehydratedBoundary, of = a.shouldDeleteUnhydratedTailInstances;
      a.diffHydratedPropsForDevWarnings, a.diffHydratedTextForDevWarnings, a.describeHydratableInstanceForDevWarnings;
      var v0 = a.validateHydratableInstance, y0 = a.validateHydratableTextInstance, tn = a.supportsResources, sf = a.isHostHoistableType, ps = a.getHoistableRoot, cf = a.getResource, uf = a.acquireResource, df = a.releaseResource, x0 = a.hydrateHoistable, ff = a.mountHoistable, mf = a.unmountHoistable, w0 = a.createHoistableInstance, _0 = a.prepareToCommitHoistables, k0 = a.mayResourceSuspendCommit, pf = a.preloadResource, S0 = a.suspendResource, re = a.supportsSingletons, hf = a.resolveSingletonInstance, E0 = a.acquireSingletonInstance, gf = a.releaseSingletonInstance, bf = a.isHostSingletonType, Ka = a.isSingletonScope, hs = [], Xa = -1, Za = {}, De = Math.clz32 ? Math.clz32 : E, z0 = Math.log, N0 = Math.LN2, $r = 256, Fr = 262144, Ir = 4194304, Pr = Re.unstable_scheduleCallback, gs = Re.unstable_cancelCallback, T0 = Re.unstable_shouldYield, C0 = Re.unstable_requestPaint, Ne = Re.unstable_now, vf = Re.unstable_ImmediatePriority, M0 = Re.unstable_UserBlockingPriority, bs = Re.unstable_NormalPriority, A0 = Re.unstable_IdlePriority, j0 = Re.log, O0 = Re.unstable_setDisableYieldValue, Gl = null, He = null, Be = typeof Object.is == "function" ? Object.is : H, yf = typeof reportError == "function" ? reportError : function(t) {
        if (typeof window == "object" && typeof window.ErrorEvent == "function") {
          var e = new window.ErrorEvent("error", {
            bubbles: !0,
            cancelable: !0,
            message: typeof t == "object" && t !== null && typeof t.message == "string" ? String(t.message) : String(t),
            error: t
          });
          if (!window.dispatchEvent(e)) return;
        } else if (typeof process == "object" && typeof process.emit == "function") {
          process.emit("uncaughtException", t);
          return;
        }
        console.error(t);
      }, R0 = Object.prototype.hasOwnProperty, vs, xf, ys = !1, wf = /* @__PURE__ */ new WeakMap(), Ja = [], Wa = 0, ti = null, Yl = 0, Ve = [], Qe = 0, Jn = null, mn = 1, pn = "", fe = h(null), Vl = h(null), Wn = h(null), ei = h(null), me = null, Gt = null, Ct = !1, $n = null, Ke = !1, xs = Error(o(519)), ni = h(null), Sa = null, Nn = null, D0 = typeof AbortController < "u" ? AbortController : function() {
        var t = [], e = this.signal = {
          aborted: !1,
          addEventListener: function(l, s) {
            t.push(s);
          }
        };
        this.abort = function() {
          e.aborted = !0, t.forEach(function(l) {
            return l();
          });
        };
      }, H0 = Re.unstable_scheduleCallback, B0 = Re.unstable_NormalPriority, Yt = {
        $$typeof: Xn,
        Consumer: null,
        Provider: null,
        _currentValue: null,
        _currentValue2: null,
        _threadCount: 0
      }, ai = null, $a = null, ws = !1, li = !1, _s = !1, Ea = 0, Ql = null, ks = 0, Fa = 0, Ia = null, _f = mt.S;
      mt.S = function(t, e) {
        Nf = Ne(), typeof e == "object" && e !== null && typeof e.then == "function" && ao(t, e), _f !== null && _f(t, e);
      };
      var za = h(null), Pa = Error(o(460)), Ss = Error(o(474)), ri = Error(o(542)), ii = { then: function() {
      } }, Na = null, tl = null, Kl = 0, Ta = Kc(!0), kf = Kc(!1), Xe = [], el = 0, Es = 0, Fn = !1, zs = !1, nl = h(null), oi = h(0), Ue = h(null), Ze = null, It = h(0), Tn = 0, wt = null, Dt = null, te = null, si = !1, al = !1, Ca = !1, ci = 0, Xl = 0, ll = null, U0 = 0, Zl = {
        readContext: Zt,
        use: Mr,
        useCallback: Jt,
        useContext: Jt,
        useEffect: Jt,
        useImperativeHandle: Jt,
        useLayoutEffect: Jt,
        useInsertionEffect: Jt,
        useMemo: Jt,
        useReducer: Jt,
        useRef: Jt,
        useState: Jt,
        useDebugValue: Jt,
        useDeferredValue: Jt,
        useTransition: Jt,
        useSyncExternalStore: Jt,
        useId: Jt,
        useHostTransitionStatus: Jt,
        useFormState: Jt,
        useActionState: Jt,
        useOptimistic: Jt,
        useMemoCache: Jt,
        useCacheRefresh: Jt
      };
      Zl.useEffectEvent = Jt;
      var Sf = {
        readContext: Zt,
        use: Mr,
        useCallback: function(t, e) {
          return _e().memoizedState = [
            t,
            e === void 0 ? null : e
          ], t;
        },
        useContext: Zt,
        useEffect: gu,
        useImperativeHandle: function(t, e, l) {
          l = l != null ? l.concat([t]) : null, jr(
            4194308,
            4,
            xu.bind(null, e, t),
            l
          );
        },
        useLayoutEffect: function(t, e) {
          return jr(4194308, 4, t, e);
        },
        useInsertionEffect: function(t, e) {
          jr(4, 2, t, e);
        },
        useMemo: function(t, e) {
          var l = _e();
          e = e === void 0 ? null : e;
          var s = t();
          if (Ca) {
            q(!0);
            try {
              t();
            } finally {
              q(!1);
            }
          }
          return l.memoizedState = [s, e], s;
        },
        useReducer: function(t, e, l) {
          var s = _e();
          if (l !== void 0) {
            var c = l(e);
            if (Ca) {
              q(!0);
              try {
                l(e);
              } finally {
                q(!1);
              }
            }
          } else c = e;
          return s.memoizedState = s.baseState = c, t = {
            pending: null,
            lanes: 0,
            dispatch: null,
            lastRenderedReducer: t,
            lastRenderedState: c
          }, s.queue = t, t = t.dispatch = Ah.bind(
            null,
            wt,
            t
          ), [s.memoizedState, t];
        },
        useRef: function(t) {
          var e = _e();
          return t = { current: t }, e.memoizedState = t;
        },
        useState: function(t) {
          t = wo(t);
          var e = t.queue, l = Cu.bind(
            null,
            wt,
            e
          );
          return e.dispatch = l, [t.memoizedState, l];
        },
        useDebugValue: So,
        useDeferredValue: function(t, e) {
          var l = _e();
          return Eo(l, t, e);
        },
        useTransition: function() {
          var t = wo(!1);
          return t = Eu.bind(
            null,
            wt,
            t.queue,
            !0,
            !1
          ), _e().memoizedState = t, [!1, t];
        },
        useSyncExternalStore: function(t, e, l) {
          var s = wt, c = _e();
          if (Ct) {
            if (l === void 0)
              throw Error(o(407));
            l = l();
          } else {
            if (l = e(), Bt === null)
              throw Error(o(349));
            (Tt & 127) !== 0 || tu(s, e, l);
          }
          c.memoizedState = l;
          var m = { value: l, getSnapshot: e };
          return c.queue = m, gu(nu.bind(null, s, m, t), [
            t
          ]), s.flags |= 2048, Ua(
            9,
            { destroy: void 0 },
            eu.bind(
              null,
              s,
              m,
              l,
              e
            ),
            null
          ), l;
        },
        useId: function() {
          var t = _e(), e = Bt.identifierPrefix;
          if (Ct) {
            var l = pn, s = mn;
            l = (s & ~(1 << 32 - De(s) - 1)).toString(32) + l, e = "_" + e + "R_" + l, l = ci++, 0 < l && (e += "H" + l.toString(32)), e += "_";
          } else
            l = U0++, e = "_" + e + "r_" + l.toString(32) + "_";
          return t.memoizedState = e;
        },
        useHostTransitionStatus: zo,
        useFormState: du,
        useActionState: du,
        useOptimistic: function(t) {
          var e = _e();
          e.memoizedState = e.baseState = t;
          var l = {
            pending: null,
            lanes: 0,
            dispatch: null,
            lastRenderedReducer: null,
            lastRenderedState: null
          };
          return e.queue = l, e = No.bind(
            null,
            wt,
            !0,
            l
          ), l.dispatch = e, [t, e];
        },
        useMemoCache: vo,
        useCacheRefresh: function() {
          return _e().memoizedState = Mh.bind(
            null,
            wt
          );
        },
        useEffectEvent: function(t) {
          var e = _e(), l = { impl: t };
          return e.memoizedState = l, function() {
            if ((zt & 2) !== 0)
              throw Error(o(440));
            return l.impl.apply(void 0, arguments);
          };
        }
      }, Ns = {
        readContext: Zt,
        use: Mr,
        useCallback: _u,
        useContext: Zt,
        useEffect: ko,
        useImperativeHandle: wu,
        useInsertionEffect: vu,
        useLayoutEffect: yu,
        useMemo: ku,
        useReducer: Ar,
        useRef: hu,
        useState: function() {
          return Ar(xn);
        },
        useDebugValue: So,
        useDeferredValue: function(t, e) {
          var l = Ft();
          return Su(
            l,
            Dt.memoizedState,
            t,
            e
          );
        },
        useTransition: function() {
          var t = Ar(xn)[0], e = Ft().memoizedState;
          return [
            typeof t == "boolean" ? t : Cl(t),
            e
          ];
        },
        useSyncExternalStore: Pc,
        useId: Nu,
        useHostTransitionStatus: zo,
        useFormState: fu,
        useActionState: fu,
        useOptimistic: function(t, e) {
          var l = Ft();
          return ru(l, Dt, t, e);
        },
        useMemoCache: vo,
        useCacheRefresh: Tu
      };
      Ns.useEffectEvent = bu;
      var Ef = {
        readContext: Zt,
        use: Mr,
        useCallback: _u,
        useContext: Zt,
        useEffect: ko,
        useImperativeHandle: wu,
        useInsertionEffect: vu,
        useLayoutEffect: yu,
        useMemo: ku,
        useReducer: xo,
        useRef: hu,
        useState: function() {
          return xo(xn);
        },
        useDebugValue: So,
        useDeferredValue: function(t, e) {
          var l = Ft();
          return Dt === null ? Eo(l, t, e) : Su(
            l,
            Dt.memoizedState,
            t,
            e
          );
        },
        useTransition: function() {
          var t = xo(xn)[0], e = Ft().memoizedState;
          return [
            typeof t == "boolean" ? t : Cl(t),
            e
          ];
        },
        useSyncExternalStore: Pc,
        useId: Nu,
        useHostTransitionStatus: zo,
        useFormState: pu,
        useActionState: pu,
        useOptimistic: function(t, e) {
          var l = Ft();
          return Dt !== null ? ru(l, Dt, t, e) : (l.baseState = t, [t, l.queue.dispatch]);
        },
        useMemoCache: vo,
        useCacheRefresh: Tu
      };
      Ef.useEffectEvent = bu;
      var Ts = {
        enqueueSetState: function(t, e, l) {
          t = t._reactInternals;
          var s = Oe(), c = Ln(s);
          c.payload = e, l != null && (c.callback = l), e = Gn(t, c, s), e !== null && (ze(e, t, s), zl(e, t, s));
        },
        enqueueReplaceState: function(t, e, l) {
          t = t._reactInternals;
          var s = Oe(), c = Ln(s);
          c.tag = 1, c.payload = e, l != null && (c.callback = l), e = Gn(t, c, s), e !== null && (ze(e, t, s), zl(e, t, s));
        },
        enqueueForceUpdate: function(t, e) {
          t = t._reactInternals;
          var l = Oe(), s = Ln(l);
          s.tag = 2, e != null && (s.callback = e), e = Gn(t, s, l), e !== null && (ze(e, t, l), zl(e, t, l));
        }
      }, Cs = Error(o(461)), ee = !1, Ms = {
        dehydrated: null,
        treeContext: null,
        retryLane: 0,
        hydrationErrors: null
      }, Cn = !1, ne = !1, As = !1, zf = typeof WeakSet == "function" ? WeakSet : Set, ce = null, ae = null, Te = !1, en = null, rl = 8192, q0 = {
        getCacheForType: function(t) {
          var e = Zt(Yt), l = e.data.get(t);
          return l === void 0 && (l = t(), e.data.set(t, l)), l;
        },
        cacheSignal: function() {
          return Zt(Yt).controller.signal;
        }
      }, ui = 0, di = 1, fi = 2, mi = 3, pi = 4;
      if (typeof Symbol == "function" && Symbol.for) {
        var Jl = Symbol.for;
        ui = Jl("selector.component"), di = Jl("selector.has_pseudo_class"), fi = Jl("selector.role"), mi = Jl("selector.test_id"), pi = Jl("selector.text");
      }
      var L0 = typeof WeakMap == "function" ? WeakMap : Map, zt = 0, Bt = null, Nt = null, Tt = 0, Rt = 0, qe = null, In = !1, il = !1, js = !1, Mn = 0, Wt = 0, Pn = 0, Ma = 0, Os = 0, Le = 0, ol = 0, Wl = null, Ce = null, Rs = !1, hi = 0, Nf = 0, $l = 1 / 0, gi = null, ta = null, ie = 0, ea = null, sl = null, An = 0, Ds = 0, Hs = null, Tf = null, Fl = 0, Bs = null;
      return Et.attemptContinuousHydration = function(t) {
        if (t.tag === 13 || t.tag === 31) {
          var e = ba(t, 67108864);
          e !== null && ze(e, t, 67108864), ns(t, 67108864);
        }
      }, Et.attemptHydrationAtCurrentPriority = function(t) {
        if (t.tag === 13 || t.tag === 31) {
          var e = Oe();
          e = z(e);
          var l = ba(t, e);
          l !== null && ze(l, t, e), ns(t, e);
        }
      }, Et.attemptSynchronousHydration = function(t) {
        switch (t.tag) {
          case 3:
            if (t = t.stateNode, t.current.memoizedState.isDehydrated) {
              var e = T(t.pendingLanes);
              if (e !== 0) {
                for (t.pendingLanes |= 2, t.entangledLanes |= 2; e; ) {
                  var l = 1 << 31 - De(e);
                  t.entanglements[1] |= l, e &= ~l;
                }
                Ye(t), (zt & 6) === 0 && ($l = Ne() + 500, Ae(0));
              }
            }
            break;
          case 31:
          case 13:
            e = ba(t, 2), e !== null && ze(e, t, 2), _d(), ns(t, 2);
        }
      }, Et.batchedUpdates = function(t, e) {
        return t(e);
      }, Et.createComponentSelector = function(t) {
        return { $$typeof: ui, value: t };
      }, Et.createContainer = function(t, e, l, s, c, m, _, A, X, I) {
        return Ld(
          t,
          e,
          !1,
          null,
          l,
          s,
          m,
          null,
          _,
          A,
          X,
          I
        );
      }, Et.createHasPseudoClassSelector = function(t) {
        return { $$typeof: di, value: t };
      }, Et.createHydrationContainer = function(t, e, l, s, c, m, _, A, X, I, nt, tt, it, xt) {
        return t = Ld(
          l,
          s,
          !0,
          t,
          c,
          m,
          A,
          xt,
          X,
          I,
          nt,
          tt
        ), t.context = Gd(null), l = t.current, s = Oe(), s = z(s), c = Ln(s), c.callback = e ?? null, Gn(l, c, s), e = s, t.current.lanes = e, R(t, e), Ye(t), t;
      }, Et.createPortal = function(t, e, l) {
        var s = 3 < arguments.length && arguments[3] !== void 0 ? arguments[3] : null;
        return {
          $$typeof: Ya,
          key: s == null ? null : "" + s,
          children: t,
          containerInfo: e,
          implementation: l
        };
      }, Et.createRoleSelector = function(t) {
        return { $$typeof: fi, value: t };
      }, Et.createTestNameSelector = function(t) {
        return { $$typeof: mi, value: t };
      }, Et.createTextSelector = function(t) {
        return { $$typeof: pi, value: t };
      }, Et.defaultOnCaughtError = function(t) {
        console.error(t);
      }, Et.defaultOnRecoverableError = function(t) {
        yf(t);
      }, Et.defaultOnUncaughtError = function(t) {
        yf(t);
      }, Et.deferredUpdates = function(t) {
        var e = mt.T, l = zn();
        try {
          return se(32), mt.T = null, t();
        } finally {
          se(l), mt.T = e;
        }
      }, Et.discreteUpdates = function(t, e, l, s, c) {
        var m = mt.T, _ = zn();
        try {
          return se(2), mt.T = null, t(e, l, s, c);
        } finally {
          se(_), mt.T = m, zt === 0 && ($l = Ne() + 500);
        }
      }, Et.findAllNodes = Wo, Et.findBoundingRects = function(t, e) {
        if (!ql) throw Error(o(363));
        e = Wo(t, e), t = [];
        for (var l = 0; l < e.length; l++)
          t.push(wg(e[l]));
        for (e = t.length - 1; 0 < e; e--) {
          l = t[e];
          for (var s = l.x, c = s + l.width, m = l.y, _ = m + l.height, A = e - 1; 0 <= A; A--)
            if (e !== A) {
              var X = t[A], I = X.x, nt = I + X.width, tt = X.y, it = tt + X.height;
              if (s >= I && m >= tt && c <= nt && _ <= it) {
                t.splice(e, 1);
                break;
              } else if (s !== I || l.width !== X.width || it < m || tt > _) {
                if (!(m !== tt || l.height !== X.height || nt < s || I > c)) {
                  I > s && (X.width += I - s, X.x = s), nt < c && (X.width = c - I), t.splice(e, 1);
                  break;
                }
              } else {
                tt > m && (X.height += tt - m, X.y = m), it < _ && (X.height = _ - tt), t.splice(e, 1);
                break;
              }
            }
        }
        return t;
      }, Et.findHostInstance = Yd, Et.findHostInstanceWithNoPortals = function(t) {
        return t = d(t), t = t !== null ? v(t) : null, t === null ? null : Ul(t.stateNode);
      }, Et.findHostInstanceWithWarning = function(t) {
        return Yd(t);
      }, Et.flushPassiveEffects = Bl, Et.flushSyncFromReconciler = function(t) {
        var e = zt;
        zt |= 1;
        var l = mt.T, s = zn();
        try {
          if (se(2), mt.T = null, t)
            return t();
        } finally {
          se(s), mt.T = l, zt = e, (zt & 6) === 0 && Ae(0);
        }
      }, Et.flushSyncWork = _d, Et.focusWithin = function(t, e) {
        if (!ql) throw Error(o(363));
        for (t = Xo(t), e = vd(t, e), e = Array.from(e), t = 0; t < e.length; ) {
          var l = e[t++], s = l.tag;
          if (!Ll(l)) {
            if ((s === 5 || s === 26 || s === 27) && Sg(l.stateNode))
              return !0;
            for (l = l.child; l !== null; )
              e.push(l), l = l.sibling;
          }
        }
        return !1;
      }, Et.getFindAllNodesFailureDescription = function(t, e) {
        if (!ql) throw Error(o(363));
        var l = 0, s = [];
        t = [Xo(t), 0];
        for (var c = 0; c < t.length; ) {
          var m = t[c++], _ = m.tag, A = t[c++], X = e[A];
          if ((_ !== 5 && _ !== 26 && _ !== 27 || !Ll(m)) && (Zo(m, X) && (s.push(Jo(X)), A++, A > l && (l = A)), A < e.length))
            for (m = m.child; m !== null; )
              t.push(m, A), m = m.sibling;
        }
        if (l < e.length) {
          for (t = []; l < e.length; l++)
            t.push(Jo(e[l]));
          return `findAllNodes was able to match part of the selector:
  ` + (s.join(" > ") + `

No matching component was found for:
  `) + t.join(" > ");
        }
        return null;
      }, Et.getPublicRootInstance = function(t) {
        if (t = t.current, !t.child) return null;
        switch (t.child.tag) {
          case 27:
          case 5:
            return Ul(t.child.stateNode);
          default:
            return t.child.stateNode;
        }
      }, Et.injectIntoDevTools = function() {
        var t = {
          bundleType: 0,
          version: Ph,
          rendererPackageName: tg,
          currentDispatcherRef: mt,
          reconcilerVersion: "19.2.0"
        };
        if (Jd !== null && (t.rendererConfig = Jd), typeof __REACT_DEVTOOLS_GLOBAL_HOOK__ > "u") t = !1;
        else {
          var e = __REACT_DEVTOOLS_GLOBAL_HOOK__;
          if (e.isDisabled || !e.supportsFiber) t = !0;
          else {
            try {
              Gl = e.inject(t), He = e;
            } catch {
            }
            t = !!e.checkDCE;
          }
        }
        return t;
      }, Et.isAlreadyRendering = function() {
        return (zt & 6) !== 0;
      }, Et.observeVisibleRects = function(t, e, l, s) {
        if (!ql) throw Error(o(363));
        t = Wo(t, e);
        var c = Eg(
          t,
          l,
          s
        ).disconnect;
        return {
          disconnect: function() {
            c();
          }
        };
      }, Et.shouldError = function() {
        return null;
      }, Et.shouldSuspend = function() {
        return !1;
      }, Et.startHostTransition = function(t, e, l, s) {
        if (t.tag !== 5) throw Error(o(476));
        var c = zu(t).queue;
        Eu(
          t,
          c,
          e,
          Qa,
          l === null ? i : function() {
            var m = zu(t);
            return m.next === null && (m = t.alternate.memoizedState), Ml(
              t,
              m.next.queue,
              {},
              Oe()
            ), l(s);
          }
        );
      }, Et.updateContainer = function(t, e, l, s) {
        var c = e.current, m = Oe();
        return Vd(
          c,
          m,
          t,
          e,
          l,
          s
        ), m;
      }, Et.updateContainerSync = function(t, e, l, s) {
        return Vd(
          e.current,
          2,
          t,
          e,
          l,
          s
        ), 2;
      }, Et;
    }, n.exports.default = n.exports, Object.defineProperty(n.exports, "__esModule", { value: !0 });
  })(Gs)), Gs.exports;
}
var Gf;
function vb() {
  return Gf || (Gf = 1, Ls.exports = bb()), Ls.exports;
}
var yb = vb();
const ep = /* @__PURE__ */ Oc(yb);
var xb = tp(), Qs = { exports: {} }, jn = {};
/**
 * @license React
 * react-reconciler-constants.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var Yf;
function wb() {
  return Yf || (Yf = 1, jn.ConcurrentRoot = 1, jn.ContinuousEventPriority = 8, jn.DefaultEventPriority = 32, jn.DiscreteEventPriority = 2, jn.IdleEventPriority = 268435456, jn.LegacyRoot = 0, jn.NoEventPriority = 0), jn;
}
var Vf;
function _b() {
  return Vf || (Vf = 1, Qs.exports = wb()), Qs.exports;
}
var pl = _b();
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
const np = ["accent", "panel-bg", "surface-0", "surface-1", "surface-dim", "overlay-0", "overlay-1", "text", "subtext-0", "mauve", "green", "yellow", "red", "blue", "teal", "peach", "backdrop", "card-bg"], oc = 16, Ii = /* @__PURE__ */ new Set(["hover", "focus", "focus-visible", "focus-within", "active"]), kb = [
  ["html", { display: "block", "font-size": "16px", "font-family": "Times", color: "#000000", "line-height": "normal" }],
  ["body", { display: "block", margin: "8px" }],
  ["div, section, aside, p, nav, header, footer, main, ul, ol, li, form, label[hidden]", { display: "block" }],
  ["datalist, template, script, style, head, title", { display: "none" }],
  ["p", { "margin-top": "1em", "margin-bottom": "1em" }],
  ["strong, b", { "font-weight": "bold" }],
  ["em, i", { "font-style": "italic" }],
  ["kbd, code, samp, pre", { "font-family": "monospace" }],
  ["button, input, select, textarea", {
    display: "inline-block",
    "font-family": "system-ui",
    "font-size": "11px",
    "font-weight": "400",
    "font-style": "normal",
    "line-height": "normal",
    "letter-spacing": "normal",
    "text-transform": "none",
    "text-indent": "0",
    "text-align": "start",
    margin: "0"
  }],
  ["button", {
    padding: "2px 6px 3px 6px",
    "border-width": "2px",
    "border-style": "outset",
    "border-color": "buttonborder",
    "background-color": "buttonface",
    color: "buttontext",
    "text-align": "center",
    cursor: "default",
    "box-sizing": "border-box"
  }],
  ["input", { padding: "1px 2px", "border-width": "2px", "border-style": "inset", "border-color": "buttonborder", "background-color": "field", color: "fieldtext" }],
  // A check box or radio button is WebKit's 12 px control with its margins (the reference's memory switch: 12 x 12,
  // 2 px from the label's edge, its row 18 px high).
  ['input[type="checkbox"], input[type="radio"]', { width: "12px", height: "12px", margin: "3px 2px", padding: "0", "border-width": "0", "box-sizing": "border-box", "border-radius": "3px" }],
  // A ticked one is the app's accent with a mark (`describe.mjs`), as the web's `accent-color: var(--accent)` draws it (the plain box
  // gave no sign it was ticked). A radio button is round.
  ['input[type="checkbox"]:checked, input[type="radio"]:checked', { "background-color": "var(--accent)", color: "var(--panel-bg)" }],
  ['input[type="radio"]', { "border-radius": "6px" }],
  ["svg", { overflow: "hidden" }],
  ["[hidden]", { display: "none" }]
], Qf = {
  buttontext: [255, 255, 255, 1],
  buttonface: [107, 107, 107, 1],
  buttonborder: [107, 107, 107, 1],
  field: [59, 59, 59, 1],
  fieldtext: [255, 255, 255, 1],
  canvastext: [255, 255, 255, 1],
  canvas: [30, 30, 30, 1],
  black: [0, 0, 0, 1],
  white: [255, 255, 255, 1],
  red: [255, 0, 0, 1],
  transparent: [0, 0, 0, 0]
}, Sb = /* @__PURE__ */ new Set([
  "color",
  "font-family",
  "font-size",
  "font-weight",
  "font-style",
  "line-height",
  "letter-spacing",
  "word-spacing",
  "text-transform",
  "text-align",
  "text-indent",
  "white-space",
  "visibility",
  "cursor",
  "font-variant-numeric",
  "overflow-wrap",
  "word-break",
  "pointer-events",
  "-webkit-touch-callout",
  "user-select",
  "-webkit-user-select",
  "color-scheme",
  "-webkit-tap-highlight-color",
  "accent-color"
]), ap = {
  display: "inline",
  position: "static",
  top: "auto",
  right: "auto",
  bottom: "auto",
  left: "auto",
  "z-index": "auto",
  "flex-direction": "row",
  "flex-wrap": "nowrap",
  "align-items": "normal",
  "align-self": "auto",
  "justify-content": "normal",
  "justify-items": "legacy",
  "align-content": "normal",
  "flex-grow": "0",
  "flex-shrink": "1",
  "flex-basis": "auto",
  "row-gap": "normal",
  "column-gap": "normal",
  width: "auto",
  height: "auto",
  "min-width": "auto",
  "min-height": "auto",
  "max-width": "none",
  "max-height": "none",
  "margin-top": "0",
  "margin-right": "0",
  "margin-bottom": "0",
  "margin-left": "0",
  "padding-top": "0",
  "padding-right": "0",
  "padding-bottom": "0",
  "padding-left": "0",
  "border-top-width": "medium",
  "border-right-width": "medium",
  "border-bottom-width": "medium",
  "border-left-width": "medium",
  "border-top-style": "none",
  "border-right-style": "none",
  "border-bottom-style": "none",
  "border-left-style": "none",
  "border-top-color": "currentcolor",
  "border-right-color": "currentcolor",
  "border-bottom-color": "currentcolor",
  "border-left-color": "currentcolor",
  "border-top-left-radius": "0",
  "border-top-right-radius": "0",
  "border-bottom-right-radius": "0",
  "border-bottom-left-radius": "0",
  "background-color": "transparent",
  "background-image": "none",
  opacity: "1",
  "overflow-x": "visible",
  "overflow-y": "visible",
  "text-overflow": "clip",
  "box-shadow": "none",
  "outline-style": "none",
  "outline-width": "medium",
  "outline-color": "currentcolor",
  "outline-offset": "0",
  "transition-property": "all",
  "transition-duration": "0s",
  "box-sizing": "content-box",
  "text-decoration-line": "none",
  "-webkit-line-clamp": "none",
  "-webkit-box-orient": "horizontal",
  "container-type": "normal"
}, lp = {
  color: "canvastext",
  "font-family": "Times",
  "font-size": "16px",
  "font-weight": "400",
  "font-style": "normal",
  "line-height": "normal",
  "letter-spacing": "normal",
  "word-spacing": "normal",
  "text-transform": "none",
  "text-align": "start",
  "text-indent": "0",
  "white-space": "normal",
  visibility: "visible",
  cursor: "auto",
  "font-variant-numeric": "normal",
  "overflow-wrap": "normal",
  "word-break": "normal",
  "pointer-events": "auto",
  "-webkit-touch-callout": "default",
  "user-select": "auto",
  "-webkit-user-select": "auto",
  "color-scheme": "normal",
  "-webkit-tap-highlight-color": "transparent",
  "accent-color": "auto"
}, sc = ["font-size", "color", ...new Set([...Object.keys(ap), ...Object.keys(lp)].filter((n) => n !== "font-size" && n !== "color"))], Eb = new Set(sc);
function ge(n, a = " ") {
  const r = [];
  let i = 0, o = "";
  for (let u = 0; u < n.length; u++) {
    const f = n[u];
    if (f === "(" ? i++ : f === ")" && i--, i === 0 && (a === " " ? /\s/.test(f) : f === a)) {
      (o.trim() || a !== " ") && r.push(o.trim()), o = "";
      continue;
    }
    o += f;
  }
  return (o.trim() || a !== " " && r.length) && r.push(o.trim()), r;
}
function cc(n, a, r = 0) {
  if (r > 32) return null;
  let i = "", o = 0;
  for (; ; ) {
    const u = n.indexOf("var(", o);
    if (u < 0)
      return i += n.slice(o), i;
    i += n.slice(o, u);
    let f = 1, d = u + 4;
    for (; d < n.length && f; d++)
      n[d] === "(" ? f++ : n[d] === ")" && f--;
    const p = n.slice(u + 4, d - 1), v = ge(p, ","), g = v[0].trim(), b = v.length > 1 ? p.slice(p.indexOf(",") + 1).trim() : null;
    let h = a(g);
    if ((h == null || h === "initial") && (h = b), h == null) return null;
    const S = cc(h, a, r + 1);
    if (S === null) return null;
    i += S, o = d;
  }
}
function zb(n) {
  const a = [], r = /\s*(?:(-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(%|[a-z]+)?|([a-z-]+)\(|(infinity)|([()+*/,])|(-)(?=\s))/giy;
  let i, o = 0;
  for (; o < n.length; ) {
    if (r.lastIndex = o, i = r.exec(n), !i || i.index !== o) {
      if (/^\s+$/.test(n.slice(o))) break;
      return null;
    }
    o = r.lastIndex, i[1] !== void 0 ? a.push({ num: parseFloat(i[1]), unit: (i[2] ?? "").toLowerCase() }) : i[3] ? a.push({ fn: i[3].toLowerCase() }) : i[4] ? a.push({ num: 1 / 0, unit: "" }) : a.push({ op: i[5] ?? i[6] });
  }
  return a;
}
function ua(n, a) {
  const r = zb(n.trim().replace(/env\(\s*safe-area-inset-(?:top|right|bottom|left)\s*(?:,[^()]*)?\)/gi, "0px"));
  if (!r) return null;
  let i = 0;
  const o = ({ num: h, unit: S }) => {
    switch (S) {
      case "":
        return { px: 0, pct: 0, num: h, unitless: !0 };
      case "px":
        return { px: h, pct: 0, num: 0 };
      case "rem":
        return { px: h * oc, pct: 0, num: 0 };
      case "em":
        return { px: h * (a.fontSize ?? oc), pct: 0, num: 0 };
      case "%":
        return { px: 0, pct: h, num: 0 };
      case "vh":
      case "dvh":
      case "svh":
      case "lvh":
        return { px: h / 100 * (a.viewport?.height ?? 800), pct: 0, num: 0 };
      case "vw":
      case "dvw":
      case "svw":
      case "lvw":
        return { px: h / 100 * (a.viewport?.width ?? 1e3), pct: 0, num: 0 };
      case "pt":
        return { px: h * (4 / 3), pct: 0, num: 0 };
      default:
        return null;
    }
  }, u = (h, S, C) => h && S ? { px: h.px + C * S.px, pct: h.pct + C * S.pct, num: h.num + C * S.num, unitless: h.unitless && S.unitless } : null, f = (h, S) => h ? { px: h.px * S, pct: h.pct * S, num: h.num * S, unitless: h.unitless } : null, d = (h) => h && h.unitless;
  function p() {
    const h = r[i++];
    if (!h) return null;
    if (h.num !== void 0) return o(h);
    if (h.op === "(") {
      const S = g();
      return r[i]?.op !== ")" ? null : (i++, S);
    }
    if (h.op === "-" || h.op === "+") {
      const S = p();
      return h.op === "-" ? f(S, -1) : S;
    }
    if (h.fn) {
      const S = [];
      for (; ; ) {
        S.push(g());
        const T = r[i++];
        if (!T) return null;
        if (T.op === ")") break;
        if (T.op !== ",") return null;
      }
      if (S.some((T) => !T)) return null;
      if (h.fn === "calc") return S[0];
      if (!(S.every((T) => !T.pct) || S.every((T) => !T.px && !T.num))) return null;
      const E = (T) => T.px + T.pct + T.num;
      return h.fn === "min" ? S.reduce((T, L) => E(L) < E(T) ? L : T) : h.fn === "max" ? S.reduce((T, L) => E(L) > E(T) ? L : T) : h.fn === "clamp" && S.length === 3 ? E(S[1]) < E(S[0]) ? S[0] : E(S[1]) > E(S[2]) ? S[2] : S[1] : null;
    }
    return null;
  }
  function v() {
    let h = p();
    for (; r[i] && (r[i].op === "*" || r[i].op === "/"); ) {
      const S = r[i++].op, C = p();
      if (!h || !C) return null;
      S === "*" ? h = d(C) ? f(h, C.num) : d(h) ? f(C, h.num) : null : h = d(C) && C.num !== 0 ? f(h, 1 / C.num) : null;
    }
    return h;
  }
  function g() {
    let h = v();
    for (; r[i] && (r[i].op === "+" || r[i].op === "-"); ) {
      const S = r[i++].op;
      h = u(h, v(), S === "-" ? -1 : 1);
    }
    return h;
  }
  const b = g();
  return i !== r.length || !b ? null : b;
}
function uc(n, a) {
  const r = n.trim().toLowerCase();
  if (/^(auto|none|normal|fit-content|max-content|min-content|medium|thin|thick)$/.test(r))
    return r === "thin" ? { px: 1 } : r === "medium" ? { px: 3 } : r === "thick" ? { px: 5 } : r;
  const i = ua(r, a);
  return i ? i.unitless ? i.num === 0 ? { px: 0 } : { expr: n.trim() } : i.pct && (i.px || i.num) ? { expr: n.trim() } : i.pct ? { pct: i.pct } : { px: Nb(i.px) } : { expr: n.trim() };
}
const Nb = (n) => Number.isFinite(n) ? n : n > 0 ? 34e37 : -34e37, vi = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0"), Tb = ([n, a, r, i]) => `#${vi(n)}${vi(a)}${vi(r)}${vi(i * 255)}`;
function Kf(n) {
  const a = n.slice(1), r = a.length <= 4 ? a.split("").map((o) => o + o).join("") : a;
  if (!/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(r)) return null;
  const i = (o) => parseInt(r.slice(o, o + 2), 16);
  return [i(0), i(2), i(4), r.length === 8 ? i(6) / 255 : 1];
}
function Bi(n, a) {
  const r = n.trim().toLowerCase();
  if (r === "currentcolor") return "currentcolor";
  const i = /^perchtoken\(([a-z0-9-]+)\)$/.exec(r);
  if (i) {
    const v = a(i[1]), g = v && Kf(v);
    return g ? { rgba: g, token: i[1] } : null;
  }
  if (r.startsWith("#")) {
    const v = Kf(r);
    return v ? { rgba: v, token: null } : null;
  }
  if (Qf[r]) return { rgba: [...Qf[r]], token: null };
  const o = /^(rgba?|color-mix)\((.*)\)$/s.exec(r);
  if (!o) return null;
  if (o[1] === "color-mix") {
    const v = ge(o[2], ",");
    if (v.length !== 3 || !/^in\s+(srgb|srgb-linear|oklab|lab|oklch|lch|hsl|xyz)/.test(v[0])) return null;
    const g = (q) => {
      const H = ge(q), V = H.findIndex(($) => /%$/.test($)), j = V >= 0 ? parseFloat(H[V]) / 100 : null;
      return { color: Bi(H.filter(($, Q) => Q !== V).join(" "), a), pct: j };
    }, b = g(v[1]), h = g(v[2]);
    if (!b.color || !h.color || b.color === "currentcolor" || h.color === "currentcolor") return null;
    let S = b.pct, C = h.pct;
    S === null && C === null ? (S = 0.5, C = 0.5) : S === null ? S = 1 - C : C === null && (C = 1 - S);
    const E = S + C, T = E < 1 ? E : 1;
    S /= E, C /= E;
    const [L, N, D, Z] = b.color.rgba, [J, R, y, w] = h.color.rgba, x = Z * S + w * C, k = (q, H) => x === 0 ? 0 : (q * Z * S + H * w * C) / x, z = [k(L, J), k(N, R), k(D, y), x * T], O = w === 0 ? b.color.token : Z === 0 ? h.color.token : null;
    return { rgba: z, token: O };
  }
  const u = o[2].includes(",") ? ge(o[2], ",") : ge(o[2].replace("/", " / ")).filter((v) => v !== "/");
  if (u.length < 3) return null;
  const f = (v) => v.endsWith("%") ? parseFloat(v) / 100 * 255 : parseFloat(v), d = u[3] === void 0 ? 1 : u[3].endsWith("%") ? parseFloat(u[3]) / 100 : parseFloat(u[3]), p = [f(u[0]), f(u[1]), f(u[2]), d];
  return p.some((v) => Number.isNaN(v)) ? null : { rgba: p, token: null };
}
const ar = ["top", "right", "bottom", "left"], Cb = ["top-left", "top-right", "bottom-right", "bottom-left"], yi = (n) => [n[0], n[1] ?? n[0], n[2] ?? n[0], n[3] ?? n[1] ?? n[0]], Xf = /* @__PURE__ */ new Set(["none", "hidden", "solid", "dashed", "dotted", "double", "groove", "ridge", "inset", "outset"]);
function dc(n, a) {
  const r = a.trim(), i = () => ge(r);
  switch (n) {
    case "padding":
    case "margin": {
      const o = yi(i());
      return ar.map((u, f) => [`${n}-${u}`, o[f]]);
    }
    case "padding-inline":
    case "margin-inline": {
      const o = i(), u = n.split("-")[0];
      return [[`${u}-left`, o[0]], [`${u}-right`, o[1] ?? o[0]]];
    }
    case "padding-block":
    case "margin-block": {
      const o = i(), u = n.split("-")[0];
      return [[`${u}-top`, o[0]], [`${u}-bottom`, o[1] ?? o[0]]];
    }
    case "padding-inline-start":
    case "margin-inline-start":
      return [[`${n.split("-")[0]}-left`, r]];
    case "padding-inline-end":
    case "margin-inline-end":
      return [[`${n.split("-")[0]}-right`, r]];
    case "padding-block-start":
    case "margin-block-start":
      return [[`${n.split("-")[0]}-top`, r]];
    case "padding-block-end":
    case "margin-block-end":
      return [[`${n.split("-")[0]}-bottom`, r]];
    case "inset": {
      const o = yi(i());
      return ar.map((u, f) => [u, o[f]]);
    }
    case "inset-inline": {
      const o = i();
      return [["left", o[0]], ["right", o[1] ?? o[0]]];
    }
    case "inset-block": {
      const o = i();
      return [["top", o[0]], ["bottom", o[1] ?? o[0]]];
    }
    case "inset-inline-start":
      return [["left", r]];
    case "inset-inline-end":
      return [["right", r]];
    case "border-width":
    case "border-style":
    case "border-color": {
      const o = n.split("-")[1], u = yi(i());
      return ar.map((f, d) => [`border-${f}-${o}`, u[d]]);
    }
    case "border":
    case "border-top":
    case "border-right":
    case "border-bottom":
    case "border-left":
    case "border-inline":
    case "border-block":
    case "border-inline-start":
    case "border-inline-end": {
      const o = n === "border" ? ar : n === "border-inline" ? ["left", "right"] : n === "border-block" ? ["top", "bottom"] : n === "border-inline-start" ? ["left"] : n === "border-inline-end" ? ["right"] : [n.slice(7)];
      let u = "medium", f = "none", d = "currentcolor";
      if (r !== "none" && r !== "0")
        for (const p of i())
          Xf.has(p) ? f = p : /^(thin|medium|thick|-?[\d.]|calc\()/.test(p) ? u = p : d = p;
      else r === "0" && (u = "0");
      return o.flatMap((p) => [[`border-${p}-width`, u], [`border-${p}-style`, f], [`border-${p}-color`, d]]);
    }
    case "border-inline-width": {
      const o = i();
      return [["border-left-width", o[0]], ["border-right-width", o[1] ?? o[0]]];
    }
    case "border-block-width": {
      const o = i();
      return [["border-top-width", o[0]], ["border-bottom-width", o[1] ?? o[0]]];
    }
    case "border-inline-style": {
      const o = i();
      return [["border-left-style", o[0]], ["border-right-style", o[1] ?? o[0]]];
    }
    case "border-inline-color": {
      const o = i();
      return [["border-left-color", o[0]], ["border-right-color", o[1] ?? o[0]]];
    }
    case "border-radius": {
      const o = yi(ge(r.split("/")[0]));
      return Cb.map((u, f) => [`border-${u}-radius`, o[f]]);
    }
    case "border-start-start-radius":
      return [["border-top-left-radius", r]];
    case "border-start-end-radius":
      return [["border-top-right-radius", r]];
    case "border-end-start-radius":
      return [["border-bottom-left-radius", r]];
    case "border-end-end-radius":
      return [["border-bottom-right-radius", r]];
    case "background":
      return r === "none" ? [["background-color", "transparent"], ["background-image", "none"]] : Bi(r, () => "#000000") ? [["background-color", r], ["background-image", "none"]] : [["background-color", "transparent"], ["background-image", r]];
    // ponytail: only the CSS-wide keywords (`[font:inherit]` on a button); a full `font` value is kept unexpanded.
    case "font":
      return /^(inherit|initial|unset|revert|revert-layer)$/.test(r) ? ["font-family", "font-size", "font-weight", "font-style", "line-height"].map((o) => [o, r]) : [[n, r]];
    case "overflow": {
      const o = i();
      return [["overflow-x", o[0]], ["overflow-y", o[1] ?? o[0]]];
    }
    case "gap": {
      const o = i();
      return [["row-gap", o[0]], ["column-gap", o[1] ?? o[0]]];
    }
    case "grid-gap":
      return dc("gap", r);
    case "place-items": {
      const o = i();
      return [["align-items", o[0]], ["justify-items", o[1] ?? o[0]]];
    }
    case "place-self": {
      const o = i();
      return [["align-self", o[0]], ["justify-self", o[1] ?? o[0]]];
    }
    case "place-content": {
      const o = i();
      return [["align-content", o[0]], ["justify-content", o[1] ?? o[0]]];
    }
    case "flex": {
      if (r === "none") return [["flex-grow", "0"], ["flex-shrink", "0"], ["flex-basis", "auto"]];
      if (r === "auto") return [["flex-grow", "1"], ["flex-shrink", "1"], ["flex-basis", "auto"]];
      if (r === "initial") return [["flex-grow", "0"], ["flex-shrink", "1"], ["flex-basis", "auto"]];
      const o = i(), u = o.filter((d) => /^[\d.]+$/.test(d)), f = o.find((d) => !/^[\d.]+$/.test(d));
      return [["flex-grow", u[0] ?? "1"], ["flex-shrink", u[1] ?? "1"], ["flex-basis", f ?? (u.length ? "0%" : "auto")]];
    }
    case "flex-flow": {
      const o = [];
      for (const u of i()) o.push(/wrap/.test(u) ? ["flex-wrap", u] : ["flex-direction", u]);
      return o;
    }
    case "outline": {
      if (r === "none" || r === "0") return [["outline-style", "none"], ["outline-width", "medium"], ["outline-color", "currentcolor"]];
      let o = "medium", u = "none", f = "currentcolor";
      for (const d of i())
        Xf.has(d) || d === "auto" ? u = d : /^(thin|medium|thick|-?[\d.]|calc\()/.test(d) ? o = d : f = d;
      return [["outline-width", o], ["outline-style", u], ["outline-color", f]];
    }
    case "transition": {
      if (r === "none") return [["transition-property", "none"], ["transition-duration", "0s"]];
      const o = ge(r, ","), u = o.map((d) => ge(d).find((p) => !/^[\d.]+m?s$/.test(p) && !/^(ease|linear|step|cubic)/.test(p)) ?? "all"), f = o.map((d) => ge(d).find((p) => /^[\d.]+m?s$/.test(p)) ?? "0s");
      return [["transition-property", u.join(", ")], ["transition-duration", f.join(", ")]];
    }
    case "text-decoration":
      return [["text-decoration-line", i()[0] ?? "none"]];
    case "-webkit-user-select":
      return [["user-select", r]];
    case "word-wrap":
      return [["overflow-wrap", r]];
    default:
      return [[n, r]];
  }
}
function Mb(n, a) {
  return n ? ge(n, ",").some((r) => {
    let i = r.trim().toLowerCase(), o = !1;
    i.startsWith("not ") && (o = !0, i = i.slice(4)), i.startsWith("only ") && (i = i.slice(5));
    const u = i.split(/\s+and\s+/).every((f) => {
      if (f = f.trim(), f === "all" || f === "screen") return !0;
      if (f === "print") return !1;
      const d = /^\((.+)\)$/.exec(f);
      if (!d) return !1;
      const p = d[1].trim(), v = /^([a-z-]+)\s*:\s*(.+)$/.exec(p);
      if (v) {
        const [, b, h] = v, S = (C) => {
          const E = uc(C, { viewport: a });
          return typeof E == "object" && "px" in E ? E.px : NaN;
        };
        switch (b) {
          case "min-width":
            return a.width >= S(h);
          case "max-width":
            return a.width <= S(h);
          case "min-height":
            return a.height >= S(h);
          case "max-height":
            return a.height <= S(h);
          case "hover":
          case "any-hover":
            return h.trim() === "hover";
          case "pointer":
          case "any-pointer":
            return h.trim() === "fine";
          case "prefers-reduced-motion":
            return h.trim() === "no-preference";
          case "prefers-color-scheme":
            return h.trim() === (a.dark === !1 ? "light" : "dark");
          default:
            return !1;
        }
      }
      const g = /^(width|height)\s*(>=|<=|>|<|=)\s*(.+)$/.exec(p);
      if (g) {
        const b = g[1] === "width" ? a.width : a.height, h = uc(g[3], { viewport: a }), S = typeof h == "object" && "px" in h ? h.px : NaN;
        switch (g[2]) {
          case ">=":
            return b >= S;
          case "<=":
            return b <= S;
          case ">":
            return b > S;
          case "<":
            return b < S;
          default:
            return b === S;
        }
      }
      return !1;
    });
    return o ? !u : u;
  }) : !0;
}
function Ab(n, a) {
  const r = a[a.length - 1].compound;
  return Rc(r)[0] ?? n;
}
function jb(n) {
  const a = (r) => r.some((i) => Ii.has(i.name) || (i.list ?? []).some((o) => o.some(({ compound: u }) => a(u.pseudos))));
  return a(n[n.length - 1].compound.pseudos);
}
function Ob(n) {
  const a = /* @__PURE__ */ new Set(), r = /* @__PURE__ */ new Set(), i = (o, u) => {
    o.forEach(({ compound: f }, d) => {
      const p = u && d === o.length - 1;
      for (const v of f.pseudos)
        if (Ii.has(v.name) && (p ? a : r).add(v.name), v.list && v.name !== "not") for (const g of v.list) i(g, p);
    });
  };
  return i(n, !0), { subject: a, ancestor: r };
}
function Rc(n) {
  const a = [...n.classes];
  for (const r of n.pseudos)
    if (!(r.name !== "is" && r.name !== "where"))
      for (const i of r.list) i.length === 1 && a.push(...Rc(i[0].compound));
  return a;
}
function Rb(n, a) {
  const r = (i, o) => {
    i.forEach(({ compound: u }, f) => {
      const d = o && f === i.length - 1, p = u.pseudos.filter((v) => Ii.has(v.name)).map((v) => v.name);
      if (!d) for (const v of p) for (const g of Rc(u)) a.add(`${v}:${g}`);
      for (const v of u.pseudos) if (v.list && v.name !== "not") for (const g of v.list) r(g, d);
    });
  };
  r(n, !0);
}
class Db {
  constructor(a) {
    this.properties = a.properties ?? {}, this.rules = [], this.skipped = 0, this.index = /* @__PURE__ */ new Map(), this.trackedStates = /* @__PURE__ */ new Set(), this.dependsCache = /* @__PURE__ */ new Map(), this.candidateCache = /* @__PURE__ */ new Map(), this.selectorAttrs = /* @__PURE__ */ new Set(), this.subjectAttrs = /* @__PURE__ */ new Set();
    const r = (u, f) => {
      const d = f[f.length - 1].compound;
      for (const v of d.attrs) this.subjectAttrs.add(v.name);
      const p = d.classes.length ? `.${d.classes[0]}` : d.tag && d.tag !== "*" ? d.tag : "*";
      this.index.has(p) || this.index.set(p, []), this.index.get(p).push(u);
    };
    let i = 0;
    const o = (u, f) => {
      for (const [d, p, v, g] of u)
        for (const b of Mc(d)) {
          let h;
          try {
            h = Ac(b);
          } catch (T) {
            if (T instanceof he) {
              this.skipped++;
              continue;
            }
            throw T;
          }
          const S = Ob(h);
          op(h, this.selectorAttrs), Rb(h, this.trackedStates);
          const C = h[h.length - 1].compound.pseudoElement, E = { steps: h, media: p, layer: v, origin: f, order: i++, specificity: Qm(h), decls: g, states: S, pseudo: C, own: qb(h), assumed: jb(h), above: Bb(h), source: f === 0 ? `ua:${h[h.length - 1].compound.tag ?? "*"}` : Ab(b, h) };
          this.rules.push(E), r(E, h);
        }
    };
    o(kb.map(([u, f]) => [u, null, 0, Object.entries(f)]), 0), o(a.rules, 1);
  }
  /** Rules that may match `element` (by its classes, its tag, and the universal ones), or its `pseudo` box
   * (`before`, `after`). */
  candidates(a, r = null, i = null) {
    const o = `${a.tagName} ${a.className}|${r ?? ""}|${i ?? ""}`, u = this.candidateCache.get(o);
    if (u) return u;
    if (i !== null) {
      const g = this.candidates(a, r).filter((b) => {
        const h = b.reads ??= fc(b.steps);
        return (h.has || h.focusWithin) === i;
      });
      return this.candidateCache.set(o, g), g;
    }
    const f = [], d = /* @__PURE__ */ new Set(), p = new Set(a.classList), v = (g) => {
      if (g) for (const b of g) !d.has(b) && b.pseudo === r && (d.add(b), rp(b.steps[b.steps.length - 1].compound, a.tagName, p) && f.push(b));
    };
    for (const g of a.classList) v(this.index.get(`.${g}`));
    return v(this.index.get(a.tagName)), v(this.index.get("*")), this.candidateCache.set(o, f), f;
  }
  /** What the rules that may match `element` (any pseudo-element) read besides the element and its parent's computed
   * style: `anc`, an ancestor's attributes or state; `pos`, whether it is its parent's first or last child; `nth`, its
   * index; `ancPos`, an ancestor's position. The description's cache keys on exactly these (`describe.mjs`). */
  depends(a) {
    const r = a.dependsIn;
    if (r && r.sheet === this && r.version === a.version) return r.deps;
    const i = this.dependsOf(a);
    return a.version !== void 0 && (a.dependsIn = { sheet: this, version: a.version, deps: i }), i;
  }
  dependsOf(a) {
    const r = (d) => a.getAttribute?.(d) != null;
    let i = `${a.tagName} ${a.className}`;
    for (const d of this.subjectAttrs) r(d) && (i += ` [${d}]`);
    let o = this.dependsCache.get(i);
    if (o) return o;
    o = { anc: !1, pos: !1, nth: !1, ancPos: !1, has: !1, focusWithin: !1 };
    const u = /* @__PURE__ */ new Set(), f = (d) => {
      for (const p of d ?? []) {
        if (u.has(p) || !p.steps[p.steps.length - 1].compound.attrs.every((g) => r(g.name))) continue;
        u.add(p);
        const v = p.reads ??= fc(p.steps);
        o.anc ||= v.anc, o.pos ||= v.pos, o.nth ||= v.nth, o.ancPos ||= v.ancPos, o.has ||= v.has, o.focusWithin ||= v.focusWithin;
      }
    };
    for (const d of a.classList) f(this.index.get(`.${d}`));
    return f(this.index.get(a.tagName)), f(this.index.get("*")), this.dependsCache.set(i, o), o;
  }
  /** Whether a rule that may match `element` reads interaction `state` on one of its ancestors (`group-hover:`). */
  readsAncestor(a, r) {
    return this.candidates(a).some((i) => i.states.ancestor.has(r));
  }
  /** Whether `element` carries a class whose interaction state some rule reads on an ancestor. */
  tracks(a, r) {
    for (const i of a.classList) if (this.trackedStates.has(`${r}:${i}`)) return !0;
    return !1;
  }
}
function rp(n, a, r) {
  if (n.tag && n.tag !== "*" && n.tag !== a) return !1;
  for (const i of n.classes) if (!r.has(i)) return !1;
  for (const i of n.pseudos) {
    if (i.name === "has") return !0;
    if (i.name === "root" && a !== "html" || (i.name === "where" || i.name === "is") && i.list.every((o) => o.length === 1 && !rp(o[0].compound, a, r))) return !1;
  }
  return !0;
}
const Hb = /* @__PURE__ */ new Set(["first-child", "last-child", "only-child", "nth-child"]);
function Bb(n) {
  const a = [];
  for (let r = n.length - 1; r > 0 && !(n[r].combinator !== " " && n[r].combinator !== ">"); r--)
    a.push(...n[r - 1].compound.classes);
  return a;
}
function ip(n) {
  const a = n.parentElement;
  if (!a) return Ub;
  const r = ip(a), i = n.aboveCache;
  if (i && i.parent === a && i.name === a.className && i.base === r) return i.set;
  const o = a.classSet, u = o.size === 0 ? r : /* @__PURE__ */ new Set([...r, ...o]);
  return n.aboveCache = { parent: a, name: a.className, base: r, set: u }, u;
}
const Ub = /* @__PURE__ */ new Set();
function qb(n) {
  if (n.length !== 1) return !1;
  const { compound: a } = n[0];
  return !a.id && !a.attrs.length && a.pseudos.every((r) => Ii.has(r.name) && r.name !== "focus-within");
}
function op(n, a) {
  for (const { compound: r } of n) {
    for (const i of r.attrs) a.add(i.name);
    for (const i of r.pseudos) for (const o of i.list ?? []) op(o, a);
  }
}
function fc(n, a = !0, r = { anc: !1, pos: !1, nth: !1, ancPos: !1, has: !1, focusWithin: !1 }) {
  return n.forEach((i, o) => {
    const u = a && o === n.length - 1;
    u || (r.anc = !0);
    for (const f of i.compound.pseudos)
      if (Hb.has(f.name) && (u ? r.pos = !0 : r.ancPos = !0, f.name === "nth-child" && u && (r.nth = !0)), f.name === "has" && (r.has = !0), f.name === "focus-within" && (r.focusWithin = !0), f.list && f.name !== "has") for (const d of f.list) fc(d, u, r);
  }), r;
}
const Lb = /* @__PURE__ */ new Set(["opacity", "z-index", "flex-grow", "flex-shrink", "font-weight", "line-height", "flex", "order", "-webkit-line-clamp", "zoom"]);
function Zf(n) {
  if (!n || typeof n != "object") return [];
  const a = [];
  for (const [r, i] of Object.entries(n)) {
    if (i == null || i === "" || typeof i == "boolean") continue;
    const o = r.startsWith("--") ? r : r.replace(/[A-Z]/g, (f) => `-${f.toLowerCase()}`).replace(/^(webkit|moz|ms)-/, "-$1-"), u = typeof i == "number" && i !== 0 && !Lb.has(o) && !o.startsWith("--") ? `${i}px` : String(i);
    a.push([o, u]);
  }
  return a;
}
const Gb = { className: "class", htmlFor: "for", tabIndex: "tabindex" };
function Jf(n) {
  if (n.tagName !== "svg") return [];
  const a = [];
  for (const r of ["width", "height"]) {
    const i = n.getAttribute(r);
    i !== null && a.push([r, /^[\d.]+$/.test(i) ? `${i}px` : i]);
  }
  return a;
}
const Yb = (n, a) => n.important - a.important || n.origin - a.origin || n.layer - a.layer || n.specificity[0] - a.specificity[0] || n.specificity[1] - a.specificity[1] || n.specificity[2] - a.specificity[2] || n.order - a.order;
class Vb {
  constructor(a, { theme: r, viewport: i }) {
    this.sheet = a, this.theme = r, this.viewport = i, this.parsed = /* @__PURE__ */ new Map(), this.computed = /* @__PURE__ */ new WeakMap(), this.rootComputed = /* @__PURE__ */ new Map(), this.media = /* @__PURE__ */ new Map(), this.ownMatches = /* @__PURE__ */ new Map(), this.pass = null, this.matched = /* @__PURE__ */ new Map(), this.signatures = /* @__PURE__ */ new Map(), this.nextSignature = 0;
  }
  mediaHolds(a) {
    if (!a.media) return !0;
    for (const r of a.media) {
      let i = this.media.get(r);
      if (i === void 0 && this.media.set(r, i = Mb(r, this.viewport)), !i) return !1;
    }
    return !0;
  }
  themeHex(a) {
    return this.theme?.[a] ?? null;
  }
  /** Rules matching `element`; `assume` is the set of interaction states assumed on the element itself
   * (`"*"`: any, for finding variant rules). Ancestors use their real state. */
  matching(a, r, i = null, o = null) {
    if (!this.pass) return this.match(a, r, i, o);
    const u = `${this.signature(a)}|${i ?? ""}|${r === "*" ? "*" : [...r].sort().join(",")}`;
    let f = this.matched.get(u);
    f || (this.matched.size > 2e4 && (this.matched.clear(), this.signatures.clear()), this.matched.set(u, f = this.match(a, r, i, o, !1)));
    const d = this.match(a, r, i, o, !0);
    return d.length ? [...f, ...d] : f;
  }
  /** A number for what a selector can read of `element` and its ancestors (tag, classes, id, the attributes some
   * selector reads, state, position among its siblings, being the root): equal numbers match the same rules. Worked
   * out once per element per describe pass. */
  signature(a) {
    if (!a) return -1;
    const r = a.signatureIn;
    if (r && r.pass === this.pass) return r.id;
    const i = a.parentElement, o = this.sheet.depends(a), u = (h) => {
      let S = h.parentElement.kidsIn;
      return (!S || S.pass !== this.pass) && (h.parentElement.kidsIn = S = { pass: this.pass, list: h.parentElement.children }), `${S.list.indexOf(h)}/${S.list.length}.`;
    };
    let f = o.pos && i ? u(a) : "";
    if (o.ancPos) for (let h = i; h?.parentElement; h = h.parentElement) f += u(h);
    let d = "";
    for (const h in a.props ?? {}) {
      const S = Gb[h] ?? h;
      if (!this.sheet.selectorAttrs.has(S)) continue;
      const C = a.getAttribute(S);
      C !== null && (d += `${S}=${C}`);
    }
    const p = a.state, v = a.props ?? {}, g = `${this.signature(i)}\0${a.tagName} ${a.className}#${a.getAttribute?.("id") ?? ""}[${d}]${+!!p?.hover}${+!!p?.focus}${+!!p?.active}${+!!p?.pointerFocus}${+!!v.disabled}${+!!v.checked}${+!!a.isDocumentRoot}@${f}`;
    let b = this.signatures.get(g);
    return b === void 0 && this.signatures.set(g, b = this.nextSignature++), a.signatureIn = { pass: this.pass, id: b }, b;
  }
  /** Everything of `element` its own style is computed from, its parent's style aside (`signature`, presentational
   * attributes, inline style, `hidden`): elements with equal keys under one parent style compute alike. */
  partKey(a) {
    const r = Jf(a), i = Zf(a.inlineStyle ?? a.props?.style);
    return `${this.signature(a)}|${r.length ? JSON.stringify(r) : ""}|${i.length ? JSON.stringify(i) : ""}|${+!!a.hidden}`;
  }
  /** `matching` without the memo; with `live` true only the rules that read descendants or focus, false the others. */
  match(a, r, i = null, o = null, u = null) {
    const d = { state: (E, T, L) => {
      if (T === "disabled") return !!E.props?.disabled && ["button", "input", "select", "textarea", "fieldset"].includes(E.tagName);
      if (T === "enabled") return !E.props?.disabled && ["button", "input", "select", "textarea"].includes(E.tagName);
      if (T === "checked") return !!E.props?.checked;
      if (r === "*") return !0;
      if (T === "focus-within") {
        const N = E.ownerDocument?.activeElement;
        return !!N && N !== E.ownerDocument.body && typeof E.contains == "function" && E.contains(N);
      }
      return L ? r.has(T) : T === "focus-visible" ? !!E.state?.focus && !E.state?.pointerFocus : !!E.state?.[T];
    }, pseudo: i }, p = u === null ? this.sheet.candidates(a, i) : this.sheet.candidates(a, i, u), v = `${a.tagName} ${a.className}|${i ?? ""}|${u ?? ""}|${r === "*" ? "*" : [...r].sort().join(",")}`;
    let g = this.ownMatches.get(v);
    g || (g = new Set(p.filter((E) => E.own && this.mediaHolds(E) && nc(a, E.steps, d))), this.ownMatches.set(v, g));
    let b = null;
    const h = (E) => E.above.length ? (b ??= ip(a), E.above.every((T) => b.has(T))) : !0, S = o && r !== "*" ? o[i ?? ""] ??= /* @__PURE__ */ new Map() : null, C = (E) => this.mediaHolds(E) && h(E) && nc(a, E.steps, d);
    return p.filter((E) => {
      if (E.own) return g.has(E);
      if (!S || E.assumed) return C(E);
      let T = S.get(E);
      return T === void 0 && S.set(E, T = C(E)), T;
    });
  }
  /** `element`'s computed style, or with `pseudo` (`before`, `after`) that of its pseudo-element's box, whose parent
   * is the element (pass the element's own computed style as `parent`). */
  compute(a, r, i = /* @__PURE__ */ new Set(), o = null, u = null) {
    const f = this.matching(a, i, o, u), d = o ? [] : Jf(a), p = o ? [] : Zf(a.inlineStyle ?? a.props?.style);
    let v = this.rootComputed;
    r && (v = this.computed.get(r.values), v || this.computed.set(r.values, v = /* @__PURE__ */ new Map()));
    const g = `${f.map((h) => h.order).join(",")}|${d.length ? JSON.stringify(d) : ""}|${p.length ? JSON.stringify(p) : ""}`;
    let b = v.get(g);
    return b || v.set(g, b = this.cascade(f, d, p, r)), { ...b, rules: f, element: a, shared: b };
  }
  /** The computed style from the matched `rules`, presentational `attrs`, `inline` declarations and the parent's. */
  cascade(a, r, i, o) {
    const u = [];
    for (const y of a)
      for (const [w, x, k] of y.decls) u.push({ prop: w, value: x, important: k ? 1 : 0, origin: y.origin === 0 ? 0 : 2, layer: y.layer, specificity: y.specificity, order: y.order, source: y.source });
    for (const [y, w] of r) u.push({ prop: y, value: w, important: 0, origin: 1, layer: 0, specificity: [0, 0, 0], order: 0, source: `attr:${y}` });
    for (const [y, w] of i) u.push({ prop: y, value: w, important: 0, origin: 3, layer: 0, specificity: [1, 0, 0], order: 0, source: "style" });
    u.sort(Yb);
    const f = this.sheet.properties, d = Object.create(o?.customs ?? null), p = /* @__PURE__ */ new Map(), v = /* @__PURE__ */ new Map();
    for (const y of u) y.prop.startsWith("--") && v.set(y.prop, y.value);
    if (!o && this.theme) for (const y of np) this.theme[y] && v.set(`--${y}`, `perchtoken(${y})`);
    const g = (y) => {
      if (p.has(y)) return p.get(y);
      const w = f[y];
      return w && !w.inherits ? w.initial ?? null : y in d ? d[y] : w?.initial ?? null;
    }, b = /* @__PURE__ */ new Set(), h = (y) => {
      if (!v.has(y)) return g(y);
      if (b.has(y)) return null;
      b.add(y);
      const w = cc(v.get(y), h);
      return b.delete(y), v.delete(y), p.set(y, w), (!f[y] || f[y].inherits) && (d[y] = w), w;
    };
    for (const y of [...v.keys()]) h(y);
    const S = /* @__PURE__ */ new Map();
    for (const y of u) {
      if (y.prop.startsWith("--")) continue;
      const w = cc(y.value, g);
      if (w === null) {
        for (const [x] of dc(y.prop, "unset")) S.set(x, { value: "unset", source: y.source, origin: y.origin });
        continue;
      }
      for (const [x, k] of dc(y.prop, w)) S.set(x, { value: k, source: y.source, origin: y.origin });
    }
    const C = {}, E = {}, T = /* @__PURE__ */ new Set(), L = /* @__PURE__ */ new Set(), N = o?.values, D = { fontSize: N?.["font-size"] ?? oc, viewport: this.viewport }, Z = (y, w) => {
      if (/currentcolor/i.test(w)) return this.parseValue(y, w, D, C, N);
      const x = `${y}\0${w}\0${D.fontSize}`;
      let k = this.parsed.get(x);
      return k === void 0 && this.parsed.set(x, k = this.parseValue(y, w, D, C, N)), k;
    }, J = S.size ? [...sc, ...[...S.keys()].filter((y) => !Eb.has(y))] : sc;
    for (const y of J) {
      const w = S.get(y);
      let x = w?.value;
      const k = Sb.has(y);
      if ((x === void 0 || x === "unset" || x === "revert" || x === "revert-layer") && (x = k ? "inherit" : "initial"), w && (E[y] = w.source, w.origin !== 0 && T.add(y)), x === "inherit" && N && y in N) {
        C[y] = N[y], L.add(y);
        continue;
      }
      (x === "inherit" || x === "initial") && (x = k ? lp[y] : ap[y]), C[y] = Z(y, x), y === "font-size" && (D.fontSize = C["font-size"]);
    }
    for (const y of ar) {
      const w = C[`border-${y}-style`];
      (w === "none" || w === "hidden") && (C[`border-${y}-width`] = { px: 0 });
    }
    C["outline-style"] === "none" && (C["outline-width"] = { px: 0 });
    const R = N?.display;
    return (R === "flex" || R === "inline-flex" || R === "grid" || R === "inline-grid") && C.position !== "absolute" && C.position !== "fixed" && (C.display = Wf(C.display)), (C.position === "absolute" || C.position === "fixed") && (C.display = Wf(C.display)), { values: C, sources: E, own: T, inherited: L, customs: d };
  }
  parseValue(a, r, i, o, u) {
    const f = String(r).trim();
    switch (a) {
      case "font-size": {
        const d = f.toLowerCase(), p = { "xx-small": 9, "x-small": 10, small: 13, medium: 16, large: 18, "x-large": 24, "xx-large": 32 };
        if (p[d]) return p[d];
        if (d === "smaller") return i.fontSize / 1.2;
        if (d === "larger") return i.fontSize * 1.2;
        const v = ua(d, { fontSize: i.fontSize, viewport: i.viewport });
        return !v || v.num ? i.fontSize : v.px + v.pct / 100 * i.fontSize;
      }
      case "font-weight": {
        const d = f.toLowerCase();
        if (d === "normal") return 400;
        if (d === "bold") return 700;
        if (d === "bolder") return (u?.["font-weight"] ?? 400) >= 600 ? 900 : 700;
        if (d === "lighter") return (u?.["font-weight"] ?? 400) >= 600 ? 400 : 100;
        const p = parseFloat(d);
        return Number.isFinite(p) ? p : 400;
      }
      case "line-height": {
        const d = f.toLowerCase();
        if (d === "normal") return { normal: !0 };
        const p = ua(d, { fontSize: i.fontSize, viewport: i.viewport });
        return p ? p.unitless ? { factor: p.num } : { px: p.px + p.pct / 100 * i.fontSize } : { normal: !0 };
      }
      case "font-family":
        return f;
      case "opacity":
      case "flex-grow":
      case "flex-shrink": {
        const d = f.endsWith("%") ? parseFloat(f) / 100 : parseFloat(f);
        return Number.isFinite(d) ? d : parseFloat(a === "flex-shrink" || a === "opacity" ? 1 : 0);
      }
      case "color": {
        const d = Bi(f, (p) => this.themeHex(p));
        return d === "currentcolor" || !d ? u?.color ?? { rgba: [0, 0, 0, 1], token: null } : d;
      }
      case "background-color":
      case "border-top-color":
      case "border-right-color":
      case "border-bottom-color":
      case "border-left-color":
      case "outline-color": {
        const d = Bi(f, (p) => this.themeHex(p));
        return d === "currentcolor" ? o.color : d ?? { rgba: [0, 0, 0, 0], token: null, unreadable: f };
      }
      case "width":
      case "height":
      case "min-width":
      case "min-height":
      case "max-width":
      case "max-height":
      case "flex-basis":
      case "row-gap":
      case "column-gap":
      case "top":
      case "right":
      case "bottom":
      case "left":
      case "margin-top":
      case "margin-right":
      case "margin-bottom":
      case "margin-left":
      case "padding-top":
      case "padding-right":
      case "padding-bottom":
      case "padding-left":
      case "border-top-width":
      case "border-right-width":
      case "border-bottom-width":
      case "border-left-width":
      case "border-top-left-radius":
      case "border-top-right-radius":
      case "border-bottom-right-radius":
      case "border-bottom-left-radius":
      case "outline-width":
      case "outline-offset":
      case "letter-spacing":
      case "word-spacing":
      case "text-indent":
        return uc(f, i);
      default:
        return f.toLowerCase().startsWith("var(") ? f : /^[a-z-]+$/i.test(f) ? f.toLowerCase() : f;
    }
  }
}
function Wf(n) {
  return n === "inline" || n === "inline-block" || n === "contents" ? "block" : n === "inline-flex" ? "flex" : n === "inline-grid" ? "grid" : n;
}
const Ui = (n) => n && n.rgba ? { value: Tb(n.rgba), token: n.token ?? null } : null, Qb = { 9.28: 11, 9.92: 12, 10.4: 12, 10.88: 13, 11: 13, 11.2: 13, 11.52: 13, 12: 15, 12.5: 15, 13: 16, 14: 17, 16: 19 };
function Kb(n, a) {
  const r = a?.(n);
  if (Number.isFinite(r)) return r;
  const i = Math.round(n * 100) / 100;
  return Qb[i] ?? Math.round(n * 1.2);
}
function rr(n, a) {
  const r = n["line-height"], i = n["font-size"];
  return r.normal ? Kb(i, a) : r.factor !== void 0 ? r.factor * i : r.px;
}
const Xb = (n) => ge(n, ",").map((a) => a.trim().replace(/^["']|["']$/g, "")).join(", ");
//! The description: the host tree after a commit, as the engine draws it. Each element's computed style
//! (`css.mjs`) becomes engine styles in the vocabulary of the GPUI kit (`div()` with `.flex()`, `.px(8)`,
//! `.text_color(...)`, `.hover(|s| ...)`), keyed so the engine maps each key to one builder call; a key's value says
//! which (`display: "flex"` is `.flex()`, `pt: 4` is `.pt(px(4))`, `w: "100%"`, `line_height: 1.3` a multiplier,
//! `line_height: "15px"` absolute). Everything CSS says that the engine cannot draw is listed in `unsupported`, with
//! the class that asked for it and the element; nothing is dropped silently.
//!
//! Node shapes (`id` is the host element's, the one `dispatch`/`hover`/`perch.bounds` take):
//! - `{ kind: "div", id, style, hover?, focus?, active?, group?, group_hover?, track_hover?, tokens, events, meta,
//!   children }` (`group`: the hover group the element is, `track_hover` with it; `group_hover`:
//!   `[{ group, style, tokens? }]`, its styles while that ancestor group is under the pointer)
//! - `{ kind: "text", text, source? }` (`source`: the text before `text-transform`)
//! - `{ kind: "svg", id, markup, style, ... }` (tinted with the text colour) and `{ kind: "image", markup }` (as drawn)
//! - `{ kind: "engine", id, engine, key, style }`: a box the host fills with a native element (`data-perch-engine`,
//!   `data-perch-key`; `gpui.mjs` draws `files.engine(engine, key)` in it)
//! - `{ kind: "input", id, value, placeholder, checked, input_type, style, ... }` (`value`: what the field holds,
//!   typed text included; `field_w`: a line field's content width when its content sizes it)
//! - `break_anywhere` on a node whose text breaks a word too long for its line anywhere (`overflow-wrap`)
//! - `blocks_pointer` on a node that takes pointer events under an ancestor that lets them through; `pointer_none` on
//!   one that lets them through (the wheel too); `tabular` on one
//!   whose digits are tabular; `scrollbar` (its width) on a vertical scroller
//! - a node `mount` was given a parity table for (`options.names`) carries `name` (`name` or `name:key`, the engine
//!   id tests find it by) and, for a name that is the element's own text, `range_name`.
//! - letter-spaced text is a `div` (no `id`) around the run with the spacing as room after it.
//!
//! Text styles follow GPUI's inheritance: a node carries a text style when it sets one itself (so an ancestor's
//! hover colour does not reach it, as in CSS) or when the inherited value would differ (`line-height: normal`, a
//! multiplier under a new size). `tokens` names the theme token each colour came from.
const Zb = "perch-native-description/1", nn = Symbol("display"), qi = {
  display: "block",
  flex_direction: "row",
  flex_wrap: "nowrap",
  items: "stretch",
  justify: "start",
  self: "auto",
  flex_grow: 0,
  flex_shrink: 1,
  flex_basis: "auto",
  position: "relative",
  overflow_x: "visible",
  overflow_y: "visible",
  visibility: "visible",
  bg: "#00000000",
  opacity: 1,
  shadow: "none",
  cursor: "default",
  border_color: "#00000000",
  text_ellipsis: !1,
  underline: !1
}, Jb = ["w", "h", "min_w", "min_h", "max_w", "max_h", "top", "right", "bottom", "left", "pt", "pr", "pb", "pl", "mt", "mr", "mb", "ml", "gap_x", "gap_y", "border_t", "border_r", "border_b", "border_l", "rounded_tl", "rounded_tr", "rounded_br", "rounded_bl"];
for (const n of Jb) qi[n] = /^(w|h|min_|max_|top|right|bottom|left)/.test(n) ? "auto" : 0;
qi.rounded = 0;
const Wb = /* @__PURE__ */ new Set([
  "box-sizing",
  "-webkit-tap-highlight-color",
  "color-scheme",
  "accent-color",
  "user-select",
  "-webkit-touch-callout",
  "pointer-events",
  "overscroll-behavior",
  "text-indent",
  "word-spacing",
  "word-break",
  "font-style",
  "transition-timing-function",
  "transition-behavior",
  "transition-delay",
  "scrollbar-width",
  "scrollbar-color",
  "--tw-content",
  "container-type",
  "justify-items",
  "justify-self",
  "align-content",
  "outline-offset",
  "background-image"
]), $b = /(-apple-system|blinkmacsystemfont|system-ui|segoe ui|sans-serif|times)/i, Fb = /(ui-monospace|sfmono|sf mono|menlo|monospace)/i, Ib = /^\s*["']?(ui-monospace|sfmono-regular|sf mono)["']?\s*(,|$)/i, Pb = (n) => Ib.test(n ?? "") ? ".AppleSystemUIFontMonospaced" : Fb.test(n) ? "Menlo" : /^\s*system-ui\s*$/i.test(n ?? "") ? ".AppleSystemUIFont" : $b.test(n) ? ".SystemUIFont" : Xb(n).split(",")[0].trim(), sp = {
  click: ["onClick", "onClickCapture"],
  double_click: ["onDoubleClick"],
  context_menu: ["onContextMenu"],
  mouse_down: ["onPointerDown", "onMouseDown", "onPointerDownCapture", "onMouseDownCapture"],
  mouse_up: ["onPointerUp", "onMouseUp", "onPointerCancel"],
  mouse_move: ["onPointerMove", "onMouseMove"],
  key_down: ["onKeyDown", "onKeyUp"],
  focus: ["onFocus", "onBlur"],
  input: ["onChange", "onInput"],
  scroll: ["onScroll"]
}, $f = Object.keys(sp), Ff = Object.fromEntries(Object.entries(sp).flatMap(([n, a], r) => a.map((i) => [i, 1 << r]))), If = { pointerdown: "mouse_down", mousedown: "mouse_down", click: "click", keydown: "key_down", pointerup: "mouse_up", mouseup: "mouse_up" }, mr = (n) => {
  const a = n.props["data-testid"];
  if (a) return `${n.tagName}[data-testid="${a}"]`;
  if (n.props.id) return `${n.tagName}#${n.props.id}`;
  const r = n.classList.find((o) => !o.includes(":") && !o.includes("[")) ?? n.classList[0];
  if (r) return `${n.tagName}.${r}`;
  const i = n.parentElement;
  return i && i.tagName !== "body" ? `${mr(i)} > ${n.tagName}` : n.tagName;
};
class tv {
  constructor() {
    this.map = /* @__PURE__ */ new Map();
  }
  add(a, r, i, o, u, f = "") {
    const d = `${a}|${r}|${i}|${o}`, p = this.map.get(d);
    if (p) {
      !p.elements.includes(u) && p.elements.length < 4 && p.elements.push(u), p.count++;
      return;
    }
    this.map.set(d, { kind: a, property: r, value: String(i), class: o ?? null, elements: [u], count: 1, ...f ? { note: f } : {} });
  }
  list() {
    return [...this.map.values()].sort((a, r) => a.kind < r.kind ? -1 : a.kind > r.kind ? 1 : a.property < r.property ? -1 : a.property > r.property ? 1 : 0);
  }
}
const Rn = (n) => {
  if (n != null) {
    if (typeof n == "string") return n === "auto" || n === "none" || n === "normal" ? "auto" : void 0;
    if ("px" in n) return Math.round(Math.min(Math.max(n.px, -9999), 9999) * 100) / 100;
    if ("pct" in n) return `${Math.round(n.pct * 1e3) / 1e3}%`;
  }
}, Ks = /^(text|search|url|email|tel|password|number)$/, ev = 162.13 / 12.8;
function nv(n, a) {
  const r = typeof n == "object" && /^min\((.*)\)$/.exec(String(n?.expr ?? "").trim());
  if (!r) return;
  const i = ge(r[1], ",").map((o) => ua(o.trim(), { fontSize: a })).filter((o) => o && !o.pct && !o.num).map((o) => o.px);
  return i.length ? Math.min(...i) : void 0;
}
function av(n, a) {
  if (typeof n != "object" || !n?.expr) return !1;
  const r = ua(n.expr, { fontSize: a["font-size"] }), i = (a["margin-left"]?.px ?? NaN) + (a["margin-right"]?.px ?? NaN);
  return !!r && !r.num && r.pct === 100 && Math.abs(r.px + i) < 0.01;
}
function cp(n) {
  const a = n.transform;
  if (a && a !== "none") {
    const i = /^\s*translate(X|Y)?\(([^]*)\)\s*$/.exec(a), o = i && ge(i[2], ",").map((u) => u.trim());
    return !o || o.length > (i[1] ? 1 : 2) ? null : i[1] === "X" ? [o[0], "0"] : i[1] === "Y" ? ["0", o[0]] : [o[0], o[1] ?? "0"];
  }
  const r = n.translate;
  if (r && r !== "none") {
    const i = ge(String(r).trim(), " ").filter(Boolean);
    return i.length > 3 || i[2] !== void 0 && ua(i[2], {})?.px ? null : [i[0], i[1] ?? "0"];
  }
  return [];
}
function Pf(n, a, r, i = !1) {
  const o = n.values, u = cp(o);
  if (u?.length === 0) return;
  const f = o.transform && o.transform !== "none" ? "transform" : "translate", d = { fontSize: o["font-size"] }, p = (b, h) => {
    const S = ua(b, d);
    if (!(!S || S.unitless && S.num))
      return S.pct ? typeof h == "number" ? S.px + S.pct / 100 * h : void 0 : S.px;
  }, v = u ? p(u[0], a.w) : void 0, g = u ? p(u[1], a.h) : void 0;
  if (v === void 0 || g === void 0) {
    const b = !i && u ? u.map((h) => ua(h, d)) : null;
    if (b?.every((h) => h && !(h.unitless && h.num))) {
      a[up] = b.map((h) => [h.px, h.pct ?? 0]);
      return;
    }
    r("unsupported", f, o[f], n.sources[f]);
    return;
  }
  if (i) {
    v && (a.left = v), g && (a.top = g);
    return;
  }
  v && (a.ml = (a.ml ?? 0) + v), g && (a.mt = (a.mt ?? 0) + g);
}
const up = Symbol("perch.shift");
function lv(n, a, r) {
  const i = n.ownerDocument, o = i?.measure?.(n) ?? null;
  if (o) {
    const [[f, d], [p, v]] = r, g = f + d / 100 * o.width, b = p + v / 100 * o.height;
    g && (a.ml = (typeof a.ml == "number" ? a.ml : 0) + g), b && (a.mt = (typeof a.mt == "number" ? a.mt : 0) + b);
  }
  const u = o ? `${o.width}x${o.height}` : "";
  u === n.shiftSeen ? n.shiftTries = 0 : (n.shiftTries ?? 0) < Wm && i?.retries && (n.shiftSeen = u, n.shiftTries = (n.shiftTries ?? 0) + 1, i.retries.push(() => i.afterCommit?.()));
}
function Li(n, a, r = null) {
  const i = n.values, o = {}, u = (D) => n.sources[D], f = (D) => n.sources[D] !== void 0, d = i.display;
  d === "none" ? o.display = "hidden" : d === "flex" || d === "inline-flex" ? o.display = "flex" : (d === "grid" || d === "inline-grid") && (o.display = "flex", o.flex_direction = "col", a("approximated", "display", d, u("display"), "one-column flex column"), i["grid-template-columns"] && i["grid-template-columns"] !== "none" && a("unsupported", "grid-template-columns", i["grid-template-columns"], u("grid-template-columns"))), n.element.hidden && (o.display = "hidden");
  const p = o.display === "flex";
  if (p && o.flex_direction !== "col") {
    const D = { row: "row", column: "col", "row-reverse": "row_reverse", "column-reverse": "col_reverse" }[i["flex-direction"]] ?? "row";
    o.flex_direction = D;
  }
  if (p) {
    (i["flex-wrap"] === "wrap" || i["flex-wrap"] === "wrap-reverse") && (o.flex_wrap = "wrap");
    const D = d === "grid" || d === "inline-grid", Z = { "flex-start": "start", start: "start", "self-start": "start", "flex-end": "end", end: "end", "self-end": "end", center: "center", baseline: "baseline", "first baseline": "baseline" }[i["align-items"]];
    Z && (o.items = Z);
    let J = { "flex-start": "start", start: "start", "flex-end": "end", end: "end", center: "center", "space-between": "between", "space-around": "around", "space-evenly": "evenly" }[i["justify-content"]];
    if (D) {
      const w = { center: "center", end: "end", "flex-end": "end", start: "start", "flex-start": "start" }[i["justify-items"]];
      w && (o.items = w), i["align-items"] === "center" && (J = "center");
    }
    J && (o.justify = J);
    const R = Rn(i["row-gap"]), y = Rn(i["column-gap"]);
    typeof R == "number" && R && (o.gap_y = R), typeof y == "number" && y && !D && (o.gap_x = y);
  }
  i["flex-grow"] && (o.flex_grow = i["flex-grow"]), i["flex-shrink"] !== 1 && (o.flex_shrink = i["flex-shrink"]);
  const v = Rn(i["flex-basis"]);
  v !== void 0 && v !== "auto" && (o.flex_basis = v);
  const g = { "flex-start": "start", start: "start", "flex-end": "end", end: "end", center: "center", baseline: "baseline", stretch: "stretch" }[i["align-self"]];
  g && (o.self = g);
  for (const [D, Z] of [["w", "width"], ["h", "height"], ["min_w", "min-width"], ["min_h", "min-height"], ["max_w", "max-width"], ["max_h", "max-height"]]) {
    const J = i[Z], R = Rn(J);
    if (R === void 0 && Z === "width" && av(J, i)) {
      o.self = "stretch", a("approximated", Z, J.expr, u(Z), "stretched across its parent, inside its margins");
      continue;
    }
    const y = R === void 0 && /^max-/.test(Z) ? nv(J, i["font-size"]) : void 0;
    if (y !== void 0) {
      o[D] = y, a("approximated", Z, J.expr, u(Z), "the fixed bound of min()");
      continue;
    }
    if (R === void 0) {
      typeof J == "object" && J.expr ? a("unsupported", Z, J.expr, u(Z), "no calc() in the engine") : typeof J == "string" && !["auto", "none"].includes(J) && a("unsupported", Z, J, u(Z));
      continue;
    }
    R !== "auto" && (o[D] = R);
  }
  const b = ["top", "right", "bottom", "left"];
  for (const D of b) {
    const Z = D[0];
    for (const [J, R] of [["p", "padding"], ["m", "margin"]]) {
      const y = i[`${R}-${D}`], w = Rn(y);
      if (w === void 0) {
        y?.expr && a("unsupported", `${R}-${D}`, y.expr, u(`${R}-${D}`), "no calc() in the engine");
        continue;
      }
      w !== 0 && (o[`${J}${Z}`] = w);
    }
  }
  const h = i.position;
  if (h === "absolute" || h === "fixed") {
    o.position = "absolute", h === "fixed" && a("approximated", "position", "fixed", u("position"), "absolute in the overlay layer");
    for (const D of b) {
      const Z = Rn(i[D]);
      Z !== void 0 && Z !== "auto" && (o[D] = Z);
    }
    if (h === "fixed" && r && o.w === void 0 && o.right === void 0 && typeof o.left == "number") {
      const D = r.width - o.left - (typeof o.ml == "number" ? o.ml : 0) - (typeof o.mr == "number" ? o.mr : 0);
      o.max_w = typeof o.max_w == "number" ? Math.min(o.max_w, D) : D;
    }
    Pf(n, o, a);
  } else h === "sticky" ? a("unsupported", "position", "sticky", u("position")) : cp(i)?.length !== 0 && (o.position = "relative", Pf(n, o, a, !0));
  i["z-index"] !== "auto" && f("z-index") && a("unsupported", "z-index", i["z-index"], u("z-index"), "paint order is tree order");
  for (const [D, Z] of [["overflow_x", "overflow-x"], ["overflow_y", "overflow-y"]]) {
    const J = i[Z];
    J === "hidden" || J === "clip" ? o[D] = "hidden" : (J === "auto" || J === "scroll") && (o[D] = "scroll");
  }
  (i.visibility === "hidden" || i.visibility === "collapse") && (o.visibility = "invisible");
  const S = i["background-color"];
  S?.unreadable ? a("unsupported", "background-color", S.unreadable, u("background-color")) : S?.rgba && S.rgba[3] > 0 && (o.bg = Ui(S)), i["background-image"] && i["background-image"] !== "none" && a("unsupported", "background-image", i["background-image"], u("background-image"));
  const C = b.map((D) => Rn(i[`border-${D}-width`]) || 0), E = [];
  b.forEach((D, Z) => {
    if (!C[Z]) return;
    o[`border_${D[0]}`] = C[Z];
    const J = i[`border-${D}-style`];
    J !== "solid" && a("approximated", `border-${D}-style`, J, u(`border-${D}-style`), "drawn solid");
    const R = Ui(i[`border-${D}-color`]);
    R && E.push(R);
  }), E.length && (o.border_color = E[0], E.some((D) => D.value !== E[0].value) && a("approximated", "border-color", E.map((D) => D.value).join(" "), u("border-top-color"), "one border colour"));
  const T = (D) => {
    const Z = Rn(i[`border-${D}-radius`]) || 0;
    if (typeof Z != "string") return Z;
    const J = parseFloat(Z) / 100, R = [o.w, o.h].filter((y) => typeof y == "number");
    return Z === "auto" || !(J > 0) ? 0 : R.length ? Math.round(Math.min(J, 0.5) * Math.min(...R) * 100) / 100 : 9999;
  }, L = ["top-left", "top-right", "bottom-right", "bottom-left"].map(T);
  L.every((D) => D === L[0]) ? L[0] && (o.rounded = L[0]) : ["tl", "tr", "br", "bl"].forEach((D, Z) => {
    L[Z] && (o[`rounded_${D}`] = L[Z]);
  }), i.opacity !== 1 && (o.opacity = Math.round(i.opacity * 1e3) / 1e3);
  const N = i["box-shadow"];
  if (N && N !== "none" && ge(N, ",").some((D) => !/^0(px)?\s+0(px)?\s+(0(px)?\s+)?(0(px)?\s+)?(#0000|transparent|rgba?\(0,\s*0,\s*0,\s*0\))/.test(D.trim())) && (o.shadow = "lg", a("approximated", "box-shadow", N, u("box-shadow"), "the engine's large shadow preset")), i.cursor && i.cursor !== "auto" && !n.inherited.has("cursor")) {
    const D = { pointer: "pointer", default: "default", text: "text", move: "move", "not-allowed": "not_allowed", grab: "move", grabbing: "move" }[i.cursor];
    D ? o.cursor = D : a("unsupported", "cursor", i.cursor, u("cursor"));
  }
  return i["text-overflow"] === "ellipsis" && (o.text_ellipsis = !0), i["text-decoration-line"] === "underline" ? o.underline = !0 : i["text-decoration-line"] && i["text-decoration-line"] !== "none" && a("unsupported", "text-decoration-line", i["text-decoration-line"], u("text-decoration-line")), o;
}
const rv = { "tabular-nums": "tnum", "proportional-nums": "pnum", "lining-nums": "lnum", "oldstyle-nums": "onum", "slashed-zero": "zero", "diagonal-fractions": "frac", "stacked-fractions": "afrc", ordinal: "ordn" };
function dp(n) {
  if (!n || n === "normal") return "";
  const a = String(n).trim().split(/\s+/).map((r) => rv[r]);
  return a.every(Boolean) ? a.join(",") : null;
}
function Gi(n, a) {
  const r = n.values, i = r["line-height"];
  return {
    text_color: Ui(r.color),
    text_size: Math.round(r["font-size"] * 1e3) / 1e3,
    font_features: dp(r["font-variant-numeric"]) ?? "",
    font_weight: r["font-weight"],
    line_height: i.factor !== void 0 ? { factor: i.factor } : { px: Math.round(rr(r, a) * 1e3) / 1e3 },
    font_family: Pb(r["font-family"]),
    italic: r["font-style"] === "italic" || r["font-style"] === "oblique",
    whitespace: r["white-space"] === "nowrap" || r["white-space"] === "pre" ? "nowrap" : "normal",
    text_align: { center: "center", right: "right", end: "right" }[r["text-align"]] ?? "left"
  };
}
const tm = (n, a) => n.factor !== void 0 ? n.factor * a : n.px, Dc = (n, a) => JSON.stringify(n) === JSON.stringify(a);
function Yi(n, a, r) {
  const i = {}, o = (d, p) => p.some((v) => !n.inherited.has(v));
  for (const [d, p] of [["text_color", ["color"]], ["text_size", ["font-size"]], ["font_weight", ["font-weight"]], ["font_family", ["font-family"]], ["italic", ["font-style"]], ["whitespace", ["white-space"]], ["text_align", ["text-align"]], ["font_features", ["font-variant-numeric"]]])
    (o(d, p) || !Dc(a[d], r[d])) && (i[d] = a[d]);
  const u = tm(a.line_height, a.text_size), f = r.line_height ? tm(r.line_height, a.text_size) : NaN;
  return (o("line_height", ["line-height"]) || !(Math.abs(u - f) <= 1e-3)) && (i.line_height = a.line_height), i;
}
const iv = (n, a) => ({ ...n, ...a });
function Vi(n, a) {
  const r = {};
  for (const [i, o] of Object.entries(n))
    o && typeof o == "object" && "value" in o ? (r[i] = o.value, o.token && (a[i] = o.token)) : i === "line_height" ? r[i] = o.factor !== void 0 ? Math.round(o.factor * 1e3) / 1e3 : `${o.px}px` : i === "italic" ? o && (r.italic = !0) : r[i] = o;
  return r.italic === !1 && delete r.italic, r;
}
function fp(n, a) {
  const r = {};
  for (const i of /* @__PURE__ */ new Set([...Object.keys(n), ...Object.keys(a)])) {
    const o = n[i], u = a[i];
    Dc(o, u) || (r[i] = u === void 0 ? i in qi ? qi[i] : null : u);
  }
  return r;
}
function em(n, a) {
  const r = n.values;
  for (const [i, o] of Object.entries(n.sources)) {
    if (i.startsWith("--") || Wb.has(i) || o.startsWith("ua:")) continue;
    const u = r[i];
    switch (i) {
      case "letter-spacing":
        u !== "normal" && u?.px !== 0 && a("approximated", i, u?.px !== void 0 ? `${Math.round(u.px * 1e3) / 1e3}px` : u, o, u?.px < 0 ? "the run's box is as wide as with the spacing (the glyphs reach past it; where the element clips, the run is drawn smaller to fit)" : "the run is as wide as with the spacing (room after it), the letters are not spread");
        break;
      case "font-variant-numeric":
        u !== "normal" && dp(u) === null && a("unsupported", i, u, o);
        break;
      case "text-transform":
        u !== "none" && a("approximated", i, u, o, "applied to the text in JS");
        break;
      case "transition-property":
      case "transition-duration": {
        const f = r["transition-duration"];
        i === "transition-property" && f && ge(f, ",").some((d) => parseFloat(d) > 0) && r["transition-property"] !== "none" && a("unsupported", "transition", `${r["transition-property"]} ${f}`, o, "changes are instant (the engine animates only opacity and size)");
        break;
      }
      case "-webkit-line-clamp":
        u !== "none" && a("unsupported", i, u, o, "no line clamp in the engine");
        break;
      case "-webkit-box-orient":
      case "overflow-wrap":
        i === "overflow-wrap" && u !== "normal" && a("approximated", i, u, o, "lines broken by the translator where the box's width is known (`break_anywhere`)");
        break;
      case "outline-style":
      case "outline-width":
      case "outline-color":
        r["outline-style"] !== "none" && i === "outline-style" && a("unsupported", "outline", `${Rn(r["outline-width"])}px ${r["outline-style"]} ${Ui(r["outline-color"])?.value ?? ""}`.trim(), o, "no outline in the engine (no focus ring)");
        break;
      case "transform":
      case "translate":
        break;
      case "rotate":
      case "scale":
      case "animation":
      case "animation-name":
      case "filter":
      case "backdrop-filter":
      case "mask":
      case "-webkit-mask":
      case "clip-path":
      case "content":
      case "list-style":
      case "resize":
      case "appearance":
      case "-webkit-appearance":
      case "vertical-align":
      case "float":
      case "clear":
      case "order":
      case "aspect-ratio":
      case "object-fit":
      case "isolation":
      case "mix-blend-mode":
      case "will-change":
      case "contain":
      case "touch-action":
      case "caret-color":
      case "scroll-behavior":
      case "scrollbar-gutter":
      case "text-wrap":
      case "fill":
      case "stroke":
      case "stroke-width":
      case "grid-template-rows":
      case "grid-auto-flow":
      case "grid-column":
      case "grid-row":
        u && u !== "none" && u !== "auto" && u !== "normal" && u !== "initial" && a("unsupported", i, u, o);
        break;
    }
  }
}
function ov(n, a, r, i) {
  const o = i.cascade.sheet.depends(n), u = n.ownerDocument?.activeElement, f = !!u && u !== n.ownerDocument.body;
  if (o.has || o.focusWithin && f || !i.cascade.pass) {
    const h = am(n, a, r, i), S = nm(n);
    return h.meta = S.meta, S.events.length && (h.extra.events = S.events), h;
  }
  const d = i.cascade.parts ??= /* @__PURE__ */ new Map(), p = `${i.cascade.partKey(n)}|${a ? ir(a.values) : ""}|${r ? ir(r) : ""}`;
  let v = d.get(p);
  v || (d.size > 2e4 && d.clear(), v = am(n, a, r, i), v.computed = { ...v.computed, element: { hidden: !!n.hidden } }, d.set(p, v));
  const g = { ...v.extra };
  g.group && (g.group = Qi(n)), g.group_hover && (g.group_hover = g.group_hover.map((h, S) => {
    let C = n;
    for (let E = 0; E < v.groupsUp[S]; E++) C = C.parentNode;
    return { ...h, group: Qi(C) };
  }));
  const b = nm(n);
  return b.events.length && (g.events = b.events), {
    ...v,
    extra: g,
    meta: b.meta,
    reports: v.reports.length ? v.reports.map(([h, S, C, E, , T]) => [h, S, C, E, mr(n), T]) : v.reports
  };
}
function nm(n) {
  const a = n.props, r = {};
  let i = 0;
  for (const u in a) {
    const f = a[u];
    if (typeof f == "function") {
      i |= Ff[u] ?? 0;
      continue;
    }
    if (hp.has(u) || f === void 0 || f === null || typeof f == "object") continue;
    const d = u.startsWith("aria-") || u.startsWith("data-");
    if (f === !1 && !d) continue;
    const p = u === "htmlFor" ? "for" : u === "tabIndex" ? "tabindex" : u;
    r[p] = typeof f == "boolean" ? d ? String(f) : "" : String(f);
  }
  const o = [];
  if (i) for (let u = 0; u < $f.length; u++) i & 1 << u && o.push($f[u]);
  return !(i & Ff.onClick) && (ic(n) || n.tagName === "summary" && n.parentElement?.tagName === "details") && o.push("click"), { meta: { tag: n.tagName, get classes() {
    return n.classList;
  }, attrs: r }, events: o };
}
function am(n, a, r, i) {
  const o = mr(n), u = {}, f = i.cascade.compute(n, a, /* @__PURE__ */ new Set(), null, u), d = i.cascade.matching(n, "*").filter((N) => N.states.subject.size), p = [];
  for (const [N, D] of sv)
    d.some((Z) => D.some((J) => Z.states.subject.has(J))) && p.push([N, i.cascade.compute(n, a, new Set(D), null, u)]);
  const v = `${ir(f.shared)}|${ir(r)}|${+!!f.element.hidden}|${p.map(([N, D]) => `${N}${ir(D.shared)}`).join(",")}`;
  let g = (i.cascade.styled ??= /* @__PURE__ */ new Map()).get(v);
  g || i.cascade.styled.set(v, g = uv(f, p, r, i));
  const { style: b, tokens: h, shift: S, childText: C } = g, E = g.reports.map(([N, D, Z, J, R]) => [N, D, Z, J, o, R]), T = { ...g.extra }, L = [];
  if (i.cascade.sheet.tracks(n, "hover") && (T.group = Qi(n), T.track_hover = !0), i.cascade.sheet.readsAncestor(n, "hover"))
    for (let N = n.parentNode, D = 1; N?.state; N = N.parentNode, D++) {
      if (!i.cascade.sheet.tracks(N, "hover")) continue;
      const Z = N.state.hover;
      N.state.hover = !0;
      let J;
      const R = i.cascade.pass;
      i.cascade.pass = null;
      try {
        J = i.cascade.compute(n, a);
      } finally {
        N.state.hover = Z, i.cascade.pass = R;
      }
      const y = {}, w = Vi({ ...Li(J, () => {
      }), ...Yi(J, Gi(J, i.measure), r) }, y), x = fp(b, w);
      if (!Object.keys(x).length) continue;
      const k = Object.fromEntries(Object.entries(y).filter(([z]) => z in x));
      (T.group_hover ??= []).push({ group: Qi(N), style: x, ...Object.keys(k).length ? { tokens: k } : {} }), L.push(D);
    }
  if (/tabular/.test(String(f.values["font-variant-numeric"] ?? "")) && (T.tabular = !0), /^(anywhere|break-word)$/.test(String(f.values["overflow-wrap"] ?? "")) && (T.break_anywhere = !0), g.scrolls) {
    const N = Number.parseFloat(f.customs?.["--scrollbar-size"] ?? "");
    N > 0 && (T.scrollbar = N);
  }
  return f.values["pointer-events"] !== "none" && a?.values["pointer-events"] === "none" && (T.blocks_pointer = !0), f.values["pointer-events"] === "none" && (T.pointer_none = !0), { computed: f, style: b, tokens: h, extra: T, reports: E, childText: C, shift: S, groupsUp: L };
}
const sv = [["hover", ["hover"]], ["focus", ["focus", "focus-visible"]], ["active", ["active", "hover"]]], lm = /* @__PURE__ */ new WeakMap();
let cv = 0;
function ir(n) {
  let a = lm.get(n);
  return a === void 0 && lm.set(n, a = ++cv), a;
}
function uv(n, a, r, i) {
  const o = [], u = (h, S, C, E, T) => o.push([h, S, C, E ?? "(user agent)", T]), f = {}, d = Li(n, u, i.viewport);
  em(n, u);
  const p = Gi(n, i.measure), v = Yi(n, p, r), g = Vi({ ...d, ...v }, f), b = {};
  for (const [h, S] of a) {
    const C = {}, E = Vi({ ...Li(S, () => {
    }), ...Yi(S, Gi(S, i.measure), r) }, C);
    h === "focus" && em(S, u);
    const T = fp(g, E);
    if (Object.keys(T).length) {
      b[h] = T;
      const L = Object.fromEntries(Object.entries(C).filter(([N]) => N in T));
      Object.keys(L).length && (b[`${h}_tokens`] = L);
    }
  }
  return { style: g, tokens: f, shift: d[up], childText: iv(r, v), extra: b, scrolls: d.overflow_y === "scroll", reports: o };
}
function dv(n, a, r, i) {
  const o = { before: null, after: null };
  for (const u of ["before", "after"]) {
    if (!i.cascade.matching(n, /* @__PURE__ */ new Set(), u).length) continue;
    const f = i.cascade.compute(n, a, /* @__PURE__ */ new Set(), u), d = String(f.values.content ?? "none").trim();
    if (d === "none" || d === "normal") continue;
    const p = /^(["'])(.*)\1$/.exec(d)?.[2] ?? "", v = (C, E, T, L, N) => i.add(C, E, T, L ?? "(user agent)", `${mr(n)}::${u}`, N), g = {}, b = Li(f, v, i.viewport), S = { kind: "div", style: Vi({ ...b, ...Yi(f, Gi(f, i.measure), r) }, g), tokens: g, children: p ? [{ kind: "text", text: p }] : [] };
    Object.defineProperty(S, nn, { value: f.values.display }), o[u] = S;
  }
  return o;
}
const Qi = (n) => `~g${n.id}`, fv = ["pt", "pr", "pb", "pl", "mt", "mr", "mb", "ml", "border_t", "border_r", "border_b", "border_l", "bg"];
function mv(n) {
  return n.kind === "div" && n[nn] === "inline" && !n.events?.length && !n.meta?.attrs?.["data-testid"] && !fv.some((a) => n.style?.[a]) && n.children?.every((a) => a.kind === "text");
}
function xi(n, a) {
  const r = n[a], i = { ...r, style: { ...r.style } };
  return Object.defineProperty(i, nn, { value: r[nn] }), n[a] = i, i;
}
function pv(n) {
  const a = [];
  for (let r = n.parentElement; r?.parentElement; r = r.parentElement) {
    const i = r.parentElement.children;
    a.push(`${+(i[0] === r)}${+(i[i.length - 1] === r)}`);
  }
  return a.join("");
}
function mp(n, a, r, i, o = 0, u = !0, f = !0, d = 0) {
  const p = i.cascade.sheet.depends(n), v = p.pos ? `${+u}${+f}${p.nth ? `:${d}` : ""}` : "", g = p.ancPos ? pv(n) : "";
  let b = i.cache.get(n);
  const h = b && b.version === n.version && b.parentValues === a?.values && b.inheritedText === r && b.pos === v && b.ancPos === g && (!p.anc || o <= b.at);
  if (h && b.node && b.stamp === n.stamp && !b.volatile && (!b.subAnc || o <= b.subAt)) {
    for (const T of b.log) i.add(...T);
    return b.node;
  }
  if (!h) {
    const T = ov(n, a, r, i);
    b && Dc(b.part.childText, T.childText) && (T.childText = b.part.childText), b = { version: n.version, parentValues: a?.values, inheritedText: r, pos: v, ancPos: g, at: i.now, part: T }, i.cache.set(n, b);
  }
  const S = i.log.length, C = { volatile: !!b.part.shift || p.ancPos, subAnc: p.anc }, E = hv(n, b, i, Math.max(o, n.attrStamp), C);
  return Object.assign(b, { node: E, stamp: n.stamp, subAt: i.now, log: i.log.slice(S), volatile: C.volatile, subAnc: C.subAnc }), E;
}
function hv(n, a, r, i, o) {
  const { computed: u, tokens: f, extra: d, reports: p, childText: v } = a.part;
  for (const x of p) r.add(...x);
  const g = (x, k, z, O, q) => r.add(x, k, z, O, mr(n), q), b = { ...a.part.style };
  a.part.shift && lv(n, b, a.part.shift);
  const h = { kind: "div", id: n.id, style: b, tokens: f, meta: a.part.meta, ...d };
  Object.defineProperty(h, nn, { value: u.values.display }), n.measured && n.ownerDocument?.measureKey && (h.measure = n.ownerDocument.measureKey(n));
  const S = n.tagName;
  if (n.props["data-perch-engine"] != null)
    return h.kind = "engine", h.engine = String(n.props["data-perch-engine"]), h.key = String(n.props["data-perch-key"] ?? ""), h;
  if (S === "svg")
    return h.kind = n.props["data-perch-image"] ? "image" : "svg", h.markup = yv(n), h;
  if (S === "input" || S === "textarea" || S === "select") {
    h.kind = "input", h.input_type = S === "input" ? String(n.props.type ?? "text") : S;
    for (const z of ["placeholder", "checked", "disabled"]) n.props[z] !== void 0 && (h[z] = n.props[z]);
    if (/^(checkbox|radio)$/.test(h.input_type) && (h.checked = n.checked), S !== "select" && (h.value = n.value), b.cursor === void 0 && !n.props.disabled && (S === "textarea" || Ks.test(h.input_type)) && (b.cursor = "text"), n.state.focus && (S === "textarea" || Ks.test(h.input_type)) && !n.props.disabled && !n.props.readOnly && (h.caret = !0), S === "input" && Ks.test(h.input_type) && (h.field_w = ev * u.values["font-size"]), S === "textarea" && b.h === void 0) {
      const z = u.values, O = (V) => V && typeof V == "object" && "px" in V ? V.px : 0, q = (V) => z[`border-${V}-style`] === "none" ? 0 : O(z[`border-${V}-width`]), H = Number(n.props.rows) > 0 ? Math.floor(Number(n.props.rows)) : 2;
      b.h = H * rr(z, r.measure) + O(z["padding-top"]) + O(z["padding-bottom"]) + q("top") + q("bottom");
    }
    const { before: x, after: k } = dv(n, u, v, r);
    return x || k ? h.children = [x, k].filter(Boolean) : h.checked && /^(checkbox|radio)$/.test(h.input_type) && (h.children = [{ kind: "div", style: { w: 12, text_size: 10, font_weight: 700, text_align: "center", line_height: "12px" }, tokens: {}, children: [{ kind: "text", text: "✓" }] }]), h;
  }
  if (S === "img") {
    h.kind = "image", h.src = n.props.src ?? null;
    for (const [x, k] of [["width", "w"], ["height", "h"]]) {
      const z = Number(n.props[x]);
      b[k] === void 0 && n.props[x] != null && Number.isFinite(z) && (b[k] = z);
    }
    return h;
  }
  const C = u.values["text-transform"], E = [];
  let T = !1, L = !1;
  const N = n.childNodes.reduce((x, k) => x + (k instanceof le ? 1 : 0), 0);
  let D = 0;
  const Z = S === "details" && !n.open ? n.children.find((x) => x.tagName === "summary") ?? null : void 0;
  for (const x of n.childNodes) {
    if (Z !== void 0 && x !== Z) continue;
    if (x instanceof Fi) {
      if (x.hidden || x.data === "") continue;
      T = !0;
      const q = E[E.length - 1];
      if (q?.kind === "text")
        q.source = (q.source ?? q.text) + x.data, q.text = im(q.source, C), q.text === q.source && delete q.source;
      else {
        const H = im(x.data, C);
        E.push(H === x.data ? { kind: "text", text: H } : { kind: "text", text: H, source: x.data });
      }
      continue;
    }
    if (!(x instanceof le)) continue;
    const k = mp(x, u, v, r, i, D === 0, D === N - 1, D);
    D++;
    const z = r.cache.get(x);
    o.volatile ||= z.volatile, o.subAnc ||= z.subAnc;
    const O = k[nn];
    O === "inline" || O === "inline-block" || O === "inline-flex" ? T = !0 : O !== "none" && (L = !0), E.push(k);
  }
  if (/(^|\s)inline-flex(\s|$)/.test(String(n.props?.className ?? "")) && b.w === void 0) {
    for (let x = 0; x < E.length; x++)
      if (E[x].style?.flex_grow && E[x].style.min_w === 0 && E[x].style.overflow_x === "hidden") {
        const k = xi(E, x);
        delete k.style.min_w, delete k.style.flex_grow, delete k.style.flex_basis, delete k.style.overflow_x, delete k.style.overflow_y;
      }
  }
  if (!b.display && T && E.some((x) => x.kind !== "text") && E.every((x) => x.kind === "text" || mv(x))) {
    const x = E.map((k) => k.kind === "text" ? k.text : k.children.map((z) => z.text).join("")).join("");
    g("approximated", "display", "inline text elements in a line of text", "(inline formatting)", "their text joined to the line, in its font"), E.splice(0, E.length, { kind: "text", text: x });
  }
  const J = E.some((x) => x.kind !== "text");
  let R = E.length === 1 && E[0].kind !== "text" && /^inline-(block|flex)$/.test(E[0][nn]) ? E[0] : null;
  if (!b.display && R) {
    R = xi(E, 0);
    const x = r.cache.get(n.childNodes.find((z) => z.id === R.id))?.part.computed, k = x ? or(u.values, r.measure) - rm(x.values, r.measure, R) : 0;
    b.display = "flex", b.flex_direction = "col", b.items = "start", k > 0 && (R.style.mt = Math.round(((R.style.mt ?? 0) + k) * 100) / 100), g("approximated", "display", `${u.values.display} holding one ${R[nn]} box`, "(inline formatting)", "a column, the box lowered to the line's baseline");
  } else if (!b.display && E.length === 1 && (E[0].kind === "svg" || E[0].kind === "image") && E[0][nn] === "inline" && typeof E[0].style.h == "number") {
    const x = xi(E, 0), k = or(u.values, r.measure), z = rr(u.values, r.measure) - k, O = (q) => Math.round(q * 100) / 100;
    b.display = "flex", b.flex_direction = "col", b.items = "start", k > x.style.h && (x.style.mt = O((x.style.mt ?? 0) + k - x.style.h)), z > 0 && (x.style.mb = O((x.style.mb ?? 0) + z)), g("approximated", "display", `${u.values.display} holding one inline image`, "(inline formatting)", "a column, the image on the line's baseline");
  } else if (!b.display && T && J) {
    if (b.display = "flex", b.flex_direction = L ? "col" : "row", !L) b.items = "baseline";
    else {
      const x = (k) => E[k] && (E[k].kind === "text" || !/^(block|flex|grid|table|list-item)$/.test(E[k][nn] ?? "block"));
      for (let k = 0; k < E.length; k++) {
        if (E[k].kind === "text" || !/^inline-(block|flex)$/.test(E[k][nn])) continue;
        const z = xi(E, k);
        if (z.style.self ??= "start", x(k - 1) || x(k + 1)) continue;
        const O = r.cache.get(n.childNodes.find((H) => H.id === z.id))?.part.computed, q = O ? or(u.values, r.measure) - rm(O.values, r.measure, z) : 0;
        q > 0 && (z.style.mt = Math.round(((z.style.mt ?? 0) + q) * 100) / 100);
      }
    }
    g("approximated", "display", `${u.values.display} with inline content`, "(inline formatting)", L ? "a column of its children" : "a row on the text baseline");
  }
  const y = u.values["letter-spacing"]?.px, w = u.values["overflow-x"] !== "visible";
  if (y)
    for (let x = 0; x < E.length; x++) {
      const k = E[x];
      if (k.kind !== "text") continue;
      const z = Math.round(y * [...k.text].length * 1e3) / 1e3;
      if (y > 0 || !w) {
        E[x] = { kind: "div", style: { pr: z }, tokens: {}, children: [k] };
        continue;
      }
      const O = u.values["font-size"], q = Math.max(0.8, 1 + y / (0.55 * O)), H = Math.round(rr(u.values, r.measure) * 1e3) / 1e3;
      E[x] = { kind: "div", style: { text_size: Math.round(O * q * 1e3) / 1e3, line_height: `${H}px` }, tokens: {}, children: [k] };
    }
  return h.children = E, h;
}
function gv(n, a) {
  if (!a) return null;
  let i = (a.self ? n : a.closest ? Zm(n, a.closest) : a.find ? ur(n, a.find)[0] : null)?.getAttribute(a.attr) ?? null;
  return i && a.strip && i.startsWith(a.strip) && (i = i.slice(a.strip.length)), i;
}
function bv(n, a, r) {
  const i = a.map((f) => [f, $i(f.selector)]), o = /* @__PURE__ */ new Map(), u = (f) => {
    for (const d of f.children) {
      const p = r.get(d.id);
      if (p)
        for (const [v, g] of i) {
          const b = v.textRange ? "range_name" : "name";
          if (v.textRange && p[b] != null || !g.some((E) => nc(d, E))) continue;
          const h = gv(d, v.key), S = h == null ? o.get(v.name) ?? 0 : 0;
          h == null && o.set(v.name, S + 1);
          const C = h != null ? `${v.name}:${h}` : S ? `${v.name}@${S}` : v.name;
          p[b] == null ? p[b] = C : (p.also ??= []).push(C);
        }
      u(d);
    }
  };
  u(n.documentElement);
}
const Ki = 0.9521, pp = 0.2256, or = (n, a) => (rr(n, a) - (Ki + pp) * n["font-size"]) / 2 + Ki * n["font-size"];
function rm(n, a, r) {
  const i = (p) => p && typeof p == "object" && "px" in p ? p.px : 0, o = n["border-top-style"] === "none" ? 0 : i(n["border-top-width"]), u = r?.children ?? [], f = u.length === 1 && (u[0].kind === "svg" || u[0].kind === "image") && typeof u[0].style.h == "number" ? u[0] : null, d = f ? Math.max(or(n, a), (f.style.mt ?? 0) + f.style.h) : or(n, a);
  return i(n["padding-top"]) + o + d;
}
const im = (n, a) => a === "uppercase" ? n.toUpperCase() : a === "lowercase" ? n.toLowerCase() : a === "capitalize" ? n.replace(/\b\p{L}/gu, (r) => r.toUpperCase()) : n, hp = /* @__PURE__ */ new Set(["children", "style", "className", "key", "ref", "dangerouslySetInnerHTML"]), vv = (n) => n === "className" ? "class" : /^(viewBox|preserveAspectRatio|gradientUnits|gradientTransform|patternUnits|xmlns)$/.test(n) ? n : n.replace(/[A-Z]/g, (a) => `-${a.toLowerCase()}`), om = (n) => String(n).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
function yv(n) {
  if (n.props["data-perch-markup"]) return String(n.props["data-perch-markup"]);
  const a = (r) => {
    const i = [];
    for (const [u, f] of Object.entries(r.props))
      hp.has(u) || typeof f == "function" || f === void 0 || f === null || f === !1 || typeof f == "object" || u.startsWith("data-") || u.startsWith("aria-") || u === "focusable" || u === "role" || u === "title" || i.push(`${vv(u)}="${om(f === !0 ? "" : f)}"`);
    r.tagName === "svg" && !r.props.xmlns && i.unshift('xmlns="http://www.w3.org/2000/svg"');
    const o = r.childNodes.map((u) => u instanceof Fi ? om(u.data) : a(u)).join("");
    return `<${r.tagName}${i.length ? ` ${i.join(" ")}` : ""}>${o}</${r.tagName}>`;
  };
  return a(n);
}
function xv(n) {
  const a = n.theme?.() ?? {}, r = {};
  for (const i of np) a[i] && (r[i] = a[i]);
  return r;
}
const wv = { font_features: "" }, sm = /* @__PURE__ */ new WeakMap();
function _v(n, a, r, i) {
  const o = sm.get(n);
  if (o?.look === a) return o.cascade;
  const u = new Vb(n, { theme: r, viewport: i });
  return sm.set(n, { look: a, cascade: u }), u;
}
function kv(n, a, r, i = {}, o = null) {
  const u = xv(a), f = a.viewport?.() ?? { width: 1e3, height: 800 }, d = JSON.stringify([u, f]);
  (i.look !== d || i.sheet !== r) && Object.assign(i, { look: d, sheet: r, cache: /* @__PURE__ */ new WeakMap(), cascade: _v(r, d, u, f), top: null });
  const { cascade: p, cache: v } = i, g = new tv(), b = [], S = { cascade: p, cache: v, viewport: f, findings: g, log: b, add: (...T) => {
    b.push(T), g.add(...T);
  }, now: lc(), measure: a.lineHeight ? (T) => a.lineHeight(T) : null };
  i.top ??= p.compute(n.body, p.compute(n.documentElement, null));
  const C = n.body.children;
  p.pass = {};
  let E;
  try {
    E = C.map((T, L) => mp(T, i.top, wv, S, 0, L === 0, L === C.length - 1, L));
  } finally {
    p.pass = null;
  }
  if (o?.length) {
    const T = /* @__PURE__ */ new Map(), L = (N) => {
      N.id && (T.set(N.id, N), delete N.name, delete N.range_name, delete N.also);
      for (const D of N.children ?? []) L(D);
    };
    E.forEach(L), bv(n, o, T);
  }
  return { schema: Zb, root: E[0] ?? null, overlays: E.slice(1), document_events: gp(n), unsupported: S.findings.list() };
}
function gp(n) {
  const a = /* @__PURE__ */ new Set();
  for (const r of [n, n.defaultView])
    for (const { type: i } of r?.listeners ?? []) If[i] && a.add(If[i]);
  return [...a].sort();
}
const cl = { layers: ["properties", "theme", "base", "utilities"], properties: { "--tw-translate-x": { inherits: !1, initial: "0" }, "--tw-translate-y": { inherits: !1, initial: "0" }, "--tw-translate-z": { inherits: !1, initial: "0" }, "--tw-rotate-x": { inherits: !1, initial: null }, "--tw-rotate-y": { inherits: !1, initial: null }, "--tw-rotate-z": { inherits: !1, initial: null }, "--tw-skew-x": { inherits: !1, initial: null }, "--tw-skew-y": { inherits: !1, initial: null }, "--tw-space-y-reverse": { inherits: !1, initial: "0" }, "--tw-border-style": { inherits: !1, initial: "solid" }, "--tw-leading": { inherits: !1, initial: null }, "--tw-font-weight": { inherits: !1, initial: null }, "--tw-tracking": { inherits: !1, initial: null }, "--tw-ordinal": { inherits: !1, initial: null }, "--tw-slashed-zero": { inherits: !1, initial: null }, "--tw-numeric-figure": { inherits: !1, initial: null }, "--tw-numeric-spacing": { inherits: !1, initial: null }, "--tw-numeric-fraction": { inherits: !1, initial: null }, "--tw-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-shadow-color": { inherits: !1, initial: null }, "--tw-shadow-alpha": { inherits: !1, initial: "100%" }, "--tw-inset-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-inset-shadow-color": { inherits: !1, initial: null }, "--tw-inset-shadow-alpha": { inherits: !1, initial: "100%" }, "--tw-ring-color": { inherits: !1, initial: null }, "--tw-ring-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-inset-ring-color": { inherits: !1, initial: null }, "--tw-inset-ring-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-ring-inset": { inherits: !1, initial: null }, "--tw-ring-offset-width": { inherits: !1, initial: "0" }, "--tw-ring-offset-color": { inherits: !1, initial: "#fff" }, "--tw-ring-offset-shadow": { inherits: !1, initial: "0 0 #0000" }, "--tw-outline-style": { inherits: !1, initial: "solid" }, "--tw-blur": { inherits: !1, initial: null }, "--tw-brightness": { inherits: !1, initial: null }, "--tw-contrast": { inherits: !1, initial: null }, "--tw-grayscale": { inherits: !1, initial: null }, "--tw-hue-rotate": { inherits: !1, initial: null }, "--tw-invert": { inherits: !1, initial: null }, "--tw-opacity": { inherits: !1, initial: null }, "--tw-saturate": { inherits: !1, initial: null }, "--tw-sepia": { inherits: !1, initial: null }, "--tw-drop-shadow": { inherits: !1, initial: null }, "--tw-drop-shadow-color": { inherits: !1, initial: null }, "--tw-drop-shadow-alpha": { inherits: !1, initial: "100%" }, "--tw-drop-shadow-size": { inherits: !1, initial: null }, "--tw-backdrop-blur": { inherits: !1, initial: null }, "--tw-backdrop-brightness": { inherits: !1, initial: null }, "--tw-backdrop-contrast": { inherits: !1, initial: null }, "--tw-backdrop-grayscale": { inherits: !1, initial: null }, "--tw-backdrop-hue-rotate": { inherits: !1, initial: null }, "--tw-backdrop-invert": { inherits: !1, initial: null }, "--tw-backdrop-opacity": { inherits: !1, initial: null }, "--tw-backdrop-saturate": { inherits: !1, initial: null }, "--tw-backdrop-sepia": { inherits: !1, initial: null }, "--tw-duration": { inherits: !1, initial: null }, "--tw-ease": { inherits: !1, initial: null }, "--tw-content": { inherits: !1, initial: '""' } }, rules: [[":root, :host", null, 2, [["--spacing", ".25rem"], ["--text-xs", ".75rem"], ["--text-xs--line-height", "calc(1 / .75)"], ["--text-sm", ".875rem"], ["--text-sm--line-height", "calc(1.25 / .875)"], ["--font-weight-normal", "400"], ["--font-weight-medium", "500"], ["--font-weight-semibold", "600"], ["--font-weight-bold", "700"], ["--tracking-normal", "0em"], ["--tracking-wide", ".025em"], ["--leading-tight", "1.25"], ["--leading-relaxed", "1.625"], ["--ease-out", "cubic-bezier(0, 0, .2, 1)"], ["--animate-pulse", "pulse 2s cubic-bezier(.4, 0, .6, 1) infinite"], ["--blur-xl", "24px"], ["--default-transition-duration", ".15s"], ["--default-transition-timing-function", "cubic-bezier(.4, 0, .2, 1)"], ["--animate-toast-in", "toast-in .2s cubic-bezier(.22, 1, .36, 1)"], ["--animate-host-pulse", "host-connecting-pulse 1.4s ease-in-out infinite"], ["--animate-drop-zone", "drop-zone-in .14s ease-out, drop-zone-pulse 1.2s ease-in-out .14s infinite"]]], ["::selection", null, 3, [["background", "var(--accent)"], ["color", "var(--panel-bg)"]]], [":where(input, textarea)::placeholder", null, 3, [["color", "var(--subtext-0)"], ["opacity", "1"]]], [":where(button, input, select, textarea)", null, 3, [["border", "0"]]], [':where(button, a[href], select, summary, [role="button"], [role="menuitem"]):focus-visible', null, 3, [["outline", "2px solid var(--accent)"], ["outline-offset", "-2px"]]], ["::-webkit-scrollbar", null, 3, [["width", "var(--scrollbar-size)"], ["height", "var(--scrollbar-size)"]]], ["::-webkit-scrollbar-track", null, 3, [["background", "none"]]], ["::-webkit-scrollbar-corner", null, 3, [["background", "none"]]], ["::-webkit-scrollbar-thumb", null, 3, [["background", "var(--text)"]]], ["::-webkit-scrollbar-thumb", null, 3, [["background", "color-mix(in srgb, var(--text) 20%, transparent)"]]], ["::-webkit-scrollbar-thumb", null, 3, [["border-radius", "var(--scrollbar-size)"]]], ["::-webkit-scrollbar-thumb:hover", null, 3, [["background", "var(--text)"]]], ["::-webkit-scrollbar-thumb:hover", null, 3, [["background", "color-mix(in srgb, var(--text) 40%, transparent)"]]], [".xterm .xterm-scrollable-element > .xterm-scrollbar > .xterm-slider", null, 3, [["border-radius", "var(--scrollbar-size)"]]], [".\\@container, .\\[container-type\\:inline-size\\]", null, 4, [["container-type", "inline-size"]]], [".pointer-events-auto", null, 4, [["pointer-events", "auto"]]], [".pointer-events-none", null, 4, [["pointer-events", "none"]]], [".collapse", null, 4, [["visibility", "collapse"]]], [".invisible", null, 4, [["visibility", "hidden"]]], [".visible", null, 4, [["visibility", "visible"]]], [".sr-only", null, 4, [["clip-path", "inset(50%)"], ["white-space", "nowrap"], ["border-width", "0"], ["width", "1px"], ["height", "1px"], ["margin", "-1px"], ["padding", "0"], ["position", "absolute"], ["overflow", "hidden"]]], [".absolute", null, 4, [["position", "absolute"]]], [".fixed", null, 4, [["position", "fixed"]]], [".relative", null, 4, [["position", "relative"]]], [".static", null, 4, [["position", "static"]]], [".sticky", null, 4, [["position", "sticky"]]], [".inset-0", null, 4, [["inset", "0"]]], [".inset-x-0", null, 4, [["inset-inline", "0"]]], [".inset-x-2", null, 4, [["inset-inline", "calc(var(--spacing) * 2)"]]], [".-top-1", null, 4, [["top", "calc(var(--spacing) * -1)"]]], [".-top-1\\.5", null, 4, [["top", "calc(var(--spacing) * -1.5)"]]], [".top-0", null, 4, [["top", "0"]]], [".top-1", null, 4, [["top", "var(--spacing)"]]], [".top-1\\.5", null, 4, [["top", "calc(var(--spacing) * 1.5)"]]], [".top-1\\/2", null, 4, [["top", "50%"]]], [".top-2", null, 4, [["top", "calc(var(--spacing) * 2)"]]], [".top-4", null, 4, [["top", "calc(var(--spacing) * 4)"]]], [".top-\\[0\\.1rem\\]", null, 4, [["top", ".1rem"]]], [".top-\\[7px\\]", null, 4, [["top", "7px"]]], [".top-\\[max\\(0\\.75rem\\,env\\(safe-area-inset-top\\)\\)\\]", null, 4, [["top", "max(.75rem, env(safe-area-inset-top))"]]], [".top-full", null, 4, [["top", "100%"]]], [".top-px", null, 4, [["top", "1px"]]], [".-right-1", null, 4, [["right", "calc(var(--spacing) * -1)"]]], [".-right-1\\.5", null, 4, [["right", "calc(var(--spacing) * -1.5)"]]], [".right-0", null, 4, [["right", "0"]]], [".right-1", null, 4, [["right", "var(--spacing)"]]], [".right-3", null, 4, [["right", "calc(var(--spacing) * 3)"]]], [".right-4", null, 4, [["right", "calc(var(--spacing) * 4)"]]], [".right-\\[0\\.8rem\\]", null, 4, [["right", ".8rem"]]], [".right-\\[0\\.25rem\\]", null, 4, [["right", ".25rem"]]], [".right-\\[1\\.6rem\\]", null, 4, [["right", "1.6rem"]]], [".right-\\[3px\\]", null, 4, [["right", "3px"]]], [".right-\\[max\\(0\\.75rem\\,env\\(safe-area-inset-right\\)\\)\\]", null, 4, [["right", "max(.75rem, env(safe-area-inset-right))"]]], [".right-full", null, 4, [["right", "100%"]]], [".-bottom-\\[4px\\]", null, 4, [["bottom", "-4px"]]], [".bottom-0", null, 4, [["bottom", "0"]]], [".bottom-2", null, 4, [["bottom", "calc(var(--spacing) * 2)"]]], [".bottom-3", null, 4, [["bottom", "calc(var(--spacing) * 3)"]]], [".bottom-\\[0\\.8rem\\]", null, 4, [["bottom", ".8rem"]]], [".bottom-full", null, 4, [["bottom", "100%"]]], [".-left-8", null, 4, [["left", "calc(var(--spacing) * -8)"]]], [".-left-\\[2px\\]", null, 4, [["left", "-2px"]]], [".-left-\\[3px\\]", null, 4, [["left", "-3px"]]], [".left-0", null, 4, [["left", "0"]]], [".left-2", null, 4, [["left", "calc(var(--spacing) * 2)"]]], [".left-\\[0\\.1rem\\]", null, 4, [["left", ".1rem"]]], [".left-\\[3px\\]", null, 4, [["left", "3px"]]], [".left-\\[max\\(0\\.75rem\\,env\\(safe-area-inset-left\\)\\)\\]", null, 4, [["left", "max(.75rem, env(safe-area-inset-left))"]]], [".left-full", null, 4, [["left", "100%"]]], [".left-px", null, 4, [["left", "1px"]]], [".isolate", null, 4, [["isolation", "isolate"]]], [".z-4", null, 4, [["z-index", "4"]]], [".z-5", null, 4, [["z-index", "5"]]], [".z-10", null, 4, [["z-index", "10"]]], [".z-20", null, 4, [["z-index", "20"]]], [".z-30", null, 4, [["z-index", "30"]]], [".z-40", null, 4, [["z-index", "40"]]], [".z-50", null, 4, [["z-index", "50"]]], [".z-\\[2\\]", null, 4, [["z-index", "2"]]], [".z-\\[3\\]", null, 4, [["z-index", "3"]]], [".z-\\[5\\]", null, 4, [["z-index", "5"]]], [".z-\\[1000\\]", null, 4, [["z-index", "1000"]]], [".z-\\[2000\\]", null, 4, [["z-index", "2000"]]], [".z-\\[2100\\]", null, 4, [["z-index", "2100"]]], [".z-\\[2200\\]", null, 4, [["z-index", "2200"]]], [".z-\\[3000\\]", null, 4, [["z-index", "3000"]]], [".z-\\[3100\\]", null, 4, [["z-index", "3100"]]], [".z-\\[4000\\]", null, 4, [["z-index", "4000"]]], [".z-\\[9998\\]", null, 4, [["z-index", "9998"]]], [".z-\\[9999\\]", null, 4, [["z-index", "9999"]]], [".z-\\[10000\\]", null, 4, [["z-index", "10000"]]], [".z-auto", null, 4, [["z-index", "auto"]]], [".order-last", null, 4, [["order", "9999"]]], [".col-\\[1\\/-1\\]", null, 4, [["grid-column", "1 / -1"]]], [".container", null, 4, [["width", "100%"]]], [".container", ["(min-width: 40rem)"], 4, [["max-width", "40rem"]]], [".container", ["(min-width: 48rem)"], 4, [["max-width", "48rem"]]], [".container", ["(min-width: 64rem)"], 4, [["max-width", "64rem"]]], [".container", ["(min-width: 80rem)"], 4, [["max-width", "80rem"]]], [".container", ["(min-width: 96rem)"], 4, [["max-width", "96rem"]]], [".m-0", null, 4, [["margin", "0"]]], [".m-2", null, 4, [["margin", "calc(var(--spacing) * 2)"]]], [".m-auto", null, 4, [["margin", "auto"]]], [".mx-0", null, 4, [["margin-inline", "0"]]], [".mx-0\\.5", null, 4, [["margin-inline", "calc(var(--spacing) * .5)"]]], [".mx-2", null, 4, [["margin-inline", "calc(var(--spacing) * 2)"]]], [".mx-3", null, 4, [["margin-inline", "calc(var(--spacing) * 3)"]]], [".mx-4", null, 4, [["margin-inline", "calc(var(--spacing) * 4)"]]], [".mx-\\[0\\.3rem\\]", null, 4, [["margin-inline", ".3rem"]]], [".mx-\\[0\\.7rem\\]", null, 4, [["margin-inline", ".7rem"]]], [".mx-\\[0\\.65rem\\]", null, 4, [["margin-inline", ".65rem"]]], [".mx-\\[3px\\]", null, 4, [["margin-inline", "3px"]]], [".mx-\\[11px\\]", null, 4, [["margin-inline", "11px"]]], [".mx-auto", null, 4, [["margin-inline", "auto"]]], [".my-0\\.5", null, 4, [["margin-block", "calc(var(--spacing) * .5)"]]], [".my-1", null, 4, [["margin-block", "var(--spacing)"]]], [".my-2", null, 4, [["margin-block", "calc(var(--spacing) * 2)"]]], [".my-\\[0\\.2rem\\]", null, 4, [["margin-block", ".2rem"]]], [".my-\\[0\\.3rem\\]", null, 4, [["margin-block", ".3rem"]]], [".my-\\[0\\.6rem\\]", null, 4, [["margin-block", ".6rem"]]], [".my-\\[0\\.28rem\\]", null, 4, [["margin-block", ".28rem"]]], [".my-\\[0\\.45rem\\]", null, 4, [["margin-block", ".45rem"]]], [".my-\\[0\\.55rem\\]", null, 4, [["margin-block", ".55rem"]]], [".my-\\[3px\\]", null, 4, [["margin-block", "3px"]]], [".-mt-\\[2px\\]", null, 4, [["margin-top", "-2px"]]], [".mt-0", null, 4, [["margin-top", "0"]]], [".mt-0\\.5", null, 4, [["margin-top", "calc(var(--spacing) * .5)"]]], [".mt-1", null, 4, [["margin-top", "var(--spacing)"]]], [".mt-1\\.5", null, 4, [["margin-top", "calc(var(--spacing) * 1.5)"]]], [".mt-2", null, 4, [["margin-top", "calc(var(--spacing) * 2)"]]], [".mt-3", null, 4, [["margin-top", "calc(var(--spacing) * 3)"]]], [".mt-4", null, 4, [["margin-top", "calc(var(--spacing) * 4)"]]], [".mt-\\[0\\.1rem\\]", null, 4, [["margin-top", ".1rem"]]], [".mt-\\[0\\.2rem\\]", null, 4, [["margin-top", ".2rem"]]], [".mt-\\[0\\.3rem\\]", null, 4, [["margin-top", ".3rem"]]], [".mt-\\[0\\.4rem\\]", null, 4, [["margin-top", ".4rem"]]], [".mt-\\[0\\.5rem\\]", null, 4, [["margin-top", ".5rem"]]], [".mt-\\[0\\.15rem\\]", null, 4, [["margin-top", ".15rem"]]], [".mt-\\[0\\.35rem\\]", null, 4, [["margin-top", ".35rem"]]], [".-mr-1", null, 4, [["margin-right", "calc(var(--spacing) * -1)"]]], [".mr-1", null, 4, [["margin-right", "var(--spacing)"]]], [".mr-1\\.5", null, 4, [["margin-right", "calc(var(--spacing) * 1.5)"]]], [".mr-\\[0\\.3rem\\]", null, 4, [["margin-right", ".3rem"]]], [".mr-\\[0\\.7rem\\]", null, 4, [["margin-right", ".7rem"]]], [".mr-auto", null, 4, [["margin-right", "auto"]]], [".mb-0", null, 4, [["margin-bottom", "0"]]], [".mb-0\\.5", null, 4, [["margin-bottom", "calc(var(--spacing) * .5)"]]], [".mb-1", null, 4, [["margin-bottom", "var(--spacing)"]]], [".mb-2", null, 4, [["margin-bottom", "calc(var(--spacing) * 2)"]]], [".mb-3", null, 4, [["margin-bottom", "calc(var(--spacing) * 3)"]]], [".mb-4", null, 4, [["margin-bottom", "calc(var(--spacing) * 4)"]]], [".mb-8", null, 4, [["margin-bottom", "calc(var(--spacing) * 8)"]]], [".mb-\\[0\\.2rem\\]", null, 4, [["margin-bottom", ".2rem"]]], [".mb-\\[0\\.3rem\\]", null, 4, [["margin-bottom", ".3rem"]]], [".mb-\\[0\\.4rem\\]", null, 4, [["margin-bottom", ".4rem"]]], [".mb-\\[0\\.6rem\\]", null, 4, [["margin-bottom", ".6rem"]]], [".mb-\\[0\\.7rem\\]", null, 4, [["margin-bottom", ".7rem"]]], [".mb-\\[0\\.9rem\\]", null, 4, [["margin-bottom", ".9rem"]]], [".mb-\\[0\\.15rem\\]", null, 4, [["margin-bottom", ".15rem"]]], [".mb-\\[0\\.35rem\\]", null, 4, [["margin-bottom", ".35rem"]]], [".mb-\\[0\\.45rem\\]", null, 4, [["margin-bottom", ".45rem"]]], [".mb-\\[0\\.55rem\\]", null, 4, [["margin-bottom", ".55rem"]]], [".mb-\\[1\\.1rem\\]", null, 4, [["margin-bottom", "1.1rem"]]], [".-ml-0\\.5", null, 4, [["margin-left", "calc(var(--spacing) * -.5)"]]], [".-ml-1", null, 4, [["margin-left", "calc(var(--spacing) * -1)"]]], [".-ml-2", null, 4, [["margin-left", "calc(var(--spacing) * -2)"]]], [".ml-1", null, 4, [["margin-left", "var(--spacing)"]]], [".ml-2", null, 4, [["margin-left", "calc(var(--spacing) * 2)"]]], [".ml-\\[0\\.3rem\\]", null, 4, [["margin-left", ".3rem"]]], [".ml-\\[0\\.4rem\\]", null, 4, [["margin-left", ".4rem"]]], [".ml-\\[0\\.5rem\\]", null, 4, [["margin-left", ".5rem"]]], [".ml-\\[0\\.9rem\\]", null, 4, [["margin-left", ".9rem"]]], [".ml-\\[0\\.35rem\\]", null, 4, [["margin-left", ".35rem"]]], [".ml-\\[0\\.55rem\\]", null, 4, [["margin-left", ".55rem"]]], [".ml-\\[1\\.15rem\\]", null, 4, [["margin-left", "1.15rem"]]], [".ml-\\[1\\.45rem\\]", null, 4, [["margin-left", "1.45rem"]]], [".ml-\\[2\\.025rem\\]", null, 4, [["margin-left", "2.025rem"]]], [".ml-\\[2\\.375rem\\]", null, 4, [["margin-left", "2.375rem"]]], [".ml-\\[6\\.1rem\\]", null, 4, [["margin-left", "6.1rem"]]], [".ml-auto", null, 4, [["margin-left", "auto"]]], [".box-border", null, 4, [["box-sizing", "border-box"]]], [".\\!hidden", null, 4, [["display", "none", 1]]], [".\\[display\\:-webkit-box\\]", null, 4, [["display", "-webkit-box"]]], [".\\[display\\:var\\(--pane-grip\\,flex\\)\\]", null, 4, [["display", "var(--pane-grip, flex)"]]], [".block", null, 4, [["display", "block"]]], [".contents", null, 4, [["display", "contents"]]], [".flex", null, 4, [["display", "flex"]]], [".grid", null, 4, [["display", "grid"]]], [".hidden", null, 4, [["display", "none"]]], [".inline", null, 4, [["display", "inline"]]], [".inline-block", null, 4, [["display", "inline-block"]]], [".inline-flex", null, 4, [["display", "inline-flex"]]], [".table", null, 4, [["display", "table"]]], [".size-1", null, 4, [["width", "var(--spacing)"], ["height", "var(--spacing)"]]], [".size-1\\.5", null, 4, [["width", "calc(var(--spacing) * 1.5)"], ["height", "calc(var(--spacing) * 1.5)"]]], [".size-2", null, 4, [["width", "calc(var(--spacing) * 2)"], ["height", "calc(var(--spacing) * 2)"]]], [".size-3", null, 4, [["width", "calc(var(--spacing) * 3)"], ["height", "calc(var(--spacing) * 3)"]]], [".size-5", null, 4, [["width", "calc(var(--spacing) * 5)"], ["height", "calc(var(--spacing) * 5)"]]], [".size-6", null, 4, [["width", "calc(var(--spacing) * 6)"], ["height", "calc(var(--spacing) * 6)"]]], [".size-7", null, 4, [["width", "calc(var(--spacing) * 7)"], ["height", "calc(var(--spacing) * 7)"]]], [".size-8", null, 4, [["width", "calc(var(--spacing) * 8)"], ["height", "calc(var(--spacing) * 8)"]]], [".size-11", null, 4, [["width", "calc(var(--spacing) * 11)"], ["height", "calc(var(--spacing) * 11)"]]], [".size-14", null, 4, [["width", "calc(var(--spacing) * 14)"], ["height", "calc(var(--spacing) * 14)"]]], [".size-\\[0\\.6rem\\]", null, 4, [["width", ".6rem"], ["height", ".6rem"]]], [".size-\\[1\\.2rem\\]", null, 4, [["width", "1.2rem"], ["height", "1.2rem"]]], [".size-\\[5px\\]", null, 4, [["width", "5px"], ["height", "5px"]]], [".size-\\[14px\\]", null, 4, [["width", "14px"], ["height", "14px"]]], [".size-\\[calc\\(14px\\*var\\(--zoom\\,1\\)\\)\\]", null, 4, [["width", "calc(14px * var(--zoom, 1))"], ["height", "calc(14px * var(--zoom, 1))"]]], [".size-full", null, 4, [["width", "100%"], ["height", "100%"]]], [".h-1", null, 4, [["height", "var(--spacing)"]]], [".h-1\\.5", null, 4, [["height", "calc(var(--spacing) * 1.5)"]]], [".h-2", null, 4, [["height", "calc(var(--spacing) * 2)"]]], [".h-3", null, 4, [["height", "calc(var(--spacing) * 3)"]]], [".h-4", null, 4, [["height", "calc(var(--spacing) * 4)"]]], [".h-5", null, 4, [["height", "calc(var(--spacing) * 5)"]]], [".h-6", null, 4, [["height", "calc(var(--spacing) * 6)"]]], [".h-7", null, 4, [["height", "calc(var(--spacing) * 7)"]]], [".h-8", null, 4, [["height", "calc(var(--spacing) * 8)"]]], [".h-9", null, 4, [["height", "calc(var(--spacing) * 9)"]]], [".h-11", null, 4, [["height", "calc(var(--spacing) * 11)"]]], [".h-12", null, 4, [["height", "calc(var(--spacing) * 12)"]]], [".h-44", null, 4, [["height", "calc(var(--spacing) * 44)"]]], [".h-\\[1\\.1rem\\]", null, 4, [["height", "1.1rem"]]], [".h-\\[1\\.3rem\\]", null, 4, [["height", "1.3rem"]]], [".h-\\[1\\.4rem\\]", null, 4, [["height", "1.4rem"]]], [".h-\\[1\\.25rem\\]", null, 4, [["height", "1.25rem"]]], [".h-\\[2px\\]", null, 4, [["height", "2px"]]], [".h-\\[5px\\]", null, 4, [["height", "5px"]]], [".h-\\[14px\\]", null, 4, [["height", "14px"]]], [".h-\\[18px\\]", null, 4, [["height", "18px"]]], [".h-\\[43px\\]", null, 4, [["height", "43px"]]], [".h-\\[calc\\(100\\%-max\\(0\\.5rem\\,env\\(safe-area-inset-top\\)\\)\\)\\]", null, 4, [["height", "calc(100% - max(.5rem, env(safe-area-inset-top)))"]]], [".h-full", null, 4, [["height", "100%"]]], [".h-px", null, 4, [["height", "1px"]]], [".max-h-40", null, 4, [["max-height", "calc(var(--spacing) * 40)"]]], [".max-h-48", null, 4, [["max-height", "calc(var(--spacing) * 48)"]]], [".max-h-56", null, 4, [["max-height", "calc(var(--spacing) * 56)"]]], [".max-h-72", null, 4, [["max-height", "calc(var(--spacing) * 72)"]]], [".max-h-\\[8rem\\]", null, 4, [["max-height", "8rem"]]], [".max-h-\\[13rem\\]", null, 4, [["max-height", "13rem"]]], [".max-h-\\[30\\%\\]", null, 4, [["max-height", "30%"]]], [".max-h-\\[30vh\\]", null, 4, [["max-height", "30vh"]]], [".max-h-\\[35vh\\]", null, 4, [["max-height", "35vh"]]], [".max-h-\\[40\\%\\]", null, 4, [["max-height", "40%"]]], [".max-h-\\[50dvh\\]", null, 4, [["max-height", "50dvh"]]], [".max-h-\\[50vh\\]", null, 4, [["max-height", "50vh"]]], [".max-h-\\[60\\%\\]", null, 4, [["max-height", "60%"]]], [".max-h-\\[70\\%\\]", null, 4, [["max-height", "70%"]]], [".max-h-\\[85vh\\]", null, 4, [["max-height", "85vh"]]], [".max-h-\\[90\\%\\]", null, 4, [["max-height", "90%"]]], [".max-h-\\[190px\\]", null, 4, [["max-height", "190px"]]], [".max-h-\\[240px\\]", null, 4, [["max-height", "240px"]]], [".max-h-\\[260px\\]", null, 4, [["max-height", "260px"]]], [".max-h-\\[calc\\(85vh-4rem\\)\\]", null, 4, [["max-height", "calc(85vh - 4rem)"]]], [".max-h-\\[calc\\(100dvh_-_4rem\\)\\]", null, 4, [["max-height", "calc(100dvh - 4rem)"]]], [".max-h-\\[min\\(420px\\,calc\\(100dvh_-_16vh_-_2rem\\)\\)\\]", null, 4, [["max-height", "min(420px, 100dvh - 16vh - 2rem)"]]], [".max-h-\\[min\\(480px\\,calc\\(100dvh_-_16vh_-_2rem\\)\\)\\]", null, 4, [["max-height", "min(480px, 100dvh - 16vh - 2rem)"]]], [".max-h-full", null, 4, [["max-height", "100%"]]], [".min-h-0", null, 4, [["min-height", "0"]]], [".min-h-6", null, 4, [["min-height", "calc(var(--spacing) * 6)"]]], [".min-h-7", null, 4, [["min-height", "calc(var(--spacing) * 7)"]]], [".min-h-8", null, 4, [["min-height", "calc(var(--spacing) * 8)"]]], [".min-h-9", null, 4, [["min-height", "calc(var(--spacing) * 9)"]]], [".min-h-10", null, 4, [["min-height", "calc(var(--spacing) * 10)"]]], [".min-h-11", null, 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".min-h-20", null, 4, [["min-height", "calc(var(--spacing) * 20)"]]], [".min-h-40", null, 4, [["min-height", "calc(var(--spacing) * 40)"]]], [".min-h-\\[1\\.5em\\]", null, 4, [["min-height", "1.5em"]]], [".min-h-\\[1\\.8rem\\]", null, 4, [["min-height", "1.8rem"]]], [".min-h-\\[2\\.5rem\\]", null, 4, [["min-height", "2.5rem"]]], [".min-h-\\[3\\.2rem\\]", null, 4, [["min-height", "3.2rem"]]], [".min-h-\\[3\\.25rem\\]", null, 4, [["min-height", "3.25rem"]]], [".min-h-\\[6rem\\]", null, 4, [["min-height", "6rem"]]], [".min-h-\\[8rem\\]", null, 4, [["min-height", "8rem"]]], [".min-h-\\[10rem\\]", null, 4, [["min-height", "10rem"]]], [".min-h-\\[12rem\\]", null, 4, [["min-height", "12rem"]]], [".min-h-\\[13rem\\]", null, 4, [["min-height", "13rem"]]], [".min-h-\\[32px\\]", null, 4, [["min-height", "32px"]]], [".min-h-\\[44px\\]", null, 4, [["min-height", "44px"]]], [".min-h-\\[60px\\]", null, 4, [["min-height", "60px"]]], [".min-h-\\[100dvh\\]", null, 4, [["min-height", "100dvh"]]], [".min-h-\\[calc\\(22px\\*var\\(--zoom\\,1\\)\\)\\]", null, 4, [["min-height", "calc(22px * var(--zoom, 1))"]]], [".min-h-full", null, 4, [["min-height", "100%"]]], [".w-2", null, 4, [["width", "calc(var(--spacing) * 2)"]]], [".w-2\\.5", null, 4, [["width", "calc(var(--spacing) * 2.5)"]]], [".w-3", null, 4, [["width", "calc(var(--spacing) * 3)"]]], [".w-4", null, 4, [["width", "calc(var(--spacing) * 4)"]]], [".w-5", null, 4, [["width", "calc(var(--spacing) * 5)"]]], [".w-7", null, 4, [["width", "calc(var(--spacing) * 7)"]]], [".w-8", null, 4, [["width", "calc(var(--spacing) * 8)"]]], [".w-9", null, 4, [["width", "calc(var(--spacing) * 9)"]]], [".w-10", null, 4, [["width", "calc(var(--spacing) * 10)"]]], [".w-11", null, 4, [["width", "calc(var(--spacing) * 11)"]]], [".w-20", null, 4, [["width", "calc(var(--spacing) * 20)"]]], [".w-40", null, 4, [["width", "calc(var(--spacing) * 40)"]]], [".w-44", null, 4, [["width", "calc(var(--spacing) * 44)"]]], [".w-60", null, 4, [["width", "calc(var(--spacing) * 60)"]]], [".w-\\[0\\.7rem\\]", null, 4, [["width", ".7rem"]]], [".w-\\[0\\.9rem\\]", null, 4, [["width", ".9rem"]]], [".w-\\[1\\.1rem\\]", null, 4, [["width", "1.1rem"]]], [".w-\\[1\\.4rem\\]", null, 4, [["width", "1.4rem"]]], [".w-\\[1\\.5rem\\]", null, 4, [["width", "1.5rem"]]], [".w-\\[1\\.6rem\\]", null, 4, [["width", "1.6rem"]]], [".w-\\[1\\.25rem\\]", null, 4, [["width", "1.25rem"]]], [".w-\\[2\\.4rem\\]", null, 4, [["width", "2.4rem"]]], [".w-\\[2\\.25rem\\]", null, 4, [["width", "2.25rem"]]], [".w-\\[3\\.6rem\\]", null, 4, [["width", "3.6rem"]]], [".w-\\[5\\.2rem\\]", null, 4, [["width", "5.2rem"]]], [".w-\\[6rem\\]", null, 4, [["width", "6rem"]]], [".w-\\[11rem\\]", null, 4, [["width", "11rem"]]], [".w-\\[15rem\\]", null, 4, [["width", "15rem"]]], [".w-\\[16rem\\]", null, 4, [["width", "16rem"]]], [".w-\\[17rem\\]", null, 4, [["width", "17rem"]]], [".w-\\[18px\\]", null, 4, [["width", "18px"]]], [".w-\\[100cqi\\]", null, 4, [["width", "100cqi"]]], [".w-\\[calc\\(\\(100\\%-0\\.875rem\\)\\/8\\)\\]", null, 4, [["width", "calc(12.5% - .109375rem)"]]], [".w-\\[calc\\(100\\%_-_0\\.6rem\\)\\]", null, 4, [["width", "calc(100% - .6rem)"]]], [".w-\\[calc\\(100\\%_-_1rem\\)\\]", null, 4, [["width", "calc(100% - 1rem)"]]], [".w-\\[min\\(22rem\\,calc\\(100vw-3rem\\)\\)\\]", null, 4, [["width", "min(22rem, 100vw - 3rem)"]]], [".w-\\[min\\(26rem\\,100\\%\\)\\]", null, 4, [["width", "min(26rem, 100%)"]]], [".w-\\[min\\(28rem\\,calc\\(100vw-2\\.5rem\\)\\)\\]", null, 4, [["width", "min(28rem, 100vw - 2.5rem)"]]], [".w-\\[min\\(30rem\\,92vw\\)\\]", null, 4, [["width", "min(30rem, 92vw)"]]], [".w-\\[min\\(32rem\\,100\\%\\)\\]", null, 4, [["width", "min(32rem, 100%)"]]], [".w-\\[min\\(340px\\,calc\\(100vw-16px\\)\\)\\]", null, 4, [["width", "min(340px, 100vw - 16px)"]]], [".w-\\[min\\(360px\\,calc\\(100vw_-_2rem\\)\\)\\]", null, 4, [["width", "min(360px, 100vw - 2rem)"]]], [".w-\\[min\\(420px\\,calc\\(100vw_-_16px\\)\\)\\]", null, 4, [["width", "min(420px, 100vw - 16px)"]]], [".w-\\[min\\(480px\\,calc\\(100vw_-_2rem\\)\\)\\]", null, 4, [["width", "min(480px, 100vw - 2rem)"]]], [".w-\\[min\\(560px\\,calc\\(100vw_-_2rem\\)\\)\\]", null, 4, [["width", "min(560px, 100vw - 2rem)"]]], [".w-\\[var\\(--sidebar-width\\,240px\\)\\]", null, 4, [["width", "var(--sidebar-width, 240px)"]]], [".w-\\[var\\(--tools-width\\)\\]", null, 4, [["width", "var(--tools-width)"]]], [".w-auto", null, 4, [["width", "auto"]]], [".w-full", null, 4, [["width", "100%"]]], [".w-px", null, 4, [["width", "1px"]]], [".max-w-24", null, 4, [["max-width", "calc(var(--spacing) * 24)"]]], [".max-w-32", null, 4, [["max-width", "calc(var(--spacing) * 32)"]]], [".max-w-\\[9rem\\]", null, 4, [["max-width", "9rem"]]], [".max-w-\\[10rem\\]", null, 4, [["max-width", "10rem"]]], [".max-w-\\[11rem\\]", null, 4, [["max-width", "11rem"]]], [".max-w-\\[12rem\\]", null, 4, [["max-width", "12rem"]]], [".max-w-\\[14rem\\]", null, 4, [["max-width", "14rem"]]], [".max-w-\\[16rem\\]", null, 4, [["max-width", "16rem"]]], [".max-w-\\[24rem\\]", null, 4, [["max-width", "24rem"]]], [".max-w-\\[25\\%\\]", null, 4, [["max-width", "25%"]]], [".max-w-\\[26rem\\]", null, 4, [["max-width", "26rem"]]], [".max-w-\\[28rem\\]", null, 4, [["max-width", "28rem"]]], [".max-w-\\[35\\%\\]", null, 4, [["max-width", "35%"]]], [".max-w-\\[38\\%\\]", null, 4, [["max-width", "38%"]]], [".max-w-\\[40\\%\\]", null, 4, [["max-width", "40%"]]], [".max-w-\\[45\\%\\]", null, 4, [["max-width", "45%"]]], [".max-w-\\[46rem\\]", null, 4, [["max-width", "46rem"]]], [".max-w-\\[50\\%\\]", null, 4, [["max-width", "50%"]]], [".max-w-\\[55\\%\\]", null, 4, [["max-width", "55%"]]], [".max-w-\\[56rem\\]", null, 4, [["max-width", "56rem"]]], [".max-w-\\[85\\%\\]", null, 4, [["max-width", "85%"]]], [".max-w-\\[140px\\]", null, 4, [["max-width", "140px"]]], [".max-w-\\[320px\\]", null, 4, [["max-width", "320px"]]], [".max-w-\\[min\\(22rem\\,calc\\(100\\%-1\\.5rem\\)\\)\\]", null, 4, [["max-width", "min(22rem, 100% - 1.5rem)"]]], [".max-w-\\[min\\(30rem\\,calc\\(100\\%-1\\.6rem\\)\\)\\]", null, 4, [["max-width", "min(30rem, 100% - 1.6rem)"]]], [".max-w-\\[min\\(34rem\\,calc\\(100\\%-1\\.5rem\\)\\)\\]", null, 4, [["max-width", "min(34rem, 100% - 1.5rem)"]]], [".max-w-\\[min\\(42rem\\,calc\\(100cqi-6\\.9rem\\)\\)\\]", null, 4, [["max-width", "min(42rem, 100cqi - 6.9rem)"]]], [".max-w-\\[min\\(320px\\,calc\\(100vw_-_24px\\)\\)\\]", null, 4, [["max-width", "min(320px, 100vw - 24px)"]]], [".max-w-full", null, 4, [["max-width", "100%"]]], [".max-w-none", null, 4, [["max-width", "none"]]], [".min-w-0", null, 4, [["min-width", "0"]]], [".min-w-6", null, 4, [["min-width", "calc(var(--spacing) * 6)"]]], [".min-w-8", null, 4, [["min-width", "calc(var(--spacing) * 8)"]]], [".min-w-11", null, 4, [["min-width", "calc(var(--spacing) * 11)"]]], [".min-w-12", null, 4, [["min-width", "calc(var(--spacing) * 12)"]]], [".min-w-24", null, 4, [["min-width", "calc(var(--spacing) * 24)"]]], [".min-w-36", null, 4, [["min-width", "calc(var(--spacing) * 36)"]]], [".min-w-56", null, 4, [["min-width", "calc(var(--spacing) * 56)"]]], [".min-w-\\[1\\.25rem\\]", null, 4, [["min-width", "1.25rem"]]], [".min-w-\\[3\\.5rem\\]", null, 4, [["min-width", "3.5rem"]]], [".min-w-\\[4\\.5rem\\]", null, 4, [["min-width", "4.5rem"]]], [".min-w-\\[4\\.75rem\\]", null, 4, [["min-width", "4.75rem"]]], [".min-w-\\[5\\.5rem\\]", null, 4, [["min-width", "5.5rem"]]], [".min-w-\\[7rem\\]", null, 4, [["min-width", "7rem"]]], [".min-w-\\[8rem\\]", null, 4, [["min-width", "8rem"]]], [".min-w-\\[9rem\\]", null, 4, [["min-width", "9rem"]]], [".min-w-\\[13rem\\]", null, 4, [["min-width", "13rem"]]], [".min-w-\\[14px\\]", null, 4, [["min-width", "14px"]]], [".min-w-\\[200px\\]", null, 4, [["min-width", "200px"]]], [".min-w-max", null, 4, [["min-width", "max-content"]]], [".flex-1", null, 4, [["flex", "1"]]], [".flex-\\[0_0_5rem\\]", null, 4, [["flex", "0 0 5rem"]]], [".flex-\\[0_0_8px\\]", null, 4, [["flex", "0 0 8px"]]], [".flex-\\[0_1_40\\%\\]", null, 4, [["flex", "0 40%"]]], [".flex-\\[1_1_100\\%\\]", null, 4, [["flex", "100%"]]], [".flex-\\[2\\]", null, 4, [["flex", "2"]]], [".flex-initial", null, 4, [["flex", "0 auto"]]], [".flex-none", null, 4, [["flex", "none"]]], [".shrink", null, 4, [["flex-shrink", "1"]]], [".shrink-0", null, 4, [["flex-shrink", "0"]]], [".shrink-\\[0\\.001\\]", null, 4, [["flex-shrink", ".001"]]], [".shrink-\\[2\\]", null, 4, [["flex-shrink", "2"]]], [".grow", null, 4, [["flex-grow", "1"]]], [".basis-0", null, 4, [["flex-basis", "0"]]], [".basis-\\[14rem\\]", null, 4, [["flex-basis", "14rem"]]], [".-translate-y-1\\/2", null, 4, [["--tw-translate-y", "calc(calc(1 / 2 * 100%) * -1)"], ["translate", "var(--tw-translate-x) var(--tw-translate-y)"]]], [".\\[transform\\:translateY\\(-50\\%\\)\\]", null, 4, [["transform", "translateY(-50%)"]]], [".transform", null, 4, [["transform", "var(--tw-rotate-x, ) var(--tw-rotate-y, ) var(--tw-rotate-z, ) var(--tw-skew-x, ) var(--tw-skew-y, )"]]], [".animate-drop-zone", null, 4, [["animation", "var(--animate-drop-zone)"]]], [".animate-host-pulse", null, 4, [["animation", "var(--animate-host-pulse)"]]], [".animate-pulse", null, 4, [["animation", "var(--animate-pulse)"]]], [".animate-toast-in", null, 4, [["animation", "var(--animate-toast-in)"]]], [".cursor-col-resize", null, 4, [["cursor", "col-resize"]]], [".cursor-default", null, 4, [["cursor", "default"]]], [".cursor-grab", null, 4, [["cursor", "grab"]]], [".cursor-grabbing", null, 4, [["cursor", "grabbing"]]], [".cursor-pointer", null, 4, [["cursor", "pointer"]]], [".cursor-row-resize", null, 4, [["cursor", "row-resize"]]], [".touch-none", null, 4, [["touch-action", "none"]]], [".resize", null, 4, [["resize", "both"]]], [".resize-none", null, 4, [["resize", "none"]]], [".resize-y", null, 4, [["resize", "vertical"]]], [".\\[scrollbar-width\\:none\\]", null, 4, [["scrollbar-width", "none"]]], [".list-disc", null, 4, [["list-style-type", "disc"]]], [".list-none", null, 4, [["list-style-type", "none"]]], [".appearance-none", null, 4, [["appearance", "none"]]], [".grid-cols-8", null, 4, [["grid-template-columns", "repeat(8, minmax(0, 1fr))"]]], [".grid-cols-\\[1fr_auto_1fr\\]", null, 4, [["grid-template-columns", "1fr auto 1fr"]]], [".grid-cols-\\[2\\.5rem_2\\.5rem_0\\.9rem_minmax\\(0\\,1fr\\)\\]", null, 4, [["grid-template-columns", "2.5rem 2.5rem .9rem minmax(0, 1fr)"]]], [".grid-cols-\\[auto_minmax\\(0\\,1fr\\)\\]", null, 4, [["grid-template-columns", "auto minmax(0, 1fr)"]]], [".grid-cols-\\[minmax\\(4rem\\,10rem\\)_1fr_auto\\]", null, 4, [["grid-template-columns", "minmax(4rem, 10rem) 1fr auto"]]], [".grid-cols-\\[repeat\\(2\\,minmax\\(0\\,1fr\\)\\)\\]", null, 4, [["grid-template-columns", "repeat(2, minmax(0, 1fr))"]]], [".grid-cols-\\[repeat\\(auto-fit\\,minmax\\(8rem\\,1fr\\)\\)\\]", null, 4, [["grid-template-columns", "repeat(auto-fit, minmax(8rem, 1fr))"]]], [".flex-col", null, 4, [["flex-direction", "column"]]], [".flex-row", null, 4, [["flex-direction", "row"]]], [".flex-wrap", null, 4, [["flex-wrap", "wrap"]]], [".place-items-center", null, 4, [["place-items", "center"]]], [".content-center", null, 4, [["align-content", "center"]]], [".items-baseline", null, 4, [["align-items", "baseline"]]], [".items-center", null, 4, [["align-items", "center"]]], [".items-end", null, 4, [["align-items", "flex-end"]]], [".items-start", null, 4, [["align-items", "flex-start"]]], [".items-stretch", null, 4, [["align-items", "stretch"]]], [".justify-between", null, 4, [["justify-content", "space-between"]]], [".justify-center", null, 4, [["justify-content", "center"]]], [".justify-end", null, 4, [["justify-content", "flex-end"]]], [".justify-start", null, 4, [["justify-content", "flex-start"]]], [".justify-items-center", null, 4, [["justify-items", "center"]]], [".justify-items-start", null, 4, [["justify-items", "start"]]], [".gap-0", null, 4, [["gap", "0"]]], [".gap-0\\.5", null, 4, [["gap", "calc(var(--spacing) * .5)"]]], [".gap-1", null, 4, [["gap", "var(--spacing)"]]], [".gap-1\\.5", null, 4, [["gap", "calc(var(--spacing) * 1.5)"]]], [".gap-2", null, 4, [["gap", "calc(var(--spacing) * 2)"]]], [".gap-3", null, 4, [["gap", "calc(var(--spacing) * 3)"]]], [".gap-4", null, 4, [["gap", "calc(var(--spacing) * 4)"]]], [".gap-6", null, 4, [["gap", "calc(var(--spacing) * 6)"]]], [".gap-\\[0\\.1rem\\]", null, 4, [["gap", ".1rem"]]], [".gap-\\[0\\.2rem\\]", null, 4, [["gap", ".2rem"]]], [".gap-\\[0\\.3rem\\]", null, 4, [["gap", ".3rem"]]], [".gap-\\[0\\.4rem\\]", null, 4, [["gap", ".4rem"]]], [".gap-\\[0\\.05rem\\]", null, 4, [["gap", ".05rem"]]], [".gap-\\[0\\.6rem\\]", null, 4, [["gap", ".6rem"]]], [".gap-\\[0\\.8rem\\]", null, 4, [["gap", ".8rem"]]], [".gap-\\[0\\.15rem\\]", null, 4, [["gap", ".15rem"]]], [".gap-\\[0\\.16rem\\]", null, 4, [["gap", ".16rem"]]], [".gap-\\[0\\.32rem\\]", null, 4, [["gap", ".32rem"]]], [".gap-\\[0\\.35rem\\]", null, 4, [["gap", ".35rem"]]], [".gap-\\[0\\.45rem\\]", null, 4, [["gap", ".45rem"]]], [".gap-\\[0\\.55rem\\]", null, 4, [["gap", ".55rem"]]], [".gap-\\[0\\.65rem\\]", null, 4, [["gap", ".65rem"]]], [".gap-\\[0\\.85rem\\]", null, 4, [["gap", ".85rem"]]], [".gap-\\[2px\\]", null, 4, [["gap", "2px"]]], [".gap-\\[3px\\]", null, 4, [["gap", "3px"]]], [".gap-\\[7px\\]", null, 4, [["gap", "7px"]]], [".gap-\\[13px\\]", null, 4, [["gap", "13px"]]], [":where(.space-y-0\\.5 > :not(:last-child))", null, 4, [["--tw-space-y-reverse", "0"], ["margin-block-start", "calc(calc(var(--spacing) * .5) * var(--tw-space-y-reverse))"], ["margin-block-end", "calc(calc(var(--spacing) * .5) * calc(1 - var(--tw-space-y-reverse)))"]]], [".gap-x-2", null, 4, [["column-gap", "calc(var(--spacing) * 2)"]]], [".gap-x-3", null, 4, [["column-gap", "calc(var(--spacing) * 3)"]]], [".gap-x-4", null, 4, [["column-gap", "calc(var(--spacing) * 4)"]]], [".gap-x-\\[0\\.4rem\\]", null, 4, [["column-gap", ".4rem"]]], [".gap-y-1", null, 4, [["row-gap", "var(--spacing)"]]], [".gap-y-\\[0\\.3rem\\]", null, 4, [["row-gap", ".3rem"]]], [".self-center", null, 4, [["align-self", "center"]]], [".self-end", null, 4, [["align-self", "flex-end"]]], [".self-start", null, 4, [["align-self", "flex-start"]]], [".self-stretch", null, 4, [["align-self", "stretch"]]], [".justify-self-start", null, 4, [["justify-self", "flex-start"]]], [".truncate", null, 4, [["text-overflow", "ellipsis"], ["white-space", "nowrap"], ["overflow", "hidden"]]], [".overflow-auto", null, 4, [["overflow", "auto"]]], [".overflow-hidden", null, 4, [["overflow", "hidden"]]], [".overflow-visible", null, 4, [["overflow", "visible"]]], [".overflow-x-auto", null, 4, [["overflow-x", "auto"]]], [".overflow-x-hidden", null, 4, [["overflow-x", "hidden"]]], [".overflow-y-auto", null, 4, [["overflow-y", "auto"]]], [".overflow-y-hidden", null, 4, [["overflow-y", "hidden"]]], [".overscroll-contain", null, 4, [["overscroll-behavior", "contain"]]], [".overscroll-x-contain", null, 4, [["overscroll-behavior-x", "contain"]]], [".rounded, .rounded-\\[0\\.25rem\\]", null, 4, [["border-radius", ".25rem"]]], [".rounded-\\[1\\.5rem\\]", null, 4, [["border-radius", "1.5rem"]]], [".rounded-\\[2px\\]", null, 4, [["border-radius", "2px"]]], [".rounded-\\[3px\\]", null, 4, [["border-radius", "3px"]]], [".rounded-\\[12px\\]", null, 4, [["border-radius", "12px"]]], [".rounded-\\[50\\%\\]", null, 4, [["border-radius", "50%"]]], [".rounded-\\[999px\\]", null, 4, [["border-radius", "999px"]]], [".rounded-\\[calc\\(var\\(--radius\\)\\*2\\)\\]", null, 4, [["border-radius", "calc(var(--radius) * 2)"]]], [".rounded-\\[var\\(--card-radius\\,8px\\)\\]", null, 4, [["border-radius", "var(--card-radius, 8px)"]]], [".rounded-\\[var\\(--card-radius\\,12px\\)\\]", null, 4, [["border-radius", "var(--card-radius, 12px)"]]], [".rounded-full", null, 4, [["border-radius", "3.40282e38px"]]], [".rounded-none", null, 4, [["border-radius", "0"]]], [".rounded-soft", null, 4, [["border-radius", "var(--radius-pane)"]]], [".rounded-ui", null, 4, [["border-radius", "var(--radius)"]]], [".rounded-t-\\[12px\\]", null, 4, [["border-top-left-radius", "12px"], ["border-top-right-radius", "12px"]]], [".rounded-t-none", null, 4, [["border-top-left-radius", "0"], ["border-top-right-radius", "0"]]], [".rounded-br-\\[3px\\]", null, 4, [["border-bottom-right-radius", "3px"]]], [".rounded-bl-\\[3px\\]", null, 4, [["border-bottom-left-radius", "3px"]]], [".rounded-bl-\\[6px\\]", null, 4, [["border-bottom-left-radius", "6px"]]], [".border", null, 4, [["border-style", "var(--tw-border-style)"], ["border-width", "1px"]]], [".border-0", null, 4, [["border-style", "var(--tw-border-style)"], ["border-width", "0"]]], [".border-\\[1\\.5px\\]", null, 4, [["border-style", "var(--tw-border-style)"], ["border-width", "1.5px"]]], [".border-t", null, 4, [["border-top-style", "var(--tw-border-style)"], ["border-top-width", "1px"]]], [".border-r", null, 4, [["border-right-style", "var(--tw-border-style)"], ["border-right-width", "1px"]]], [".border-b", null, 4, [["border-bottom-style", "var(--tw-border-style)"], ["border-bottom-width", "1px"]]], [".border-l", null, 4, [["border-left-style", "var(--tw-border-style)"], ["border-left-width", "1px"]]], [".border-l-\\[3px\\]", null, 4, [["border-left-style", "var(--tw-border-style)"], ["border-left-width", "3px"]]], [".border-solid", null, 4, [["--tw-border-style", "solid"], ["border-style", "solid"]]], [".border-accent", null, 4, [["border-color", "var(--accent)"]]], [".border-overlay-0", null, 4, [["border-color", "var(--overlay-0)"]]], [".border-overlay-1", null, 4, [["border-color", "var(--overlay-1)"]]], [".border-red", null, 4, [["border-color", "var(--red)"]]], [".border-subtext-0", null, 4, [["border-color", "var(--subtext-0)"]]], [".border-surface-1", null, 4, [["border-color", "var(--surface-1)"]]], [".border-teal", null, 4, [["border-color", "var(--teal)"]]], [".border-yellow", null, 4, [["border-color", "var(--yellow)"]]], [".border-l-accent", null, 4, [["border-left-color", "var(--accent)"]]], [".border-l-green", null, 4, [["border-left-color", "var(--green)"]]], [".border-l-red", null, 4, [["border-left-color", "var(--red)"]]], [".border-l-yellow", null, 4, [["border-left-color", "var(--yellow)"]]], [".bg-\\[\\#161616\\]", null, 4, [["background-color", "#161616"]]], [".bg-\\[\\#fff\\]", null, 4, [["background-color", "#fff"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_8\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_8\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 8%,var(--panel-bg))"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_12\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_12\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 12%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 15%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_22\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_22\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 22%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--blue\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--blue)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--blue\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--blue) 15%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--green\\)_9\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--green)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--green\\)_9\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--green) 9%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--red\\)_7\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--red)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--red\\)_7\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--red) 7%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--red\\)_9\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--red)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--red\\)_9\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--red) 9%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--surface-1\\)_42\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--surface-1\\)_42\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--surface-1) 42%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--surface-1\\)_70\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--surface-1\\)_70\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--surface-1) 70%,var(--panel-bg))"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--text\\)_10\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--text)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--text\\)_10\\%\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--text) 10%,var(--panel-bg))"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--yellow\\)_8\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--yellow)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--yellow\\)_8\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--yellow) 8%,transparent)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--yellow\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "var(--yellow)"]]], [".bg-\\[color-mix\\(in_srgb\\,var\\(--yellow\\)_15\\%\\,transparent\\)\\]", null, 4, [["background-color", "color-mix(in srgb,var(--yellow) 15%,transparent)"]]], [".bg-\\[rgba\\(0\\,0\\,0\\,0\\.5\\)\\]", null, 4, [["background-color", "#00000080"]]], [".bg-\\[rgba\\(0\\,0\\,0\\,0\\.7\\)\\]", null, 4, [["background-color", "#000000b3"]]], [".bg-\\[rgba\\(0\\,0\\,0\\,0\\.55\\)\\]", null, 4, [["background-color", "#0000008c"]]], [".bg-\\[rgba\\(0\\,0\\,0\\,0\\.62\\)\\]", null, 4, [["background-color", "#0000009e"]]], [".bg-\\[var\\(--accent\\)\\]", null, 4, [["background-color", "var(--accent)"]]], [".bg-\\[var\\(--backdrop\\)\\]", null, 4, [["background-color", "var(--backdrop)"]]], [".bg-\\[var\\(--bg\\)\\]", null, 4, [["background-color", "var(--bg)"]]], [".bg-\\[var\\(--card-bg\\)\\]", null, 4, [["background-color", "var(--card-bg)"]]], [".bg-\\[var\\(--picker-bg\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--picker-bg, var(--panel-bg))"]]], [".bg-\\[var\\(--surface-1\\)\\]", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-\\[var\\(--workspace-tools-bg\\,var\\(--panel-bg\\)\\)\\]", null, 4, [["background-color", "var(--workspace-tools-bg, var(--panel-bg))"]]], [".bg-accent, .bg-accent\\/10", null, 4, [["background-color", "var(--accent)"]]], [".bg-accent\\/10", null, 4, [["background-color", "color-mix(in oklab, var(--accent) 10%, transparent)"]]], [".bg-accent\\/35", null, 4, [["background-color", "var(--accent)"]]], [".bg-accent\\/35", null, 4, [["background-color", "color-mix(in oklab, var(--accent) 35%, transparent)"]]], [".bg-fg", null, 4, [["background-color", "var(--text)"]]], [".bg-green, .bg-green\\/15", null, 4, [["background-color", "var(--green)"]]], [".bg-green\\/15", null, 4, [["background-color", "color-mix(in oklab, var(--green) 15%, transparent)"]]], [".bg-overlay-0", null, 4, [["background-color", "var(--overlay-0)"]]], [".bg-overlay-1", null, 4, [["background-color", "var(--overlay-1)"]]], [".bg-panel-bg", null, 4, [["background-color", "var(--panel-bg)"]]], [".bg-red, .bg-red\\/15", null, 4, [["background-color", "var(--red)"]]], [".bg-red\\/15", null, 4, [["background-color", "color-mix(in oklab, var(--red) 15%, transparent)"]]], [".bg-subtext-0", null, 4, [["background-color", "var(--subtext-0)"]]], [".bg-surface-0", null, 4, [["background-color", "var(--surface-0)"]]], [".bg-surface-1, .bg-surface-1\\/30", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-surface-1\\/30", null, 4, [["background-color", "color-mix(in oklab, var(--surface-1) 30%, transparent)"]]], [".bg-surface-1\\/60", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-surface-1\\/60", null, 4, [["background-color", "color-mix(in oklab, var(--surface-1) 60%, transparent)"]]], [".bg-surface-1\\/70", null, 4, [["background-color", "var(--surface-1)"]]], [".bg-surface-1\\/70", null, 4, [["background-color", "color-mix(in oklab, var(--surface-1) 70%, transparent)"]]], [".bg-transparent", null, 4, [["background-color", "#0000"]]], [".bg-yellow", null, 4, [["background-color", "var(--yellow)"]]], [".object-contain", null, 4, [["object-fit", "contain"]]], [".object-cover", null, 4, [["object-fit", "cover"]]], [".p-0", null, 4, [["padding", "0"]]], [".p-0\\.5", null, 4, [["padding", "calc(var(--spacing) * .5)"]]], [".p-1", null, 4, [["padding", "var(--spacing)"]]], [".p-2", null, 4, [["padding", "calc(var(--spacing) * 2)"]]], [".p-3", null, 4, [["padding", "calc(var(--spacing) * 3)"]]], [".p-4", null, 4, [["padding", "calc(var(--spacing) * 4)"]]], [".p-5", null, 4, [["padding", "calc(var(--spacing) * 5)"]]], [".p-6", null, 4, [["padding", "calc(var(--spacing) * 6)"]]], [".p-\\[0\\.2rem\\]", null, 4, [["padding", ".2rem"]]], [".p-\\[0\\.4rem\\]", null, 4, [["padding", ".4rem"]]], [".p-\\[0\\.5rem\\]", null, 4, [["padding", ".5rem"]]], [".p-\\[0\\.9rem\\]", null, 4, [["padding", ".9rem"]]], [".p-\\[0\\.35rem\\]", null, 4, [["padding", ".35rem"]]], [".p-\\[0\\.45rem\\]", null, 4, [["padding", ".45rem"]]], [".p-\\[0\\.55rem\\]", null, 4, [["padding", ".55rem"]]], [".p-\\[0\\.65rem\\]", null, 4, [["padding", ".65rem"]]], [".p-\\[2px\\]", null, 4, [["padding", "2px"]]], [".px-0", null, 4, [["padding-inline", "0"]]], [".px-1", null, 4, [["padding-inline", "var(--spacing)"]]], [".px-1\\.5", null, 4, [["padding-inline", "calc(var(--spacing) * 1.5)"]]], [".px-2", null, 4, [["padding-inline", "calc(var(--spacing) * 2)"]]], [".px-3", null, 4, [["padding-inline", "calc(var(--spacing) * 3)"]]], [".px-3\\.5", null, 4, [["padding-inline", "calc(var(--spacing) * 3.5)"]]], [".px-4", null, 4, [["padding-inline", "calc(var(--spacing) * 4)"]]], [".px-8", null, 4, [["padding-inline", "calc(var(--spacing) * 8)"]]], [".px-\\[0\\.2rem\\]", null, 4, [["padding-inline", ".2rem"]]], [".px-\\[0\\.3rem\\]", null, 4, [["padding-inline", ".3rem"]]], [".px-\\[0\\.4rem\\]", null, 4, [["padding-inline", ".4rem"]]], [".px-\\[0\\.5rem\\]", null, 4, [["padding-inline", ".5rem"]]], [".px-\\[0\\.6rem\\]", null, 4, [["padding-inline", ".6rem"]]], [".px-\\[0\\.7rem\\]", null, 4, [["padding-inline", ".7rem"]]], [".px-\\[0\\.8rem\\]", null, 4, [["padding-inline", ".8rem"]]], [".px-\\[0\\.9rem\\]", null, 4, [["padding-inline", ".9rem"]]], [".px-\\[0\\.26rem\\]", null, 4, [["padding-inline", ".26rem"]]], [".px-\\[0\\.28rem\\]", null, 4, [["padding-inline", ".28rem"]]], [".px-\\[0\\.35rem\\]", null, 4, [["padding-inline", ".35rem"]]], [".px-\\[0\\.42rem\\]", null, 4, [["padding-inline", ".42rem"]]], [".px-\\[0\\.45rem\\]", null, 4, [["padding-inline", ".45rem"]]], [".px-\\[0\\.48rem\\]", null, 4, [["padding-inline", ".48rem"]]], [".px-\\[0\\.55rem\\]", null, 4, [["padding-inline", ".55rem"]]], [".px-\\[0\\.65rem\\]", null, 4, [["padding-inline", ".65rem"]]], [".px-\\[0\\.75rem\\]", null, 4, [["padding-inline", ".75rem"]]], [".px-\\[0\\.85rem\\]", null, 4, [["padding-inline", ".85rem"]]], [".px-\\[1\\.4rem\\]", null, 4, [["padding-inline", "1.4rem"]]], [".px-\\[3px\\]", null, 4, [["padding-inline", "3px"]]], [".px-\\[10px\\]", null, 4, [["padding-inline", "10px"]]], [".py-0", null, 4, [["padding-block", "0"]]], [".py-0\\.5", null, 4, [["padding-block", "calc(var(--spacing) * .5)"]]], [".py-1", null, 4, [["padding-block", "var(--spacing)"]]], [".py-1\\.5", null, 4, [["padding-block", "calc(var(--spacing) * 1.5)"]]], [".py-2", null, 4, [["padding-block", "calc(var(--spacing) * 2)"]]], [".py-3", null, 4, [["padding-block", "calc(var(--spacing) * 3)"]]], [".py-4", null, 4, [["padding-block", "calc(var(--spacing) * 4)"]]], [".py-8", null, 4, [["padding-block", "calc(var(--spacing) * 8)"]]], [".py-\\[0\\.1rem\\]", null, 4, [["padding-block", ".1rem"]]], [".py-\\[0\\.2rem\\]", null, 4, [["padding-block", ".2rem"]]], [".py-\\[0\\.3rem\\]", null, 4, [["padding-block", ".3rem"]]], [".py-\\[0\\.4rem\\]", null, 4, [["padding-block", ".4rem"]]], [".py-\\[0\\.05rem\\]", null, 4, [["padding-block", ".05rem"]]], [".py-\\[0\\.6rem\\]", null, 4, [["padding-block", ".6rem"]]], [".py-\\[0\\.8rem\\]", null, 4, [["padding-block", ".8rem"]]], [".py-\\[0\\.12rem\\]", null, 4, [["padding-block", ".12rem"]]], [".py-\\[0\\.14rem\\]", null, 4, [["padding-block", ".14rem"]]], [".py-\\[0\\.15rem\\]", null, 4, [["padding-block", ".15rem"]]], [".py-\\[0\\.18rem\\]", null, 4, [["padding-block", ".18rem"]]], [".py-\\[0\\.25rem\\]", null, 4, [["padding-block", ".25rem"]]], [".py-\\[0\\.28rem\\]", null, 4, [["padding-block", ".28rem"]]], [".py-\\[0\\.32rem\\]", null, 4, [["padding-block", ".32rem"]]], [".py-\\[0\\.35rem\\]", null, 4, [["padding-block", ".35rem"]]], [".py-\\[0\\.42rem\\]", null, 4, [["padding-block", ".42rem"]]], [".py-\\[0\\.45rem\\]", null, 4, [["padding-block", ".45rem"]]], [".py-\\[0\\.55rem\\]", null, 4, [["padding-block", ".55rem"]]], [".py-\\[0\\.65rem\\]", null, 4, [["padding-block", ".65rem"]]], [".py-\\[2px\\]", null, 4, [["padding-block", "2px"]]], [".py-\\[3px\\]", null, 4, [["padding-block", "3px"]]], [".py-\\[6px\\]", null, 4, [["padding-block", "6px"]]], [".py-px", null, 4, [["padding-block", "1px"]]], [".pt-1", null, 4, [["padding-top", "var(--spacing)"]]], [".pt-2", null, 4, [["padding-top", "calc(var(--spacing) * 2)"]]], [".pt-2\\.5", null, 4, [["padding-top", "calc(var(--spacing) * 2.5)"]]], [".pt-3", null, 4, [["padding-top", "calc(var(--spacing) * 3)"]]], [".pt-4", null, 4, [["padding-top", "calc(var(--spacing) * 4)"]]], [".pt-5", null, 4, [["padding-top", "calc(var(--spacing) * 5)"]]], [".pt-\\[0\\.2rem\\]", null, 4, [["padding-top", ".2rem"]]], [".pt-\\[0\\.4rem\\]", null, 4, [["padding-top", ".4rem"]]], [".pt-\\[0\\.6rem\\]", null, 4, [["padding-top", ".6rem"]]], [".pt-\\[0\\.85rem\\]", null, 4, [["padding-top", ".85rem"]]], [".pt-\\[2px\\]", null, 4, [["padding-top", "2px"]]], [".pt-\\[12vh\\]", null, 4, [["padding-top", "12vh"]]], [".pt-\\[max\\(0\\.5rem\\,env\\(safe-area-inset-top\\)\\)\\]", null, 4, [["padding-top", "max(.5rem, env(safe-area-inset-top))"]]], [".pr-0\\.5", null, 4, [["padding-right", "calc(var(--spacing) * .5)"]]], [".pr-1", null, 4, [["padding-right", "var(--spacing)"]]], [".pr-1\\.5", null, 4, [["padding-right", "calc(var(--spacing) * 1.5)"]]], [".pr-2", null, 4, [["padding-right", "calc(var(--spacing) * 2)"]]], [".pr-3", null, 4, [["padding-right", "calc(var(--spacing) * 3)"]]], [".pr-12", null, 4, [["padding-right", "calc(var(--spacing) * 12)"]]], [".pr-\\[0\\.3rem\\]", null, 4, [["padding-right", ".3rem"]]], [".pr-\\[0\\.6rem\\]", null, 4, [["padding-right", ".6rem"]]], [".pr-\\[0\\.35rem\\]", null, 4, [["padding-right", ".35rem"]]], [".pr-\\[0\\.45rem\\]", null, 4, [["padding-right", ".45rem"]]], [".pr-\\[0\\.55rem\\]", null, 4, [["padding-right", ".55rem"]]], [".pr-\\[3px\\]", null, 4, [["padding-right", "3px"]]], [".pr-\\[env\\(safe-area-inset-right\\)\\]", null, 4, [["padding-right", "env(safe-area-inset-right)"]]], [".pr-\\[max\\(0\\.5rem\\,env\\(safe-area-inset-right\\)\\)\\]", null, 4, [["padding-right", "max(.5rem, env(safe-area-inset-right))"]]], [".pb-1", null, 4, [["padding-bottom", "var(--spacing)"]]], [".pb-2", null, 4, [["padding-bottom", "calc(var(--spacing) * 2)"]]], [".pb-3", null, 4, [["padding-bottom", "calc(var(--spacing) * 3)"]]], [".pb-4", null, 4, [["padding-bottom", "calc(var(--spacing) * 4)"]]], [".pb-8", null, 4, [["padding-bottom", "calc(var(--spacing) * 8)"]]], [".pb-\\[0\\.3rem\\]", null, 4, [["padding-bottom", ".3rem"]]], [".pb-\\[0\\.4rem\\]", null, 4, [["padding-bottom", ".4rem"]]], [".pb-\\[0\\.25rem\\]", null, 4, [["padding-bottom", ".25rem"]]], [".pb-\\[0\\.35rem\\]", null, 4, [["padding-bottom", ".35rem"]]], [".pb-\\[0\\.55rem\\]", null, 4, [["padding-bottom", ".55rem"]]], [".pb-\\[1\\.4rem\\]", null, 4, [["padding-bottom", "1.4rem"]]], [".pb-\\[calc\\(1\\.5rem\\+env\\(safe-area-inset-bottom\\)\\)\\]", null, 4, [["padding-bottom", "calc(1.5rem + env(safe-area-inset-bottom))"]]], [".pb-\\[calc\\(1rem\\+env\\(safe-area-inset-bottom\\)\\)\\]", null, 4, [["padding-bottom", "calc(1rem + env(safe-area-inset-bottom))"]]], [".pb-\\[env\\(safe-area-inset-bottom\\)\\]", null, 4, [["padding-bottom", "env(safe-area-inset-bottom)"]]], [".pb-\\[max\\(0\\.5rem\\,env\\(safe-area-inset-bottom\\)\\)\\]", null, 4, [["padding-bottom", "max(.5rem, env(safe-area-inset-bottom))"]]], [".pl-1", null, 4, [["padding-left", "var(--spacing)"]]], [".pl-1\\.5", null, 4, [["padding-left", "calc(var(--spacing) * 1.5)"]]], [".pl-2", null, 4, [["padding-left", "calc(var(--spacing) * 2)"]]], [".pl-3", null, 4, [["padding-left", "calc(var(--spacing) * 3)"]]], [".pl-4", null, 4, [["padding-left", "calc(var(--spacing) * 4)"]]], [".pl-5", null, 4, [["padding-left", "calc(var(--spacing) * 5)"]]], [".pl-6", null, 4, [["padding-left", "calc(var(--spacing) * 6)"]]], [".pl-\\[0\\.4rem\\]", null, 4, [["padding-left", ".4rem"]]], [".pl-\\[0\\.45rem\\]", null, 4, [["padding-left", ".45rem"]]], [".pl-\\[0\\.75rem\\]", null, 4, [["padding-left", ".75rem"]]], [".pl-\\[0\\.85rem\\]", null, 4, [["padding-left", ".85rem"]]], [".pl-\\[1\\.2rem\\]", null, 4, [["padding-left", "1.2rem"]]], [".pl-\\[1\\.55rem\\]", null, 4, [["padding-left", "1.55rem"]]], [".pl-\\[1\\.075rem\\]", null, 4, [["padding-left", "1.075rem"]]], [".pl-\\[1\\.525rem\\]", null, 4, [["padding-left", "1.525rem"]]], [".pl-\\[1\\.875rem\\]", null, 4, [["padding-left", "1.875rem"]]], [".pl-\\[85px\\]", null, 4, [["padding-left", "85px"]]], [".pl-\\[max\\(0\\.5rem\\,env\\(safe-area-inset-left\\)\\)\\]", null, 4, [["padding-left", "max(.5rem, env(safe-area-inset-left))"]]], [".pl-\\[max\\(0\\.25rem\\,env\\(safe-area-inset-left\\)\\)\\]", null, 4, [["padding-left", "max(.25rem, env(safe-area-inset-left))"]]], [".text-center", null, 4, [["text-align", "center"]]], [".text-left", null, 4, [["text-align", "left"]]], [".text-right", null, 4, [["text-align", "right"]]], [".\\[font-family\\:inherit\\]", null, 4, [["font-family", "inherit"]]], [".\\[font-family\\:ui-monospace\\,SFMono-Regular\\,Menlo\\,monospace\\]", null, 4, [["font-family", "ui-monospace, SFMono-Regular, Menlo, monospace"]]], [".\\[font-family\\:var\\(--font-mono\\)\\], .font-mono", null, 4, [["font-family", "var(--font-mono)"]]], [".text-sm", null, 4, [["font-size", "var(--text-sm)"], ["line-height", "var(--tw-leading, var(--text-sm--line-height))"]]], [".text-xs", null, 4, [["font-size", "var(--text-xs)"], ["line-height", "var(--tw-leading, var(--text-xs--line-height))"]]], [".\\[font-size\\:inherit\\]", null, 4, [["font-size", "inherit"]]], [".text-\\[0\\.6rem\\]", null, 4, [["font-size", ".6rem"]]], [".text-\\[0\\.7rem\\]", null, 4, [["font-size", ".7rem"]]], [".text-\\[0\\.8em\\]", null, 4, [["font-size", ".8em"]]], [".text-\\[0\\.8rem\\]", null, 4, [["font-size", ".8rem"]]], [".text-\\[0\\.9em\\]", null, 4, [["font-size", ".9em"]]], [".text-\\[0\\.9rem\\]", null, 4, [["font-size", ".9rem"]]], [".text-\\[0\\.54rem\\]", null, 4, [["font-size", ".54rem"]]], [".text-\\[0\\.58rem\\]", null, 4, [["font-size", ".58rem"]]], [".text-\\[0\\.62rem\\]", null, 4, [["font-size", ".62rem"]]], [".text-\\[0\\.63rem\\]", null, 4, [["font-size", ".63rem"]]], [".text-\\[0\\.64rem\\]", null, 4, [["font-size", ".64rem"]]], [".text-\\[0\\.65rem\\]", null, 4, [["font-size", ".65rem"]]], [".text-\\[0\\.66rem\\]", null, 4, [["font-size", ".66rem"]]], [".text-\\[0\\.66rem\\]\\!", null, 4, [["font-size", ".66rem", 1]]], [".text-\\[0\\.68rem\\]", null, 4, [["font-size", ".68rem"]]], [".text-\\[0\\.72rem\\]", null, 4, [["font-size", ".72rem"]]], [".text-\\[0\\.74rem\\]", null, 4, [["font-size", ".74rem"]]], [".text-\\[0\\.75rem\\]", null, 4, [["font-size", ".75rem"]]], [".text-\\[0\\.76rem\\]", null, 4, [["font-size", ".76rem"]]], [".text-\\[0\\.77rem\\]", null, 4, [["font-size", ".77rem"]]], [".text-\\[0\\.78rem\\]", null, 4, [["font-size", ".78rem"]]], [".text-\\[0\\.82rem\\]", null, 4, [["font-size", ".82rem"]]], [".text-\\[0\\.83rem\\]", null, 4, [["font-size", ".83rem"]]], [".text-\\[0\\.85rem\\]", null, 4, [["font-size", ".85rem"]]], [".text-\\[0\\.88rem\\]", null, 4, [["font-size", ".88rem"]]], [".text-\\[0\\.95rem\\]", null, 4, [["font-size", ".95rem"]]], [".text-\\[0\\.875rem\\]", null, 4, [["font-size", ".875rem"]]], [".text-\\[1\\.1rem\\]", null, 4, [["font-size", "1.1rem"]]], [".text-\\[1\\.4em\\]", null, 4, [["font-size", "1.4em"]]], [".text-\\[1\\.6rem\\]", null, 4, [["font-size", "1.6rem"]]], [".text-\\[1\\.15rem\\]", null, 4, [["font-size", "1.15rem"]]], [".text-\\[1rem\\]", null, 4, [["font-size", "1rem"]]], [".text-\\[2\\.4rem\\]", null, 4, [["font-size", "2.4rem"]]], [".text-\\[9px\\]", null, 4, [["font-size", "9px"]]], [".text-\\[10px\\]", null, 4, [["font-size", "10px"]]], [".text-\\[11px\\]", null, 4, [["font-size", "11px"]]], [".text-\\[12\\.5px\\]", null, 4, [["font-size", "12.5px"]]], [".text-\\[12px\\]", null, 4, [["font-size", "12px"]]], [".text-\\[13px\\]", null, 4, [["font-size", "13px"]]], [".text-\\[14px\\]", null, 4, [["font-size", "14px"]]], [".text-\\[calc\\(0\\.95rem\\*var\\(--chat-font-scale\\,1\\)\\)\\]", null, 4, [["font-size", "calc(.95rem * var(--chat-font-scale, 1))"]]], [".text-\\[length\\:calc\\(11px\\*var\\(--zoom\\,1\\)\\)\\]", null, 4, [["font-size", "calc(11px * var(--zoom, 1))"]]], [".text-\\[length\\:calc\\(13px\\*var\\(--zoom\\,1\\)\\)\\]", null, 4, [["font-size", "calc(13px * var(--zoom, 1))"]]], [".leading-4", null, 4, [["--tw-leading", "calc(var(--spacing) * 4)"], ["line-height", "calc(var(--spacing) * 4)"]]], [".leading-\\[1\\.1\\]", null, 4, [["--tw-leading", "1.1"], ["line-height", "1.1"]]], [".leading-\\[1\\.2\\]", null, 4, [["--tw-leading", "1.2"], ["line-height", "1.2"]]], [".leading-\\[1\\.3\\]", null, 4, [["--tw-leading", "1.3"], ["line-height", "1.3"]]], [".leading-\\[1\\.4\\]", null, 4, [["--tw-leading", "1.4"], ["line-height", "1.4"]]], [".leading-\\[1\\.5\\]", null, 4, [["--tw-leading", "1.5"], ["line-height", "1.5"]]], [".leading-\\[1\\.6\\]", null, 4, [["--tw-leading", "1.6"], ["line-height", "1.6"]]], [".leading-\\[1\\.45\\]", null, 4, [["--tw-leading", "1.45"], ["line-height", "1.45"]]], [".leading-\\[18px\\]", null, 4, [["--tw-leading", "18px"], ["line-height", "18px"]]], [".leading-none", null, 4, [["--tw-leading", "1"], ["line-height", "1"]]], [".leading-relaxed", null, 4, [["--tw-leading", "var(--leading-relaxed)"], ["line-height", "var(--leading-relaxed)"]]], [".leading-tight", null, 4, [["--tw-leading", "var(--leading-tight)"], ["line-height", "var(--leading-tight)"]]], [".\\[line-height\\:inherit\\]", null, 4, [["line-height", "inherit"]]], [".font-bold", null, 4, [["--tw-font-weight", "var(--font-weight-bold)"], ["font-weight", "var(--font-weight-bold)"]]], [".font-medium", null, 4, [["--tw-font-weight", "var(--font-weight-medium)"], ["font-weight", "var(--font-weight-medium)"]]], [".font-normal", null, 4, [["--tw-font-weight", "var(--font-weight-normal)"], ["font-weight", "var(--font-weight-normal)"]]], [".font-semibold", null, 4, [["--tw-font-weight", "var(--font-weight-semibold)"], ["font-weight", "var(--font-weight-semibold)"]]], [".\\[font-weight\\:inherit\\]", null, 4, [["font-weight", "inherit"]]], [".tracking-\\[-0\\.02em\\]", null, 4, [["--tw-tracking", "-.02em"], ["letter-spacing", "-.02em"]]], [".tracking-\\[0\\.03em\\]", null, 4, [["--tw-tracking", ".03em"], ["letter-spacing", ".03em"]]], [".tracking-\\[0\\.04em\\]", null, 4, [["--tw-tracking", ".04em"], ["letter-spacing", ".04em"]]], [".tracking-\\[0\\.06em\\]", null, 4, [["--tw-tracking", ".06em"], ["letter-spacing", ".06em"]]], [".tracking-\\[0\\.08em\\]", null, 4, [["--tw-tracking", ".08em"], ["letter-spacing", ".08em"]]], [".tracking-\\[0\\.09em\\]", null, 4, [["--tw-tracking", ".09em"], ["letter-spacing", ".09em"]]], [".tracking-\\[0\\.22em\\]", null, 4, [["--tw-tracking", ".22em"], ["letter-spacing", ".22em"]]], [".tracking-normal", null, 4, [["--tw-tracking", "var(--tracking-normal)"], ["letter-spacing", "var(--tracking-normal)"]]], [".tracking-wide", null, 4, [["--tw-tracking", "var(--tracking-wide)"], ["letter-spacing", "var(--tracking-wide)"]]], [".\\[overflow-wrap\\:anywhere\\]", null, 4, [["overflow-wrap", "anywhere"]]], [".break-words", null, 4, [["overflow-wrap", "break-word"]]], [".\\[word-break\\:break-word\\]", null, 4, [["word-break", "break-word"]]], [".break-all", null, 4, [["word-break", "break-all"]]], [".text-ellipsis", null, 4, [["text-overflow", "ellipsis"]]], [".whitespace-normal", null, 4, [["white-space", "normal"]]], [".whitespace-nowrap", null, 4, [["white-space", "nowrap"]]], [".whitespace-pre", null, 4, [["white-space", "pre"]]], [".whitespace-pre-wrap", null, 4, [["white-space", "pre-wrap"]]], [".\\[tab-size\\:2\\]", null, 4, [["tab-size", "2"]]], [".text-\\[color\\:var\\(--git-muted\\)\\]", null, 4, [["color", "var(--git-muted)"]]], [".text-\\[var\\(--subtext-0\\)\\]", null, 4, [["color", "var(--subtext-0)"]]], [".text-\\[var\\(--text\\)\\]", null, 4, [["color", "var(--text)"]]], [".text-accent", null, 4, [["color", "var(--accent)"]]], [".text-blue", null, 4, [["color", "var(--blue)"]]], [".text-current", null, 4, [["color", "currentColor"]]], [".text-fg", null, 4, [["color", "var(--text)"]]], [".text-green", null, 4, [["color", "var(--green)"]]], [".text-inherit", null, 4, [["color", "inherit"]]], [".text-mauve", null, 4, [["color", "var(--mauve)"]]], [".text-overlay-0", null, 4, [["color", "var(--overlay-0)"]]], [".text-overlay-1", null, 4, [["color", "var(--overlay-1)"]]], [".text-panel-bg", null, 4, [["color", "var(--panel-bg)"]]], [".text-peach", null, 4, [["color", "var(--peach)"]]], [".text-red", null, 4, [["color", "var(--red)"]]], [".text-red\\!", null, 4, [["color", "var(--red)", 1]]], [".text-subtext-0", null, 4, [["color", "var(--subtext-0)"]]], [".text-yellow", null, 4, [["color", "var(--yellow)"]]], [".capitalize", null, 4, [["text-transform", "capitalize"]]], [".normal-case", null, 4, [["text-transform", "none"]]], [".uppercase", null, 4, [["text-transform", "uppercase"]]], [".italic", null, 4, [["font-style", "italic"]]], [".not-italic", null, 4, [["font-style", "normal"]]], [".tabular-nums", null, 4, [["--tw-numeric-spacing", "tabular-nums"], ["font-variant-numeric", "var(--tw-ordinal, ) var(--tw-slashed-zero, ) var(--tw-numeric-figure, ) var(--tw-numeric-spacing, ) var(--tw-numeric-fraction, )"]]], [".line-through", null, 4, [["text-decoration-line", "line-through"]]], [".no-underline", null, 4, [["text-decoration-line", "none"]]], [".underline", null, 4, [["text-decoration-line", "underline"]]], [".opacity-0", null, 4, [["opacity", "0"]]], [".opacity-40", null, 4, [["opacity", ".4"]]], [".opacity-60", null, 4, [["opacity", ".6"]]], [".opacity-70", null, 4, [["opacity", ".7"]]], [".opacity-75", null, 4, [["opacity", ".75"]]], [".opacity-80", null, 4, [["opacity", ".8"]]], [".opacity-100", null, 4, [["opacity", "1"]]], [".opacity-\\[0\\.72\\]", null, 4, [["opacity", ".72"]]], [".shadow", null, 4, [["--tw-shadow", "0 1px 3px 0 var(--tw-shadow-color, #0000001a), 0 1px 2px -1px var(--tw-shadow-color, #0000001a)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_1px_4px_rgba\\(0\\,0\\,0\\,0\\.4\\)\\]", null, 4, [["--tw-shadow", "0 1px 4px var(--tw-shadow-color, #0006)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_2px_8px_rgba\\(0\\,0\\,0\\,0\\.4\\)\\]", null, 4, [["--tw-shadow", "0 2px 8px var(--tw-shadow-color, #0006)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_2px_8px_rgba\\(0\\,0\\,0\\,0\\.35\\)\\]", null, 4, [["--tw-shadow", "0 2px 8px var(--tw-shadow-color, #00000059)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_6px_20px_rgba\\(0\\,0\\,0\\,0\\.3\\)\\]", null, 4, [["--tw-shadow", "0 6px 20px var(--tw-shadow-color, #0000004d)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_8px_24px_rgba\\(0\\,0\\,0\\,0\\.35\\)\\]", null, 4, [["--tw-shadow", "0 8px 24px var(--tw-shadow-color, #00000059)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_8px_24px_rgba\\(0\\,0\\,0\\,0\\.45\\)\\]", null, 4, [["--tw-shadow", "0 8px 24px var(--tw-shadow-color, #00000073)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_8px_32px_rgba\\(0\\,0\\,0\\,0\\.5\\)\\]", null, 4, [["--tw-shadow", "0 8px 32px var(--tw-shadow-color, #00000080)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_12px_32px_rgba\\(0\\,0\\,0\\,0\\.5\\)\\]", null, 4, [["--tw-shadow", "0 12px 32px var(--tw-shadow-color, #00000080)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[0_16px_48px_rgba\\(0\\,0\\,0\\,0\\.55\\)\\]", null, 4, [["--tw-shadow", "0 16px 48px var(--tw-shadow-color, #0000008c)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-\\[inset_0_0_24px_var\\(--accent\\)\\]", null, 4, [["--tw-shadow", "inset 0 0 24px var(--tw-shadow-color, var(--accent))"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".shadow-lg", null, 4, [["--tw-shadow", "0 10px 15px -3px var(--tw-shadow-color, #0000001a), 0 4px 6px -4px var(--tw-shadow-color, #0000001a)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".ring", null, 4, [["--tw-ring-shadow", "var(--tw-ring-inset, ) 0 0 0 calc(1px + var(--tw-ring-offset-width)) var(--tw-ring-color, currentcolor)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".\\[box-shadow\\:0_1px_2px_rgba\\(0\\,0\\,0\\,0\\.3\\)\\]", null, 4, [["box-shadow", "0 1px 2px #0000004d"]]], [".\\[box-shadow\\:0_4px_14px_rgba\\(0\\,0\\,0\\,0\\.35\\)\\]", null, 4, [["box-shadow", "0 4px 14px #00000059"]]], [".\\[box-shadow\\:none\\]", null, 4, [["box-shadow", "none"]]], [".\\[outline\\:none\\]", null, 4, [["outline", "none"]]], [".outline, .outline-1", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "1px"]]], [".outline-2", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "2px"]]], [".outline-accent", null, 4, [["outline-color", "var(--accent)"]]], [".blur", null, 4, [["--tw-blur", "blur(8px)"], ["filter", "var(--tw-blur, ) var(--tw-brightness, ) var(--tw-contrast, ) var(--tw-grayscale, ) var(--tw-hue-rotate, ) var(--tw-invert, ) var(--tw-saturate, ) var(--tw-sepia, ) var(--tw-drop-shadow, )"]]], [".\\!filter", null, 4, [["filter", "var(--tw-blur, ) var(--tw-brightness, ) var(--tw-contrast, ) var(--tw-grayscale, ) var(--tw-hue-rotate, ) var(--tw-invert, ) var(--tw-saturate, ) var(--tw-sepia, ) var(--tw-drop-shadow, )", 1]]], [".\\[filter\\:drop-shadow\\(0_6px_10px_rgba\\(0\\,0\\,0\\,0\\.45\\)\\)\\]", null, 4, [["filter", "drop-shadow(0 6px 10px #00000073)"]]], [".filter", null, 4, [["filter", "var(--tw-blur, ) var(--tw-brightness, ) var(--tw-contrast, ) var(--tw-grayscale, ) var(--tw-hue-rotate, ) var(--tw-invert, ) var(--tw-saturate, ) var(--tw-sepia, ) var(--tw-drop-shadow, )"]]], [".backdrop-blur-xl", null, 4, [["--tw-backdrop-blur", "blur(var(--blur-xl))"], ["-webkit-backdrop-filter", "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )"], ["backdrop-filter", "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )"]]], [".backdrop-saturate-150", null, 4, [["--tw-backdrop-saturate", "saturate(150%)"], ["-webkit-backdrop-filter", "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )"], ["backdrop-filter", "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )"]]], [".transition", null, 4, [["transition-property", "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke, --tw-gradient-from, --tw-gradient-via, --tw-gradient-to, opacity, box-shadow, transform, translate, scale, rotate, filter, -webkit-backdrop-filter, backdrop-filter, display, content-visibility, overlay, pointer-events"], ["transition-timing-function", "var(--tw-ease, var(--default-transition-timing-function))"], ["transition-duration", "var(--tw-duration, var(--default-transition-duration))"]]], [".transition-\\[left\\,top\\,width\\,height\\]", null, 4, [["transition-property", "left, top, width, height"], ["transition-timing-function", "var(--tw-ease, var(--default-transition-timing-function))"], ["transition-duration", "var(--tw-duration, var(--default-transition-duration))"]]], [".transition-opacity", null, 4, [["transition-property", "opacity"], ["transition-timing-function", "var(--tw-ease, var(--default-transition-timing-function))"], ["transition-duration", "var(--tw-duration, var(--default-transition-duration))"]]], [".duration-150", null, 4, [["--tw-duration", ".15s"], ["transition-duration", ".15s"]]], [".ease-out", null, 4, [["--tw-ease", "var(--ease-out)"], ["transition-timing-function", "var(--ease-out)"]]], [".outline-none", null, 4, [["--tw-outline-style", "none"], ["outline-style", "none"]]], [".outline-solid", null, 4, [["--tw-outline-style", "solid"], ["outline-style", "solid"]]], [".select-none", null, 4, [["-webkit-user-select", "none"], ["user-select", "none"]]], [".select-text", null, 4, [["-webkit-user-select", "text"], ["user-select", "text"]]], [".\\[--panel-bg\\:var\\(--surface-dim\\)\\]", null, 4, [["--panel-bg", "var(--surface-dim)"]]], [".\\[--picker-bg\\:var\\(--surface-0\\)\\]", null, 4, [["--picker-bg", "var(--surface-0)"]]], [".\\[--radius\\:var\\(--radius-pane\\)\\]", null, 4, [["--radius", "var(--radius-pane)"]]], [".\\[--workspace-tools-bg\\:transparent\\]", null, 4, [["--workspace-tools-bg", "transparent"]]], [".\\[-webkit-box-orient\\:vertical\\]", null, 4, [["-webkit-box-orient", "vertical"]]], [".\\[-webkit-line-clamp\\:3\\]", null, 4, [["-webkit-line-clamp", "3"]]], [".\\[-webkit-touch-callout\\:none\\]", null, 4, [["-webkit-touch-callout", "none"]]], [".\\[background\\:none\\]", null, 4, [["background", "none"]]], [".\\[border-left\\:1px_solid_var\\(--git-border\\)\\]", null, 4, [["border-left", "1px solid var(--git-border)"]]], [".\\[border-top\\:1px_solid_var\\(--git-border\\)\\]", null, 4, [["border-top", "1px solid var(--git-border)"]]], [".\\[border\\:0\\]", null, 4, [["border", "0"]]], [".\\[border\\:none\\]", null, 4, [["border", "none"]]], [".\\[font\\:1\\.15rem\\/1_var\\(--font-mono\\)\\]", null, 4, [["font", "1.15rem/1 var(--font-mono)"]]], [".\\[font\\:1rem\\/1\\.2_var\\(--font-mono\\)\\]", null, 4, [["font", "1rem/1.2 var(--font-mono)"]]], [".\\[font\\:inherit\\]", null, 4, [["font", "inherit"]]], [".\\[transition\\:background_0\\.1s_ease\\]", null, 4, [["transition", "background .1s"]]], [".\\[transition\\:background_0\\.12s_ease\\]", null, 4, [["transition", "background .12s"]]], [".\\[transition\\:background_0\\.15s_ease\\]", null, 4, [["transition", "background .15s"]]], [".\\[transition\\:color_0\\.1s_ease\\,background_0\\.1s_ease\\]", null, 4, [["transition", "color .1s, background .1s"]]], [".\\[transition\\:color_0\\.12s_ease\\,background_0\\.12s_ease\\]", null, 4, [["transition", "color .12s, background .12s"]]], [".\\[transition\\:color_0\\.15s_ease\\]", null, 4, [["transition", "color .15s"]]], [".\\[transition\\:opacity_0\\.12s_ease\\]", null, 4, [["transition", "opacity .12s"]]], [".\\[transition\\:transform_0\\.15s_ease\\,background_0\\.15s_ease\\]", null, 4, [["transition", "transform .15s, background .15s"]]], [".not-has-\\[\\[data-setting-row\\]\\]\\:hidden:not(:has([data-setting-row]))", null, 4, [["display", "none"]]], [".group-focus-within\\:flex:is(:where(.group):focus-within *)", null, 4, [["display", "flex"]]], [".group-focus-within\\/row\\:opacity-100:is(:where(.group\\/row):focus-within *)", null, 4, [["opacity", "1"]]], [".group-hover\\:flex:is(:where(.group):hover *)", null, 4, [["display", "flex"]]], [".group-hover\\:opacity-100:is(:where(.group):hover *)", null, 4, [["opacity", "1"]]], [".group-hover\\/line\\:opacity-90:is(:where(.group\\/line):hover *)", null, 4, [["opacity", ".9"]]], [".group-hover\\/ph\\:opacity-100:is(:where(.group\\/ph):hover *), .group-hover\\/row\\:opacity-100:is(:where(.group\\/row):hover *)", null, 4, [["opacity", "1"]]], [".group-hover\\/submenu\\:block:is(:where(.group\\/submenu):hover *)", null, 4, [["display", "block"]]], [".group-hover\\/tab\\:opacity-0:is(:where(.group\\/tab):hover *)", null, 4, [["opacity", "0"]]], [".group-hover\\/tab\\:opacity-100:is(:where(.group\\/tab):hover *)", null, 4, [["opacity", "1"]]], [".group-focus\\/tree\\:ring-1:is(:where(.group\\/tree):focus *)", null, 4, [["--tw-ring-shadow", "var(--tw-ring-inset, ) 0 0 0 calc(1px + var(--tw-ring-offset-width)) var(--tw-ring-color, currentcolor)"], ["box-shadow", "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)"]]], [".group-focus\\/tree\\:ring-overlay-1:is(:where(.group\\/tree):focus *)", null, 4, [["--tw-ring-color", "var(--overlay-1)"]]], [".group-focus\\/tree\\:ring-inset:is(:where(.group\\/tree):focus *)", null, 4, [["--tw-ring-inset", "inset"]]], ['.group-aria-checked\\:\\[transform\\:translateX\\(1\\.1rem\\)\\]:is(:where(.group)[aria-checked="true"] *)', null, 4, [["transform", "translateX(1.1rem)"]]], ['.group-aria-checked\\:border-accent:is(:where(.group)[aria-checked="true"] *)', null, 4, [["border-color", "var(--accent)"]]], ['.group-aria-checked\\:bg-accent:is(:where(.group)[aria-checked="true"] *)', null, 4, [["background-color", "var(--accent)"]]], ['.group-aria-checked\\:bg-panel-bg:is(:where(.group)[aria-checked="true"] *)', null, 4, [["background-color", "var(--panel-bg)"]]], ['.group-aria-checked\\:text-accent:is(:where(.group)[aria-checked="true"] *), .group-aria-\\[checked\\=false\\]\\:text-accent:is(:where(.group)[aria-checked="false"] *)', null, 4, [["color", "var(--accent)"]]], [".placeholder\\:text-subtext-0::placeholder", null, 4, [["color", "var(--subtext-0)"]]], [".before\\:absolute:before", null, 4, [["content", "var(--tw-content)"], ["position", "absolute"]]], [".before\\:top-\\[0\\.15rem\\]:before", null, 4, [["content", "var(--tw-content)"], ["top", ".15rem"]]], [".before\\:left-\\[0\\.15rem\\]:before", null, 4, [["content", "var(--tw-content)"], ["left", ".15rem"]]], [".before\\:h-\\[0\\.95rem\\]:before", null, 4, [["content", "var(--tw-content)"], ["height", ".95rem"]]], [".before\\:w-\\[0\\.95rem\\]:before", null, 4, [["content", "var(--tw-content)"], ["width", ".95rem"]]], [".before\\:rounded-full:before", null, 4, [["content", "var(--tw-content)"], ["border-radius", "3.40282e38px"]]], [".before\\:bg-fg:before", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--text)"]]], [".before\\:content-\\[\\'\\'\\]:before", null, 4, [["--tw-content", '""'], ["content", "var(--tw-content)"]]], [".before\\:\\[transition\\:transform_0\\.12s_ease\\]:before", null, 4, [["content", "var(--tw-content)"], ["transition", "transform .12s"]]], [".after\\:absolute:after", null, 4, [["content", "var(--tw-content)"], ["position", "absolute"]]], [".after\\:inset-0:after", null, 4, [["content", "var(--tw-content)"], ["inset", "0"]]], [".after\\:inset-x-0:after", null, 4, [["content", "var(--tw-content)"], ["inset-inline", "0"]]], [".after\\:-inset-y-2:after", null, 4, [["content", "var(--tw-content)"], ["inset-block", "calc(var(--spacing) * -2)"]]], [".after\\:m-auto:after", null, 4, [["content", "var(--tw-content)"], ["margin", "auto"]]], [".after\\:h-8:after", null, 4, [["content", "var(--tw-content)"], ["height", "calc(var(--spacing) * 8)"]]], [".after\\:h-12:after", null, 4, [["content", "var(--tw-content)"], ["height", "calc(var(--spacing) * 12)"]]], [".after\\:h-\\[3px\\]:after", null, 4, [["content", "var(--tw-content)"], ["height", "3px"]]], [".after\\:w-8:after", null, 4, [["content", "var(--tw-content)"], ["width", "calc(var(--spacing) * 8)"]]], [".after\\:w-\\[3px\\]:after", null, 4, [["content", "var(--tw-content)"], ["width", "3px"]]], [".after\\:rounded-full:after", null, 4, [["content", "var(--tw-content)"], ["border-radius", "3.40282e38px"]]], [".after\\:bg-transparent:after", null, 4, [["content", "var(--tw-content)"], ["background-color", "#0000"]]], [".after\\:content-\\[\\'\\'\\]:after", null, 4, [["--tw-content", '""'], ["content", "var(--tw-content)"]]], [".last\\:border-b-0:last-child", null, 4, [["border-bottom-style", "var(--tw-border-style)"], ["border-bottom-width", "0"]]], [".checked\\:bg-accent:checked", null, 4, [["background-color", "var(--accent)"]]], [".checked\\:before\\:translate-x-\\[1rem\\]:checked:before", null, 4, [["content", "var(--tw-content)"], ["--tw-translate-x", "1rem"], ["translate", "var(--tw-translate-x) var(--tw-translate-y)"]]], [".checked\\:before\\:bg-panel-bg:checked:before", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--panel-bg)"]]], [".focus-within\\:bg-surface-1:focus-within", null, 4, [["background-color", "var(--surface-1)"]]], [".focus-within\\:outline:focus-within, .focus-within\\:outline-1:focus-within", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "1px"]]], [".focus-within\\:outline-fg:focus-within", null, 4, [["outline-color", "var(--text)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_12\\%\\,transparent\\)\\]:hover", null, 4, [["background-color", "var(--accent)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_12\\%\\,transparent\\)\\]:hover", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 12%,transparent)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_15\\%\\,transparent\\)\\]:hover", null, 4, [["background-color", "var(--accent)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--accent\\)_15\\%\\,transparent\\)\\]:hover", null, 4, [["background-color", "color-mix(in srgb,var(--accent) 15%,transparent)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--text\\)_10\\%\\,var\\(--panel-bg\\)\\)\\]:hover", null, 4, [["background-color", "var(--text)"]]], [".hover\\:bg-\\[color-mix\\(in_srgb\\,var\\(--text\\)_10\\%\\,var\\(--panel-bg\\)\\)\\]:hover", null, 4, [["background-color", "color-mix(in srgb,var(--text) 10%,var(--panel-bg))"]]], [".hover\\:bg-\\[var\\(--surface-0\\)\\]:hover", null, 4, [["background-color", "var(--surface-0)"]]], [".hover\\:bg-accent:hover", null, 4, [["background-color", "var(--accent)"]]], [".hover\\:bg-overlay-0:hover", null, 4, [["background-color", "var(--overlay-0)"]]], [".hover\\:bg-panel-bg:hover", null, 4, [["background-color", "var(--panel-bg)"]]], [".hover\\:bg-surface-0:hover", null, 4, [["background-color", "var(--surface-0)"]]], [".hover\\:bg-surface-1:hover", null, 4, [["background-color", "var(--surface-1)"]]], [".hover\\:bg-transparent:hover", null, 4, [["background-color", "#0000"]]], [".hover\\:text-accent:hover", null, 4, [["color", "var(--accent)"]]], [".hover\\:text-fg:hover", null, 4, [["color", "var(--text)"]]], [".hover\\:text-inherit:hover", null, 4, [["color", "inherit"]]], [".hover\\:text-overlay-0:hover", null, 4, [["color", "var(--overlay-0)"]]], [".hover\\:text-panel-bg:hover", null, 4, [["color", "var(--panel-bg)"]]], [".hover\\:text-red:hover", null, 4, [["color", "var(--red)"]]], [".hover\\:text-subtext-0:hover", null, 4, [["color", "var(--subtext-0)"]]], [".hover\\:text-yellow:hover", null, 4, [["color", "var(--yellow)"]]], [".hover\\:underline:hover", null, 4, [["text-decoration-line", "underline"]]], [".hover\\:opacity-60:hover", null, 4, [["opacity", ".6"]]], [".hover\\:opacity-100\\!:hover", null, 4, [["opacity", "1", 1]]], [".hover\\:opacity-\\[0\\.85\\]:hover", null, 4, [["opacity", ".85"]]], [".hover\\:brightness-110:hover", null, 4, [["--tw-brightness", "brightness(110%)"], ["filter", "var(--tw-blur, ) var(--tw-brightness, ) var(--tw-contrast, ) var(--tw-grayscale, ) var(--tw-hue-rotate, ) var(--tw-invert, ) var(--tw-saturate, ) var(--tw-sepia, ) var(--tw-drop-shadow, )"]]], [".hover\\:\\[filter\\:brightness\\(1\\.08\\)\\]:hover", null, 4, [["filter", "brightness(1.08)"]]], [".hover\\:after\\:bg-overlay-1:hover:after", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--overlay-1)"]]], [".focus\\:\\[outline\\:1px_solid_var\\(--accent\\)\\]:focus", null, 4, [["outline", "1px solid var(--accent)"]]], [".focus\\:outline-2:focus", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "2px"]]], [".focus\\:outline-none:focus", null, 4, [["--tw-outline-style", "none"], ["outline-style", "none"]]], [".focus-visible\\:bg-accent:focus-visible", null, 4, [["background-color", "var(--accent)"]]], [".focus-visible\\:bg-surface-0:focus-visible", null, 4, [["background-color", "var(--surface-0)"]]], [".focus-visible\\:bg-surface-1:focus-visible", null, 4, [["background-color", "var(--surface-1)"]]], [".focus-visible\\:text-accent:focus-visible", null, 4, [["color", "var(--accent)"]]], [".focus-visible\\:text-fg:focus-visible", null, 4, [["color", "var(--text)"]]], [".focus-visible\\:text-panel-bg:focus-visible", null, 4, [["color", "var(--panel-bg)"]]], [".focus-visible\\:text-red:focus-visible", null, 4, [["color", "var(--red)"]]], [".focus-visible\\:text-yellow:focus-visible", null, 4, [["color", "var(--yellow)"]]], [".focus-visible\\:underline:focus-visible", null, 4, [["text-decoration-line", "underline"]]], [".focus-visible\\:opacity-100:focus-visible", null, 4, [["opacity", "1"]]], [".focus-visible\\:\\[outline\\:1px_solid_var\\(--accent\\)\\]:focus-visible", null, 4, [["outline", "1px solid var(--accent)"]]], [".focus-visible\\:\\[outline\\:1px_solid_var\\(--overlay-1\\)\\]:focus-visible", null, 4, [["outline", "1px solid var(--overlay-1)"]]], [".focus-visible\\:\\[outline\\:2px_solid_var\\(--accent\\)\\]:focus-visible", null, 4, [["outline", "2px solid var(--accent)"]]], [".focus-visible\\:outline:focus-visible, .focus-visible\\:outline-1:focus-visible", null, 4, [["outline-style", "var(--tw-outline-style)"], ["outline-width", "1px"]]], [".focus-visible\\:\\[outline-offset\\:-1px\\]:focus-visible", null, 4, [["outline-offset", "-1px"]]], [".focus-visible\\:\\[outline-offset\\:-2px\\]:focus-visible", null, 4, [["outline-offset", "-2px"]]], [".focus-visible\\:\\[outline-offset\\:2px\\]:focus-visible", null, 4, [["outline-offset", "2px"]]], [".focus-visible\\:outline-offset-1:focus-visible", null, 4, [["outline-offset", "1px"]]], [".focus-visible\\:outline-fg:focus-visible", null, 4, [["outline-color", "var(--text)"]]], [".focus-visible\\:after\\:bg-accent:focus-visible:after", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--accent)"]]], [".active\\:cursor-grabbing:active", null, 4, [["cursor", "grabbing"]]], [".active\\:bg-surface-1:active", null, 4, [["background-color", "var(--surface-1)"]]], [".active\\:text-fg:active", null, 4, [["color", "var(--text)"]]], [".active\\:after\\:bg-accent:active:after", null, 4, [["content", "var(--tw-content)"], ["background-color", "var(--accent)"]]], [".enabled\\:hover\\:bg-surface-1:enabled:hover", null, 4, [["background-color", "var(--surface-1)"]]], [".enabled\\:hover\\:text-fg:enabled:hover", null, 4, [["color", "var(--text)"]]], [".disabled\\:cursor-default:disabled", null, 4, [["cursor", "default"]]], [".disabled\\:cursor-not-allowed:disabled", null, 4, [["cursor", "not-allowed"]]], [".disabled\\:cursor-not-allowed\\!:disabled", null, 4, [["cursor", "not-allowed", 1]]], [".disabled\\:cursor-wait:disabled", null, 4, [["cursor", "wait"]]], [".disabled\\:bg-transparent:disabled", null, 4, [["background-color", "#0000"]]], [".disabled\\:text-fg:disabled", null, 4, [["color", "var(--text)"]]], [".disabled\\:opacity-40:disabled", null, 4, [["opacity", ".4"]]], [".disabled\\:opacity-50:disabled", null, 4, [["opacity", ".5"]]], [".disabled\\:opacity-\\[0\\.45\\]:disabled", null, 4, [["opacity", ".45"]]], [".disabled\\:opacity-\\[0\\.55\\]:disabled", null, 4, [["opacity", ".55"]]], [":where(.app--mac-desktop) .in-\\[\\.app--mac-desktop\\]\\:pl-\\[84px\\]", null, 4, [["padding-left", "84px"]]], [".has-\\[\\:checked\\]\\:bg-surface-0:has(:checked)", null, 4, [["background-color", "var(--surface-0)"]]], [".has-\\[\\:checked\\]\\:text-fg:has(:checked)", null, 4, [["color", "var(--text)"]]], [".has-\\[\\:focus-visible\\]\\:bg-surface-0:has(:focus-visible)", null, 4, [["background-color", "var(--surface-0)"]]], ['.aria-disabled\\:cursor-not-allowed[aria-disabled="true"]', null, 4, [["cursor", "not-allowed"]]], ['.aria-disabled\\:opacity-40[aria-disabled="true"]', null, 4, [["opacity", ".4"]]], ['.aria-expanded\\:opacity-100[aria-expanded="true"]', null, 4, [["opacity", "1"]]], ['.aria-pressed\\:bg-surface-0[aria-pressed="true"]', null, 4, [["background-color", "var(--surface-0)"]]], ['.aria-pressed\\:text-fg[aria-pressed="true"]', null, 4, [["color", "var(--text)"]]], [".motion-reduce\\:animate-none", ["(prefers-reduced-motion: reduce)"], 4, [["animation", "none"]]], [".max-\\[900px\\]\\:hidden", ["not all and (min-width: 900px)"], 4, [["display", "none"]]], [".max-\\[700px\\]\\:hidden", ["not all and (min-width: 700px)"], 4, [["display", "none"]]], [".max-\\[700px\\]\\:size-11", ["not all and (min-width: 700px)"], 4, [["width", "calc(var(--spacing) * 11)"], ["height", "calc(var(--spacing) * 11)"]]], [".max-\\[700px\\]\\:h-9", ["not all and (min-width: 700px)"], 4, [["height", "calc(var(--spacing) * 9)"]]], [".max-\\[700px\\]\\:h-12", ["not all and (min-width: 700px)"], 4, [["height", "calc(var(--spacing) * 12)"]]], [".max-\\[700px\\]\\:min-h-9", ["not all and (min-width: 700px)"], 4, [["min-height", "calc(var(--spacing) * 9)"]]], [".max-\\[700px\\]\\:min-h-11", ["not all and (min-width: 700px)"], 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".max-\\[700px\\]\\:w-24", ["not all and (min-width: 700px)"], 4, [["width", "calc(var(--spacing) * 24)"]]], [".max-\\[700px\\]\\:min-w-11", ["not all and (min-width: 700px)"], 4, [["min-width", "calc(var(--spacing) * 11)"]]], [".max-\\[700px\\]\\:flex-1", ["not all and (min-width: 700px)"], 4, [["flex", "1"]]], [".max-\\[700px\\]\\:flex-\\[1_1_6rem\\]", ["not all and (min-width: 700px)"], 4, [["flex", "6rem"]]], [".max-\\[700px\\]\\:flex-\\[1_1_100\\%\\]", ["not all and (min-width: 700px)"], 4, [["flex", "100%"]]], [".max-\\[700px\\]\\:basis-56", ["not all and (min-width: 700px)"], 4, [["flex-basis", "calc(var(--spacing) * 56)"]]], [".max-\\[700px\\]\\:basis-full", ["not all and (min-width: 700px)"], 4, [["flex-basis", "100%"]]], [".max-\\[700px\\]\\:flex-wrap", ["not all and (min-width: 700px)"], 4, [["flex-wrap", "wrap"]]], [".max-\\[700px\\]\\:gap-y-2", ["not all and (min-width: 700px)"], 4, [["row-gap", "calc(var(--spacing) * 2)"]]], [".min-\\[701px\\]\\:left-auto", ["(min-width: 701px)"], 4, [["left", "auto"]]], [".min-\\[701px\\]\\:my-\\[3px\\]", ["(min-width: 701px)"], 4, [["margin-block", "3px"]]], [".min-\\[701px\\]\\:block", ["(min-width: 701px)"], 4, [["display", "block"]]], [".min-\\[701px\\]\\:hidden", ["(min-width: 701px)"], 4, [["display", "none"]]], [".min-\\[701px\\]\\:min-h-6", ["(min-width: 701px)"], 4, [["min-height", "calc(var(--spacing) * 6)"]]], [".min-\\[701px\\]\\:w-80", ["(min-width: 701px)"], 4, [["width", "calc(var(--spacing) * 80)"]]], [".min-\\[701px\\]\\:rounded-ui", ["(min-width: 701px)"], 4, [["border-radius", "var(--radius)"]]], [".min-\\[701px\\]\\:px-3", ["(min-width: 701px)"], 4, [["padding-inline", "calc(var(--spacing) * 3)"]]], [".min-\\[701px\\]\\:px-4", ["(min-width: 701px)"], 4, [["padding-inline", "calc(var(--spacing) * 4)"]]], [".min-\\[701px\\]\\:pr-\\[3px\\]", ["(min-width: 701px)"], 4, [["padding-right", "3px"]]], [".min-\\[701px\\]\\:pl-4", ["(min-width: 701px)"], 4, [["padding-left", "calc(var(--spacing) * 4)"]]], [".min-\\[701px\\]\\:text-\\[0\\.62rem\\]", ["(min-width: 701px)"], 4, [["font-size", ".62rem"]]], [".min-\\[701px\\]\\:text-\\[12\\.5px\\]", ["(min-width: 701px)"], 4, [["font-size", "12.5px"]]], [".min-\\[701px\\]\\:text-\\[12px\\]", ["(min-width: 701px)"], 4, [["font-size", "12px"]]], [".min-\\[701px\\]\\:font-medium", ["(min-width: 701px)"], 4, [["--tw-font-weight", "var(--font-weight-medium)"], ["font-weight", "var(--font-weight-medium)"]]], [".min-\\[701px\\]\\:font-semibold", ["(min-width: 701px)"], 4, [["--tw-font-weight", "var(--font-weight-semibold)"], ["font-weight", "var(--font-weight-semibold)"]]], [".min-\\[701px\\]\\:tracking-\\[0\\.045em\\]", ["(min-width: 701px)"], 4, [["--tw-tracking", ".045em"], ["letter-spacing", ".045em"]]], [".min-\\[701px\\]\\:text-subtext-0", ["(min-width: 701px)"], 4, [["color", "var(--subtext-0)"]]], [".min-\\[701px\\]\\:uppercase", ["(min-width: 701px)"], 4, [["text-transform", "uppercase"]]], [".min-\\[900px\\]\\:inline", ["(min-width: 900px)"], 4, [["display", "inline"]]], [".\\@max-\\[460px\\]\\:mx-1", ["not (min-width: 460px)"], 4, [["margin-inline", "var(--spacing)"]]], [".\\@max-\\[460px\\]\\:hidden", ["not (min-width: 460px)"], 4, [["display", "none"]]], [".\\@min-\\[461px\\]\\:flex", ["(min-width: 461px)"], 4, [["display", "flex"]]], [".pointer-coarse\\:opacity-100", ["(pointer: coarse)"], 4, [["opacity", "1"]]], [".max-\\[700px\\]\\:\\[\\&_button\\]\\:min-h-11 button", ["not all and (min-width: 700px)"], 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".\\[\\&_pre\\]\\:m-\\[0\\.2rem_0_0\\.3rem_1\\.2rem\\] pre", null, 4, [["margin", ".2rem 0 .3rem 1.2rem"]]], [".\\[\\&_pre\\]\\:max-h-72 pre", null, 4, [["max-height", "calc(var(--spacing) * 72)"]]], [".\\[\\&_pre\\]\\:overflow-auto pre", null, 4, [["overflow", "auto"]]], [".\\[\\&_pre\\]\\:rounded-ui pre", null, 4, [["border-radius", "var(--radius)"]]], [".\\[\\&_pre\\]\\:bg-surface-0 pre", null, 4, [["background-color", "var(--surface-0)"]]], [".\\[\\&_pre\\]\\:p-2 pre", null, 4, [["padding", "calc(var(--spacing) * 2)"]]], [".\\[\\&_pre\\]\\:text-\\[0\\.78rem\\] pre", null, 4, [["font-size", ".78rem"]]], [".\\[\\&_pre\\]\\:\\[overflow-wrap\\:anywhere\\] pre", null, 4, [["overflow-wrap", "anywhere"]]], [".\\[\\&_pre\\]\\:whitespace-pre-wrap pre", null, 4, [["white-space", "pre-wrap"]]], [".\\[\\&_pre\\]\\:text-fg pre, .\\[\\&_strong\\]\\:text-fg strong", null, 4, [["color", "var(--text)"]]], [".\\[\\&_summary\\]\\:cursor-pointer summary", null, 4, [["cursor", "pointer"]]], [".\\[\\&\\:hover\\:not\\(\\:disabled\\)\\]\\:bg-surface-1:hover:not(:disabled)", null, 4, [["background-color", "var(--surface-1)"]]], [".\\[\\&\\:hover\\:not\\(\\:disabled\\)\\]\\:text-accent:hover:not(:disabled)", null, 4, [["color", "var(--accent)"]]], [".\\[\\&\\:hover\\:not\\(\\:disabled\\)\\]\\:text-fg:hover:not(:disabled)", null, 4, [["color", "var(--text)"]]], [".\\[\\&\\:hover\\:not\\(\\:disabled\\)\\]\\:text-red:hover:not(:disabled)", null, 4, [["color", "var(--red)"]]], [".\\[\\&\\:not\\(\\:has\\(\\[data-setting-row\\]\\)\\)\\>\\[data-none\\]\\]\\:block:not(:has([data-setting-row])) > [data-none]", null, 4, [["display", "block"]]], [".\\[\\&\\>\\*\\]\\:min-h-0 > *", null, 4, [["min-height", "0"]]], [".\\[\\&\\>\\*\\]\\:min-w-0 > *", null, 4, [["min-width", "0"]]], [".\\[\\&\\>\\*\\]\\:flex-1 > *", null, 4, [["flex", "1"]]], [".\\[\\&\\>\\*\\]\\:shrink-0 > *", null, 4, [["flex-shrink", "0"]]], [".\\[\\&\\>li\\]\\:text-\\[0\\.85rem\\] > li", null, 4, [["font-size", ".85rem"]]], [".\\[\\&\\>li\\]\\:leading-\\[1\\.5\\] > li", null, 4, [["--tw-leading", "1.5"], ["line-height", "1.5"]]], [".\\[\\&\\>li\\]\\:text-fg > li", null, 4, [["color", "var(--text)"]]], [".\\[\\&\\>summary\\]\\:flex > summary", null, 4, [["display", "flex"]]], [".\\[\\&\\>summary\\]\\:cursor-pointer > summary", null, 4, [["cursor", "pointer"]]], [".\\[\\&\\>summary\\]\\:list-none > summary", null, 4, [["list-style-type", "none"]]], [".\\[\\&\\>summary\\]\\:items-center > summary", null, 4, [["align-items", "center"]]], [".\\[\\&\\>summary\\]\\:gap-\\[0\\.4rem\\] > summary", null, 4, [["gap", ".4rem"]]], [".\\[\\&\\>summary\\]\\:rounded-ui > summary", null, 4, [["border-radius", "var(--radius)"]]], [".\\[\\&\\>summary\\]\\:px-\\[0\\.4rem\\] > summary", null, 4, [["padding-inline", ".4rem"]]], [".\\[\\&\\>summary\\]\\:py-\\[0\\.25rem\\] > summary", null, 4, [["padding-block", ".25rem"]]], [".\\[\\&\\>summary\\]\\:select-none > summary", null, 4, [["-webkit-user-select", "none"], ["user-select", "none"]]], [".\\[\\&\\>summary\\]\\:before\\:inline-block > summary:before", null, 4, [["content", "var(--tw-content)"], ["display", "inline-block"]]], [".\\[\\&\\>summary\\]\\:before\\:size-\\[0\\.4rem\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["width", ".4rem"], ["height", ".4rem"]]], [".\\[\\&\\>summary\\]\\:before\\:shrink-0 > summary:before", null, 4, [["content", "var(--tw-content)"], ["flex-shrink", "0"]]], [".\\[\\&\\>summary\\]\\:before\\:\\[transform\\:rotate\\(-45deg\\)\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["transform", "rotate(-45deg)"]]], [".\\[\\&\\>summary\\]\\:before\\:content-\\[\\'\\'\\] > summary:before", null, 4, [["--tw-content", '""'], ["content", "var(--tw-content)"]]], [".\\[\\&\\>summary\\]\\:before\\:\\[border-bottom\\:1\\.3px_solid_currentColor\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["border-bottom", "1.3px solid"]]], [".\\[\\&\\>summary\\]\\:before\\:\\[border-right\\:1\\.3px_solid_currentColor\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["border-right", "1.3px solid"]]], [".\\[\\&\\>summary\\]\\:before\\:\\[transition\\:transform_0\\.15s_ease\\] > summary:before", null, 4, [["content", "var(--tw-content)"], ["transition", "transform .15s"]]], [".\\[\\&\\>summary\\:hover\\]\\:bg-surface-1 > summary:hover", null, 4, [["background-color", "var(--surface-1)"]]], [".\\[\\&\\>summary\\:hover\\]\\:text-fg > summary:hover", null, 4, [["color", "var(--text)"]]], [".\\[\\&\\[open\\]\\>summary\\]\\:before\\:\\[transform\\:rotate\\(45deg\\)\\][open] > summary:before", null, 4, [["content", "var(--tw-content)"], ["transform", "rotate(45deg)"]]], [".app--mobile .\\[\\.app--mobile_\\&\\]\\:min-h-11", null, 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".app--mobile .\\[\\.app--mobile_\\&\\]\\:min-h-\\[44px\\]", null, 4, [["min-height", "44px"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:min-h-11", ["(max-width: 460px)"], 4, [["min-height", "calc(var(--spacing) * 11)"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:min-h-\\[2\\.5rem\\]", ["(max-width: 460px)"], 4, [["min-height", "2.5rem"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:max-w-full", ["(max-width: 460px)"], 4, [["max-width", "100%"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:min-w-0", ["(max-width: 460px)"], 4, [["min-width", "0"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:flex-\\[1_1_9rem\\]", ["(max-width: 460px)"], 4, [["flex", "9rem"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:flex-\\[1_1_100\\%\\]", ["(max-width: 460px)"], 4, [["flex", "100%"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:grid-cols-\\[1fr\\]", ["(max-width: 460px)"], 4, [["grid-template-columns", "1fr"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:flex-col", ["(max-width: 460px)"], 4, [["flex-direction", "column"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:flex-wrap", ["(max-width: 460px)"], 4, [["flex-wrap", "wrap"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:items-start", ["(max-width: 460px)"], 4, [["align-items", "flex-start"]]], [".\\[\\@container\\(max-width\\:460px\\)\\]\\:\\[border-right\\:none\\]", ["(max-width: 460px)"], 4, [["border-right", "none"]]], [".\\[\\@container\\(max-width\\:700px\\)\\]\\:ml-\\[5\\.2rem\\]", ["(max-width: 700px)"], 4, [["margin-left", "5.2rem"]]], [".\\[\\@container\\(max-width\\:700px\\)\\]\\:grid-cols-\\[2\\.1rem_2\\.1rem_0\\.8rem_minmax\\(0\\,1fr\\)\\]", ["(max-width: 700px)"], 4, [["grid-template-columns", "2.1rem 2.1rem .8rem minmax(0, 1fr)"]]], [".\\[\\@media\\(hover\\:none\\)\\]\\:opacity-60", ["(hover: none)"], 4, [["opacity", ".6"]]], [".\\[\\@media\\(hover\\:none\\)\\]\\:opacity-100", ["(hover: none)"], 4, [["opacity", "1"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:h-\\[2\\.75rem\\]", ["(max-width: 700px)"], 4, [["height", "2.75rem"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:min-h-\\[2\\.75rem\\]", ["(max-width: 700px)"], 4, [["min-height", "2.75rem"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:w-\\[2\\.75rem\\]", ["(max-width: 700px)"], 4, [["width", "2.75rem"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:min-w-\\[2\\.75rem\\]", ["(max-width: 700px)"], 4, [["min-width", "2.75rem"]]], [".\\[\\@media\\(max-width\\:700px\\)\\]\\:px-\\[0\\.65rem\\]", ["(max-width: 700px)"], 4, [["padding-inline", ".65rem"]]], ["div:hover > .\\[div\\:hover\\>\\&\\]\\:opacity-100", null, 4, [["opacity", "1"]]], [":root", null, 1e3, [["color-scheme", "dark"], ["--scrollbar-size", "6px"], ["--accent", "#c8c8c8"], ["--panel-bg", "#161616"], ["--surface-0", "#262626"], ["--surface-1", "#333"], ["--surface-dim", "#1c1c1c"], ["--backdrop", "#050505"], ["--overlay-0", "#3a3a3a"], ["--overlay-1", "#9b9b9b"], ["--text", "#d8d8d8"], ["--subtext-0", "#9b9b9b"], ["--mauve", "#a993c9"], ["--green", "#7fb685"], ["--yellow", "#d3b46a"], ["--red", "#df8c8c"], ["--blue", "#7aa2d7"], ["--teal", "#7fb8b8"], ["--peach", "#d39a6a"], ["--bg", "var(--panel-bg)"], ["--surface", "var(--surface-0)"], ["--surface-alt", "var(--surface-1)"], ["--border", "var(--overlay-0)"], ["--muted", "var(--subtext-0)"], ["--danger", "var(--red)"], ["--radius", "8px"], ["--radius-pane", "8px"], ["accent-color", "var(--accent)"], ["--font-ui", '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif'], ["--font-mono", `ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono",
    monospace`], ["font-family", "var(--font-ui)"]]], ["code, pre, kbd, samp", null, 1e3, [["font-family", "var(--font-mono)"]]], ["*", null, 1e3, [["box-sizing", "border-box"]]], ["html, body, #root", null, 1e3, [["height", "100%"], ["margin", "0"]]], ["html", null, 1e3, [["overscroll-behavior", "none"], ["--shell-bg", "var(--panel-bg)"]]], ["html[data-glass]", null, 1e3, [["--shell-bg", "var(--panel-bg)"]]], ["html[data-glass]", null, 1e3, [["--shell-bg", "color-mix(in srgb, var(--panel-bg) 86%, transparent)"]]], ["html", null, 1e3, [["--backdrop-bg", "var(--backdrop)"], ["--card-bg", "var(--panel-bg)"]]], ["html[data-glass]", null, 1e3, [["--backdrop-bg", "var(--backdrop)"]]], ["html[data-glass]", null, 1e3, [["--backdrop-bg", "color-mix(in srgb, var(--backdrop) 86%, transparent)"]]], ["html[data-glass]", null, 1e3, [["--card-bg", "var(--panel-bg)"]]], ["html[data-glass]", null, 1e3, [["--card-bg", "color-mix(in srgb, var(--panel-bg) 86%, transparent)"]]], ['body:has(.app--cards, .app--mobile), .app--cards .dock-area:has([data-testid="split-canvas"]:not([data-split="0"]))', null, 1e3, [["background", "var(--backdrop-bg)"]]], ["body", null, 1e3, [["background", "var(--shell-bg)"], ["color", "var(--text)"], ["overscroll-behavior", "none"], ["-webkit-tap-highlight-color", "transparent"], ["line-height", "1.3"]]], [".app", null, 1e3, [["flex-direction", "column"], ["height", "100dvh"], ["display", "flex"]]], [".app--mobile", null, 1e3, [["inset", "var(--visible-top, 0px) 0 auto 0"], ["height", "var(--visible-height, 100dvh)"], ["position", "fixed"]]], [".mobile-drawer-backdrop", null, 1e3, [["animation", ".15s ease-out mobile-fade"]]], [".mobile-drawer--left", null, 1e3, [["animation", ".2s cubic-bezier(.2, .8, .2, 1) mobile-slide-left"]]], [".mobile-drawer--right", null, 1e3, [["animation", ".2s cubic-bezier(.2, .8, .2, 1) mobile-slide-right"]]], [".mobile-sheet", null, 1e3, [["animation", ".22s cubic-bezier(.2, .8, .2, 1) mobile-rise"]]], [".mobile-drawer-backdrop, .mobile-drawer, .mobile-sheet", ["(prefers-reduced-motion: reduce)"], 1e3, [["animation", "none"]]], [".layout-drawer", null, 1e3, [["transform", "translateX(var(--float-hide, 0))"], ["transition", "transform .18s"]]], [".layout-drawer:hover, .layout-drawer:focus-within", null, 1e3, [["--float-hide", "0px"]]], [".dockview-theme-perch", null, 1e3, [["--dv-color-abyss-dark", "var(--panel-bg)"], ["--dv-color-abyss", "var(--surface-0)"], ["--dv-color-abyss-light", "var(--surface-1)"], ["--dv-color-abyss-lighter", "var(--overlay-0)"], ["--dv-color-abyss-accent", "var(--accent)"], ["--dv-color-abyss-primary-text", "var(--text)"], ["--dv-color-abyss-secondary-text", "var(--subtext-0)"], ["--dv-group-view-background-color", "var(--panel-bg)"], ["--dv-tabs-and-actions-container-background-color", "var(--surface-0)"], ["--dv-activegroup-visiblepanel-tab-background-color", "var(--panel-bg)"], ["--dv-activegroup-hiddenpanel-tab-background-color", "var(--surface-0)"], ["--dv-inactivegroup-visiblepanel-tab-background-color", "var(--panel-bg)"], ["--dv-inactivegroup-hiddenpanel-tab-background-color", "var(--surface-0)"], ["--dv-tab-divider-color", "var(--overlay-0)"], ["--dv-activegroup-visiblepanel-tab-color", "var(--text)"], ["--dv-activegroup-hiddenpanel-tab-color", "var(--subtext-0)"], ["--dv-inactivegroup-visiblepanel-tab-color", "var(--subtext-0)"], ["--dv-inactivegroup-hiddenpanel-tab-color", "var(--subtext-0)"], ["--dv-separator-border", "var(--overlay-0)"], ["--dv-paneview-header-border-color", "var(--overlay-0)"], ["--dv-tabs-and-actions-container-font-size", ".82rem"], ["--dv-tabs-and-actions-container-height", "2.1rem"]]], [".dockview-theme-perch .dv-tabs-and-actions-container", null, 1e3, [["z-index", "1"], ["position", "relative"]]], [".pane-tab", null, 1e3, [["align-items", "center"], ["width", "100%"], ["height", "100%"], ["display", "flex"]]], [".pane-tab__agent-badge", null, 1e3, [["color", "var(--subtext-0)"], ["white-space", "nowrap"], ["flex-shrink", "0"], ["margin-right", ".4rem"], ["font-size", ".78em"]]], ['.pane-tab[data-testid="pane-tab-chat"] .dv-default-tab-action', null, 1e3, [["display", "none"]]], [".dockview-group-action", null, 1e3, [["border-radius", "var(--radius)"], ["width", "1.5rem"], ["height", "1.5rem"], ["color", "var(--subtext-0)"], ["cursor", "pointer"], ["background", "none"], ["border", "none"], ["justify-content", "center"], ["align-self", "center"], ["align-items", "center"], ["margin", "0 .15rem"], ["font-size", "1rem"], ["line-height", "1"], ["transition", "color .1s, background .1s"], ["display", "flex"]]], [".dockview-group-action:hover", null, 1e3, [["color", "var(--text)"], ["background", "var(--surface-1)"]]], [".dockview-theme-perch .dv-view-container > .dv-view:has(.dv-inactive-group)", ["(max-width: 700px)"], 1e3, [["display", "none"]]], [".dockview-theme-perch .dv-view-container > .dv-view:has(.dv-active-group)", ["(max-width: 700px)"], 1e3, [["width", "100%", 1], ["left", "0", 1]]], [".chat", null, 1e3, [["isolation", "isolate"], ["flex-direction", "column"], ["flex", "1"], ["height", "100%"], ["min-height", "0"], ["display", "flex"]]], [".message__markdown p", null, 1e3, [["margin", "0 0 .5em"]]], [".message__markdown p:last-child", null, 1e3, [["margin-bottom", "0"]]], [".message__markdown h1, .message__markdown h2, .message__markdown h3, .message__markdown h4", null, 1e3, [["margin", ".6em 0 .3em"], ["line-height", "1.25"]]], [".message__markdown h1", null, 1e3, [["font-size", "1.25em"]]], [".message__markdown h2", null, 1e3, [["font-size", "1.12em"]]], [".message__markdown h3", null, 1e3, [["font-size", "1em"]]], [".message__markdown > * + *", null, 1e3, [["margin-top", ".5em"]]], [".message__markdown table, .md-table", null, 1e3, [["border-collapse", "separate"], ["border-spacing", "0"], ["background", "var(--surface-0)"], ["border-radius", "var(--radius)"], ["max-width", "100%"], ["margin", ".5em 0"], ["font-size", ".92em"], ["display", "block"], ["overflow-x", "auto"]]], [".md-table", null, 1e3, [["width", "100%"], ["margin", "0"], ["display", "table"]]], [".message__markdown th, .message__markdown td, .md-table th, .md-table td", null, 1e3, [["text-align", "left"], ["vertical-align", "top"], ["border-bottom", "1px solid var(--surface-1)"], ["padding", ".35em .75em"]]], [".message__markdown th, .md-table th", null, 1e3, [["color", "var(--subtext-0)"], ["white-space", "nowrap"], ["background", "var(--surface-1)"], ["font-weight", "600"]]], [".message__markdown tbody tr:last-child td, .md-table tbody tr:last-child td", null, 1e3, [["border-bottom", "0"]]], [".message__markdown tbody tr:hover td, .md-table tbody tr:hover td", null, 1e3, [["background", "var(--surface-1)"]]], [".md-table caption", null, 1e3, [["text-align", "left"], ["color", "var(--subtext-0)"], ["padding", ".4em .75em"]]], [".md-code", null, 1e3, [["background", "var(--surface-0)"], ["border-radius", "var(--radius)"], ["overflow", "hidden"]]], [".md-code__bar", null, 1e3, [["color", "var(--subtext-0)"], ["background", "var(--surface-1)"], ["justify-content", "space-between"], ["align-items", "center"], ["padding", ".1rem .4rem .1rem .75rem"], ["font-size", ".75em"], ["display", "flex"]]], [".message__markdown .md-code pre", null, 1e3, [["background", "none"], ["border-radius", "0"], ["margin", "0"]]], [".hl-keyword", null, 1e3, [["color", "var(--mauve)"]]], [".hl-string", null, 1e3, [["color", "var(--green)"]]], [".hl-number", null, 1e3, [["color", "var(--peach)"]]], [".hl-function", null, 1e3, [["color", "var(--blue)"]]], [".hl-type", null, 1e3, [["color", "var(--yellow)"]]], [".hl-tag", null, 1e3, [["color", "var(--teal)"]]], [".hl-comment", null, 1e3, [["color", "var(--overlay-1)"], ["font-style", "italic"]]], [".message__markdown ul, .message__markdown ol", null, 1e3, [["margin", ".3em 0 .5em 1.3em"], ["padding", "0"]]], [".message__markdown li", null, 1e3, [["margin-bottom", ".2em"]]], [".message__markdown code", null, 1e3, [["background", "var(--surface-0)"], ["border-radius", ".25rem"], ["padding", ".1em .35em"], ["font-family", "ui-monospace, SFMono-Regular, SF Mono, Menlo, Consolas, monospace"], ["font-size", ".88em"]]], [".message__markdown pre", null, 1e3, [["background", "var(--surface-0)"], ["border-radius", "var(--radius)"], ["margin", ".4em 0"], ["padding", ".6rem .75rem"], ["position", "relative"], ["overflow-x", "auto"]]], [".message__markdown pre code", null, 1e3, [["background", "none"], ["border", "none"], ["padding", "0"], ["font-size", ".85em"]]], [".message__markdown a", null, 1e3, [["color", "var(--accent)"], ["text-decoration", "underline"]]], [".message__markdown blockquote", null, 1e3, [["border-left", "3px solid var(--overlay-0)"], ["color", "var(--subtext-0)"], ["margin", ".4em 0"], ["padding", ".1em .6em"]]], [".message__markdown hr", null, 1e3, [["border", "none"], ["border-top", "1px solid var(--overlay-0)"], ["margin", ".75em 0"]]], [".file-markdown", null, 1e3, [["overflow-wrap", "anywhere"]]], [".file-markdown img", null, 1e3, [["max-width", "100%"]]], [".file-markdown table", null, 1e3, [["border-collapse", "collapse"], ["margin", ".4em 0"], ["display", "block"], ["overflow-x", "auto"]]], [".file-markdown th, .file-markdown td", null, 1e3, [["border", "1px solid var(--overlay-0)"], ["padding", ".2em .5em"]]], [".file-markdown .md-placeholder", null, 1e3, [["color", "var(--subtext-0)"], ["border", "1px dashed var(--overlay-0)"], ["border-radius", ".25rem"], ["padding", ".05em .35em"], ["font-size", ".9em"]]], [".terminal", null, 1e3, [["min-width", "0"], ["min-height", "0"], ["padding", "var(--terminal-padding, 0)"], ["opacity", "var(--terminal-opacity, 1)"], ["flex", "1"], ["display", "flex"], ["position", "relative"]]], [".terminal__surface", null, 1e3, [["flex", "1"], ["min-width", "0"], ["min-height", "0"], ["overflow", "hidden"]]], [".terminal__surface .xterm", null, 1e3, [["height", "100%"]]], [".terminal__surface .xterm:not(.allow-transparency) .xterm-viewport", null, 1e3, [["background-color", "#0000"]]], [".terminal__surface .xterm-scrollable-element", null, 1e3, [["position", "static", 1]]], [".terminal__surface .xterm-decoration-overview-ruler, .no-pane-scrollbars .terminal__surface .xterm-scrollable-element > .xterm-scrollbar", null, 1e3, [["display", "none"]]], [".terminal--persistent", null, 1e3, [["flex-direction", "column"]]], [".terminal__toolbar", null, 1e3, [["color", "var(--subtext-0)"], ["align-items", "center"], ["gap", ".5rem"], ["padding", ".25rem 1.5rem .25rem .5rem"], ["font-size", ".8rem"], ["display", "flex"]]], [".terminal__toolbar button", null, 1e3, [["border-radius", "var(--radius)"], ["min-height", "32px"], ["color", "var(--text)"], ["background", "var(--surface-0)"], ["border", "0"], ["padding", ".25rem .5rem"]]], [".terminal__toolbar--overlay", null, 1e3, [["z-index", "2"], ["border-radius", "var(--radius)"], ["background", "var(--surface-1)"], ["padding", ".2rem .3rem .2rem .6rem"], ["position", "absolute"], ["top", ".4rem"], ["right", ".9rem"], ["box-shadow", "0 2px 8px #00000040"]]], [".terminal__connection", null, 1e3, [["margin-right", "auto"]]], [".terminal__toolbar button:disabled", null, 1e3, [["opacity", ".5"]]], [".terminal__notice", null, 1e3, [["color", "var(--subtext-0)"], ["padding", ".75rem"], ["font-size", ".85rem"]]], [".app--mobile .terminal__toolbar button", null, 1e3, [["min-height", "44px"]]], [".app--mobile .terminal__connection", null, 1e3, [["display", "none"]]], [".app--mobile .terminal__toolbar", null, 1e3, [["padding-right", ".5rem"]]], [".terminal__exited", null, 1e3, [["background", "var(--surface-1)"], ["border-radius", "var(--radius)"], ["color", "var(--subtext-0)"], ["padding", ".35rem .75rem"], ["font-size", ".85rem"], ["position", "absolute"], ["bottom", ".75rem"], ["left", "50%"], ["transform", "translateX(-50%)"]]], [".terminal__exited--cli", null, 1e3, [["background", "var(--panel-bg)"], ["flex-direction", "column"], ["align-items", "center"], ["gap", ".6rem"], ["padding", ".9rem 1.1rem"], ["display", "flex"], ["top", "50%"], ["bottom", "auto"], ["transform", "translate(-50%, -50%)"], ["box-shadow", "0 6px 24px #00000059"]]], [".terminal__exited-actions", null, 1e3, [["gap", ".5rem"], ["display", "flex"]]], [".terminal__cli-error", null, 1e3, [["background", "var(--red)"], ["position", "absolute"], ["bottom", ".75rem"], ["left", "50%"], ["transform", "translateX(-50%)"]]], [".terminal__cli-error", null, 1e3, [["background", "color-mix(in srgb, var(--red) 20%, var(--panel-bg))"]]], [".terminal__cli-error", null, 1e3, [["border-radius", "var(--radius)"], ["color", "var(--red)"], ["text-align", "center"], ["white-space", "pre-wrap"], ["word-break", "break-word"], ["max-width", "90%"], ["padding", ".35rem .75rem"], ["font-size", ".85rem"]]], [".mobile-pane-shell__content > .chat, .mobile-pane-shell__content > .terminal, .mobile-pane-shell__content > .workspace-files, .mobile-pane-shell__content > .workspace-git", null, 1e3, [["flex", "1"], ["width", "100%"], ["min-width", "0"], ["height", "100%"], ["min-height", "0"]]], [".terminal__host", null, 1e3, [["width", "100%"], ["height", "100%"], ["overflow", "hidden"]]], [".workspace-git", null, 1e3, [["--git-border", "var(--overlay-0)"]]], [".workspace-git", null, 1e3, [["--git-border", "color-mix(in srgb, var(--overlay-0) 72%, transparent)"]]], [".workspace-git", null, 1e3, [["--git-muted", "var(--subtext-0)"], ["width", "100%"], ["min-width", "0"], ["height", "100%"], ["min-height", "0"], ["color", "var(--text)"], ["background", "var(--workspace-tools-bg, var(--panel-bg))"], ["flex-direction", "column"], ["font-size", ".78rem"], ["display", "flex"], ["position", "relative"], ["overflow", "hidden"], ["container-type", "inline-size"]]], [".workspace-git button, .workspace-git input, .workspace-git textarea", null, 1e3, [["font", "inherit"]]], [".workspace-git button", null, 1e3, [["cursor", "pointer"]]], ['.workspace-git button:focus-visible, .workspace-git input:focus-visible, .workspace-git textarea:focus-visible, .workspace-git [role="button"]:focus-visible', null, 1e3, [["outline", "2px solid var(--accent)"], ["outline-offset", "1px"]]], [".workspace-git__diff", null, 1e3, [["container-type", "inline-size"]]], [".workspace-git__line-comment-thread", null, 1e3, [["max-width", "max(0px, min(42rem, 100cqi - 6.9rem))"], ["position", "sticky"], ["left", "0"]]], [".workspace-git__comment-composer", null, 1e3, [["max-width", "max(0px, 100cqi - 1.4rem)"], ["position", "sticky"], ["left", "0"]]], [".workspace-git__line-comment-thread", ["(max-width: 700px)"], 1e3, [["max-width", "max(0px, 100cqi - 5.6rem)"]]], [".dockview-group-action--split-session", null, 1e3, [["font-size", "13px"]]], [".session-split-popover", null, 1e3, [["display", "flex"], ["flex-direction", "column"], ["background", "var(--surface-1)"], ["border-radius", "var(--radius)"], ["box-shadow", "0 8px 24px rgba(0, 0, 0, 0.45)"], ["padding", "4px"], ["font-size", "12.5px"], ["color", "var(--text)"], ["overflow", "hidden"]]], [".session-split-popover__header", null, 1e3, [["padding", "6px 8px 4px"], ["font-size", "11px"], ["text-transform", "uppercase"], ["letter-spacing", "0.04em"], ["color", "var(--subtext-0)"]]], [".session-split-popover__empty", null, 1e3, [["padding", "8px"], ["color", "var(--subtext-0)"]]], [".session-split-popover__list", null, 1e3, [["overflow-y", "auto"]]], [".session-split-popover__item", null, 1e3, [["display", "flex"], ["flex-direction", "column"], ["align-items", "flex-start"], ["gap", "1px"], ["width", "100%"], ["padding", "6px 8px"], ["border", "none"], ["border-radius", "4px"], ["background", "transparent"], ["color", "inherit"], ["text-align", "left"], ["cursor", "grab"]]], [".session-split-popover__item:hover", null, 1e3, [["background", "var(--surface-0)"]]], [".session-split-popover__item-title", null, 1e3, [["font-weight", "500"], ["white-space", "nowrap"], ["overflow", "hidden"], ["text-overflow", "ellipsis"], ["max-width", "100%"]]], [".session-split-popover__item-cwd", null, 1e3, [["font-size", "11px"], ["color", "var(--subtext-0)"], ["white-space", "nowrap"], ["overflow", "hidden"], ["text-overflow", "ellipsis"], ["max-width", "100%"]]], [".session-split-popover__item-badge", null, 1e3, [["align-self", "flex-end"], ["font-size", "10px"], ["color", "var(--accent)"], ["margin-top", "-14px"]]], [".inactive-session-pane", null, 1e3, [["display", "flex"], ["flex-direction", "column"], ["align-items", "center"], ["justify-content", "center"], ["gap", "10px"], ["height", "100%"], ["padding", "24px"], ["text-align", "center"], ["color", "var(--subtext-0)"]]], [".inactive-session-pane__title", null, 1e3, [["font-size", "14px"], ["font-weight", "500"], ["color", "var(--text)"]]], [".inactive-session-pane__cwd", null, 1e3, [["font-size", "12px"], ["color", "var(--subtext-0)"], ["word-break", "break-all"]]], [".inactive-session-pane__note", null, 1e3, [["font-size", "12px"], ["max-width", "320px"], ["line-height", "1.5"]]], [".inactive-session-pane__switch", null, 1e3, [["margin-top", "4px"], ["padding", "6px 14px"], ["border-radius", "var(--radius)"], ["border", "0"], ["background", "var(--surface-0)"], ["color", "var(--text)"], ["cursor", "pointer"], ["font-size", "12.5px"]]], [".inactive-session-pane__switch:hover", null, 1e3, [["background", "var(--surface-1)"]]]], skipped: { "@supports evaluated false": 2, "@keyframes": 9 }, digest: "e41c6273bd434111" };
//! The app's compiled stylesheet as a table (`build.mjs` writes it from Vite + Tailwind's output and bundles it as
//! `virtual:perch-css-table`), parsed once on first use.
const ul = globalThis[Symbol.for("perch.styleSheets")] ??= /* @__PURE__ */ new Map();
let er = null;
function Sv() {
  return er || (er = cl.digest && ul.get(cl.digest) || new Db(cl), cl.digest && !ul.has(cl.digest) && (ul.size >= 4 && ul.delete(ul.keys().next().value), ul.set(cl.digest, er)), er);
}
//! The React renderer: React 19 through `react-reconciler` onto the retained host tree of `dom.mjs`, so a stock
//! screen's unchanged source (`useRef`, `createPortal(..., document.body)`, `event.currentTarget.closest(...)`)
//! runs as it does in the page. After every commit the tree is described for the engine (`describe.mjs`) and handed
//! to `perch.render(description)`.
//!
//! The engine talks back through the handle `mount` returns: `dispatch(id, type, init)` runs a DOM event through
//! the tree (capture on `window`, `document` and the ancestors, the target, then bubble, with React's `on<Type>`
//! and `on<Type>Capture` props at their element), `hover(id, on)`, `focus(id)` and `blur()` (the keyboard gone
//! elsewhere) set the interaction state the cascade reads for group variants, and `flush()` runs pending effects. An
//! event is a discrete update: React commits it before `dispatch` returns.
let ca = pl.NoEventPriority;
function Ev(n, a) {
  const r = /* @__PURE__ */ new Set([...Object.keys(n), ...Object.keys(a)]);
  for (const i of r) {
    if (i === "children") continue;
    const o = n[i], u = a[i];
    if (!(o === u || typeof o == "function" && typeof u == "function") && !(i === "style" && o && u && typeof o == "object" && typeof u == "object" && [.../* @__PURE__ */ new Set([...Object.keys(o), ...Object.keys(u)])].every((d) => o[d] === u[d])))
      return !0;
  }
  return !1;
}
const zv = (n) => !n.props.disabled && (/^(button|input|select|textarea)$/.test(n.tagName) || n.tagName === "a" && n.props.href != null || n.props.tabIndex != null);
function cm(n, a) {
  for (const r of P0(a.dangerouslySetInnerHTML?.__html, n.ownerDocument) ?? []) n.appendChild(r);
  return n;
}
const bp = {
  rendererPackageName: "perch-native",
  rendererVersion: "1.0.0",
  supportsMutation: !0,
  supportsPersistence: !1,
  supportsHydration: !1,
  supportsMicrotasks: !0,
  supportsResources: !1,
  supportsSingletons: !1,
  supportsTestSelectors: !1,
  isPrimaryRenderer: !0,
  noTimeout: -1,
  NotPendingTransition: null,
  HostTransitionContext: null,
  scheduleTimeout: (n, a) => setTimeout(n, a),
  cancelTimeout: (n) => clearTimeout(n),
  scheduleMicrotask: (n) => queueMicrotask(n),
  // React works on one root at a time, whichever screen's call it runs in: the host runs it as that root's screen.
  getRootHostContext: (n) => (n.ownerDocument?.perch?.enter?.(), null),
  getChildHostContext: (n) => n,
  getPublicInstance: (n) => n,
  prepareForCommit: (n) => (n.ownerDocument?.perch?.enter?.(), null),
  resetAfterCommit: (n) => n.ownerDocument?.afterCommit?.(),
  preparePortalMount: () => {
  },
  createInstance: (n, a, r) => cm(new le(n, a, r.ownerDocument), a),
  createTextInstance: (n, a) => new Fi(n),
  appendInitialChild: (n, a) => {
    n.appendChild(a);
  },
  // `autoFocus` focuses the element once it is in the tree, as React DOM does.
  finalizeInitialChildren: (n, a, r) => !!r.autoFocus,
  shouldSetTextContent: () => !1,
  appendChild: (n, a) => {
    n.appendChild(a);
  },
  appendChildToContainer: (n, a) => {
    n.appendChild(a);
  },
  insertBefore: (n, a, r) => {
    n.insertBefore(a, r);
  },
  insertInContainerBefore: (n, a, r) => {
    n.insertBefore(a, r);
  },
  removeChild: (n, a) => {
    n.removeChild(a);
  },
  removeChildFromContainer: (n, a) => {
    n.removeChild(a);
  },
  clearContainer: (n) => {
    for (const a of [...n.childNodes]) n.removeChild(a);
  },
  commitUpdate: (n, a, r, i) => {
    if (n.props = i, n.inline) for (const o of Object.keys(n.inline)) r.style?.[o] !== i.style?.[o] && delete n.inline[o];
    if (r.dangerouslySetInnerHTML?.__html !== i.dangerouslySetInnerHTML?.__html) {
      for (const o of [...n.childNodes]) n.removeChild(o);
      cm(n, i);
    }
    r.open !== i.open && delete n.opened, Ev(r, i) && n.touch();
  },
  commitTextUpdate: (n, a, r) => {
    n.data = String(r);
  },
  commitMount: (n) => {
    n.focus();
  },
  resetTextContent: () => {
  },
  hideInstance: (n) => {
    n.hidden = !0, n.touch();
  },
  unhideInstance: (n) => {
    n.hidden = !1, n.touch();
  },
  hideTextInstance: (n) => {
    n.hidden = !0;
  },
  unhideTextInstance: (n) => {
    n.hidden = !1;
  },
  detachDeletedInstance: () => {
  },
  beforeActiveInstanceBlur: () => {
  },
  afterActiveInstanceBlur: () => {
  },
  getInstanceFromNode: () => null,
  getInstanceFromScope: () => null,
  prepareScopeUpdate: () => {
  },
  setCurrentUpdatePriority: (n) => {
    ca = n;
  },
  getCurrentUpdatePriority: () => ca,
  resolveUpdatePriority: () => ca !== pl.NoEventPriority ? ca : pl.DefaultEventPriority,
  resolveEventType: () => null,
  resolveEventTimeStamp: () => -1.1,
  shouldAttemptEagerTransition: () => !1,
  trackSchedulerEvent: () => {
  },
  requestPostPaintCallback: () => {
  },
  maySuspendCommit: () => !1,
  maySuspendCommitOnUpdate: () => !1,
  maySuspendCommitInSyncRender: () => !1,
  preloadInstance: () => !0,
  startSuspendingCommit: () => null,
  suspendInstance: () => {
  },
  waitForCommitToBeReady: () => null,
  getSuspendedCommitReason: () => null,
  resetFormInstance: () => {
  },
  bindToConsole: (n, a) => Function.prototype.bind.call(console[n], console, ...a)
};
let Se = ep(bp), mc = 0;
function um() {
  Se.isAlreadyRendering() && (xb.unstable_recoverFromCut?.(), Se = ep(bp), mc += 1, ca = pl.NoEventPriority);
}
const pr = (n, a, r = null) => Se.createPortal(n, a, null, r), Nv = {
  click: "onClick",
  dblclick: "onDoubleClick",
  contextmenu: "onContextMenu",
  mousedown: "onMouseDown",
  mouseup: "onMouseUp",
  mousemove: "onMouseMove",
  pointerdown: "onPointerDown",
  pointerup: "onPointerUp",
  pointermove: "onPointerMove",
  pointercancel: "onPointerCancel",
  keydown: "onKeyDown",
  keyup: "onKeyUp",
  focus: "onFocus",
  blur: "onBlur",
  input: "onInput",
  change: "onChange",
  submit: "onSubmit",
  scroll: "onScroll"
}, Tv = /* @__PURE__ */ new Set(["click", "dblclick", "mousedown", "mouseup"]), Cv = /* @__PURE__ */ new Set(["button", "input", "select", "textarea", "fieldset"]), Mv = (n) => {
  for (let a = n; a instanceof le; a = a.parentNode) if (a.props.disabled && Cv.has(a.tagName)) return !0;
  return !1;
};
class dm {
  constructor(a, r, i) {
    Object.assign(this, { clientX: 0, clientY: 0, button: 0, buttons: 0, pointerType: "mouse", key: "", code: "", shiftKey: !1, metaKey: !1, ctrlKey: !1, altKey: !1, repeat: !1, isComposing: !1, keyCode: 0 }, r), this.type = a, this.target = i, this.currentTarget = null, this.defaultPrevented = !1, this.propagationStopped = !1, this.timeStamp = Date.now();
  }
  get nativeEvent() {
    return this;
  }
  preventDefault() {
    this.defaultPrevented = !0;
  }
  stopPropagation() {
    this.propagationStopped = !0;
  }
  stopImmediatePropagation() {
    this.propagationStopped = !0;
  }
  isDefaultPrevented() {
    return this.defaultPrevented;
  }
  isPropagationStopped() {
    return this.propagationStopped;
  }
  persist() {
  }
}
function aa(n, a, r) {
  a.currentTarget = n;
  for (const { type: i, listener: o, capture: u } of [...n.listeners ?? []])
    i === a.type && u === r && o.call(n, a);
  if (n instanceof le) {
    const i = Nv[a.type], o = i && n.props[r ? `${i}Capture` : i];
    typeof o == "function" && o(a);
  }
}
function k2(n, a, r = {}) {
  const { document: i, window: o, globals: u } = lb(n), f = new le("div", { id: "root", style: r.container ?? {} }, i);
  i.body.appendChild(f);
  const d = [];
  let p = null;
  const v = () => [i, o].map((w) => w.listeners.map((x) => `${x.type}:${x.capture}`).sort().join(",")).join("|");
  let g = "";
  const b = {}, h = `m${Math.random().toString(36).slice(2, 10)}:`;
  let S = 0, C = -1;
  i.measureKey = (w) => h + w.id, i.stale = () => C !== S, i.computed = (w) => {
    if (!b.cascade || !b.top) return null;
    const x = [];
    for (let z = w; z instanceof le && z !== i.body; z = z.parentNode) x.unshift(z);
    let k = b.top;
    for (const z of x) k = b.cascade.compute(z, k);
    return k.values;
  };
  const E = () => (S += 1, p = kv(i, n, Sv(), b, r.names), g = v(), n.render?.(p), p);
  um();
  const T = mc, L = () => (um(), T === mc), N = () => {
    L() && (Se.flushPassiveEffects(), Se.flushSyncWork(), v() !== g && (g = v(), p.document_events = gp(i)));
  };
  i.afterCommit = E;
  const D = (w) => {
    d.push(w), n.error?.(w);
  }, Z = Se.createContainer(f, pl.ConcurrentRoot, null, !1, null, "", D, D, D, null);
  Se.updateContainerSync(B.createElement(a, r.props ?? {}), Z, null, null), Se.flushSyncWork(), N();
  const J = (w) => {
    const x = (k) => {
      if (k.id === w) return k;
      for (const z of k.children) {
        const O = x(z);
        if (O) return O;
      }
      return null;
    };
    return x(i.documentElement);
  }, R = (w) => {
    if (!L()) return;
    const x = ca;
    ca = pl.DiscreteEventPriority;
    try {
      return w();
    } finally {
      ca = x, Se.flushSyncWork(), N();
    }
  }, y = {
    document: i,
    window: o,
    /** What `window`, `document` and `localStorage` read while this screen runs (`dom.mjs`'s `GLOBALS`). */
    globals: u,
    container: f,
    errors: d,
    /** The latest description (after the last commit or state change). */
    get description() {
      return p;
    },
    describe: E,
    /** Runs a DOM event of `type` at node `id`; false when the node is gone. */
    dispatch(w, x, k = {}) {
      const z = typeof w == "string" ? J(w) : w;
      if (!z || Tv.has(x) && Mv(z)) return !1;
      const O = new dm(x, k, z), q = [];
      for (let j = z; j; j = x === "scroll" ? null : j.parentNode) q.push(j);
      const H = [...q, i, o];
      R(() => {
        for (let j = H.length - 1; j > 0 && !O.propagationStopped; j--) aa(H[j], O, !0);
        O.propagationStopped || (aa(z, O, !0), O.propagationStopped || aa(z, O, !1));
        for (let j = 1; j < H.length && !O.propagationStopped; j++) aa(H[j], O, !1);
      });
      const V = x === "click" && !O.defaultPrevented ? ic(z) : null;
      if (V && y.dispatch(V, "submit", {}), x === "click" && !O.defaultPrevented) {
        const j = z.closest?.("summary"), G = j?.parentElement;
        G?.tagName === "details" && G.children.find(($) => $.tagName === "summary") === j && (G.opened = !G.open, G.touch(), E());
      }
      if (x === "click" && !O.defaultPrevented)
        for (let j = z; j; j = j.parentNode) {
          if (j.tagName !== "a") continue;
          const G = j.props?.href;
          typeof G == "string" && /^https:\/\/\S+$/.test(G) && n.openLink?.(G);
          break;
        }
      return !O.defaultPrevented;
    },
    /** A press outside an overlay, as the page's document and window hear it: `id` (else the body) is the event's
     * target, but only listeners on `document` and `window` run. The element's own handlers wait for its own press,
     * which follows (GPUI calls an outside listener first), so they run once. */
    dispatchOutside(w, x, k = {}) {
      const z = new dm(x, k, (typeof w == "string" ? J(w) : w) ?? i.body);
      R(() => {
        aa(o, z, !0), z.propagationStopped || aa(i, z, !0), z.propagationStopped || aa(i, z, !1), z.propagationStopped || aa(o, z, !1);
      });
    },
    /** Whether the source listens for `type` on `window` or `document` (a page recording a key press does). */
    listensFor: (w) => [i, o].some((x) => x.listeners.some((k) => k.type === w)),
    /** A key pressed while the screen has the keyboard (`init`: the DOM's `key`, modifiers, `repeat`), at the
     * focused element. When nothing prevented it and that element is a text field, the key edits the field as a
     * browser would: a character is typed at the end (or replaces the text when all of it is selected), Backspace
     * deletes the last one, and the field gets `input` and `change` events with its new `value`. Returns whether the
     * source took the key (prevented it, or a field changed). */
    key(w) {
      const x = i.activeElement && i.activeElement !== i.body ? i.activeElement : i.body;
      if (!y.dispatch(x, "keydown", w)) return !0;
      const z = w.key === "Enter" && !w.isComposing ? ic(x, !0) : null;
      if (z)
        return y.dispatch(z, "submit", {}), !0;
      if (!Im(x) || x.props.disabled || x.props.readOnly) return !1;
      if ((w.ctrlKey || w.metaKey) && !w.altKey && !w.shiftKey && w.key.toLowerCase() === "a")
        return x.selectedAll = !0, !0;
      if (w.ctrlKey || w.metaKey) return !1;
      const O = x.selectedAll;
      x.selectedAll = !1;
      const q = x.value, V = w.key === "Backspace" || O && w.key === "Delete" ? O ? "" : q.slice(0, -1) : [...w.key].length === 1 ? (O ? "" : q) + w.key : q;
      return V === q ? !1 : (x.value = V, y.dispatch(x, "input", { data: w.key }), y.dispatch(x, "change", {}), x.props.value !== void 0 && delete x.edit, x.touch(), E(), !0);
    },
    /** The id of the innermost element whose last known box (measured, or recorded at a press) holds the window
     * point (`x`, `y`), or null. A press outside an overlay reaches the document before the element beneath it is
     * pressed (GPUI calls an outside listener first), so this is how the document's press names its target. */
    targetAt(w, x) {
      let k = null, z = 1 / 0;
      const O = i.perch?.bounds, q = (V) => (V.measured && typeof O == "function" && i.measureKey ? O(i.measureKey(V)) : null) ?? V.bounds, H = (V) => {
        const j = q(V);
        j && j.width > 0 && j.height > 0 && w >= j.x && w < j.x + j.width && x >= j.y && x < j.y + j.height && j.width * j.height <= z && (k = V, z = j.width * j.height);
        for (const G of V.children ?? []) H(G);
      };
      return H(i.documentElement), k?.id ?? null;
    },
    /** The engine's box for node `id` (window coordinates, logical px), for `getBoundingClientRect`. */
    setBounds(w, x) {
      const k = J(w);
      k && (k.bounds = { x: x.x, y: x.y, width: x.width, height: x.height });
    },
    /** A click on a check box or radio button (`id`): the `click` event, then, unless the source prevented it, the
     * box ticked as a browser ticks it (a radio button only on), with `input` and `change` events. */
    toggle(w) {
      const x = J(w);
      if (!x || x.props.disabled || !y.dispatch(w, "click", { button: 0, detail: 1 })) return;
      const k = x.props.type === "radio";
      k && x.checked || (x.checked = k ? !0 : !x.checked, y.dispatch(w, "input", {}), y.dispatch(w, "change", {}), x.props.checked !== void 0 && delete x.ticked, x.touch(), E());
    },
    /** A left click as the engine reports one: press then release on the same node. */
    click(w, x = {}) {
      const k = { button: 0, buttons: 1, pointerType: "mouse", ...x };
      for (const z of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) y.dispatch(w, z, k);
    },
    /** The pointer entered (`on`) or left node `id` (one the description marks `track_hover`): its `:hover` state,
     * which a descendant's group variant reads. The element's own `hover:` styles are the engine's hover style. */
    /** Whether the pointer is over node `id`, as `hover` last said. */
    hovered: (w) => !!J(w)?.state.hover,
    hover(w, x) {
      const k = J(w);
      !k || k.state.hover === x || (k.state.hover = x, k.touch(), E());
    },
    focus(w) {
      const x = J(w);
      x && (R(() => {
        const k = i.activeElement;
        k && k !== x && k !== i.body && y.dispatch(k, "blur"), i.focus(x), y.dispatch(x, "focus");
      }), E());
    },
    /** The keyboard left the screen (a press on a terminal): its focused element loses the focus and gets `blur`, as
     * a page's field does when the focus moves out of it, so a field that ends on blur (a rename) ends. */
    blur() {
      const w = i.activeElement;
      !w || w === i.body || (R(() => {
        y.dispatch(w, "blur"), i.blur(w);
      }), E());
    },
    /** A press at node `id` that nothing prevented: the browser's default focuses the element pressed. Only an element
     * that listens for keys (`onKeyDown`) is focused, so a press elsewhere leaves the keyboard where it was; the focus
     * is not `:focus-visible`, as after a pointer press in a browser. */
    // ponytail: a browser focuses every focusable element pressed; here only one with its own key handler, so a
    // screen's ordinary buttons do not take the keyboard from a terminal.
    pressFocus(w) {
      let k = typeof w == "string" ? J(w) : w;
      for (; k && !(k instanceof le && typeof k.props.onKeyDown == "function" && zv(k)); ) k = k.parentNode;
      !k || k === i.activeElement || (y.focus(k.id), k.state.pointerFocus = !0, k.touch(), E());
    },
    /** The engine is drawing the latest description: the boxes measured in this frame's layout are the tree's.
     * Returns whether effects wait for that layout (`measured`); run them with `retry` once the frame is drawn. */
    drawing() {
      return C = S, i.retries.length > 0;
    },
    /** Runs the effects that waited for a fresh layout. */
    retry() {
      const w = i.retries.splice(0);
      for (const x of w) x();
    },
    /** Runs effects React has scheduled (the engine calls it after a frame). */
    flush: N,
    /** React was replaced since this tree was mounted (`fresh`): the tree is to be mounted again. */
    dead: () => !L(),
    update(w) {
      L() && (Se.updateContainerSync(B.createElement(a, w ?? {}), Z, null, null), Se.flushSyncWork(), N());
    },
    unmount() {
      L() && (Se.updateContainerSync(null, Z, null, null), Se.flushSyncWork(), Se.flushPassiveEffects()), i.afterCommit = null, i.retries.length = 0, n.forgetBounds?.(h);
    }
  };
  return y;
}
//! `react-dom` for a screen on the native renderer: `createPortal` (into `document.body`, the overlay layer) and
//! `flushSync`. Nothing of the browser renderer.
const Pi = (n) => Se.flushSyncFromReconciler(n), Av = { createPortal: pr, flushSync: Pi }, S2 = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.defineProperty({
  __proto__: null,
  createPortal: pr,
  default: Av,
  flushSync: Pi
}, Symbol.toStringTag, { value: "Module" }));
function vp(n) {
  var a, r, i = "";
  if (typeof n == "string" || typeof n == "number") i += n;
  else if (typeof n == "object") if (Array.isArray(n)) {
    var o = n.length;
    for (a = 0; a < o; a++) n[a] && (r = vp(n[a])) && (i && (i += " "), i += r);
  } else for (r in n) n[r] && (i && (i += " "), i += r);
  return i;
}
function yp() {
  for (var n, a, r = 0, i = "", o = arguments.length; r < o; r++) (n = arguments[r]) && (a = vp(n)) && (i && (i += " "), i += a);
  return i;
}
const jv = (n, a) => {
  const r = new Array(n.length + a.length);
  for (let i = 0; i < n.length; i++)
    r[i] = n[i];
  for (let i = 0; i < a.length; i++)
    r[n.length + i] = a[i];
  return r;
}, Ov = (n, a) => ({
  classGroupId: n,
  validator: a
}), xp = (n = /* @__PURE__ */ new Map(), a = null, r) => ({
  nextPart: n,
  validators: a,
  classGroupId: r
}), Xi = "-", fm = [], Rv = "arbitrary..", Dv = (n) => {
  const a = Bv(n), {
    conflictingClassGroups: r,
    conflictingClassGroupModifiers: i
  } = n;
  return {
    getClassGroupId: (f) => {
      if (f.startsWith("[") && f.endsWith("]"))
        return Hv(f);
      const d = f.split(Xi), p = d[0] === "" && d.length > 1 ? 1 : 0;
      return wp(d, p, a);
    },
    getConflictingClassGroupIds: (f, d) => {
      if (d) {
        const p = i[f], v = r[f];
        return p ? v ? jv(v, p) : p : v || fm;
      }
      return r[f] || fm;
    }
  };
}, wp = (n, a, r) => {
  if (n.length - a === 0)
    return r.classGroupId;
  const o = n[a], u = r.nextPart.get(o);
  if (u) {
    const v = wp(n, a + 1, u);
    if (v) return v;
  }
  const f = r.validators;
  if (f === null)
    return;
  const d = a === 0 ? n.join(Xi) : n.slice(a).join(Xi), p = f.length;
  for (let v = 0; v < p; v++) {
    const g = f[v];
    if (g.validator(d))
      return g.classGroupId;
  }
}, Hv = (n) => n.slice(1, -1).indexOf(":") === -1 ? void 0 : (() => {
  const a = n.slice(1, -1), r = a.indexOf(":"), i = a.slice(0, r);
  return i ? Rv + i : void 0;
})(), Bv = (n) => {
  const {
    theme: a,
    classGroups: r
  } = n;
  return Uv(r, a);
}, Uv = (n, a) => {
  const r = xp();
  for (const i in n) {
    const o = n[i];
    Hc(o, r, i, a);
  }
  return r;
}, Hc = (n, a, r, i) => {
  const o = n.length;
  for (let u = 0; u < o; u++) {
    const f = n[u];
    qv(f, a, r, i);
  }
}, qv = (n, a, r, i) => {
  if (typeof n == "string") {
    Lv(n, a, r);
    return;
  }
  if (typeof n == "function") {
    Gv(n, a, r, i);
    return;
  }
  Yv(n, a, r, i);
}, Lv = (n, a, r) => {
  const i = n === "" ? a : _p(a, n);
  i.classGroupId = r;
}, Gv = (n, a, r, i) => {
  if (Vv(n)) {
    Hc(n(i), a, r, i);
    return;
  }
  a.validators === null && (a.validators = []), a.validators.push(Ov(r, n));
}, Yv = (n, a, r, i) => {
  const o = Object.entries(n), u = o.length;
  for (let f = 0; f < u; f++) {
    const [d, p] = o[f];
    Hc(p, _p(a, d), r, i);
  }
}, _p = (n, a) => {
  let r = n;
  const i = a.split(Xi), o = i.length;
  for (let u = 0; u < o; u++) {
    const f = i[u];
    let d = r.nextPart.get(f);
    d || (d = xp(), r.nextPart.set(f, d)), r = d;
  }
  return r;
}, Vv = (n) => "isThemeGetter" in n && n.isThemeGetter === !0, Qv = (n) => {
  if (n < 1)
    return {
      get: () => {
      },
      set: () => {
      }
    };
  let a = 0, r = /* @__PURE__ */ Object.create(null), i = /* @__PURE__ */ Object.create(null);
  const o = (u, f) => {
    r[u] = f, a++, a > n && (a = 0, i = r, r = /* @__PURE__ */ Object.create(null));
  };
  return {
    get(u) {
      let f = r[u];
      if (f !== void 0)
        return f;
      if ((f = i[u]) !== void 0)
        return o(u, f), f;
    },
    set(u, f) {
      u in r ? r[u] = f : o(u, f);
    }
  };
}, pc = "!", mm = ":", Kv = [], pm = (n, a, r, i, o) => ({
  modifiers: n,
  hasImportantModifier: a,
  baseClassName: r,
  maybePostfixModifierPosition: i,
  isExternal: o
}), Xv = (n) => {
  const {
    prefix: a,
    experimentalParseClassName: r
  } = n;
  let i = (o) => {
    const u = [];
    let f = 0, d = 0, p = 0, v;
    const g = o.length;
    for (let E = 0; E < g; E++) {
      const T = o[E];
      if (f === 0 && d === 0) {
        if (T === mm) {
          u.push(o.slice(p, E)), p = E + 1;
          continue;
        }
        if (T === "/") {
          v = E;
          continue;
        }
      }
      T === "[" ? f++ : T === "]" ? f-- : T === "(" ? d++ : T === ")" && d--;
    }
    const b = u.length === 0 ? o : o.slice(p);
    let h = b, S = !1;
    b.endsWith(pc) ? (h = b.slice(0, -1), S = !0) : (
      /**
       * In Tailwind CSS v3 the important modifier was at the start of the base class name. This is still supported for legacy reasons.
       * @see https://github.com/dcastil/tailwind-merge/issues/513#issuecomment-2614029864
       */
      b.startsWith(pc) && (h = b.slice(1), S = !0)
    );
    const C = v && v > p ? v - p : void 0;
    return pm(u, S, h, C);
  };
  if (a) {
    const o = a + mm, u = i;
    i = (f) => f.startsWith(o) ? u(f.slice(o.length)) : pm(Kv, !1, f, void 0, !0);
  }
  if (r) {
    const o = i;
    i = (u) => r({
      className: u,
      parseClassName: o
    });
  }
  return i;
}, Zv = (n) => {
  const a = /* @__PURE__ */ new Map();
  return n.orderSensitiveModifiers.forEach((r, i) => {
    a.set(r, 1e6 + i);
  }), (r) => {
    const i = [];
    let o = [];
    for (let u = 0; u < r.length; u++) {
      const f = r[u], d = f[0] === "[", p = a.has(f);
      d || p ? (o.length > 0 && (o.sort(), i.push(...o), o = []), i.push(f)) : o.push(f);
    }
    return o.length > 0 && (o.sort(), i.push(...o)), i;
  };
}, Jv = (n) => ({
  cache: Qv(n.cacheSize),
  parseClassName: Xv(n),
  sortModifiers: Zv(n),
  postfixLookupClassGroupIds: Wv(n),
  ...Dv(n)
}), Wv = (n) => {
  const a = /* @__PURE__ */ Object.create(null), r = n.postfixLookupClassGroups;
  if (r)
    for (let i = 0; i < r.length; i++)
      a[r[i]] = !0;
  return a;
}, $v = /\s+/, Fv = (n, a) => {
  const {
    parseClassName: r,
    getClassGroupId: i,
    getConflictingClassGroupIds: o,
    sortModifiers: u,
    postfixLookupClassGroupIds: f
  } = a, d = [], p = n.trim().split($v);
  let v = "";
  for (let g = p.length - 1; g >= 0; g -= 1) {
    const b = p[g], {
      isExternal: h,
      modifiers: S,
      hasImportantModifier: C,
      baseClassName: E,
      maybePostfixModifierPosition: T
    } = r(b);
    if (h) {
      v = b + (v.length > 0 ? " " + v : v);
      continue;
    }
    let L = !!T, N;
    if (L) {
      const y = E.substring(0, T);
      N = i(y);
      const w = N && f[N] ? i(E) : void 0;
      w && w !== N && (N = w, L = !1);
    } else
      N = i(E);
    if (!N) {
      if (!L) {
        v = b + (v.length > 0 ? " " + v : v);
        continue;
      }
      if (N = i(E), !N) {
        v = b + (v.length > 0 ? " " + v : v);
        continue;
      }
      L = !1;
    }
    const D = S.length === 0 ? "" : S.length === 1 ? S[0] : u(S).join(":"), Z = C ? D + pc : D, J = Z + N;
    if (d.indexOf(J) > -1)
      continue;
    d.push(J);
    const R = o(N, L);
    for (let y = 0; y < R.length; ++y) {
      const w = R[y];
      d.push(Z + w);
    }
    v = b + (v.length > 0 ? " " + v : v);
  }
  return v;
}, Iv = (...n) => {
  let a = 0, r, i, o = "";
  for (; a < n.length; )
    (r = n[a++]) && (i = kp(r)) && (o && (o += " "), o += i);
  return o;
}, kp = (n) => {
  if (typeof n == "string")
    return n;
  let a, r = "";
  for (let i = 0; i < n.length; i++)
    n[i] && (a = kp(n[i])) && (r && (r += " "), r += a);
  return r;
}, Pv = (n, ...a) => {
  let r, i, o, u;
  const f = (p) => {
    const v = a.reduce((g, b) => b(g), n());
    return r = Jv(v), i = r.cache.get, o = r.cache.set, u = d, d(p);
  }, d = (p) => {
    const v = i(p);
    if (v)
      return v;
    const g = Fv(p, r);
    return o(p, g), g;
  };
  return u = f, (...p) => u(Iv(...p));
}, t1 = [], oe = (n) => {
  const a = (r) => r[n] || t1;
  return a.isThemeGetter = !0, a.themeKey = n, a;
}, Sp = /^\[(?:(\w[\w-]*):)?(.+)\]$/i, Ep = /^\((?:(\w[\w-]*):)?(.+)\)$/i, e1 = /^\d+(?:\.\d+)?\/\d+(?:\.\d+)?$/, n1 = /^(\d+(\.\d+)?)?(xs|sm|md|lg|xl)$/, a1 = /\d+(%|px|r?em|[sdl]?v([hwib]|min|max)|pt|pc|in|cm|mm|cap|ch|ex|r?lh|cq(w|h|i|b|min|max))|\b(calc|min|max|clamp)\(.+\)|^0$/, l1 = /^(rgba?|hsla?|hwb|(ok)?(lab|lch)|color-mix|color|light-dark)\(.+\)$/, r1 = /^(inset_)?-?((\d+)?\.?(\d+)[a-z]+|0)_-?((\d+)?\.?(\d+)[a-z]+|0)/, i1 = /^(url|image|image-set|cross-fade|element|(repeating-)?(linear|radial|conic)-gradient)\(.+\)$/, la = (n) => e1.test(n), kt = (n) => !!n && !Number.isNaN(Number(n)), gn = (n) => !!n && Number.isInteger(Number(n)), Xs = (n) => n.endsWith("%") && kt(n.slice(0, -1)), On = (n) => n1.test(n), zp = () => !0, o1 = (n) => (
  // `colorFunctionRegex` check is necessary because color functions can have percentages in them which which would be incorrectly classified as lengths.
  // For example, `hsl(0 0% 0%)` would be classified as a length without this check.
  // I could also use lookbehind assertion in `lengthUnitRegex` but that isn't supported widely enough.
  a1.test(n) && !l1.test(n)
), Bc = () => !1, s1 = (n) => r1.test(n), c1 = (n) => i1.test(n), u1 = (n) => !ot(n) && !st(n), d1 = (n) => n.startsWith("@container") && (n[10] === "/" && n[11] !== void 0 || n[11] === "s" && n[16] !== void 0 && n.startsWith("-size/", 10) || n[11] === "n" && n[18] !== void 0 && n.startsWith("-normal/", 10)), f1 = (n) => da(n, Cp, Bc), ot = (n) => Sp.test(n), ja = (n) => da(n, Mp, o1), hm = (n) => da(n, x1, kt), m1 = (n) => da(n, jp, zp), p1 = (n) => da(n, Ap, Bc), gm = (n) => da(n, Np, Bc), h1 = (n) => da(n, Tp, c1), wi = (n) => da(n, Op, s1), st = (n) => Ep.test(n), nr = (n) => Ha(n, Mp), g1 = (n) => Ha(n, Ap), bm = (n) => Ha(n, Np), b1 = (n) => Ha(n, Cp), v1 = (n) => Ha(n, Tp), _i = (n) => Ha(n, Op, !0), y1 = (n) => Ha(n, jp, !0), da = (n, a, r) => {
  const i = Sp.exec(n);
  return i ? i[1] ? a(i[1]) : r(i[2]) : !1;
}, Ha = (n, a, r = !1) => {
  const i = Ep.exec(n);
  return i ? i[1] ? a(i[1]) : r : !1;
}, Np = (n) => n === "position" || n === "percentage", Tp = (n) => n === "image" || n === "url", Cp = (n) => n === "length" || n === "size" || n === "bg-size", Mp = (n) => n === "length", x1 = (n) => n === "number", Ap = (n) => n === "family-name", jp = (n) => n === "number" || n === "weight", Op = (n) => n === "shadow", w1 = () => {
  const n = oe("color"), a = oe("font"), r = oe("text"), i = oe("font-weight"), o = oe("tracking"), u = oe("leading"), f = oe("breakpoint"), d = oe("container"), p = oe("spacing"), v = oe("radius"), g = oe("shadow"), b = oe("inset-shadow"), h = oe("text-shadow"), S = oe("drop-shadow"), C = oe("blur"), E = oe("perspective"), T = oe("aspect"), L = oe("ease"), N = oe("animate"), D = () => ["auto", "avoid", "all", "avoid-page", "page", "left", "right", "column"], Z = () => [
    "center",
    "top",
    "bottom",
    "left",
    "right",
    "top-left",
    // Deprecated since Tailwind CSS v4.1.0, see https://github.com/tailwindlabs/tailwindcss/pull/17378
    "left-top",
    "top-right",
    // Deprecated since Tailwind CSS v4.1.0, see https://github.com/tailwindlabs/tailwindcss/pull/17378
    "right-top",
    "bottom-right",
    // Deprecated since Tailwind CSS v4.1.0, see https://github.com/tailwindlabs/tailwindcss/pull/17378
    "right-bottom",
    "bottom-left",
    // Deprecated since Tailwind CSS v4.1.0, see https://github.com/tailwindlabs/tailwindcss/pull/17378
    "left-bottom"
  ], J = () => [...Z(), st, ot], R = () => ["auto", "hidden", "clip", "visible", "scroll"], y = () => ["auto", "contain", "none"], w = () => [st, ot, p], x = () => [la, "full", "auto", ...w()], k = () => [gn, "none", "subgrid", st, ot], z = () => ["auto", {
    span: ["full", gn, st, ot]
  }, gn, st, ot], O = () => [gn, "auto", st, ot], q = () => ["auto", "min", "max", "fr", st, ot], H = () => ["start", "end", "center", "between", "around", "evenly", "stretch", "baseline", "center-safe", "end-safe"], V = () => ["start", "end", "center", "stretch", "center-safe", "end-safe"], j = () => ["auto", ...w()], G = () => [la, "auto", "full", "dvw", "dvh", "lvw", "lvh", "svw", "svh", "min", "max", "fit", ...w()], $ = () => [d, la, "screen", "full", "dvw", "lvw", "svw", "min", "max", "fit", ...w()], Q = () => [la, "screen", "full", "lh", "dvh", "lvh", "svh", "min", "max", "fit", ...w()], W = () => [n, st, ot], M = () => [...Z(), bm, gm, {
    position: [st, ot]
  }], F = () => ["no-repeat", {
    repeat: ["", "x", "y", "space", "round"]
  }], at = () => ["auto", "cover", "contain", b1, f1, {
    size: [st, ot]
  }], lt = () => [Xs, nr, ja], ut = () => [
    // Deprecated since Tailwind CSS v4.0.0
    "",
    "none",
    "full",
    v,
    st,
    ot
  ], ft = () => ["", kt, nr, ja], St = () => ["solid", "dashed", "dotted", "double"], $t = () => ["normal", "multiply", "screen", "overlay", "darken", "lighten", "color-dodge", "color-burn", "hard-light", "soft-light", "difference", "exclusion", "hue", "saturation", "color", "luminosity"], gt = () => [kt, Xs, bm, gm], rn = () => [
    // Deprecated since Tailwind CSS v4.0.0
    "",
    "none",
    C,
    st,
    ot
  ], on = () => ["none", kt, st, ot], be = () => ["none", kt, st, ot], Me = () => [kt, st, ot], sn = () => [la, "full", ...w()];
  return {
    cacheSize: 500,
    theme: {
      animate: ["spin", "ping", "pulse", "bounce"],
      aspect: ["video"],
      blur: [On],
      breakpoint: [On],
      color: [zp],
      container: [On],
      "drop-shadow": [On],
      ease: ["in", "out", "in-out"],
      font: [u1],
      "font-weight": ["thin", "extralight", "light", "normal", "medium", "semibold", "bold", "extrabold", "black"],
      "inset-shadow": [On],
      leading: ["none", "tight", "snug", "normal", "relaxed", "loose"],
      perspective: ["dramatic", "near", "normal", "midrange", "distant", "none"],
      radius: [On],
      shadow: [On],
      spacing: ["px", kt],
      text: [On],
      "text-shadow": [On],
      tracking: ["tighter", "tight", "normal", "wide", "wider", "widest"]
    },
    classGroups: {
      // --------------
      // --- Layout ---
      // --------------
      /**
       * Aspect Ratio
       * @see https://tailwindcss.com/docs/aspect-ratio
       */
      aspect: [{
        aspect: ["auto", "square", la, ot, st, T]
      }],
      /**
       * Container
       * @see https://tailwindcss.com/docs/container
       * @deprecated since Tailwind CSS v4.0.0
       */
      container: ["container"],
      /**
       * Container Type
       * @see https://tailwindcss.com/docs/responsive-design#container-queries
       */
      "container-type": [{
        "@container": ["", "normal", "size", st, ot]
      }],
      /**
       * Container Name
       * @see https://tailwindcss.com/docs/responsive-design#named-containers
       */
      "container-named": [d1],
      /**
       * Columns
       * @see https://tailwindcss.com/docs/columns
       */
      columns: [{
        columns: [kt, "auto", ot, st, d]
      }],
      /**
       * Break After
       * @see https://tailwindcss.com/docs/break-after
       */
      "break-after": [{
        "break-after": D()
      }],
      /**
       * Break Before
       * @see https://tailwindcss.com/docs/break-before
       */
      "break-before": [{
        "break-before": D()
      }],
      /**
       * Break Inside
       * @see https://tailwindcss.com/docs/break-inside
       */
      "break-inside": [{
        "break-inside": ["auto", "avoid", "avoid-page", "avoid-column"]
      }],
      /**
       * Box Decoration Break
       * @see https://tailwindcss.com/docs/box-decoration-break
       */
      "box-decoration": [{
        "box-decoration": ["slice", "clone"]
      }],
      /**
       * Box Sizing
       * @see https://tailwindcss.com/docs/box-sizing
       */
      box: [{
        box: ["border", "content"]
      }],
      /**
       * Display
       * @see https://tailwindcss.com/docs/display
       */
      display: ["block", "inline-block", "inline", "flex", "inline-flex", "table", "inline-table", "table-caption", "table-cell", "table-column", "table-column-group", "table-footer-group", "table-header-group", "table-row-group", "table-row", "flow-root", "grid", "inline-grid", "contents", "list-item", "hidden"],
      /**
       * Screen Reader Only
       * @see https://tailwindcss.com/docs/display#screen-reader-only
       */
      sr: ["sr-only", "not-sr-only"],
      /**
       * Floats
       * @see https://tailwindcss.com/docs/float
       */
      float: [{
        float: ["right", "left", "none", "start", "end"]
      }],
      /**
       * Clear
       * @see https://tailwindcss.com/docs/clear
       */
      clear: [{
        clear: ["left", "right", "both", "none", "start", "end"]
      }],
      /**
       * Isolation
       * @see https://tailwindcss.com/docs/isolation
       */
      isolation: ["isolate", "isolation-auto"],
      /**
       * Object Fit
       * @see https://tailwindcss.com/docs/object-fit
       */
      "object-fit": [{
        object: ["contain", "cover", "fill", "none", "scale-down"]
      }],
      /**
       * Object Position
       * @see https://tailwindcss.com/docs/object-position
       */
      "object-position": [{
        object: J()
      }],
      /**
       * Overflow
       * @see https://tailwindcss.com/docs/overflow
       */
      overflow: [{
        overflow: R()
      }],
      /**
       * Overflow X
       * @see https://tailwindcss.com/docs/overflow
       */
      "overflow-x": [{
        "overflow-x": R()
      }],
      /**
       * Overflow Y
       * @see https://tailwindcss.com/docs/overflow
       */
      "overflow-y": [{
        "overflow-y": R()
      }],
      /**
       * Overscroll Behavior
       * @see https://tailwindcss.com/docs/overscroll-behavior
       */
      overscroll: [{
        overscroll: y()
      }],
      /**
       * Overscroll Behavior X
       * @see https://tailwindcss.com/docs/overscroll-behavior
       */
      "overscroll-x": [{
        "overscroll-x": y()
      }],
      /**
       * Overscroll Behavior Y
       * @see https://tailwindcss.com/docs/overscroll-behavior
       */
      "overscroll-y": [{
        "overscroll-y": y()
      }],
      /**
       * Position
       * @see https://tailwindcss.com/docs/position
       */
      position: ["static", "fixed", "absolute", "relative", "sticky"],
      /**
       * Inset
       * @see https://tailwindcss.com/docs/top-right-bottom-left
       */
      inset: [{
        inset: x()
      }],
      /**
       * Inset Inline
       * @see https://tailwindcss.com/docs/top-right-bottom-left
       */
      "inset-x": [{
        "inset-x": x()
      }],
      /**
       * Inset Block
       * @see https://tailwindcss.com/docs/top-right-bottom-left
       */
      "inset-y": [{
        "inset-y": x()
      }],
      /**
       * Inset Inline Start
       * @see https://tailwindcss.com/docs/top-right-bottom-left
       * @todo class group will be renamed to `inset-s` in next major release
       */
      start: [{
        "inset-s": x(),
        /**
         * @deprecated since Tailwind CSS v4.2.0 in favor of `inset-s-*` utilities.
         * @see https://github.com/tailwindlabs/tailwindcss/pull/19613
         */
        start: x()
      }],
      /**
       * Inset Inline End
       * @see https://tailwindcss.com/docs/top-right-bottom-left
       * @todo class group will be renamed to `inset-e` in next major release
       */
      end: [{
        "inset-e": x(),
        /**
         * @deprecated since Tailwind CSS v4.2.0 in favor of `inset-e-*` utilities.
         * @see https://github.com/tailwindlabs/tailwindcss/pull/19613
         */
        end: x()
      }],
      /**
       * Inset Block Start
       * @see https://tailwindcss.com/docs/top-right-bottom-left
       */
      "inset-bs": [{
        "inset-bs": x()
      }],
      /**
       * Inset Block End
       * @see https://tailwindcss.com/docs/top-right-bottom-left
       */
      "inset-be": [{
        "inset-be": x()
      }],
      /**
       * Top
       * @see https://tailwindcss.com/docs/top-right-bottom-left
       */
      top: [{
        top: x()
      }],
      /**
       * Right
       * @see https://tailwindcss.com/docs/top-right-bottom-left
       */
      right: [{
        right: x()
      }],
      /**
       * Bottom
       * @see https://tailwindcss.com/docs/top-right-bottom-left
       */
      bottom: [{
        bottom: x()
      }],
      /**
       * Left
       * @see https://tailwindcss.com/docs/top-right-bottom-left
       */
      left: [{
        left: x()
      }],
      /**
       * Visibility
       * @see https://tailwindcss.com/docs/visibility
       */
      visibility: ["visible", "invisible", "collapse"],
      /**
       * Z-Index
       * @see https://tailwindcss.com/docs/z-index
       */
      z: [{
        z: [gn, "auto", st, ot]
      }],
      // ------------------------
      // --- Flexbox and Grid ---
      // ------------------------
      /**
       * Flex Basis
       * @see https://tailwindcss.com/docs/flex-basis
       */
      basis: [{
        basis: [la, "full", "auto", d, ...w()]
      }],
      /**
       * Flex Direction
       * @see https://tailwindcss.com/docs/flex-direction
       */
      "flex-direction": [{
        flex: ["row", "row-reverse", "col", "col-reverse"]
      }],
      /**
       * Flex Wrap
       * @see https://tailwindcss.com/docs/flex-wrap
       */
      "flex-wrap": [{
        flex: ["nowrap", "wrap", "wrap-reverse"]
      }],
      /**
       * Flex
       * @see https://tailwindcss.com/docs/flex
       */
      flex: [{
        flex: [kt, la, "auto", "initial", "none", ot]
      }],
      /**
       * Flex Grow
       * @see https://tailwindcss.com/docs/flex-grow
       */
      grow: [{
        grow: ["", kt, st, ot]
      }],
      /**
       * Flex Shrink
       * @see https://tailwindcss.com/docs/flex-shrink
       */
      shrink: [{
        shrink: ["", kt, st, ot]
      }],
      /**
       * Order
       * @see https://tailwindcss.com/docs/order
       */
      order: [{
        order: [gn, "first", "last", "none", st, ot]
      }],
      /**
       * Grid Template Columns
       * @see https://tailwindcss.com/docs/grid-template-columns
       */
      "grid-cols": [{
        "grid-cols": k()
      }],
      /**
       * Grid Column Start / End
       * @see https://tailwindcss.com/docs/grid-column
       */
      "col-start-end": [{
        col: z()
      }],
      /**
       * Grid Column Start
       * @see https://tailwindcss.com/docs/grid-column
       */
      "col-start": [{
        "col-start": O()
      }],
      /**
       * Grid Column End
       * @see https://tailwindcss.com/docs/grid-column
       */
      "col-end": [{
        "col-end": O()
      }],
      /**
       * Grid Template Rows
       * @see https://tailwindcss.com/docs/grid-template-rows
       */
      "grid-rows": [{
        "grid-rows": k()
      }],
      /**
       * Grid Row Start / End
       * @see https://tailwindcss.com/docs/grid-row
       */
      "row-start-end": [{
        row: z()
      }],
      /**
       * Grid Row Start
       * @see https://tailwindcss.com/docs/grid-row
       */
      "row-start": [{
        "row-start": O()
      }],
      /**
       * Grid Row End
       * @see https://tailwindcss.com/docs/grid-row
       */
      "row-end": [{
        "row-end": O()
      }],
      /**
       * Grid Auto Flow
       * @see https://tailwindcss.com/docs/grid-auto-flow
       */
      "grid-flow": [{
        "grid-flow": ["row", "col", "dense", "row-dense", "col-dense"]
      }],
      /**
       * Grid Auto Columns
       * @see https://tailwindcss.com/docs/grid-auto-columns
       */
      "auto-cols": [{
        "auto-cols": q()
      }],
      /**
       * Grid Auto Rows
       * @see https://tailwindcss.com/docs/grid-auto-rows
       */
      "auto-rows": [{
        "auto-rows": q()
      }],
      /**
       * Gap
       * @see https://tailwindcss.com/docs/gap
       */
      gap: [{
        gap: w()
      }],
      /**
       * Gap X
       * @see https://tailwindcss.com/docs/gap
       */
      "gap-x": [{
        "gap-x": w()
      }],
      /**
       * Gap Y
       * @see https://tailwindcss.com/docs/gap
       */
      "gap-y": [{
        "gap-y": w()
      }],
      /**
       * Justify Content
       * @see https://tailwindcss.com/docs/justify-content
       */
      "justify-content": [{
        justify: [...H(), "normal"]
      }],
      /**
       * Justify Items
       * @see https://tailwindcss.com/docs/justify-items
       */
      "justify-items": [{
        "justify-items": [...V(), "normal"]
      }],
      /**
       * Justify Self
       * @see https://tailwindcss.com/docs/justify-self
       */
      "justify-self": [{
        "justify-self": ["auto", ...V()]
      }],
      /**
       * Align Content
       * @see https://tailwindcss.com/docs/align-content
       */
      "align-content": [{
        content: ["normal", ...H()]
      }],
      /**
       * Align Items
       * @see https://tailwindcss.com/docs/align-items
       */
      "align-items": [{
        items: [...V(), {
          baseline: ["", "last"]
        }]
      }],
      /**
       * Align Self
       * @see https://tailwindcss.com/docs/align-self
       */
      "align-self": [{
        self: ["auto", ...V(), {
          baseline: ["", "last"]
        }]
      }],
      /**
       * Place Content
       * @see https://tailwindcss.com/docs/place-content
       */
      "place-content": [{
        "place-content": H()
      }],
      /**
       * Place Items
       * @see https://tailwindcss.com/docs/place-items
       */
      "place-items": [{
        "place-items": [...V(), "baseline"]
      }],
      /**
       * Place Self
       * @see https://tailwindcss.com/docs/place-self
       */
      "place-self": [{
        "place-self": ["auto", ...V()]
      }],
      // Spacing
      /**
       * Padding
       * @see https://tailwindcss.com/docs/padding
       */
      p: [{
        p: w()
      }],
      /**
       * Padding Inline
       * @see https://tailwindcss.com/docs/padding
       */
      px: [{
        px: w()
      }],
      /**
       * Padding Block
       * @see https://tailwindcss.com/docs/padding
       */
      py: [{
        py: w()
      }],
      /**
       * Padding Inline Start
       * @see https://tailwindcss.com/docs/padding
       */
      ps: [{
        ps: w()
      }],
      /**
       * Padding Inline End
       * @see https://tailwindcss.com/docs/padding
       */
      pe: [{
        pe: w()
      }],
      /**
       * Padding Block Start
       * @see https://tailwindcss.com/docs/padding
       */
      pbs: [{
        pbs: w()
      }],
      /**
       * Padding Block End
       * @see https://tailwindcss.com/docs/padding
       */
      pbe: [{
        pbe: w()
      }],
      /**
       * Padding Top
       * @see https://tailwindcss.com/docs/padding
       */
      pt: [{
        pt: w()
      }],
      /**
       * Padding Right
       * @see https://tailwindcss.com/docs/padding
       */
      pr: [{
        pr: w()
      }],
      /**
       * Padding Bottom
       * @see https://tailwindcss.com/docs/padding
       */
      pb: [{
        pb: w()
      }],
      /**
       * Padding Left
       * @see https://tailwindcss.com/docs/padding
       */
      pl: [{
        pl: w()
      }],
      /**
       * Margin
       * @see https://tailwindcss.com/docs/margin
       */
      m: [{
        m: j()
      }],
      /**
       * Margin Inline
       * @see https://tailwindcss.com/docs/margin
       */
      mx: [{
        mx: j()
      }],
      /**
       * Margin Block
       * @see https://tailwindcss.com/docs/margin
       */
      my: [{
        my: j()
      }],
      /**
       * Margin Inline Start
       * @see https://tailwindcss.com/docs/margin
       */
      ms: [{
        ms: j()
      }],
      /**
       * Margin Inline End
       * @see https://tailwindcss.com/docs/margin
       */
      me: [{
        me: j()
      }],
      /**
       * Margin Block Start
       * @see https://tailwindcss.com/docs/margin
       */
      mbs: [{
        mbs: j()
      }],
      /**
       * Margin Block End
       * @see https://tailwindcss.com/docs/margin
       */
      mbe: [{
        mbe: j()
      }],
      /**
       * Margin Top
       * @see https://tailwindcss.com/docs/margin
       */
      mt: [{
        mt: j()
      }],
      /**
       * Margin Right
       * @see https://tailwindcss.com/docs/margin
       */
      mr: [{
        mr: j()
      }],
      /**
       * Margin Bottom
       * @see https://tailwindcss.com/docs/margin
       */
      mb: [{
        mb: j()
      }],
      /**
       * Margin Left
       * @see https://tailwindcss.com/docs/margin
       */
      ml: [{
        ml: j()
      }],
      /**
       * Space Between X
       * @see https://tailwindcss.com/docs/margin#adding-space-between-children
       */
      "space-x": [{
        "space-x": w()
      }],
      /**
       * Space Between X Reverse
       * @see https://tailwindcss.com/docs/margin#adding-space-between-children
       */
      "space-x-reverse": ["space-x-reverse"],
      /**
       * Space Between Y
       * @see https://tailwindcss.com/docs/margin#adding-space-between-children
       */
      "space-y": [{
        "space-y": w()
      }],
      /**
       * Space Between Y Reverse
       * @see https://tailwindcss.com/docs/margin#adding-space-between-children
       */
      "space-y-reverse": ["space-y-reverse"],
      // --------------
      // --- Sizing ---
      // --------------
      /**
       * Size
       * @see https://tailwindcss.com/docs/width#setting-both-width-and-height
       */
      size: [{
        size: G()
      }],
      /**
       * Inline Size
       * @see https://tailwindcss.com/docs/inline-size
       */
      "inline-size": [{
        inline: ["auto", ...$()]
      }],
      /**
       * Min-Inline Size
       * @see https://tailwindcss.com/docs/min-inline-size
       */
      "min-inline-size": [{
        "min-inline": ["auto", ...$()]
      }],
      /**
       * Max-Inline Size
       * @see https://tailwindcss.com/docs/max-inline-size
       */
      "max-inline-size": [{
        "max-inline": ["none", ...$()]
      }],
      /**
       * Block Size
       * @see https://tailwindcss.com/docs/block-size
       */
      "block-size": [{
        block: ["auto", ...Q()]
      }],
      /**
       * Min-Block Size
       * @see https://tailwindcss.com/docs/min-block-size
       */
      "min-block-size": [{
        "min-block": ["auto", ...Q()]
      }],
      /**
       * Max-Block Size
       * @see https://tailwindcss.com/docs/max-block-size
       */
      "max-block-size": [{
        "max-block": ["none", ...Q()]
      }],
      /**
       * Width
       * @see https://tailwindcss.com/docs/width
       */
      w: [{
        w: [d, "screen", ...G()]
      }],
      /**
       * Min-Width
       * @see https://tailwindcss.com/docs/min-width
       */
      "min-w": [{
        "min-w": [
          d,
          "screen",
          /** Deprecated. @see https://github.com/tailwindlabs/tailwindcss.com/issues/2027#issuecomment-2620152757 */
          "none",
          ...G()
        ]
      }],
      /**
       * Max-Width
       * @see https://tailwindcss.com/docs/max-width
       */
      "max-w": [{
        "max-w": [
          d,
          "screen",
          "none",
          /** Deprecated since Tailwind CSS v4.0.0. @see https://github.com/tailwindlabs/tailwindcss.com/issues/2027#issuecomment-2620152757 */
          "prose",
          /** Deprecated since Tailwind CSS v4.0.0. @see https://github.com/tailwindlabs/tailwindcss.com/issues/2027#issuecomment-2620152757 */
          {
            screen: [f]
          },
          ...G()
        ]
      }],
      /**
       * Height
       * @see https://tailwindcss.com/docs/height
       */
      h: [{
        h: ["screen", "lh", ...G()]
      }],
      /**
       * Min-Height
       * @see https://tailwindcss.com/docs/min-height
       */
      "min-h": [{
        "min-h": ["screen", "lh", "none", ...G()]
      }],
      /**
       * Max-Height
       * @see https://tailwindcss.com/docs/max-height
       */
      "max-h": [{
        "max-h": ["screen", "lh", "none", ...G()]
      }],
      // ------------------
      // --- Typography ---
      // ------------------
      /**
       * Font Size
       * @see https://tailwindcss.com/docs/font-size
       */
      "font-size": [{
        text: ["base", r, nr, ja]
      }],
      /**
       * Font Smoothing
       * @see https://tailwindcss.com/docs/font-smoothing
       */
      "font-smoothing": ["antialiased", "subpixel-antialiased"],
      /**
       * Font Style
       * @see https://tailwindcss.com/docs/font-style
       */
      "font-style": ["italic", "not-italic"],
      /**
       * Font Weight
       * @see https://tailwindcss.com/docs/font-weight
       */
      "font-weight": [{
        font: [i, y1, m1]
      }],
      /**
       * Font Stretch
       * @see https://tailwindcss.com/docs/font-stretch
       */
      "font-stretch": [{
        "font-stretch": ["ultra-condensed", "extra-condensed", "condensed", "semi-condensed", "normal", "semi-expanded", "expanded", "extra-expanded", "ultra-expanded", Xs, ot]
      }],
      /**
       * Font Family
       * @see https://tailwindcss.com/docs/font-family
       */
      "font-family": [{
        font: [g1, p1, a]
      }],
      /**
       * Font Feature Settings
       * @see https://tailwindcss.com/docs/font-feature-settings
       */
      "font-features": [{
        "font-features": [ot]
      }],
      /**
       * Font Variant Numeric
       * @see https://tailwindcss.com/docs/font-variant-numeric
       */
      "fvn-normal": ["normal-nums"],
      /**
       * Font Variant Numeric
       * @see https://tailwindcss.com/docs/font-variant-numeric
       */
      "fvn-ordinal": ["ordinal"],
      /**
       * Font Variant Numeric
       * @see https://tailwindcss.com/docs/font-variant-numeric
       */
      "fvn-slashed-zero": ["slashed-zero"],
      /**
       * Font Variant Numeric
       * @see https://tailwindcss.com/docs/font-variant-numeric
       */
      "fvn-figure": ["lining-nums", "oldstyle-nums"],
      /**
       * Font Variant Numeric
       * @see https://tailwindcss.com/docs/font-variant-numeric
       */
      "fvn-spacing": ["proportional-nums", "tabular-nums"],
      /**
       * Font Variant Numeric
       * @see https://tailwindcss.com/docs/font-variant-numeric
       */
      "fvn-fraction": ["diagonal-fractions", "stacked-fractions"],
      /**
       * Letter Spacing
       * @see https://tailwindcss.com/docs/letter-spacing
       */
      tracking: [{
        tracking: [o, st, ot]
      }],
      /**
       * Line Clamp
       * @see https://tailwindcss.com/docs/line-clamp
       */
      "line-clamp": [{
        "line-clamp": [kt, "none", st, hm]
      }],
      /**
       * Line Height
       * @see https://tailwindcss.com/docs/line-height
       */
      leading: [{
        leading: [
          "none",
          /** Deprecated since Tailwind CSS v4.0.0. @see https://github.com/tailwindlabs/tailwindcss.com/issues/2027#issuecomment-2620152757 */
          u,
          ...w()
        ]
      }],
      /**
       * List Style Image
       * @see https://tailwindcss.com/docs/list-style-image
       */
      "list-image": [{
        "list-image": ["none", st, ot]
      }],
      /**
       * List Style Position
       * @see https://tailwindcss.com/docs/list-style-position
       */
      "list-style-position": [{
        list: ["inside", "outside"]
      }],
      /**
       * List Style Type
       * @see https://tailwindcss.com/docs/list-style-type
       */
      "list-style-type": [{
        list: ["disc", "decimal", "none", st, ot]
      }],
      /**
       * Text Alignment
       * @see https://tailwindcss.com/docs/text-align
       */
      "text-alignment": [{
        text: ["left", "center", "right", "justify", "start", "end"]
      }],
      /**
       * Placeholder Color
       * @deprecated since Tailwind CSS v3.0.0
       * @see https://v3.tailwindcss.com/docs/placeholder-color
       */
      "placeholder-color": [{
        placeholder: W()
      }],
      /**
       * Text Color
       * @see https://tailwindcss.com/docs/text-color
       */
      "text-color": [{
        text: W()
      }],
      /**
       * Text Decoration
       * @see https://tailwindcss.com/docs/text-decoration
       */
      "text-decoration": ["underline", "overline", "line-through", "no-underline"],
      /**
       * Text Decoration Style
       * @see https://tailwindcss.com/docs/text-decoration-style
       */
      "text-decoration-style": [{
        decoration: [...St(), "wavy"]
      }],
      /**
       * Text Decoration Thickness
       * @see https://tailwindcss.com/docs/text-decoration-thickness
       */
      "text-decoration-thickness": [{
        decoration: [kt, "from-font", "auto", st, ja]
      }],
      /**
       * Text Decoration Color
       * @see https://tailwindcss.com/docs/text-decoration-color
       */
      "text-decoration-color": [{
        decoration: W()
      }],
      /**
       * Text Underline Offset
       * @see https://tailwindcss.com/docs/text-underline-offset
       */
      "underline-offset": [{
        "underline-offset": [kt, "auto", st, ot]
      }],
      /**
       * Text Transform
       * @see https://tailwindcss.com/docs/text-transform
       */
      "text-transform": ["uppercase", "lowercase", "capitalize", "normal-case"],
      /**
       * Text Overflow
       * @see https://tailwindcss.com/docs/text-overflow
       */
      "text-overflow": ["truncate", "text-ellipsis", "text-clip"],
      /**
       * Text Wrap
       * @see https://tailwindcss.com/docs/text-wrap
       */
      "text-wrap": [{
        text: ["wrap", "nowrap", "balance", "pretty"]
      }],
      /**
       * Text Indent
       * @see https://tailwindcss.com/docs/text-indent
       */
      indent: [{
        indent: w()
      }],
      /**
       * Tab Size
       * @see https://tailwindcss.com/docs/tab-size
       */
      "tab-size": [{
        tab: [gn, st, ot]
      }],
      /**
       * Vertical Alignment
       * @see https://tailwindcss.com/docs/vertical-align
       */
      "vertical-align": [{
        align: ["baseline", "top", "middle", "bottom", "text-top", "text-bottom", "sub", "super", st, ot]
      }],
      /**
       * Whitespace
       * @see https://tailwindcss.com/docs/whitespace
       */
      whitespace: [{
        whitespace: ["normal", "nowrap", "pre", "pre-line", "pre-wrap", "break-spaces"]
      }],
      /**
       * Word Break
       * @see https://tailwindcss.com/docs/word-break
       */
      break: [{
        break: ["normal", "words", "all", "keep"]
      }],
      /**
       * Overflow Wrap
       * @see https://tailwindcss.com/docs/overflow-wrap
       */
      wrap: [{
        wrap: ["break-word", "anywhere", "normal"]
      }],
      /**
       * Hyphens
       * @see https://tailwindcss.com/docs/hyphens
       */
      hyphens: [{
        hyphens: ["none", "manual", "auto"]
      }],
      /**
       * Content
       * @see https://tailwindcss.com/docs/content
       */
      content: [{
        content: ["none", st, ot]
      }],
      // -------------------
      // --- Backgrounds ---
      // -------------------
      /**
       * Background Attachment
       * @see https://tailwindcss.com/docs/background-attachment
       */
      "bg-attachment": [{
        bg: ["fixed", "local", "scroll"]
      }],
      /**
       * Background Clip
       * @see https://tailwindcss.com/docs/background-clip
       */
      "bg-clip": [{
        "bg-clip": ["border", "padding", "content", "text"]
      }],
      /**
       * Background Origin
       * @see https://tailwindcss.com/docs/background-origin
       */
      "bg-origin": [{
        "bg-origin": ["border", "padding", "content"]
      }],
      /**
       * Background Position
       * @see https://tailwindcss.com/docs/background-position
       */
      "bg-position": [{
        bg: M()
      }],
      /**
       * Background Repeat
       * @see https://tailwindcss.com/docs/background-repeat
       */
      "bg-repeat": [{
        bg: F()
      }],
      /**
       * Background Size
       * @see https://tailwindcss.com/docs/background-size
       */
      "bg-size": [{
        bg: at()
      }],
      /**
       * Background Image
       * @see https://tailwindcss.com/docs/background-image
       */
      "bg-image": [{
        bg: ["none", {
          linear: [{
            to: ["t", "tr", "r", "br", "b", "bl", "l", "tl"]
          }, gn, st, ot],
          radial: ["", st, ot],
          conic: ["", gn, st, ot]
        }, v1, h1]
      }],
      /**
       * Background Color
       * @see https://tailwindcss.com/docs/background-color
       */
      "bg-color": [{
        bg: W()
      }],
      /**
       * Gradient Color Stops From Position
       * @see https://tailwindcss.com/docs/gradient-color-stops
       */
      "gradient-from-pos": [{
        from: lt()
      }],
      /**
       * Gradient Color Stops Via Position
       * @see https://tailwindcss.com/docs/gradient-color-stops
       */
      "gradient-via-pos": [{
        via: lt()
      }],
      /**
       * Gradient Color Stops To Position
       * @see https://tailwindcss.com/docs/gradient-color-stops
       */
      "gradient-to-pos": [{
        to: lt()
      }],
      /**
       * Gradient Color Stops From
       * @see https://tailwindcss.com/docs/gradient-color-stops
       */
      "gradient-from": [{
        from: W()
      }],
      /**
       * Gradient Color Stops Via
       * @see https://tailwindcss.com/docs/gradient-color-stops
       */
      "gradient-via": [{
        via: W()
      }],
      /**
       * Gradient Color Stops To
       * @see https://tailwindcss.com/docs/gradient-color-stops
       */
      "gradient-to": [{
        to: W()
      }],
      // ---------------
      // --- Borders ---
      // ---------------
      /**
       * Border Radius
       * @see https://tailwindcss.com/docs/border-radius
       */
      rounded: [{
        rounded: ut()
      }],
      /**
       * Border Radius Start
       * @see https://tailwindcss.com/docs/border-radius
       */
      "rounded-s": [{
        "rounded-s": ut()
      }],
      /**
       * Border Radius End
       * @see https://tailwindcss.com/docs/border-radius
       */
      "rounded-e": [{
        "rounded-e": ut()
      }],
      /**
       * Border Radius Top
       * @see https://tailwindcss.com/docs/border-radius
       */
      "rounded-t": [{
        "rounded-t": ut()
      }],
      /**
       * Border Radius Right
       * @see https://tailwindcss.com/docs/border-radius
       */
      "rounded-r": [{
        "rounded-r": ut()
      }],
      /**
       * Border Radius Bottom
       * @see https://tailwindcss.com/docs/border-radius
       */
      "rounded-b": [{
        "rounded-b": ut()
      }],
      /**
       * Border Radius Left
       * @see https://tailwindcss.com/docs/border-radius
       */
      "rounded-l": [{
        "rounded-l": ut()
      }],
      /**
       * Border Radius Start Start
       * @see https://tailwindcss.com/docs/border-radius
       */
      "rounded-ss": [{
        "rounded-ss": ut()
      }],
      /**
       * Border Radius Start End
       * @see https://tailwindcss.com/docs/border-radius
       */
      "rounded-se": [{
        "rounded-se": ut()
      }],
      /**
       * Border Radius End End
       * @see https://tailwindcss.com/docs/border-radius
       */
      "rounded-ee": [{
        "rounded-ee": ut()
      }],
      /**
       * Border Radius End Start
       * @see https://tailwindcss.com/docs/border-radius
       */
      "rounded-es": [{
        "rounded-es": ut()
      }],
      /**
       * Border Radius Top Left
       * @see https://tailwindcss.com/docs/border-radius
       */
      "rounded-tl": [{
        "rounded-tl": ut()
      }],
      /**
       * Border Radius Top Right
       * @see https://tailwindcss.com/docs/border-radius
       */
      "rounded-tr": [{
        "rounded-tr": ut()
      }],
      /**
       * Border Radius Bottom Right
       * @see https://tailwindcss.com/docs/border-radius
       */
      "rounded-br": [{
        "rounded-br": ut()
      }],
      /**
       * Border Radius Bottom Left
       * @see https://tailwindcss.com/docs/border-radius
       */
      "rounded-bl": [{
        "rounded-bl": ut()
      }],
      /**
       * Border Width
       * @see https://tailwindcss.com/docs/border-width
       */
      "border-w": [{
        border: ft()
      }],
      /**
       * Border Width Inline
       * @see https://tailwindcss.com/docs/border-width
       */
      "border-w-x": [{
        "border-x": ft()
      }],
      /**
       * Border Width Block
       * @see https://tailwindcss.com/docs/border-width
       */
      "border-w-y": [{
        "border-y": ft()
      }],
      /**
       * Border Width Inline Start
       * @see https://tailwindcss.com/docs/border-width
       */
      "border-w-s": [{
        "border-s": ft()
      }],
      /**
       * Border Width Inline End
       * @see https://tailwindcss.com/docs/border-width
       */
      "border-w-e": [{
        "border-e": ft()
      }],
      /**
       * Border Width Block Start
       * @see https://tailwindcss.com/docs/border-width
       */
      "border-w-bs": [{
        "border-bs": ft()
      }],
      /**
       * Border Width Block End
       * @see https://tailwindcss.com/docs/border-width
       */
      "border-w-be": [{
        "border-be": ft()
      }],
      /**
       * Border Width Top
       * @see https://tailwindcss.com/docs/border-width
       */
      "border-w-t": [{
        "border-t": ft()
      }],
      /**
       * Border Width Right
       * @see https://tailwindcss.com/docs/border-width
       */
      "border-w-r": [{
        "border-r": ft()
      }],
      /**
       * Border Width Bottom
       * @see https://tailwindcss.com/docs/border-width
       */
      "border-w-b": [{
        "border-b": ft()
      }],
      /**
       * Border Width Left
       * @see https://tailwindcss.com/docs/border-width
       */
      "border-w-l": [{
        "border-l": ft()
      }],
      /**
       * Divide Width X
       * @see https://tailwindcss.com/docs/border-width#between-children
       */
      "divide-x": [{
        "divide-x": ft()
      }],
      /**
       * Divide Width X Reverse
       * @see https://tailwindcss.com/docs/border-width#between-children
       */
      "divide-x-reverse": ["divide-x-reverse"],
      /**
       * Divide Width Y
       * @see https://tailwindcss.com/docs/border-width#between-children
       */
      "divide-y": [{
        "divide-y": ft()
      }],
      /**
       * Divide Width Y Reverse
       * @see https://tailwindcss.com/docs/border-width#between-children
       */
      "divide-y-reverse": ["divide-y-reverse"],
      /**
       * Border Style
       * @see https://tailwindcss.com/docs/border-style
       */
      "border-style": [{
        border: [...St(), "hidden", "none"]
      }],
      /**
       * Divide Style
       * @see https://tailwindcss.com/docs/border-style#setting-the-divider-style
       */
      "divide-style": [{
        divide: [...St(), "hidden", "none"]
      }],
      /**
       * Border Color
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color": [{
        border: W()
      }],
      /**
       * Border Color Inline
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-x": [{
        "border-x": W()
      }],
      /**
       * Border Color Block
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-y": [{
        "border-y": W()
      }],
      /**
       * Border Color Inline Start
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-s": [{
        "border-s": W()
      }],
      /**
       * Border Color Inline End
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-e": [{
        "border-e": W()
      }],
      /**
       * Border Color Block Start
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-bs": [{
        "border-bs": W()
      }],
      /**
       * Border Color Block End
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-be": [{
        "border-be": W()
      }],
      /**
       * Border Color Top
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-t": [{
        "border-t": W()
      }],
      /**
       * Border Color Right
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-r": [{
        "border-r": W()
      }],
      /**
       * Border Color Bottom
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-b": [{
        "border-b": W()
      }],
      /**
       * Border Color Left
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-l": [{
        "border-l": W()
      }],
      /**
       * Divide Color
       * @see https://tailwindcss.com/docs/divide-color
       */
      "divide-color": [{
        divide: W()
      }],
      /**
       * Outline Style
       * @see https://tailwindcss.com/docs/outline-style
       */
      "outline-style": [{
        outline: [...St(), "none", "hidden"]
      }],
      /**
       * Outline Offset
       * @see https://tailwindcss.com/docs/outline-offset
       */
      "outline-offset": [{
        "outline-offset": [kt, st, ot]
      }],
      /**
       * Outline Width
       * @see https://tailwindcss.com/docs/outline-width
       */
      "outline-w": [{
        outline: ["", kt, nr, ja]
      }],
      /**
       * Outline Color
       * @see https://tailwindcss.com/docs/outline-color
       */
      "outline-color": [{
        outline: W()
      }],
      // ---------------
      // --- Effects ---
      // ---------------
      /**
       * Box Shadow
       * @see https://tailwindcss.com/docs/box-shadow
       */
      shadow: [{
        shadow: [
          // Deprecated since Tailwind CSS v4.0.0
          "",
          // Deprecated since Tailwind CSS v4.0.0
          "inner",
          "none",
          g,
          _i,
          wi
        ]
      }],
      /**
       * Box Shadow Color
       * @see https://tailwindcss.com/docs/box-shadow#setting-the-shadow-color
       */
      "shadow-color": [{
        shadow: W()
      }],
      /**
       * Inset Box Shadow
       * @see https://tailwindcss.com/docs/box-shadow#adding-an-inset-shadow
       */
      "inset-shadow": [{
        "inset-shadow": ["none", b, _i, wi]
      }],
      /**
       * Inset Box Shadow Color
       * @see https://tailwindcss.com/docs/box-shadow#setting-the-inset-shadow-color
       */
      "inset-shadow-color": [{
        "inset-shadow": W()
      }],
      /**
       * Ring Width
       * @see https://tailwindcss.com/docs/box-shadow#adding-a-ring
       */
      "ring-w": [{
        ring: ft()
      }],
      /**
       * Ring Width Inset
       * @see https://v3.tailwindcss.com/docs/ring-width#inset-rings
       * @deprecated since Tailwind CSS v4.0.0
       * @see https://github.com/tailwindlabs/tailwindcss/blob/v4.0.0/packages/tailwindcss/src/utilities.ts#L4158
       */
      "ring-w-inset": ["ring-inset"],
      /**
       * Ring Color
       * @see https://tailwindcss.com/docs/box-shadow#setting-the-ring-color
       */
      "ring-color": [{
        ring: W()
      }],
      /**
       * Ring Offset Width
       * @see https://v3.tailwindcss.com/docs/ring-offset-width
       * @deprecated since Tailwind CSS v4.0.0
       * @see https://github.com/tailwindlabs/tailwindcss/blob/v4.0.0/packages/tailwindcss/src/utilities.ts#L4158
       */
      "ring-offset-w": [{
        "ring-offset": [kt, ja]
      }],
      /**
       * Ring Offset Color
       * @see https://v3.tailwindcss.com/docs/ring-offset-color
       * @deprecated since Tailwind CSS v4.0.0
       * @see https://github.com/tailwindlabs/tailwindcss/blob/v4.0.0/packages/tailwindcss/src/utilities.ts#L4158
       */
      "ring-offset-color": [{
        "ring-offset": W()
      }],
      /**
       * Inset Ring Width
       * @see https://tailwindcss.com/docs/box-shadow#adding-an-inset-ring
       */
      "inset-ring-w": [{
        "inset-ring": ft()
      }],
      /**
       * Inset Ring Color
       * @see https://tailwindcss.com/docs/box-shadow#setting-the-inset-ring-color
       */
      "inset-ring-color": [{
        "inset-ring": W()
      }],
      /**
       * Text Shadow
       * @see https://tailwindcss.com/docs/text-shadow
       */
      "text-shadow": [{
        "text-shadow": ["none", h, _i, wi]
      }],
      /**
       * Text Shadow Color
       * @see https://tailwindcss.com/docs/text-shadow#setting-the-shadow-color
       */
      "text-shadow-color": [{
        "text-shadow": W()
      }],
      /**
       * Opacity
       * @see https://tailwindcss.com/docs/opacity
       */
      opacity: [{
        opacity: [kt, st, ot]
      }],
      /**
       * Mix Blend Mode
       * @see https://tailwindcss.com/docs/mix-blend-mode
       */
      "mix-blend": [{
        "mix-blend": [...$t(), "plus-darker", "plus-lighter"]
      }],
      /**
       * Background Blend Mode
       * @see https://tailwindcss.com/docs/background-blend-mode
       */
      "bg-blend": [{
        "bg-blend": $t()
      }],
      /**
       * Mask Clip
       * @see https://tailwindcss.com/docs/mask-clip
       */
      "mask-clip": [{
        "mask-clip": ["border", "padding", "content", "fill", "stroke", "view"]
      }, "mask-no-clip"],
      /**
       * Mask Composite
       * @see https://tailwindcss.com/docs/mask-composite
       */
      "mask-composite": [{
        mask: ["add", "subtract", "intersect", "exclude"]
      }],
      /**
       * Mask Image
       * @see https://tailwindcss.com/docs/mask-image
       */
      "mask-image-linear-pos": [{
        "mask-linear": [kt]
      }],
      "mask-image-linear-from-pos": [{
        "mask-linear-from": gt()
      }],
      "mask-image-linear-to-pos": [{
        "mask-linear-to": gt()
      }],
      "mask-image-linear-from-color": [{
        "mask-linear-from": W()
      }],
      "mask-image-linear-to-color": [{
        "mask-linear-to": W()
      }],
      "mask-image-t-from-pos": [{
        "mask-t-from": gt()
      }],
      "mask-image-t-to-pos": [{
        "mask-t-to": gt()
      }],
      "mask-image-t-from-color": [{
        "mask-t-from": W()
      }],
      "mask-image-t-to-color": [{
        "mask-t-to": W()
      }],
      "mask-image-r-from-pos": [{
        "mask-r-from": gt()
      }],
      "mask-image-r-to-pos": [{
        "mask-r-to": gt()
      }],
      "mask-image-r-from-color": [{
        "mask-r-from": W()
      }],
      "mask-image-r-to-color": [{
        "mask-r-to": W()
      }],
      "mask-image-b-from-pos": [{
        "mask-b-from": gt()
      }],
      "mask-image-b-to-pos": [{
        "mask-b-to": gt()
      }],
      "mask-image-b-from-color": [{
        "mask-b-from": W()
      }],
      "mask-image-b-to-color": [{
        "mask-b-to": W()
      }],
      "mask-image-l-from-pos": [{
        "mask-l-from": gt()
      }],
      "mask-image-l-to-pos": [{
        "mask-l-to": gt()
      }],
      "mask-image-l-from-color": [{
        "mask-l-from": W()
      }],
      "mask-image-l-to-color": [{
        "mask-l-to": W()
      }],
      "mask-image-x-from-pos": [{
        "mask-x-from": gt()
      }],
      "mask-image-x-to-pos": [{
        "mask-x-to": gt()
      }],
      "mask-image-x-from-color": [{
        "mask-x-from": W()
      }],
      "mask-image-x-to-color": [{
        "mask-x-to": W()
      }],
      "mask-image-y-from-pos": [{
        "mask-y-from": gt()
      }],
      "mask-image-y-to-pos": [{
        "mask-y-to": gt()
      }],
      "mask-image-y-from-color": [{
        "mask-y-from": W()
      }],
      "mask-image-y-to-color": [{
        "mask-y-to": W()
      }],
      "mask-image-radial": [{
        "mask-radial": [st, ot]
      }],
      "mask-image-radial-from-pos": [{
        "mask-radial-from": gt()
      }],
      "mask-image-radial-to-pos": [{
        "mask-radial-to": gt()
      }],
      "mask-image-radial-from-color": [{
        "mask-radial-from": W()
      }],
      "mask-image-radial-to-color": [{
        "mask-radial-to": W()
      }],
      "mask-image-radial-shape": [{
        "mask-radial": ["circle", "ellipse"]
      }],
      "mask-image-radial-size": [{
        "mask-radial": [{
          closest: ["side", "corner"],
          farthest: ["side", "corner"]
        }]
      }],
      "mask-image-radial-pos": [{
        "mask-radial-at": Z()
      }],
      "mask-image-conic-pos": [{
        "mask-conic": [kt]
      }],
      "mask-image-conic-from-pos": [{
        "mask-conic-from": gt()
      }],
      "mask-image-conic-to-pos": [{
        "mask-conic-to": gt()
      }],
      "mask-image-conic-from-color": [{
        "mask-conic-from": W()
      }],
      "mask-image-conic-to-color": [{
        "mask-conic-to": W()
      }],
      /**
       * Mask Mode
       * @see https://tailwindcss.com/docs/mask-mode
       */
      "mask-mode": [{
        mask: ["alpha", "luminance", "match"]
      }],
      /**
       * Mask Origin
       * @see https://tailwindcss.com/docs/mask-origin
       */
      "mask-origin": [{
        "mask-origin": ["border", "padding", "content", "fill", "stroke", "view"]
      }],
      /**
       * Mask Position
       * @see https://tailwindcss.com/docs/mask-position
       */
      "mask-position": [{
        mask: M()
      }],
      /**
       * Mask Repeat
       * @see https://tailwindcss.com/docs/mask-repeat
       */
      "mask-repeat": [{
        mask: F()
      }],
      /**
       * Mask Size
       * @see https://tailwindcss.com/docs/mask-size
       */
      "mask-size": [{
        mask: at()
      }],
      /**
       * Mask Type
       * @see https://tailwindcss.com/docs/mask-type
       */
      "mask-type": [{
        "mask-type": ["alpha", "luminance"]
      }],
      /**
       * Mask Image
       * @see https://tailwindcss.com/docs/mask-image
       */
      "mask-image": [{
        mask: ["none", st, ot]
      }],
      // ---------------
      // --- Filters ---
      // ---------------
      /**
       * Filter
       * @see https://tailwindcss.com/docs/filter
       */
      filter: [{
        filter: [
          // Deprecated since Tailwind CSS v3.0.0
          "",
          "none",
          st,
          ot
        ]
      }],
      /**
       * Blur
       * @see https://tailwindcss.com/docs/blur
       */
      blur: [{
        blur: rn()
      }],
      /**
       * Brightness
       * @see https://tailwindcss.com/docs/brightness
       */
      brightness: [{
        brightness: [kt, st, ot]
      }],
      /**
       * Contrast
       * @see https://tailwindcss.com/docs/contrast
       */
      contrast: [{
        contrast: [kt, st, ot]
      }],
      /**
       * Drop Shadow
       * @see https://tailwindcss.com/docs/drop-shadow
       */
      "drop-shadow": [{
        "drop-shadow": [
          // Deprecated since Tailwind CSS v4.0.0
          "",
          "none",
          S,
          _i,
          wi
        ]
      }],
      /**
       * Drop Shadow Color
       * @see https://tailwindcss.com/docs/filter-drop-shadow#setting-the-shadow-color
       */
      "drop-shadow-color": [{
        "drop-shadow": W()
      }],
      /**
       * Grayscale
       * @see https://tailwindcss.com/docs/grayscale
       */
      grayscale: [{
        grayscale: ["", kt, st, ot]
      }],
      /**
       * Hue Rotate
       * @see https://tailwindcss.com/docs/hue-rotate
       */
      "hue-rotate": [{
        "hue-rotate": [kt, st, ot]
      }],
      /**
       * Invert
       * @see https://tailwindcss.com/docs/invert
       */
      invert: [{
        invert: ["", kt, st, ot]
      }],
      /**
       * Saturate
       * @see https://tailwindcss.com/docs/saturate
       */
      saturate: [{
        saturate: [kt, st, ot]
      }],
      /**
       * Sepia
       * @see https://tailwindcss.com/docs/sepia
       */
      sepia: [{
        sepia: ["", kt, st, ot]
      }],
      /**
       * Backdrop Filter
       * @see https://tailwindcss.com/docs/backdrop-filter
       */
      "backdrop-filter": [{
        "backdrop-filter": [
          // Deprecated since Tailwind CSS v3.0.0
          "",
          "none",
          st,
          ot
        ]
      }],
      /**
       * Backdrop Blur
       * @see https://tailwindcss.com/docs/backdrop-blur
       */
      "backdrop-blur": [{
        "backdrop-blur": rn()
      }],
      /**
       * Backdrop Brightness
       * @see https://tailwindcss.com/docs/backdrop-brightness
       */
      "backdrop-brightness": [{
        "backdrop-brightness": [kt, st, ot]
      }],
      /**
       * Backdrop Contrast
       * @see https://tailwindcss.com/docs/backdrop-contrast
       */
      "backdrop-contrast": [{
        "backdrop-contrast": [kt, st, ot]
      }],
      /**
       * Backdrop Grayscale
       * @see https://tailwindcss.com/docs/backdrop-grayscale
       */
      "backdrop-grayscale": [{
        "backdrop-grayscale": ["", kt, st, ot]
      }],
      /**
       * Backdrop Hue Rotate
       * @see https://tailwindcss.com/docs/backdrop-hue-rotate
       */
      "backdrop-hue-rotate": [{
        "backdrop-hue-rotate": [kt, st, ot]
      }],
      /**
       * Backdrop Invert
       * @see https://tailwindcss.com/docs/backdrop-invert
       */
      "backdrop-invert": [{
        "backdrop-invert": ["", kt, st, ot]
      }],
      /**
       * Backdrop Opacity
       * @see https://tailwindcss.com/docs/backdrop-opacity
       */
      "backdrop-opacity": [{
        "backdrop-opacity": [kt, st, ot]
      }],
      /**
       * Backdrop Saturate
       * @see https://tailwindcss.com/docs/backdrop-saturate
       */
      "backdrop-saturate": [{
        "backdrop-saturate": [kt, st, ot]
      }],
      /**
       * Backdrop Sepia
       * @see https://tailwindcss.com/docs/backdrop-sepia
       */
      "backdrop-sepia": [{
        "backdrop-sepia": ["", kt, st, ot]
      }],
      // --------------
      // --- Tables ---
      // --------------
      /**
       * Border Collapse
       * @see https://tailwindcss.com/docs/border-collapse
       */
      "border-collapse": [{
        border: ["collapse", "separate"]
      }],
      /**
       * Border Spacing
       * @see https://tailwindcss.com/docs/border-spacing
       */
      "border-spacing": [{
        "border-spacing": w()
      }],
      /**
       * Border Spacing X
       * @see https://tailwindcss.com/docs/border-spacing
       */
      "border-spacing-x": [{
        "border-spacing-x": w()
      }],
      /**
       * Border Spacing Y
       * @see https://tailwindcss.com/docs/border-spacing
       */
      "border-spacing-y": [{
        "border-spacing-y": w()
      }],
      /**
       * Table Layout
       * @see https://tailwindcss.com/docs/table-layout
       */
      "table-layout": [{
        table: ["auto", "fixed"]
      }],
      /**
       * Caption Side
       * @see https://tailwindcss.com/docs/caption-side
       */
      caption: [{
        caption: ["top", "bottom"]
      }],
      // ---------------------------------
      // --- Transitions and Animation ---
      // ---------------------------------
      /**
       * Transition Property
       * @see https://tailwindcss.com/docs/transition-property
       */
      transition: [{
        transition: ["", "all", "colors", "opacity", "shadow", "transform", "none", st, ot]
      }],
      /**
       * Transition Behavior
       * @see https://tailwindcss.com/docs/transition-behavior
       */
      "transition-behavior": [{
        transition: ["normal", "discrete"]
      }],
      /**
       * Transition Duration
       * @see https://tailwindcss.com/docs/transition-duration
       */
      duration: [{
        duration: [kt, "initial", st, ot]
      }],
      /**
       * Transition Timing Function
       * @see https://tailwindcss.com/docs/transition-timing-function
       */
      ease: [{
        ease: ["linear", "initial", L, st, ot]
      }],
      /**
       * Transition Delay
       * @see https://tailwindcss.com/docs/transition-delay
       */
      delay: [{
        delay: [kt, st, ot]
      }],
      /**
       * Animation
       * @see https://tailwindcss.com/docs/animation
       */
      animate: [{
        animate: ["none", N, st, ot]
      }],
      // ------------------
      // --- Transforms ---
      // ------------------
      /**
       * Backface Visibility
       * @see https://tailwindcss.com/docs/backface-visibility
       */
      backface: [{
        backface: ["hidden", "visible"]
      }],
      /**
       * Perspective
       * @see https://tailwindcss.com/docs/perspective
       */
      perspective: [{
        perspective: [E, st, ot]
      }],
      /**
       * Perspective Origin
       * @see https://tailwindcss.com/docs/perspective-origin
       */
      "perspective-origin": [{
        "perspective-origin": J()
      }],
      /**
       * Rotate
       * @see https://tailwindcss.com/docs/rotate
       */
      rotate: [{
        rotate: on()
      }],
      /**
       * Rotate X
       * @see https://tailwindcss.com/docs/rotate
       */
      "rotate-x": [{
        "rotate-x": on()
      }],
      /**
       * Rotate Y
       * @see https://tailwindcss.com/docs/rotate
       */
      "rotate-y": [{
        "rotate-y": on()
      }],
      /**
       * Rotate Z
       * @see https://tailwindcss.com/docs/rotate
       */
      "rotate-z": [{
        "rotate-z": on()
      }],
      /**
       * Scale
       * @see https://tailwindcss.com/docs/scale
       */
      scale: [{
        scale: be()
      }],
      /**
       * Scale X
       * @see https://tailwindcss.com/docs/scale
       */
      "scale-x": [{
        "scale-x": be()
      }],
      /**
       * Scale Y
       * @see https://tailwindcss.com/docs/scale
       */
      "scale-y": [{
        "scale-y": be()
      }],
      /**
       * Scale Z
       * @see https://tailwindcss.com/docs/scale
       */
      "scale-z": [{
        "scale-z": be()
      }],
      /**
       * Scale 3D
       * @see https://tailwindcss.com/docs/scale
       */
      "scale-3d": ["scale-3d"],
      /**
       * Skew
       * @see https://tailwindcss.com/docs/skew
       */
      skew: [{
        skew: Me()
      }],
      /**
       * Skew X
       * @see https://tailwindcss.com/docs/skew
       */
      "skew-x": [{
        "skew-x": Me()
      }],
      /**
       * Skew Y
       * @see https://tailwindcss.com/docs/skew
       */
      "skew-y": [{
        "skew-y": Me()
      }],
      /**
       * Transform
       * @see https://tailwindcss.com/docs/transform
       */
      transform: [{
        transform: [st, ot, "", "none", "gpu", "cpu"]
      }],
      /**
       * Transform Origin
       * @see https://tailwindcss.com/docs/transform-origin
       */
      "transform-origin": [{
        origin: J()
      }],
      /**
       * Transform Style
       * @see https://tailwindcss.com/docs/transform-style
       */
      "transform-style": [{
        transform: ["3d", "flat"]
      }],
      /**
       * Translate
       * @see https://tailwindcss.com/docs/translate
       */
      translate: [{
        translate: sn()
      }],
      /**
       * Translate X
       * @see https://tailwindcss.com/docs/translate
       */
      "translate-x": [{
        "translate-x": sn()
      }],
      /**
       * Translate Y
       * @see https://tailwindcss.com/docs/translate
       */
      "translate-y": [{
        "translate-y": sn()
      }],
      /**
       * Translate Z
       * @see https://tailwindcss.com/docs/translate
       */
      "translate-z": [{
        "translate-z": sn()
      }],
      /**
       * Translate None
       * @see https://tailwindcss.com/docs/translate
       */
      "translate-none": ["translate-none"],
      /**
       * Zoom
       * @see https://tailwindcss.com/docs/zoom
       */
      zoom: [{
        zoom: [gn, st, ot]
      }],
      // ---------------------
      // --- Interactivity ---
      // ---------------------
      /**
       * Accent Color
       * @see https://tailwindcss.com/docs/accent-color
       */
      accent: [{
        accent: W()
      }],
      /**
       * Appearance
       * @see https://tailwindcss.com/docs/appearance
       */
      appearance: [{
        appearance: ["none", "auto"]
      }],
      /**
       * Caret Color
       * @see https://tailwindcss.com/docs/just-in-time-mode#caret-color-utilities
       */
      "caret-color": [{
        caret: W()
      }],
      /**
       * Color Scheme
       * @see https://tailwindcss.com/docs/color-scheme
       */
      "color-scheme": [{
        scheme: ["normal", "dark", "light", "light-dark", "only-dark", "only-light"]
      }],
      /**
       * Cursor
       * @see https://tailwindcss.com/docs/cursor
       */
      cursor: [{
        cursor: ["auto", "default", "pointer", "wait", "text", "move", "help", "not-allowed", "none", "context-menu", "progress", "cell", "crosshair", "vertical-text", "alias", "copy", "no-drop", "grab", "grabbing", "all-scroll", "col-resize", "row-resize", "n-resize", "e-resize", "s-resize", "w-resize", "ne-resize", "nw-resize", "se-resize", "sw-resize", "ew-resize", "ns-resize", "nesw-resize", "nwse-resize", "zoom-in", "zoom-out", st, ot]
      }],
      /**
       * Field Sizing
       * @see https://tailwindcss.com/docs/field-sizing
       */
      "field-sizing": [{
        "field-sizing": ["fixed", "content"]
      }],
      /**
       * Pointer Events
       * @see https://tailwindcss.com/docs/pointer-events
       */
      "pointer-events": [{
        "pointer-events": ["auto", "none"]
      }],
      /**
       * Resize
       * @see https://tailwindcss.com/docs/resize
       */
      resize: [{
        resize: ["none", "", "y", "x"]
      }],
      /**
       * Scroll Behavior
       * @see https://tailwindcss.com/docs/scroll-behavior
       */
      "scroll-behavior": [{
        scroll: ["auto", "smooth"]
      }],
      /**
       * Scrollbar Thumb Color
       * @see https://tailwindcss.com/docs/scrollbar-color
       */
      "scrollbar-thumb-color": [{
        "scrollbar-thumb": W()
      }],
      /**
       * Scrollbar Track Color
       * @see https://tailwindcss.com/docs/scrollbar-color
       */
      "scrollbar-track-color": [{
        "scrollbar-track": W()
      }],
      /**
       * Scrollbar Gutter
       * @see https://tailwindcss.com/docs/scrollbar-gutter
       */
      "scrollbar-gutter": [{
        "scrollbar-gutter": ["auto", "stable", "both"]
      }],
      /**
       * Scrollbar Width
       * @see https://tailwindcss.com/docs/scrollbar-width
       */
      "scrollbar-w": [{
        scrollbar: ["auto", "thin", "none"]
      }],
      /**
       * Scroll Margin
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-m": [{
        "scroll-m": w()
      }],
      /**
       * Scroll Margin Inline
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-mx": [{
        "scroll-mx": w()
      }],
      /**
       * Scroll Margin Block
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-my": [{
        "scroll-my": w()
      }],
      /**
       * Scroll Margin Inline Start
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-ms": [{
        "scroll-ms": w()
      }],
      /**
       * Scroll Margin Inline End
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-me": [{
        "scroll-me": w()
      }],
      /**
       * Scroll Margin Block Start
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-mbs": [{
        "scroll-mbs": w()
      }],
      /**
       * Scroll Margin Block End
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-mbe": [{
        "scroll-mbe": w()
      }],
      /**
       * Scroll Margin Top
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-mt": [{
        "scroll-mt": w()
      }],
      /**
       * Scroll Margin Right
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-mr": [{
        "scroll-mr": w()
      }],
      /**
       * Scroll Margin Bottom
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-mb": [{
        "scroll-mb": w()
      }],
      /**
       * Scroll Margin Left
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-ml": [{
        "scroll-ml": w()
      }],
      /**
       * Scroll Padding
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-p": [{
        "scroll-p": w()
      }],
      /**
       * Scroll Padding Inline
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-px": [{
        "scroll-px": w()
      }],
      /**
       * Scroll Padding Block
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-py": [{
        "scroll-py": w()
      }],
      /**
       * Scroll Padding Inline Start
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-ps": [{
        "scroll-ps": w()
      }],
      /**
       * Scroll Padding Inline End
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-pe": [{
        "scroll-pe": w()
      }],
      /**
       * Scroll Padding Block Start
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-pbs": [{
        "scroll-pbs": w()
      }],
      /**
       * Scroll Padding Block End
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-pbe": [{
        "scroll-pbe": w()
      }],
      /**
       * Scroll Padding Top
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-pt": [{
        "scroll-pt": w()
      }],
      /**
       * Scroll Padding Right
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-pr": [{
        "scroll-pr": w()
      }],
      /**
       * Scroll Padding Bottom
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-pb": [{
        "scroll-pb": w()
      }],
      /**
       * Scroll Padding Left
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-pl": [{
        "scroll-pl": w()
      }],
      /**
       * Scroll Snap Align
       * @see https://tailwindcss.com/docs/scroll-snap-align
       */
      "snap-align": [{
        snap: ["start", "end", "center", "align-none"]
      }],
      /**
       * Scroll Snap Stop
       * @see https://tailwindcss.com/docs/scroll-snap-stop
       */
      "snap-stop": [{
        snap: ["normal", "always"]
      }],
      /**
       * Scroll Snap Type
       * @see https://tailwindcss.com/docs/scroll-snap-type
       */
      "snap-type": [{
        snap: ["none", "x", "y", "both"]
      }],
      /**
       * Scroll Snap Type Strictness
       * @see https://tailwindcss.com/docs/scroll-snap-type
       */
      "snap-strictness": [{
        snap: ["mandatory", "proximity"]
      }],
      /**
       * Touch Action
       * @see https://tailwindcss.com/docs/touch-action
       */
      touch: [{
        touch: ["auto", "none", "manipulation"]
      }],
      /**
       * Touch Action X
       * @see https://tailwindcss.com/docs/touch-action
       */
      "touch-x": [{
        "touch-pan": ["x", "left", "right"]
      }],
      /**
       * Touch Action Y
       * @see https://tailwindcss.com/docs/touch-action
       */
      "touch-y": [{
        "touch-pan": ["y", "up", "down"]
      }],
      /**
       * Touch Action Pinch Zoom
       * @see https://tailwindcss.com/docs/touch-action
       */
      "touch-pz": ["touch-pinch-zoom"],
      /**
       * User Select
       * @see https://tailwindcss.com/docs/user-select
       */
      select: [{
        select: ["none", "text", "all", "auto"]
      }],
      /**
       * Will Change
       * @see https://tailwindcss.com/docs/will-change
       */
      "will-change": [{
        "will-change": ["auto", "scroll", "contents", "transform", st, ot]
      }],
      // -----------
      // --- SVG ---
      // -----------
      /**
       * Fill
       * @see https://tailwindcss.com/docs/fill
       */
      fill: [{
        fill: ["none", ...W()]
      }],
      /**
       * Stroke Width
       * @see https://tailwindcss.com/docs/stroke-width
       */
      "stroke-w": [{
        stroke: [kt, nr, ja, hm]
      }],
      /**
       * Stroke
       * @see https://tailwindcss.com/docs/stroke
       */
      stroke: [{
        stroke: ["none", ...W()]
      }],
      // ---------------------
      // --- Accessibility ---
      // ---------------------
      /**
       * Forced Color Adjust
       * @see https://tailwindcss.com/docs/forced-color-adjust
       */
      "forced-color-adjust": [{
        "forced-color-adjust": ["auto", "none"]
      }]
    },
    conflictingClassGroups: {
      "container-named": ["container-type"],
      overflow: ["overflow-x", "overflow-y"],
      overscroll: ["overscroll-x", "overscroll-y"],
      inset: ["inset-x", "inset-y", "inset-bs", "inset-be", "start", "end", "top", "right", "bottom", "left"],
      "inset-x": ["start", "end", "right", "left"],
      "inset-y": ["inset-bs", "inset-be", "top", "bottom"],
      flex: ["basis", "grow", "shrink"],
      gap: ["gap-x", "gap-y"],
      p: ["px", "py", "ps", "pe", "pbs", "pbe", "pt", "pr", "pb", "pl"],
      px: ["ps", "pe", "pr", "pl"],
      py: ["pbs", "pbe", "pt", "pb"],
      m: ["mx", "my", "ms", "me", "mbs", "mbe", "mt", "mr", "mb", "ml"],
      mx: ["ms", "me", "mr", "ml"],
      my: ["mbs", "mbe", "mt", "mb"],
      size: ["w", "h"],
      "font-size": ["leading"],
      "fvn-normal": ["fvn-ordinal", "fvn-slashed-zero", "fvn-figure", "fvn-spacing", "fvn-fraction"],
      "fvn-ordinal": ["fvn-normal"],
      "fvn-slashed-zero": ["fvn-normal"],
      "fvn-figure": ["fvn-normal"],
      "fvn-spacing": ["fvn-normal"],
      "fvn-fraction": ["fvn-normal"],
      "line-clamp": ["display", "overflow"],
      rounded: ["rounded-s", "rounded-e", "rounded-t", "rounded-r", "rounded-b", "rounded-l", "rounded-ss", "rounded-se", "rounded-ee", "rounded-es", "rounded-tl", "rounded-tr", "rounded-br", "rounded-bl"],
      "rounded-s": ["rounded-ss", "rounded-es"],
      "rounded-e": ["rounded-se", "rounded-ee"],
      "rounded-t": ["rounded-tl", "rounded-tr"],
      "rounded-r": ["rounded-tr", "rounded-br"],
      "rounded-b": ["rounded-br", "rounded-bl"],
      "rounded-l": ["rounded-tl", "rounded-bl"],
      "border-spacing": ["border-spacing-x", "border-spacing-y"],
      "border-w": ["border-w-x", "border-w-y", "border-w-s", "border-w-e", "border-w-bs", "border-w-be", "border-w-t", "border-w-r", "border-w-b", "border-w-l"],
      "border-w-x": ["border-w-s", "border-w-e", "border-w-r", "border-w-l"],
      "border-w-y": ["border-w-bs", "border-w-be", "border-w-t", "border-w-b"],
      "border-color": ["border-color-x", "border-color-y", "border-color-s", "border-color-e", "border-color-bs", "border-color-be", "border-color-t", "border-color-r", "border-color-b", "border-color-l"],
      "border-color-x": ["border-color-s", "border-color-e", "border-color-r", "border-color-l"],
      "border-color-y": ["border-color-bs", "border-color-be", "border-color-t", "border-color-b"],
      translate: ["translate-x", "translate-y", "translate-none"],
      "translate-none": ["translate", "translate-x", "translate-y", "translate-z"],
      "scroll-m": ["scroll-mx", "scroll-my", "scroll-ms", "scroll-me", "scroll-mbs", "scroll-mbe", "scroll-mt", "scroll-mr", "scroll-mb", "scroll-ml"],
      "scroll-mx": ["scroll-ms", "scroll-me", "scroll-mr", "scroll-ml"],
      "scroll-my": ["scroll-mbs", "scroll-mbe", "scroll-mt", "scroll-mb"],
      "scroll-p": ["scroll-px", "scroll-py", "scroll-ps", "scroll-pe", "scroll-pbs", "scroll-pbe", "scroll-pt", "scroll-pr", "scroll-pb", "scroll-pl"],
      "scroll-px": ["scroll-ps", "scroll-pe", "scroll-pr", "scroll-pl"],
      "scroll-py": ["scroll-pbs", "scroll-pbe", "scroll-pt", "scroll-pb"],
      touch: ["touch-x", "touch-y", "touch-pz"],
      "touch-x": ["touch"],
      "touch-y": ["touch"],
      "touch-pz": ["touch"]
    },
    conflictingClassGroupModifiers: {
      "font-size": ["leading"]
    },
    postfixLookupClassGroups: ["container-type"],
    orderSensitiveModifiers: ["*", "**", "after", "backdrop", "before", "details-content", "file", "first-letter", "first-line", "marker", "placeholder", "selection"]
  };
}, _1 = /* @__PURE__ */ Pv(w1);
function Ht(...n) {
  return _1(yp(n));
}
function k1(n, a, r) {
  return n.filter((i, o) => o !== a && (i.start + i.end) / 2 < r).length;
}
function S1(n, a, r, i) {
  const o = n.map(() => 0), u = n[a];
  if (!u) return o;
  const f = n[a + 1], d = n[a - 1], p = u.end - u.start + (f ? f.start - u.end : d ? u.start - d.end : 0);
  return n.forEach((v, g) => {
    a < r && g > a && g <= r ? o[g] = -p : r < a && g >= r && g < a && (o[g] = p);
  }), o[a] = Math.min(Math.max(i, n[0].start - u.start), n[n.length - 1].end - u.end), o;
}
const vm = ["transform", "transition", "zIndex", "filter", "pointerEvents", "position"];
function E1(n, a) {
  for (let r = n.parentElement; r; r = r.parentElement) {
    const i = getComputedStyle(r)[a === "x" ? "overflowX" : "overflowY"];
    if ((i === "auto" || i === "scroll") && (a === "x" ? r.scrollWidth > r.clientWidth : r.scrollHeight > r.clientHeight)) return r;
  }
  return null;
}
function z1(n, a, r, i) {
  const o = n[a] ? E1(n[a], r) : null, u = () => o ? r === "x" ? o.scrollLeft : o.scrollTop : 0, f = (T) => (r === "x" ? T.clientX : T.clientY) + u(), d = f(i), p = u(), v = n.map((T) => {
    const L = T.getBoundingClientRect();
    return r === "x" ? { start: L.left + p, end: L.right + p } : { start: L.top + p, end: L.bottom + p };
  }), g = n.map((T) => vm.map((L) => T.style[L])), b = typeof matchMedia == "function" && matchMedia("(prefers-reduced-motion: reduce)").matches, h = r === "x" ? "translateX" : "translateY";
  let S = !1;
  const C = { to: a };
  n.forEach((T, L) => {
    if (T.style.pointerEvents = "none", L !== a) {
      b || (T.style.transition = "transform 160ms cubic-bezier(0.2, 0.8, 0.2, 1)");
      return;
    }
    getComputedStyle(T).position === "static" && (T.style.position = "relative"), T.style.zIndex = "30", T.style.filter = "drop-shadow(0 6px 10px rgba(0, 0, 0, 0.45))";
  });
  const E = (T, L) => {
    C.to = T, S1(v, a, T, L).forEach((N, D) => {
      n[D].style.transform = N ? `${h}(${N}px)` : "";
    });
  };
  return {
    from: a,
    get to() {
      return C.to;
    },
    slot: (T) => k1(v, a, f(T)),
    apply: (T, L) => {
      S || E(T, f(L) - d);
    },
    rest: () => {
      S || E(a, 0);
    },
    end: () => {
      S || (S = !0, n.forEach((T, L) => vm.forEach((N, D) => {
        T.style[N] = g[L][D];
      })));
    }
  };
}
const N1 = 5;
let Zs = !1;
function T1(n, a) {
  if (n.button !== 0 || Zs) return;
  const r = { clientX: n.clientX, clientY: n.clientY }, i = n.currentTarget, o = n.pointerId;
  let u = null, f, d = !1;
  const p = { cursor: document.body.style.cursor, userSelect: document.body.style.userSelect }, v = (C) => {
    if (d) return;
    d = !0, window.removeEventListener("pointermove", g), window.removeEventListener("pointerup", b), window.removeEventListener("pointercancel", h), window.removeEventListener("keydown", S, !0), window.removeEventListener("blur", h), i.removeEventListener("lostpointercapture", h);
    try {
      i.releasePointerCapture(o);
    } catch {
    }
    if (!u) return;
    Zs = !1, document.body.style.cursor = p.cursor, document.body.style.userSelect = p.userSelect, u.end();
    const E = (T) => T.stopPropagation();
    window.addEventListener("click", E, { capture: !0, once: !0 }), setTimeout(() => window.removeEventListener("click", E, !0), 0), f?.(), a.onEnd(C, u);
  }, g = (C) => {
    if (!u) {
      if (Math.hypot(C.clientX - r.clientX, C.clientY - r.clientY) < N1) return;
      const E = a.items();
      u = z1(E, a.from(E), a.axis, r), Zs = !0, document.body.style.cursor = "grabbing", document.body.style.userSelect = "none";
      try {
        i.setPointerCapture(o);
      } catch {
      }
      i.addEventListener("lostpointercapture", h);
      const T = a.onStart?.();
      f = typeof T == "function" ? T : void 0;
    }
    a.onMove(C, u);
  }, b = () => v(!0), h = () => v(!1), S = (C) => {
    C.key === "Escape" && (C.stopPropagation(), v(!1));
  };
  window.addEventListener("pointermove", g), window.addEventListener("pointerup", b), window.addEventListener("pointercancel", h), window.addEventListener("keydown", S, !0), window.addEventListener("blur", h);
}
const Rp = typeof navigator < "u" && /Mac/i.test(navigator.platform), Zi = {
  "[": "BracketLeft",
  "]": "BracketRight",
  ",": "Comma",
  ".": "Period",
  "/": "Slash",
  "\\": "Backslash",
  "-": "Minus",
  "=": "Equal",
  "`": "Backquote",
  ";": "Semicolon",
  "'": "Quote",
  enter: "Enter",
  tab: "Tab",
  space: "Space",
  backspace: "Backspace",
  delete: "Delete",
  up: "ArrowUp",
  down: "ArrowDown",
  left: "ArrowLeft",
  right: "ArrowRight",
  pageup: "PageUp",
  pagedown: "PageDown",
  home: "Home",
  end: "End"
};
for (let n = 1; n <= 12; n++) Zi[`f${n}`] = `F${n}`;
const C1 = Object.fromEntries(Object.entries(Zi).map(([n, a]) => [a, n])), M1 = {
  up: "↑",
  down: "↓",
  left: "←",
  right: "→",
  enter: "Enter",
  tab: "Tab",
  space: "Space",
  backspace: "Backspace",
  delete: "Delete",
  pageup: "PgUp",
  pagedown: "PgDn",
  home: "Home",
  end: "End"
};
function A1(n) {
  const a = /^Key([A-Z])$/.exec(n) ?? /^Digit(\d)$/.exec(n);
  return a ? a[1].toLowerCase() : C1[n];
}
const ym = /* @__PURE__ */ new Map();
function Dp(n, a = Rp) {
  const r = `${a}|${n}`, i = ym.get(r);
  if (i) return i;
  const o = { cmd: !1, ctrl: !1, shift: !1, alt: !1, code: "" };
  for (const u of n.split("+"))
    if (u === "mod")
      a ? o.cmd = !0 : (o.ctrl = !0, o.shift = !0);
    else if (u === "cmd" || u === "ctrl" || u === "shift" || u === "alt") o[u] = !0;
    else if (/^[a-z]$/.test(u))
      o.code = `Key${u.toUpperCase()}`, o.letter = u;
    else if (/^[0-9]$/.test(u)) o.code = `Digit${u}`;
    else if (Zi[u]) o.code = Zi[u];
    else throw new Error(`unknown key "${u}" in "${n}"`);
  if (!o.code) throw new Error(`no key in "${n}"`);
  return ym.set(r, o), o;
}
new Set(["cmd+q", "cmd+h", "cmd+alt+h", "cmd+m", "cmd+ctrl+f", "cmd+z", "cmd+shift+z", "cmd+x", "cmd+c", "cmd+v", "cmd+a"].map((n) => {
  const a = Dp(n, !0);
  return [a.cmd && "cmd", a.ctrl && "ctrl", a.alt && "alt", a.shift && "shift", a.code].filter(Boolean).join("+");
}));
function j1(n, a = Rp) {
  const r = Dp(n, a), i = O1(A1(r.code) ?? "");
  return a ? `${r.ctrl ? "⌃" : ""}${r.alt ? "⌥" : ""}${r.shift ? "⇧" : ""}${r.cmd ? "⌘" : ""}${i}` : [r.ctrl && "Ctrl", r.alt && "Alt", r.shift && "Shift", i].filter(Boolean).join("+");
}
const O1 = (n) => M1[n] ?? n.toUpperCase(), xm = (n) => typeof n == "boolean" ? `${n}` : n === 0 ? "0" : n, wm = yp, to = (n, a) => (r) => {
  var i;
  if (a?.variants == null) return wm(n, r?.class, r?.className);
  const { variants: o, defaultVariants: u } = a, f = Object.keys(o).map((v) => {
    const g = r?.[v], b = u?.[v];
    if (g === null) return null;
    const h = xm(g) || xm(b);
    return o[v][h];
  }), d = r && Object.entries(r).reduce((v, g) => {
    let [b, h] = g;
    return h === void 0 || (v[b] = h), v;
  }, {}), p = a == null || (i = a.compoundVariants) === null || i === void 0 ? void 0 : i.reduce((v, g) => {
    let { class: b, className: h, ...S } = g;
    return Object.entries(S).every((C) => {
      let [E, T] = C;
      return Array.isArray(T) ? T.includes({
        ...u,
        ...d
      }[E]) : {
        ...u,
        ...d
      }[E] === T;
    }) ? [
      ...v,
      b,
      h
    ] : v;
  }, []);
  return wm(n, f, p, r?.class, r?.className);
}, R1 = to(
  "flex cursor-pointer items-center self-stretch rounded-none [border:0] [font-family:inherit] [transition:color_0.1s_ease,background_0.1s_ease] disabled:cursor-not-allowed disabled:opacity-40",
  {
    variants: {
      active: {
        true: "bg-surface-1 text-fg",
        false: "bg-transparent text-subtext-0 hover:bg-surface-0 hover:text-fg"
      }
    },
    defaultVariants: { active: !1 }
  }
), D1 = to(
  "mx-0.5 grid size-6 shrink-0 cursor-pointer place-items-center self-center rounded-ui bg-transparent p-0 leading-none text-subtext-0 [border:0] [font-family:inherit] [font-size:inherit] [font-weight:inherit] hover:bg-surface-1 hover:text-fg focus-visible:bg-surface-1 focus-visible:text-fg",
  {
    variants: {
      reveal: {
        always: "",
        project: "opacity-0 group-hover/ph:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100 [@media(hover:none)]:opacity-100",
        session: "opacity-0 group-hover/row:opacity-100 group-focus-within/row:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
      },
      tone: { default: "", danger: "hover:text-red focus-visible:text-red" }
    },
    defaultVariants: { reveal: "always", tone: "default" }
  }
);
function H1({ className: n, ...a } = {}) {
  return Ht(D1(a), n);
}
const Hp = "shrink-0 cursor-pointer rounded-ui bg-transparent px-[0.2rem] py-[0.1rem] text-[0.8rem] leading-none text-subtext-0 [font-family:inherit] [border:none] [transition:color_0.1s_ease,background_0.1s_ease] hover:bg-surface-1 hover:text-accent", hr = "cursor-pointer rounded-ui bg-transparent text-subtext-0 [border:0] [font-family:inherit] [transition:color_0.1s_ease,background_0.1s_ease] hover:bg-surface-1 hover:text-fg focus-visible:bg-surface-1 focus-visible:text-fg disabled:cursor-not-allowed disabled:opacity-40", B1 = to(`${hr} shrink-0 focus-visible:[outline:2px_solid_var(--accent)] focus-visible:[outline-offset:-2px]`, {
  variants: {
    // `soft` is a ghost button on a resting fill, for empty-state calls to action;
    // `primary` is the one filled button of a surface.
    variant: {
      ghost: "",
      soft: "bg-surface-0",
      primary: "bg-accent font-semibold text-panel-bg hover:bg-accent hover:text-panel-bg hover:brightness-110 focus-visible:bg-accent focus-visible:text-panel-bg"
    },
    size: {
      xs: "px-[0.3rem] py-[0.14rem] text-[0.6rem] leading-[1.1]",
      sm: "px-[0.4rem] py-[0.15rem] text-[0.7rem]",
      md: "px-[0.85rem] py-[0.35rem] text-[0.82rem]",
      lg: "px-[0.9rem] py-2 text-[0.85rem]"
    },
    // Only recolours the label; the hover fill stays the ghost one.
    tone: {
      default: "",
      danger: "hover:text-red focus-visible:text-red",
      warn: "text-yellow hover:text-yellow focus-visible:text-yellow"
    }
  },
  defaultVariants: { variant: "ghost", size: "md", tone: "default" }
});
function U1({ className: n, ...a } = {}) {
  return Ht(B1(a), n);
}
const gr = "overflow-hidden rounded-ui bg-surface-1 py-[0.3rem] shadow-[0_8px_24px_rgba(0,0,0,0.45)]", hc = to(
  "pane-context-menu__item block w-full cursor-pointer bg-transparent px-[0.9rem] py-[0.45rem] text-left text-[0.82rem] [border:none] [font-family:inherit] [transition:background_0.1s_ease] hover:bg-surface-0 disabled:cursor-not-allowed disabled:bg-transparent disabled:opacity-40",
  { variants: { danger: { true: "text-red", false: "text-fg" } }, defaultVariants: { danger: !1 } }
), q1 = "my-1 h-px bg-overlay-0";
function L1({ size: n = 14, className: a }) {
  return /* @__PURE__ */ P.jsxs("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "currentColor", "aria-hidden": "true", children: [
    /* @__PURE__ */ P.jsx("circle", { cx: "3.5", cy: "8", r: "1.1" }),
    /* @__PURE__ */ P.jsx("circle", { cx: "8", cy: "8", r: "1.1" }),
    /* @__PURE__ */ P.jsx("circle", { cx: "12.5", cy: "8", r: "1.1" })
  ] });
}
function G1({ size: n = 16, className: a }) {
  return /* @__PURE__ */ P.jsxs("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinejoin: "round", "aria-hidden": "true", children: [
    /* @__PURE__ */ P.jsx("path", { d: "M6.6 1.8h2.8l.4 1.6 1.1.6 1.5-.6 1.4 2.4-1.2 1.1v1.3l1.2 1.1-1.4 2.4-1.5-.6-1.1.6-.4 1.6H6.6l-.4-1.6-1.1-.6-1.5.6-1.4-2.4 1.2-1.1V7.3L2.2 6.2l1.4-2.4 1.5.6 1.1-.6z" }),
    /* @__PURE__ */ P.jsx("circle", { cx: "8", cy: "8", r: "2" })
  ] });
}
function Y1({ size: n = 14, className: a }) {
  return /* @__PURE__ */ P.jsx("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", "aria-hidden": "true", children: /* @__PURE__ */ P.jsx("path", { d: "M3.5 3.5l9 9M12.5 3.5l-9 9" }) });
}
function Bp({ size: n = 14, className: a }) {
  return /* @__PURE__ */ P.jsx("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", "aria-hidden": "true", children: /* @__PURE__ */ P.jsx("path", { d: "M8 2.5v11M2.5 8h11" }) });
}
function V1({ size: n = 14, className: a }) {
  return /* @__PURE__ */ P.jsxs("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinejoin: "round", "aria-hidden": "true", children: [
    /* @__PURE__ */ P.jsx("rect", { x: "5.5", y: "5.5", width: "8", height: "8", rx: "1.5" }),
    /* @__PURE__ */ P.jsx("path", { d: "M10.5 3.5V3A1.5 1.5 0 0 0 9 1.5H4A1.5 1.5 0 0 0 2.5 3v5A1.5 1.5 0 0 0 4 9.5h.5" })
  ] });
}
function Q1({ size: n = 14, className: a }) {
  return /* @__PURE__ */ P.jsx("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: /* @__PURE__ */ P.jsx("path", { d: "M3 8.5l3.2 3.2L13 4.5" }) });
}
const _m = {
  connected: "host-state--connected bg-accent",
  connecting: "host-state--connecting animate-host-pulse bg-yellow",
  error: "host-state--error bg-red",
  disabled: "host-state--disabled bg-subtext-0"
};
function K1({ state: n, error: a }) {
  return /* @__PURE__ */ P.jsx(
    "span",
    {
      className: Ht("host-state inline-block h-2 w-2 shrink-0 rounded-[50%]", _m[n] ?? _m.disabled),
      title: n === "error" && a ? a : n
    }
  );
}
function X1({ title: n, onClose: a, children: r, testId: i }) {
  return pr(
    /* @__PURE__ */ P.jsx(
      "div",
      {
        className: "fixed inset-0 z-[2100] flex items-center justify-center bg-[rgba(0,0,0,0.55)]",
        onMouseDown: (o) => {
          o.target === o.currentTarget && a();
        },
        onKeyDown: (o) => {
          o.key === "Escape" && a();
        },
        children: /* @__PURE__ */ P.jsxs(
          "div",
          {
            className: "grid max-h-[85vh] w-[min(30rem,92vw)] gap-[0.6rem] overflow-y-auto rounded-ui bg-panel-bg p-4 shadow-[0_8px_32px_rgba(0,0,0,0.5)]",
            role: "dialog",
            "aria-modal": "true",
            "aria-label": n,
            "data-testid": i,
            children: [
              /* @__PURE__ */ P.jsx("h2", { className: "m-0 text-[0.9rem] font-semibold text-fg", children: n }),
              r
            ]
          }
        )
      }
    ),
    document.body
  );
}
//! markdown.mjs: how much of a Markdown file the preview renders, cut where the web cuts it (`renderFilePreview` in
//! `packages/web/src/markdown.ts`). The document itself is drawn by the window's Markdown engine (`MarkdownPreview` in
//! `sdk.mjs`, `perch-markdown`).
const Ai = 2e5;
function Z1(n) {
  if (n.length <= Ai) return { source: n, truncated: !1 };
  const a = n.lastIndexOf(`
`, Ai);
  return { source: n.slice(0, a > 0 ? a : Ai), truncated: !0 };
}
//! The host this copy of the runtime serves (`bindHost`, from the screen's `screen.js`). Each screen's folder has its
//! own runtime, and each copy of the screen (each pane's header, each time a floating screen opens) its own host, but
//! the mods share one script context: `globalThis.perch` is not this folder's. `@perch/sdk` and the web modules the
//! native chat runs on (`chat/`) read it here.
let ji = null;
const J1 = (n) => {
  ji = n;
};
function dt() {
  const n = (typeof ji == "function" ? ji() : ji) ?? globalThis.perch;
  if (!n) throw new Error("@perch/sdk: no perch host (globalThis.perch) is set");
  return n;
}
const ki = 4, ra = 8, W1 = "flex w-full cursor-pointer items-center justify-between gap-3 px-[0.9rem] py-[0.4rem] text-left text-[0.82rem] text-fg max-[700px]:min-h-11 aria-disabled:cursor-not-allowed aria-disabled:opacity-40", km = (n) => n.text ?? (typeof n.label == "string" ? n.label : n.value);
function $1({ value: n, onChange: a, options: r, className: i, ariaLabel: o, testId: u, id: f, title: d, disabled: p, placeholder: v, freeText: g, onKeyDown: b }) {
  const h = B.useId(), [S, C] = B.useState(!1), [E, T] = B.useState(-1), [L, N] = B.useState(!1), D = B.useRef(null), Z = B.useRef(null), [J, R] = B.useState({}), y = B.useRef({ text: "", at: 0 }), w = g && L && n ? r.filter((Q) => km(Q).toLowerCase().includes(n.toLowerCase()) || Q.value.toLowerCase().includes(n.toLowerCase())) : r, x = r.find((Q) => Q.value === n), k = (Q) => `${h}-${Q}`;
  function z(Q) {
    p || (T(Q), C(!0));
  }
  function O() {
    C(!1), N(!1), T(-1);
  }
  function q(Q) {
    !Q || Q.disabled || (a(Q.value), O());
  }
  function H(Q, W) {
    for (let M = 1; M <= w.length; M++) {
      const F = (Q + W * M + w.length * M) % w.length;
      if (!w[F].disabled) return F;
    }
    return Q;
  }
  const V = () => w.findIndex((Q) => !Q.disabled), j = () => w.length - 1 - [...w].reverse().findIndex((Q) => !Q.disabled);
  Da(() => {
    if (!S || !D.current) {
      R((at) => at.left === void 0 ? at : {});
      return;
    }
    const Q = D.current.getBoundingClientRect(), W = window.innerHeight - Q.bottom - ki - ra, M = Q.top - ki - ra, F = W < 160 && M > W;
    R({
      position: "fixed",
      left: Math.min(Math.max(ra, Q.left), Math.max(ra, window.innerWidth - Q.width - ra)),
      // As wide as its longest label (a session title, a path), never wider than the window.
      width: "max-content",
      minWidth: Q.width,
      maxWidth: window.innerWidth - 2 * ra,
      maxHeight: Math.min(F ? M : W, 320),
      ...F ? { bottom: window.innerHeight - Q.top + ki } : { top: Q.bottom + ki },
      overflowY: "auto"
    });
  }, [S, w.length]), Da(() => {
    const Q = Z.current;
    if (!S || !Q || J.left === void 0) return;
    const W = Q.getBoundingClientRect().right, M = window.innerWidth - ra;
    W > M && R((F) => ({ ...F, left: Math.max(ra, Number(F.left) - (W - M)) }));
  }, [S, J]), bt(() => {
    if (!S) return;
    const Q = (W) => {
      const M = W.target;
      (M === document || M instanceof Node && D.current && M.contains(D.current)) && O();
    };
    return window.addEventListener("resize", O), window.addEventListener("scroll", Q, !0), () => {
      window.removeEventListener("resize", O), window.removeEventListener("scroll", Q, !0);
    };
  }, [S]), bt(() => {
    const Q = S && E >= 0 ? document.getElementById(k(E)) : null, W = Z.current;
    !Q || !W || (Q.offsetTop < W.scrollTop ? W.scrollTop = Q.offsetTop : Q.offsetTop + Q.offsetHeight > W.scrollTop + W.clientHeight && (W.scrollTop = Q.offsetTop + Q.offsetHeight - W.clientHeight));
  }, [S, E]), Lp(S, (Q) => {
    Q || O();
  }, D, Z);
  function G(Q) {
    if (Q.nativeEvent.isComposing) return;
    const W = () => {
      Q.preventDefault(), Q.stopPropagation();
    }, { key: M } = Q;
    if (S) {
      if (M === "Escape") {
        W(), O();
        return;
      } else if (M === "Tab")
        O();
      else if (M === "ArrowDown" || M === "ArrowUp") {
        W(), w.length && T(E < 0 ? M === "ArrowDown" ? V() : j() : H(E, M === "ArrowDown" ? 1 : -1));
        return;
      } else if (M === "Home" && !g) {
        W(), T(V());
        return;
      } else if (M === "End" && !g) {
        W(), T(j());
        return;
      } else if (M === "Enter" || M === " " && !g) {
        if (E >= 0 && w[E]) {
          W(), q(w[E]);
          return;
        }
        if (!g) {
          W(), O();
          return;
        }
      } else if (!g && M.length === 1 && !Q.metaKey && !Q.ctrlKey && !Q.altKey) {
        const F = Date.now();
        y.current = { text: (F - y.current.at > 600 ? "" : y.current.text) + M.toLowerCase(), at: F };
        const at = Math.max(E, 0), lt = [...w.slice(at + (y.current.text.length === 1 ? 1 : 0)), ...w.slice(0, at + 1)].find((ut) => !ut.disabled && km(ut).toLowerCase().startsWith(y.current.text));
        lt && (W(), T(w.indexOf(lt)));
        return;
      }
    } else if (M === "ArrowDown" || M === "ArrowUp" || !g && (M === "Enter" || M === " ")) {
      W(), z(Math.max(0, w.findIndex((F) => F.value === n)));
      return;
    }
    b?.(Q);
  }
  const $ = {
    ref: (Q) => {
      D.current = Q;
    },
    id: f,
    title: d,
    disabled: p,
    "aria-label": o,
    "aria-expanded": S,
    "aria-controls": S ? h : void 0,
    "aria-activedescendant": S && E >= 0 ? k(E) : void 0,
    "data-testid": u,
    onKeyDown: G
  };
  return /* @__PURE__ */ P.jsxs(P.Fragment, { children: [
    g ? /* @__PURE__ */ P.jsx(
      "input",
      {
        ...$,
        type: "text",
        role: "combobox",
        "aria-autocomplete": "list",
        autoComplete: "off",
        placeholder: v,
        className: i,
        value: n,
        onChange: (Q) => {
          a(Q.target.value), N(!0), S ? T(-1) : (T(-1), C(!0));
        },
        onBlur: () => O()
      }
    ) : /* @__PURE__ */ P.jsxs(
      "button",
      {
        ...$,
        type: "button",
        role: "combobox",
        "aria-haspopup": "listbox",
        "data-value": n,
        className: Ht("inline-flex items-center justify-between gap-2 text-left [font-family:inherit] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50", i),
        onClick: () => S ? O() : z(Math.max(0, w.findIndex((Q) => Q.value === n))),
        children: [
          /* @__PURE__ */ P.jsx("span", { className: "min-w-0 flex-1 truncate", children: x ? x.label : v ?? "" }),
          /* @__PURE__ */ P.jsx(Lc, { open: !0, className: "shrink-0 text-subtext-0" })
        ]
      }
    ),
    S && w.length > 0 && pr(
      /* @__PURE__ */ P.jsx(
        "div",
        {
          ref: Z,
          id: h,
          role: "listbox",
          "aria-label": o,
          className: Ht("z-[9999]", gr),
          style: J,
          onMouseDown: (Q) => {
            Q.preventDefault(), Q.stopPropagation();
          },
          onClick: (Q) => Q.stopPropagation(),
          children: w.map((Q, W) => /* @__PURE__ */ P.jsxs(
            "div",
            {
              id: k(W),
              role: "option",
              "aria-selected": Q.value === n,
              "aria-disabled": Q.disabled || void 0,
              "data-value": Q.value,
              className: Ht(W1, W === E && !Q.disabled && "bg-surface-0"),
              onMouseEnter: () => {
                Q.disabled || T(W);
              },
              onClick: () => q(Q),
              children: [
                /* @__PURE__ */ P.jsx("span", { className: "min-w-0 truncate", children: Q.label }),
                Q.value === n && /* @__PURE__ */ P.jsx("span", { "aria-hidden": "true", className: "shrink-0 text-accent", children: "✓" })
              ]
            },
            Q.value
          ))
        }
      ),
      document.body
    )
  ] });
}
const Sm = 230, F1 = 370;
function I1({ x: n, y: a, readOnly: r, canUndo: i, canRedo: o, hasSelection: u, onClose: f, actions: d }) {
  const p = B.useRef(null);
  bt(() => {
    const h = (C) => {
      p.current?.contains(C.target) || f();
    }, S = (C) => {
      C.key === "Escape" && (C.preventDefault(), f());
    };
    return document.addEventListener("mousedown", h), document.addEventListener("keydown", S), window.addEventListener("blur", f), window.addEventListener("resize", f), () => {
      document.removeEventListener("mousedown", h), document.removeEventListener("keydown", S), window.removeEventListener("blur", f), window.removeEventListener("resize", f);
    };
  }, [f]);
  const v = (h, S) => Sc(ih ? h : S), g = (h, S, C, E, T = !1) => /* @__PURE__ */ P.jsxs("button", { type: "button", className: Ht(oh(), "flex items-center justify-between gap-6"), "data-testid": C, disabled: T, onClick: S, children: [
    /* @__PURE__ */ P.jsx("span", { children: h }),
    /* @__PURE__ */ P.jsx("span", { className: "text-[0.72rem] text-subtext-0", children: E })
  ] }), b = d.askAgent;
  return pr(
    /* @__PURE__ */ P.jsxs(
      "div",
      {
        ref: p,
        className: gr,
        "data-testid": "editor-context-menu",
        style: {
          position: "fixed",
          top: Math.max(8, Math.min(a, window.innerHeight - F1 - 8)),
          left: Math.max(8, Math.min(n, window.innerWidth - Sm - 8)),
          zIndex: 9999,
          minWidth: Sm
        },
        onContextMenu: (h) => h.preventDefault(),
        children: [
          b && /* @__PURE__ */ P.jsxs(P.Fragment, { children: [
            g(u ? "Ask agent about selection…" : "Ask agent about file…", b, "editor-menu-ask-agent", ""),
            /* @__PURE__ */ P.jsx("div", { className: Di })
          ] }),
          g("Undo", d.undo, "editor-menu-undo", v("cmd+z", "ctrl+z"), r || !i),
          g("Redo", d.redo, "editor-menu-redo", v("cmd+shift+z", "ctrl+y"), r || !o),
          /* @__PURE__ */ P.jsx("div", { className: Di }),
          g("Cut", d.cut, "editor-menu-cut", v("cmd+x", "ctrl+x"), r || !u),
          g("Copy", d.copy, "editor-menu-copy", v("cmd+c", "ctrl+c"), !u),
          g("Paste", d.paste, "editor-menu-paste", v("cmd+v", "ctrl+v"), r),
          g("Select All", d.selectAll, "editor-menu-select-all", v("cmd+a", "ctrl+a")),
          /* @__PURE__ */ P.jsx("div", { className: Di }),
          g("Find…", d.find, "editor-menu-find", v("cmd+f", "ctrl+f")),
          !r && g("Replace…", d.replace, "editor-menu-replace", v("cmd+alt+f", "ctrl+h")),
          g("Go to Line…", d.gotoLine, "editor-menu-goto", Sc("ctrl+g"))
        ]
      }
    ),
    document.body
  );
}
const P1 = "box-border min-h-[44px] cursor-pointer rounded-ui bg-transparent px-[0.7rem] py-[0.45rem] text-subtext-0 no-underline [border:0] [font-family:inherit] [font-weight:inherit] [line-height:inherit] text-[0.85rem] hover:bg-surface-1 hover:text-fg focus-visible:[outline:2px_solid_var(--accent)] focus-visible:[outline-offset:2px] disabled:cursor-default disabled:opacity-[0.55]", ty = "m-0 mt-[0.4rem] text-[0.78rem] text-subtext-0", ey = "m-0 mb-2 text-[0.82rem] text-subtext-0", Up = "rounded-ui bg-surface-1 text-fg [font-family:inherit]", Uc = `${Up} px-2 py-[0.3rem] text-[0.8rem] max-[700px]:min-h-11 focus:[outline:1px_solid_var(--accent)]`, ny = `${Uc} min-w-[5.5rem] shrink-0`, qc = `${Up} min-w-0 px-[0.55rem] py-[0.35rem] text-[0.82rem] max-[700px]:min-h-11 focus:[outline:1px_solid_var(--accent)]`, ay = `${qc} flex-1 max-[700px]:flex-[1_1_100%]`, ly = `${qc} w-20 flex-[0_0_5rem] max-[700px]:w-24 max-[700px]:flex-[1_1_6rem]`, ry = `${qc} flex-[1_1_100%]`, iy = "flex flex-wrap items-center gap-[0.4rem]", oy = "m-0 mb-2 flex list-none flex-col gap-[0.3rem] p-0", sy = "flex items-center gap-2 max-[700px]:flex-wrap rounded-ui bg-surface-1 px-2 py-[0.35rem] text-[0.82rem]", cy = `settings-modal__host-row ${sy}`, uy = "min-w-0 overflow-hidden font-semibold text-ellipsis whitespace-nowrap text-fg", dy = "min-w-0 flex-1 max-[700px]:basis-full overflow-hidden text-[0.78rem] text-ellipsis whitespace-nowrap text-subtext-0", qp = "shrink-0 cursor-pointer rounded-ui px-[0.7rem] py-[0.35rem] max-[700px]:min-h-11 text-[0.82rem] font-semibold text-panel-bg [border:none] [font-family:inherit] [transition:opacity_0.12s_ease] hover:opacity-[0.85]", fy = `${qp} bg-accent`, my = `${qp} ml-auto bg-red`;
function Lc({ open: n, size: a = 12, className: r }) {
  return /* @__PURE__ */ P.jsx("svg", { className: r, width: a, height: a, viewBox: "0 0 12 12", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: /* @__PURE__ */ P.jsx("path", { d: n ? "M2.5 4.5 6 8l3.5-3.5" : "M4.5 2.5 8 6l-3.5 3.5" }) });
}
function py({ label: n, items: a, testId: r, side: i = "right", up: o = !1, maxHeight: u = 320 }) {
  const [f, d] = B.useState(!1), [p, v] = B.useState(!1), g = B.useRef(null), b = B.useRef(null), h = () => [...b.current?.querySelectorAll('[role="menuitem"]') ?? []];
  bt(() => {
    f && p && (h()[0]?.focus(), v(!1));
  }, [f, p]);
  const S = () => {
    d(!0), v(!0);
  }, C = (T) => {
    (T.key === "ArrowRight" || T.key === "Enter" || T.key === " ") && (T.preventDefault(), S());
  }, E = (T) => {
    const L = h(), N = L.findIndex((D) => D === document.activeElement);
    T.key === "ArrowDown" || T.key === "ArrowUp" ? (T.preventDefault(), L[(N + (T.key === "ArrowDown" ? 1 : L.length - 1)) % L.length]?.focus()) : (T.key === "ArrowLeft" || T.key === "Escape") && (T.preventDefault(), T.stopPropagation(), d(!1), g.current?.focus());
  };
  return /* @__PURE__ */ P.jsxs("div", { className: "group/submenu relative", children: [
    /* @__PURE__ */ P.jsxs(
      "button",
      {
        ref: g,
        type: "button",
        role: "menuitem",
        "aria-haspopup": "menu",
        "aria-expanded": f,
        className: Ht(hc(), "flex items-center justify-between gap-2"),
        "data-testid": r,
        onClick: () => f ? d(!1) : S(),
        onKeyDown: C,
        children: [
          /* @__PURE__ */ P.jsx("span", { className: "truncate", children: n }),
          /* @__PURE__ */ P.jsx(Lc, { open: !1, size: 10 })
        ]
      }
    ),
    /* @__PURE__ */ P.jsx(
      "div",
      {
        ref: b,
        role: "menu",
        "aria-label": n,
        className: Ht(
          gr,
          "absolute z-10 w-60 overflow-y-auto",
          i === "right" ? "left-full" : "right-full",
          o ? "bottom-0" : "top-0",
          f ? "block" : "hidden group-hover/submenu:block"
        ),
        style: { maxHeight: u },
        onKeyDown: E,
        children: a.map((T) => /* @__PURE__ */ P.jsx("button", { type: "button", role: "menuitem", className: hc(), "data-testid": T.testId, onClick: T.onSelect, children: /* @__PURE__ */ P.jsx("span", { className: "block truncate", children: T.label }) }, T.key))
      }
    )
  ] });
}
function hy(n) {
  return n.blocked && !n.stale ? "blocked" : n.status === "running" && !n.stale ? "working" : n.unseen ? "done" : "idle";
}
const gc = {
  blocked: { glyph: "●", color: "var(--red)" },
  // ●
  working: { glyph: "●", color: "var(--yellow)" },
  // ●
  done: { glyph: "●", color: "var(--teal)" },
  // ●
  idle: { glyph: "○", color: "var(--green)" },
  // ○
  unknown: { glyph: "·", color: "var(--overlay-1)" }
  // ·
};
function bc(n, a) {
  return !!n.parentSessionId && n.parentSessionId !== n.id && a.some((r) => r.id === n.parentSessionId);
}
function gy(n) {
  const a = /* @__PURE__ */ new Map();
  for (const r of n)
    bc(r, n) && a.set(r.parentSessionId, [...a.get(r.parentSessionId) ?? [], r]);
  return a.size ? n.filter((r) => !bc(r, n)).flatMap((r) => [r, ...a.get(r.id) ?? []]) : n;
}
const Si = 6, Em = 8;
function by(n, a = {}) {
  const { minWidth: r = 220, align: i = "right", minSpaceAbove: o = 100 } = a, u = n.getBoundingClientRect(), f = window.innerWidth, d = window.innerHeight, p = i === "right" ? { right: Math.max(0, f - u.right) } : { left: Math.max(0, u.left) }, v = u.top - Si - Em, g = d - u.bottom - Si - Em;
  return v >= o ? {
    position: "fixed",
    bottom: d - u.top + Si,
    ...p,
    minWidth: r,
    maxHeight: Math.min(v, d * 0.75),
    overflowY: "auto"
  } : {
    position: "fixed",
    top: u.bottom + Si,
    ...p,
    minWidth: r,
    maxHeight: Math.min(g, d * 0.75),
    overflowY: "auto"
  };
}
function Lp(n, a, r, i) {
  bt(() => {
    if (!n) return;
    function o(f) {
      const d = f.target, p = r.current?.contains(d) ?? !1, v = i.current?.contains(d) ?? !1;
      !p && !v && a(!1);
    }
    function u(f) {
      f.key === "Escape" && a(!1);
    }
    return document.addEventListener("mousedown", o), document.addEventListener("keydown", u), () => {
      document.removeEventListener("mousedown", o), document.removeEventListener("keydown", u);
    };
  }, [n]);
}
function vy({ icon: n, fallback: a }) {
  const [r, i] = B.useState(!1);
  return bt(() => i(!1), [n]), !n || r ? /* @__PURE__ */ P.jsx(P.Fragment, { children: a }) : /* @__PURE__ */ P.jsx("img", { src: n, alt: "", width: 14, height: 14, className: "size-[14px] rounded-[2px] object-contain", referrerPolicy: "no-referrer", onError: () => i(!0) });
}
const yy = ["application/zip", "application/x-tar", "application/gzip"];
function Gp(n) {
  const a = n ?? "";
  if (a.startsWith("image/")) return "image";
  if (a.startsWith("video/")) return "video";
  if (a.startsWith("audio/")) return "audio";
  if (a === "application/pdf") return "pdf";
  if (yy.includes(a)) return "archive";
}
//! `FileAsset` for the native client: the web's `WorkspaceFileAsset` (same markup and classes, so the parity gate
//! names the same boxes) with what a browser did natively done by the host's `perch-media` module (`perch.media`):
//! the image is an engine node drawn by `perch-media`'s `Image`, and PDF, audio and video are a card whose buttons
//! open the workspace's real file in Quick Look or its default app. The web's Fit / 100% / zoom arithmetic, keys and
//! messages are its own, line for line.
//!
//! From the host: `perch.media` (the module), `perch.mediaFile(workspaceId, path)` →
//! `{ root: string | null, extraction: { state, destination?, error? } | null }` (`root` is the workspace's absolute
//! folder on this computer, null for a remote workspace), and the command `files.extract { workspaceId, path }`.
const xy = 50 * 1024 * 1024, zm = 1.25, wy = 0.05, _y = 16384, ky = "inline-flex items-center justify-center", Ei = Ht(hr, ky, "min-h-8 min-w-8 px-2 text-[0.75rem] max-[700px]:min-h-11 max-[700px]:min-w-11"), Js = Ht(hr, "inline-flex min-h-8 items-center px-2"), Sy = { pdf: "PDF document", audio: "Audio", video: "Video" };
let Ey = 0;
function zy(n) {
  return n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
function Ny(n, a, r) {
  const i = a ? Math.min(8, _y / Math.max(a.width, a.height)) : 1, o = r === "in" ? n * zm : r === "out" ? n / zm : 1;
  return Math.min(i, Math.max(Math.min(wy, i), o));
}
function Ty(n, a) {
  return typeof n != "string" || !n.startsWith("/") ? null : `${n.replace(/\/+$/, "")}/${a.replace(/^\/+/, "")}`;
}
function Cy({ media: n, workspaceId: a, metadata: r, onFail: i }) {
  const o = B.useMemo(() => `media-${++Ey}`, []), [u, f] = B.useState(null), [d, p] = B.useState("fit");
  bt(() => {
    let C = !0;
    return n.open(o, { workspaceId: a, path: r.path, mediaType: r.mediaType ?? "", size: r.size }).then((E) => {
      C && f(E ?? { width: 0, height: 0 });
    }, (E) => {
      C && i(String(E?.message ?? E));
    }), () => {
      C = !1, n.release(o);
    };
  }, [o]), bt(() => {
    n.setZoom(o, d === "fit" ? null : d);
  }, [o, d]);
  const v = u !== null && u.width > 0 && u.height > 0, g = () => d !== "fit" ? d : n.fitScale(o) ?? 1, b = (C) => p(Ny(g(), u, C)), h = (C) => {
    if (!(C.metaKey || C.ctrlKey || C.altKey || !v)) {
      if (C.key === "+" || C.key === "=") b("in");
      else if (C.key === "-") b("out");
      else if (C.key === "0") b("actual");
      else return;
      C.preventDefault();
    }
  }, S = d === "fit" ? "Fit" : `${Math.round(d * 100)}%`;
  return B.createElement(
    "div",
    { className: "flex min-h-0 min-w-0 flex-1 flex-col", "data-testid": "workspace-image-viewer" },
    B.createElement(
      "div",
      { className: "flex shrink-0 flex-wrap items-center gap-1 px-3 py-1 text-[0.72rem] text-subtext-0", role: "toolbar", "aria-label": "Image view" },
      B.createElement("button", { type: "button", className: Ei, "aria-label": "Zoom out", title: "Zoom out (-)", disabled: !v, onClick: () => b("out") }, "−"),
      B.createElement("button", { type: "button", className: Ei, "aria-label": "Zoom in", title: "Zoom in (+)", disabled: !v, onClick: () => b("in") }, "+"),
      B.createElement("button", { type: "button", className: Ht(Ei, d === "fit" && "text-fg"), "aria-pressed": d === "fit", onClick: () => p("fit") }, "Fit"),
      B.createElement("button", { type: "button", className: Ht(Ei, d === 1 && "text-fg"), "aria-pressed": d === 1, title: "Actual size (0)", disabled: !v, onClick: () => b("actual") }, "100%"),
      B.createElement("span", { role: "status", className: "px-1", "data-testid": "workspace-image-info" }, v ? `${u.width} × ${u.height} · ${S}` : "")
    ),
    B.createElement("div", {
      className: "flex min-h-0 min-w-0 flex-1",
      tabIndex: 0,
      "aria-label": `${r.name} image. Plus and minus zoom, 0 shows actual size, arrow keys pan.`,
      onKeyDown: h
    }, u === null ? B.createElement("span", { className: "m-auto text-[0.8rem] text-subtext-0", role: "status" }, "Loading…") : B.createElement("div", { className: "relative min-h-0 min-w-0 flex-1", "data-perch-engine": "image", "data-perch-key": o, "data-testid": "workspace-file-image" }))
  );
}
function My({ workspaceId: n, metadata: a, perch: r }) {
  const [i, o] = B.useState(!1), u = r.mediaFile?.(n, a.path) ?? { root: null, extraction: null }, f = u.extraction, d = Gp(a.mediaType), p = Ty(u.root, a.path), v = p === null, g = d === "archive", b = d === "image" && a.size > xy, h = d !== void 0 && !g && !v && !b;
  let S = "Open this file in Quick Look or its default app.";
  v ? S = "Use your SSH tools to download this file. Perch will not open a remote path on this machine." : g && (S = "Extract into a new folder beside this archive. Existing files are never overwritten.");
  let C = "No preview for this file type";
  v ? C = "Remote media is not available yet" : g ? C = "Compressed archive" : b ? (C = "Image too large to preview", S = `This image is ${Math.round(a.size / 1048576)} MB. Open it in Quick Look or its default app.`) : i && (C = "Preview unavailable", d === "image" && (S = "The image may be corrupt or in a format Perch cannot decode. Open it in Quick Look or its default app."));
  const E = (L) => {
    try {
      r.media[L](p);
    } catch (N) {
      console.error(`perch-media ${L}: ${N?.message ?? N}`);
    }
  }, T = d === "pdf" || d === "audio" || d === "video";
  return B.createElement(
    "section",
    { className: "flex min-h-0 min-w-0 flex-1 flex-col", "aria-label": `Previewing ${a.path}`, "data-testid": "workspace-file-asset" },
    B.createElement(
      "header",
      { className: "flex shrink-0 flex-wrap items-center gap-2 px-3 py-2 text-[0.75rem]" },
      B.createElement("strong", { className: "min-w-0 flex-1 truncate", title: a.path }, a.path),
      g && B.createElement(
        "button",
        { type: "button", className: Js, disabled: f?.state === "loading", onClick: () => r.command("files.extract", { workspaceId: n, path: a.path }) },
        f?.state === "loading" ? "Extracting…" : "Extract"
      ),
      !v && B.createElement("button", { type: "button", className: Js, onClick: () => E("quickLook") }, "Quick Look"),
      !v && B.createElement("button", { type: "button", className: Js, onClick: () => E("openDefault") }, "Open with Default App")
    ),
    f?.state === "ready" && B.createElement("p", { role: "status", className: "m-0 px-3 py-2 text-[0.75rem] text-subtext-0" }, `Extracted to ${f.destination}. Find it in the file tree.`),
    f?.state === "error" && B.createElement("p", { role: "alert", className: "m-0 px-3 py-2 text-[0.75rem] text-red" }, f.error),
    !h || i ? B.createElement(
      "div",
      { className: "grid flex-1 content-center justify-items-center gap-2 p-5 text-center text-[0.8rem] text-subtext-0" },
      B.createElement("strong", { className: "text-fg" }, C),
      B.createElement("span", null, S)
    ) : d === "image" ? B.createElement(Cy, { media: r.media, workspaceId: n, metadata: a, onFail: () => o(!0) }) : T && B.createElement(
      "div",
      { className: "grid flex-1 content-center justify-items-center gap-2 p-5 text-center text-[0.8rem] text-subtext-0", "data-testid": "workspace-file-card" },
      B.createElement("strong", { className: "text-fg" }, a.name),
      B.createElement("span", null, `${Sy[d]} · ${zy(a.size)}`),
      B.createElement("span", null, "Perch does not play or render this file. Open it in Quick Look or its default app.")
    )
  );
}
function Ay(n, a = !1) {
  const r = n.toLowerCase();
  if (a) return { kind: /^(node_modules|packages|crates|vendor)$/.test(r) ? "package" : r === "lib" ? "library" : "folder", tone: "text-subtext-0" };
  if (/^(package\.json|cargo\.toml|go\.mod|pyproject\.toml|gemfile|composer\.json)$/.test(r)) return { kind: "package", tone: "text-peach" };
  if (/^(dockerfile|containerfile)(\.|$)/.test(r)) return { kind: "package", tone: "text-blue" };
  if (/^(\.gitignore|\.gitattributes|\.gitmodules)$/.test(r)) return { kind: "branch", tone: "text-subtext-0" };
  if (/\.(tsx|jsx)$/.test(r)) return { kind: "react", tone: "text-blue" };
  if (/\.(css|scss|sass|less)$/.test(r)) return { kind: "style", tone: "text-mauve" };
  if (/\.(md|mdx|txt|rst)$/.test(r) || /^(readme|license|copying)(\.|$)/.test(r)) return { kind: "book", tone: "text-subtext-0" };
  if (/\.(json|jsonc|ya?ml|toml|lock|ini|conf)$/.test(r) || /^\.env(\.|$)/.test(r)) return { kind: "config", tone: "text-yellow" };
  if (/\.(png|jpe?g|gif|webp|svg|ico|avif)$/.test(r)) return { kind: "image", tone: "text-mauve" };
  const i = r.split(".").at(-1) ?? "", o = {
    ts: ["TS", "text-blue"],
    mts: ["TS", "text-blue"],
    cts: ["TS", "text-blue"],
    js: ["JS", "text-yellow"],
    mjs: ["JS", "text-yellow"],
    cjs: ["JS", "text-yellow"],
    rs: ["RS", "text-peach"],
    py: ["PY", "text-blue"],
    go: ["GO", "text-blue"],
    sh: ["SH", "text-green"],
    bash: ["SH", "text-green"],
    zsh: ["SH", "text-green"],
    c: ["C", "text-blue"],
    h: ["C", "text-blue"],
    cpp: ["C+", "text-blue"],
    java: ["J", "text-peach"]
  }, u = n.includes(".") && Object.hasOwn(o, i) ? o[i] : void 0;
  return u ? { kind: "language", tone: u[1], text: u[0] } : /\.(html?|vue|svelte)$/.test(r) ? { kind: "code", tone: "text-peach" } : { kind: "file", tone: "text-subtext-0" };
}
const jy = {
  file: "M9 2H3v12h10V6zM9 2v4h4",
  folder: "M2 5V4a1 1 0 0 1 1-1h3l2 2h5a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V5Z",
  package: "m8 1 6 3.5v7L8 15l-6-3.5v-7zM2 4.5 8 8l6-3.5M8 8v7M5 2.75l6 3.5v3",
  library: "M2 2h3v12H2zM7 2h3v12H7zM11 3l2-1 2 11-2 1z",
  style: "m6 2-2 12M12 2l-2 12M2 6h12M1 10h12",
  book: "M2 3h5l1 1 1-1h5v10H9l-1 1-1-1H2zM8 4v10",
  code: "m5 5-3 3 3 3m6-6 3 3-3 3M9 3 7 13",
  config: "M5 2H4a1 1 0 0 0-1 1v3L1 8l2 2v3a1 1 0 0 0 1 1h1M11 2h1a1 1 0 0 1 1 1v3l2 2-2 2v3a1 1 0 0 1-1 1h-1",
  branch: "M4 4.5v7M4 9h4a4 4 0 0 0 4-4v-.5",
  image: "M2 2h12v12H2zM2 11l4-4 3 3 2-2 3 3"
};
function Oy({ name: n, directory: a = !1, open: r = !1 }) {
  const { kind: i, tone: o, text: u } = Ay(n, a);
  return /* @__PURE__ */ P.jsxs("svg", { className: Ht("size-[calc(14px*var(--zoom,1))] shrink-0", o), "data-file-icon": i, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.25", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: [
    i === "react" ? /* @__PURE__ */ P.jsxs(P.Fragment, { children: [
      /* @__PURE__ */ P.jsx("ellipse", { cx: "8", cy: "8", rx: "7", ry: "2.5" }),
      /* @__PURE__ */ P.jsx("ellipse", { cx: "8", cy: "8", rx: "7", ry: "2.5", transform: "rotate(60 8 8)" }),
      /* @__PURE__ */ P.jsx("ellipse", { cx: "8", cy: "8", rx: "7", ry: "2.5", transform: "rotate(120 8 8)" }),
      /* @__PURE__ */ P.jsx("circle", { cx: "8", cy: "8", r: "1" })
    ] }) : u ? /* @__PURE__ */ P.jsx("text", { x: "8", y: "11", textAnchor: "middle", fill: "currentColor", stroke: "none", fontSize: "8", fontWeight: "600", fontFamily: "var(--font-mono)", children: u }) : /* @__PURE__ */ P.jsx("path", { d: i === "folder" && r ? "M2 5V3h4l2 2h5v2M2 7h13l-2 6H2z" : jy[i] }),
    i === "branch" && /* @__PURE__ */ P.jsxs(P.Fragment, { children: [
      /* @__PURE__ */ P.jsx("circle", { cx: "4", cy: "3", r: "1.5" }),
      /* @__PURE__ */ P.jsx("circle", { cx: "4", cy: "13", r: "1.5" }),
      /* @__PURE__ */ P.jsx("circle", { cx: "12", cy: "3", r: "1.5" })
    ] }),
    i === "image" && /* @__PURE__ */ P.jsx("circle", { cx: "10.5", cy: "5", r: "1" })
  ] });
}
const Ry = { unmodified: "", modified: "M", added: "A", deleted: "D", renamed: "R", copied: "C", typeChanged: "T", untracked: "U", ignored: "I", conflicted: "!" }, Nm = (n) => typeof n == "string" ? Ry[n] ?? "?" : "?", Tm = (n) => typeof n == "string" ? n === "unmodified" ? "unmodified" : n === "typeChanged" ? "type changed" : n : `unknown (${n.unknown})`;
function Yp(n) {
  const a = Nm(n.index), r = Nm(n.worktree), i = a === "!" || r === "!", o = i ? "!" : n.staged && n.unstaged ? `${a || "?"}/${r || "?"}` : n.staged ? a : r || a, u = `Git · Index: ${Tm(n.index)}; working tree: ${Tm(n.worktree)}${n.originalPath ? `; from ${n.originalPath}` : ""}`, f = i || o.includes("D") ? "text-red" : o === "U" || o === "A" || o === "C" ? "text-green" : o.includes("?") || o === "I" ? "text-subtext-0" : "text-yellow";
  return { label: o, title: u, tone: f };
}
function Dy(n) {
  const a = /* @__PURE__ */ new Map();
  for (const r of n) {
    const i = r.path.replace(/\/+$/, "");
    if (a.set(i, { ...a.get(i), entry: r }), !Yp(r).label || r.index === "ignored" || r.worktree === "ignored") continue;
    const o = [i];
    r.originalPath && (r.index === "renamed" || r.worktree === "renamed") && o.push(r.originalPath);
    for (const u of o) {
      let f = u.lastIndexOf("/");
      for (; f > 0; ) {
        const d = u.slice(0, f), p = a.get(d);
        a.set(d, { ...p, containsChanges: !0, conflicted: p?.conflicted || r.index === "conflicted" || r.worktree === "conflicted" }), f = d.lastIndexOf("/");
      }
    }
  }
  return a;
}
function Hy({ decoration: n, directory: a = !1 }) {
  if (!n) return null;
  if (a && n.containsChanges) return /* @__PURE__ */ P.jsx("span", { className: Ht("ml-1 size-1 shrink-0 rounded-full", n.conflicted ? "bg-red" : "bg-yellow"), role: "img", "aria-label": n.conflicted ? "Contains Git conflicts" : "Contains Git changes", title: n.conflicted ? "Contains Git conflicts" : "Contains Git changes", "data-testid": "file-git-summary" });
  if (!n.entry) return null;
  const { label: r, title: i, tone: o } = Yp(n.entry);
  return r ? /* @__PURE__ */ P.jsx("span", { className: Ht("ml-1 shrink-0 text-[10px] tabular-nums [font-family:var(--font-mono)]", o), "aria-label": i, title: i, "data-testid": "file-git-marker", children: r }) : null;
}
const By = "mode-switch group ml-auto flex items-center gap-[0.4rem] bg-transparent p-[0.2rem] [border:none] [font-family:inherit]", Vp = "text-[0.72rem] font-semibold tracking-[0.03em] text-overlay-1 uppercase [transition:color_0.15s_ease]", Uy = `${Vp} group-aria-[checked=false]:text-accent`, qy = `${Vp} group-aria-checked:text-accent`, Ly = "relative h-[1.3rem] w-[2.4rem] shrink-0 rounded-[999px] border border-overlay-0 bg-surface-1 [transition:background_0.15s_ease] group-aria-checked:border-accent group-aria-checked:bg-panel-bg", Gy = "absolute top-px left-px h-[1.1rem] w-[1.1rem] rounded-[50%] bg-fg [box-shadow:0_1px_2px_rgba(0,0,0,0.3)] [transition:transform_0.15s_ease,background_0.15s_ease] group-aria-checked:bg-accent group-aria-checked:[transform:translateX(1.1rem)]";
function Yy({
  mode: n,
  onChange: a,
  testId: r = "mode-switch",
  disabled: i = !1
}) {
  const o = n === "cli";
  return /* @__PURE__ */ P.jsxs(
    "button",
    {
      type: "button",
      className: By,
      "data-testid": r,
      role: "switch",
      "aria-checked": o,
      "aria-label": "Toggle UI / CLI mode",
      disabled: i,
      onClick: () => a(o ? "ui" : "cli"),
      children: [
        /* @__PURE__ */ P.jsx("span", { className: Ht("mode-switch__label mode-switch__label--ui", Uy), children: "UI" }),
        /* @__PURE__ */ P.jsx("span", { className: Ht("mode-switch__track", Ly), children: /* @__PURE__ */ P.jsx("span", { className: Ht("mode-switch__thumb", Gy) }) }),
        /* @__PURE__ */ P.jsx("span", { className: Ht("mode-switch__label mode-switch__label--cli", qy), children: "CLI" })
      ]
    }
  );
}
const wl = function(n, a) {
  let o = n;
  const u = lr[a];
  let f = null, d = 0, p = null;
  const v = [], g = {}, b = function(y, w) {
    d = o * 4 + 17, f = (function(x) {
      const k = new Array(x);
      for (let z = 0; z < x; z += 1) {
        k[z] = new Array(x);
        for (let O = 0; O < x; O += 1)
          k[z][O] = null;
      }
      return k;
    })(d), h(0, 0), h(d - 7, 0), h(0, d - 7), E(), C(), L(y, w), o >= 7 && T(y), p == null && (p = Z(o, u, v)), N(p, w);
  }, h = function(y, w) {
    for (let x = -1; x <= 7; x += 1)
      if (!(y + x <= -1 || d <= y + x))
        for (let k = -1; k <= 7; k += 1)
          w + k <= -1 || d <= w + k || (0 <= x && x <= 6 && (k == 0 || k == 6) || 0 <= k && k <= 6 && (x == 0 || x == 6) || 2 <= x && x <= 4 && 2 <= k && k <= 4 ? f[y + x][w + k] = !0 : f[y + x][w + k] = !1);
  }, S = function() {
    let y = 0, w = 0;
    for (let x = 0; x < 8; x += 1) {
      b(!0, x);
      const k = oa.getLostPoint(g);
      (x == 0 || y > k) && (y = k, w = x);
    }
    return w;
  }, C = function() {
    for (let y = 8; y < d - 8; y += 1)
      f[y][6] == null && (f[y][6] = y % 2 == 0);
    for (let y = 8; y < d - 8; y += 1)
      f[6][y] == null && (f[6][y] = y % 2 == 0);
  }, E = function() {
    const y = oa.getPatternPosition(o);
    for (let w = 0; w < y.length; w += 1)
      for (let x = 0; x < y.length; x += 1) {
        const k = y[w], z = y[x];
        if (f[k][z] == null)
          for (let O = -2; O <= 2; O += 1)
            for (let q = -2; q <= 2; q += 1)
              O == -2 || O == 2 || q == -2 || q == 2 || O == 0 && q == 0 ? f[k + O][z + q] = !0 : f[k + O][z + q] = !1;
      }
  }, T = function(y) {
    const w = oa.getBCHTypeNumber(o);
    for (let x = 0; x < 18; x += 1) {
      const k = !y && (w >> x & 1) == 1;
      f[Math.floor(x / 3)][x % 3 + d - 8 - 3] = k;
    }
    for (let x = 0; x < 18; x += 1) {
      const k = !y && (w >> x & 1) == 1;
      f[x % 3 + d - 8 - 3][Math.floor(x / 3)] = k;
    }
  }, L = function(y, w) {
    const x = u << 3 | w, k = oa.getBCHTypeInfo(x);
    for (let z = 0; z < 15; z += 1) {
      const O = !y && (k >> z & 1) == 1;
      z < 6 ? f[z][8] = O : z < 8 ? f[z + 1][8] = O : f[d - 15 + z][8] = O;
    }
    for (let z = 0; z < 15; z += 1) {
      const O = !y && (k >> z & 1) == 1;
      z < 8 ? f[8][d - z - 1] = O : z < 9 ? f[8][15 - z - 1 + 1] = O : f[8][15 - z - 1] = O;
    }
    f[d - 8][8] = !y;
  }, N = function(y, w) {
    let x = -1, k = d - 1, z = 7, O = 0;
    const q = oa.getMaskFunction(w);
    for (let H = d - 1; H > 0; H -= 2)
      for (H == 6 && (H -= 1); ; ) {
        for (let V = 0; V < 2; V += 1)
          if (f[k][H - V] == null) {
            let j = !1;
            O < y.length && (j = (y[O] >>> z & 1) == 1), q(k, H - V) && (j = !j), f[k][H - V] = j, z -= 1, z == -1 && (O += 1, z = 7);
          }
        if (k += x, k < 0 || d <= k) {
          k -= x, x = -x;
          break;
        }
      }
  }, D = function(y, w) {
    let x = 0, k = 0, z = 0;
    const O = new Array(w.length), q = new Array(w.length);
    for (let G = 0; G < w.length; G += 1) {
      const $ = w[G].dataCount, Q = w[G].totalCount - $;
      k = Math.max(k, $), z = Math.max(z, Q), O[G] = new Array($);
      for (let at = 0; at < O[G].length; at += 1)
        O[G][at] = 255 & y.getBuffer()[at + x];
      x += $;
      const W = oa.getErrorCorrectPolynomial(Q), F = dr(O[G], W.getLength() - 1).mod(W);
      q[G] = new Array(W.getLength() - 1);
      for (let at = 0; at < q[G].length; at += 1) {
        const lt = at + F.getLength() - q[G].length;
        q[G][at] = lt >= 0 ? F.getAt(lt) : 0;
      }
    }
    let H = 0;
    for (let G = 0; G < w.length; G += 1)
      H += w[G].totalCount;
    const V = new Array(H);
    let j = 0;
    for (let G = 0; G < k; G += 1)
      for (let $ = 0; $ < w.length; $ += 1)
        G < O[$].length && (V[j] = O[$][G], j += 1);
    for (let G = 0; G < z; G += 1)
      for (let $ = 0; $ < w.length; $ += 1)
        G < q[$].length && (V[j] = q[$][G], j += 1);
    return V;
  }, Z = function(y, w, x) {
    const k = Cm.getRSBlocks(y, w), z = Mm();
    for (let q = 0; q < x.length; q += 1) {
      const H = x[q];
      z.put(H.getMode(), 4), z.put(H.getLength(), oa.getLengthInBits(H.getMode(), y)), H.write(z);
    }
    let O = 0;
    for (let q = 0; q < k.length; q += 1)
      O += k[q].dataCount;
    if (z.getLengthInBits() > O * 8)
      throw "code length overflow. (" + z.getLengthInBits() + ">" + O * 8 + ")";
    for (z.getLengthInBits() + 4 <= O * 8 && z.put(0, 4); z.getLengthInBits() % 8 != 0; )
      z.putBit(!1);
    for (; !(z.getLengthInBits() >= O * 8 || (z.put(236, 8), z.getLengthInBits() >= O * 8)); )
      z.put(17, 8);
    return D(z, k);
  };
  g.addData = function(y, w) {
    w = w || "Byte";
    let x = null;
    switch (w) {
      case "Numeric":
        x = Vy(y);
        break;
      case "Alphanumeric":
        x = Qy(y);
        break;
      case "Byte":
        x = Ky(y);
        break;
      case "Kanji":
        x = Xy(y);
        break;
      default:
        throw "mode:" + w;
    }
    v.push(x), p = null;
  }, g.isDark = function(y, w) {
    if (y < 0 || d <= y || w < 0 || d <= w)
      throw y + "," + w;
    return f[y][w];
  }, g.getModuleCount = function() {
    return d;
  }, g.make = function() {
    if (o < 1) {
      let y = 1;
      for (; y < 40; y++) {
        const w = Cm.getRSBlocks(y, u), x = Mm();
        for (let z = 0; z < v.length; z++) {
          const O = v[z];
          x.put(O.getMode(), 4), x.put(O.getLength(), oa.getLengthInBits(O.getMode(), y)), O.write(x);
        }
        let k = 0;
        for (let z = 0; z < w.length; z++)
          k += w[z].dataCount;
        if (x.getLengthInBits() <= k * 8)
          break;
      }
      o = y;
    }
    b(!1, S());
  }, g.createTableTag = function(y, w) {
    y = y || 2, w = typeof w > "u" ? y * 4 : w;
    let x = "";
    x += '<table style="', x += " border-width: 0px; border-style: none;", x += " border-collapse: collapse;", x += " padding: 0px; margin: " + w + "px;", x += '">', x += "<tbody>";
    for (let k = 0; k < g.getModuleCount(); k += 1) {
      x += "<tr>";
      for (let z = 0; z < g.getModuleCount(); z += 1)
        x += '<td style="', x += " border-width: 0px; border-style: none;", x += " border-collapse: collapse;", x += " padding: 0px; margin: 0px;", x += " width: " + y + "px;", x += " height: " + y + "px;", x += " background-color: ", x += g.isDark(k, z) ? "#000000" : "#ffffff", x += ";", x += '"/>';
      x += "</tr>";
    }
    return x += "</tbody>", x += "</table>", x;
  }, g.createSvgTag = function(y, w, x, k) {
    let z = {};
    typeof arguments[0] == "object" && (z = arguments[0], y = z.cellSize, w = z.margin, x = z.alt, k = z.title), y = y || 2, w = typeof w > "u" ? y * 4 : w, x = typeof x == "string" ? { text: x } : x || {}, x.text = x.text || null, x.id = x.text ? x.id || "qrcode-description" : null, k = typeof k == "string" ? { text: k } : k || {}, k.text = k.text || null, k.id = k.text ? k.id || "qrcode-title" : null;
    const O = g.getModuleCount() * y + w * 2;
    let q, H, V, j, G = "", $;
    for ($ = "l" + y + ",0 0," + y + " -" + y + ",0 0,-" + y + "z ", G += '<svg version="1.1" xmlns="http://www.w3.org/2000/svg"', G += z.scalable ? "" : ' width="' + O + 'px" height="' + O + 'px"', G += ' viewBox="0 0 ' + O + " " + O + '" ', G += ' preserveAspectRatio="xMinYMin meet"', G += k.text || x.text ? ' role="img" aria-labelledby="' + J([k.id, x.id].join(" ").trim()) + '"' : "", G += ">", G += k.text ? '<title id="' + J(k.id) + '">' + J(k.text) + "</title>" : "", G += x.text ? '<description id="' + J(x.id) + '">' + J(x.text) + "</description>" : "", G += '<rect width="100%" height="100%" fill="white" cx="0" cy="0"/>', G += '<path d="', V = 0; V < g.getModuleCount(); V += 1)
      for (j = V * y + w, q = 0; q < g.getModuleCount(); q += 1)
        g.isDark(V, q) && (H = q * y + w, G += "M" + H + "," + j + $);
    return G += '" stroke="transparent" fill="black"/>', G += "</svg>", G;
  }, g.createDataURL = function(y, w) {
    y = y || 2, w = typeof w > "u" ? y * 4 : w;
    const x = g.getModuleCount() * y + w * 2, k = w, z = x - w;
    return $y(x, x, function(O, q) {
      if (k <= O && O < z && k <= q && q < z) {
        const H = Math.floor((O - k) / y), V = Math.floor((q - k) / y);
        return g.isDark(V, H) ? 0 : 1;
      } else
        return 1;
    });
  }, g.createImgTag = function(y, w, x) {
    y = y || 2, w = typeof w > "u" ? y * 4 : w;
    const k = g.getModuleCount() * y + w * 2;
    let z = "";
    return z += "<img", z += ' src="', z += g.createDataURL(y, w), z += '"', z += ' width="', z += k, z += '"', z += ' height="', z += k, z += '"', x && (z += ' alt="', z += J(x), z += '"'), z += "/>", z;
  };
  const J = function(y) {
    let w = "";
    for (let x = 0; x < y.length; x += 1) {
      const k = y.charAt(x);
      switch (k) {
        case "<":
          w += "&lt;";
          break;
        case ">":
          w += "&gt;";
          break;
        case "&":
          w += "&amp;";
          break;
        case '"':
          w += "&quot;";
          break;
        default:
          w += k;
          break;
      }
    }
    return w;
  }, R = function(y) {
    y = typeof y > "u" ? 2 : y;
    const x = g.getModuleCount() * 1 + y * 2, k = y, z = x - y;
    let O, q, H, V, j;
    const G = {
      "██": "█",
      "█ ": "▀",
      " █": "▄",
      "  ": " "
    }, $ = {
      "██": "▀",
      "█ ": "▀",
      " █": " ",
      "  ": " "
    };
    let Q = "";
    for (O = 0; O < x; O += 2) {
      for (H = Math.floor((O - k) / 1), V = Math.floor((O + 1 - k) / 1), q = 0; q < x; q += 1)
        j = "█", k <= q && q < z && k <= O && O < z && g.isDark(H, Math.floor((q - k) / 1)) && (j = " "), k <= q && q < z && k <= O + 1 && O + 1 < z && g.isDark(V, Math.floor((q - k) / 1)) ? j += " " : j += "█", Q += y < 1 && O + 1 >= z ? $[j] : G[j];
      Q += `
`;
    }
    return x % 2 && y > 0 ? Q.substring(0, Q.length - x - 1) + Array(x + 1).join("▀") : Q.substring(0, Q.length - 1);
  };
  return g.createASCII = function(y, w) {
    if (y = y || 1, y < 2)
      return R(w);
    y -= 1, w = typeof w > "u" ? y * 2 : w;
    const x = g.getModuleCount() * y + w * 2, k = w, z = x - w;
    let O, q, H, V;
    const j = Array(y + 1).join("██"), G = Array(y + 1).join("  ");
    let $ = "", Q = "";
    for (O = 0; O < x; O += 1) {
      for (H = Math.floor((O - k) / y), Q = "", q = 0; q < x; q += 1)
        V = 1, k <= q && q < z && k <= O && O < z && g.isDark(H, Math.floor((q - k) / y)) && (V = 0), Q += V ? j : G;
      for (H = 0; H < y; H += 1)
        $ += Q + `
`;
    }
    return $.substring(0, $.length - 1);
  }, g.renderTo2dContext = function(y, w) {
    w = w || 2;
    const x = g.getModuleCount();
    for (let k = 0; k < x; k++)
      for (let z = 0; z < x; z++)
        y.fillStyle = g.isDark(k, z) ? "black" : "white", y.fillRect(z * w, k * w, w, w);
  }, g;
};
wl.stringToBytes = function(n) {
  const a = [];
  for (let r = 0; r < n.length; r += 1) {
    const i = n.charCodeAt(r);
    a.push(i & 255);
  }
  return a;
};
wl.createStringToBytes = function(n, a) {
  const r = (function() {
    const o = Jy(n), u = function() {
      const p = o.read();
      if (p == -1) throw "eof";
      return p;
    };
    let f = 0;
    const d = {};
    for (; ; ) {
      const p = o.read();
      if (p == -1) break;
      const v = u(), g = u(), b = u(), h = String.fromCharCode(p << 8 | v), S = g << 8 | b;
      d[h] = S, f += 1;
    }
    if (f != a)
      throw f + " != " + a;
    return d;
  })(), i = 63;
  return function(o) {
    const u = [];
    for (let f = 0; f < o.length; f += 1) {
      const d = o.charCodeAt(f);
      if (d < 128)
        u.push(d);
      else {
        const p = r[o.charAt(f)];
        typeof p == "number" ? (p & 255) == p ? u.push(p) : (u.push(p >>> 8), u.push(p & 255)) : u.push(i);
      }
    }
    return u;
  };
};
const we = {
  MODE_NUMBER: 1,
  MODE_ALPHA_NUM: 2,
  MODE_8BIT_BYTE: 4,
  MODE_KANJI: 8
}, lr = {
  L: 1,
  M: 0,
  Q: 3,
  H: 2
}, ia = {
  PATTERN000: 0,
  PATTERN001: 1,
  PATTERN010: 2,
  PATTERN011: 3,
  PATTERN100: 4,
  PATTERN101: 5,
  PATTERN110: 6,
  PATTERN111: 7
}, oa = (function() {
  const n = [
    [],
    [6, 18],
    [6, 22],
    [6, 26],
    [6, 30],
    [6, 34],
    [6, 22, 38],
    [6, 24, 42],
    [6, 26, 46],
    [6, 28, 50],
    [6, 30, 54],
    [6, 32, 58],
    [6, 34, 62],
    [6, 26, 46, 66],
    [6, 26, 48, 70],
    [6, 26, 50, 74],
    [6, 30, 54, 78],
    [6, 30, 56, 82],
    [6, 30, 58, 86],
    [6, 34, 62, 90],
    [6, 28, 50, 72, 94],
    [6, 26, 50, 74, 98],
    [6, 30, 54, 78, 102],
    [6, 28, 54, 80, 106],
    [6, 32, 58, 84, 110],
    [6, 30, 58, 86, 114],
    [6, 34, 62, 90, 118],
    [6, 26, 50, 74, 98, 122],
    [6, 30, 54, 78, 102, 126],
    [6, 26, 52, 78, 104, 130],
    [6, 30, 56, 82, 108, 134],
    [6, 34, 60, 86, 112, 138],
    [6, 30, 58, 86, 114, 142],
    [6, 34, 62, 90, 118, 146],
    [6, 30, 54, 78, 102, 126, 150],
    [6, 24, 50, 76, 102, 128, 154],
    [6, 28, 54, 80, 106, 132, 158],
    [6, 32, 58, 84, 110, 136, 162],
    [6, 26, 54, 82, 110, 138, 166],
    [6, 30, 58, 86, 114, 142, 170]
  ], a = 1335, r = 7973, i = 21522, o = {}, u = function(f) {
    let d = 0;
    for (; f != 0; )
      d += 1, f >>>= 1;
    return d;
  };
  return o.getBCHTypeInfo = function(f) {
    let d = f << 10;
    for (; u(d) - u(a) >= 0; )
      d ^= a << u(d) - u(a);
    return (f << 10 | d) ^ i;
  }, o.getBCHTypeNumber = function(f) {
    let d = f << 12;
    for (; u(d) - u(r) >= 0; )
      d ^= r << u(d) - u(r);
    return f << 12 | d;
  }, o.getPatternPosition = function(f) {
    return n[f - 1];
  }, o.getMaskFunction = function(f) {
    switch (f) {
      case ia.PATTERN000:
        return function(d, p) {
          return (d + p) % 2 == 0;
        };
      case ia.PATTERN001:
        return function(d, p) {
          return d % 2 == 0;
        };
      case ia.PATTERN010:
        return function(d, p) {
          return p % 3 == 0;
        };
      case ia.PATTERN011:
        return function(d, p) {
          return (d + p) % 3 == 0;
        };
      case ia.PATTERN100:
        return function(d, p) {
          return (Math.floor(d / 2) + Math.floor(p / 3)) % 2 == 0;
        };
      case ia.PATTERN101:
        return function(d, p) {
          return d * p % 2 + d * p % 3 == 0;
        };
      case ia.PATTERN110:
        return function(d, p) {
          return (d * p % 2 + d * p % 3) % 2 == 0;
        };
      case ia.PATTERN111:
        return function(d, p) {
          return (d * p % 3 + (d + p) % 2) % 2 == 0;
        };
      default:
        throw "bad maskPattern:" + f;
    }
  }, o.getErrorCorrectPolynomial = function(f) {
    let d = dr([1], 0);
    for (let p = 0; p < f; p += 1)
      d = d.multiply(dr([1, sa.gexp(p)], 0));
    return d;
  }, o.getLengthInBits = function(f, d) {
    if (1 <= d && d < 10)
      switch (f) {
        case we.MODE_NUMBER:
          return 10;
        case we.MODE_ALPHA_NUM:
          return 9;
        case we.MODE_8BIT_BYTE:
          return 8;
        case we.MODE_KANJI:
          return 8;
        default:
          throw "mode:" + f;
      }
    else if (d < 27)
      switch (f) {
        case we.MODE_NUMBER:
          return 12;
        case we.MODE_ALPHA_NUM:
          return 11;
        case we.MODE_8BIT_BYTE:
          return 16;
        case we.MODE_KANJI:
          return 10;
        default:
          throw "mode:" + f;
      }
    else if (d < 41)
      switch (f) {
        case we.MODE_NUMBER:
          return 14;
        case we.MODE_ALPHA_NUM:
          return 13;
        case we.MODE_8BIT_BYTE:
          return 16;
        case we.MODE_KANJI:
          return 12;
        default:
          throw "mode:" + f;
      }
    else
      throw "type:" + d;
  }, o.getLostPoint = function(f) {
    const d = f.getModuleCount();
    let p = 0;
    for (let b = 0; b < d; b += 1)
      for (let h = 0; h < d; h += 1) {
        let S = 0;
        const C = f.isDark(b, h);
        for (let E = -1; E <= 1; E += 1)
          if (!(b + E < 0 || d <= b + E))
            for (let T = -1; T <= 1; T += 1)
              h + T < 0 || d <= h + T || E == 0 && T == 0 || C == f.isDark(b + E, h + T) && (S += 1);
        S > 5 && (p += 3 + S - 5);
      }
    for (let b = 0; b < d - 1; b += 1)
      for (let h = 0; h < d - 1; h += 1) {
        let S = 0;
        f.isDark(b, h) && (S += 1), f.isDark(b + 1, h) && (S += 1), f.isDark(b, h + 1) && (S += 1), f.isDark(b + 1, h + 1) && (S += 1), (S == 0 || S == 4) && (p += 3);
      }
    for (let b = 0; b < d; b += 1)
      for (let h = 0; h < d - 6; h += 1)
        f.isDark(b, h) && !f.isDark(b, h + 1) && f.isDark(b, h + 2) && f.isDark(b, h + 3) && f.isDark(b, h + 4) && !f.isDark(b, h + 5) && f.isDark(b, h + 6) && (p += 40);
    for (let b = 0; b < d; b += 1)
      for (let h = 0; h < d - 6; h += 1)
        f.isDark(h, b) && !f.isDark(h + 1, b) && f.isDark(h + 2, b) && f.isDark(h + 3, b) && f.isDark(h + 4, b) && !f.isDark(h + 5, b) && f.isDark(h + 6, b) && (p += 40);
    let v = 0;
    for (let b = 0; b < d; b += 1)
      for (let h = 0; h < d; h += 1)
        f.isDark(h, b) && (v += 1);
    const g = Math.abs(100 * v / d / d - 50) / 5;
    return p += g * 10, p;
  }, o;
})(), sa = (function() {
  const n = new Array(256), a = new Array(256);
  for (let i = 0; i < 8; i += 1)
    n[i] = 1 << i;
  for (let i = 8; i < 256; i += 1)
    n[i] = n[i - 4] ^ n[i - 5] ^ n[i - 6] ^ n[i - 8];
  for (let i = 0; i < 255; i += 1)
    a[n[i]] = i;
  const r = {};
  return r.glog = function(i) {
    if (i < 1)
      throw "glog(" + i + ")";
    return a[i];
  }, r.gexp = function(i) {
    for (; i < 0; )
      i += 255;
    for (; i >= 256; )
      i -= 255;
    return n[i];
  }, r;
})(), dr = function(n, a) {
  if (typeof n.length > "u")
    throw n.length + "/" + a;
  const r = (function() {
    let o = 0;
    for (; o < n.length && n[o] == 0; )
      o += 1;
    const u = new Array(n.length - o + a);
    for (let f = 0; f < n.length - o; f += 1)
      u[f] = n[f + o];
    return u;
  })(), i = {};
  return i.getAt = function(o) {
    return r[o];
  }, i.getLength = function() {
    return r.length;
  }, i.multiply = function(o) {
    const u = new Array(i.getLength() + o.getLength() - 1);
    for (let f = 0; f < i.getLength(); f += 1)
      for (let d = 0; d < o.getLength(); d += 1)
        u[f + d] ^= sa.gexp(sa.glog(i.getAt(f)) + sa.glog(o.getAt(d)));
    return dr(u, 0);
  }, i.mod = function(o) {
    if (i.getLength() - o.getLength() < 0)
      return i;
    const u = sa.glog(i.getAt(0)) - sa.glog(o.getAt(0)), f = new Array(i.getLength());
    for (let d = 0; d < i.getLength(); d += 1)
      f[d] = i.getAt(d);
    for (let d = 0; d < o.getLength(); d += 1)
      f[d] ^= sa.gexp(sa.glog(o.getAt(d)) + u);
    return dr(f, 0).mod(o);
  }, i;
}, Cm = (function() {
  const n = [
    // L
    // M
    // Q
    // H
    // 1
    [1, 26, 19],
    [1, 26, 16],
    [1, 26, 13],
    [1, 26, 9],
    // 2
    [1, 44, 34],
    [1, 44, 28],
    [1, 44, 22],
    [1, 44, 16],
    // 3
    [1, 70, 55],
    [1, 70, 44],
    [2, 35, 17],
    [2, 35, 13],
    // 4
    [1, 100, 80],
    [2, 50, 32],
    [2, 50, 24],
    [4, 25, 9],
    // 5
    [1, 134, 108],
    [2, 67, 43],
    [2, 33, 15, 2, 34, 16],
    [2, 33, 11, 2, 34, 12],
    // 6
    [2, 86, 68],
    [4, 43, 27],
    [4, 43, 19],
    [4, 43, 15],
    // 7
    [2, 98, 78],
    [4, 49, 31],
    [2, 32, 14, 4, 33, 15],
    [4, 39, 13, 1, 40, 14],
    // 8
    [2, 121, 97],
    [2, 60, 38, 2, 61, 39],
    [4, 40, 18, 2, 41, 19],
    [4, 40, 14, 2, 41, 15],
    // 9
    [2, 146, 116],
    [3, 58, 36, 2, 59, 37],
    [4, 36, 16, 4, 37, 17],
    [4, 36, 12, 4, 37, 13],
    // 10
    [2, 86, 68, 2, 87, 69],
    [4, 69, 43, 1, 70, 44],
    [6, 43, 19, 2, 44, 20],
    [6, 43, 15, 2, 44, 16],
    // 11
    [4, 101, 81],
    [1, 80, 50, 4, 81, 51],
    [4, 50, 22, 4, 51, 23],
    [3, 36, 12, 8, 37, 13],
    // 12
    [2, 116, 92, 2, 117, 93],
    [6, 58, 36, 2, 59, 37],
    [4, 46, 20, 6, 47, 21],
    [7, 42, 14, 4, 43, 15],
    // 13
    [4, 133, 107],
    [8, 59, 37, 1, 60, 38],
    [8, 44, 20, 4, 45, 21],
    [12, 33, 11, 4, 34, 12],
    // 14
    [3, 145, 115, 1, 146, 116],
    [4, 64, 40, 5, 65, 41],
    [11, 36, 16, 5, 37, 17],
    [11, 36, 12, 5, 37, 13],
    // 15
    [5, 109, 87, 1, 110, 88],
    [5, 65, 41, 5, 66, 42],
    [5, 54, 24, 7, 55, 25],
    [11, 36, 12, 7, 37, 13],
    // 16
    [5, 122, 98, 1, 123, 99],
    [7, 73, 45, 3, 74, 46],
    [15, 43, 19, 2, 44, 20],
    [3, 45, 15, 13, 46, 16],
    // 17
    [1, 135, 107, 5, 136, 108],
    [10, 74, 46, 1, 75, 47],
    [1, 50, 22, 15, 51, 23],
    [2, 42, 14, 17, 43, 15],
    // 18
    [5, 150, 120, 1, 151, 121],
    [9, 69, 43, 4, 70, 44],
    [17, 50, 22, 1, 51, 23],
    [2, 42, 14, 19, 43, 15],
    // 19
    [3, 141, 113, 4, 142, 114],
    [3, 70, 44, 11, 71, 45],
    [17, 47, 21, 4, 48, 22],
    [9, 39, 13, 16, 40, 14],
    // 20
    [3, 135, 107, 5, 136, 108],
    [3, 67, 41, 13, 68, 42],
    [15, 54, 24, 5, 55, 25],
    [15, 43, 15, 10, 44, 16],
    // 21
    [4, 144, 116, 4, 145, 117],
    [17, 68, 42],
    [17, 50, 22, 6, 51, 23],
    [19, 46, 16, 6, 47, 17],
    // 22
    [2, 139, 111, 7, 140, 112],
    [17, 74, 46],
    [7, 54, 24, 16, 55, 25],
    [34, 37, 13],
    // 23
    [4, 151, 121, 5, 152, 122],
    [4, 75, 47, 14, 76, 48],
    [11, 54, 24, 14, 55, 25],
    [16, 45, 15, 14, 46, 16],
    // 24
    [6, 147, 117, 4, 148, 118],
    [6, 73, 45, 14, 74, 46],
    [11, 54, 24, 16, 55, 25],
    [30, 46, 16, 2, 47, 17],
    // 25
    [8, 132, 106, 4, 133, 107],
    [8, 75, 47, 13, 76, 48],
    [7, 54, 24, 22, 55, 25],
    [22, 45, 15, 13, 46, 16],
    // 26
    [10, 142, 114, 2, 143, 115],
    [19, 74, 46, 4, 75, 47],
    [28, 50, 22, 6, 51, 23],
    [33, 46, 16, 4, 47, 17],
    // 27
    [8, 152, 122, 4, 153, 123],
    [22, 73, 45, 3, 74, 46],
    [8, 53, 23, 26, 54, 24],
    [12, 45, 15, 28, 46, 16],
    // 28
    [3, 147, 117, 10, 148, 118],
    [3, 73, 45, 23, 74, 46],
    [4, 54, 24, 31, 55, 25],
    [11, 45, 15, 31, 46, 16],
    // 29
    [7, 146, 116, 7, 147, 117],
    [21, 73, 45, 7, 74, 46],
    [1, 53, 23, 37, 54, 24],
    [19, 45, 15, 26, 46, 16],
    // 30
    [5, 145, 115, 10, 146, 116],
    [19, 75, 47, 10, 76, 48],
    [15, 54, 24, 25, 55, 25],
    [23, 45, 15, 25, 46, 16],
    // 31
    [13, 145, 115, 3, 146, 116],
    [2, 74, 46, 29, 75, 47],
    [42, 54, 24, 1, 55, 25],
    [23, 45, 15, 28, 46, 16],
    // 32
    [17, 145, 115],
    [10, 74, 46, 23, 75, 47],
    [10, 54, 24, 35, 55, 25],
    [19, 45, 15, 35, 46, 16],
    // 33
    [17, 145, 115, 1, 146, 116],
    [14, 74, 46, 21, 75, 47],
    [29, 54, 24, 19, 55, 25],
    [11, 45, 15, 46, 46, 16],
    // 34
    [13, 145, 115, 6, 146, 116],
    [14, 74, 46, 23, 75, 47],
    [44, 54, 24, 7, 55, 25],
    [59, 46, 16, 1, 47, 17],
    // 35
    [12, 151, 121, 7, 152, 122],
    [12, 75, 47, 26, 76, 48],
    [39, 54, 24, 14, 55, 25],
    [22, 45, 15, 41, 46, 16],
    // 36
    [6, 151, 121, 14, 152, 122],
    [6, 75, 47, 34, 76, 48],
    [46, 54, 24, 10, 55, 25],
    [2, 45, 15, 64, 46, 16],
    // 37
    [17, 152, 122, 4, 153, 123],
    [29, 74, 46, 14, 75, 47],
    [49, 54, 24, 10, 55, 25],
    [24, 45, 15, 46, 46, 16],
    // 38
    [4, 152, 122, 18, 153, 123],
    [13, 74, 46, 32, 75, 47],
    [48, 54, 24, 14, 55, 25],
    [42, 45, 15, 32, 46, 16],
    // 39
    [20, 147, 117, 4, 148, 118],
    [40, 75, 47, 7, 76, 48],
    [43, 54, 24, 22, 55, 25],
    [10, 45, 15, 67, 46, 16],
    // 40
    [19, 148, 118, 6, 149, 119],
    [18, 75, 47, 31, 76, 48],
    [34, 54, 24, 34, 55, 25],
    [20, 45, 15, 61, 46, 16]
  ], a = function(o, u) {
    const f = {};
    return f.totalCount = o, f.dataCount = u, f;
  }, r = {}, i = function(o, u) {
    switch (u) {
      case lr.L:
        return n[(o - 1) * 4 + 0];
      case lr.M:
        return n[(o - 1) * 4 + 1];
      case lr.Q:
        return n[(o - 1) * 4 + 2];
      case lr.H:
        return n[(o - 1) * 4 + 3];
      default:
        return;
    }
  };
  return r.getRSBlocks = function(o, u) {
    const f = i(o, u);
    if (typeof f > "u")
      throw "bad rs block @ typeNumber:" + o + "/errorCorrectionLevel:" + u;
    const d = f.length / 3, p = [];
    for (let v = 0; v < d; v += 1) {
      const g = f[v * 3 + 0], b = f[v * 3 + 1], h = f[v * 3 + 2];
      for (let S = 0; S < g; S += 1)
        p.push(a(b, h));
    }
    return p;
  }, r;
})(), Mm = function() {
  const n = [];
  let a = 0;
  const r = {};
  return r.getBuffer = function() {
    return n;
  }, r.getAt = function(i) {
    const o = Math.floor(i / 8);
    return (n[o] >>> 7 - i % 8 & 1) == 1;
  }, r.put = function(i, o) {
    for (let u = 0; u < o; u += 1)
      r.putBit((i >>> o - u - 1 & 1) == 1);
  }, r.getLengthInBits = function() {
    return a;
  }, r.putBit = function(i) {
    const o = Math.floor(a / 8);
    n.length <= o && n.push(0), i && (n[o] |= 128 >>> a % 8), a += 1;
  }, r;
}, Vy = function(n) {
  const a = we.MODE_NUMBER, r = n, i = {};
  i.getMode = function() {
    return a;
  }, i.getLength = function(f) {
    return r.length;
  }, i.write = function(f) {
    const d = r;
    let p = 0;
    for (; p + 2 < d.length; )
      f.put(o(d.substring(p, p + 3)), 10), p += 3;
    p < d.length && (d.length - p == 1 ? f.put(o(d.substring(p, p + 1)), 4) : d.length - p == 2 && f.put(o(d.substring(p, p + 2)), 7));
  };
  const o = function(f) {
    let d = 0;
    for (let p = 0; p < f.length; p += 1)
      d = d * 10 + u(f.charAt(p));
    return d;
  }, u = function(f) {
    if ("0" <= f && f <= "9")
      return f.charCodeAt(0) - 48;
    throw "illegal char :" + f;
  };
  return i;
}, Qy = function(n) {
  const a = we.MODE_ALPHA_NUM, r = n, i = {};
  i.getMode = function() {
    return a;
  }, i.getLength = function(u) {
    return r.length;
  }, i.write = function(u) {
    const f = r;
    let d = 0;
    for (; d + 1 < f.length; )
      u.put(
        o(f.charAt(d)) * 45 + o(f.charAt(d + 1)),
        11
      ), d += 2;
    d < f.length && u.put(o(f.charAt(d)), 6);
  };
  const o = function(u) {
    if ("0" <= u && u <= "9")
      return u.charCodeAt(0) - 48;
    if ("A" <= u && u <= "Z")
      return u.charCodeAt(0) - 65 + 10;
    switch (u) {
      case " ":
        return 36;
      case "$":
        return 37;
      case "%":
        return 38;
      case "*":
        return 39;
      case "+":
        return 40;
      case "-":
        return 41;
      case ".":
        return 42;
      case "/":
        return 43;
      case ":":
        return 44;
      default:
        throw "illegal char :" + u;
    }
  };
  return i;
}, Ky = function(n) {
  const a = we.MODE_8BIT_BYTE, r = wl.stringToBytes(n), i = {};
  return i.getMode = function() {
    return a;
  }, i.getLength = function(o) {
    return r.length;
  }, i.write = function(o) {
    for (let u = 0; u < r.length; u += 1)
      o.put(r[u], 8);
  }, i;
}, Xy = function(n) {
  const a = we.MODE_KANJI, r = wl.stringToBytes;
  (function(u, f) {
    const d = r(u);
    if (d.length != 2 || (d[0] << 8 | d[1]) != f)
      throw "sjis not supported.";
  })("友", 38726);
  const i = r(n), o = {};
  return o.getMode = function() {
    return a;
  }, o.getLength = function(u) {
    return ~~(i.length / 2);
  }, o.write = function(u) {
    const f = i;
    let d = 0;
    for (; d + 1 < f.length; ) {
      let p = (255 & f[d]) << 8 | 255 & f[d + 1];
      if (33088 <= p && p <= 40956)
        p -= 33088;
      else if (57408 <= p && p <= 60351)
        p -= 49472;
      else
        throw "illegal char at " + (d + 1) + "/" + p;
      p = (p >>> 8 & 255) * 192 + (p & 255), u.put(p, 13), d += 2;
    }
    if (d < f.length)
      throw "illegal char at " + (d + 1);
  }, o;
}, Qp = function() {
  const n = [], a = {};
  return a.writeByte = function(r) {
    n.push(r & 255);
  }, a.writeShort = function(r) {
    a.writeByte(r), a.writeByte(r >>> 8);
  }, a.writeBytes = function(r, i, o) {
    i = i || 0, o = o || r.length;
    for (let u = 0; u < o; u += 1)
      a.writeByte(r[u + i]);
  }, a.writeString = function(r) {
    for (let i = 0; i < r.length; i += 1)
      a.writeByte(r.charCodeAt(i));
  }, a.toByteArray = function() {
    return n;
  }, a.toString = function() {
    let r = "";
    r += "[";
    for (let i = 0; i < n.length; i += 1)
      i > 0 && (r += ","), r += n[i];
    return r += "]", r;
  }, a;
}, Zy = function() {
  let n = 0, a = 0, r = 0, i = "";
  const o = {}, u = function(d) {
    i += String.fromCharCode(f(d & 63));
  }, f = function(d) {
    if (d < 0)
      throw "n:" + d;
    if (d < 26)
      return 65 + d;
    if (d < 52)
      return 97 + (d - 26);
    if (d < 62)
      return 48 + (d - 52);
    if (d == 62)
      return 43;
    if (d == 63)
      return 47;
    throw "n:" + d;
  };
  return o.writeByte = function(d) {
    for (n = n << 8 | d & 255, a += 8, r += 1; a >= 6; )
      u(n >>> a - 6), a -= 6;
  }, o.flush = function() {
    if (a > 0 && (u(n << 6 - a), n = 0, a = 0), r % 3 != 0) {
      const d = 3 - r % 3;
      for (let p = 0; p < d; p += 1)
        i += "=";
    }
  }, o.toString = function() {
    return i;
  }, o;
}, Jy = function(n) {
  const a = n;
  let r = 0, i = 0, o = 0;
  const u = {};
  u.read = function() {
    for (; o < 8; ) {
      if (r >= a.length) {
        if (o == 0)
          return -1;
        throw "unexpected end of file./" + o;
      }
      const p = a.charAt(r);
      if (r += 1, p == "=")
        return o = 0, -1;
      if (p.match(/^\s$/))
        continue;
      i = i << 6 | f(p.charCodeAt(0)), o += 6;
    }
    const d = i >>> o - 8 & 255;
    return o -= 8, d;
  };
  const f = function(d) {
    if (65 <= d && d <= 90)
      return d - 65;
    if (97 <= d && d <= 122)
      return d - 97 + 26;
    if (48 <= d && d <= 57)
      return d - 48 + 52;
    if (d == 43)
      return 62;
    if (d == 47)
      return 63;
    throw "c:" + d;
  };
  return u;
}, Wy = function(n, a) {
  const r = n, i = a, o = new Array(n * a), u = {};
  u.setPixel = function(v, g, b) {
    o[g * r + v] = b;
  }, u.write = function(v) {
    v.writeString("GIF87a"), v.writeShort(r), v.writeShort(i), v.writeByte(128), v.writeByte(0), v.writeByte(0), v.writeByte(0), v.writeByte(0), v.writeByte(0), v.writeByte(255), v.writeByte(255), v.writeByte(255), v.writeString(","), v.writeShort(0), v.writeShort(0), v.writeShort(r), v.writeShort(i), v.writeByte(0);
    const g = 2, b = d(g);
    v.writeByte(g);
    let h = 0;
    for (; b.length - h > 255; )
      v.writeByte(255), v.writeBytes(b, h, 255), h += 255;
    v.writeByte(b.length - h), v.writeBytes(b, h, b.length - h), v.writeByte(0), v.writeString(";");
  };
  const f = function(v) {
    const g = v;
    let b = 0, h = 0;
    const S = {};
    return S.write = function(C, E) {
      if (C >>> E)
        throw "length over";
      for (; b + E >= 8; )
        g.writeByte(255 & (C << b | h)), E -= 8 - b, C >>>= 8 - b, h = 0, b = 0;
      h = C << b | h, b = b + E;
    }, S.flush = function() {
      b > 0 && g.writeByte(h);
    }, S;
  }, d = function(v) {
    const g = 1 << v, b = (1 << v) + 1;
    let h = v + 1;
    const S = p();
    for (let N = 0; N < g; N += 1)
      S.add(String.fromCharCode(N));
    S.add(String.fromCharCode(g)), S.add(String.fromCharCode(b));
    const C = Qp(), E = f(C);
    E.write(g, h);
    let T = 0, L = String.fromCharCode(o[T]);
    for (T += 1; T < o.length; ) {
      const N = String.fromCharCode(o[T]);
      T += 1, S.contains(L + N) ? L = L + N : (E.write(S.indexOf(L), h), S.size() < 4095 && (S.size() == 1 << h && (h += 1), S.add(L + N)), L = N);
    }
    return E.write(S.indexOf(L), h), E.write(b, h), E.flush(), C.toByteArray();
  }, p = function() {
    const v = {};
    let g = 0;
    const b = {};
    return b.add = function(h) {
      if (b.contains(h))
        throw "dup key:" + h;
      v[h] = g, g += 1;
    }, b.size = function() {
      return g;
    }, b.indexOf = function(h) {
      return v[h];
    }, b.contains = function(h) {
      return typeof v[h] < "u";
    }, b;
  };
  return u;
}, $y = function(n, a, r) {
  const i = Wy(n, a);
  for (let d = 0; d < a; d += 1)
    for (let p = 0; p < n; p += 1)
      i.setPixel(p, d, r(p, d));
  const o = Qp();
  i.write(o);
  const u = Zy(), f = o.toByteArray();
  for (let d = 0; d < f.length; d += 1)
    u.writeByte(f[d]);
  return u.flush(), "data:image/gif;base64," + u;
};
wl.stringToBytes;
function Fy({ text: n }) {
  const { size: a, path: r } = B.useMemo(() => {
    const i = wl(0, "M");
    i.addData(n), i.make();
    const o = i.getModuleCount();
    let u = "";
    for (let f = 0; f < o; f++)
      for (let d = 0; d < o; d++) i.isDark(f, d) && (u += `M${d} ${f}h1v1h-1z`);
    return { size: o, path: u };
  }, [n]);
  return /* @__PURE__ */ P.jsxs(
    "svg",
    {
      viewBox: `-4 -4 ${a + 8} ${a + 8}`,
      shapeRendering: "crispEdges",
      role: "img",
      "aria-label": "Pairing QR code",
      "data-testid": "pair-qr",
      className: "h-44 w-44 shrink-0 rounded-ui",
      children: [
        /* @__PURE__ */ P.jsx("rect", { x: -4, y: -4, width: a + 8, height: a + 8, fill: "#fff" }),
        /* @__PURE__ */ P.jsx("path", { d: r, fill: "#000" })
      ]
    }
  );
}
const fr = B.createContext(""), vc = (n, a) => typeof n == "string" && n.toLowerCase().includes(a);
function Iy({ title: n, children: a, testId: r, ariaLabel: i }) {
  const o = B.useContext(fr), u = o !== "" && vc(n, o);
  return (
    // While searching, a group with no matching row (and no matching title) hides itself.
    /* @__PURE__ */ P.jsxs("section", { className: o && !u ? "mb-8 not-has-[[data-setting-row]]:hidden" : "mb-8", "data-testid": r, "aria-label": i, children: [
      n && /* @__PURE__ */ P.jsx("h3", { className: "m-0 mb-3 text-[0.9rem] font-medium text-fg", children: n }),
      /* @__PURE__ */ P.jsx("div", { className: "rounded-ui bg-surface-0 px-4", children: /* @__PURE__ */ P.jsx(fr.Provider, { value: u ? "" : o, children: a }) })
    ] })
  );
}
function Py({ title: n, description: a, children: r, testId: i }) {
  const o = B.useContext(fr);
  return o && !vc(n, o) && !vc(a, o) ? null : /* @__PURE__ */ P.jsxs("div", { "data-setting-row": !0, "data-testid": i, className: "flex items-center justify-between gap-6 py-[0.8rem] max-[700px]:flex-wrap max-[700px]:gap-y-2", children: [
    /* @__PURE__ */ P.jsxs("div", { className: "min-w-0 max-[700px]:flex-1 max-[700px]:basis-56", children: [
      /* @__PURE__ */ P.jsx("div", { className: "text-[0.85rem] text-fg", children: n }),
      a && /* @__PURE__ */ P.jsx("div", { className: "mt-[0.15rem] text-[0.75rem] text-subtext-0", children: a })
    ] }),
    r && /* @__PURE__ */ P.jsx("div", { className: "flex shrink-0 items-center gap-2", children: r })
  ] });
}
function tx({ checked: n, onChange: a, testId: r, label: i }) {
  return /* @__PURE__ */ P.jsx(
    "input",
    {
      type: "checkbox",
      role: "switch",
      "aria-label": i,
      "data-testid": r,
      checked: n,
      onChange: (o) => a(o.target.checked),
      className: "relative h-[1.25rem] w-[2.25rem] shrink-0 cursor-pointer appearance-none rounded-full bg-overlay-0 [transition:background_0.12s_ease] before:absolute before:top-[0.15rem] before:left-[0.15rem] before:h-[0.95rem] before:w-[0.95rem] before:rounded-full before:bg-fg before:content-[''] before:[transition:transform_0.12s_ease] checked:bg-accent checked:before:translate-x-[1rem] checked:before:bg-panel-bg focus-visible:[outline:2px_solid_var(--accent)] focus-visible:[outline-offset:2px]"
    }
  );
}
//! The Settings pages' shared parts for `@perch/sdk` 1.8 (`sdk.ts` re-exports and lists them). Each wraps the host
//! component or class string the pages are drawn with and owns no state. `SettingsGroup` and `SettingRow` are the
//! host's own, so the Settings search (`SettingsQuery`) filters a copy's rows exactly as it filters Perch's.
const ex = () => B.useContext(fr), nx = {
  select: Uc,
  selectHost: ny,
  input: ay,
  inputPort: ly,
  inputWide: ry,
  addRow: iy,
  list: oy,
  hostRow: cy,
  name: uy,
  addr: dy,
  muted: ty,
  empty: ey,
  primary: fy,
  danger: my,
  catalogToggle: P1
};
//! State the host keeps for a resource rather than for one view of it (`useResourceState`, `@perch/sdk` 1.4): a
//! review's unsent commit message and comment, its pending batch and its operation id, keyed by the screen's
//! own name for the resource (`review:<workspace>:commit`). Every view and copy that names the same key shares the
//! value, and it outlives a reload or swap of the screen's code, a released hidden copy and the phone/desktop
//! layouts trading places. In memory: a page reload starts empty (durable drafts live in their own services).
const ax = 512, vn = globalThis.__perchResources ??= /* @__PURE__ */ new Map(), sr = /* @__PURE__ */ new Map();
function Kp(n, a) {
  vn.delete(n), vn.set(n, a);
  for (const r of vn.keys()) {
    if (vn.size <= ax) break;
    sr.get(r)?.size || vn.delete(r);
  }
}
function lx(n, a) {
  return vn.has(n) ? vn.get(n) : a;
}
function rx(n, a, r) {
  const i = lx(n, r), o = typeof a == "function" ? a(i) : a;
  if (!(vn.has(n) && Object.is(o, i))) {
    Kp(n, o);
    for (const u of [...sr.get(n) ?? []]) u();
  }
}
function ix(n, a) {
  if (typeof n != "string" || !n) throw new Error("useResourceState needs a non-empty key.");
  vn.has(n) || Kp(n, a);
  const r = B.useCallback((u) => {
    const f = sr.get(n) ?? /* @__PURE__ */ new Set();
    return sr.set(n, f), f.add(u), () => {
      f.delete(u), f.size || sr.delete(n);
    };
  }, [n]), i = B.useSyncExternalStore(r, () => vn.get(n)), o = B.useCallback((u) => rx(n, u, a), [n]);
  return [i, o];
}
const ox = "[--radius:var(--radius-pane)] rounded-soft bg-surface-1/70 shadow-[0_6px_20px_rgba(0,0,0,0.3)] backdrop-blur-xl backdrop-saturate-150", sx = "hover:bg-transparent hover:text-subtext-0 active:bg-surface-1 active:text-fg";
function cx(n, a = 48, r) {
  const i = r?.replace(/\/+$/, ""), o = i && n === i ? "~" : i && n.startsWith(`${i}/`) ? `~${n.slice(i.length)}` : n;
  if (o.length <= a) return o;
  const [u = "", ...f] = o.split("/"), d = [f.pop() ?? ""];
  for (; f.length && `${u}/…/${f[f.length - 1]}/${d.join("/")}`.length <= a; ) d.unshift(f.pop());
  const p = d.join("/"), v = a - u.length - 3;
  if (p.length <= v) return `${u}/…/${p}`;
  const g = Math.max(1, Math.floor((v - 1) / 2));
  return `${u}/…/${p.slice(0, Math.max(1, v - 1 - g))}…${p.slice(-g)}`;
}
//! The native `ws.ts` for the web's chat modules (`chatSession.ts` and what it imports): no socket of its own. A message
//! goes to the core through the window (`perch.chatExchange`): the agent's `agent.ui.*` and any that carries an input
//! lease (`generation`) on the agent tab's own terminal connection, which holds that lease, and the rest on the
//! window's. The core's reply comes back to the modules' `onMessage` listeners under the request id they sent.
const yc = /* @__PURE__ */ new Set(), Am = /* @__PURE__ */ new Set(), ux = (n) => n.type.startsWith("agent.ui.") || Object.hasOwn(n, "generation");
function xc(n) {
  for (const a of [...yc])
    try {
      a(n);
    } catch (r) {
      console.error(`chat: ${r?.message ?? r}`);
    }
}
async function Gc(n) {
  const a = await dt().chatExchange(n.sessionId ?? "", n, ux(n));
  return a && typeof a == "object" && n.requestId !== void 0 ? { ...a, requestId: n.requestId } : a;
}
const Kt = {
  send(n) {
    Gc(n).then(xc, (a) => {
      n.requestId !== void 0 && xc({ type: "error", requestId: n.requestId, message: String(a?.message ?? a) });
    });
  },
  onMessage(n) {
    return yc.add(n), () => yc.delete(n);
  },
  // ponytail: the window's connection drops are not told here; a request the core never answers times out as the
  // web's does. Tell these listeners from `chatStore().connected` if a module needs the drop itself.
  onConnectionChange(n) {
    return Am.add(n), () => Am.delete(n);
  }
};
//! The native `store` for the web's chat modules: the parts of the web's Zustand store they read (`usePerchStore`),
//! from the window's own data (`perch.chatStore()`), plus the composer's commands (`commands.list`) asked here.
let cr = {};
const Ws = /* @__PURE__ */ new Set(), wc = /* @__PURE__ */ new Set(), dx = () => {
  for (const n of [...wc]) n();
};
function fx(n) {
  !n || Ws.has(n) || (Ws.add(n), Gc({ type: "commands.list", sessionId: n }).then((a) => {
    a?.type === "commands.list" && (cr = { ...cr, [n]: { claude: a.claude ?? [], codex: a.codex ?? [], pi: a.pi ?? [], omp: a.omp ?? [] } }, dx());
  }, () => Ws.delete(n)));
}
const mx = (n) => {
  dt().command("session.open", { id: n });
};
let zi = null;
function Xp() {
  const n = dt().chatStore();
  if (zi?.window === n && zi.commands === cr) return zi.state;
  const a = {
    connected: n.connected,
    sessions: n.sessions,
    activeHostId: "local",
    workspaceProjects: n.workspaceProjects,
    serverInfo: { capabilities: n.capabilities },
    workspaceCapabilitiesByHost: n.hostCapabilities,
    sessionCommands: cr,
    fetchCommands: fx,
    switchSession: mx
  };
  return zi = { window: n, commands: cr, state: a }, a;
}
function px(n) {
  wc.add(n);
  const a = dt().subscribe(n);
  return () => {
    wc.delete(n), a();
  };
}
function qt(n) {
  return B.useSyncExternalStore(px, () => n(Xp()));
}
qt.getState = Xp;
//! The native `agentTerminals.ts`: the chat does not open a terminal of its own. It rides on the one its tab already
//! attached (`perch.chatView`: attached, who holds the input), so switching between the tab's Chat and Terminal opens,
//! releases and resizes nothing, and typing in either is one input lease (the window fills a frame's `generation`).
function hx(n) {
  return dt().chatView(n)?.controlling ? null : void 0;
}
function gx(n, a, r, i, o, u, f) {
  let d = !1, p = !1, v = null, g = !1, b;
  const h = new Promise((E) => {
    b = E;
  }), S = () => {
    if (d) return;
    const E = dt().chatView(n);
    E !== v && (v = E, Pi(() => {
      !p && E.live && (p = !0, o(n, E.lifecycle ?? {}, ""), b()), p && f(E.lifecycle, E.controlling, !1);
    }), E.exited && !g && xc({ type: "terminal.exit", terminalId: n }), g = E.exited);
  }, C = dt().subscribe(S);
  return S(), {
    ready: h,
    release: () => {
      d = !0, C();
    },
    takeControl: async (E = !1) => {
      const T = dt().chatView(n);
      d || T.controlling || E && T.inputElsewhere || dt().chatTakeControl(n);
    },
    takeResize: async () => {
    },
    typed: async () => {
    },
    showOnPhone: () => () => {
    }
  };
}
//! The native `nativeUi.ts`: a chat's transcript is the window's (`perch.chatFeed`, kept in Rust as `ChatFeed`), not a
//! message stream. Each change gives the screen the snapshot's head and each message's and block's key with a version;
//! only the entries whose version moved are read (`perch.chatParts`), and the rest keep their objects, so their rows
//! (memoised) are not drawn again and a long transcript is not copied into the script on every streamed line.
class Oi extends Error {
  constructor(a, r = !1) {
    super(a), this.uncertain = r;
  }
}
function jm(n, a, r, i, o) {
  const u = i.filter(([f, d]) => o.get(f)?.[0] !== d).map(([f]) => f);
  if (u.length) for (const [f, d, p] of dt().chatParts(n, a, r, u)) o.set(f, [d, p]);
  if (o.size > i.length) {
    const f = new Set(i.map(([d]) => d));
    for (const d of o.keys()) f.has(d) || o.delete(d);
  }
  return i.map(([f]) => o.get(f)?.[1]).filter((f) => f !== void 0);
}
function bx(n, a, r) {
  const i = /* @__PURE__ */ new Map(), o = /* @__PURE__ */ new Map();
  let u = null, f = !1;
  const d = () => {
    if (f) return;
    const v = dt().chatFeed(n, a);
    if (!v || v.revision === u) return;
    u = v.revision;
    const g = { ...v.head, messages: jm(n, a, "messages", v.messages, i) };
    v.head.transcript && (g.transcript = { ...v.head.transcript, blocks: jm(n, a, "blocks", v.blocks, o) }), Pi(() => r(g));
  }, p = dt().subscribe(d);
  return d(), () => {
    f = !0, p();
  };
}
const vx = 15e3;
let $s = 0;
function Dn(n) {
  return $s >= 32 ? Promise.reject(new Error("Too many pending actions. Wait for the CLI to respond.")) : ($s++, new Promise((a, r) => {
    const i = setTimeout(() => r(new Oi("The CLI has not confirmed this action. Reconnect to inspect the conversation before sending again.", !0)), vx);
    Gc(n).then((o) => {
      o?.type === "error" ? r(new Oi(o.message, o.code === "native_ui_delivery_unconfirmed")) : o?.sessionId !== n.sessionId || o.type === "agent.ui.snapshot" && o.providerId !== n.providerId ? r(new Error("Unexpected native CLI response")) : a(o);
    }, (o) => {
      const u = String(o?.message ?? o);
      r(new Oi(u, !u.includes("Nothing was sent")));
    }).finally(() => {
      clearTimeout(i), $s--;
    });
  }));
}
const yx = "perch.sendWhileWorking", xx = () => {
  try {
    return localStorage.getItem(yx) === "queue" ? "queue" : "steer";
  } catch {
    return "steer";
  }
};
let wx = xx();
const Om = /* @__PURE__ */ new Set(), _x = () => B.useSyncExternalStore((n) => (Om.add(n), () => {
  Om.delete(n);
}), () => wx), kx = (n, a) => a ? n === "steer" ? "queue" : "steer" : n;
function Qt() {
  if (typeof crypto < "u" && typeof crypto.randomUUID == "function")
    return crypto.randomUUID();
  const n = new Uint8Array(16);
  crypto.getRandomValues(n), n[6] = n[6] & 15 | 64, n[8] = n[8] & 63 | 128;
  const a = Array.from(n, (r) => r.toString(16).padStart(2, "0")).join("");
  return `${a.slice(0, 8)}-${a.slice(8, 12)}-${a.slice(12, 16)}-${a.slice(16, 20)}-${a.slice(20)}`;
}
const Sx = "perch.viewerId";
let Ex;
function zx() {
  try {
    return sessionStorage.getItem(Sx) ?? void 0;
  } catch {
    return;
  }
}
const Nx = () => Ex ??= zx() ?? Qt(), Zp = (n) => `${n}@${Nx()}`;
function Tx(n, a) {
  return `
${n}
`.includes(`
${a}
`) ? n : n ? `${n}
${a}` : a;
}
const Jp = "perch.nativeDrafts", Cx = 50, Mx = 168 * 36e5;
function Wp(n) {
  try {
    const a = JSON.parse(localStorage.getItem(Zp(Jp)) ?? "{}");
    return !a || typeof a != "object" ? {} : Object.fromEntries(Object.entries(a).filter(([, r]) => typeof r?.text == "string" && n - r.at < Mx));
  } catch {
    return {};
  }
}
function Ax(n, a = Date.now()) {
  const r = Wp(a)[n];
  return { text: r?.text ?? "", ...typeof r?.operationId == "string" && r.operationId ? { operationId: r.operationId } : {} };
}
function $p(n, a, r = Date.now(), i) {
  const o = Wp(r);
  a.trim() ? o[n] = { text: a, at: r, ...i ? { operationId: i } : {} } : delete o[n];
  const u = Object.entries(o).sort((f, d) => d[1].at - f[1].at).slice(0, Cx);
  try {
    localStorage.setItem(Zp(Jp), JSON.stringify(Object.fromEntries(u)));
  } catch {
  }
}
function Rm(n, a, r) {
  const i = n.slice(0, Math.max(0, Math.min(a, n.length))), o = i.lastIndexOf(r);
  if (o === -1) return null;
  const u = i.slice(o + r.length);
  return /\s/.test(u) || o > 0 && !/\s/.test(i[o - 1]) ? null : { start: o, query: u };
}
const jx = 200;
function Ox(n, a) {
  const r = a.toLowerCase(), i = [], o = [];
  for (const f of n) {
    const d = f.name.toLowerCase();
    r === "" || d.startsWith(r) ? i.push(f) : d.includes(r) && o.push(f);
  }
  const u = (f, d) => f.name.localeCompare(d.name);
  return i.sort(u), o.sort(u), [...i, ...o].slice(0, jx);
}
function Rx(n, a, r, i) {
  const o = n.slice(0, a.start), u = n.slice(a.start + r.length + a.query.length), f = `${r}${i} `;
  return { text: `${o}${f}${u}`, caret: o.length + f.length };
}
const Dx = { claude: ["/"], codex: ["/", "$"], pi: ["/"], omp: ["/"] };
function Hx(n, a, r) {
  return n !== "codex" ? !0 : a === "$" ? r === "skill" : r !== "skill";
}
function Fp(n, a, r) {
  const i = Rm(n, a, "@");
  let o = null;
  for (const u of Dx[r] ?? []) {
    const f = Rm(n, a, u);
    f && (u !== "/" || f.start === 0) && (!o || f.start > o.token.start) && (o = { kind: "command", sigil: u, token: f });
  }
  return i && (!o || i.start > o.token.start) ? { kind: "file", sigil: "@", token: i } : o;
}
function Bx(n) {
  return /\s/.test(n) ? `"${n}"` : n;
}
function Ux(n, a, r) {
  return Rx(n, a.token, a.sigil, a.kind === "file" ? Bx(r) : r);
}
function qx(n, a) {
  return a.length ? [n.trimEnd(), ...a].filter((r) => r !== "").join(`
`) : n;
}
//! The native chat composer's state that must outlive any one view of it: the unsent draft (text, staged
//! attachments and the operation id a send of exactly that draft carries), the message in flight and the
//! answered-prompt receipts, keyed by chat (session + agent). A view only renders and edits it, so a stock or
//! cloned chat screen being reloaded or swapped, a hidden copy being released, two copies of one chat, or the
//! phone and desktop layouts trading places all see one draft and one send:
//! - a send in flight blocks a second one from any copy, and its outcome lands here even if the view that started
//!   it is gone;
//! - a retry of an unchanged draft reuses its operation id, in memory and (with the text) across a page reload,
//!   and the core dispatches one id at most once (`server/native_ui.rs`, `reserve_prompt_operation`);
//! - an edit makes a different message, so it gets a new id;
//! - an unconfirmed send is never replayed: its text comes back only as a new message (`restoreUnconfirmed`).
const Lx = 128, Gx = 64 * 1024, dl = /* @__PURE__ */ new Map(), Ri = /* @__PURE__ */ new Map(), Yx = (n, a) => JSON.stringify([n, a]), Dm = (n, a) => n?.messages.filter((r) => r.role === "user" && r.text.trim() === a.trim()).length ?? 0;
function yn(n) {
  let a = dl.get(n);
  if (!a) {
    const r = Ax(n);
    for (a = { draft: { text: r.text, operationId: r.operationId ?? Qt(), images: [] }, outbox: null, receipts: [], error: null }, dl.set(n, a); dl.size > Lx; ) {
      const i = [...dl].find(([, o]) => !o.outbox || o.outbox.phase !== "sending")?.[0];
      if (!i || i === n) break;
      dl.delete(i);
    }
  }
  return a;
}
function ln(n, a) {
  dl.set(n, { ...yn(n), ...a });
  for (const r of [...Ri.get(n) ?? []]) r();
}
function Vx(n) {
  const a = B.useCallback((r) => {
    const i = Ri.get(n) ?? /* @__PURE__ */ new Set();
    return Ri.set(n, i), i.add(r), () => {
      i.delete(r), i.size || Ri.delete(n);
    };
  }, [n]);
  return B.useSyncExternalStore(a, () => yn(n));
}
function Ip(n, a, r = yn(n).draft.images) {
  if (new TextEncoder().encode(a).length > Gx) return !1;
  const i = Qt();
  return ln(n, { draft: { text: a, operationId: i, images: r }, error: null }), $p(n, a, void 0, i), !0;
}
function Hm(n, a) {
  yn(n).draft.operationId === a && (ln(n, { draft: { text: "", operationId: Qt(), images: [] } }), $p(n, ""));
}
async function Qx(n, a) {
  const { draft: r, outbox: i } = yn(n);
  if (i?.phase === "sending" || !r.text.trim() && !r.images.length) return { kind: "busy" };
  const o = qx(r.text, r.images.map((d) => d.path)), u = { operationId: r.operationId, text: o, draft: { text: r.text, images: r.images }, phase: "sending", baseline: a.baseline(o) };
  ln(n, { outbox: u, error: null });
  const f = () => yn(n).outbox?.operationId === u.operationId;
  try {
    const d = await Dn({
      type: "agent.ui.prompt",
      requestId: Qt(),
      sessionId: a.sessionId,
      providerId: a.providerId,
      generation: a.generation,
      operationId: r.operationId,
      text: o,
      ...a.delivery ? { delivery: a.delivery } : {},
      ...a.replaces ? { replaces: a.replaces } : {}
    });
    if (d.type !== "agent.ui.result" || !d.accepted) throw new Error("The CLI did not accept this action.");
    return Hm(n, r.operationId), d.command ? (f() && ln(n, { outbox: null }), { kind: "command", command: r.text.trim() }) : (f() && ln(n, { outbox: { ...u, phase: "delivered" } }), { kind: "sent" });
  } catch (d) {
    const p = d.message;
    return d instanceof Oi && d.uncertain ? (Hm(n, r.operationId), f() && ln(n, { outbox: { ...u, phase: "unconfirmed" }, error: p }), { kind: "unconfirmed", error: p }) : (ln(n, { ...f() ? { outbox: null } : {}, error: p }), { kind: "failed", error: p });
  }
}
function Fs(n, a) {
  const { outbox: r } = yn(n);
  r && (!a || r.operationId === a) && ln(n, { outbox: null });
}
function Kx(n) {
  const { outbox: a } = yn(n);
  return !a || a.phase !== "unconfirmed" ? !1 : (Ip(n, a.draft.text, a.draft.images), ln(n, { outbox: null, error: null }), !0);
}
const Xx = (n) => {
  yn(n).error !== null && ln(n, { error: null });
};
function Zx(n, a) {
  ln(n, { receipts: [...yn(n).receipts, a].slice(-20) });
}
function Jx(n, a, r) {
  const [i, o] = B.useState([]);
  return bt(() => {
    if (!r || !n || a === null) {
      o([]);
      return;
    }
    const u = Qt();
    let f = !1;
    const d = Kt.onMessage((v) => {
      f || !("requestId" in v) || v.requestId !== u || (f = !0, o(v.type === "fs.search.result" ? v.entries.filter((g) => g.kind === "file") : []));
    }), p = setTimeout(() => Kt.send({ type: "fs.search", requestId: u, workspaceId: n, query: a }), 120);
    return () => {
      f = !0, clearTimeout(p), d();
    };
  }, [n, a, r]), i;
}
const Wx = 20;
function $x({ text: n, caret: a, sessionId: r, providerId: i, enabled: o }) {
  const u = o ? Fp(n, a, i) : null, [f, d] = B.useState(null), [p, v] = B.useState(0);
  bt(() => {
    u || d(null);
  }, [u]);
  const g = u && f !== u.token.start ? u : null, b = qt((Z) => Z.sessions.find((J) => J.id === r)), h = qt((Z) => Z.sessionCommands[r]), S = qt((Z) => Z.fetchCommands), C = b?.hostId ?? "local", E = qt((Z) => C === "local" ? Z.serverInfo?.capabilities : Z.workspaceCapabilitiesByHost[C]);
  bt(() => {
    g?.kind === "command" && S(r);
  }, [g?.kind, r, S]);
  const T = g?.token.query ?? "", L = Jx(b?.workspaceId, g?.kind === "file" && T !== "" ? T : null, E?.includes("fs.search") === !0), N = B.useMemo(() => {
    if (!g) return [];
    if (g.kind === "file") return L.slice(0, Wx).map((J) => ({ key: J.path, label: J.path }));
    const Z = (h?.[i] ?? []).filter((J) => Hx(i, g.sigil, J.kind));
    return Ox(Z, T).map((J) => {
      const R = [J.argumentHint, J.description].filter(Boolean).join("  ");
      return { key: J.name, label: `${g.sigil}${J.name}`, ...R ? { detail: R } : {} };
    });
  }, [g, L, h, i, T]);
  return bt(() => {
    v(0);
  }, [g?.kind, T, N.length]), {
    open: g !== null && N.length > 0,
    items: N,
    active: p,
    setActive: v,
    label: g?.kind === "file" ? "Files" : "Commands",
    dismiss: () => {
      u && d(u.token.start);
    },
    move: (Z) => v((J) => (J + Z + N.length) % N.length),
    /** The text after picking item `index`, or null when no menu is open. */
    pick: (Z) => g && N[Z] ? Ux(n, g, N[Z].key) : null
  };
}
//! The native `gitReviewStore.ts` for the chat: only whether a workspace's Git can be asked (`useLastTurnChanges`).
function Fx(n, a = qt.getState()) {
  const r = a.sessions.find((o) => o.workspaceId === n)?.hostId ?? "local", i = r === "local" ? a.serverInfo?.capabilities : a.workspaceCapabilitiesByHost[r];
  return a.connected && i?.includes("git.status") === !0;
}
function Ix(n, a, r, i) {
  const [o, u] = B.useState(null);
  return bt(() => {
    if (i || u(null), !n || !i || !Fx(n)) return;
    const f = Qt();
    let d = !1;
    const p = Kt.onMessage((g) => {
      if (d || !("requestId" in g) || g.requestId !== f) return;
      if (d = !0, g.type !== "git.status.result") {
        u(null);
        return;
      }
      const b = g.lastAgentTurn ?? null;
      u(b && b.sessionId === a && (b.state ?? "complete") === "complete" && b.afterRef && b.changedPaths.length ? b : null);
    }), v = setTimeout(() => Kt.send(Pp({ type: "git.status", requestId: f, workspaceId: n, sessionId: a }, r)), 600);
    return () => {
      d = !0, clearTimeout(v), p();
    };
  }, [n, a, r, i]), o;
}
function Pp(n, a) {
  return a !== "local" ? { ...n, hostId: a } : n;
}
const Px = 600;
function tw({ sessionId: n, providerId: a, available: r, list: i, revision: o }) {
  const [u, f] = B.useState(null), [d, p] = B.useState(!1), [v, g] = B.useState(!1), b = B.useRef(!1), h = B.useRef(null), S = B.useRef(void 0), C = `${n}:${a}`;
  bt(() => {
    g(!1);
  }, [C]), bt(() => () => window.clearTimeout(S.current), []);
  const E = B.useCallback(() => {
    if (b.current) return;
    b.current = !0, p(!0);
    const D = i.current;
    h.current = D ? { height: D.scrollHeight, top: D.scrollTop } : null, Dn({ type: "agent.ui.older", requestId: Qt(), sessionId: n, providerId: a }).then((Z) => {
      Z.type === "agent.ui.older.result" && ((Z.outcome === "failed" || Z.outcome === "unchanged") && g(!0), window.clearTimeout(S.current), S.current = window.setTimeout(() => {
        h.current = null;
      }, 3e3));
    }).catch(() => {
      g(!0), h.current = null;
    }).finally(() => {
      b.current = !1, p(!1);
    });
  }, [i, n, a]);
  Da(() => {
    const D = h.current, Z = i.current;
    !D || !Z || Z.scrollHeight === D.height || (Z.scrollTop = D.top + Z.scrollHeight - D.height, h.current = null);
  }, [o, i]);
  const L = typeof IntersectionObserver < "u" && !v, N = L && r && !d;
  return bt(() => {
    const D = i.current;
    if (!N || !u || !D) return;
    const Z = new IntersectionObserver((J) => {
      J.at(-1)?.isIntersecting && E();
    }, { root: D, rootMargin: `${Px}px 0px 0px 0px` });
    return Z.observe(u), () => Z.disconnect();
  }, [N, u, i, E, o]), { sentinelRef: f, loading: d, auto: L, loadNow: () => {
    g(!1), E();
  } };
}
function ew(n, a, r, i, o) {
  const [u, f] = B.useState([]);
  return bt(() => {
    if (!o || !r?.trim()) {
      f([]);
      return;
    }
    let d = !0;
    const p = setTimeout(() => {
      Dn({ type: "agent.ui.find", requestId: Qt(), sessionId: n, providerId: a, query: r }).then((v) => {
        d && v.type === "agent.ui.found" && f(v.blocks);
      }).catch(() => {
        d && f([]);
      });
    }, 150);
    return () => {
      d = !1, clearTimeout(p);
    };
  }, [n, a, r, i, o]), u;
}
const nw = "inbound.v1", aw = 5e3, lw = 3e4, Bm = { mode: "accept", held: [] }, hl = /* @__PURE__ */ new Map(), _c = /* @__PURE__ */ new Set(), gl = /* @__PURE__ */ new Map(), th = { outcome: "refused", reason: "Perch did not hear back, so it cannot say what happened. Look again before trying twice." };
Kt.onMessage((n) => {
  if (n.type === "inbound.state") {
    const a = n.mode === "hold" || n.mode === "refuse" ? n.mode : "accept";
    hl.get(n.requestId)?.(n.error ? null : { mode: a, held: n.held }), hl.delete(n.requestId);
  } else if (n.type === "inbound.changed")
    for (const a of _c) a(n.sessionId);
  else n.type === "inbound.act.result" && (gl.get(n.requestId)?.({ outcome: n.outcome, reason: n.reason, count: n.count }), gl.delete(n.requestId));
});
Kt.onConnectionChange((n) => {
  if (!n) {
    for (const [a, r] of hl)
      r(null), hl.delete(a);
    for (const [a, r] of gl)
      gl.delete(a), r(th);
  }
});
function rw(n) {
  const a = Qt();
  return new Promise((r) => {
    hl.set(a, r), setTimeout(() => {
      hl.delete(a) && r(null);
    }, aw), Kt.send({ type: "inbound.get", requestId: a, sessionId: n });
  });
}
function iw(n) {
  const a = Qt();
  return new Promise((r) => {
    gl.set(a, r), setTimeout(() => {
      gl.delete(a) && r(th);
    }, lw), Kt.send({ type: "inbound.act", requestId: a, ...n });
  });
}
function ow() {
  return qt((n) => n.serverInfo?.capabilities?.includes(nw) === !0);
}
function sw(n) {
  const a = qt((v) => v.connected), r = qt((v) => (v.sessions.find((g) => g.id === n)?.hostId ?? "local") === "local"), i = ow(), [o, u] = B.useState({ sessionId: n, state: Bm }), f = a && r && i, d = B.useRef(!0);
  bt(() => (d.current = !0, () => {
    d.current = !1;
  }), []);
  const p = B.useCallback(() => {
    f && rw(n).then((v) => {
      d.current && v && u({ sessionId: n, state: v });
    });
  }, [f, n]);
  return bt(() => {
    p();
  }, [p]), bt(() => {
    if (!f) return;
    const v = (g) => {
      g === n && p();
    };
    return _c.add(v), () => {
      _c.delete(v);
    };
  }, [f, n, p]), { state: f && o.sessionId === n ? o.state : Bm, refresh: p };
}
const cw = "crew.v1", uw = 250, dw = 5e3, fw = 5e3, bl = /* @__PURE__ */ new Map();
Kt.onMessage((n) => {
  n.type === "crew.state" && (bl.get(n.requestId)?.(n.error ? null : n.rows), bl.delete(n.requestId));
});
Kt.onConnectionChange((n) => {
  if (!n) for (const [a, r] of bl)
    r(null), bl.delete(a);
});
function Is(n) {
  const a = Qt();
  return new Promise((r) => {
    bl.set(a, r), setTimeout(() => {
      bl.delete(a) && r(null);
    }, dw), Kt.send({ type: "crew.get", requestId: a, sessionId: n });
  });
}
const mw = 45e3, vl = /* @__PURE__ */ new Map(), eh = { outcome: "not_confirmed", reason: "Perch did not hear back, so it cannot say what happened" };
Kt.onMessage((n) => {
  if (n.type !== "crew.act.result") return;
  const a = n, r = vl.get(a.requestId);
  if (!r) return;
  const i = { outcome: a.outcome, ...a.reason ? { reason: a.reason } : {} };
  a.done ? (vl.delete(a.requestId), r.settle(i)) : r.progress(i);
});
Kt.onConnectionChange((n) => {
  if (!n) for (const [a, r] of vl)
    vl.delete(a), r.settle(eh);
});
function pw(n, a = () => {
}) {
  const r = Qt();
  return new Promise((i) => {
    vl.set(r, { progress: a, settle: i }), setTimeout(() => {
      vl.delete(r) && i(eh);
    }, mw), Kt.send({ type: "crew.act", requestId: r, ...n });
  });
}
function hw(n, a) {
  const i = n.find((o) => o.id === a)?.parentSessionId ?? a;
  return JSON.stringify(n.filter((o) => o.id === i || o.parentSessionId === i).map((o) => [o.id, o.status, o.blocked ?? !1, o.unseen ?? !1, o.title]));
}
function gw(n) {
  const a = qt((b) => b.connected), r = qt((b) => (b.sessions.find((h) => h.id === n)?.hostId ?? "local") === "local"), i = qt((b) => b.serverInfo?.capabilities?.includes(cw) === !0), o = qt((b) => b.sessions), u = B.useMemo(() => hw(o, n), [o, n]), [f, d] = B.useState({ sessionId: n, rows: [] }), p = a && r && i, v = B.useRef(!0);
  bt(() => (v.current = !0, () => {
    v.current = !1;
  }), []);
  const g = B.useCallback(() => {
    p && Is(n).then((b) => {
      v.current && b && d({ sessionId: n, rows: b });
    });
  }, [p, n]);
  return bt(() => {
    if (!p) return;
    let b = !0, h;
    const S = setTimeout(() => {
      Is(n).then((C) => {
        !b || !C || (d({ sessionId: n, rows: C }), C.some((E) => E.branch && !E.pr) && (h = setTimeout(() => void Is(n).then((E) => {
          b && E && d({ sessionId: n, rows: E });
        }), fw)));
      });
    }, uw);
    return () => {
      b = !1, clearTimeout(S), clearTimeout(h);
    };
  }, [p, n, u]), { rows: p && f.sessionId === n ? f.rows : [], refresh: g };
}
const bw = "suggestions.v1", vw = 150, yw = 5e3, xw = 12e4, yl = /* @__PURE__ */ new Map(), kc = /* @__PURE__ */ new Set();
Kt.onMessage((n) => {
  if (n.type === "suggestions.state")
    yl.get(n.requestId)?.(n.error ? null : n.cards), yl.delete(n.requestId);
  else if (n.type === "suggestions.changed")
    for (const a of kc) a(n.sessionId);
});
Kt.onConnectionChange((n) => {
  if (!n) for (const [a, r] of yl)
    r(null), yl.delete(a);
});
function Um(n) {
  const a = Qt();
  return new Promise((r) => {
    yl.set(a, r), setTimeout(() => {
      yl.delete(a) && r(null);
    }, yw), Kt.send({ type: "suggestions.get", requestId: a, sessionId: n });
  });
}
const xl = /* @__PURE__ */ new Map(), nh = { outcome: "refused", reason: "Perch did not hear back, so it cannot say what happened. Look at the card before trying again." };
Kt.onMessage((n) => {
  n.type === "suggestion.act.result" && (xl.get(n.requestId)?.({ outcome: n.outcome, reason: n.reason, results: n.results }), xl.delete(n.requestId));
});
Kt.onConnectionChange((n) => {
  if (!n) for (const [a, r] of xl)
    xl.delete(a), r(nh);
});
function ww(n) {
  const a = Qt();
  return new Promise((r) => {
    xl.set(a, r), setTimeout(() => {
      xl.delete(a) && r(nh);
    }, xw), Kt.send({ type: "suggestion.act", requestId: a, ...n });
  });
}
function _w(n) {
  const a = qt((g) => g.connected), r = qt((g) => (g.sessions.find((b) => b.id === n)?.hostId ?? "local") === "local"), i = qt((g) => g.serverInfo?.capabilities?.includes(bw) === !0), o = qt((g) => JSON.stringify(g.sessions.filter((b) => b.parentSessionId === n).map((b) => [b.id, b.status, b.blocked ?? !1]))), [u, f] = B.useState({ sessionId: n, cards: [] }), d = a && r && i, p = B.useRef(!0);
  bt(() => (p.current = !0, () => {
    p.current = !1;
  }), []);
  const v = B.useCallback(() => {
    d && Um(n).then((g) => {
      p.current && g && f({ sessionId: n, cards: g });
    });
  }, [d, n]);
  return bt(() => {
    if (!d) return;
    let g = !0;
    const b = setTimeout(() => {
      Um(n).then((h) => {
        g && h && f({ sessionId: n, cards: h });
      });
    }, vw);
    return () => {
      g = !1, clearTimeout(b);
    };
  }, [d, n, o]), bt(() => {
    if (!d) return;
    const g = (b) => {
      b === n && v();
    };
    return kc.add(g), () => {
      kc.delete(g);
    };
  }, [d, n, v]), { cards: d && u.sessionId === n ? u.cards : [], refresh: v };
}
//! The native `attachments.ts`: staging a file is an upload to the core's HTTP endpoint, which the window's script
//! cannot make.
async function kw(n, a) {
  throw new Error(`${a?.name ?? "This file"} cannot be attached in this window yet. Attach it from the CLI view.`);
}
function Sw(n) {
  return n.quickchat === !0;
}
//! One native chat as Perch runs it (`useNativeChat`, `@perch/sdk` 1.5), for the stock screen `stock:chat` and its
//! clones. Everything that must have one owner lives here or below, never in the screen: the CLI's transcript
//! subscription, the terminal binding and its input lease (who may type), the draft, its operation id and the send
//! in flight (`chatComposer.ts`), answers to the CLI's requests, option changes, stop, attachments, the pick-up of
//! a line typed in the CLI, and the family, suggestion and inbound actions that ride the same lease. The screen
//! draws what this returns and calls its actions; replacing or reloading the screen therefore cannot drop a draft,
//! send twice or lose a provider approval. Transcript projection and the provider protocol stay in Rust.
//!
//! Call it once per chat view: it opens the CLI's terminal binding for as long as the view is mounted.
async function qm(n, a) {
  const r = await n;
  if (r.type !== "agent.ui.result" || !r.accepted) throw new Error(a);
}
function Ew({ sessionId: n, providerId: a, terminalProviderId: r = a, caret: i = 0, listRef: o, find: u = null }) {
  const f = qt((rt) => rt.connected), d = _x(), p = Yx(n, a), v = Vx(p), { text: g, images: b } = v.draft, h = v.outbox, [S, C] = B.useState(0), E = B.useRef(g);
  E.current = g;
  const T = B.useRef(b);
  T.current = b;
  const L = B.useRef(null), N = B.useRef(null), D = qt((rt) => rt.sessions.find((yt) => yt.id === n)), Z = qt((rt) => rt.activeHostId), J = D?.hostId ?? Z, R = D?.workspaceId, y = D?.cwd, w = qt((rt) => D?.cwd ? rt.workspaceProjects.some((_t) => _t.id === D.projectId && Sw(_t)) ? "Quickchat" : D.cwd.replace(/\/+$/, "").split("/").pop() || D.cwd : ""), x = qt((rt) => J === "local" ? rt.serverInfo?.capabilities : rt.workspaceCapabilitiesByHost[J]), k = x?.includes("fs.links") === !0, z = x?.includes("agent.ui.options") === !0, { rows: O, refresh: q } = gw(n), H = qt((rt) => rt.serverInfo?.capabilities?.includes("crew.actions.v1") === !0), { cards: V } = _w(n), { state: j } = sw(n), G = B.useMemo(() => k && R ? { workspaceId: R, hostId: J } : void 0, [k, R, J]), [$, Q] = B.useState(null), [W, M] = B.useState(null), [F, at] = B.useState(!1), [lt, ut] = B.useState(!1), [ft, St] = B.useState(!1), [$t, gt] = B.useState(!1), [rn, on] = B.useState(!1), be = B.useRef(null);
  be.current = $;
  const [Me, sn] = B.useState(null), ma = Me ?? v.error, Ot = B.useCallback((rt) => {
    sn(rt), rt === null && Xx(p);
  }, [p]), [We, pa] = B.useState(null), [_l, Hn] = B.useState(0), [ha, cn] = B.useState(!1), Zt = B.useRef(null), un = B.useRef(null), $e = () => un.current ? hx(un.current) : void 0;
  bt(() => {
    if (!f) {
      at(!1);
      return;
    }
    let rt = !1, yt = !1;
    Q(null), Ot(null), at(!1), ut(!1), St(!1), cn(!1);
    const _t = bx(n, a, (Pt) => {
      rt || Q(Pt);
    }), Lt = gx(
      n,
      r,
      80,
      24,
      (Pt, qn) => {
        un.current = Pt, yt = !qn.inputOwner;
      },
      () => {
      },
      (Pt, qn) => {
        rt || (M(Pt), at(qn));
      }
    );
    Zt.current = Lt;
    const Ee = Kt.onMessage((Pt) => {
      Pt.type === "terminal.exit" && Pt.terminalId === un.current && !rt && (cn(!0), at(!1), Q(null), Ot("The CLI exited. Switch to CLI view to restart it."));
    });
    return Lt.ready.then(async () => {
      if (rt) return;
      const Pt = Dn({ type: "agent.ui.get", requestId: Qt(), sessionId: n, providerId: a });
      yt && await Lt.takeControl().catch((qn) => {
        rt || Ot(qn.message);
      }), await Pt;
    }).catch((Pt) => {
      rt || Ot(Pt.message);
    }), () => {
      rt = !0, _t(), Ee(), Lt.release(), Zt.current = null, un.current = null;
    };
  }, [f, n, a, r, _l, Ot]), bt(() => {
    h && h.phase !== "sending" && Dm($, h.text) > h.baseline && Fs(p, h.operationId);
  }, [$, h, p]), bt(() => {
    if (h?.phase !== "delivered") return;
    const rt = setTimeout(() => Fs(p, h.operationId), 8e3);
    return () => clearTimeout(rt);
  }, [h, p]);
  const Bn = B.useCallback((rt, yt = T.current) => {
    Ip(p, rt, yt) && (E.current = rt, T.current = yt);
  }, [p]), Un = F && !!$ && !$.running && !$.blocked;
  bt(() => {
    !Un || N.current === p || (N.current = p, L.current = null, Dn({ type: "agent.ui.draft", requestId: Qt(), sessionId: n, providerId: a }).then((rt) => {
      if (rt.type !== "agent.ui.drafted" || !rt.text) return;
      L.current = rt.text;
      const yt = Tx(E.current, rt.text);
      yt !== E.current && Bn(yt);
    }).catch(() => {
    }));
  }, [Un, p, n, a, Bn]);
  const Ba = $x({ text: g, caret: i, sessionId: n, providerId: a, enabled: f && F && !!$ }), Ye = !!$ && !$.running && $.messages.length > 0, Ae = Ix(R, n, J, Ye), br = B.useCallback((rt) => new Promise((yt, _t) => {
    if (!Ae || !R) {
      _t(new Error("No turn to compare."));
      return;
    }
    const Lt = Qt(), Ee = Kt.onMessage((Pt) => {
      !("requestId" in Pt) || Pt.requestId !== Lt || (Ee(), Pt.type === "git.diff.result" ? yt(Pt.files) : _t(new Error("This change could not be loaded.")));
    });
    Kt.send(Pp({ type: "git.diff", requestId: Lt, workspaceId: R, target: { kind: "compare", base: Ae.beforeRef, ...Ae.afterRef ? { head: Ae.afterRef } : {} }, path: rt }, J));
  }), [Ae, R, J]), vr = B.useRef(null), yr = tw({ sessionId: n, providerId: a, available: !!$?.canLoadOlder, list: o ?? vr, revision: $?.revision }), xr = ew(n, a, u, $?.revision, !!$?.transcript);
  async function wr(rt) {
    if (rt.length) {
      if (J !== "local") {
        Ot("Attachments work for sessions on this computer only.");
        return;
      }
      Ot(null), C((yt) => yt + rt.length);
      for (const yt of rt)
        try {
          const _t = await kw(n, yt);
          Bn(E.current, [...T.current, { ..._t, file: yt }]);
        } catch (_t) {
          Ot(_t.message);
        } finally {
          C((_t) => _t - 1);
        }
    }
  }
  async function no() {
    if (!(!Zt.current || lt)) {
      ut(!0), Ot(null);
      try {
        await Zt.current.takeControl();
      } catch (rt) {
        Ot(rt.message);
      } finally {
        ut(!1);
      }
    }
  }
  async function kl(rt = !1) {
    const yt = $e();
    if (yt === void 0 || lt || h?.phase === "sending" || !f || S || !E.current.trim() && !T.current.length) return;
    Ot(null), pa(null);
    const _t = await Qx(p, {
      sessionId: n,
      providerId: a,
      generation: yt,
      baseline: (Lt) => Dm(be.current, Lt),
      ...be.current?.running ? { delivery: kx(d, rt) } : {},
      ...L.current ? { replaces: L.current } : {}
    });
    (_t.kind === "sent" || _t.kind === "command" || _t.kind === "unconfirmed") && (L.current = null), _t.kind === "command" && pa(_t.command);
  }
  async function ao(rt) {
    const yt = $e();
    if (yt === void 0 || !f) return { ok: !1, reason: "Take control of this chat first" };
    try {
      const _t = await Dn({ type: "agent.ui.prompt", requestId: Qt(), sessionId: n, providerId: a, generation: yt, operationId: Qt(), text: rt });
      return _t.type === "agent.ui.result" && _t.accepted ? { ok: !0 } : { ok: !1, reason: "The CLI did not accept the message" };
    } catch (_t) {
      return { ok: !1, reason: _t.message };
    }
  }
  async function _r(rt) {
    const yt = be.current?.request, _t = $e();
    if (!(!yt || _t === void 0 || $t || !f)) {
      gt(!0), Ot(null);
      try {
        await qm(Dn({ type: "agent.ui.answer", requestId: Qt(), sessionId: n, providerId: a, generation: _t, promptId: yt.id, key: rt }), "The CLI did not accept this answer."), Zx(p, { id: `${yt.id}:${Date.now()}`, title: yt.title, label: yt.options.find((Lt) => Lt.key === rt)?.label ?? rt });
      } catch (Lt) {
        Ot(Lt.message);
      } finally {
        gt(!1);
      }
    }
  }
  async function lo(rt, yt) {
    const _t = $e();
    if (!(_t === void 0 || rn || !f)) {
      on(!0), Ot(null);
      try {
        const Lt = await Dn({ type: "agent.ui.option", requestId: Qt(), sessionId: n, providerId: a, generation: _t, option: rt, value: yt });
        if (Lt.type !== "agent.ui.option.result") throw new Error("The CLI did not answer.");
        Lt.outcome === "unconfirmed" && Ot("Sent, but the CLI did not show the change. Check it in CLI view.");
      } catch (Lt) {
        Ot(Lt.message);
      } finally {
        on(!1);
      }
    }
  }
  async function Sl() {
    const rt = $e();
    if (!(rt === void 0 || ft || !f)) {
      St(!0), Ot(null);
      try {
        await qm(Dn({ type: "agent.ui.cancel", requestId: Qt(), sessionId: n, providerId: a, generation: rt }), "The CLI did not accept this action.");
      } catch (yt) {
        Ot(yt.message);
      } finally {
        St(!1);
      }
    }
  }
  const ga = { outcome: "refused", reason: "Take control of this chat first" };
  return {
    connected: f,
    controlling: F,
    exited: ha,
    snapshot: $,
    error: ma,
    setError: Ot,
    inputElsewhere: !!W?.inputOwner && !F,
    canTakeControl: !!W && f && !lt && !ha,
    takingControl: lt,
    reconnect: () => Hn((rt) => rt + 1),
    hostId: J,
    workspaceId: R,
    folder: y ? { path: y, name: w } : null,
    fileLinks: G,
    whileWorking: d,
    draft: { text: g, images: b },
    outbox: h,
    receipts: v.receipts,
    uploading: S > 0,
    edit: Bn,
    send: kl,
    attach: wr,
    restoreUnconfirmed: () => Kx(p) ? (Ot(null), !0) : !1,
    dismissOutbox: (rt) => Fs(p, rt),
    ranCommand: We,
    dismissRanCommand: () => pa(null),
    takeControl: no,
    answer: _r,
    answering: $t,
    stop: Sl,
    stopping: ft,
    options: z ? { changing: rn, change: lo } : void 0,
    menu: { ...Ba, slashCommands: Fp("/", 1, a) !== null },
    family: {
      rows: O,
      refresh: q,
      act: H ? (rt, yt, _t, Lt) => {
        const Ee = $e();
        return Ee === void 0 ? Promise.resolve(ga) : pw({ sessionId: n, childSessionId: rt, action: yt, generation: Ee, ..._t ? { text: _t } : {} }, Lt);
      } : void 0
    },
    suggestions: {
      cards: V,
      sendHere: ao,
      act: (rt, yt) => {
        const _t = $e();
        return _t === void 0 ? Promise.resolve(ga) : ww({ sessionId: n, cardId: rt, generation: _t, ...yt });
      }
    },
    // Deliver and discard go under this chat's input lease, like typing in it; the mode needs none.
    inbound: { state: j, act: (rt) => iw({ sessionId: n, ...rt, generation: $e() }) },
    lastTurn: Ae,
    loadTurnDiff: br,
    older: yr,
    findHits: xr,
    openSession: (rt) => qt.getState().switchSession(rt)
  };
}
const zw = 1500;
function Nw({ text: n, className: a, label: r = "Copy message", testId: i = "copy-message" }) {
  const [o, u] = B.useState(!1), f = B.useRef(void 0);
  bt(() => () => window.clearTimeout(f.current), []);
  const d = o ? "Copied" : r;
  return /* @__PURE__ */ P.jsx(
    "button",
    {
      type: "button",
      "data-testid": i,
      "aria-label": d,
      title: d,
      onClick: () => {
        navigator.clipboard?.writeText(n).then(() => {
          u(!0), window.clearTimeout(f.current), f.current = window.setTimeout(() => u(!1), zw);
        }, () => {
        });
      },
      className: Ht("flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-ui bg-transparent text-subtext-0 [border:0] hover:bg-surface-1 hover:text-fg focus-visible:bg-surface-1 focus-visible:text-fg", o && "text-green", a),
      children: o ? /* @__PURE__ */ P.jsx(Q1, {}) : /* @__PURE__ */ P.jsx(V1, {})
    }
  );
}
const ah = "flex w-full cursor-pointer flex-col items-start gap-[0.1rem] px-[0.75rem] py-[0.35rem] text-left [border:none] [transition:background_0.1s_ease] hover:bg-surface-0", Tw = `${ah} bg-surface-0`, Cw = `${ah} bg-transparent`, lh = "text-[0.82rem] [font-family:var(--font-mono)]", Mw = `${lh} text-accent`, Aw = `${lh} text-fg`, jw = "text-[0.72rem] text-subtext-0";
function Ow({ items: n, active: a, label: r, optionId: i, onPick: o, onHover: u }) {
  const f = B.useRef(null);
  return bt(() => {
    f.current?.scrollIntoView({ block: "nearest" });
  }, [a]), /* @__PURE__ */ P.jsx("div", { role: "listbox", "aria-label": r, "data-testid": "native-cli-menu", className: Ht("absolute inset-x-2 bottom-full z-10 mb-1 max-h-56 overflow-y-auto", gr), children: n.map((d, p) => /* @__PURE__ */ P.jsxs(
    "button",
    {
      id: i(p),
      ref: p === a ? f : void 0,
      type: "button",
      role: "option",
      "aria-selected": p === a,
      className: p === a ? Tw : Cw,
      onMouseDown: (v) => {
        v.preventDefault(), o(p);
      },
      onMouseEnter: () => u(p),
      children: [
        /* @__PURE__ */ P.jsx("span", { className: p === a ? Mw : Aw, children: d.label }),
        d.detail && /* @__PURE__ */ P.jsx("span", { className: jw, children: d.detail })
      ]
    },
    d.key
  )) });
}
//! `@perch/sdk` for the native client: the surface a stock screen imports (the navigation part, 1.3), with every
//! call going to one abstract host object, `globalThis.perch`, read when called (so a host or a test sets it before
//! mounting). Class helpers, icons, `cn`, `keyLabel` and the host dot are the app's own modules, compiled in, so the
//! classes are the web's to the character. Data hooks subscribe to `perch.subscribe` and read the host's snapshots
//! (`perch.navigation(options)`, `perch.hosts()`, ...), which must return the same object until the data changes.
//! Menus and dialogs Perch draws itself (session menu, new session menu, confirm, select, folder browser,
//! instructions, memory) open through `perch.openOverlay(kind, props)`; their callbacks are plain functions.
const Rw = "1.3.0", rh = (n) => dt().subscribe?.(n) ?? (() => {
}), Dw = by;
function Hw() {
  return typeof globalThis.crypto?.randomUUID == "function" ? globalThis.crypto.randomUUID() : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (n) => {
    const a = Math.floor(Math.random() * 16);
    return (n === "x" ? a : a & 3 | 8).toString(16);
  });
}
const ih = globalThis.perch?.isMac !== !1, Sc = (n) => j1(n, dt().isMac !== !1), Bw = (n) => R1(n), Uw = ({ className: n, ...a } = {}) => Ht(H1(a), n), qw = U1, oh = (n) => hc(n), Di = q1, Lw = hr, Gw = Hp, Yw = (n) => gc[n].color, Vw = (n, a) => dt().shortcutFor?.(n, a) ?? null, sh = (n) => dt().shortcutLabel?.(n) ?? null, Qw = (n, a) => {
  const r = sh(a);
  return r ? `${n} (${r})` : n;
};
function Kw(n) {
  const a = Yc(), r = a?.quickchat?.path;
  return r?.startsWith("/") && (n === void 0 || n === a.hostId) ? r : void 0;
}
const eo = (n, a) => dt().command(n, a ?? {}) !== !1, Xw = (n, a, r) => dt().startSession?.(n, a, r), Zw = globalThis.perch?.pickFolder ? (n) => dt().pickFolder(n) : null;
function Xt(n) {
  const a = B.useRef(n);
  return a.current = n, B.useSyncExternalStore(rh, () => a.current(dt()));
}
const Yc = (n = {}) => Xt((a) => a.navigation({ showTerminals: !!n.showTerminals, sortByAttention: !!n.sortByAttention })), Jw = () => Xt((n) => n.hosts()), Ww = () => Xt((n) => n.sessionFolders());
function $w() {
  const n = Xt((a) => a.addProject?.() ?? Fw);
  return {
    status: n.status ?? "idle",
    error: n.error,
    hostId: n.hostId,
    add: (a, r, i) => {
      a.trim() && n.status !== "pending" && dt().addProjectFolder?.(a, r, i);
    },
    clear: () => dt().clearAddProject?.()
  };
}
const Fw = Object.freeze({ status: "idle" }), ch = "perch.lastAgentChoice", Iw = Object.freeze({ connected: !1, discovery: !1, state: "ready", choices: [] }), Pw = () => {
  const n = dt().storage?.getItem(ch);
  return n === "claude" || n === "codex" ? n : "claude";
}, t4 = Object.freeze({ items: [] });
function e4() {
  const n = Xt((a) => a.notifications?.() ?? t4);
  return B.useMemo(() => ({
    items: n.items ?? [],
    open: (a) => dt().command("notification.open", { id: a }),
    dismiss: (a) => dt().command("notification.dismiss", { id: a })
  }), [n]);
}
function n4(n) {
  const a = Xt((o) => o.agentChoices?.(n) ?? Iw), [r, i] = B.useState(Pw);
  return B.useMemo(() => ({
    connected: !!a.connected,
    discovery: !!a.discovery,
    choices: a.choices ?? [],
    lastChoice: r,
    state: a.state ?? "ready",
    error: a.state === "error" ? a.error : void 0,
    rememberChoice: (o) => {
      o !== "claude" && o !== "codex" || (dt().storage?.setItem(ch, o), i(o));
    },
    manage: () => dt().command("agents.manage", {})
  }), [a, r]);
}
function a4(n) {
  bt(() => dt().onRequest?.("add-project", n) ?? void 0, [n]);
}
function l4(n) {
  const a = n.map((r) => ({ id: r.id, parentSessionId: r.parentId, session: r }));
  return gy(a).map((r) => ({ session: r.session, nested: bc(r, a) }));
}
function r4({ id: n, plain: a, className: r }) {
  const i = Xt((v) => v.session(n));
  if (!i) return null;
  const o = i.state ?? hy(i), u = gc[o]?.color ?? gc.unknown.color, f = i.provider, d = f === "claude" || f === "claude-agent-teams" || f === "omp", p = a ? Ht("agent-mark", "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full leading-none", r) : Ht("agent-status-dot", `agent-status-dot--${o}`, "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-[1.5px] bg-panel-bg leading-none", r);
  return B.createElement(
    "span",
    { className: p, style: a ? void 0 : { borderColor: u }, "data-provider": f ?? "unknown", title: a ? f ?? "Agent" : `${f ?? "Agent"} · ${o}`, "aria-hidden": "true" },
    B.createElement("span", { className: Ht("inline-flex text-fg", d && "rounded-full bg-[#161616]") }, B.createElement(uh, { provider: f, size: 14 }))
  );
}
function uh({ provider: n, size: a = 14 }) {
  const r = dt().agentIcon?.(n, a) ?? null, i = r?.markup ?? '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="5" fill="currentColor"/></svg>';
  return B.createElement("svg", { width: a, height: a, "aria-hidden": "true", "data-agent-icon": n ?? "unknown", "data-perch-markup": i, ...r && r.tint === !1 ? { "data-perch-image": "true" } : {} });
}
const i4 = ({ children: n }) => B.createElement(B.Fragment, null, n);
function o4(n, a) {
  const r = B.useRef(a);
  return r.current = a, bt(() => {
    const i = dt();
    if (!i.openOverlay) throw new Error(`@perch/sdk: the host draws no overlays (perch.openOverlay), so ${n} cannot open`);
    const o = {};
    for (const [f, d] of Object.entries(r.current))
      o[f] = typeof d == "function" ? (...p) => r.current[f]?.(...p) : d;
    const u = i.openOverlay(n, o);
    return () => i.closeOverlay?.(u);
  }, [n]), null;
}
const fa = (n) => function(r) {
  return o4(n, r);
}, s4 = fa("session-menu"), c4 = fa("new-session-menu"), u4 = fa("confirm");
let dh = null;
const d4 = (n) => {
  dh = n;
};
function f4(n) {
  return B.createElement(dh ?? u4, n);
}
function m4({ className: n = Uc, ...a }) {
  return B.createElement($1, { ...a, className: n });
}
let Ec = null;
const p4 = (n) => {
  Ec = n;
}, h4 = fa("folder-browser");
function g4(n) {
  return Ec ? B.createElement(Ec, { ...n, browse: (a) => dt().browse(n.hostId, a) }) : B.createElement(h4, n);
}
const b4 = fa("instructions"), v4 = fa("memory"), y4 = X1;
let Vc = null;
const x4 = (n) => {
  Vc = n;
};
function w4(n) {
  if (Vc) return B.createElement(k4, n);
  const { hostId: a, path: r, className: i } = n, o = B.useRef(null);
  return B.createElement(
    "button",
    {
      type: "button",
      ref: o,
      className: Ht("worktree-menu__btn", Hp, i),
      "data-testid": `worktree-menu-${a}-${r}`,
      title: "New workspace (a git worktree)",
      "aria-label": "New workspace",
      "aria-expanded": !1,
      onClick: () => dt().openOverlay?.("worktree", { hostId: a, cwd: r, anchor: o.current?.getBoundingClientRect() })
    },
    B.createElement(Bp, null)
  );
}
const fh = "Perch did not answer.";
function Ni(n) {
  return n ? n.type === "worktree.error" ? { error: n.message, dirty: !!n.dirty } : n.error ? { error: String(n.error) } : {} : { error: fh };
}
function _4(n, a, r = dt()) {
  const i = (o) => {
    for (const u of o ?? []) {
      if (u.path === a) return u;
      const f = i(u.children);
      if (f) return f;
    }
    return null;
  };
  for (const o of r.navigation({})?.projects ?? []) {
    if (o.hostId !== n) continue;
    const u = i(o.workspaces) ?? i(o.hidden);
    if (u) return u;
  }
  return null;
}
const Lm = 5 * 6e4;
function mh(n, a, r, i = dt()) {
  const o = Date.now() + Lm;
  let u = !1, f = () => {
  };
  const d = () => {
    u = !0, f(), clearTimeout(v);
  }, p = () => {
    if (!u) {
      if (Date.now() >= o) return d();
      _4(n, a, i) && (d(), i.startSession?.(n, a, r));
    }
  }, v = setTimeout(d, Lm);
  f = i.subscribe?.(p) ?? (() => {
  }), p();
}
function k4({ hostId: n, path: a, className: r, worktrees: i, request: o, parentChoices: u, emptyAgent: f, ...d }) {
  const [p, v] = B.useState(i), g = (k) => !!dt().coreCan?.(k, n), b = Yc(), h = `${n}:${a}`, S = B.useMemo(() => {
    if (Array.isArray(u)) return u;
    if (!g("workspace.nest")) return [];
    const k = b?.projects?.find((q) => q.hostId === n && q.repoPath === a), z = [], O = (q, H) => {
      for (const V of q ?? [])
        H && z.push({ id: V.id, name: V.name, path: V.path }), O(V.children, !0);
    };
    return O(k?.workspaces, !1), z;
  }, [u, b, n, a]), C = n === "local" && g("worktree.job"), E = d.deleteSupported ?? g("worktree.delete"), T = d.startFromSupported ?? g("worktree.startFrom"), L = Xt((k) => k.emptyWorkspaceAgent?.() ?? void 0), N = f ?? L ?? void 0, D = Xt((k) => k.worktreeMenuRequest?.() ?? null), Z = D?.projectKey === h ? D.nonce : null, J = B.useMemo(() => o ?? (Z == null ? null : D), [o, Z]), [R, y] = B.useState(J);
  bt(() => {
    J && y(J);
  }, [J]);
  const w = B.useRef({});
  w.current = { background: C, deleteSupported: E };
  const x = B.useMemo(() => {
    const k = (z, O) => dt().ask(z, { hostId: n, repoPath: a, ...O });
    return {
      list: async () => {
        const z = await k("worktree.list", {});
        return z?.type === "worktree.list.result" && v({ worktrees: z.worktrees ?? [], defaultRoot: z.defaultRoot ?? "", baseRef: z.baseRef, refs: z.refs ?? [] }), Ni(z);
      },
      create: async ({ branch: z, newBranch: O, path: q, extra: H, agent: V }) => {
        const j = { branch: z, newBranch: !!O, path: q ?? null, name: H?.name ?? null, startFrom: H?.startFrom ?? null, parentWorkspaceId: H?.parentWorkspaceId ?? null }, { background: G } = w.current, $ = await k(G ? "worktree.job.start" : "worktree.create", j), Q = G ? "worktree.job.started" : "worktree.done";
        if ($?.type !== Q) return { error: Ni($).error ?? fh };
        const W = G ? $.job?.path : $.path;
        return V && W && mh(n, W, V), { background: G };
      },
      remove: async (z, O) => {
        const q = await k("worktree.remove", { path: z, force: !!O, deleteBranch: w.current.deleteSupported });
        return { ...Ni(q), preservedBranch: q?.type === "worktree.done" ? q.preservedBranch ?? void 0 : void 0 };
      },
      deleteBranch: async (z, O) => Ni(await k("worktree.branch.delete", { branch: z, expectedHead: O })),
      open: (z) => dt().startSession?.(n, z, "terminal"),
      // The window forgets the request; the screen keeps it until a newer one, as clearing it would re-run (and so
      // cancel) the screen's effect that a measurement put off until the next frame (`measured`).
      takeRequest: () => dt().takeWorktreeRequest?.()
    };
  }, [n, a]);
  return B.createElement(Vc, {
    hostId: n,
    cwd: a,
    projectKey: h,
    className: r,
    worktrees: p,
    background: C,
    startFromSupported: T,
    deleteSupported: E,
    parentChoices: S,
    emptyAgent: N,
    request: R,
    actions: x
  });
}
const S4 = (n, a) => {
  if (!dt().followPointer?.(n)) return;
  const r = a.items();
  for (const i of r) i.getBoundingClientRect();
  r[0]?.parentElement?.getBoundingClientRect(), T1(n, a);
}, E4 = () => Xt((n) => n.workspaceTabs());
let z4 = 0;
function N4({ text: n }) {
  const a = dt().markdown, r = B.useMemo(() => `chat-markdown-${++z4}`, []);
  return Da(() => {
    a?.show(r, n ?? "");
  }, [r, n]), bt(() => () => a?.release(r), [r]), B.createElement("div", { className: "message__markdown min-w-0", "data-perch-engine": "chat-markdown", "data-perch-key": r });
}
let T4 = 0;
function C4({ path: n, content: a }) {
  const { source: r, truncated: i } = Z1(a ?? ""), o = dt().markdown, u = B.useMemo(() => `markdown-${++T4}`, []);
  return Da(() => {
    o?.show(u, r);
  }, [u, r]), bt(() => () => o?.release(u), [u]), B.createElement(
    "div",
    { className: "min-h-0 min-w-0 flex-1 overflow-auto px-4 py-3 text-[0.8rem]", style: { display: "flex", flexDirection: "column" }, tabIndex: 0, role: "region", "aria-label": `Rendered preview of ${n}`, "data-testid": "workspace-markdown-preview" },
    i && B.createElement(
      "p",
      { role: "status", className: "mt-0 text-[0.7rem] text-yellow", "data-testid": "workspace-markdown-truncated" },
      `This document is large: only the first ${Ai.toLocaleString()} characters are rendered. Switch to Source to see all of it.`
    ),
    B.createElement(
      "div",
      { className: "message__markdown file-markdown", style: { display: "flex", flexDirection: "column", flex: "1 1 0%", minHeight: 0 } },
      B.createElement("div", { "data-perch-engine": "markdown", "data-perch-key": u, className: "min-h-0 min-w-0 flex-1" })
    )
  );
}
const M4 = fa("file-menu"), A4 = /* @__PURE__ */ new Map(), j4 = ["requestTree", "searchFiles", "openFile", "reloadFile", "requestPreview", "updateDraft", "saveFile", "overwriteFile", "setWrap"];
function O4(n, a = {}) {
  const r = Xt((h) => h.workspaceFiles(n)), i = !!a.git, o = r.git?.entries, u = B.useMemo(() => i && o?.length ? Dy(o) : A4, [o, i]), f = r.trees?.[""]?.state === "ready", { isGit: d, ready: p } = r.git ?? {};
  bt(() => {
    i && d && p && f && dt().gitReview?.(n)?.statusState !== "loading" && dt().gitDo("refreshStatus", n).catch(() => {
    });
  }, [i, d, p, f, n]);
  const v = B.useMemo(() => Object.fromEntries(j4.map((h) => [h, (...S) => (dt().filesDo(h, n, ...S), null)])), [n]), g = Xt((h) => !!h.contextBridgeAvailable?.(n)), b = B.useMemo(() => g ? (h) => {
    if (h.kind !== "editor") return dt().askAgent(n, h);
    const S = dt().workspaceFiles(n)?.documents?.[h.path];
    return dt().askAgent(n, { ...h, dirty: S?.content !== S?.savedContent });
  } : void 0, [g, n]);
  return B.useMemo(() => ({
    workspace: r.workspace,
    connected: r.connected,
    trees: r.trees,
    documents: r.documents,
    previews: r.previews,
    search: r.search ?? void 0,
    wrap: r.wrap,
    git: { ...r.git, decorations: u },
    actions: v,
    askAgent: b
  }), [r, u, v, b]);
}
const R4 = () => Xt((n) => n.statusLine()), D4 = () => Xt((n) => n.zoom()), H4 = () => Xt((n) => n.paneLook()), B4 = () => Xt((n) => n.keybindings?.() ?? []), U4 = Object.freeze({ usage: Object.freeze([]), updatedAt: 0, spend: null, redeemResult: null });
function q4(n) {
  const a = !!n?.keepFresh, r = Xt((o) => o.statusLine?.().connected ?? !1), i = Xt((o) => o.planUsage?.() ?? U4);
  return bt(() => {
    if (!a || !r) return;
    let o;
    const u = () => {
      dt().command("usage.get"), o = setTimeout(u, 18e4);
    };
    return u(), () => clearTimeout(o);
  }, [a, r]), i;
}
const L4 = () => dt().command("usage.get", { force: !0 }), G4 = (n) => dt().command("usage.redeemReset", { accountId: n }), Y4 = () => eo("app.zoom_reset"), V4 = {
  focused: "bg-[color-mix(in_srgb,var(--text)_10%,var(--panel-bg))] hover:bg-[color-mix(in_srgb,var(--text)_10%,var(--panel-bg))] text-fg font-semibold",
  visible: "bg-transparent text-subtext-0 hover:bg-surface-0 hover:text-fg",
  hidden: "bg-transparent text-subtext-0 hover:bg-surface-0 hover:text-fg"
}, Q4 = (n, a, r) => dt().beginTabDrag?.(n, a, r);
function K4(n) {
  bt(() => dt().onRequest?.("new-tab", n) ?? void 0, [n]);
}
const X4 = (n) => eo("browser.open", { workspaceId: n }), Z4 = (n, a) => eo("file.open", { workspaceId: n, path: a }), J4 = () => null, W4 = () => null, $4 = fa("new-file"), F4 = [
  "refreshStatus",
  "selectAgentSession",
  "loadDiff",
  "stage",
  "unstage",
  "discardPreview",
  "discard",
  "commitPreview",
  "commit",
  "listComments",
  "listRefs",
  "createComment",
  "updateComment",
  "resolveComment",
  "deleteComment",
  "previewBatch",
  "sendBatch"
], I4 = /* @__PURE__ */ new Set(["discardPreview", "commitPreview", "previewBatch", "sendBatch"]);
function P4(n) {
  const a = {};
  for (const r of F4)
    a[r] = (...i) => {
      const o = dt().gitDo(r, n, ...i);
      return I4.has(r) ? o.then((u) => u ?? null, () => null) : (o.catch?.((u) => console.error(`perch: ${r}: ${u?.message ?? u}`)), null);
    };
  return a;
}
function t2(n) {
  const a = Xt((i) => i.gitReview(n)), r = B.useMemo(() => P4(n), [n]);
  return B.useMemo(() => ({
    ready: a.ready,
    workspaceName: a.workspaceName ?? void 0,
    startSnapshot: a.startSnapshot ?? void 0,
    lastAgentTurn: a.lastAgentTurn ?? void 0,
    agentSessionId: a.agentSessionId,
    status: a.status ?? void 0,
    statusState: a.statusState,
    statusError: a.statusError,
    actionError: a.actionError,
    diff: a.diff ?? void 0,
    diffState: a.diffState,
    diffError: a.diffError,
    comments: a.comments ?? [],
    refs: a.refs ?? [],
    batchDelivery: a.batchDelivery ?? void 0,
    sessions: a.sessions ?? [],
    currentRevision: a.currentRevision ?? void 0,
    actions: r,
    askAgent: void 0
  }), [a, r]);
}
function ph(n) {
  const { workspaceId: a } = n, r = `diff:${a}:${B.useId()}`, i = dt(), o = B.useRef(null);
  o.current !== r && (i.diff.open(r, { workspaceId: a }), o.current = r), i.diff.setProps(r, {
    path: n.path ?? null,
    wrap: !!n.wrap,
    layout: n.layout ?? "auto",
    canAsk: !!n.onAskAgent,
    selection: n.selection ?? null,
    editingCommentId: n.editingCommentId ?? null,
    editingBody: n.editingBody ?? "",
    reveal: n.reveal ?? null,
    collapsed: n.collapsed ?? [],
    viewed: n.onToggleViewed ? n.viewed ?? [] : null,
    composer: n.selection && n.onSubmitComment ? { body: n.commentBody ?? "", target: n.commentTarget ?? null, canAsk: !!n.onAskLines } : null
  });
  const u = Xt((p) => p.gitReview(a)).comments ?? [], f = B.useSyncExternalStore(rh, () => i.diff.seq(r)), d = B.useRef(n);
  return d.current = n, bt(() => {
    const p = d.current, v = (g) => u.find((b) => b.id === g);
    for (const g of i.diff.events(r))
      switch (g.type) {
        case "selectLine":
          p.onSelectLine?.(g.path, g.side, g.line, g.extend);
          break;
        case "addComment":
          p.onAddComment?.(g.path, g.side, g.line);
          break;
        case "askAgent":
          p.onAskAgent?.(g.path);
          break;
        case "toggleCollapsed":
          p.onToggleCollapsed?.(g.path);
          break;
        case "toggleViewed":
          p.onToggleViewed?.(g.path);
          break;
        case "editComment": {
          const b = v(g.commentId);
          b && p.onEditComment?.(b);
          break;
        }
        case "editBody":
          p.onEditBody?.(g.text);
          break;
        case "saveEdit": {
          const b = v(g.commentId);
          b && p.onSaveEdit?.(b);
          break;
        }
        case "cancelEdit":
          p.onCancelEdit?.();
          break;
        case "commentBody":
          p.onCommentBody?.(g.text);
          break;
        case "submitComment":
          p.onSubmitComment?.();
          break;
        case "cancelComment":
          p.onCancelComment?.();
          break;
        case "askLines":
          p.onAskLines?.();
          break;
        case "resolve": {
          const b = v(g.commentId);
          b && p.onResolve?.(b);
          break;
        }
        case "delete": {
          const b = v(g.commentId);
          b && p.onDelete?.(b);
          break;
        }
      }
  }, [f, r]), B.createElement("div", { "data-perch-engine": "diff", "data-perch-key": r, "data-testid": "git-diff", className: n.className ?? "min-h-0 flex-1" });
}
ph.splitLayout = !0;
function e2(n) {
  return B.createElement(My, { ...n, perch: dt() });
}
function n2(n, a) {
  const r = n.selection(a);
  if (r) return r;
  const i = n.value(a), o = i.split(`
`).length - (i.endsWith(`
`) && i.length ? 1 : 0);
  return { text: i, startLine: 1, endLine: Math.max(1, o) };
}
function a2({ onGo: n, onClose: a }) {
  const [r, i] = B.useState(""), o = (u) => {
    u?.preventDefault?.();
    const [f, d] = r.split(":").map((p) => Number.parseInt(p, 10));
    Number.isFinite(f) ? n(f, Number.isFinite(d) ? d : 1) : a();
  };
  return B.createElement(
    "div",
    { className: "flex shrink-0 items-center gap-2 border-b border-border px-3 py-1 text-[0.75rem] text-subtext-0", "data-testid": "editor-goto" },
    B.createElement("label", { htmlFor: "perch-editor-goto" }, "Go to line"),
    B.createElement("input", {
      id: "perch-editor-goto",
      "data-testid": "editor-goto-line",
      autoFocus: !0,
      value: r,
      className: "min-w-0 flex-1 rounded border border-border bg-transparent px-1 text-text",
      onChange: (u) => i(u.target.value),
      onKeyDown: (u) => {
        u.key === "Escape" ? (u.preventDefault(), a()) : u.key === "Enter" && o(u);
      }
    }),
    B.createElement("button", { type: "button", className: hr, onClick: o }, "OK")
  );
}
function l2({ value: n, onChange: a, onSave: r, onCaret: i, readOnly: o, wrap: u, label: f, path: d, docKey: p, onAskAgent: v, ref: g }) {
  const b = dt().editor, h = B.useRef(null);
  h.current = { onChange: a, onSave: r, onCaret: i, onAskAgent: v };
  const [S, , C] = String(p).split("\0"), E = !!b && C !== void 0 && /^\d+$/.test(C), T = Xt((x) => E ? x.workspaceFiles(S)?.carets?.[p] ?? null : null);
  bt(() => {
    T && h.current.onCaret?.({ line: T.line, col: T.col });
  }, [T?.line, T?.col]);
  const L = B.useRef(n), [N, D] = B.useState(null), [Z, J] = B.useState(!1), R = () => {
    if (!b || !h.current.onAskAgent) return;
    const { text: x, startLine: k, endLine: z } = n2(b, p);
    h.current.onAskAgent(x, k, z);
  };
  if (B.useImperativeHandle(g, () => ({
    openGoto: () => J(!0),
    focus: () => b?.focus(p),
    askAgent: R
  }), [p]), Da(() => {
    if (!b) return;
    b.open(p, { path: d, value: n, readonly: !!o, wrap: !!u, label: f }), L.current = n;
    const x = b.watch(p, (k) => {
      for (const z of k)
        if (z.type === "change") {
          const O = b.value(p);
          L.current = O, h.current.onChange?.(O);
        } else z.type === "caret" ? h.current.onCaret?.({ line: z.line, col: z.col }) : z.type === "save" ? h.current.onSave?.() : z.type === "goto" ? J(!0) : z.type === "contextmenu" && D({ x: z.x, y: z.y });
    });
    return () => {
      x(), b.park(p);
    };
  }, [p]), bt(() => {
    !b || E || n === L.current || (L.current = n, b.setValue(p, n, { external: !0 }));
  }, [p, n]), bt(() => {
    b?.setReadonly(p, !!o);
  }, [p, o]), bt(() => {
    b?.setWrap(p, !!u);
  }, [p, u]), !b)
    return B.createElement("textarea", { className: "h-full min-h-0 w-full flex-1 bg-transparent font-mono text-text", "aria-label": f, value: n, readOnly: o, onChange: (x) => a?.(x.target.value) });
  const y = (x) => () => {
    D(null), x(), b.focus(p);
  }, w = N ? !!b.selection(p) : !1;
  return B.createElement(
    "div",
    { className: "relative flex h-full min-h-0 min-w-0 flex-1 flex-col", "aria-label": f },
    Z && B.createElement(a2, {
      onGo: (x, k) => {
        J(!1), b.goTo(p, x, k), b.focus(p);
      },
      onClose: () => {
        J(!1), b.focus(p);
      }
    }),
    B.createElement("div", { "data-perch-engine": "editor", "data-perch-key": p, className: "min-h-0 min-w-0 flex-1" }),
    N && B.createElement(I1, {
      x: N.x,
      y: N.y,
      readOnly: !!o,
      canUndo: b.canUndo(p),
      canRedo: b.canRedo(p),
      hasSelection: w,
      onClose: () => D(null),
      actions: {
        undo: y(() => b.undo(p)),
        redo: y(() => b.redo(p)),
        cut: y(() => b.cut(p)),
        copy: y(() => b.copy(p)),
        paste: y(() => b.paste(p)),
        selectAll: y(() => b.selectAll(p)),
        find: y(() => b.openSearch(p, !1)),
        replace: y(() => b.openSearch(p, !0)),
        gotoLine: () => {
          D(null), J(!0);
        },
        ...v ? { askAgent: () => {
          D(null), R();
        } } : {}
      }
    })
  );
}
const r2 = Object.freeze({ pages: [], shownId: null, tabCount: 0 });
function i2(n) {
  const a = Xt((r) => r.browserPages?.(n) ?? r2);
  return B.useMemo(() => {
    const r = (i, o) => dt().command(i, { workspaceId: n, ...o });
    return {
      pages: a.pages ?? [],
      shownId: a.shownId ?? null,
      tabCount: a.tabCount ?? 0,
      open: () => {
        const i = `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
        return r("browser.drawer.open", { id: i }), i;
      },
      select: (i) => r("browser.drawer.select", { id: i }),
      close: (i) => r("browser.drawer.close", { id: i }),
      closeAll: () => r("browser.drawer.closeAll", {}),
      // The window follows the page itself; nothing to keep here.
      setUrl: () => {
      }
    };
  }, [a, n]);
}
function o2({ pageId: n, active: a }) {
  const r = `drawer
${n}`;
  return bt(() => {
    a && dt().command("browser.focus", { key: r });
  }, [a, r]), B.createElement("div", {
    "data-perch-engine": "browser",
    "data-perch-key": r,
    "data-testid": "browser-page",
    style: { display: "flex", flex: "1 1 0%", minHeight: 0, minWidth: 0 }
  });
}
const E2 = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.defineProperty({
  __proto__: null,
  AgentIcon: uh,
  BrowserPage: o2,
  Chevron: Lc,
  CloseIcon: Y1,
  CodeEditor: l2,
  ConfirmDialog: f4,
  CopyButton: Nw,
  Dialog: y4,
  DiffView: ph,
  EllipsisIcon: L1,
  FileAsset: e2,
  FileEntryMenu: M4,
  FileIcon: Oy,
  FolderBrowser: g4,
  GearIcon: G1,
  GitMarker: Hy,
  HostStateDot: K1,
  InstructionsDialog: b4,
  Markdown: N4,
  MarkdownPreview: C4,
  MemoryDialog: v4,
  ModeSwitch: Yy,
  NewFilePrompt: $4,
  NewSessionMenu: c4,
  PageIcon: vy,
  PlusIcon: Bp,
  QrCode: Fy,
  Select: m4,
  SessionDot: r4,
  SessionMenu: s4,
  SettingRow: Py,
  SettingsGroup: Iy,
  SettingsQuery: fr,
  SlashPopover: Ow,
  Slot: i4,
  Submenu: py,
  Switch: tx,
  TabDragLayer: W4,
  TabMenu: J4,
  WorktreeMenu: w4,
  agentStateColor: Yw,
  anchoredPopoverStyle: Dw,
  assetKind: Gp,
  beginReorderDrag: S4,
  beginTabDrag: Q4,
  bindHost: J1,
  buttonClass: qw,
  cn: Ht,
  drawConfirmationsInPlace: d4,
  drawFolderBrowserInPlace: p4,
  drawWorktreeInPlace: x4,
  formatPath: cx,
  ghostButton: Lw,
  glassClass: ox,
  iconButton: Gw,
  isMac: ih,
  keyLabel: Sc,
  menuDividerClass: Di,
  menuItemClass: oh,
  menuPanel: gr,
  nestSessions: l4,
  newId: Hw,
  openBrowserTab: X4,
  openFileTab: Z4,
  pickFolder: Zw,
  redeemUsageReset: G4,
  refreshUsage: L4,
  resetZoom: Y4,
  rowActionClass: Uw,
  runCommand: eo,
  segmentClass: Bw,
  settingsClass: nx,
  shortcutFor: Vw,
  shortcutLabel: sh,
  startPaneWhenReady: mh,
  startSession: Xw,
  tabStateClass: V4,
  tapButtonClass: sx,
  tip: Qw,
  useAddProject: $w,
  useAddProjectRequest: a4,
  useAgentChoices: n4,
  useBrowserPages: i2,
  useDismissOnOutsideClick: Lp,
  useGitReview: t2,
  useHome: Kw,
  useHostSnapshot: Xt,
  useHosts: Jw,
  useKeybindings: B4,
  useNativeChat: Ew,
  useNavigation: Yc,
  useNewTabRequest: K4,
  useNotifications: e4,
  usePaneLook: H4,
  usePlanUsage: q4,
  useResourceState: ix,
  useSessionFolders: Ww,
  useSettingsQuery: ex,
  useStatusLine: R4,
  useWorkspaceFiles: O4,
  useWorkspaceTabs: E4,
  useZoom: D4,
  version: Rw
}, Symbol.toStringTag, { value: "Module" }));
//! The description as GPUI elements: one gpui-kit builder chain per node, for a mod's `render()`. Every key the
//! description can carry has exactly one entry in `STYLE` (a key it does not know throws, so a new key cannot be
//! dropped silently), and the events a node asks for become the kit's handlers, which run the event through the
//! React tree (`handle.dispatch`) and ask for a new frame.
//!
//! Pointer events: the deepest node with a pointer handler takes a press (`cx.stop_propagation()`), and the DOM-shaped
//! event then bubbles through the React tree, so ancestors see it as on the web; its target is that node rather than
//! a plain child without handlers. A press also stores the node's box (`event.bounds`), which `getBoundingClientRect`
//! returns when the click that follows opens a menu under it. A press outside an overlay (its box and the absolute boxes
//! in it, a submenu past its edge) is a `pointerdown` on the
//! document (what a menu listens for to close).
//!
//! Ids: a node the parity table names has that name (`name` or `name:key`; a name for an element's own text is a box
//! around the text); another node that needs an id for its handlers or interaction styles gets `~`, its host id and its
//! `data-testid` (`~n12:workspace-organize-status`);
//! the rest get none. A node with a `title` (or an icon-only button with an `aria-label`) gets that text as its
//! hover tooltip, so it also gets an id. Display-none nodes are left out; a named node that is invisible or fully transparent (a
//! hover-only button at rest) keeps no name, as the page does not count it shown.
//!
//! Vertical lengths on device pixels: GPUI rounds every length to a device pixel, so fractional CSS lengths stacked in
//! a column lose up to half a device pixel each and the error adds up (WebKit lays out fractionally and snaps only
//! when painting). `snapColumns` gives every vertical length that stacks in a column, in document order, the
//! device-pixel value that keeps the running total nearest the exact CSS running total (the error carried to the next
//! length), and a box whose CSS height follows from its lengths that sum as its height. It works from the
//! description's CSS values and the window's scale only.
//!
//! `kit` is `{ div, image }` from `gpui-kit`; `files.engine(engine, key)` gives the host's native element for an
//! engine slot (`perch-engine`); `files.icon(id, markup, color)` gives the element that draws an icon's
//! markup (`currentColor` as `color`; the mod's `perch-react` `Icon`), as gpui-kit's `svg()` and `image()` read
//! files through an asset source the host may not have. An icon is drawn once per colour it is described with; one
//! under a node whose own `hover:` changes the text colour is drawn twice, the hover copy shown by the engine while the
//! pointer is over that node (a hover group), so a hover never calls back into the script.
const Qc = {
  display: (n, a) => a === "hidden" ? n.hidden() : a === "flex" ? n.flex() : n.block(),
  flex_direction: (n, a) => n[{ row: "flex_row", col: "flex_col", row_reverse: "flex_row_reverse", col_reverse: "flex_col_reverse" }[a]](),
  flex_wrap: (n, a) => a === "wrap" ? n.flex_wrap() : n.flex_nowrap(),
  items: (n, a) => n[`items_${a}`](),
  justify: (n, a) => n[`justify_${a}`](),
  self: (n, a) => a === "auto" ? n : n[`self_${a}`](),
  flex_grow: (n, a) => n.flex_grow(a),
  flex_shrink: (n, a) => n.flex_shrink(a),
  flex_basis: (n, a) => n.flex_basis(a),
  position: (n, a) => a === "absolute" ? n.absolute() : n.relative(),
  overflow_x: (n, a) => a === "hidden" ? n.overflow_x_hidden() : a === "scroll" ? n.overflow_x_scroll() : n,
  overflow_y: (n, a) => a === "hidden" ? n.overflow_y_hidden() : a === "scroll" ? n.overflow_y_scroll() : n,
  visibility: (n, a) => a === "invisible" ? n.invisible() : n.visible(),
  bg: (n, a) => n.bg(a),
  opacity: (n, a) => n.opacity(a),
  shadow: (n, a) => a === "none" ? n.shadow_none() : n[`shadow_${a}`](),
  cursor: (n, a) => n[`cursor_${a}`](),
  border_color: (n, a) => n.border_color(a),
  text_ellipsis: (n, a) => a ? n.text_ellipsis() : n,
  underline: (n, a) => a ? n.underline() : n,
  text_color: (n, a) => n.text_color(a),
  text_size: (n, a) => n.text_size(a),
  font_weight: (n, a) => n.font_weight(a),
  font_family: (n, a) => n.font_family(a),
  font_features: (n, a) => n.font_features(a),
  line_height: (n, a) => n.line_height(a),
  italic: (n, a) => a ? n.italic() : n.not_italic(),
  whitespace: (n, a) => a === "nowrap" ? n.whitespace_nowrap() : n.whitespace_normal(),
  text_align: (n, a) => n[`text_${a}`](),
  rounded: (n, a) => n.rounded(a)
};
for (const n of ["w", "h", "min_w", "min_h", "max_w", "max_h", "top", "right", "bottom", "left", "pt", "pr", "pb", "pl", "mt", "mr", "mb", "ml", "gap_x", "gap_y", "border_t", "border_r", "border_b", "border_l", "rounded_tl", "rounded_tr", "rounded_br", "rounded_bl"])
  Qc[n] = (a, r) => a[n](r);
const z2 = Object.keys(Qc);
function Ps(n, a) {
  for (const [r, i] of Object.entries(a)) {
    const o = Qc[r];
    if (!o) throw new Error(`the description key ${r} has no GPUI builder`);
    i != null && (n = o(n, i));
  }
  return n;
}
const Oa = (n) => ({ clientX: n?.position?.x ?? 0, clientY: n?.position?.y ?? 0 }), zc = /* @__PURE__ */ new WeakSet(), Hi = /* @__PURE__ */ new WeakSet();
function Gm(n, a, r) {
  const i = n.pressed, o = Oa(r);
  return i && i.x === o.clientX && i.y === o.clientY ? i.id : a;
}
function s2(n, a, r, i) {
  if (n.name) return n.name;
  if (!(a.size || n.hover || n.focus || n.active || n.track_hover && Ji.has(n.group) || r || i)) return null;
  const o = n.meta?.attrs["data-testid"];
  return o ? `~${n.id}:${o}` : `~${n.id}`;
}
const hh = (n) => (n.children ?? []).some((a) => a.kind === "text" ? String(a.text ?? "").trim() !== "" : hh(a));
function c2(n) {
  const a = n.meta?.attrs;
  return a && (a.title || (n.meta.tag === "button" && a["aria-label"] && !hh(n) ? a["aria-label"] : "") || a["data-overflow-title"]) || "";
}
const gh = (n, a = !1) => (n.children ?? []).some((r) => r.kind === "text" ? !a || /\s/.test(String(r.text ?? "").trim()) : r.kind === "div" && r.style?.flex_direction !== "row" && r.style?.whitespace !== "nowrap" && gh(r, !0)), Ge = (n) => n.style?.display !== "hidden";
let Ji = /* @__PURE__ */ new Set(), fl = null;
function bh(n, a) {
  for (const r of n.children ?? []) {
    if (r.kind === "text") continue;
    if (r.id === a) return [r];
    const i = bh(r, a);
    if (i.length) return [r, ...i];
  }
  return [];
}
let Nc = null;
const Ym = /* @__PURE__ */ new WeakMap();
function vh(n, a = /* @__PURE__ */ new Set()) {
  let r = Ym.get(n);
  if (!r) {
    r = /* @__PURE__ */ new Set();
    for (const { group: i, style: o } of n.group_hover ?? []) "display" in o && r.add(i);
    for (const i of n.children ?? []) if (i.kind !== "text") for (const o of vh(i)) r.add(o);
    Ym.set(n, r);
  }
  for (const i of r) a.add(i);
  return a;
}
let bn = null;
const u2 = (n, a, r, i, o, u, f) => `${+a}|${r}|${i.text_size}|${i.line_height}|${i.whitespace}|${i.text_ellipsis}|${+o}|${u ? `${u.group}|${u.color}` : ""}|${+zc.has(n)}|${+Hi.has(n)}|${f.get(n)?.flex_basis ?? ""}`, Vm = /* @__PURE__ */ new WeakMap();
function yh(n) {
  let a = Vm.get(n);
  return a === void 0 && (a = n.style.overflow_x === "scroll" || n.style.overflow_y === "scroll" || (n.children ?? []).some((r) => r.kind !== "text" && yh(r)), Vm.set(n, a)), a;
}
function xh(n, a, r, i) {
  let o = d2(a.get(n), r.get(n));
  if (n.kind === "text") return o;
  for (const u of n.children ?? []) xh(u, a, r, i) || (o = !1);
  return o && i.add(n), o;
}
function d2(n, a) {
  if (n === a) return !0;
  if (!n || !a) return !1;
  const r = Object.keys(n);
  if (r.length !== Object.keys(a).length) return !1;
  for (const i of r) if (n[i] !== a[i]) return !1;
  return !0;
}
function Tc(n, a, r, i, o = !1, u = !1, f = null, d = {}, p = !1, v = /* @__PURE__ */ new Map(), g = null) {
  if (n.kind === "text") return v.get(n)?.text ?? n.text;
  const b = bn && !o && !yh(n) && !fl?.has(n.id) ? u2(n, u, f, d, p, g, v) : null;
  if (b !== null && bn.clean.has(n)) {
    const S = bn.from.get(n), C = S?.key === b ? a.reuse(S.id, bn.generation) : null;
    if (C)
      return bn.next.set(n, { id: C.__id, key: b }), C;
  }
  const h = f2(n, a, r, i, o, u, f, d, p, v, g);
  return b !== null && bn.next.set(n, { id: h.__id, key: b }), h;
}
function f2(n, a, r, i, o, u, f, d, p, v, g) {
  const b = zc.has(n);
  u ||= n.style.opacity === 0 || n.style.visibility === "invisible" || n.style.display === "hidden";
  const h = u && !!n.name;
  u && (n.name || n.range_name) && (n = { ...n, range_name: void 0, also: void 0 }), n.style.text_color !== void 0 && (g = null), f = n.style.text_color ?? f;
  const S = !!n.hover?.text_color && Sh(n), C = n.group ?? (S ? `~g${n.id}` : null);
  S && (g = { group: C, color: n.hover.text_color }), d = { ...d };
  for (const H of ["text_size", "line_height", "whitespace", "text_ellipsis"]) n.style[H] !== void 0 && (d[H] = n.style[H]);
  const E = new Set(n.events ?? []), T = o ? { count: 0, hits: /* @__PURE__ */ new Set(), at: null } : !u && !n.pointer_none && n.style.position === "absolute" ? Nc : null, L = T ? T.count++ : -1;
  o && (Nc = T);
  let N;
  if (n.kind === "image" && !n.markup ? N = a.image(n.src) : N = a.div(), n.kind === "engine" && (N = N.child(i.engine ? i.engine(n.engine, n.key) : a.div())), n.markup && n.kind === "svg" && g && g.color !== f) {
    const { group: H, color: V } = g, j = () => a.div().absolute().top(0).left(0).size_full();
    N = N.child(j().group_hover(H, (G) => G.invisible()).child(i.icon(`~icon-${n.id}`, n.markup, f))).child(j().invisible().group_hover(H, (G) => G.visible()).child(i.icon(`~icon-${n.id}-hover`, n.markup, V)));
  } else n.markup && (N = N.child(i.icon(`~icon-${n.id}`, n.markup, n.kind === "svg" ? f : "")));
  const D = u ? "" : c2(n), Z = s2(n, E, !!T, !!D);
  if (Z && (N = N.id(Z)), h && N.unprobed && (N = N.unprobed()), D && (N = N.tooltip(D, !n.meta.attrs.title && D === n.meta.attrs["data-overflow-title"])), n.measure && (N = N.measure(n.measure)), fl?.has(n.id) && !(n.children ?? []).some((H) => fl.has(H.id)) && (fl = null, N = N.reveal_in(a.scroll)), n.name && N.also_named) for (const H of n.also ?? []) N = N.also_named(H);
  N = Ps(N, { ...n.style, ...v.get(n) });
  const J = d.whitespace !== "nowrap" && !d.text_ellipsis;
  p && J && n.style.flex_shrink !== 0 && n.style.min_w === void 0 && gh(n) && (N = N.min_w(0));
  for (const H of ["hover", "focus", "active"]) n[H] && (N = N[H]((V) => Ps(V, n[H])));
  C && (N = N.group(C));
  for (const { group: H, style: V } of n.group_hover ?? []) {
    const { display: j, ...G } = V;
    Object.keys(G).length && (N = N.group_hover(H, ($) => Ps($, G)));
  }
  if (a.scroll && (n.style.overflow_x === "scroll" || n.style.overflow_y === "scroll")) {
    const H = r.document?.scrollTarget;
    if ((H ? (n.children ?? []).filter(Ge).findIndex((j) => kh(j, H.id)) : -1) >= 0 && (r.scroller ?? n.id) === n.id && (r.document.scrollTarget = null, r.scroller = n.id, fl = new Set(bh(n, H.id).map((j) => j.id))), r.scroller ??= n.id, r.scroller === n.id && r.document) {
      N = N.track_scroll(a.scroll);
      const j = (n.children ?? []).filter(Ge).map((G) => G.id);
      r.document.itemBounds = (G) => j.includes(G) ? a.scroll.item_bounds?.(j.indexOf(G)) ?? null : null;
    }
  }
  const R = n.style.overflow_x === "scroll" || n.style.overflow_y === "scroll";
  n.style.overflow_x === "scroll" && n.meta.attrs["data-edge-fades"] !== void 0 && (N = N.edge_fades());
  const y = o && !n.pointer_none || n.blocks_pointer;
  if ((R && Hi.has(n) || y) && (N = N.on_scroll_wheel((H, V) => V.stop_propagation?.())), R && E.has("scroll") && (N = N.on_scroll_wheel((H, V) => {
    r.dispatch(n.id, "scroll", {}), V.notify();
  })), R || Hi.has(n)) for (const H of n.children ?? []) H.kind !== "text" && Hi.add(H);
  n.kind === "input" && !n.disabled && (N = N.on_mouse_down("left", (H, V) => {
    H.bounds && r.setBounds(n.id, H.bounds), r.focus(n.id), V.notify();
  }));
  const w = n.kind === "input" ? n : n.meta?.tag === "label" ? _h(n) : null;
  w && !w.disabled && /^(checkbox|radio)$/.test(w.input_type) && (N = N.on_click((H, V) => {
    V.stop_propagation?.(), r.toggle(w.id), V.notify();
  }));
  const x = ["click", "double_click", "context_menu", "mouse_down", "mouse_up"].some((H) => E.has(H));
  if (x || b) for (const H of n.children ?? []) H.kind !== "text" && zc.add(H);
  if (x && (N = N.on_mouse_down("left", (H, V) => {
    V.stop_propagation?.(), H.bounds && r.setBounds(n.id, H.bounds);
    const j = { ...Oa(H), button: 0, buttons: 1, detail: H.click_count }, G = Gm(r, n.id, H);
    r.pressed = null, r.dispatch(G, "pointerdown", { ...j, pointerType: "mouse" }), r.dispatch(G, "mousedown", j) && r.pressFocus?.(G), V.notify();
  }), N = N.on_mouse_down("right", (H, V) => {
    V.stop_propagation?.(), H.bounds && r.setBounds(n.id, H.bounds);
    const j = Gm(r, n.id, H);
    r.pressed = null, r.dispatch(j, "contextmenu", { ...Oa(H), button: 2 }), V.notify();
  }), N = N.on_mouse_up("left", (H, V) => {
    V.stop_propagation?.();
    const j = { ...Oa(H), button: 0 };
    r.dispatch(n.id, "pointerup", { ...j, pointerType: "mouse" }), r.dispatch(n.id, "mouseup", j), V.notify();
  }), N = N.on_click((H, V) => {
    r.dispatch(n.id, H.click_count === 2 && E.has("double_click") ? "dblclick" : "click", { detail: H.click_count, button: 0 }), V.notify();
  })), n.blocks_pointer && !x)
    for (const H of ["left", "right"]) N = N.on_mouse_down(H, (V, j) => j.stop_propagation?.());
  else if (b && !x)
    for (const H of ["left", "right"])
      N = N.on_mouse_down(H, (V) => {
        const j = Oa(V);
        (r.pressed?.x !== j.clientX || r.pressed?.y !== j.clientY) && (r.pressed = { id: n.id, x: j.clientX, y: j.clientY });
      });
  if (E.has("mouse_move") && (N = N.on_mouse_move((H) => {
    r.dispatch(n.id, "pointermove", { ...Oa(H), pointerType: "mouse" });
  })), n.track_hover && Ji.has(n.group) && (N = N.on_hover((H, V) => {
    r.hover(n.id, H), V.notify();
  })), T && (N = N.on_mouse_down_out((H, V) => {
    const j = Oa(H), G = `${j.clientX},${j.clientY}`;
    if (T.at !== G && (T.at = G, T.hits = /* @__PURE__ */ new Set()), T.hits.add(L), T.hits.size < T.count) return;
    T.at = null;
    const $ = r.targetAt?.(j.clientX, j.clientY), Q = $ ? r.dispatchOutside : r.dispatch;
    Q($ ?? r.document.body.id, "pointerdown", { ...j, pointerType: "mouse" }), Q($ ?? r.document.body.id, "mousedown", j), V.notify();
  })), n.kind === "input" && !/^(checkbox|radio|range|color|file|select)$/.test(n.input_type)) {
    const H = n.value ? String(n.value) : String(n.placeholder ?? "");
    let V = a.div().whitespace_nowrap().overflow_x_hidden();
    const j = Ra(d);
    j && (V = V.h(j)), !n.value && f && (V = V.text_color(p2(f)));
    const G = n.input_type === "password" && n.value ? "•".repeat([...H].length) : H;
    if (n.caret) {
      const $ = a.div().w(1).flex_none().bg(f ?? "#ffffff").loop("opacity", { from: 1, to: 0, period: 800, easing: "linear" });
      V = V.flex().flex_row(), V = n.value ? V.child(G).child($) : H ? V.child($.mr(-1)).child(H) : V.child($.h(j ?? Math.round((d.text_size ?? 13) * 1.2))), N = N.child(V);
    } else H && (N = N.child(V.child(G)));
    n.field_w && (N = N.child(a.div().w(n.field_w).h(0))), n.input_type !== "textarea" && (N = N.flex().flex_col().justify_center());
  }
  const k = d.whitespace === "nowrap" ? Ra(d) : null, z = n.style.display === "flex" && !String(n.style.flex_direction ?? "row").startsWith("col");
  let O = !n.range_name;
  const q = n.style.display === "flex" && String(n.style.flex_direction ?? "row").startsWith("col") && (n.style.h === void 0 || n.style.h === "auto") && typeof n.style.max_h == "number";
  for (const H of (n.children ?? []).filter(Ge)) {
    const V = H.style?.flex_basis;
    q && H.style.flex_grow > 0 && (V === 0 || typeof V == "string" && V.endsWith("%")) && v.set(H, { ...v.get(H), flex_basis: "auto" });
    let j = Tc(H, a, r, i, !1, u, f, d, z && H.style?.position !== "absolute", v, g);
    const G = !O && (H.kind === "text" || !H.meta), $ = H.kind === "text" ? v.get(H)?.h ?? k : null, Q = H.kind === "text" ? v.get(H)?.w : void 0;
    if (G || $ || Q !== void 0) {
      let W = a.div();
      G && (W = W.id(n.range_name)), G && !z && n.style.display === "flex" && (W = W[`self_${m2[d.text_align] ?? "start"}`]().max_w("100%")), $ && (W = W.h($)), Q !== void 0 && (W = W.w(Q).flex_none().whitespace_nowrap()), j = W.child(j), O ||= G;
    }
    N = N.child(j);
  }
  return N;
}
const m2 = { center: "center", right: "end", end: "end" };
function p2(n) {
  const a = String(n);
  if (!/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(a)) return n;
  const r = a.length === 9 ? Number.parseInt(a.slice(7), 16) : 255;
  return `${a.slice(0, 7)}${Math.round(r / 2).toString(16).padStart(2, "0")}`;
}
const wh = /^(?:[!-,.-~]+|\S)$/u, _h = (n) => {
  for (const a of n.children ?? []) {
    if (a.kind === "input" && /^(checkbox|radio)$/.test(a.input_type)) return a;
    const r = a.kind === "text" ? null : _h(a);
    if (r) return r;
  }
  return null;
}, kh = (n, a) => n.id === a || (n.children ?? []).some((r) => r.kind !== "text" && kh(r, a)), Sh = (n) => !!n.markup || (n.children ?? []).some((a) => a.kind !== "text" && Sh(a));
function Ra(n) {
  const a = n.line_height;
  return typeof a == "string" && a.endsWith("px") ? Number.parseFloat(a) : typeof a == "number" && typeof n.text_size == "number" ? a * n.text_size : null;
}
function N2(n, a, r, i, o = 0, u = !1) {
  const f = [n.root, ...n.overlays];
  Ji = /* @__PURE__ */ new Set(), Nc = null;
  for (const h of f) vh(h, Ji);
  const d = o > 0 ? w2(f, o) : /* @__PURE__ */ new Map();
  o > 0 && i.measure && h2(f, o, i.measure, d), y2(f, d), v2(f, d), i.measure && b2(f, i.measure, d);
  const p = a.reuse && a.renderGeneration ? r.retained ??= { built: /* @__PURE__ */ new Map(), overrides: /* @__PURE__ */ new Map(), generation: -1 } : null, v = new Map(d);
  p && n.root && (bn = { from: p.built, generation: p.generation, clean: /* @__PURE__ */ new Set(), next: /* @__PURE__ */ new Map() }, xh(n.root, d, p.overrides, bn.clean));
  let g;
  try {
    g = a.div().relative().size_full().child(Tc(n.root, a, r, i, !1, !1, null, {}, !1, d)), p && Object.assign(p, { built: bn?.next ?? /* @__PURE__ */ new Map(), overrides: v, generation: a.renderGeneration() ?? -1 });
  } finally {
    bn = null, fl = null;
  }
  let b = u && n.overlays.length ? a.div().relative().size_full().window_layer() : g;
  for (const h of n.overlays) b = b.child(Tc(h, a, r, i, !0, !1, null, {}, !1, d));
  return b === g ? g : g.child(b);
}
function h2(n, a, r, i) {
  (Ti.scale !== a || Ti.measure !== r) && (Ti = { scale: a, measure: r, widths: /* @__PURE__ */ new WeakMap(), fonts: /* @__PURE__ */ new WeakMap(), keys: /* @__PURE__ */ new WeakMap(), visits: /* @__PURE__ */ new WeakMap() });
  const { widths: o, fonts: u, keys: f, visits: d } = Ti, p = [], v = (N, D) => i.set(N, { ...i.get(N), ...D }), g = (N, D) => {
    p.push(N, D), v(N, D);
  }, b = ["text_size", "font_weight", "font_family", "italic", "whitespace", "text_ellipsis"];
  function h(N, D, Z) {
    if (N.kind === "text") {
      if (!(D.whitespace === "nowrap" || wh.test(N.text)) || D.text_ellipsis || Z || typeof D.text_size != "number") return NaN;
      const O = r(N.text, { size: D.text_size, weight: D.font_weight ?? 400, family: D.font_family ?? ".SystemUIFont", italic: !!D.italic });
      return Number.isFinite(O) ? O : NaN;
    }
    if (!Ge(N) || N.kind === "input" || N.kind === "engine" || N.markup) return S(N);
    const J = `${D.text_size}|${D.font_weight}|${D.font_family}|${D.italic}|${D.whitespace}|${D.text_ellipsis}|${+Z}`;
    if (f.get(N) === J && o.has(N)) return o.get(N);
    f.set(N, J);
    const R = { ...D };
    for (const z of b) N.style[z] !== void 0 && (R[z] = N.style[z]);
    R.text_ellipsis = !!N.style.text_ellipsis, u.set(N, R);
    const y = N.style, w = (N.children ?? []).filter(an), x = w.map((z) => h(z, R, Z || !!N.tabular));
    let k = S(N);
    if (!Number.isFinite(k) && y.w === void 0) {
      const z = w.map((q, H) => x[H] + (q.kind === "text" ? 0 : ct(q.style.ml) + ct(q.style.mr)));
      let O;
      w.length ? Je(N) ? O = w.some((q) => q.kind !== "text" && q.style.flex_grow > 0) || y.flex_wrap === "wrap" ? NaN : z.reduce((q, H) => q + H, 0) + ct(y.gap_x) * (w.length - 1) : O = Math.max(...z) : O = 0, k = O + ct(y.pl) + ct(y.pr) + ct(y.border_l) + ct(y.border_r), typeof y.min_w == "number" && (k = Math.max(k, y.min_w)), typeof y.max_w == "number" && (k = Math.min(k, y.max_w));
    }
    return o.set(N, k), k;
  }
  const S = (N) => typeof N.style?.w == "number" ? N.style.w : NaN, C = () => ({ exact: 0, laid: 0 }), E = (N, D) => {
    if (!Number.isFinite(D))
      return Object.assign(N, C()), NaN;
    N.exact += D;
    const Z = Math.round(N.exact * a + 1e-9) / a, J = Z - N.laid;
    return N.laid = Z, J;
  }, T = (N) => Je(N) && N.style.flex_wrap !== "wrap" && (N.style.justify ?? "start") === "start";
  function L(N) {
    if (!N || N.kind === "text" || !Ge(N)) return;
    const D = f.get(N), Z = d.get(N);
    if (Z && D !== void 0 && Z.key === D) {
      for (let y = 0; y < Z.log.length; y += 2)
        p.push(Z.log[y], Z.log[y + 1]), v(Z.log[y], Z.log[y + 1]);
      return;
    }
    const J = p.length, R = (N.children ?? []).filter(an);
    if (T(N) && R.length > 1) {
      const y = ct(N.style.gap_x), w = C(), x = !(y && R.some((k) => k.kind === "text" || !Number.isFinite(ct(k.style.ml))));
      g(N, { border_l: E(w, ct(N.style.border_l)), pl: E(w, ct(N.style.pl)) }), x && y && g(N, { gap_x: 0 }), R.forEach((k, z) => {
        const O = (z && x ? y : 0) + (k.kind === "text" ? 0 : ct(k.style.ml));
        if (k.kind === "text")
          O && Object.assign(w, C());
        else {
          const j = E(w, O);
          Number.isFinite(j) && g(k, { ml: j });
        }
        const q = k.kind === "text" ? u.get(N) ?? {} : null, H = k.kind === "text" ? h(k, q, !!N.tabular) : o.get(k);
        if ((k.kind === "text" || !(k.style.flex_grow > 0)) && Number.isFinite(H)) {
          const j = { w: E(w, H) };
          k.kind !== "text" && typeof k.style.w != "number" && k.style.min_w === void 0 && (j.whitespace = "nowrap", j.flex_shrink = 0), g(k, j);
        } else Object.assign(w, C());
        if (k.kind !== "text") {
          const j = E(w, ct(k.style.mr));
          Number.isFinite(j) && g(k, { mr: j });
        }
      });
    }
    for (const y of N.children ?? []) y.kind !== "text" && L(y);
    D !== void 0 && d.set(N, { key: D, log: p.slice(J) });
  }
  for (const N of n)
    N && (h(N, {}, !1), L(N));
}
let Ti = { scale: 0, measure: null };
const g2 = /(?<= +)(?=[^ ])|(?<=[\p{L}\p{N}]-)(?=[\p{L}\p{N}])/u;
function b2(n, a, r) {
  const i = ["text_size", "font_weight", "font_family", "italic", "line_height"], o = (g) => typeof g == "number" ? g : 0, u = (g, b) => b && Wi(b) && !Je(b) && g.style.position !== "absolute" && !["start", "center", "end"].includes(g.style.self) && !["start", "center", "end"].includes(b.style.items);
  Ci.measure !== a && (Ci = { measure: a, walks: /* @__PURE__ */ new WeakMap() });
  const f = [], d = (g, b) => {
    f.push(g, b), r.set(g, { ...r.get(g), ...b });
  }, p = (g, b, h, S) => {
    if (!g || g.kind === "text" || !Ge(g)) return;
    const C = `${h}|${+u(g, b)}|${S.text_size}|${S.font_weight}|${S.font_family}|${S.italic}|${S.line_height}`, E = Ci.walks.get(g);
    if (E?.key === C) {
      for (let L = 0; L < E.log.length; L += 2) d(E.log[L], E.log[L + 1]);
      return;
    }
    const T = f.length;
    v(g, b, h, S), Ci.walks.set(g, { key: C, log: f.slice(T) });
  }, v = (g, b, h, S) => {
    const C = g.style;
    let E = typeof C.w == "number" ? C.w : C.w === "100%" ? h : u(g, b) ? h - o(C.ml) - o(C.mr) : NaN;
    typeof C.max_w == "number" && (E = Math.min(E, C.max_w));
    const T = E - o(C.pl) - o(C.pr) - o(C.border_l) - o(C.border_r), L = { ...S };
    for (const D of i) C[D] !== void 0 && (L[D] = C[D]);
    const N = g.children ?? [];
    if (g.break_anywhere && Number.isFinite(T) && T > 0 && typeof L.text_size == "number" && N.length && N.every((D) => D.kind === "text")) {
      const D = { size: L.text_size, weight: L.font_weight ?? 400, family: L.font_family ?? ".SystemUIFont", italic: !!L.italic }, Z = (y) => a(y.trimEnd(), D) <= T + 0.01;
      let J = 0;
      for (const y of N) {
        const w = [];
        for (const k of y.text.split(`
`)) {
          let z = "";
          for (const O of k.split(g2)) {
            if (Z(z + O)) {
              z += O;
              continue;
            }
            z && w.push(z.trimEnd()), z = "";
            for (const q of O)
              z && !Z(z + q) && (w.push(z), z = ""), z += q;
          }
          w.push(z.trimEnd());
        }
        const x = w.join(`
`);
        w.every((k) => !k || Z(k)) ? x !== y.text && d(y, { text: x }) : J = NaN, J += w.length;
      }
      const R = Ra(L);
      Number.isFinite(J) && R && C.h === void 0 && N.length === 1 && d(g, { h: J * R + o(C.pt) + o(C.pb) + o(C.border_t) + o(C.border_b) });
    }
    for (const D of N) p(D, g, Je(g) ? NaN : T, L);
  };
  for (const g of n) p(g, null, NaN, {});
}
let Ci = { measure: null };
function v2(n, a) {
  const r = (i, o) => {
    if (!i || i.kind === "text" || !Ge(i)) return;
    const u = i.style, f = u.position === "absolute" ? u.w === void 0 && (u.left === void 0 || u.right === void 0) : o && typeof u.w != "number";
    if (f && Je(i))
      for (const d of i.children ?? []) {
        const p = d.kind === "text" ? void 0 : d.style.flex_basis;
        d.kind !== "text" && d.style.flex_grow > 0 && (p === 0 || typeof p == "string" && p.endsWith("%")) && a.set(d, { ...a.get(d), flex_basis: "auto" });
      }
    for (const d of i.children ?? []) r(d, f);
  };
  for (const i of n) r(i, !1);
}
function y2(n, a) {
  const r = a.heights ?? /* @__PURE__ */ new Map(), i = (p) => r.get(p), o = (p) => {
    const v = i(p);
    if (Number.isFinite(v)) return v;
    if (p.kind === "text" || !Ge(p)) return 0;
    const g = p.style, b = typeof g.min_h == "number" ? g.min_h : 0, h = (p.children ?? []).filter(an), S = h.map((T) => o(T) + (T.kind === "text" ? 0 : Math.max(0, ct(T.style.mt) || 0) + Math.max(0, ct(T.style.mb) || 0))), C = h.length ? Je(p) ? Math.max(...S) : S.reduce((T, L) => T + L, 0) + (g.display === "flex" ? (ct(g.gap_y) || 0) * (h.length - 1) : 0) : 0, E = [g.pt, g.pb, g.border_t, g.border_b].reduce((T, L) => T + (ct(L) || 0), 0);
    return Math.max(b, C + E);
  }, u = (p) => !(p.children ?? []).filter(an).length || Je(p) ? NaN : o({ ...p, style: { ...p.style, h: void 0, max_h: void 0, min_h: void 0 } }), f = (p, v) => {
    const g = p.style;
    if (typeof g.h == "number") return g.h;
    if (typeof g.max_h == "number") return g.max_h;
    if (!v || !Wi(v) || Je(v)) return NaN;
    const b = v.style, h = typeof b.h == "number" ? b.h : typeof b.max_h == "number" ? b.max_h : NaN, S = (v.children ?? []).filter(an);
    let C = 0;
    for (const T of S) {
      if (T === p) continue;
      const L = i(T);
      if (!Number.isFinite(L)) return NaN;
      C += L + (T.kind === "text" ? 0 : ct(T.style.mt) + ct(T.style.mb));
    }
    const E = b.display === "flex" ? ct(b.gap_y) * Math.max(0, S.length - 1) : 0;
    return h - ct(b.pt) - ct(b.pb) - ct(b.border_t) - ct(b.border_b) - C - E - ct(g.mt) - ct(g.mb);
  }, d = (p, v) => {
    if (!(!p || p.kind === "text" || !Ge(p))) {
      if (p.scrollbar > 0 && p.style.overflow_y === "scroll") {
        const g = u(p), b = f(p, v);
        Number.isFinite(g) && Number.isFinite(b) && g > b + 0.01 && a.set(p, { ...a.get(p), pr: ct(p.style.pr) + p.scrollbar });
      }
      for (const g of p.children ?? []) d(g, p);
    }
  };
  for (const p of n) d(p, null);
}
const x2 = ["text_size", "line_height", "whitespace", "text_ellipsis"], ct = (n) => n == null ? 0 : typeof n == "number" ? n : NaN, Wi = (n) => n.style.display === "flex" ? n.style.flex_direction === "col" : !0, Je = (n) => n.style.display === "flex" && (n.style.flex_direction ?? "row") === "row", an = (n) => n.kind === "text" || Ge(n) && n.style.position !== "absolute";
function w2(n, a) {
  tc.scale !== a && (tc = Eh(a));
  const { heights: r, texts: i, textKeys: o, visits: u, places: f } = tc, d = /* @__PURE__ */ new Map(), p = [], v = (R, y) => {
    const w = d.get(R);
    d.set(R, w ? { ...w, ...y } : y);
  }, g = (R, y) => {
    let w = null;
    for (const x in y)
      Number.isFinite(y[x]) && ((w ??= {})[x] = y[x]);
    w && (p.push(R, w), v(R, w));
  }, b = (R) => {
    for (let y = 0; y < R.length; y += 2)
      p.push(R[y], R[y + 1]), v(R[y], R[y + 1]);
  };
  function h(R, y) {
    if (R.kind === "text") return y.whitespace === "nowrap" || wh.test(R.text) ? Ra(y) ?? NaN : NaN;
    const w = `${y.text_size}|${y.line_height}|${y.whitespace}|${y.text_ellipsis}`;
    if (o.get(R) === w && r.has(R)) return r.get(R);
    let x = y;
    for (const H of x2) R.style[H] !== void 0 && R.style[H] !== x[H] && (x === y && (x = { ...y }), x[H] = R.style[H]);
    o.set(R, w), i.set(R, x);
    const k = R.style, z = (R.children ?? []).filter(an), O = z.map((H) => h(H, x));
    let q;
    if (k.h !== void 0 && k.h !== "auto") q = ct(k.h);
    else if (R.kind === "engine") q = NaN;
    else if (R.kind === "input")
      q = (R.input_type === "textarea" || R.input_type === "select" ? NaN : Ra(x) ?? NaN) + ct(k.pt) + ct(k.pb) + ct(k.border_t) + ct(k.border_b), k.min_h !== void 0 && (q = Math.max(q, ct(k.min_h)));
    else {
      const H = z.map((j, G) => (j.kind === "text" ? 0 : ct(j.style.mt) + ct(j.style.mb)) + O[G]);
      let V;
      if (Je(R)) V = k.flex_wrap === "wrap" ? NaN : k.items === "baseline" ? C(z, O, x) : Math.max(0, ...H);
      else if (Wi(R)) {
        const j = z.some(($) => $.kind !== "text" && ($.style.flex_grow > 0 || $.style.flex_basis !== void 0)), G = k.display !== "flex" && z.some(($) => $.kind !== "text" && (ct($.style.mt) || ct($.style.mb)));
        V = j || G ? NaN : H.reduce(($, Q) => $ + Q, 0) + (k.display === "flex" ? ct(k.gap_y) * Math.max(0, z.length - 1) : 0);
      } else V = NaN;
      q = V + ct(k.pt) + ct(k.pb) + ct(k.border_t) + ct(k.border_b), k.min_h !== void 0 && (q = Math.max(q, ct(k.min_h))), k.max_h !== void 0 && (q = Math.min(q, ct(k.max_h)));
    }
    return r.set(R, q), q;
  }
  const S = (R) => (Ra(R) - (Ki + pp) * R.text_size) / 2 + Ki * R.text_size;
  function C(R, y, w) {
    let x = 0, k = 0;
    for (const [z, O] of R.entries()) {
      const q = O.kind === "text" ? w : i.get(O);
      if (!(O.kind === "text" || (O.children ?? []).filter(an).every((G) => G.kind === "text")) || !Number.isFinite(y[z]) || typeof q.text_size != "number") return NaN;
      const V = O.kind === "text" ? {} : O.style, j = ct(V.mt) + ct(V.border_t) + ct(V.pt) + S(q);
      x = Math.max(x, j), k = Math.max(k, ct(V.mt) + y[z] + ct(V.mb) - j);
    }
    return x + k;
  }
  const E = () => ({ exact: 0, laid: 0 }), T = (R, y) => {
    if (!Number.isFinite(y))
      return Object.assign(R, E()), NaN;
    R.exact += y;
    const w = Math.round(R.exact * a + 1e-9) / a, x = w - R.laid;
    return R.laid = w, x;
  };
  function L(R) {
    if (R.kind === "text" || !Ge(R)) return;
    const y = o.get(R), w = u.get(R);
    if (w && y !== void 0 && w.key === y) return b(w.log);
    const x = p.length;
    for (const k of (R.children ?? []).filter((z) => z.kind !== "text" && Ge(z) && z.style.position === "absolute")) L(k);
    if (Wi(R) && !Je(R)) {
      const k = E();
      g(R, { border_t: T(k, ct(R.style.border_t)), pt: T(k, ct(R.style.pt)) }), N(R, k);
    } else for (const k of (R.children ?? []).filter(an)) k.kind !== "text" && L(k);
    y !== void 0 && u.set(R, { key: y, log: p.slice(x) });
  }
  function N(R, y) {
    const w = (R.children ?? []).filter(an), x = R.style.display === "flex" ? ct(R.style.gap_y) : 0;
    if (x && w.some((k) => k.kind === "text")) {
      for (const k of w) k.kind !== "text" && L(k);
      return !1;
    }
    return x && g(R, { gap_y: 0 }), w.forEach((k, z) => {
      if (k.kind === "text") {
        const O = h(k, i.get(R) ?? {});
        Number.isFinite(O) ? g(k, { h: T(y, O) }) : Object.assign(y, E());
        return;
      }
      if (g(k, { mt: T(y, (z ? x : 0) + ct(k.style.mt)) }), Number.isFinite(r.get(k))) Z(k, y);
      else if (D(k)) {
        const O = k.style;
        g(k, { border_t: T(y, ct(O.border_t)), pt: T(y, ct(O.pt)) }), g(k, { pb: T(y, ct(O.pb)), border_b: T(y, ct(O.border_b)) });
      } else
        L(k), Object.assign(y, E());
      g(k, { mb: T(y, ct(k.style.mb)) });
    }), !0;
  }
  function D(R) {
    const y = R.style, w = (R.children ?? []).filter(an), x = Ra(i.get(R) ?? {});
    return R.kind === "div" && !Je(R) && w.length > 0 && w.every((k) => k.kind === "text") && Number.isInteger(x) && [y.h, y.min_h, y.max_h].every((k) => k === void 0 || k === "auto");
  }
  function Z(R, y) {
    const w = `${o.get(R)}|${Math.round((y.exact - y.laid) * 1e6)}`, x = f.get(R);
    if (x && x.key === w) {
      b(x.log), y.exact += x.exact, y.laid += x.laid;
      return;
    }
    const k = p.length, [z, O] = [y.exact, y.laid];
    J(R, y), f.set(R, { key: w, log: p.slice(k), exact: y.exact - z, laid: y.laid - O });
  }
  function J(R, y) {
    const w = R.style;
    for (const q of (R.children ?? []).filter((H) => H.kind !== "text" && Ge(H) && H.style.position === "absolute")) L(q);
    const x = y.laid, k = y.exact;
    g(R, { border_t: T(y, ct(w.border_t)), pt: T(y, ct(w.pt)) });
    const z = w.h !== void 0 && w.h !== "auto", O = r.get(R) - ct(w.pt) - ct(w.pb) - ct(w.border_t) - ct(w.border_b);
    if (R.kind === "input")
      z || T(y, O);
    else if (Je(R) || z && (w.justify ?? "start") !== "start") {
      for (const q of (R.children ?? []).filter(an)) q.kind !== "text" && L(q);
      z || T(y, O);
    } else !N(R, y) && !z && T(y, O);
    if (z) {
      y.exact = k + r.get(R), y.laid = Math.round(y.exact * a + 1e-9) / a, g(R, { h: y.laid - x });
      return;
    }
    g(R, { pb: T(y, ct(w.pb)), border_b: T(y, ct(w.border_b)) }), g(R, { h: y.laid - x });
  }
  for (const R of n)
    h(R, {}), L(R);
  return Object.defineProperty(d, "heights", { value: r }), d;
}
const Eh = (n) => ({ scale: n, heights: /* @__PURE__ */ new WeakMap(), texts: /* @__PURE__ */ new WeakMap(), textKeys: /* @__PURE__ */ new WeakMap(), visits: /* @__PURE__ */ new WeakMap(), places: /* @__PURE__ */ new WeakMap() });
let tc = Eh(0);
const T2 = { sidebar: [{ name: "sidebar-root", selector: "aside.sidebar" }, { name: "sidebar-content", selector: "aside.sidebar > div:first-child" }, { name: "host-switcher", selector: '[data-testid="host-switcher"]' }, { name: "host-chip", selector: '[data-testid="host-switcher"] > div' }, { name: "host-badge", selector: ".sidebar__env-badge" }, { name: "host-name", selector: ".sidebar__env-host" }, { name: "host-meta", selector: '[data-testid="host-switcher"] > div > div:first-child > span:nth-child(3)' }, { name: "host-line", selector: ".sidebar__env-cwd" }, { name: "host-caret", selector: '[data-testid="host-switcher"] > span[aria-hidden="true"]' }, { name: "new-session-button", selector: 'button[data-testid^="new-session-"]', key: { self: !0, attr: "data-testid", strip: "new-session-" } }, { name: "new-session-icon", selector: 'button[data-testid^="new-session-"] > svg' }, { name: "new-session-label", selector: 'button[data-testid^="new-session-"]', textRange: !0 }, { name: "new-session-shortcut", selector: 'button[data-testid^="new-session-"] > span' }, { name: "overview", selector: '[data-testid="workspace-overview"]' }, { name: "overview-header", selector: '[data-testid="workspace-overview"] > div:first-child' }, { name: "overview-title", selector: '[data-testid="workspace-overview"] > div:first-child > div:first-child > span:first-child' }, { name: "needs-you-button", selector: '[data-testid="workspace-needs-you"]' }, { name: "organize-button", selector: '[data-testid="workspace-organize"]' }, { name: "organize-icon", selector: '[data-testid="workspace-organize"] > svg' }, { name: "add-project-button", selector: '[data-testid="workspace-add-project"]' }, { name: "add-project-icon", selector: '[data-testid="workspace-add-project"] > svg' }, { name: "add-project-label", selector: '[data-testid="workspace-add-project"]', textRange: !0 }, { name: "project-list", selector: '[data-testid="project-list"]' }, { name: "project", selector: ".workspace-project", key: { self: !0, attr: "data-testid", strip: "workspace-project-" } }, { name: "project-header", selector: ".workspace-project > div:first-child", key: { closest: ".workspace-project", attr: "data-testid", strip: "workspace-project-" } }, { name: "project-toggle", selector: '[data-testid^="project-toggle-"]', key: { self: !0, attr: "data-testid", strip: "project-toggle-" } }, { name: "project-chevron", selector: '[data-testid^="project-toggle-"] > svg:not([data-testid])', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-folder-icon", selector: '[data-testid="project-folder-icon"]', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-name", selector: '[data-testid^="project-toggle-"] strong', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-branch", selector: '[data-testid^="project-toggle-"] > span.whitespace-nowrap', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-dirty-mark", selector: '[data-testid^="project-toggle-"] > span[title="Uncommitted changes"]', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-rollup", selector: '[data-testid^="project-rollup-"]', key: { self: !0, attr: "data-testid", strip: "project-rollup-" } }, { name: "project-rollup-badge", selector: '[data-testid^="project-rollup-"] > span', key: { closest: '[data-testid^="project-rollup-"]', attr: "data-testid", strip: "project-rollup-" } }, { name: "project-menu-button", selector: '[data-testid^="workspace-project-menu-"]', key: { self: !0, attr: "data-testid", strip: "workspace-project-menu-" } }, { name: "project-add-button", selector: ".workspace-project > div:first-child .worktree-menu__btn", key: { closest: ".workspace-project", attr: "data-testid", strip: "workspace-project-" } }, { name: "project-workspaces", selector: ".workspace-project__workspaces", key: { closest: ".workspace-project", attr: "data-testid", strip: "workspace-project-" } }, { name: "workspace", selector: '[data-testid="workspace-tree-root"] [data-testid^="workspace-entry-"]', key: { self: !0, attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-button", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-icon", selector: '[data-testid="workspace-tree-root"] [data-testid="workspace-checkout-icon"]', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-name", selector: '[data-testid="workspace-tree-root"] strong[title="Double-click to rename"]', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-branch", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button > span.items-baseline > span', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-dirty-mark", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button > span[title="Uncommitted changes"]', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-pinned-label", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button > span.shrink-0:not([title])', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "hidden-worktrees-button", selector: '[data-testid^="workspace-hidden-"]', key: { self: !0, attr: "data-testid", strip: "workspace-hidden-" } }, { name: "session-row", selector: 'div[class~="group/row"]', key: { find: 'button[data-testid^="workspace-session-"]:not([data-testid^="workspace-session-close-"])', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-button", selector: 'button[data-testid^="workspace-session-"]:not([data-testid^="workspace-session-close-"])', key: { self: !0, attr: "data-testid", strip: "workspace-session-" } }, { name: "session-mark", selector: ".agent-mark", key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-mark-icon", selector: ".agent-mark > span > *", key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-title", selector: 'button[data-testid^="workspace-session-"] > span.whitespace-nowrap', key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "status-row-title", selector: "button[data-session] span.truncate:not([data-testid])", key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "status-row-detail", selector: '[data-testid="status-row-detail"]', key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-state-badge", selector: '[data-testid^="session-state-"]', key: { self: !0, attr: "data-testid", strip: "session-state-" } }, { name: "session-menu-button", selector: '[data-testid^="session-menu-button-"]', key: { self: !0, attr: "data-testid", strip: "session-menu-button-" } }, { name: "session-fold-button", selector: '[data-testid^="session-fold-"]', key: { self: !0, attr: "data-testid", strip: "session-fold-" } }, { name: "session-elbow", selector: '[data-testid^="session-elbow-"]', key: { self: !0, attr: "data-testid", strip: "session-elbow-" } }, { name: "session-rollup", selector: '[data-testid^="session-rollup-"]', key: { self: !0, attr: "data-testid", strip: "session-rollup-" } }, { name: "chats", selector: '[data-testid="workspace-chats"]' }, { name: "chats-header", selector: '[data-testid="workspace-chats"] > div:first-child' }, { name: "chats-toggle", selector: '[data-testid="workspace-chats-collapse"]' }, { name: "chats-label", selector: '[data-testid="workspace-chats-collapse"]', textRange: !0 }, { name: "chats-chevron", selector: '[data-testid="workspace-chats-collapse"] > svg' }, { name: "chats-menu-button", selector: '[data-testid="workspace-chats-menu"]' }, { name: "chats-new-button", selector: '[data-testid="workspace-chats-new"]' }, { name: "chats-new-icon", selector: '[data-testid="workspace-chats-new"] > svg' }, { name: "status-view", selector: '[data-testid="workspace-status-view"]' }, { name: "status-section", selector: '[data-testid^="status-section-"]:not([data-testid^="status-section-title-"])', key: { self: !0, attr: "data-testid", strip: "status-section-" } }, { name: "status-heading", selector: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', key: { self: !0, attr: "data-testid" } }, { name: "status-heading-dot", selector: '[data-testid^="status-section-title-"] > span:first-child, [data-testid="status-no-sessions-title"] > span:first-child', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-heading-label", selector: '[data-testid^="status-section-title-"] > span:nth-child(2), [data-testid="status-no-sessions-title"] > span:nth-child(2)', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-heading-count", selector: '[data-testid^="status-section-title-"] > span[aria-label], [data-testid="status-no-sessions-title"] > span[aria-label]', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-heading-note", selector: '[data-testid^="status-section-title-"] > span.truncate, [data-testid="status-no-sessions-title"] > span.truncate', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-project", selector: 'div[data-testid^="status-project-"]', key: { self: !0, attr: "data-testid", strip: "status-project-" } }, { name: "status-project-header", selector: 'div[data-testid^="status-project-"] > div:first-child', key: { closest: 'div[data-testid^="status-project-"]', attr: "data-testid", strip: "status-project-" } }, { name: "status-project-icon", selector: 'div[data-testid^="status-project-"] > div:first-child > svg', key: { closest: 'div[data-testid^="status-project-"]', attr: "data-testid", strip: "status-project-" } }, { name: "status-project-title", selector: '[data-testid="status-project-title"]', key: { closest: 'div[data-testid^="status-project-"]', attr: "data-testid", strip: "status-project-" } }, { name: "status-empty-project", selector: '[data-testid^="status-empty-project-"]', key: { self: !0, attr: "data-testid", strip: "status-empty-project-" } }, { name: "status-empty-project-icon", selector: '[data-testid^="status-empty-project-"] > button:first-child > svg', key: { closest: '[data-testid^="status-empty-project-"]', attr: "data-testid", strip: "status-empty-project-" } }, { name: "status-empty-project-title", selector: '[data-testid^="status-empty-project-"] > button > span.whitespace-nowrap', key: { closest: '[data-testid^="status-empty-project-"]', attr: "data-testid", strip: "status-empty-project-" } }, { name: "settings-bar", selector: "aside.sidebar > div:last-child" }, { name: "settings-gear", selector: '[data-testid="settings-gear"]' }, { name: "settings-gear-icon", selector: '[data-testid="settings-gear"] > svg' }], tabs: [{ name: "tab-strip", selector: '[data-testid="tab-bar"]' }, { name: "tab-slot", selector: "[data-tab-entry]", key: { self: !0, attr: "data-tab-entry" } }, { name: "tab-separator", selector: '[data-testid="tab-separator"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab", selector: "button.tab-bar__tab", key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-icon", selector: 'button.tab-bar__tab > span[aria-hidden="true"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-icon-glyph", selector: 'button.tab-bar__tab > span[aria-hidden="true"] > *', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-label", selector: "button.tab-bar__tab span.truncate", key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-dirty", selector: 'button.tab-bar__tab span[aria-label="unsaved changes"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-stack-count", selector: '[data-testid^="tab-stack-count-"]', key: { self: !0, attr: "data-testid", strip: "tab-stack-count-" } }, { name: "tab-close", selector: '[data-tab-entry] > button[aria-label^="Close"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-close-glyph", selector: '[data-tab-entry] > button[aria-label^="Close"] > svg', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-new", selector: '[data-testid="tab-new"]' }, { name: "tab-new-glyph", selector: '[data-testid="tab-new"] > svg' }], status: [{ name: "status-bar", selector: "footer.status-bar" }, { name: "status-location", selector: ".status-bar__location" }, { name: "status-dot", selector: ".status-bar__location > span:first-child" }, { name: "status-host", selector: '[data-testid="status-host"]' }, { name: "status-cwd", selector: ".status-item--cwd" }, { name: "status-branch", selector: ".status-bar__branch" }, { name: "status-branch-icon", selector: ".status-bar__branch > svg" }, { name: "status-branch-name", selector: ".status-bar__branch > span" }, { name: "status-details", selector: ".status-bar__details" }, { name: "zoom-indicator", selector: '[data-testid="zoom-indicator"]' }, { name: "status-detail", selector: ".status-bar__details > span" }, { name: "status-usage", selector: ".status-bar__usage" }, { name: "usage-summary", selector: '[data-testid="usage-summary"]' }, { name: "usage-unavailable", selector: '[data-testid="usage-summary"] > span:only-child' }, { name: "usage-account", selector: '[data-testid="usage-summary"] > span.flex' }, { name: "usage-account-name", selector: '[data-testid="usage-summary"] > span.flex > span:first-child' }, { name: "usage-window", selector: '[data-testid="usage-summary"] > span.flex > span:not(:first-child)' }, { name: "status-connection", selector: '[data-testid="status-connection"]' }, { name: "status-connection-glyph", selector: '[data-testid="status-connection"] > svg' }], navigator: [{ name: "navigator-scrim", selector: "body > div.fixed.inset-0" }, { name: "navigator-panel", selector: '[data-testid="navigator"]' }, { name: "navigator-input", selector: '[data-testid="navigator-input"]' }, { name: "navigator-chips", selector: '[data-testid="navigator"] > div:nth-child(2)' }, { name: "navigator-chip", selector: '[data-testid^="navigator-filter-"]', key: { self: !0, attr: "data-testid", strip: "navigator-filter-" } }, { name: "navigator-list", selector: '[data-testid="navigator"] > div:nth-child(3)' }, { name: "navigator-notice", selector: '[data-testid="navigator"] > div:nth-child(3) > p[role]' }, { name: "navigator-empty", selector: '[data-testid="navigator"] div.text-center' }, { name: "navigator-command", selector: '[data-testid^="navigator-command-"]', key: { self: !0, attr: "data-testid", strip: "navigator-command-" } }, { name: "navigator-command-title", selector: '[data-testid^="navigator-command-"] > span:first-child', key: { closest: '[data-testid^="navigator-command-"]', attr: "data-testid", strip: "navigator-command-" } }, { name: "navigator-command-detail", selector: '[data-testid^="navigator-command-"] > span:last-child', key: { closest: '[data-testid^="navigator-command-"]', attr: "data-testid", strip: "navigator-command-" } }, { name: "navigator-row", selector: '[data-testid^="navigator-row-"]', key: { self: !0, attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-row-dot", selector: '[data-testid^="navigator-row-"] > :first-child', key: { closest: '[data-testid^="navigator-row-"]', attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-row-title", selector: '[data-testid^="navigator-row-"] > span:nth-child(2)', key: { closest: '[data-testid^="navigator-row-"]', attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-row-detail", selector: '[data-testid^="navigator-row-"] > span:last-child', key: { closest: '[data-testid^="navigator-row-"]', attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-note", selector: '[data-testid="navigator"] > p:last-child' }], "pane-menu": [{ name: "pane-menu", selector: '[data-testid="pane-context-menu"]' }, { name: "pane-menu-item", selector: '[data-testid="pane-context-menu"] > button', key: { self: !0, attr: "data-testid", strip: "pane-menu-" } }, { name: "pane-menu-divider", selector: '[data-testid="pane-context-menu"] > div.h-px' }, { name: "pane-menu-rename-row", selector: '[data-testid="pane-context-menu"] > div.flex' }, { name: "pane-menu-rename-input", selector: '[data-testid="pane-menu-rename-input"]' }, { name: "pane-menu-rename-confirm", selector: '[data-testid="pane-menu-rename-confirm"]' }], confirm: [{ name: "confirm-scrim", selector: "body > div.fixed.inset-0" }, { name: "confirm-panel", selector: '[data-testid="confirm-dialog"]' }, { name: "confirm-message", selector: ".confirm-dialog__message" }, { name: "confirm-extra", selector: '[data-testid="confirm-dialog"] > :not(.confirm-dialog__message):not(div.flex)' }, { name: "confirm-buttons", selector: '[data-testid="confirm-dialog"] > div.flex' }, { name: "close-guard-stop-sub-sessions", selector: '[data-testid="close-guard-stop-sub-sessions"]' }, { name: "confirm-cancel", selector: '[data-testid="confirm-cancel"]' }, { name: "confirm-accept", selector: '[data-testid="confirm-accept"]' }], dialog: [{ name: "dialog-scrim", selector: "body > div.fixed.inset-0" }, { name: "dialog-panel", selector: '[data-testid="file-name-dialog"]' }, { name: "dialog-title", selector: '[data-testid="file-name-dialog"] > h2' }, { name: "dialog-input", selector: '[data-testid="file-name-input"]' }, { name: "dialog-hint", selector: '[data-testid="file-name-dialog"] > p:not([role])' }, { name: "dialog-error", selector: '[data-testid="file-name-dialog"] > p[role="alert"]' }, { name: "dialog-buttons", selector: '[data-testid="file-name-dialog"] > div.flex' }, { name: "dialog-cancel", selector: '[data-testid="file-name-dialog"] > div.flex > button:first-child' }, { name: "dialog-confirm", selector: '[data-testid="file-name-confirm"]' }], toast: [{ name: "toast-stack", selector: '[data-testid="toast"]' }, { name: "toast-card", selector: '[data-testid="toast"] .animate-toast-in' }, { name: "toast-open", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"])' }, { name: "toast-mark", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"]) > :first-child' }, { name: "toast-heading", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"]) > span.min-w-0 > span:first-child' }, { name: "toast-detail", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"]) > span.min-w-0 > span:nth-child(2)' }, { name: "toast-dismiss", selector: '[data-testid^="toast-dismiss-"]' }, { name: "toast-dismiss-glyph", selector: '[data-testid^="toast-dismiss-"] > svg' }], "pane-header": [{ name: "pane-header", selector: '[data-testid^="pane-header-"]', key: { self: !0, attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-icon", selector: '[data-testid^="pane-header-"] > span.shrink-0:not([data-testid])', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-icon-glyph", selector: '[data-testid^="pane-header-"] > span.shrink-0:not([data-testid]) > *', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-name", selector: '[data-testid^="pane-header-"] > span.truncate', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-state", selector: '[data-testid^="pane-header-"] > span.flex[title]', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-state-dot", selector: '[data-testid^="pane-header-"] > span.flex[title] > span.rounded-full', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-state-word", selector: '[data-testid^="pane-header-"] > span.flex[title] > span.truncate', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-controls", selector: '[data-testid^="tile-controls-"]', key: { self: !0, attr: "data-testid", strip: "tile-controls-" } }, { name: "pane-expand", selector: '[data-testid^="tile-expand-"]', key: { self: !0, attr: "data-testid", strip: "tile-expand-" } }, { name: "pane-expand-glyph", selector: '[data-testid^="tile-expand-"] > svg', key: { closest: '[data-testid^="tile-expand-"]', attr: "data-testid", strip: "tile-expand-" } }, { name: "pane-close", selector: '[data-testid^="tile-close-"]', key: { self: !0, attr: "data-testid", strip: "tile-close-" } }, { name: "pane-close-glyph", selector: '[data-testid^="tile-close-"] > svg', key: { closest: '[data-testid^="tile-close-"]', attr: "data-testid", strip: "tile-close-" } }, { name: "pane-corner", selector: "div.pointer-events-auto.absolute" }], "new-session": [{ name: "launcher", selector: ".new-session-popover" }, { name: "launcher-filter", selector: '[data-testid="new-tab-filter"]' }, { name: "launcher-list", selector: "#new-tab-launcher-list" }, { name: "launcher-option", selector: '[role="option"]', key: { self: !0, attr: "data-testid" } }, { name: "launcher-option-icon", selector: '[role="option"] > :first-child:not(span.flex-1):not(kbd)', key: { closest: '[role="option"]', attr: "data-testid" } }, { name: "launcher-option-label", selector: '[role="option"] > span.flex-1', key: { closest: '[role="option"]', attr: "data-testid" } }, { name: "launcher-option-key", selector: '[role="option"] > kbd', key: { closest: '[role="option"]', attr: "data-testid" } }, { name: "launcher-note", selector: ".new-session-popover p[role]" }, { name: "agent-select", selector: '[data-testid="new-session-popover-agent"]' }, { name: "agent-manage", selector: ".new-session-popover > div:first-child > button:not([data-testid])" }, { name: "project-option", selector: '[data-testid^="project-option-"]', key: { self: !0, attr: "data-testid", strip: "project-option-" } }, { name: "project-option-name", selector: '[data-testid^="project-option-"]', key: { closest: '[data-testid^="project-option-"]', attr: "data-testid", strip: "project-option-" }, textRange: !0 }, { name: "project-option-path", selector: '[data-testid^="project-option-"] > span', key: { closest: '[data-testid^="project-option-"]', attr: "data-testid", strip: "project-option-" } }], "tab-menu": [{ name: "tab-menu", selector: '[data-testid="tab-split-menu"]' }, { name: "tab-menu-item", selector: '[data-testid="tab-split-menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-show-beside", selector: '[data-testid="tab-menu-show-beside"]' }, { name: "tab-menu-beside-list", selector: '[data-testid="tab-split-menu"] [role="menu"]' }, { name: "tab-menu-beside-item", selector: '[data-testid="tab-split-menu"] [role="menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-item-label", selector: '[data-testid="tab-split-menu"] [role="menu"] > button > span.block', key: { closest: '[data-testid="tab-split-menu"] [role="menu"] > button', attr: "data-testid" } }, { name: "tab-menu-empty", selector: '[data-testid="tab-menu-empty"]' }, { name: "tab-menu-divider", selector: '[data-testid="tab-split-menu"] > div.h-px' }, { name: "tab-menu-rename-form", selector: '[data-testid="tab-split-menu"] > form' }, { name: "tab-menu-rename-input", selector: '[data-testid="tab-menu-rename-input"]' }, { name: "tab-menu-rename-save", selector: '[data-testid="tab-split-menu"] > form > button' }], select: [{ name: "select-field", selector: '[data-testid="select-demo"]' }, { name: "select-field-label", selector: '[data-testid="select-demo"] > span.truncate' }, { name: "select-chevron", selector: '[data-testid="select-demo"] > svg' }, { name: "select-list", selector: '[role="listbox"]' }, { name: "select-option", selector: '[role="listbox"] > [role="option"]', key: { self: !0, attr: "data-value" } }, { name: "select-option-label", selector: '[role="listbox"] > [role="option"] > span.truncate', key: { closest: '[role="option"]', attr: "data-value" } }, { name: "select-option-check", selector: '[role="listbox"] > [role="option"] > span[aria-hidden]', key: { closest: '[role="option"]', attr: "data-value" } }], "keybind-help": [{ name: "keybind-help-scrim", selector: "body > div.fixed.inset-0" }, { name: "keybind-help-panel", selector: '[data-testid="keybind-help"]' }, { name: "keybind-help-header", selector: '[data-testid="keybind-help"] > div:first-child' }, { name: "keybind-help-title", selector: '[data-testid="keybind-help"] h2' }, { name: "keybind-help-close", selector: '[aria-label="Close keybind help"]' }, { name: "keybind-help-close-glyph", selector: '[aria-label="Close keybind help"] > svg' }, { name: "keybind-help-search", selector: '[data-testid="keybind-help-search"]' }, { name: "keybind-help-list", selector: '[data-testid="keybind-help"] > div:last-child' }, { name: "keybind-help-empty", selector: '[data-testid="keybind-help"] div.text-center' }, { name: "keybind-help-group", selector: '[data-testid="keybind-help"] section' }, { name: "keybind-help-group-title", selector: '[data-testid="keybind-help"] section > h3' }, { name: "keybind-help-row", selector: '[data-testid="keybind-help"] li' }, { name: "keybind-help-keys", selector: '[data-testid="keybind-help"] li > kbd' }, { name: "keybind-help-description", selector: '[data-testid="keybind-help"] li > span' }], launcher: [{ name: "launcher-scrim", selector: "body > div.fixed.inset-0" }, { name: "launcher-panel", selector: '[data-testid="new-session-dialog"]' }, { name: "launcher-title", selector: '[data-testid="new-session-dialog"] > p' }, { name: "launcher-filter", selector: '[data-testid="new-session-filter"]' }, { name: "launcher-list", selector: "#new-session-list" }, { name: "launcher-row", selector: '[data-testid^="new-session-row-"]', key: { self: !0, attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-icon", selector: '[data-testid^="new-session-row-"] > :first-child:not(span):not(kbd)', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-label", selector: '[data-testid^="new-session-row-"] > span.shrink-0', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-detail", selector: '[data-testid^="new-session-row-"] > span.ml-auto', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-key", selector: '[data-testid^="new-session-row-"] > kbd', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-note", selector: "#new-session-list > p" }], "session-menu": [{ name: "tab-menu", selector: '[data-testid="tab-split-menu"]' }, { name: "tab-menu-item", selector: '[data-testid="tab-split-menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-show-beside", selector: '[data-testid="tab-menu-show-beside"]' }, { name: "tab-menu-beside-list", selector: '[data-testid="tab-split-menu"] [role="menu"]' }, { name: "tab-menu-beside-item", selector: '[data-testid="tab-split-menu"] [role="menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-item-label", selector: '[data-testid="tab-split-menu"] [role="menu"] > button > span.block', key: { closest: '[data-testid="tab-split-menu"] [role="menu"] > button', attr: "data-testid" } }, { name: "tab-menu-empty", selector: '[data-testid="tab-menu-empty"]' }, { name: "tab-menu-divider", selector: '[data-testid="tab-split-menu"] > div.h-px' }], "tab-drag": [{ name: "tab-drag-layer", selector: '[data-testid="tab-drag-layer"]' }, { name: "tab-drag-pane", selector: '[data-testid="tab-drag-layer"] > div.bg-surface-1\\/30' }, { name: "tab-drop-zone", selector: '[data-testid="tab-drop-zone"]', key: { self: !0, attr: "data-zone" } }, { name: "tab-drop-label", selector: '[data-testid="tab-drop-zone"] > span' }, { name: "tab-drag-ghost", selector: '[data-testid="tab-drag-ghost"]' }], start: [{ name: "start-panel", selector: '[data-testid="no-session-panel"], [data-testid="cli-start-panel"]' }, { name: "start-column", selector: '[data-testid$="-panel"] > div' }, { name: "start-logo", selector: '[data-testid="no-session-panel"] img' }, { name: "start-name", selector: '[data-testid$="-panel"] h1, [data-testid="no-session-panel"] h1, [data-testid="no-session-panel"] h2' }, { name: "start-hint", selector: '[data-testid$="-panel"] p' }, { name: "start-target", selector: '[data-testid="workspace-start-target"], [data-testid="cli-start-target"]' }, { name: "start-action", selector: '[data-testid="home-add-project"], [data-testid="no-session-create"], [data-testid^="workspace-start-"]:not([data-testid="workspace-start-target"]), [data-testid^="cli-start-agent-"]', key: { self: !0, attr: "data-testid" } }, { name: "start-status", selector: '[role="status"], [role="alert"]' }, { name: "start-status-action", selector: '[role="status"] > button, [role="alert"] > button' }, { name: "start-link", selector: '[data-testid$="-panel"] button.text-subtext-0' }, { name: "start-shortcut-row", selector: '[data-testid="no-session-panel"] dl > div' }, { name: "start-shortcut-label", selector: '[data-testid="no-session-panel"] dl dt' }, { name: "start-shortcut-key", selector: '[data-testid="no-session-panel"] dl kbd' }], "folder-browser": [{ name: "folder-browser", selector: '[data-testid="dir-browser"]' }, { name: "folder-browser-mode-toggle", selector: '[data-testid="dir-browser-mode-toggle"]' }, { name: "folder-browser-up", selector: '[data-testid="dir-browser-up"]' }, { name: "folder-browser-crumbs", selector: '[data-testid="dir-browser"] span.min-w-0.flex-1' }, { name: "folder-browser-crumb", selector: '[data-testid="dir-browser"] span.min-w-0.flex-1 button' }, { name: "folder-browser-filter", selector: '[data-testid="dir-browser-filter"]' }, { name: "folder-browser-list", selector: '[data-testid="dir-browser"] div.overflow-y-auto' }, { name: "folder-browser-entry", selector: '[data-testid^="dir-browser-entry-"]', key: { self: !0, attr: "data-testid", strip: "dir-browser-entry-" } }, { name: "folder-browser-entry-name", selector: '[data-testid^="dir-browser-entry-"] > span:first-child', key: { closest: '[data-testid^="dir-browser-entry-"]', attr: "data-testid", strip: "dir-browser-entry-" } }, { name: "folder-browser-git", selector: '[data-testid^="dir-browser-entry-"] > span:last-child:not(:first-child)', key: { closest: '[data-testid^="dir-browser-entry-"]', attr: "data-testid", strip: "dir-browser-entry-" } }, { name: "folder-browser-note", selector: '[data-testid="dir-browser"] div.overflow-y-auto > div' }, { name: "folder-browser-use", selector: '[data-testid="dir-browser-use"]' }, { name: "folder-browser-path-input", selector: '[data-testid="project-path-input"]' }], instructions: [{ name: "instructions-scrim", selector: "body > div.fixed.inset-0" }, { name: "instructions-panel", selector: '[data-testid="instructions-dialog"]' }, { name: "instructions-title", selector: '[data-testid="instructions-dialog"] > h2' }, { name: "instructions-intro", selector: '[data-testid="instructions-dialog"] > p' }, { name: "instructions-label", selector: '[data-testid="instructions-dialog"] > label > span:first-child' }, { name: "instructions-count", selector: '[data-testid="instructions-count"]' }, { name: "instructions-text", selector: '[data-testid="instructions-text"]' }, { name: "instructions-folders", selector: '[data-testid="instructions-folders"]' }, { name: "instructions-error", selector: '[data-testid="instructions-error"]' }, { name: "instructions-cancel", selector: '[data-testid="instructions-dialog"] > div.flex.justify-end > button:first-child' }, { name: "instructions-save", selector: '[data-testid="instructions-save"]' }], memory: [{ name: "memory-scrim", selector: "body > div.fixed.inset-0", key: { self: !0, attr: "data-testid" } }, { name: "memory-panel", selector: '[data-testid="memory-dialog"]' }, { name: "memory-title", selector: '[data-testid="memory-dialog"] > h2' }, { name: "memory-intro", selector: '[data-testid="memory-dialog"] > p' }, { name: "memory-caps", selector: '[data-testid="memory-caps"]' }, { name: "memory-new", selector: '[data-testid="memory-new"]' }, { name: "memory-enabled", selector: '[data-testid="memory-enabled"]' }, { name: "memory-enabled-label", selector: '[data-testid="memory-dialog"] > label.flex > span' }, { name: "memory-note", selector: '[data-testid="memory-dialog"] > span.text-subtext-0' }, { name: "memory-row", selector: '[data-testid^="memory-row-"]', key: { self: !0, attr: "data-testid", strip: "memory-row-" } }, { name: "memory-open", selector: '[data-testid^="memory-open-"]', key: { self: !0, attr: "data-testid", strip: "memory-open-" } }, { name: "memory-file-title", selector: '[data-testid^="memory-row-"] button > span:first-child', key: { closest: '[data-testid^="memory-row-"]', attr: "data-testid", strip: "memory-row-" } }, { name: "memory-file-summary", selector: '[data-testid^="memory-row-"] button > span.truncate', key: { closest: '[data-testid^="memory-row-"]', attr: "data-testid", strip: "memory-row-" } }, { name: "memory-file-meta", selector: '[data-testid^="memory-row-"] button > span:last-child', key: { closest: '[data-testid^="memory-row-"]', attr: "data-testid", strip: "memory-row-" } }, { name: "memory-delete", selector: '[data-testid^="memory-delete-"]', key: { self: !0, attr: "data-testid", strip: "memory-delete-" } }, { name: "memory-error", selector: '[data-testid="memory-error"]' }, { name: "memory-close", selector: '[data-testid="memory-dialog"] > div.flex.justify-end > button' }, { name: "memory-file-name", selector: '[data-testid="memory-file-name"]' }, { name: "memory-name", selector: '[data-testid="memory-name"]' }, { name: "memory-count", selector: '[data-testid="memory-count"]' }, { name: "memory-text", selector: '[data-testid="memory-text"]' }, { name: "memory-conflict", selector: '[data-testid="memory-conflict"]' }, { name: "memory-reload", selector: '[data-testid="memory-reload"]' }, { name: "memory-back", selector: '[data-testid="memory-back"]' }, { name: "memory-save", selector: '[data-testid="memory-save"]' }, { name: "memory-confirm", selector: '[data-testid="confirm-dialog"]' }, { name: "memory-confirm-message", selector: ".confirm-dialog__message" }], worktree: [{ name: "worktree-plus", selector: '[data-testid^="worktree-menu-"]' }, { name: "worktree-popover", selector: '[role="dialog"][aria-label="Git worktrees"]' }, { name: "worktree-heading", selector: '[role="dialog"][aria-label="Git worktrees"] > div:first-child > span:first-child' }, { name: "worktree-project", selector: '[role="dialog"][aria-label="Git worktrees"] > div:first-child > span:last-child' }, { name: "worktree-list", selector: '[role="dialog"][aria-label="Git worktrees"] > div.overflow-y-auto' }, { name: "worktree-note", selector: '[role="dialog"][aria-label="Git worktrees"] > div.overflow-y-auto > div:not(.worktree-menu__entry)' }, { name: "worktree-entry", selector: '[data-testid^="worktree-entry-"]', key: { self: !0, attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-entry-branch", selector: ".worktree-menu__entry-branch", key: { closest: '[data-testid^="worktree-entry-"]', attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-badge", selector: '[data-testid^="worktree-entry-"] .worktree-menu__entry-branch > span', key: { closest: '[data-testid^="worktree-entry-"]', attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-entry-path", selector: ".worktree-menu__entry-path", key: { closest: '[data-testid^="worktree-entry-"]', attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-open", selector: '[data-testid^="worktree-open-"]', key: { self: !0, attr: "data-testid", strip: "worktree-open-" } }, { name: "worktree-remove", selector: '[data-testid^="worktree-remove-"]', key: { self: !0, attr: "data-testid", strip: "worktree-remove-" } }, { name: "worktree-error", selector: '[data-testid="worktree-error"]' }, { name: "worktree-new", selector: '[data-testid="worktree-new"]' }, { name: "worktree-name-input", selector: '[data-testid="worktree-name-input"]' }, { name: "worktree-start-input", selector: '[data-testid="worktree-start-input"]' }, { name: "worktree-branch-input", selector: '[data-testid="worktree-branch-input"]' }, { name: "worktree-parent-select", selector: '[data-testid="worktree-parent-select"]' }, { name: "worktree-new-branch", selector: '[data-testid="worktree-new-branch"]' }, { name: "worktree-path-input", selector: '[data-testid="worktree-path-input"]' }, { name: "worktree-agent-select", selector: '[data-testid="worktree-agent-select"]' }, { name: "worktree-create-cancel", selector: '[data-testid="worktree-create-cancel"]' }, { name: "worktree-create-submit", selector: '[data-testid="worktree-create-submit"]' }, { name: "worktree-confirm", selector: '[data-testid="confirm-dialog"]' }, { name: "worktree-confirm-message", selector: ".confirm-dialog__message" }, { name: "worktree-confirm-accept", selector: '[data-testid="confirm-accept"]' }, { name: "worktree-confirm-cancel", selector: '[data-testid="confirm-cancel"]' }], "terminal-search": [{ name: "terminal-frame", selector: '[data-testid="persistent-agent-terminal"]' }, { name: "term-search", selector: '[data-testid="term-search"]' }, { name: "term-search-input", selector: '[data-testid="term-search-input"]' }, { name: "term-search-button", selector: '[data-testid="term-search"] > button', key: { self: !0, attr: "title" } }], "agent-control": [{ name: "terminal-frame", selector: '[data-testid="persistent-agent-terminal"]' }, { name: "agent-control-chip", selector: '[data-testid="agent-control-chip"]' }, { name: "agent-control-label", selector: '[data-testid="agent-control-chip"] > span' }, { name: "agent-control-button", selector: '[data-testid="agent-control-chip"] > button' }, { name: "agent-control-error", selector: ".terminal__cli-error" }, { name: "agent-control-ended", selector: ".terminal__exited", key: { self: !0, attr: "data-testid" } }, { name: "agent-control-ended-text", selector: ".terminal__exited-text" }, { name: "agent-control-ended-button", selector: ".terminal__exited-actions > button", key: { self: !0, attr: "data-testid" } }], "phone-size": [{ name: "terminal-frame", selector: '[data-testid="persistent-agent-terminal"]' }, { name: "phone-size-notice", selector: '[data-testid="phone-size-notice"]' }, { name: "phone-size-chip", selector: '[data-testid="phone-size-chip"]' }, { name: "phone-size-heading", selector: '[data-testid="phone-size-notice"] span.font-semibold' }, { name: "phone-size-text", selector: '[data-testid="phone-size-notice"] span:not(.font-semibold)' }, { name: "phone-size-fold", selector: '[aria-label="Keep phone size and hide this"]' }, { name: "phone-size-button", selector: '[data-testid="phone-size-notice"] div.flex.flex-wrap > button, [data-testid="phone-size-chip"] > button' }], window: [{ name: "sidebar-card", selector: '[data-testid="sidebar-card"]' }, { name: "main-card", selector: '[data-testid="main-card"]' }, { name: "tools-card", selector: '[data-testid="tools-card"]' }, { name: "sidebar-toggle", selector: '[data-testid="sidebar-collapse-toggle"]' }, { name: "drawer-toggle", selector: '[data-testid="workspace-tools-toggle"]' }, { name: "resize-sidebar", selector: '[data-testid="resize-sidebar"]' }, { name: "resize-tools", selector: '[data-testid="resize-tools"]' }, { name: "tools-tab", selector: 'nav[aria-label="Files, Git and Browser"] > button' }, { name: "status-bar", selector: "footer.status-bar" }], settings: [{ name: "settings-modal", selector: '[data-testid="settings-modal"]' }, { name: "settings-nav-card", selector: '[data-testid="settings-modal"] > nav' }, { name: "settings-close", selector: '[data-testid="settings-close"]' }, { name: "settings-nav", selector: 'nav [data-testid^="settings-nav-"]', key: { self: !0, attr: "data-testid", strip: "settings-nav-" } }, { name: "settings-main-card", selector: '[data-testid="settings-modal"] > main' }, { name: "settings-search", selector: '[data-testid="settings-search"]' }, { name: "settings-title", selector: '[data-testid="settings-modal"] > main h1' }, { name: "settings-body", selector: '[data-testid="settings-modal"] .settings-modal__body' }, { name: "settings-group-title", selector: '[data-testid="settings-modal"] > main h3' }, { name: "settings-group-card", selector: '[data-testid="settings-modal"] > main section > div.rounded-ui' }, { name: "settings-row", selector: '[data-testid="settings-modal"] [data-setting-row]' }, { name: "settings-row-title", selector: '[data-testid="settings-modal"] [data-setting-row] > div:first-child > div:first-child' }, { name: "settings-row-description", selector: '[data-testid="settings-modal"] [data-setting-row] > div:first-child > div:nth-child(2)' }, { name: "settings-result-title", selector: '[data-testid^="settings-result-"] > h2' }], files: [{ name: "files-explorer", selector: '[data-testid="workspace-files-view"]' }, { name: "files-tree", selector: '[data-testid="workspace-file-tree-scroll"]' }, { name: "files-refresh", selector: '[aria-label="Refresh file tree"]' }, { name: "files-entry", selector: '[data-testid^="workspace-file-entry-"]', key: { self: !0, attr: "data-testid", strip: "workspace-file-entry-" } }, { name: "files-entry-icon", selector: '[data-testid^="workspace-file-entry-"] > svg[data-file-icon]', key: { closest: '[data-testid^="workspace-file-entry-"]', attr: "data-testid", strip: "workspace-file-entry-" } }, { name: "files-entry-name", selector: '[data-testid^="workspace-file-entry-"] > span.flex-1', key: { closest: '[data-testid^="workspace-file-entry-"]', attr: "data-testid", strip: "workspace-file-entry-" } }, { name: "files-pane", selector: '[data-testid="workspace-file-pane"]' }, { name: "files-file-title", selector: ".workspace-files__file-title > span:first-child" }, { name: "files-dirty", selector: '.workspace-files__file-title > span[title="Unsaved changes"]' }, { name: "files-save", selector: ".workspace-files__save" }, { name: "files-markdown-view", selector: '[aria-label="Markdown view"]' }, { name: "files-markdown-preview-button", selector: '[aria-label="Markdown view"] > button:last-child' }, { name: "files-markdown-preview", selector: '[data-testid="workspace-markdown-preview"]' }, { name: "files-conflict", selector: '[data-testid="workspace-file-conflict"]' }, { name: "files-conflict-title", selector: '[data-testid="workspace-file-conflict"] > strong' }, { name: "files-conflict-action", selector: '[data-testid="workspace-file-conflict"] button' }, { name: "files-editor", selector: '[data-testid="workspace-file-editor-area"]' }, { name: "editor-text", selector: '[data-testid="workspace-file-editor-area"] .cm-scroller' }, { name: "files-asset", selector: '[data-testid="workspace-file-asset"]' }, { name: "files-asset-header", selector: '[data-testid="workspace-file-asset"] > header' }, { name: "files-asset-title", selector: '[data-testid="workspace-file-asset"] > header > strong' }, { name: "files-image-viewer", selector: '[data-testid="workspace-image-viewer"]' }, { name: "files-image-toolbar", selector: '[data-testid="workspace-image-viewer"] > [role="toolbar"]' }, { name: "files-image-status", selector: '[data-testid="workspace-image-info"]' }], review: [{ name: "review-root", selector: '[data-testid="workspace-git-review"]' }, { name: "git-refresh", selector: '[data-testid="git-refresh"]' }, { name: "git-status", selector: '[data-testid="git-status"]' }, { name: "git-change", selector: '[data-testid^="git-change-"]', key: { self: !0, attr: "data-testid", strip: "git-change-" } }, { name: "git-dir", selector: '[data-testid^="git-dir-"]', key: { self: !0, attr: "data-testid", strip: "git-dir-" } }, { name: "git-rail-toggle", selector: '[data-testid="git-rail-toggle"]' }, { name: "git-changes", selector: '[role="tree"][aria-label="Changed paths"]' }, { name: "git-diff", selector: '[data-testid="git-diff"]' }, { name: "git-diff-empty", selector: '[data-testid="git-diff-empty"]' }, { name: "git-file-header", selector: '[data-testid="git-diff"] article > header' }, { name: "git-hunk-header", selector: '[data-testid="git-diff"] section > div:first-child' }, { name: "git-diff-line", selector: '[data-testid="git-diff-line"]' }, { name: "git-line-comments", selector: '[data-testid="git-line-comments"]' }, { name: "git-comment-composer", selector: '[data-testid="git-comment-composer"]' }] };
export {
  T2 as NAMED_ELEMENTS,
  db as React,
  Zb as SCHEMA,
  z2 as STYLE_KEYS,
  N2 as describeToGpui,
  _2 as jsxRuntime,
  k2 as mount,
  S2 as reactDom,
  E2 as sdk
};
