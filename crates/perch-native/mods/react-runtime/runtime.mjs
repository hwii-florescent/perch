function Cc(n, a) {
  for (var r = 0; r < a.length; r++) {
    const i = a[r];
    if (typeof i != "string" && !Array.isArray(i)) {
      for (const o in i)
        if (o !== "default" && !(o in n)) {
          const c = Object.getOwnPropertyDescriptor(i, o);
          c && Object.defineProperty(n, o, c.get ? c : {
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
const Q0 = /* @__PURE__ */ new Set(["hover", "focus", "focus-visible", "focus-within", "active", "disabled", "enabled", "checked"]), K0 = /* @__PURE__ */ new Set(["not", "is", "where", "has", "nth-child"]), X0 = /* @__PURE__ */ new Set(["first-child", "last-child", "only-child", "root", ...Q0]);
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
function Z0(n, a) {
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
    const c = n[o];
    if (c === "\\") {
      o++;
      continue;
    }
    if (c === '"' || c === "'") {
      if (o = n.indexOf(c, o + 1), o < 0) break;
      continue;
    }
    c === "(" || c === "[" ? r++ : c === ")" || c === "]" ? r-- : c === "," && r === 0 && (a.push(n.slice(i, o).trim()), i = o + 1);
  }
  return a.push(n.slice(i).trim()), a.filter(Boolean);
}
function J0(n, a) {
  const r = { tag: null, id: null, classes: [], attrs: [], pseudos: [], pseudoElement: null };
  let i = !1;
  for (; a < n.length; ) {
    const o = n[a];
    if (o === "*") {
      r.tag = "*", a++, i = !0;
      continue;
    }
    if (o === ".") {
      const [c, f] = Pl(n, a + 1);
      r.classes.push(c), a = f, i = !0;
      continue;
    }
    if (o === "#") {
      const [c, f] = Pl(n, a + 1);
      r.id = c, a = f, i = !0;
      continue;
    }
    if (o === "[") {
      const c = n.indexOf("]", a);
      if (c < 0) throw new he(`unclosed [ in ${JSON.stringify(n)}`);
      const f = n.slice(a + 1, c).trim(), d = /^([^\s~^$*|=]+)\s*(?:([~^$*|]?=)\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([^\s"'\]]+)))?\s*(i)?$/.exec(f);
      if (!d) throw new he(`cannot read the attribute selector [${f}]`);
      const p = d[3] ?? d[4] ?? d[5];
      r.attrs.push({ name: ec(d[1]).toLowerCase(), op: d[2] ?? null, value: p === void 0 ? null : ec(p) }), a = c + 1, i = !0;
      continue;
    }
    if (o === ":") {
      if (n[a + 1] === ":") {
        const [p, g] = Pl(n, a + 2), y = p.toLowerCase();
        if (y !== "before" && y !== "after") throw new he(`::${y} is not supported`);
        if (r.pseudoElement = y, a = g, i = !0, a < n.length && !/[\s>]/.test(n[a])) throw new he(`nothing may follow ::${y} in ${JSON.stringify(n)}`);
        break;
      }
      const [c, f] = Pl(n, a + 1);
      a = f;
      const d = c.toLowerCase();
      if ((d === "before" || d === "after") && n[a] !== "(") {
        if (r.pseudoElement = d, i = !0, a < n.length && !/[\s>]/.test(n[a])) throw new he(`nothing may follow :${d} in ${JSON.stringify(n)}`);
        break;
      }
      if (n[a] === "(") {
        if (!K0.has(d)) throw new he(`:${d}() is not supported`);
        const p = Z0(n, a + 1), g = n.slice(a + 1, p).trim();
        if (a = p + 1, d === "nth-child") {
          if (!/^\d+$/.test(g)) throw new he(`:nth-child(${g}) is not supported (only a number)`);
          r.pseudos.push({ name: d, n: Number(g) });
        } else {
          const y = Mc(g).map(Ac);
          if (d === "has" && y.some((v) => v.length !== 1)) throw new he(`:has(${g}) is not supported (only a compound selector)`);
          r.pseudos.push({ name: d, list: y });
        }
      } else {
        if (!X0.has(d)) throw new he(`:${d} is not supported`);
        r.pseudos.push({ name: d });
      }
      i = !0;
      continue;
    }
    if (/[A-Za-z_\-\\]/.test(o) && !i) {
      const [c, f] = Pl(n, a);
      r.tag = c.toLowerCase(), a = f, i = !0;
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
    const [o, c] = J0(n, r);
    if (a.at(-1)?.compound.pseudoElement) throw new he(`::${a.at(-1).compound.pseudoElement} must end ${JSON.stringify(n)}`);
    a.push({ compound: o, combinator: i }), r = c;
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
function Fi(n) {
  let a = Cf.get(n);
  return a || (a = Mc(n).map(Ac), Cf.set(n, a)), a;
}
function Xm(n) {
  const a = [0, 0, 0], r = (i) => {
    a[0] += i[0], a[1] += i[1], a[2] += i[2];
  };
  for (const { compound: i } of n) {
    i.id && a[0]++, a[1] += i.classes.length + i.attrs.length, i.tag && i.tag !== "*" && a[2]++, i.pseudoElement && a[2]++;
    for (const o of i.pseudos)
      if (o.name !== "where")
        if (o.list) {
          const c = o.list.map(Xm).sort((f, d) => d[0] - f[0] || d[1] - f[1] || d[2] - f[2])[0];
          r(c);
        } else a[1]++;
  }
  return a;
}
function W0(n, { name: a, op: r, value: i }) {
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
function vi(n) {
  return n.parentElement ? n.parentElement.children : [n];
}
function Zm(n, a) {
  for (const r of n.children) if (a(r) || Zm(r, a)) return !0;
  return !1;
}
function Jm(n, a, r, i) {
  if ((a.pseudoElement ?? null) !== (i ? r.pseudo ?? null : null) || a.tag && a.tag !== "*" && n.tagName !== a.tag || a.id && n.getAttribute("id") !== a.id) return !1;
  if (a.classes.length) {
    const o = n.classSet ?? new Set(n.classList ?? []);
    for (const c of a.classes) if (!o.has(c)) return !1;
  }
  for (const o of a.attrs) if (!W0(n, o)) return !1;
  for (const o of a.pseudos)
    switch (o.name) {
      case "first-child":
        if (vi(n)[0] !== n) return !1;
        break;
      case "only-child":
        if (vi(n).length !== 1) return !1;
        break;
      case "last-child": {
        const c = vi(n);
        if (c[c.length - 1] !== n) return !1;
        break;
      }
      case "nth-child":
        if (vi(n).indexOf(n) !== o.n - 1) return !1;
        break;
      case "root":
        if (!n.isDocumentRoot) return !1;
        break;
      case "not":
        if (o.list.some((c) => ml(n, c, r, i))) return !1;
        break;
      case "has":
        if (n.watchesDescendants = !0, !o.list.some(([{ compound: c }]) => Zm(n, (f) => Jm(f, c, r, !1)))) return !1;
        break;
      case "is":
      case "where":
        if (!o.list.some((c) => ml(n, c, r, i))) return !1;
        break;
      default:
        if (!r.state || !r.state(n, o.name, i)) return !1;
    }
  return !0;
}
function ml(n, a, r, i = !0) {
  const o = (c, f, d) => {
    const { compound: p, combinator: g } = a[f];
    if (!Jm(c, p, r, d)) return !1;
    if (f === 0) return !0;
    if (g === ">") return !!c.parentElement && o(c.parentElement, f - 1, !1);
    for (let y = c.parentElement; y; y = y.parentElement) if (o(y, f - 1, !1)) return !0;
    return !1;
  };
  return o(n, a.length - 1, i);
}
function $0(n, a, r = {}) {
  return (typeof a == "string" ? Fi(a) : a).some((o) => ml(n, o, r));
}
function nc(n, a, r = {}) {
  return ml(n, a, r);
}
function ur(n, a, r = {}) {
  const i = Fi(a), o = [], c = (f) => {
    for (const d of f.children)
      i.some((p) => ml(d, p, r)) && o.push(d), c(d);
  };
  return c(n), o;
}
function Wm(n, a, r = {}) {
  const i = Fi(a);
  for (let o = n; o; o = o.parentElement) if (i.some((c) => ml(o, c, r))) return o;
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
let F0 = 1;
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
    this.listeners.some((c) => c.type === a && c.listener === r && c.capture === o) || this.listeners.push({ type: a, listener: r, capture: o });
  }
  removeEventListener(a, r, i) {
    const o = i === !0 || !!i?.capture;
    this.listeners = this.listeners.filter((c) => !(c.type === a && c.listener === r && c.capture === o));
  }
}
let I0 = 0;
const lc = () => ++I0;
class Ii {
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
    super(), this.nodeType = 1, this.id = `n${F0++}`, this.tagName = a.toLowerCase(), this.props = r, this.childNodes = [], this.parentNode = null, this.ownerDocument = i, this.hidden = !1, this.state = { hover: !1, focus: !1, active: !1 }, this.bounds = null, this.version = 0, this.attrStamp = 0, this.stamp = 0;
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
      r.startsWith("data-") && i != null && i !== !1 && (a[r.slice(5).replace(/-([a-z])/g, (o, c) => c.toUpperCase())] = String(i));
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
    return $0(this, a);
  }
  closest(a) {
    return Wm(this, a);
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
  /** A scroll area's content height, once the engine has laid the area out (`scrollArea`); else the box's own. */
  get scrollHeight() {
    const a = this.ownerDocument?.scrollArea?.(this.id);
    return a ? a.max + a.height : this.getBoundingClientRect().height;
  }
  /** How far the scroll area is scrolled; a write is drawn on the next frame (`toGpui`), past the end is the end. */
  get scrollTop() {
    return this.ownerDocument?.scrollArea?.(this.id)?.top ?? this.ownerDocument?.scrollTopRequest?.(this.id) ?? 0;
  }
  set scrollTop(a) {
    this.ownerDocument?.requestScrollTop?.(this, Number(a) || 0);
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
  /** Where the selection starts and ends in a field, by that model: all of the text when it is selected, else the
   * caret at the end (the chat's composer opens its slash and @file menus by the caret's place). */
  get selectionStart() {
    return this.selectedAll ? 0 : this.value.length;
  }
  get selectionEnd() {
    return this.value.length;
  }
  /** Asks the scroll area around this element to show it (`toGpui`, on the next frame: the engine scrolls by the
   * fewest pixels, as `{ inline: "nearest", block: "nearest" }`, or centres it for `block: "center"`). */
  scrollIntoView(a) {
    this.ownerDocument && (this.ownerDocument.scrollTarget = this, this.ownerDocument.scrollBlock = a?.block === "center" ? "center" : "nearest");
  }
  /** `element.style`: a write (`el.style.transform = ...`, `setProperty`) is kept on the element over its props'
   * `style` until the source writes that property again, and the next frame draws it, as in a page; a read is the
   * written value, else the props'. */
  get style() {
    if (this.styleView) return this.styleView;
    const a = this, r = (f) => String(f).startsWith("--") ? String(f) : String(f).replace(/-([a-z])/g, (d, p) => p.toUpperCase()), i = (f) => {
      const d = a.props.style?.[f];
      return d == null || typeof d == "boolean" ? "" : typeof d == "number" && d !== 0 ? `${d}px` : String(d);
    }, o = (f) => a.inline && f in a.inline ? a.inline[f] : i(f), c = (f, d) => {
      const p = d == null ? "" : String(d);
      o(f) !== p && (a.inline ??= {}, p === i(f) ? delete a.inline[f] : a.inline[f] = p, a.touch(), a.ownerDocument?.restyled());
    };
    return this.styleView = new Proxy({}, {
      get: (f, d) => {
        if (typeof d == "string")
          return d === "setProperty" ? (p, g) => c(r(p), g) : d === "removeProperty" ? (p) => {
            const g = o(r(p));
            return c(r(p), ""), g;
          } : d === "getPropertyValue" ? (p) => o(r(p)) : o(d);
      },
      set: (f, d, p) => (typeof d == "string" && c(d, p), !0)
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
const $m = Symbol("perch.stale-layout"), Fm = 3;
let ji = !1;
function Im(n) {
  return () => {
    let a, r = !1;
    const i = (o) => {
      const c = ji;
      ji = o < Fm;
      try {
        a = n();
      } catch (f) {
        const d = f?.[$m];
        if (!d) throw f;
        d.retries.push(() => {
          r || i(o + 1);
        });
      } finally {
        ji = c;
      }
    };
    return i(0), () => {
      r = !0, typeof a == "function" && a();
    };
  };
}
const rc = "perch-dom:", P0 = /* @__PURE__ */ new Set(["children", "key", "ref", "dangerouslySetInnerHTML"]), tb = { class: "className", for: "htmlFor", tabindex: "tabIndex" };
function Mf(n, a = []) {
  const r = new Set(a.map((o) => tb[o] ?? o)), i = (o) => {
    if (!(o instanceof le)) return { x: o.data, ...o.hidden ? { h: 1 } : {} };
    const c = {};
    for (const [f, d] of Object.entries(o.props))
      P0.has(f) || r.has(f) || d == null || typeof d == "function" || typeof d == "symbol" || (c[f] = d);
    return { t: o.tagName, p: c, c: o.childNodes.map(i), ...o.hidden ? { h: 1 } : {} };
  };
  return rc + JSON.stringify(i(n));
}
function eb(n, a) {
  if (typeof n != "string" || !n.startsWith(rc)) return null;
  let r;
  try {
    r = JSON.parse(n.slice(rc.length));
  } catch {
    return null;
  }
  const i = (c) => !!c && typeof c == "object" && !Array.isArray(c), o = (c) => {
    if (!i(c)) throw new Error("not a node");
    let f;
    if (typeof c.x == "string") f = new Ii(c.x);
    else {
      if (typeof c.t != "string" || !/^[a-z][a-z0-9-]*$/i.test(c.t) || !i(c.p) || !Array.isArray(c.c)) throw new Error("not an element");
      f = new le(c.t, c.p, a);
      for (const d of c.c) f.appendChild(o(d));
    }
    return f.hidden = c.h === 1, f;
  };
  try {
    return [o(r)];
  } catch {
    return null;
  }
}
class nb {
  observe() {
  }
  unobserve() {
  }
  disconnect() {
  }
}
class ab {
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
class lb extends jc {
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
    if (ji && (!i || this.stale?.())) throw { [$m]: this };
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
  /** A `scrollTop` write, for the next frame's build of that scroll area (`toGpui` takes it): a new request, so the
   * frame is built again though the tree is unchanged. */
  requestScrollTop(a, r) {
    this.scrollTo = { id: a.id, top: r }, this.restyled();
  }
  scrollTopRequest(a) {
    return this.scrollTo?.id === a ? this.scrollTo.top : void 0;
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
class rb extends jc {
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
function Pm(n) {
  return {
    setTimeout: (a, r = 0, ...i) => n.setTimeout(() => a(...i), Math.max(0, Number(r) || 0)),
    clearTimeout: (a) => {
      a != null && n.clearTimeout(a);
    }
  };
}
const jf = Symbol.for("perch.react.globals");
function an(n, a, r) {
  Object.defineProperty(n, a, { value: r, configurable: !0, writable: !0, enumerable: !1 });
}
function ib(n, a = globalThis) {
  const r = new lb(n), i = new rb(n, r);
  r.defaultView = i;
  const o = n.storage ?? new ab();
  if (typeof a.setTimeout != "function") {
    if (typeof n.setTimeout != "function") throw new Error("the engine has no setTimeout and the perch host gives none (perch.setTimeout)");
    const d = Pm(n);
    an(a, "setTimeout", d.setTimeout), an(a, "clearTimeout", d.clearTimeout);
  }
  typeof a.queueMicrotask != "function" && an(a, "queueMicrotask", (d) => {
    Promise.resolve().then(d);
  }), an(a, "requestAnimationFrame", (d) => a.setTimeout(() => d(Date.now()), 0)), an(a, "cancelAnimationFrame", (d) => a.clearTimeout(d));
  const c = { document: r, window: i, localStorage: o, HTMLElement: le, Element: le };
  for (const d of Object.keys(c))
    Object.defineProperty(a, d, { get: () => a[jf]?.[d], configurable: !0, enumerable: !1 });
  a[jf] = c, an(a, "DOMRect", ac), an(a, "getComputedStyle", sb), typeof a.CSS?.escape != "function" && an(a, "CSS", { escape: ob }), typeof a.ResizeObserver != "function" && an(a, "ResizeObserver", nb);
  const f = a.navigator && typeof a.navigator == "object" ? a.navigator : {};
  if (!f.clipboard && n.clipboard)
    try {
      an(f, "clipboard", n.clipboard);
    } catch {
    }
  return a.navigator || an(a, "navigator", f), { document: r, window: i, globals: c };
}
function ob(n) {
  const a = String(n);
  let r = "";
  for (let i = 0; i < a.length; i++) {
    const o = a.charCodeAt(i);
    o === 0 ? r += "�" : o >= 1 && o <= 31 || o === 127 || o >= 48 && o <= 57 && (i === 0 || i === 1 && a[0] === "-") ? r += `\\${o.toString(16)} ` : i === 0 && a === "-" ? r += "\\-" : o >= 128 || o === 45 || o === 95 || o >= 48 && o <= 57 || o >= 65 && o <= 90 || o >= 97 && o <= 122 ? r += a[i] : r += `\\${a[i]}`;
  }
  return r;
}
function sb(n) {
  const a = n?.ownerDocument?.computed?.(n) ?? {}, r = (i) => {
    const o = a[i];
    return typeof o == "string" || typeof o == "number" ? String(o) : "";
  };
  return new Proxy({}, {
    get: (i, o) => {
      if (typeof o == "string")
        return o === "getPropertyValue" ? (c) => r(String(c)) : r(o.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`));
    }
  });
}
function ic(n, a = !1) {
  if (!(a ? n?.tagName === "input" && tp(n) : n?.tagName === "button" && !/^(button|reset)$/.test(String(n.props.type ?? "submit")) && !n.props.disabled)) return null;
  for (let i = n.parentElement; i; i = i.parentElement) if (i.tagName === "form") return i;
  return null;
}
const tp = (n) => n?.tagName === "textarea" || n?.tagName === "input" && /^(text|search|url|email|tel|password|number|)$/.test(String(n.props.type ?? ""));
//! Evaluated before anything else in the runtime bundle: React's scheduler reads `setTimeout` and `queueMicrotask`
//! once, when it loads, so an engine without them (QuickJS) gets the host's (`perch.setTimeout`) first.
const Of = globalThis.perch;
if (typeof globalThis.setTimeout != "function" && typeof Of?.setTimeout == "function") {
  const n = Pm(Of);
  globalThis.setTimeout = n.setTimeout, globalThis.clearTimeout = n.clearTimeout;
}
typeof globalThis.queueMicrotask != "function" && (globalThis.queueMicrotask = (n) => {
  Promise.resolve().then(n);
});
function Oc(n) {
  return n && n.__esModule && Object.prototype.hasOwnProperty.call(n, "default") ? n.default : n;
}
function cb(n) {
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
var qs = { exports: {} }, vt = {};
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
function ub() {
  if (Rf) return vt;
  Rf = 1;
  var n = Symbol.for("react.transitional.element"), a = Symbol.for("react.portal"), r = Symbol.for("react.fragment"), i = Symbol.for("react.strict_mode"), o = Symbol.for("react.profiler"), c = Symbol.for("react.consumer"), f = Symbol.for("react.context"), d = Symbol.for("react.forward_ref"), p = Symbol.for("react.suspense"), g = Symbol.for("react.memo"), y = Symbol.for("react.lazy"), v = Symbol.for("react.activity"), h = Symbol.iterator;
  function S(j) {
    return j === null || typeof j != "object" ? null : (j = h && j[h] || j["@@iterator"], typeof j == "function" ? j : null);
  }
  var M = {
    isMounted: function() {
      return !1;
    },
    enqueueForceUpdate: function() {
    },
    enqueueReplaceState: function() {
    },
    enqueueSetState: function() {
    }
  }, N = Object.assign, C = {};
  function G(j, W, at) {
    this.props = j, this.context = W, this.refs = C, this.updater = at || M;
  }
  G.prototype.isReactComponent = {}, G.prototype.setState = function(j, W) {
    if (typeof j != "object" && typeof j != "function" && j != null)
      throw Error(
        "takes an object of state variables to update or a function which returns an object of state variables."
      );
    this.updater.enqueueSetState(this, j, W, "setState");
  }, G.prototype.forceUpdate = function(j) {
    this.updater.enqueueForceUpdate(this, j, "forceUpdate");
  };
  function E() {
  }
  E.prototype = G.prototype;
  function D(j, W, at) {
    this.props = j, this.context = W, this.refs = C, this.updater = at || M;
  }
  var X = D.prototype = new E();
  X.constructor = D, N(X, G.prototype), X.isPureReactComponent = !0;
  var Z = Array.isArray;
  function F() {
  }
  var _ = { H: null, A: null, T: null, S: null }, b = Object.prototype.hasOwnProperty;
  function x(j, W, at) {
    var lt = at.ref;
    return {
      $$typeof: n,
      type: j,
      key: W,
      ref: lt !== void 0 ? lt : null,
      props: at
    };
  }
  function z(j, W) {
    return x(j.type, W, j.props);
  }
  function k(j) {
    return typeof j == "object" && j !== null && j.$$typeof === n;
  }
  function T(j) {
    var W = { "=": "=0", ":": "=2" };
    return "$" + j.replace(/[=:]/g, function(at) {
      return W[at];
    });
  }
  var q = /\/+/g;
  function $(j, W) {
    return typeof j == "object" && j !== null && j.key != null ? T("" + j.key) : W.toString(36);
  }
  function R(j) {
    switch (j.status) {
      case "fulfilled":
        return j.value;
      case "rejected":
        throw j.reason;
      default:
        switch (typeof j.status == "string" ? j.then(F, F) : (j.status = "pending", j.then(
          function(W) {
            j.status === "pending" && (j.status = "fulfilled", j.value = W);
          },
          function(W) {
            j.status === "pending" && (j.status = "rejected", j.reason = W);
          }
        )), j.status) {
          case "fulfilled":
            return j.value;
          case "rejected":
            throw j.reason;
        }
    }
    throw j;
  }
  function A(j, W, at, lt, ut) {
    var ft = typeof j;
    (ft === "undefined" || ft === "boolean") && (j = null);
    var St = !1;
    if (j === null) St = !0;
    else
      switch (ft) {
        case "bigint":
        case "string":
        case "number":
          St = !0;
          break;
        case "object":
          switch (j.$$typeof) {
            case n:
            case a:
              St = !0;
              break;
            case y:
              return St = j._init, A(
                St(j._payload),
                W,
                at,
                lt,
                ut
              );
          }
      }
    if (St)
      return ut = ut(j), St = lt === "" ? "." + $(j, 0) : lt, Z(ut) ? (at = "", St != null && (at = St.replace(q, "$&/") + "/"), A(ut, W, at, "", function(on) {
        return on;
      })) : ut != null && (k(ut) && (ut = z(
        ut,
        at + (ut.key == null || j && j.key === ut.key ? "" : ("" + ut.key).replace(
          q,
          "$&/"
        ) + "/") + St
      )), W.push(ut)), 1;
    St = 0;
    var $t = lt === "" ? "." : lt + ":";
    if (Z(j))
      for (var gt = 0; gt < j.length; gt++)
        lt = j[gt], ft = $t + $(lt, gt), St += A(
          lt,
          W,
          at,
          ft,
          ut
        );
    else if (gt = S(j), typeof gt == "function")
      for (j = gt.call(j), gt = 0; !(lt = j.next()).done; )
        lt = lt.value, ft = $t + $(lt, gt++), St += A(
          lt,
          W,
          at,
          ft,
          ut
        );
    else if (ft === "object") {
      if (typeof j.then == "function")
        return A(
          R(j),
          W,
          at,
          lt,
          ut
        );
      throw W = String(j), Error(
        "Objects are not valid as a React child (found: " + (W === "[object Object]" ? "object with keys {" + Object.keys(j).join(", ") + "}" : W) + "). If you meant to render a collection of children, use an array instead."
      );
    }
    return St;
  }
  function B(j, W, at) {
    if (j == null) return j;
    var lt = [], ut = 0;
    return A(j, lt, "", "", function(ft) {
      return W.call(at, ft, ut++);
    }), lt;
  }
  function J(j) {
    if (j._status === -1) {
      var W = j._result;
      W = W(), W.then(
        function(at) {
          (j._status === 0 || j._status === -1) && (j._status = 1, j._result = at);
        },
        function(at) {
          (j._status === 0 || j._status === -1) && (j._status = 2, j._result = at);
        }
      ), j._status === -1 && (j._status = 0, j._result = W);
    }
    if (j._status === 1) return j._result.default;
    throw j._result;
  }
  var L = typeof reportError == "function" ? reportError : function(j) {
    if (typeof window == "object" && typeof window.ErrorEvent == "function") {
      var W = new window.ErrorEvent("error", {
        bubbles: !0,
        cancelable: !0,
        message: typeof j == "object" && j !== null && typeof j.message == "string" ? String(j.message) : String(j),
        error: j
      });
      if (!window.dispatchEvent(W)) return;
    } else if (typeof process == "object" && typeof process.emit == "function") {
      process.emit("uncaughtException", j);
      return;
    }
    console.error(j);
  }, V = {
    map: B,
    forEach: function(j, W, at) {
      B(
        j,
        function() {
          W.apply(this, arguments);
        },
        at
      );
    },
    count: function(j) {
      var W = 0;
      return B(j, function() {
        W++;
      }), W;
    },
    toArray: function(j) {
      return B(j, function(W) {
        return W;
      }) || [];
    },
    only: function(j) {
      if (!k(j))
        throw Error(
          "React.Children.only expected to receive a single React element child."
        );
      return j;
    }
  };
  return vt.Activity = v, vt.Children = V, vt.Component = G, vt.Fragment = r, vt.Profiler = o, vt.PureComponent = D, vt.StrictMode = i, vt.Suspense = p, vt.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE = _, vt.__COMPILER_RUNTIME = {
    __proto__: null,
    c: function(j) {
      return _.H.useMemoCache(j);
    }
  }, vt.cache = function(j) {
    return function() {
      return j.apply(null, arguments);
    };
  }, vt.cacheSignal = function() {
    return null;
  }, vt.cloneElement = function(j, W, at) {
    if (j == null)
      throw Error(
        "The argument must be a React element, but you passed " + j + "."
      );
    var lt = N({}, j.props), ut = j.key;
    if (W != null)
      for (ft in W.key !== void 0 && (ut = "" + W.key), W)
        !b.call(W, ft) || ft === "key" || ft === "__self" || ft === "__source" || ft === "ref" && W.ref === void 0 || (lt[ft] = W[ft]);
    var ft = arguments.length - 2;
    if (ft === 1) lt.children = at;
    else if (1 < ft) {
      for (var St = Array(ft), $t = 0; $t < ft; $t++)
        St[$t] = arguments[$t + 2];
      lt.children = St;
    }
    return x(j.type, ut, lt);
  }, vt.createContext = function(j) {
    return j = {
      $$typeof: f,
      _currentValue: j,
      _currentValue2: j,
      _threadCount: 0,
      Provider: null,
      Consumer: null
    }, j.Provider = j, j.Consumer = {
      $$typeof: c,
      _context: j
    }, j;
  }, vt.createElement = function(j, W, at) {
    var lt, ut = {}, ft = null;
    if (W != null)
      for (lt in W.key !== void 0 && (ft = "" + W.key), W)
        b.call(W, lt) && lt !== "key" && lt !== "__self" && lt !== "__source" && (ut[lt] = W[lt]);
    var St = arguments.length - 2;
    if (St === 1) ut.children = at;
    else if (1 < St) {
      for (var $t = Array(St), gt = 0; gt < St; gt++)
        $t[gt] = arguments[gt + 2];
      ut.children = $t;
    }
    if (j && j.defaultProps)
      for (lt in St = j.defaultProps, St)
        ut[lt] === void 0 && (ut[lt] = St[lt]);
    return x(j, ft, ut);
  }, vt.createRef = function() {
    return { current: null };
  }, vt.forwardRef = function(j) {
    return { $$typeof: d, render: j };
  }, vt.isValidElement = k, vt.lazy = function(j) {
    return {
      $$typeof: y,
      _payload: { _status: -1, _result: j },
      _init: J
    };
  }, vt.memo = function(j, W) {
    return {
      $$typeof: g,
      type: j,
      compare: W === void 0 ? null : W
    };
  }, vt.startTransition = function(j) {
    var W = _.T, at = {};
    _.T = at;
    try {
      var lt = j(), ut = _.S;
      ut !== null && ut(at, lt), typeof lt == "object" && lt !== null && typeof lt.then == "function" && lt.then(F, L);
    } catch (ft) {
      L(ft);
    } finally {
      W !== null && at.types !== null && (W.types = at.types), _.T = W;
    }
  }, vt.unstable_useCacheRefresh = function() {
    return _.H.useCacheRefresh();
  }, vt.use = function(j) {
    return _.H.use(j);
  }, vt.useActionState = function(j, W, at) {
    return _.H.useActionState(j, W, at);
  }, vt.useCallback = function(j, W) {
    return _.H.useCallback(j, W);
  }, vt.useContext = function(j) {
    return _.H.useContext(j);
  }, vt.useDebugValue = function() {
  }, vt.useDeferredValue = function(j, W) {
    return _.H.useDeferredValue(j, W);
  }, vt.useEffect = function(j, W) {
    return _.H.useEffect(j, W);
  }, vt.useEffectEvent = function(j) {
    return _.H.useEffectEvent(j);
  }, vt.useId = function() {
    return _.H.useId();
  }, vt.useImperativeHandle = function(j, W, at) {
    return _.H.useImperativeHandle(j, W, at);
  }, vt.useInsertionEffect = function(j, W) {
    return _.H.useInsertionEffect(j, W);
  }, vt.useLayoutEffect = function(j, W) {
    return _.H.useLayoutEffect(j, W);
  }, vt.useMemo = function(j, W) {
    return _.H.useMemo(j, W);
  }, vt.useOptimistic = function(j, W) {
    return _.H.useOptimistic(j, W);
  }, vt.useReducer = function(j, W, at) {
    return _.H.useReducer(j, W, at);
  }, vt.useRef = function(j) {
    return _.H.useRef(j);
  }, vt.useState = function(j) {
    return _.H.useState(j);
  }, vt.useSyncExternalStore = function(j, W, at) {
    return _.H.useSyncExternalStore(
      j,
      W,
      at
    );
  }, vt.useTransition = function() {
    return _.H.useTransition();
  }, vt.version = "19.2.8", vt;
}
var Df;
function db() {
  return Df || (Df = 1, qs.exports = ub()), qs.exports;
}
var H = db();
const ep = /* @__PURE__ */ Oc(H), fb = /* @__PURE__ */ Cc({
  __proto__: null,
  default: ep
}, [H]);
//! "react" as the runtime bundles it, for its own code, the stock screens and every screen's `react` import: React
//! itself, with `useEffect` and `useLayoutEffect` run through `measured` (`dom.mjs`), so an effect that measures a
//! box the engine has not laid out yet runs again once it has (layout readback).
const mb = ep ?? fb;
function bt(n, a) {
  return H.useEffect(Im(n), a);
}
function Da(n, a) {
  return H.useLayoutEffect(Im(n), a);
}
const pb = /* @__PURE__ */ Cc({
  __proto__: null,
  default: mb,
  useEffect: bt,
  useLayoutEffect: Da
}, [H]);
var Ls = { exports: {} }, tr = {};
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
function hb() {
  if (Hf) return tr;
  Hf = 1;
  var n = Symbol.for("react.transitional.element"), a = Symbol.for("react.fragment");
  function r(i, o, c) {
    var f = null;
    if (c !== void 0 && (f = "" + c), o.key !== void 0 && (f = "" + o.key), "key" in o) {
      c = {};
      for (var d in o)
        d !== "key" && (c[d] = o[d]);
    } else c = o;
    return o = c.ref, {
      $$typeof: n,
      type: i,
      key: f,
      ref: o !== void 0 ? o : null,
      props: c
    };
  }
  return tr.Fragment = a, tr.jsx = r, tr.jsxs = r, tr;
}
var Bf;
function gb() {
  return Bf || (Bf = 1, Ls.exports = hb()), Ls.exports;
}
var P = gb();
const bb = /* @__PURE__ */ Oc(P), T2 = /* @__PURE__ */ Cc({
  __proto__: null,
  default: bb
}, [P]);
var Gs = { exports: {} }, Ys = { exports: {} };
const vb = /* @__PURE__ */ cb(pb);
var Vs = { exports: {} }, Qs = {};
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
function yb() {
  return Uf || (Uf = 1, (function(n) {
    function a(A, B) {
      var J = A.length;
      A.push(B);
      t: for (; 0 < J; ) {
        var L = J - 1 >>> 1, V = A[L];
        if (0 < o(V, B))
          A[L] = B, A[J] = V, J = L;
        else break t;
      }
    }
    function r(A) {
      return A.length === 0 ? null : A[0];
    }
    function i(A) {
      if (A.length === 0) return null;
      var B = A[0], J = A.pop();
      if (J !== B) {
        A[0] = J;
        t: for (var L = 0, V = A.length, j = V >>> 1; L < j; ) {
          var W = 2 * (L + 1) - 1, at = A[W], lt = W + 1, ut = A[lt];
          if (0 > o(at, J))
            lt < V && 0 > o(ut, at) ? (A[L] = ut, A[lt] = J, L = lt) : (A[L] = at, A[W] = J, L = W);
          else if (lt < V && 0 > o(ut, J))
            A[L] = ut, A[lt] = J, L = lt;
          else break t;
        }
      }
      return B;
    }
    function o(A, B) {
      var J = A.sortIndex - B.sortIndex;
      return J !== 0 ? J : A.id - B.id;
    }
    if (n.unstable_now = void 0, typeof performance == "object" && typeof performance.now == "function") {
      var c = performance;
      n.unstable_now = function() {
        return c.now();
      };
    } else {
      var f = Date, d = f.now();
      n.unstable_now = function() {
        return f.now() - d;
      };
    }
    var p = [], g = [], y = 1, v = null, h = 3, S = !1, M = !1, N = !1, C = !1, G = typeof setTimeout == "function" ? setTimeout : null, E = typeof clearTimeout == "function" ? clearTimeout : null, D = typeof setImmediate < "u" ? setImmediate : null;
    function X(A) {
      for (var B = r(g); B !== null; ) {
        if (B.callback === null) i(g);
        else if (B.startTime <= A)
          i(g), B.sortIndex = B.expirationTime, a(p, B);
        else break;
        B = r(g);
      }
    }
    function Z(A) {
      if (N = !1, X(A), !M)
        if (r(p) !== null)
          M = !0, F || (F = !0, T());
        else {
          var B = r(g);
          B !== null && R(Z, B.startTime - A);
        }
    }
    var F = !1, _ = -1, b = 5, x = -1;
    function z() {
      return C ? !0 : !(n.unstable_now() - x < b);
    }
    function k() {
      if (C = !1, F) {
        var A = n.unstable_now();
        x = A;
        var B = !0;
        try {
          t: {
            M = !1, N && (N = !1, E(_), _ = -1), S = !0;
            var J = h;
            try {
              e: {
                for (X(A), v = r(p); v !== null && !(v.expirationTime > A && z()); ) {
                  var L = v.callback;
                  if (typeof L == "function") {
                    v.callback = null, h = v.priorityLevel;
                    var V = L(
                      v.expirationTime <= A
                    );
                    if (A = n.unstable_now(), typeof V == "function") {
                      v.callback = V, X(A), B = !0;
                      break e;
                    }
                    v === r(p) && i(p), X(A);
                  } else i(p);
                  v = r(p);
                }
                if (v !== null) B = !0;
                else {
                  var j = r(g);
                  j !== null && R(
                    Z,
                    j.startTime - A
                  ), B = !1;
                }
              }
              break t;
            } finally {
              v = null, h = J, S = !1;
            }
            B = void 0;
          }
        } finally {
          B ? T() : F = !1;
        }
      }
    }
    var T;
    if (typeof D == "function")
      T = function() {
        D(k);
      };
    else if (typeof MessageChannel < "u") {
      var q = new MessageChannel(), $ = q.port2;
      q.port1.onmessage = k, T = function() {
        $.postMessage(null);
      };
    } else
      T = function() {
        G(k, 0);
      };
    function R(A, B) {
      _ = G(function() {
        A(n.unstable_now());
      }, B);
    }
    n.unstable_IdlePriority = 5, n.unstable_ImmediatePriority = 1, n.unstable_LowPriority = 4, n.unstable_NormalPriority = 3, n.unstable_Profiling = null, n.unstable_UserBlockingPriority = 2, n.unstable_cancelCallback = function(A) {
      A.callback = null;
    }, n.unstable_forceFrameRate = function(A) {
      0 > A || 125 < A ? console.error(
        "forceFrameRate takes a positive int between 0 and 125, forcing frame rates higher than 125 fps is not supported"
      ) : b = 0 < A ? Math.floor(1e3 / A) : 5;
    }, n.unstable_getCurrentPriorityLevel = function() {
      return h;
    }, n.unstable_next = function(A) {
      switch (h) {
        case 1:
        case 2:
        case 3:
          var B = 3;
          break;
        default:
          B = h;
      }
      var J = h;
      h = B;
      try {
        return A();
      } finally {
        h = J;
      }
    }, n.unstable_requestPaint = function() {
      C = !0;
    }, n.unstable_runWithPriority = function(A, B) {
      switch (A) {
        case 1:
        case 2:
        case 3:
        case 4:
        case 5:
          break;
        default:
          A = 3;
      }
      var J = h;
      h = A;
      try {
        return B();
      } finally {
        h = J;
      }
    }, n.unstable_scheduleCallback = function(A, B, J) {
      var L = n.unstable_now();
      switch (typeof J == "object" && J !== null ? (J = J.delay, J = typeof J == "number" && 0 < J ? L + J : L) : J = L, A) {
        case 1:
          var V = -1;
          break;
        case 2:
          V = 250;
          break;
        case 5:
          V = 1073741823;
          break;
        case 4:
          V = 1e4;
          break;
        default:
          V = 5e3;
      }
      return V = J + V, A = {
        id: y++,
        callback: B,
        priorityLevel: A,
        startTime: J,
        expirationTime: V,
        sortIndex: -1
      }, J > L ? (A.sortIndex = J, a(g, A), r(p) === null && A === r(g) && (N ? (E(_), _ = -1) : N = !0, R(Z, J - L))) : (A.sortIndex = V, a(p, A), M || S || (M = !0, F || (F = !0, T()))), A;
    }, n.unstable_shouldYield = z, n.unstable_wrapCallback = function(A) {
      var B = h;
      return function() {
        var J = h;
        h = B;
        try {
          return A.apply(this, arguments);
        } finally {
          h = J;
        }
      };
    }, n.unstable_recoverFromCut = function() {
      !S && !F || (S = !1, v = null, M = !1, F = !1, r(p) !== null && (M = !0, F = !0, T()));
    };
  })(Qs)), Qs;
}
var qf;
function np() {
  return qf || (qf = 1, Vs.exports = yb()), Vs.exports;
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
function xb() {
  return Lf || (Lf = 1, (function(n) {
    n.exports = function(a) {
      function r(t, e, l, s) {
        return new Wh(t, e, l, s);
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
      function c(t) {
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
        if (c(t) !== t)
          throw Error(o(188));
      }
      function d(t) {
        var e = t.alternate;
        if (!e) {
          if (e = c(t), e === null) throw Error(o(188));
          return e !== t ? null : t;
        }
        for (var l = t, s = e; ; ) {
          var u = l.return;
          if (u === null) break;
          var m = u.alternate;
          if (m === null) {
            if (s = u.return, s !== null) {
              l = s;
              continue;
            }
            break;
          }
          if (u.child === m.child) {
            for (m = u.child; m; ) {
              if (m === l) return f(u), t;
              if (m === s) return f(u), e;
              m = m.sibling;
            }
            throw Error(o(188));
          }
          if (l.return !== s.return) l = u, s = m;
          else {
            for (var w = !1, O = u.child; O; ) {
              if (O === l) {
                w = !0, l = u, s = m;
                break;
              }
              if (O === s) {
                w = !0, s = u, l = m;
                break;
              }
              O = O.sibling;
            }
            if (!w) {
              for (O = m.child; O; ) {
                if (O === l) {
                  w = !0, l = m, s = u;
                  break;
                }
                if (O === s) {
                  w = !0, s = m, l = u;
                  break;
                }
                O = O.sibling;
              }
              if (!w) throw Error(o(189));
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
      function g(t) {
        var e = t.tag;
        if (e === 5 || e === 26 || e === 27 || e === 6) return t;
        for (t = t.child; t !== null; ) {
          if (t.tag !== 4 && (e = g(t), e !== null))
            return e;
          t = t.sibling;
        }
        return null;
      }
      function y(t) {
        return t === null || typeof t != "object" ? null : (t = Zd && t[Zd] || t["@@iterator"], typeof t == "function" ? t : null);
      }
      function v(t) {
        if (t == null) return null;
        if (typeof t == "function")
          return t.$$typeof === tg ? null : t.displayName || t.name || null;
        if (typeof t == "string") return t;
        switch (t) {
          case Va:
            return "Fragment";
          case rs:
            return "Profiler";
          case Kd:
            return "StrictMode";
          case os:
            return "Suspense";
          case ss:
            return "SuspenseList";
          case us:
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
            case is:
              var e = t.render;
              return t = t.displayName, t || (t = e.displayName || e.name || "", t = t !== "" ? "ForwardRef(" + t + ")" : "ForwardRef"), t;
            case cs:
              return e = t.displayName || null, e !== null ? e : v(t.type) || "Memo";
            case Zn:
              e = t._payload, t = t._init;
              try {
                return v(t(e));
              } catch {
              }
          }
        return null;
      }
      function h(t) {
        return { current: t };
      }
      function S(t) {
        0 > Xa || (t.current = gs[Xa], gs[Xa] = null, Xa--);
      }
      function M(t, e) {
        Xa++, gs[Xa] = t.current, t.current = e;
      }
      function N(t) {
        return t >>>= 0, t === 0 ? 32 : 31 - (T0(t) / C0 | 0) | 0;
      }
      function C(t) {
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
      function G(t, e, l) {
        var s = t.pendingLanes;
        if (s === 0) return 0;
        var u = 0, m = t.suspendedLanes, w = t.pingedLanes;
        t = t.warmLanes;
        var O = s & 134217727;
        return O !== 0 ? (s = O & ~m, s !== 0 ? u = C(s) : (w &= O, w !== 0 ? u = C(w) : l || (l = O & ~t, l !== 0 && (u = C(l))))) : (O = s & ~m, O !== 0 ? u = C(O) : w !== 0 ? u = C(w) : l || (l = s & ~t, l !== 0 && (u = C(l)))), u === 0 ? 0 : e !== 0 && e !== u && (e & m) === 0 && (m = u & -u, l = e & -e, m >= l || m === 32 && (l & 4194048) !== 0) ? e : u;
      }
      function E(t, e) {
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
      function X() {
        var t = Pr;
        return Pr <<= 1, (Pr & 62914560) === 0 && (Pr = 4194304), t;
      }
      function Z(t) {
        for (var e = [], l = 0; 31 > l; l++) e.push(t);
        return e;
      }
      function F(t, e) {
        t.pendingLanes |= e, e !== 268435456 && (t.suspendedLanes = 0, t.pingedLanes = 0, t.warmLanes = 0);
      }
      function _(t, e, l, s, u, m) {
        var w = t.pendingLanes;
        t.pendingLanes = l, t.suspendedLanes = 0, t.pingedLanes = 0, t.warmLanes = 0, t.expiredLanes &= l, t.entangledLanes &= l, t.errorRecoveryDisabledLanes &= l, t.shellSuspendCounter = 0;
        var O = t.entanglements, K = t.expirationTimes, I = t.hiddenUpdates;
        for (l = w & ~l; 0 < l; ) {
          var nt = 31 - De(l), tt = 1 << nt;
          O[nt] = 0, K[nt] = -1;
          var it = I[nt];
          if (it !== null)
            for (I[nt] = null, nt = 0; nt < it.length; nt++) {
              var xt = it[nt];
              xt !== null && (xt.lane &= -536870913);
            }
          l &= ~tt;
        }
        s !== 0 && b(t, s, 0), m !== 0 && u === 0 && t.tag !== 0 && (t.suspendedLanes |= m & ~(w & ~e));
      }
      function b(t, e, l) {
        t.pendingLanes |= e, t.suspendedLanes &= ~e;
        var s = 31 - De(e);
        t.entangledLanes |= e, t.entanglements[s] = t.entanglements[s] | 1073741824 | l & 261930;
      }
      function x(t, e) {
        var l = t.entangledLanes |= e;
        for (t = t.entanglements; l; ) {
          var s = 31 - De(l), u = 1 << s;
          u & e | t[s] & e && (t[s] |= e), l &= ~u;
        }
      }
      function z(t, e) {
        var l = e & -e;
        return l = (l & 42) !== 0 ? 1 : k(l), (l & (t.suspendedLanes | e)) !== 0 ? 0 : l;
      }
      function k(t) {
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
      function T(t) {
        return t &= -t, 2 < t ? 8 < t ? (t & 134217727) !== 0 ? 32 : 268435456 : 8 : 2;
      }
      function q(t) {
        if (typeof R0 == "function" && D0(t), He && typeof He.setStrictMode == "function")
          try {
            He.setStrictMode(Gl, t);
          } catch {
          }
      }
      function $(t, e) {
        return t === e && (t !== 0 || 1 / t === 1 / e) || t !== t && e !== e;
      }
      function R(t) {
        if (ys === void 0)
          try {
            throw Error();
          } catch (l) {
            var e = l.stack.trim().match(/\n( *(at )?)/);
            ys = e && e[1] || "", xf = -1 < l.stack.indexOf(`
    at`) ? " (<anonymous>)" : -1 < l.stack.indexOf("@") ? "@unknown:0:0" : "";
          }
        return `
` + ys + t + xf;
      }
      function A(t, e) {
        if (!t || xs) return "";
        xs = !0;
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
          var u = Object.getOwnPropertyDescriptor(
            s.DetermineComponentFrameRoot,
            "name"
          );
          u && u.configurable && Object.defineProperty(
            s.DetermineComponentFrameRoot,
            "name",
            { value: "DetermineComponentFrameRoot" }
          );
          var m = s.DetermineComponentFrameRoot(), w = m[0], O = m[1];
          if (w && O) {
            var K = w.split(`
`), I = O.split(`
`);
            for (u = s = 0; s < K.length && !K[s].includes("DetermineComponentFrameRoot"); )
              s++;
            for (; u < I.length && !I[u].includes(
              "DetermineComponentFrameRoot"
            ); )
              u++;
            if (s === K.length || u === I.length)
              for (s = K.length - 1, u = I.length - 1; 1 <= s && 0 <= u && K[s] !== I[u]; )
                u--;
            for (; 1 <= s && 0 <= u; s--, u--)
              if (K[s] !== I[u]) {
                if (s !== 1 || u !== 1)
                  do
                    if (s--, u--, 0 > u || K[s] !== I[u]) {
                      var nt = `
` + K[s].replace(" at new ", " at ");
                      return t.displayName && nt.includes("<anonymous>") && (nt = nt.replace("<anonymous>", t.displayName)), nt;
                    }
                  while (1 <= s && 0 <= u);
                break;
              }
          }
        } finally {
          xs = !1, Error.prepareStackTrace = l;
        }
        return (l = t ? t.displayName || t.name : "") ? R(l) : "";
      }
      function B(t, e) {
        switch (t.tag) {
          case 26:
          case 27:
          case 5:
            return R(t.type);
          case 16:
            return R("Lazy");
          case 13:
            return t.child !== e && e !== null ? R("Suspense Fallback") : R("Suspense");
          case 19:
            return R("SuspenseList");
          case 0:
          case 15:
            return A(t.type, !1);
          case 11:
            return A(t.type.render, !1);
          case 1:
            return A(t.type, !0);
          case 31:
            return R("Activity");
          default:
            return "";
        }
      }
      function J(t) {
        try {
          var e = "", l = null;
          do
            e += B(t, l), l = t, t = t.return;
          while (t);
          return e;
        } catch (s) {
          return `
Error generating stack: ` + s.message + `
` + s.stack;
        }
      }
      function L(t, e) {
        if (typeof t == "object" && t !== null) {
          var l = wf.get(t);
          return l !== void 0 ? l : (e = {
            value: t,
            source: e,
            stack: J(e)
          }, wf.set(t, e), e);
        }
        return {
          value: t,
          source: e,
          stack: J(e)
        };
      }
      function V(t, e) {
        Ja[Wa++] = Yl, Ja[Wa++] = ei, ei = t, Yl = e;
      }
      function j(t, e, l) {
        Ve[Qe++] = pn, Ve[Qe++] = hn, Ve[Qe++] = Jn, Jn = t;
        var s = pn;
        t = hn;
        var u = 32 - De(s) - 1;
        s &= ~(1 << u), l += 1;
        var m = 32 - De(e) + u;
        if (30 < m) {
          var w = u - u % 5;
          m = (s & (1 << w) - 1).toString(32), s >>= w, u -= w, pn = 1 << 32 - De(e) + u | l << u | s, hn = m + t;
        } else
          pn = 1 << m | l << u | s, hn = t;
      }
      function W(t) {
        t.return !== null && (V(t, 1), j(t, 1, 0));
      }
      function at(t) {
        for (; t === ei; )
          ei = Ja[--Wa], Ja[Wa] = null, Yl = Ja[--Wa], Ja[Wa] = null;
        for (; t === Jn; )
          Jn = Ve[--Qe], Ve[Qe] = null, hn = Ve[--Qe], Ve[Qe] = null, pn = Ve[--Qe], Ve[Qe] = null;
      }
      function lt(t, e) {
        Ve[Qe++] = pn, Ve[Qe++] = hn, Ve[Qe++] = Jn, pn = e.id, hn = e.overflow, Jn = t;
      }
      function ut(t, e) {
        M(Wn, e), M(Vl, t), M(fe, null), t = ag(e), S(fe), M(fe, t);
      }
      function ft() {
        S(fe), S(Vl), S(Wn);
      }
      function St(t) {
        t.memoizedState !== null && M(ni, t);
        var e = fe.current, l = lg(e, t.type);
        e !== l && (M(Vl, t), M(fe, l));
      }
      function $t(t) {
        Vl.current === t && (S(fe), S(Vl)), ni.current === t && (S(ni), En ? ka._currentValue = Qa : ka._currentValue2 = Qa);
      }
      function gt(t) {
        var e = Error(
          o(
            418,
            1 < arguments.length && arguments[1] !== void 0 && arguments[1] ? "text" : "HTML",
            ""
          )
        );
        throw ma(L(e, t)), ws;
      }
      function on(t, e) {
        if (!xe) throw Error(o(175));
        l0(
          t.stateNode,
          t.type,
          t.memoizedProps,
          e,
          t
        ) || gt(t, !0);
      }
      function sn(t) {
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
        if (!Ct) return sn(t), Ct = !0, !1;
        var e = t.tag;
        if (re ? e !== 3 && e !== 27 && (e !== 5 || of(t.type) && !$r(t.type, t.memoizedProps)) && Gt && gt(t) : e !== 3 && (e !== 5 || of(t.type) && !$r(t.type, t.memoizedProps)) && Gt && gt(t), sn(t), e === 13) {
          if (!xe) throw Error(o(316));
          if (t = t.memoizedState, t = t !== null ? t.dehydrated : null, !t) throw Error(o(317));
          Gt = c0(t);
        } else if (e === 31) {
          if (t = t.memoizedState, t = t !== null ? t.dehydrated : null, !t) throw Error(o(317));
          Gt = s0(t);
        } else
          Gt = re && e === 27 ? Jg(
            t.type,
            Gt
          ) : me ? rf(t.stateNode) : null;
        return !0;
      }
      function Me() {
        xe && (Gt = me = null, Ct = !1);
      }
      function cn() {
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
        En ? (M(ai, e._currentValue), e._currentValue = l) : (M(ai, e._currentValue2), e._currentValue2 = l);
      }
      function $e(t) {
        var e = ai.current;
        En ? t._currentValue = e : t._currentValue2 = e, S(ai);
      }
      function pa(t, e, l) {
        for (; t !== null; ) {
          var s = t.alternate;
          if ((t.childLanes & e) !== e ? (t.childLanes |= e, s !== null && (s.childLanes |= e)) : s !== null && (s.childLanes & e) !== e && (s.childLanes |= e), t === l) break;
          t = t.return;
        }
      }
      function _l(t, e, l, s) {
        var u = t.child;
        for (u !== null && (u.return = t); u !== null; ) {
          var m = u.dependencies;
          if (m !== null) {
            var w = u.child;
            m = m.firstContext;
            t: for (; m !== null; ) {
              var O = m;
              m = u;
              for (var K = 0; K < e.length; K++)
                if (O.context === e[K]) {
                  m.lanes |= l, O = m.alternate, O !== null && (O.lanes |= l), pa(
                    m.return,
                    l,
                    t
                  ), s || (w = null);
                  break t;
                }
              m = O.next;
            }
          } else if (u.tag === 18) {
            if (w = u.return, w === null) throw Error(o(341));
            w.lanes |= l, m = w.alternate, m !== null && (m.lanes |= l), pa(w, l, t), w = null;
          } else w = u.child;
          if (w !== null) w.return = u;
          else
            for (w = u; w !== null; ) {
              if (w === t) {
                w = null;
                break;
              }
              if (u = w.sibling, u !== null) {
                u.return = w.return, w = u;
                break;
              }
              w = w.return;
            }
          u = w;
        }
      }
      function Hn(t, e, l, s) {
        t = null;
        for (var u = e, m = !1; u !== null; ) {
          if (!m) {
            if ((u.flags & 524288) !== 0) m = !0;
            else if ((u.flags & 262144) !== 0) break;
          }
          if (u.tag === 10) {
            var w = u.alternate;
            if (w === null) throw Error(o(387));
            if (w = w.memoizedProps, w !== null) {
              var O = u.type;
              Be(u.pendingProps.value, w.value) || (t !== null ? t.push(O) : t = [O]);
            }
          } else if (u === ni.current) {
            if (w = u.alternate, w === null) throw Error(o(387));
            w.memoizedState.memoizedState !== u.memoizedState.memoizedState && (t !== null ? t.push(ka) : t = [ka]);
          }
          u = u.return;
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
      function un(t) {
        Sa = t, Nn = null, t = t.dependencies, t !== null && (t.firstContext = null);
      }
      function Zt(t) {
        return Fe(Sa, t);
      }
      function dn(t, e) {
        return Sa === null && un(t), Fe(t, e);
      }
      function Fe(t, e) {
        var l = En ? e._currentValue : e._currentValue2;
        if (e = { context: e, memoizedValue: l, next: null }, Nn === null) {
          if (t === null) throw Error(o(308));
          Nn = e, t.dependencies = { lanes: 0, firstContext: e }, t.flags |= 524288;
        } else Nn = Nn.next = e;
        return l;
      }
      function Bn() {
        return {
          controller: new B0(),
          data: /* @__PURE__ */ new Map(),
          refCount: 0
        };
      }
      function Un(t) {
        t.refCount--, t.refCount === 0 && U0(q0, function() {
          t.controller.abort();
        });
      }
      function Ba() {
      }
      function Ye(t) {
        t !== $a && t.next === null && ($a === null ? li = $a = t : $a = $a.next = t), ri = !0, _s || (_s = !0, ao());
      }
      function Ae(t, e) {
        if (!ks && ri) {
          ks = !0;
          do
            for (var l = !1, s = li; s !== null; ) {
              if (t !== 0) {
                var u = s.pendingLanes;
                if (u === 0) var m = 0;
                else {
                  var w = s.suspendedLanes, O = s.pingedLanes;
                  m = (1 << 31 - De(42 | t) + 1) - 1, m &= u & ~(w & ~O), m = m & 201326741 ? m & 201326741 | 1 : m ? m | 2 : 0;
                }
                m !== 0 && (l = !0, _r(s, m));
              } else
                m = Tt, m = G(
                  s,
                  s === Bt ? m : 0,
                  s.cancelPendingCommit !== null || s.timeoutHandle !== _a
                ), (m & 3) === 0 || E(s, m) || (l = !0, _r(s, m));
              s = s.next;
            }
          while (l);
          ks = !1;
        }
      }
      function vr() {
        yr();
      }
      function yr() {
        ri = _s = !1;
        var t = 0;
        Ea !== 0 && mg() && (t = Ea);
        for (var e = Ne(), l = null, s = li; s !== null; ) {
          var u = s.next, m = xr(s, e);
          m === 0 ? (s.next = null, l === null ? li = u : l.next = u, u === null && ($a = l)) : (l = s, (t !== 0 || (m & 3) !== 0) && (ri = !0)), s = u;
        }
        ie !== 0 && ie !== 5 || Ae(t), Ea !== 0 && (Ea = 0);
      }
      function xr(t, e) {
        for (var l = t.suspendedLanes, s = t.pingedLanes, u = t.expirationTimes, m = t.pendingLanes & -62914561; 0 < m; ) {
          var w = 31 - De(m), O = 1 << w, K = u[w];
          K === -1 ? ((O & l) === 0 || (O & s) !== 0) && (u[w] = D(O, e)) : K <= e && (t.expiredLanes |= O), m &= ~O;
        }
        if (e = Bt, l = Tt, l = G(
          t,
          t === e ? l : 0,
          t.cancelPendingCommit !== null || t.timeoutHandle !== _a
        ), s = t.callbackNode, l === 0 || t === e && (Rt === 2 || Rt === 9) || t.cancelPendingCommit !== null)
          return s !== null && s !== null && bs(s), t.callbackNode = null, t.callbackPriority = 0;
        if ((l & 3) === 0 || E(t, l)) {
          if (e = l & -l, e === t.callbackPriority) return e;
          switch (s !== null && bs(s), T(l)) {
            case 2:
            case 8:
              l = j0;
              break;
            case 32:
              l = vs;
              break;
            case 268435456:
              l = O0;
              break;
            default:
              l = vs;
          }
          return s = wr.bind(null, t), l = ti(l, s), t.callbackPriority = e, t.callbackNode = l, e;
        }
        return s !== null && s !== null && bs(s), t.callbackPriority = 2, t.callbackNode = null, 2;
      }
      function wr(t, e) {
        if (ie !== 0 && ie !== 5)
          return t.callbackNode = null, t.callbackPriority = 0, null;
        var l = t.callbackNode;
        if (Bl() && t.callbackNode !== l)
          return null;
        var s = Tt;
        return s = G(
          t,
          t === Bt ? s : 0,
          t.cancelPendingCommit !== null || t.timeoutHandle !== _a
        ), s === 0 ? null : (xd(t, s, e), xr(t, Ne()), t.callbackNode != null && t.callbackNode === l ? wr.bind(null, t) : null);
      }
      function _r(t, e) {
        if (Bl()) return null;
        xd(t, e, !0);
      }
      function ao() {
        xg ? wg(function() {
          (zt & 6) !== 0 ? ti(
            vf,
            vr
          ) : yr();
        }) : ti(
          vf,
          vr
        );
      }
      function kl() {
        if (Ea === 0) {
          var t = Fa;
          t === 0 && (t = Fr, Fr <<= 1, (Fr & 261888) === 0 && (Fr = 256)), Ea = t;
        }
        return Ea;
      }
      function lo(t, e) {
        if (Ql === null) {
          var l = Ql = [];
          Ss = 0, Fa = kl(), Ia = {
            status: "pending",
            value: void 0,
            then: function(s) {
              l.push(s);
            }
          };
        }
        return Ss++, e.then(kr, kr), e;
      }
      function kr() {
        if (--Ss === 0 && Ql !== null) {
          Ia !== null && (Ia.status = "fulfilled");
          var t = Ql;
          Ql = null, Fa = 0, Ia = null;
          for (var e = 0; e < t.length; e++) (0, t[e])();
        }
      }
      function ro(t, e) {
        var l = [], s = {
          status: "pending",
          value: null,
          reason: null,
          then: function(u) {
            l.push(u);
          }
        };
        return t.then(
          function() {
            s.status = "fulfilled", s.value = e;
            for (var u = 0; u < l.length; u++) (0, l[u])(e);
          },
          function(u) {
            for (s.status = "rejected", s.reason = u, u = 0; u < l.length; u++)
              (0, l[u])(void 0);
          }
        ), s;
      }
      function Sl() {
        var t = za.current;
        return t !== null ? t : Bt.pooledCache;
      }
      function ga(t, e) {
        e === null ? M(za, za.current) : M(za, e.pool);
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
          var u = l[s];
          if (!H0.call(e, u) || !Be(t[u], e[u]))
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
                    var u = e;
                    u.status = "fulfilled", u.value = s;
                  }
                },
                function(s) {
                  if (e.status === "pending") {
                    var u = e;
                    u.status = "rejected", u.reason = s;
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
        if (t === Pa || t === ii)
          throw Error(o(483));
      }
      function Sr(t) {
        var e = Kl;
        return Kl += 1, tl === null && (tl = []), Lt(tl, t, e);
      }
      function El(t, e) {
        e = e.props.ref, t.ref = e !== void 0 ? e : null;
      }
      function Er(t, e) {
        throw e.$$typeof === Ih ? Error(o(525)) : (t = Object.prototype.toString.call(e), Error(
          o(
            31,
            t === "[object Object]" ? "object with keys {" + Object.keys(e).join(", ") + "}" : t
          )
        ));
      }
      function Kc(t) {
        function e(Y, U) {
          if (t) {
            var Q = Y.deletions;
            Q === null ? (Y.deletions = [U], Y.flags |= 16) : Q.push(U);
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
        function u(Y, U) {
          return Y = Sn(Y, U), Y.index = 0, Y.sibling = null, Y;
        }
        function m(Y, U, Q) {
          return Y.index = Q, t ? (Q = Y.alternate, Q !== null ? (Q = Q.index, Q < U ? (Y.flags |= 67108866, U) : Q) : (Y.flags |= 67108866, U)) : (Y.flags |= 1048576, U);
        }
        function w(Y) {
          return t && Y.alternate === null && (Y.flags |= 67108866), Y;
        }
        function O(Y, U, Q, et) {
          return U === null || U.tag !== 6 ? (U = es(Q, Y.mode, et), U.return = Y, U) : (U = u(U, Q), U.return = Y, U);
        }
        function K(Y, U, Q, et) {
          var pt = Q.type;
          return pt === Va ? nt(
            Y,
            U,
            Q.props.children,
            et,
            Q.key
          ) : U !== null && (U.elementType === pt || typeof pt == "object" && pt !== null && pt.$$typeof === Zn && Ee(pt) === U.type) ? (U = u(U, Q.props), El(U, Q), U.return = Y, U) : (U = Zr(
            Q.type,
            Q.key,
            Q.props,
            null,
            Y.mode,
            et
          ), El(U, Q), U.return = Y, U);
        }
        function I(Y, U, Q, et) {
          return U === null || U.tag !== 4 || U.stateNode.containerInfo !== Q.containerInfo || U.stateNode.implementation !== Q.implementation ? (U = ns(Q, Y.mode, et), U.return = Y, U) : (U = u(U, Q.children || []), U.return = Y, U);
        }
        function nt(Y, U, Q, et, pt) {
          return U === null || U.tag !== 7 ? (U = wa(
            Q,
            Y.mode,
            et,
            pt
          ), U.return = Y, U) : (U = u(U, Q), U.return = Y, U);
        }
        function tt(Y, U, Q) {
          if (typeof U == "string" && U !== "" || typeof U == "number" || typeof U == "bigint")
            return U = es(
              "" + U,
              Y.mode,
              Q
            ), U.return = Y, U;
          if (typeof U == "object" && U !== null) {
            switch (U.$$typeof) {
              case Jr:
                return Q = Zr(
                  U.type,
                  U.key,
                  U.props,
                  null,
                  Y.mode,
                  Q
                ), El(Q, U), Q.return = Y, Q;
              case Ya:
                return U = ns(
                  U,
                  Y.mode,
                  Q
                ), U.return = Y, U;
              case Zn:
                return U = Ee(U), tt(Y, U, Q);
            }
            if (Wr(U) || y(U))
              return U = wa(
                U,
                Y.mode,
                Q,
                null
              ), U.return = Y, U;
            if (typeof U.then == "function")
              return tt(Y, Sr(U), Q);
            if (U.$$typeof === Xn)
              return tt(
                Y,
                dn(Y, U),
                Q
              );
            Er(Y, U);
          }
          return null;
        }
        function it(Y, U, Q, et) {
          var pt = U !== null ? U.key : null;
          if (typeof Q == "string" && Q !== "" || typeof Q == "number" || typeof Q == "bigint")
            return pt !== null ? null : O(Y, U, "" + Q, et);
          if (typeof Q == "object" && Q !== null) {
            switch (Q.$$typeof) {
              case Jr:
                return Q.key === pt ? K(Y, U, Q, et) : null;
              case Ya:
                return Q.key === pt ? I(Y, U, Q, et) : null;
              case Zn:
                return Q = Ee(Q), it(Y, U, Q, et);
            }
            if (Wr(Q) || y(Q))
              return pt !== null ? null : nt(Y, U, Q, et, null);
            if (typeof Q.then == "function")
              return it(
                Y,
                U,
                Sr(Q),
                et
              );
            if (Q.$$typeof === Xn)
              return it(
                Y,
                U,
                dn(Y, Q),
                et
              );
            Er(Y, Q);
          }
          return null;
        }
        function xt(Y, U, Q, et, pt) {
          if (typeof et == "string" && et !== "" || typeof et == "number" || typeof et == "bigint")
            return Y = Y.get(Q) || null, O(U, Y, "" + et, pt);
          if (typeof et == "object" && et !== null) {
            switch (et.$$typeof) {
              case Jr:
                return Y = Y.get(
                  et.key === null ? Q : et.key
                ) || null, K(U, Y, et, pt);
              case Ya:
                return Y = Y.get(
                  et.key === null ? Q : et.key
                ) || null, I(U, Y, et, pt);
              case Zn:
                return et = Ee(et), xt(
                  Y,
                  U,
                  Q,
                  et,
                  pt
                );
            }
            if (Wr(et) || y(et))
              return Y = Y.get(Q) || null, nt(U, Y, et, pt, null);
            if (typeof et.then == "function")
              return xt(
                Y,
                U,
                Q,
                Sr(et),
                pt
              );
            if (et.$$typeof === Xn)
              return xt(
                Y,
                U,
                Q,
                dn(U, et),
                pt
              );
            Er(U, et);
          }
          return null;
        }
        function pe(Y, U, Q, et) {
          for (var pt = null, Vt = null, ht = U, At = U = 0, ue = null; ht !== null && At < Q.length; At++) {
            ht.index > At ? (ue = ht, ht = null) : ue = ht.sibling;
            var jt = it(
              Y,
              ht,
              Q[At],
              et
            );
            if (jt === null) {
              ht === null && (ht = ue);
              break;
            }
            t && ht && jt.alternate === null && e(Y, ht), U = m(jt, U, At), Vt === null ? pt = jt : Vt.sibling = jt, Vt = jt, ht = ue;
          }
          if (At === Q.length)
            return l(Y, ht), Ct && V(Y, At), pt;
          if (ht === null) {
            for (; At < Q.length; At++)
              ht = tt(Y, Q[At], et), ht !== null && (U = m(
                ht,
                U,
                At
              ), Vt === null ? pt = ht : Vt.sibling = ht, Vt = ht);
            return Ct && V(Y, At), pt;
          }
          for (ht = s(ht); At < Q.length; At++)
            ue = xt(
              ht,
              Y,
              At,
              Q[At],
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
          }), Ct && V(Y, At), pt;
        }
        function Il(Y, U, Q, et) {
          if (Q == null) throw Error(o(151));
          for (var pt = null, Vt = null, ht = U, At = U = 0, ue = null, jt = Q.next(); ht !== null && !jt.done; At++, jt = Q.next()) {
            ht.index > At ? (ue = ht, ht = null) : ue = ht.sibling;
            var na = it(Y, ht, jt.value, et);
            if (na === null) {
              ht === null && (ht = ue);
              break;
            }
            t && ht && na.alternate === null && e(Y, ht), U = m(na, U, At), Vt === null ? pt = na : Vt.sibling = na, Vt = na, ht = ue;
          }
          if (jt.done)
            return l(Y, ht), Ct && V(Y, At), pt;
          if (ht === null) {
            for (; !jt.done; At++, jt = Q.next())
              jt = tt(Y, jt.value, et), jt !== null && (U = m(
                jt,
                U,
                At
              ), Vt === null ? pt = jt : Vt.sibling = jt, Vt = jt);
            return Ct && V(Y, At), pt;
          }
          for (ht = s(ht); !jt.done; At++, jt = Q.next())
            jt = xt(
              ht,
              Y,
              At,
              jt.value,
              et
            ), jt !== null && (t && jt.alternate !== null && ht.delete(jt.key === null ? At : jt.key), U = m(jt, U, At), Vt === null ? pt = jt : Vt.sibling = jt, Vt = jt);
          return t && ht.forEach(function(V0) {
            return e(Y, V0);
          }), Ct && V(Y, At), pt;
        }
        function Aa(Y, U, Q, et) {
          if (typeof Q == "object" && Q !== null && Q.type === Va && Q.key === null && (Q = Q.props.children), typeof Q == "object" && Q !== null) {
            switch (Q.$$typeof) {
              case Jr:
                t: {
                  for (var pt = Q.key; U !== null; ) {
                    if (U.key === pt) {
                      if (pt = Q.type, pt === Va) {
                        if (U.tag === 7) {
                          l(
                            Y,
                            U.sibling
                          ), et = u(
                            U,
                            Q.props.children
                          ), et.return = Y, Y = et;
                          break t;
                        }
                      } else if (U.elementType === pt || typeof pt == "object" && pt !== null && pt.$$typeof === Zn && Ee(pt) === U.type) {
                        l(
                          Y,
                          U.sibling
                        ), et = u(U, Q.props), El(et, Q), et.return = Y, Y = et;
                        break t;
                      }
                      l(Y, U);
                      break;
                    } else e(Y, U);
                    U = U.sibling;
                  }
                  Q.type === Va ? (et = wa(
                    Q.props.children,
                    Y.mode,
                    et,
                    Q.key
                  ), et.return = Y, Y = et) : (et = Zr(
                    Q.type,
                    Q.key,
                    Q.props,
                    null,
                    Y.mode,
                    et
                  ), El(et, Q), et.return = Y, Y = et);
                }
                return w(Y);
              case Ya:
                t: {
                  for (pt = Q.key; U !== null; ) {
                    if (U.key === pt)
                      if (U.tag === 4 && U.stateNode.containerInfo === Q.containerInfo && U.stateNode.implementation === Q.implementation) {
                        l(
                          Y,
                          U.sibling
                        ), et = u(
                          U,
                          Q.children || []
                        ), et.return = Y, Y = et;
                        break t;
                      } else {
                        l(Y, U);
                        break;
                      }
                    else e(Y, U);
                    U = U.sibling;
                  }
                  et = ns(Q, Y.mode, et), et.return = Y, Y = et;
                }
                return w(Y);
              case Zn:
                return Q = Ee(Q), Aa(
                  Y,
                  U,
                  Q,
                  et
                );
            }
            if (Wr(Q))
              return pe(
                Y,
                U,
                Q,
                et
              );
            if (y(Q)) {
              if (pt = y(Q), typeof pt != "function")
                throw Error(o(150));
              return Q = pt.call(Q), Il(
                Y,
                U,
                Q,
                et
              );
            }
            if (typeof Q.then == "function")
              return Aa(
                Y,
                U,
                Sr(Q),
                et
              );
            if (Q.$$typeof === Xn)
              return Aa(
                Y,
                U,
                dn(Y, Q),
                et
              );
            Er(Y, Q);
          }
          return typeof Q == "string" && Q !== "" || typeof Q == "number" || typeof Q == "bigint" ? (Q = "" + Q, U !== null && U.tag === 6 ? (l(Y, U.sibling), et = u(U, Q), et.return = Y, Y = et) : (l(Y, U), et = es(Q, Y.mode, et), et.return = Y, Y = et), w(Y)) : l(Y, U);
        }
        return function(Y, U, Q, et) {
          try {
            Kl = 0;
            var pt = Aa(
              Y,
              U,
              Q,
              et
            );
            return tl = null, pt;
          } catch (ht) {
            if (ht === Pa || ht === ii) throw ht;
            var Vt = r(29, ht, null, Y.mode);
            return Vt.lanes = et, Vt.return = Y, Vt;
          } finally {
          }
        };
      }
      function zr() {
        for (var t = el, e = zs = el = 0; e < t; ) {
          var l = Xe[e];
          Xe[e++] = null;
          var s = Xe[e];
          Xe[e++] = null;
          var u = Xe[e];
          Xe[e++] = null;
          var m = Xe[e];
          if (Xe[e++] = null, s !== null && u !== null) {
            var w = s.pending;
            w === null ? u.next = u : (u.next = w.next, w.next = u), s.pending = u;
          }
          m !== 0 && Xc(l, u, m);
        }
      }
      function Nr(t, e, l, s) {
        Xe[el++] = t, Xe[el++] = e, Xe[el++] = l, Xe[el++] = s, zs |= s, t.lanes |= s, t = t.alternate, t !== null && (t.lanes |= s);
      }
      function io(t, e, l, s) {
        return Nr(t, e, l, s), Tr(t);
      }
      function ba(t, e) {
        return Nr(t, null, null, e), Tr(t);
      }
      function Xc(t, e, l) {
        t.lanes |= l;
        var s = t.alternate;
        s !== null && (s.lanes |= l);
        for (var u = !1, m = t.return; m !== null; )
          m.childLanes |= l, s = m.alternate, s !== null && (s.childLanes |= l), m.tag === 22 && (t = m.stateNode, t === null || t._visibility & 1 || (u = !0)), t = m, m = m.return;
        return t.tag === 3 ? (m = t.stateNode, u && e !== null && (u = 31 - De(l), t = m.hiddenUpdates, s = t[u], s === null ? t[u] = [e] : s.push(e), e.lane = l | 536870912), m) : null;
      }
      function Tr(t) {
        if (50 < Fl)
          throw Fl = 0, Us = null, Error(o(185));
        for (var e = t.return; e !== null; )
          t = e, e = t.return;
        return t.tag === 3 ? t.stateNode : null;
      }
      function oo(t) {
        t.updateQueue = {
          baseState: t.memoizedState,
          firstBaseUpdate: null,
          lastBaseUpdate: null,
          shared: { pending: null, lanes: 0, hiddenCallbacks: null },
          callbacks: null
        };
      }
      function so(t, e) {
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
          var u = s.pending;
          return u === null ? e.next = e : (e.next = u.next, u.next = e), s.pending = e, e = Tr(t), Xc(t, null, l), e;
        }
        return Nr(t, s, e, l), Tr(t);
      }
      function zl(t, e, l) {
        if (e = e.updateQueue, e !== null && (e = e.shared, (l & 4194048) !== 0)) {
          var s = e.lanes;
          s &= t.pendingLanes, l |= s, e.lanes = l, x(t, l);
        }
      }
      function co(t, e) {
        var l = t.updateQueue, s = t.alternate;
        if (s !== null && (s = s.updateQueue, l === s)) {
          var u = null, m = null;
          if (l = l.firstBaseUpdate, l !== null) {
            do {
              var w = {
                lane: l.lane,
                tag: l.tag,
                payload: l.payload,
                callback: null,
                next: null
              };
              m === null ? u = m = w : m = m.next = w, l = l.next;
            } while (l !== null);
            m === null ? u = m = e : m = m.next = e;
          } else u = m = e;
          l = {
            baseState: s.baseState,
            firstBaseUpdate: u,
            lastBaseUpdate: m,
            shared: s.shared,
            callbacks: s.callbacks
          }, t.updateQueue = l;
          return;
        }
        t = l.lastBaseUpdate, t === null ? l.firstBaseUpdate = e : t.next = e, l.lastBaseUpdate = e;
      }
      function Nl() {
        if (Ns) {
          var t = Ia;
          if (t !== null) throw t;
        }
      }
      function Tl(t, e, l, s) {
        Ns = !1;
        var u = t.updateQueue;
        Fn = !1;
        var m = u.firstBaseUpdate, w = u.lastBaseUpdate, O = u.shared.pending;
        if (O !== null) {
          u.shared.pending = null;
          var K = O, I = K.next;
          K.next = null, w === null ? m = I : w.next = I, w = K;
          var nt = t.alternate;
          nt !== null && (nt = nt.updateQueue, O = nt.lastBaseUpdate, O !== w && (O === null ? nt.firstBaseUpdate = I : O.next = I, nt.lastBaseUpdate = K));
        }
        if (m !== null) {
          var tt = u.baseState;
          w = 0, nt = I = K = null, O = m;
          do {
            var it = O.lane & -536870913, xt = it !== O.lane;
            if (xt ? (Tt & it) === it : (s & it) === it) {
              it !== 0 && it === Fa && (Ns = !0), nt !== null && (nt = nt.next = {
                lane: 0,
                tag: O.tag,
                payload: O.payload,
                callback: null,
                next: null
              });
              t: {
                var pe = t, Il = O;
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
                    tt = ls({}, tt, it);
                    break t;
                  case 2:
                    Fn = !0;
                }
              }
              it = O.callback, it !== null && (t.flags |= 64, xt && (t.flags |= 8192), xt = u.callbacks, xt === null ? u.callbacks = [it] : xt.push(it));
            } else
              xt = {
                lane: it,
                tag: O.tag,
                payload: O.payload,
                callback: O.callback,
                next: null
              }, nt === null ? (I = nt = xt, K = tt) : nt = nt.next = xt, w |= it;
            if (O = O.next, O === null) {
              if (O = u.shared.pending, O === null)
                break;
              xt = O, O = xt.next, xt.next = null, u.lastBaseUpdate = xt, u.shared.pending = null;
            }
          } while (!0);
          nt === null && (K = tt), u.baseState = K, u.firstBaseUpdate = I, u.lastBaseUpdate = nt, m === null && (u.shared.lanes = 0), Pn |= w, t.lanes = w, t.memoizedState = tt;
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
        t = Mn, M(si, t), M(nl, e), Mn = t | e.baseLanes;
      }
      function uo() {
        M(si, Mn), M(nl, nl.current);
      }
      function fo() {
        Mn = si.current, S(nl), S(si);
      }
      function Yn(t) {
        var e = t.alternate;
        M(It, It.current & 1), M(Ue, t), Ze === null && (e === null || nl.current !== null || e.memoizedState !== null) && (Ze = t);
      }
      function mo(t) {
        M(It, It.current), M(Ue, t), Ze === null && (Ze = t);
      }
      function $c(t) {
        t.tag === 22 ? (M(It, It.current), M(Ue, t), Ze === null && (Ze = t)) : Vn();
      }
      function Vn() {
        M(It, It.current), M(Ue, Ue.current);
      }
      function je(t) {
        S(Ue), Ze === t && (Ze = null), S(It);
      }
      function Cr(t) {
        for (var e = t; e !== null; ) {
          if (e.tag === 13) {
            var l = e.memoizedState;
            if (l !== null && (l = l.dehydrated, l === null || ms(l) || ps(l)))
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
      function po(t, e) {
        if (e === null) return !1;
        for (var l = 0; l < e.length && l < t.length; l++)
          if (!Be(t[l], e[l])) return !1;
        return !0;
      }
      function ho(t, e, l, s, u, m) {
        return Tn = m, wt = e, e.memoizedState = null, e.updateQueue = null, e.lanes = 0, mt.H = t === null || t.memoizedState === null ? Sf : Ts, Ca = !1, m = l(s, u), Ca = !1, al && (m = Ic(
          e,
          l,
          s,
          u
        )), Fc(t), m;
      }
      function Fc(t) {
        mt.H = Zl;
        var e = Dt !== null && Dt.next !== null;
        if (Tn = 0, te = Dt = wt = null, ci = !1, Xl = 0, ll = null, e) throw Error(o(300));
        t === null || ee || (t = t.dependencies, t !== null && ha(t) && (ee = !0));
      }
      function Ic(t, e, l, s) {
        wt = t;
        var u = 0;
        do {
          if (al && (ll = null), Xl = 0, al = !1, 25 <= u) throw Error(o(301));
          if (u += 1, te = Dt = null, t.updateQueue != null) {
            var m = t.updateQueue;
            m.lastEffect = null, m.events = null, m.stores = null, m.memoCache != null && (m.memoCache.index = 0);
          }
          mt.H = Ef, m = e(l, s);
        } while (al);
        return m;
      }
      function Th() {
        var t = mt.H, e = t.useState()[0];
        return e = typeof e.then == "function" ? Cl(e) : e, t = t.useState()[0], (Dt !== null ? Dt.memoizedState : null) !== t && (wt.flags |= 1024), e;
      }
      function go() {
        var t = ui !== 0;
        return ui = 0, t;
      }
      function bo(t, e, l) {
        e.updateQueue = t.updateQueue, e.flags &= -2053, t.lanes &= ~l;
      }
      function vo(t) {
        if (ci) {
          for (t = t.memoizedState; t !== null; ) {
            var e = t.queue;
            e !== null && (e.pending = null), t = t.next;
          }
          ci = !1;
        }
        Tn = 0, te = Dt = wt = null, al = !1, Xl = ui = 0, ll = null;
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
      function Mr() {
        return { lastEffect: null, events: null, stores: null, memoCache: null };
      }
      function Cl(t) {
        var e = Xl;
        return Xl += 1, ll === null && (ll = []), t = Lt(ll, t, e), e = wt, (te === null ? e.memoizedState : te.next) === null && (e = e.alternate, mt.H = e === null || e.memoizedState === null ? Sf : Ts), t;
      }
      function Ar(t) {
        if (t !== null && typeof t == "object") {
          if (typeof t.then == "function") return Cl(t);
          if (t.$$typeof === Xn) return Zt(t);
        }
        throw Error(o(438, String(t)));
      }
      function yo(t) {
        var e = null, l = wt.updateQueue;
        if (l !== null && (e = l.memoCache), e == null) {
          var s = wt.alternate;
          s !== null && (s = s.updateQueue, s !== null && (s = s.memoCache, s != null && (e = {
            data: s.data.map(function(u) {
              return u.slice();
            }),
            index: 0
          })));
        }
        if (e == null && (e = { data: [], index: 0 }), l === null && (l = Mr(), wt.updateQueue = l), l.memoCache = e, l = e.data[e.index], l === void 0)
          for (l = e.data[e.index] = Array(t), s = 0; s < t; s++)
            l[s] = Ph;
        return e.index++, l;
      }
      function xn(t, e) {
        return typeof e == "function" ? e(t) : e;
      }
      function jr(t) {
        var e = Ft();
        return xo(e, Dt, t);
      }
      function xo(t, e, l) {
        var s = t.queue;
        if (s === null) throw Error(o(311));
        s.lastRenderedReducer = l;
        var u = t.baseQueue, m = s.pending;
        if (m !== null) {
          if (u !== null) {
            var w = u.next;
            u.next = m.next, m.next = w;
          }
          e.baseQueue = u = m, s.pending = null;
        }
        if (m = t.baseState, u === null) t.memoizedState = m;
        else {
          e = u.next;
          var O = w = null, K = null, I = e, nt = !1;
          do {
            var tt = I.lane & -536870913;
            if (tt !== I.lane ? (Tt & tt) === tt : (Tn & tt) === tt) {
              var it = I.revertLane;
              if (it === 0)
                K !== null && (K = K.next = {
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
                }, K === null ? (O = K = tt, w = m) : K = K.next = tt, wt.lanes |= it, Pn |= it;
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
              }, K === null ? (O = K = it, w = m) : K = K.next = it, wt.lanes |= tt, Pn |= tt;
            I = I.next;
          } while (I !== null && I !== e);
          if (K === null ? w = m : K.next = O, !Be(m, t.memoizedState) && (ee = !0, nt && (l = Ia, l !== null)))
            throw l;
          t.memoizedState = m, t.baseState = w, t.baseQueue = K, s.lastRenderedState = m;
        }
        return u === null && (s.lanes = 0), [t.memoizedState, s.dispatch];
      }
      function wo(t) {
        var e = Ft(), l = e.queue;
        if (l === null) throw Error(o(311));
        l.lastRenderedReducer = t;
        var s = l.dispatch, u = l.pending, m = e.memoizedState;
        if (u !== null) {
          l.pending = null;
          var w = u = u.next;
          do
            m = t(m, w.action), w = w.next;
          while (w !== u);
          Be(m, e.memoizedState) || (ee = !0), e.memoizedState = m, e.baseQueue === null && (e.baseState = m), l.lastRenderedState = m;
        }
        return [m, s];
      }
      function Pc(t, e, l) {
        var s = wt, u = Ft(), m = Ct;
        if (m) {
          if (l === void 0)
            throw Error(o(407));
          l = l();
        } else l = e();
        var w = !Be(
          (Dt || u).memoizedState,
          l
        );
        if (w && (u.memoizedState = l, ee = !0), u = u.queue, So(nu.bind(null, s, u, t), [
          t
        ]), u.getSnapshot !== e || w || te !== null && te.memoizedState.tag & 1) {
          if (s.flags |= 2048, Ua(
            9,
            { destroy: void 0 },
            eu.bind(
              null,
              s,
              u,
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
        t.flags |= 16384, t = { getSnapshot: e, value: l }, e = wt.updateQueue, e === null ? (e = Mr(), wt.updateQueue = e, e.stores = [t]) : (l = e.stores, l === null ? e.stores = [t] : l.push(t));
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
      function _o(t) {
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
        return t.baseState = l, xo(
          t,
          Dt,
          typeof s == "function" ? s : xn
        );
      }
      function Ch(t, e, l, s, u) {
        if (Dr(t)) throw Error(o(485));
        if (t = e.action, t !== null) {
          var m = {
            payload: u,
            action: t,
            next: null,
            isTransition: !0,
            status: "pending",
            value: null,
            reason: null,
            listeners: [],
            then: function(w) {
              m.listeners.push(w);
            }
          };
          mt.T !== null ? l(!0) : m.isTransition = !1, s(m), l = e.pending, l === null ? (m.next = e.pending = m, iu(e, m)) : (m.next = l.next, e.pending = l.next = m);
        }
      }
      function iu(t, e) {
        var l = e.action, s = e.payload, u = t.state;
        if (e.isTransition) {
          var m = mt.T, w = {};
          mt.T = w;
          try {
            var O = l(u, s), K = mt.S;
            K !== null && K(w, O), ou(t, e, O);
          } catch (I) {
            ko(t, e, I);
          } finally {
            m !== null && w.types !== null && (m.types = w.types), mt.T = m;
          }
        } else
          try {
            m = l(u, s), ou(t, e, m);
          } catch (I) {
            ko(t, e, I);
          }
      }
      function ou(t, e, l) {
        l !== null && typeof l == "object" && typeof l.then == "function" ? l.then(
          function(s) {
            su(t, e, s);
          },
          function(s) {
            return ko(t, e, s);
          }
        ) : su(t, e, l);
      }
      function su(t, e, l) {
        e.status = "fulfilled", e.value = l, cu(e), t.state = l, e = t.pending, e !== null && (l = e.next, l === e ? t.pending = null : (l = l.next, e.next = l, iu(t, l)));
      }
      function ko(t, e, l) {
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
                  var u = Xg(
                    Gt,
                    Ke
                  );
                  if (u) {
                    Gt = rf(u), s = Zg(u);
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
        ), s.dispatch = l, s = _o(!1);
        var m = To.bind(
          null,
          wt,
          !1,
          s.queue
        );
        return s = _e(), u = {
          state: e,
          dispatch: null,
          action: t,
          pending: null
        }, s.queue = u, l = Ch.bind(
          null,
          wt,
          u,
          m,
          l
        ), u.dispatch = l, s.memoizedState = t, [e, l, !1];
      }
      function fu(t) {
        var e = Ft();
        return mu(e, Dt, t);
      }
      function mu(t, e, l) {
        if (e = xo(
          t,
          e,
          uu
        )[0], t = jr(xn)[0], typeof e == "object" && e !== null && typeof e.then == "function")
          try {
            var s = Cl(e);
          } catch (w) {
            throw w === Pa ? ii : w;
          }
        else s = e;
        e = Ft();
        var u = e.queue, m = u.dispatch;
        return l !== e.memoizedState && (wt.flags |= 2048, Ua(
          9,
          { destroy: void 0 },
          Mh.bind(null, u, l),
          null
        )), [s, m, t];
      }
      function Mh(t, e) {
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
        return t = { tag: t, create: l, deps: s, inst: e, next: null }, e = wt.updateQueue, e === null && (e = Mr(), wt.updateQueue = e), l = e.lastEffect, l === null ? e.lastEffect = t.next = t : (s = l.next, l.next = t, t.next = s, e.lastEffect = t), t;
      }
      function hu() {
        return Ft().memoizedState;
      }
      function Or(t, e, l, s) {
        var u = _e();
        wt.flags |= t, u.memoizedState = Ua(
          1 | e,
          { destroy: void 0 },
          l,
          s === void 0 ? null : s
        );
      }
      function Rr(t, e, l, s) {
        var u = Ft();
        s = s === void 0 ? null : s;
        var m = u.memoizedState.inst;
        Dt !== null && s !== null && po(s, Dt.memoizedState.deps) ? u.memoizedState = Ua(e, m, l, s) : (wt.flags |= t, u.memoizedState = Ua(
          1 | e,
          m,
          l,
          s
        ));
      }
      function gu(t, e) {
        Or(8390656, 8, t, e);
      }
      function So(t, e) {
        Rr(2048, 8, t, e);
      }
      function Ah(t) {
        wt.flags |= 4;
        var e = wt.updateQueue;
        if (e === null)
          e = Mr(), wt.updateQueue = e, e.events = [t];
        else {
          var l = e.events;
          l === null ? e.events = [t] : l.push(t);
        }
      }
      function bu(t) {
        var e = Ft().memoizedState;
        return Ah({ ref: e, nextImpl: t }), function() {
          if ((zt & 2) !== 0)
            throw Error(o(440));
          return e.impl.apply(void 0, arguments);
        };
      }
      function vu(t, e) {
        return Rr(4, 2, t, e);
      }
      function yu(t, e) {
        return Rr(4, 4, t, e);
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
        l = l != null ? l.concat([t]) : null, Rr(
          4,
          4,
          xu.bind(null, e, t),
          l
        );
      }
      function Eo() {
      }
      function _u(t, e) {
        var l = Ft();
        e = e === void 0 ? null : e;
        var s = l.memoizedState;
        return e !== null && po(e, s[1]) ? s[0] : (l.memoizedState = [t, e], t);
      }
      function ku(t, e) {
        var l = Ft();
        e = e === void 0 ? null : e;
        var s = l.memoizedState;
        if (e !== null && po(e, s[1]))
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
      function zo(t, e, l) {
        return l === void 0 || (Tn & 1073741824) !== 0 && (Tt & 261930) === 0 ? t.memoizedState = e : (t.memoizedState = l, t = yd(), wt.lanes |= t, Pn |= t, l);
      }
      function Su(t, e, l, s) {
        return Be(l, e) ? l : nl.current !== null ? (t = zo(t, l, s), Be(t, e) || (ee = !0), t) : (Tn & 42) === 0 || (Tn & 1073741824) !== 0 && (Tt & 261930) === 0 ? (ee = !0, t.memoizedState = l) : (t = yd(), wt.lanes |= t, Pn |= t, e);
      }
      function Eu(t, e, l, s, u) {
        var m = zn();
        se(
          m !== 0 && 8 > m ? m : 8
        );
        var w = mt.T, O = {};
        mt.T = O, To(t, !1, e, l);
        try {
          var K = u(), I = mt.S;
          if (I !== null && I(O, K), K !== null && typeof K == "object" && typeof K.then == "function") {
            var nt = ro(
              K,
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
          se(m), w !== null && O.types !== null && (w.types = O.types), mt.T = w;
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
      function No() {
        return Zt(ka);
      }
      function Nu() {
        return Ft().memoizedState;
      }
      function Tu() {
        return Ft().memoizedState;
      }
      function jh(t) {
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
      function Oh(t, e, l) {
        var s = Oe();
        l = {
          lane: s,
          revertLane: 0,
          gesture: null,
          action: l,
          hasEagerState: !1,
          eagerState: null,
          next: null
        }, Dr(t) ? Mu(e, l) : (l = io(t, e, l, s), l !== null && (ze(l, t, s), Au(l, e, s)));
      }
      function Cu(t, e, l) {
        var s = Oe();
        Ml(t, e, l, s);
      }
      function Ml(t, e, l, s) {
        var u = {
          lane: s,
          revertLane: 0,
          gesture: null,
          action: l,
          hasEagerState: !1,
          eagerState: null,
          next: null
        };
        if (Dr(t)) Mu(e, u);
        else {
          var m = t.alternate;
          if (t.lanes === 0 && (m === null || m.lanes === 0) && (m = e.lastRenderedReducer, m !== null))
            try {
              var w = e.lastRenderedState, O = m(w, l);
              if (u.hasEagerState = !0, u.eagerState = O, Be(O, w))
                return Nr(t, e, u, 0), Bt === null && zr(), !1;
            } catch {
            } finally {
            }
          if (l = io(t, e, u, s), l !== null)
            return ze(l, t, s), Au(l, e, s), !0;
        }
        return !1;
      }
      function To(t, e, l, s) {
        if (s = {
          lane: 2,
          revertLane: kl(),
          gesture: null,
          action: s,
          hasEagerState: !1,
          eagerState: null,
          next: null
        }, Dr(t)) {
          if (e) throw Error(o(479));
        } else
          e = io(
            t,
            l,
            s,
            2
          ), e !== null && ze(e, t, 2);
      }
      function Dr(t) {
        var e = t.alternate;
        return t === wt || e !== null && e === wt;
      }
      function Mu(t, e) {
        al = ci = !0;
        var l = t.pending;
        l === null ? e.next = e : (e.next = l.next, l.next = e), t.pending = e;
      }
      function Au(t, e, l) {
        if ((l & 4194048) !== 0) {
          var s = e.lanes;
          s &= t.pendingLanes, l |= s, e.lanes = l, x(t, l);
        }
      }
      function Co(t, e, l, s) {
        e = t.memoizedState, l = l(s, e), l = l == null ? e : ls({}, e, l), t.memoizedState = l, t.lanes === 0 && (t.updateQueue.baseState = l);
      }
      function ju(t, e, l, s, u, m, w) {
        return t = t.stateNode, typeof t.shouldComponentUpdate == "function" ? t.shouldComponentUpdate(s, m, w) : e.prototype && e.prototype.isPureReactComponent ? !yt(l, s) || !yt(u, m) : !0;
      }
      function Ou(t, e, l, s) {
        t = e.state, typeof e.componentWillReceiveProps == "function" && e.componentWillReceiveProps(l, s), typeof e.UNSAFE_componentWillReceiveProps == "function" && e.UNSAFE_componentWillReceiveProps(l, s), e.state !== t && Cs.enqueueReplaceState(e, e.state, null);
      }
      function va(t, e) {
        var l = e;
        if ("ref" in e) {
          l = {};
          for (var s in e)
            s !== "ref" && (l[s] = e[s]);
        }
        if (t = t.defaultProps) {
          l === e && (l = ls({}, l));
          for (var u in t)
            l[u] === void 0 && (l[u] = t[u]);
        }
        return l;
      }
      function Hr(t, e) {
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
        } catch (u) {
          setTimeout(function() {
            throw u;
          });
        }
      }
      function Mo(t, e, l) {
        return l = Ln(l), l.tag = 3, l.payload = { element: null }, l.callback = function() {
          Hr(t, e);
        }, l;
      }
      function Du(t) {
        return t = Ln(t), t.tag = 3, t;
      }
      function Hu(t, e, l, s) {
        var u = l.type.getDerivedStateFromError;
        if (typeof u == "function") {
          var m = s.value;
          t.payload = function() {
            return u(m);
          }, t.callback = function() {
            Ru(e, l, s);
          };
        }
        var w = l.stateNode;
        w !== null && typeof w.componentDidCatch == "function" && (t.callback = function() {
          Ru(e, l, s), typeof u != "function" && (ta === null ? ta = /* @__PURE__ */ new Set([this]) : ta.add(this));
          var O = s.stack;
          this.componentDidCatch(s.value, {
            componentStack: O !== null ? O : ""
          });
        });
      }
      function Rh(t, e, l, s, u) {
        if (l.flags |= 32768, s !== null && typeof s == "object" && typeof s.then == "function") {
          if (e = l.alternate, e !== null && Hn(
            e,
            l,
            u,
            !0
          ), l = Ue.current, l !== null) {
            switch (l.tag) {
              case 31:
              case 13:
                return Ze === null ? Kr() : l.alternate === null && Wt === 0 && (Wt = 3), l.flags &= -257, l.flags |= 65536, l.lanes = u, s === oi ? l.flags |= 16384 : (e = l.updateQueue, e === null ? l.updateQueue = /* @__PURE__ */ new Set([s]) : e.add(s), Po(t, s, u)), !1;
              case 22:
                return l.flags |= 65536, s === oi ? l.flags |= 16384 : (e = l.updateQueue, e === null ? (e = {
                  transitions: null,
                  markerInstances: null,
                  retryQueue: /* @__PURE__ */ new Set([s])
                }, l.updateQueue = e) : (l = e.retryQueue, l === null ? e.retryQueue = /* @__PURE__ */ new Set([s]) : l.add(s)), Po(t, s, u)), !1;
            }
            throw Error(o(435, l.tag));
          }
          return Po(t, s, u), Kr(), !1;
        }
        if (Ct)
          return e = Ue.current, e !== null ? ((e.flags & 65536) === 0 && (e.flags |= 256), e.flags |= 65536, e.lanes = u, s !== ws && (t = Error(o(422), { cause: s }), ma(
            L(t, l)
          ))) : (s !== ws && (e = Error(o(423), {
            cause: s
          }), ma(
            L(e, l)
          )), t = t.current.alternate, t.flags |= 65536, u &= -u, t.lanes |= u, s = L(s, l), u = Mo(
            t.stateNode,
            s,
            u
          ), co(t, u), Wt !== 4 && (Wt = 2)), !1;
        var m = Error(o(520), { cause: s });
        if (m = L(m, l), Wl === null ? Wl = [m] : Wl.push(m), Wt !== 4 && (Wt = 2), e === null) return !0;
        s = L(s, l), l = e;
        do {
          switch (l.tag) {
            case 3:
              return l.flags |= 65536, t = u & -u, l.lanes |= t, t = Mo(l.stateNode, s, t), co(l, t), !1;
            case 1:
              if (e = l.type, m = l.stateNode, (l.flags & 128) === 0 && (typeof e.getDerivedStateFromError == "function" || m !== null && typeof m.componentDidCatch == "function" && (ta === null || !ta.has(
                m
              ))))
                return l.flags |= 65536, u &= -u, l.lanes |= u, u = Du(u), Hu(
                  u,
                  t,
                  l,
                  s
                ), co(l, u), !1;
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
      function Bu(t, e, l, s, u) {
        l = l.render;
        var m = e.ref;
        if ("ref" in s) {
          var w = {};
          for (var O in s)
            O !== "ref" && (w[O] = s[O]);
        } else w = s;
        return un(e), s = ho(
          t,
          e,
          l,
          w,
          m,
          u
        ), O = go(), t !== null && !ee ? (bo(t, e, u), wn(t, e, u)) : (Ct && O && W(e), e.flags |= 1, de(t, e, s, u), e.child);
      }
      function Uu(t, e, l, s, u) {
        if (t === null) {
          var m = l.type;
          return typeof m == "function" && !ts(m) && m.defaultProps === void 0 && l.compare === null ? (e.tag = 15, e.type = m, qu(
            t,
            e,
            m,
            s,
            u
          )) : (t = Zr(
            l.type,
            null,
            s,
            e,
            e.mode,
            u
          ), t.ref = e.ref, t.return = e, e.child = t);
        }
        if (m = t.child, !Bo(t, u)) {
          var w = m.memoizedProps;
          if (l = l.compare, l = l !== null ? l : yt, l(w, s) && t.ref === e.ref)
            return wn(
              t,
              e,
              u
            );
        }
        return e.flags |= 1, t = Sn(m, s), t.ref = e.ref, t.return = e, e.child = t;
      }
      function qu(t, e, l, s, u) {
        if (t !== null) {
          var m = t.memoizedProps;
          if (yt(m, s) && t.ref === e.ref)
            if (ee = !1, e.pendingProps = s = m, Bo(t, u))
              (t.flags & 131072) !== 0 && (ee = !0);
            else
              return e.lanes = t.lanes, wn(t, e, u);
        }
        return Ao(
          t,
          e,
          l,
          s,
          u
        );
      }
      function Lu(t, e, l, s) {
        var u = s.children, m = t !== null ? t.memoizedState : null;
        if (t === null && e.stateNode === null && (e.stateNode = {
          _visibility: 1,
          _pendingMarkers: null,
          _retryCache: null,
          _transitions: null
        }), s.mode === "hidden") {
          if ((e.flags & 128) !== 0) {
            if (m = m !== null ? m.baseLanes | l : l, t !== null) {
              for (s = e.child = t.child, u = 0; s !== null; )
                u = u | s.lanes | s.childLanes, s = s.sibling;
              s = u & ~m;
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
            ), m !== null ? Wc(e, m) : uo(), $c(e);
          else
            return s = e.lanes = 536870912, Gu(
              t,
              e,
              m !== null ? m.baseLanes | l : l,
              l,
              s
            );
        } else
          m !== null ? (ga(e, m.cachePool), Wc(e, m), Vn(), e.memoizedState = null) : (t !== null && ga(e, null), uo(), Vn());
        return de(t, e, u, l), e.child;
      }
      function Al(t, e) {
        return t !== null && t.tag === 22 || e.stateNode !== null || (e.stateNode = {
          _visibility: 1,
          _pendingMarkers: null,
          _retryCache: null,
          _transitions: null
        }), e.sibling;
      }
      function Gu(t, e, l, s, u) {
        var m = Sl();
        return m = m === null ? null : {
          parent: En ? Yt._currentValue : Yt._currentValue2,
          pool: m
        }, e.memoizedState = {
          baseLanes: l,
          cachePool: m
        }, t !== null && ga(e, null), uo(), $c(e), t !== null && Hn(t, e, s, !0), e.childLanes = u, null;
      }
      function Br(t, e) {
        return e = qr(
          { mode: e.mode, children: e.children },
          t.mode
        ), e.ref = t.ref, t.child = e, e.return = t, e;
      }
      function Yu(t, e, l) {
        return Ta(e, t.child, null, l), t = Br(
          e,
          e.pendingProps
        ), t.flags |= 2, je(e), e.memoizedState = null, t;
      }
      function Dh(t, e, l) {
        var s = e.pendingProps, u = (e.flags & 128) !== 0;
        if (e.flags &= -129, t === null) {
          if (Ct) {
            if (s.mode === "hidden")
              return t = Br(e, s), e.lanes = 536870912, Al(null, t);
            if (mo(e), (t = Gt) ? (t = n0(
              t,
              Ke
            ), t !== null && (e.memoizedState = {
              dehydrated: t,
              treeContext: Jn !== null ? { id: pn, overflow: hn } : null,
              retryLane: 536870912,
              hydrationErrors: null
            }, l = qd(t), l.return = e, e.child = l, me = e, Gt = null)) : t = null, t === null) throw gt(e);
            return e.lanes = 536870912, null;
          }
          return Br(e, s);
        }
        var m = t.memoizedState;
        if (m !== null) {
          var w = m.dehydrated;
          if (mo(e), u)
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
          ), u = (l & t.childLanes) !== 0, ee || u) {
            if (s = Bt, s !== null && (w = z(s, l), w !== 0 && w !== m.retryLane))
              throw m.retryLane = w, ba(t, w), ze(s, t, w), Ms;
            Kr(), e = Yu(
              t,
              e,
              l
            );
          } else
            t = m.treeContext, xe && (Gt = Fg(w), me = e, Ct = !0, $n = null, Ke = !1, t !== null && lt(e, t)), e = Br(e, s), e.flags |= 4096;
          return e;
        }
        return t = Sn(t.child, {
          mode: s.mode,
          children: s.children
        }), t.ref = e.ref, e.child = t, t.return = e, t;
      }
      function Ur(t, e) {
        var l = e.ref;
        if (l === null)
          t !== null && t.ref !== null && (e.flags |= 4194816);
        else {
          if (typeof l != "function" && typeof l != "object")
            throw Error(o(284));
          (t === null || t.ref !== l) && (e.flags |= 4194816);
        }
      }
      function Ao(t, e, l, s, u) {
        return un(e), l = ho(
          t,
          e,
          l,
          s,
          void 0,
          u
        ), s = go(), t !== null && !ee ? (bo(t, e, u), wn(t, e, u)) : (Ct && s && W(e), e.flags |= 1, de(t, e, l, u), e.child);
      }
      function Vu(t, e, l, s, u, m) {
        return un(e), e.updateQueue = null, l = Ic(
          e,
          s,
          l,
          u
        ), Fc(t), s = go(), t !== null && !ee ? (bo(t, e, m), wn(t, e, m)) : (Ct && s && W(e), e.flags |= 1, de(t, e, l, m), e.child);
      }
      function Qu(t, e, l, s, u) {
        if (un(e), e.stateNode === null) {
          var m = Za, w = l.contextType;
          typeof w == "object" && w !== null && (m = Zt(w)), m = new l(s, m), e.memoizedState = m.state !== null && m.state !== void 0 ? m.state : null, m.updater = Cs, e.stateNode = m, m._reactInternals = e, m = e.stateNode, m.props = s, m.state = e.memoizedState, m.refs = {}, oo(e), w = l.contextType, m.context = typeof w == "object" && w !== null ? Zt(w) : Za, m.state = e.memoizedState, w = l.getDerivedStateFromProps, typeof w == "function" && (Co(
            e,
            l,
            w,
            s
          ), m.state = e.memoizedState), typeof l.getDerivedStateFromProps == "function" || typeof m.getSnapshotBeforeUpdate == "function" || typeof m.UNSAFE_componentWillMount != "function" && typeof m.componentWillMount != "function" || (w = m.state, typeof m.componentWillMount == "function" && m.componentWillMount(), typeof m.UNSAFE_componentWillMount == "function" && m.UNSAFE_componentWillMount(), w !== m.state && Cs.enqueueReplaceState(
            m,
            m.state,
            null
          ), Tl(e, s, m, u), Nl(), m.state = e.memoizedState), typeof m.componentDidMount == "function" && (e.flags |= 4194308), s = !0;
        } else if (t === null) {
          m = e.stateNode;
          var O = e.memoizedProps, K = va(l, O);
          m.props = K;
          var I = m.context, nt = l.contextType;
          w = Za, typeof nt == "object" && nt !== null && (w = Zt(nt));
          var tt = l.getDerivedStateFromProps;
          nt = typeof tt == "function" || typeof m.getSnapshotBeforeUpdate == "function", O = e.pendingProps !== O, nt || typeof m.UNSAFE_componentWillReceiveProps != "function" && typeof m.componentWillReceiveProps != "function" || (O || I !== w) && Ou(
            e,
            m,
            s,
            w
          ), Fn = !1;
          var it = e.memoizedState;
          m.state = it, Tl(e, s, m, u), Nl(), I = e.memoizedState, O || it !== I || Fn ? (typeof tt == "function" && (Co(
            e,
            l,
            tt,
            s
          ), I = e.memoizedState), (K = Fn || ju(
            e,
            l,
            K,
            s,
            it,
            I,
            w
          )) ? (nt || typeof m.UNSAFE_componentWillMount != "function" && typeof m.componentWillMount != "function" || (typeof m.componentWillMount == "function" && m.componentWillMount(), typeof m.UNSAFE_componentWillMount == "function" && m.UNSAFE_componentWillMount()), typeof m.componentDidMount == "function" && (e.flags |= 4194308)) : (typeof m.componentDidMount == "function" && (e.flags |= 4194308), e.memoizedProps = s, e.memoizedState = I), m.props = s, m.state = I, m.context = w, s = K) : (typeof m.componentDidMount == "function" && (e.flags |= 4194308), s = !1);
        } else {
          m = e.stateNode, so(t, e), w = e.memoizedProps, nt = va(l, w), m.props = nt, tt = e.pendingProps, it = m.context, I = l.contextType, K = Za, typeof I == "object" && I !== null && (K = Zt(I)), O = l.getDerivedStateFromProps, (I = typeof O == "function" || typeof m.getSnapshotBeforeUpdate == "function") || typeof m.UNSAFE_componentWillReceiveProps != "function" && typeof m.componentWillReceiveProps != "function" || (w !== tt || it !== K) && Ou(
            e,
            m,
            s,
            K
          ), Fn = !1, it = e.memoizedState, m.state = it, Tl(e, s, m, u), Nl();
          var xt = e.memoizedState;
          w !== tt || it !== xt || Fn || t !== null && t.dependencies !== null && ha(t.dependencies) ? (typeof O == "function" && (Co(
            e,
            l,
            O,
            s
          ), xt = e.memoizedState), (nt = Fn || ju(
            e,
            l,
            nt,
            s,
            it,
            xt,
            K
          ) || t !== null && t.dependencies !== null && ha(t.dependencies)) ? (I || typeof m.UNSAFE_componentWillUpdate != "function" && typeof m.componentWillUpdate != "function" || (typeof m.componentWillUpdate == "function" && m.componentWillUpdate(s, xt, K), typeof m.UNSAFE_componentWillUpdate == "function" && m.UNSAFE_componentWillUpdate(
            s,
            xt,
            K
          )), typeof m.componentDidUpdate == "function" && (e.flags |= 4), typeof m.getSnapshotBeforeUpdate == "function" && (e.flags |= 1024)) : (typeof m.componentDidUpdate != "function" || w === t.memoizedProps && it === t.memoizedState || (e.flags |= 4), typeof m.getSnapshotBeforeUpdate != "function" || w === t.memoizedProps && it === t.memoizedState || (e.flags |= 1024), e.memoizedProps = s, e.memoizedState = xt), m.props = s, m.state = xt, m.context = K, s = nt) : (typeof m.componentDidUpdate != "function" || w === t.memoizedProps && it === t.memoizedState || (e.flags |= 4), typeof m.getSnapshotBeforeUpdate != "function" || w === t.memoizedProps && it === t.memoizedState || (e.flags |= 1024), s = !1);
        }
        return m = s, Ur(t, e), s = (e.flags & 128) !== 0, m || s ? (m = e.stateNode, l = s && typeof l.getDerivedStateFromError != "function" ? null : m.render(), e.flags |= 1, t !== null && s ? (e.child = Ta(
          e,
          t.child,
          null,
          u
        ), e.child = Ta(
          e,
          null,
          l,
          u
        )) : de(t, e, l, u), e.memoizedState = m.state, t = e.child) : t = wn(
          t,
          e,
          u
        ), t;
      }
      function Ku(t, e, l, s) {
        return Me(), e.flags |= 256, de(t, e, l, s), e.child;
      }
      function jo(t) {
        return { baseLanes: t, cachePool: rt() };
      }
      function Oo(t, e, l) {
        return t = t !== null ? t.childLanes & ~l : 0, e && (t |= Le), t;
      }
      function Xu(t, e, l) {
        var s = e.pendingProps, u = !1, m = (e.flags & 128) !== 0, w;
        if ((w = m) || (w = t !== null && t.memoizedState === null ? !1 : (It.current & 2) !== 0), w && (u = !0, e.flags &= -129), w = (e.flags & 32) !== 0, e.flags &= -33, t === null) {
          if (Ct) {
            if (u ? Yn(e) : Vn(), (t = Gt) ? (t = a0(
              t,
              Ke
            ), t !== null && (e.memoizedState = {
              dehydrated: t,
              treeContext: Jn !== null ? { id: pn, overflow: hn } : null,
              retryLane: 536870912,
              hydrationErrors: null
            }, l = qd(t), l.return = e, e.child = l, me = e, Gt = null)) : t = null, t === null) throw gt(e);
            return ps(t) ? e.lanes = 32 : e.lanes = 536870912, null;
          }
          var O = s.children;
          return s = s.fallback, u ? (Vn(), u = e.mode, O = qr(
            { mode: "hidden", children: O },
            u
          ), s = wa(
            s,
            u,
            l,
            null
          ), O.return = e, s.return = e, O.sibling = s, e.child = O, s = e.child, s.memoizedState = jo(l), s.childLanes = Oo(
            t,
            w,
            l
          ), e.memoizedState = As, Al(null, s)) : (Yn(e), Ro(e, O));
        }
        var K = t.memoizedState;
        if (K !== null && (O = K.dehydrated, O !== null)) {
          if (m)
            e.flags & 256 ? (Yn(e), e.flags &= -257, e = Do(
              t,
              e,
              l
            )) : e.memoizedState !== null ? (Vn(), e.child = t.child, e.flags |= 128, e = null) : (Vn(), O = s.fallback, u = e.mode, s = qr(
              { mode: "visible", children: s.children },
              u
            ), O = wa(
              O,
              u,
              l,
              null
            ), O.flags |= 2, s.return = e, O.return = e, s.sibling = O, e.child = s, Ta(
              e,
              t.child,
              null,
              l
            ), s = e.child, s.memoizedState = jo(l), s.childLanes = Oo(
              t,
              w,
              l
            ), e.memoizedState = As, e = Al(null, s));
          else if (Yn(e), ps(O))
            w = Qg(O).digest, s = Error(o(419)), s.stack = "", s.digest = w, ma({ value: s, source: null, stack: null }), e = Do(
              t,
              e,
              l
            );
          else if (ee || Hn(
            t,
            e,
            l,
            !1
          ), w = (l & t.childLanes) !== 0, ee || w) {
            if (w = Bt, w !== null && (s = z(
              w,
              l
            ), s !== 0 && s !== K.retryLane))
              throw K.retryLane = s, ba(t, s), ze(w, t, s), Ms;
            ms(O) || Kr(), e = Do(
              t,
              e,
              l
            );
          } else
            ms(O) ? (e.flags |= 192, e.child = t.child, e = null) : (t = K.treeContext, xe && (Gt = Ig(
              O
            ), me = e, Ct = !0, $n = null, Ke = !1, t !== null && lt(e, t)), e = Ro(
              e,
              s.children
            ), e.flags |= 4096);
          return e;
        }
        return u ? (Vn(), O = s.fallback, u = e.mode, K = t.child, m = K.sibling, s = Sn(K, {
          mode: "hidden",
          children: s.children
        }), s.subtreeFlags = K.subtreeFlags & 65011712, m !== null ? O = Sn(
          m,
          O
        ) : (O = wa(
          O,
          u,
          l,
          null
        ), O.flags |= 2), O.return = e, s.return = e, s.sibling = O, e.child = s, Al(null, s), s = e.child, O = t.child.memoizedState, O === null ? O = jo(l) : (u = O.cachePool, u !== null ? (K = En ? Yt._currentValue : Yt._currentValue2, u = u.parent !== K ? { parent: K, pool: K } : u) : u = rt(), O = {
          baseLanes: O.baseLanes | l,
          cachePool: u
        }), s.memoizedState = O, s.childLanes = Oo(
          t,
          w,
          l
        ), e.memoizedState = As, Al(t.child, s)) : (Yn(e), l = t.child, t = l.sibling, l = Sn(l, {
          mode: "visible",
          children: s.children
        }), l.return = e, l.sibling = null, t !== null && (w = e.deletions, w === null ? (e.deletions = [t], e.flags |= 16) : w.push(t)), e.child = l, e.memoizedState = null, l);
      }
      function Ro(t, e) {
        return e = qr(
          { mode: "visible", children: e },
          t.mode
        ), e.return = t, t.child = e;
      }
      function qr(t, e) {
        return t = r(22, t, null, e), t.lanes = 0, t;
      }
      function Do(t, e, l) {
        return Ta(e, t.child, null, l), t = Ro(
          e,
          e.pendingProps.children
        ), t.flags |= 2, e.memoizedState = null, t;
      }
      function Zu(t, e, l) {
        t.lanes |= e;
        var s = t.alternate;
        s !== null && (s.lanes |= e), pa(t.return, e, l);
      }
      function Ho(t, e, l, s, u, m) {
        var w = t.memoizedState;
        w === null ? t.memoizedState = {
          isBackwards: e,
          rendering: null,
          renderingStartTime: 0,
          last: s,
          tail: l,
          tailMode: u,
          treeForkCount: m
        } : (w.isBackwards = e, w.rendering = null, w.renderingStartTime = 0, w.last = s, w.tail = l, w.tailMode = u, w.treeForkCount = m);
      }
      function Ju(t, e, l) {
        var s = e.pendingProps, u = s.revealOrder, m = s.tail;
        s = s.children;
        var w = It.current, O = (w & 2) !== 0;
        if (O ? (w = w & 1 | 2, e.flags |= 128) : w &= 1, M(It, w), de(t, e, s, l), s = Ct ? Yl : 0, !O && t !== null && (t.flags & 128) !== 0)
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
        switch (u) {
          case "forwards":
            for (l = e.child, u = null; l !== null; )
              t = l.alternate, t !== null && Cr(t) === null && (u = l), l = l.sibling;
            l = u, l === null ? (u = e.child, e.child = null) : (u = l.sibling, l.sibling = null), Ho(
              e,
              !1,
              u,
              l,
              m,
              s
            );
            break;
          case "backwards":
          case "unstable_legacy-backwards":
            for (l = null, u = e.child, e.child = null; u !== null; ) {
              if (t = u.alternate, t !== null && Cr(t) === null) {
                e.child = u;
                break;
              }
              t = u.sibling, u.sibling = l, l = u, u = t;
            }
            Ho(
              e,
              !0,
              l,
              null,
              m,
              s
            );
            break;
          case "together":
            Ho(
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
      function Bo(t, e) {
        return (t.lanes & e) !== 0 ? !0 : (t = t.dependencies, !!(t !== null && ha(t)));
      }
      function Hh(t, e, l) {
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
              return e.flags |= 128, mo(e), null;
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
            var u = (t.flags & 128) !== 0;
            if (s = (l & e.childLanes) !== 0, s || (Hn(
              t,
              e,
              l,
              !1
            ), s = (l & e.childLanes) !== 0), u) {
              if (s)
                return Ju(
                  t,
                  e,
                  l
                );
              e.flags |= 128;
            }
            if (u = e.memoizedState, u !== null && (u.rendering = null, u.tail = null, u.lastEffect = null), M(It, It.current), s) break;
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
            if (!Bo(t, l) && (e.flags & 128) === 0)
              return ee = !1, Hh(
                t,
                e,
                l
              );
            ee = (t.flags & 131072) !== 0;
          }
        else
          ee = !1, Ct && (e.flags & 1048576) !== 0 && j(e, Yl, e.index);
        switch (e.lanes = 0, e.tag) {
          case 16:
            t: {
              var s = e.pendingProps;
              if (t = Ee(e.elementType), e.type = t, typeof t == "function")
                ts(t) ? (s = va(t, s), e.tag = 1, e = Qu(
                  null,
                  e,
                  t,
                  s,
                  l
                )) : (e.tag = 0, e = Ao(
                  null,
                  e,
                  t,
                  s,
                  l
                ));
              else {
                if (t != null) {
                  var u = t.$$typeof;
                  if (u === is) {
                    e.tag = 11, e = Bu(
                      null,
                      e,
                      t,
                      s,
                      l
                    );
                    break t;
                  } else if (u === cs) {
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
                throw e = v(t) || t, Error(o(306, e, ""));
              }
            }
            return e;
          case 0:
            return Ao(
              t,
              e,
              e.type,
              e.pendingProps,
              l
            );
          case 1:
            return s = e.type, u = va(
              s,
              e.pendingProps
            ), Qu(
              t,
              e,
              s,
              u,
              l
            );
          case 3:
            t: {
              if (ut(
                e,
                e.stateNode.containerInfo
              ), t === null) throw Error(o(387));
              var m = e.pendingProps;
              u = e.memoizedState, s = u.element, so(t, e), Tl(e, m, null, l);
              var w = e.memoizedState;
              if (m = w.cache, Ot(e, Yt, m), m !== u.cache && _l(
                e,
                [Yt],
                l,
                !0
              ), Nl(), m = w.element, xe && u.isDehydrated)
                if (u = {
                  element: m,
                  isDehydrated: !1,
                  cache: w.cache
                }, e.updateQueue.baseState = u, e.memoizedState = u, e.flags & 256) {
                  e = Ku(
                    t,
                    e,
                    m,
                    l
                  );
                  break t;
                } else if (m !== s) {
                  s = L(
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
                  for (xe && (Gt = $g(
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
            if (en)
              return Ur(t, e), t === null ? (l = cf(
                e.type,
                null,
                e.pendingProps,
                null
              )) ? e.memoizedState = l : Ct || (e.stateNode = k0(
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
              ), me = e, Ke = !0, Gt = Pg(
                e.type,
                s,
                Gt
              )), de(
                t,
                e,
                e.pendingProps.children,
                l
              ), Ur(t, e), t === null && (e.flags |= 4194304), e.child;
          case 5:
            return t === null && Ct && (x0(
              e.type,
              e.pendingProps,
              fe.current
            ), (u = s = Gt) && (s = t0(
              s,
              e.type,
              e.pendingProps,
              Ke
            ), s !== null ? (e.stateNode = s, me = e, Gt = Wg(s), Ke = !1, u = !0) : u = !1), u || gt(e)), St(e), u = e.type, m = e.pendingProps, w = t !== null ? t.memoizedProps : null, s = m.children, $r(u, m) ? s = null : w !== null && $r(u, w) && (e.flags |= 32), e.memoizedState !== null && (u = ho(
              t,
              e,
              Th,
              null,
              null,
              l
            ), En ? ka._currentValue = u : ka._currentValue2 = u), Ur(t, e), de(t, e, s, l), e.child;
          case 6:
            return t === null && Ct && (w0(
              e.pendingProps,
              fe.current
            ), (t = l = Gt) && (l = e0(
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
            return u = e.type._context, s = e.pendingProps.children, un(e), u = Zt(u), s = s(u), e.flags |= 1, de(t, e, s, l), e.child;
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
            return Dh(t, e, l);
          case 22:
            return Lu(
              t,
              e,
              l,
              e.pendingProps
            );
          case 24:
            return un(e), s = Zt(Yt), t === null ? (u = Sl(), u === null && (u = Bt, m = Bn(), u.pooledCache = m, m.refCount++, m !== null && (u.pooledCacheLanes |= l), u = m), e.memoizedState = {
              parent: s,
              cache: u
            }, oo(e), Ot(e, Yt, u)) : ((t.lanes & l) !== 0 && (so(t, e), Tl(e, null, null, l), Nl()), u = t.memoizedState, m = e.memoizedState, u.parent !== s ? (u = { parent: s, cache: s }, e.memoizedState = u, e.lanes === 0 && (e.memoizedState = e.updateQueue.baseState = u), Ot(e, Yt, s)) : (s = m.cache, Ot(e, Yt, s), s !== u.cache && _l(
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
      function Ie(t) {
        t.flags |= 4;
      }
      function Lr(t) {
        mn && (t.flags |= 8);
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
      function Uo(t, e, l, s) {
        if (ye)
          for (l = e.child; l !== null; ) {
            if (l.tag === 5 || l.tag === 6)
              ds(t, l.stateNode);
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
        else if (mn)
          for (var u = e.child; u !== null; ) {
            if (u.tag === 5) {
              var m = u.stateNode;
              l && s && (m = af(
                m,
                u.type,
                u.memoizedProps
              )), ds(t, m);
            } else if (u.tag === 6)
              m = u.stateNode, l && s && (m = lf(
                m,
                u.memoizedProps
              )), ds(t, m);
            else if (u.tag !== 4) {
              if (u.tag === 22 && u.memoizedState !== null)
                m = u.child, m !== null && (m.return = u), Uo(t, u, !0, !0);
              else if (u.child !== null) {
                u.child.return = u, u = u.child;
                continue;
              }
            }
            if (u === e) break;
            for (; u.sibling === null; ) {
              if (u.return === null || u.return === e)
                return;
              u = u.return;
            }
            u.sibling.return = u.return, u = u.sibling;
          }
      }
      function Fu(t, e, l, s) {
        var u = !1;
        if (mn)
          for (var m = e.child; m !== null; ) {
            if (m.tag === 5) {
              var w = m.stateNode;
              l && s && (w = af(
                w,
                m.type,
                m.memoizedProps
              )), ef(t, w);
            } else if (m.tag === 6)
              w = m.stateNode, l && s && (w = lf(
                w,
                m.memoizedProps
              )), ef(t, w);
            else if (m.tag !== 4) {
              if (m.tag === 22 && m.memoizedState !== null)
                u = m.child, u !== null && (u.return = m), Fu(t, m, !0, !0), u = !0;
              else if (m.child !== null) {
                m.child.return = m, m = m.child;
                continue;
              }
            }
            if (m === e) break;
            for (; m.sibling === null; ) {
              if (m.return === null || m.return === e)
                return u;
              m = m.return;
            }
            m.sibling.return = m.return, m = m.sibling;
          }
        return u;
      }
      function Iu(t, e) {
        if (mn && $u(t, e)) {
          t = e.stateNode;
          var l = t.containerInfo, s = tf();
          Fu(s, e, !1, !1), t.pendingChildren = s, Ie(e), Vg(l, s);
        }
      }
      function qo(t, e, l, s) {
        if (ye)
          t.memoizedProps !== s && Ie(e);
        else if (mn) {
          var u = t.stateNode, m = t.memoizedProps;
          if ((t = $u(t, e)) || m !== s) {
            var w = fe.current;
            m = Yg(
              u,
              l,
              m,
              s,
              !t,
              null
            ), m === u ? e.stateNode = u : (Lr(e), Wd(
              m,
              l,
              s,
              w
            ) && Ie(e), e.stateNode = m, t && Uo(m, e, !1, !1));
          } else e.stateNode = u;
        }
      }
      function Lo(t, e, l, s, u) {
        if ((t.mode & 32) !== 0 && (l === null ? hg(e, s) : gg(e, l, s))) {
          if (t.flags |= 16777216, (u & 335544128) === u || fs(e, s))
            if (Fd(t.stateNode, e, s))
              t.flags |= 8192;
            else if (Sd()) t.flags |= 8192;
            else
              throw Na = oi, Es;
        } else t.flags &= -16777217;
      }
      function Pu(t, e) {
        if (E0(e)) {
          if (t.flags |= 16777216, !pf(e))
            if (Sd()) t.flags |= 8192;
            else
              throw Na = oi, Es;
        } else t.flags &= -16777217;
      }
      function Gr(t, e) {
        e !== null && (t.flags |= 4), t.flags & 16384 && (e = t.tag !== 22 ? X() : 536870912, t.lanes |= e, ol |= e);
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
          for (var u = t.child; u !== null; )
            l |= u.lanes | u.childLanes, s |= u.subtreeFlags & 65011712, s |= u.flags & 65011712, u.return = t, u = u.sibling;
        else
          for (u = t.child; u !== null; )
            l |= u.lanes | u.childLanes, s |= u.subtreeFlags, s |= u.flags, u.return = t, u = u.sibling;
        return t.subtreeFlags |= s, t.childLanes = l, e;
      }
      function Bh(t, e, l) {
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
            return l = e.stateNode, s = null, t !== null && (s = t.memoizedState.cache), e.memoizedState.cache !== s && (e.flags |= 2048), $e(Yt), ft(), l.pendingContext && (l.context = l.pendingContext, l.pendingContext = null), (t === null || t.child === null) && (be(e) ? Ie(e) : t === null || t.memoizedState.isDehydrated && (e.flags & 256) === 0 || (e.flags |= 1024, cn())), Iu(t, e), Ut(e), null;
          case 26:
            if (en) {
              var u = e.type, m = e.memoizedState;
              return t === null ? (Ie(e), m !== null ? (Ut(e), Pu(
                e,
                m
              )) : (Ut(e), Lo(
                e,
                u,
                null,
                s,
                l
              ))) : m ? m !== t.memoizedState ? (Ie(e), Ut(e), Pu(
                e,
                m
              )) : (Ut(e), e.flags &= -16777217) : (m = t.memoizedProps, ye ? m !== s && Ie(e) : qo(
                t,
                e,
                u,
                s
              ), Ut(e), Lo(
                e,
                u,
                m,
                s,
                l
              )), null;
            }
          case 27:
            if (re) {
              if ($t(e), l = Wn.current, u = e.type, t !== null && e.stateNode != null)
                ye ? t.memoizedProps !== s && Ie(e) : qo(t, e, u, s);
              else {
                if (!s) {
                  if (e.stateNode === null)
                    throw Error(o(166));
                  return Ut(e), null;
                }
                t = fe.current, be(e) ? on(e, t) : (t = hf(
                  u,
                  s,
                  l,
                  t,
                  !0
                ), e.stateNode = t, Ie(e));
              }
              return Ut(e), null;
            }
          case 5:
            if ($t(e), u = e.type, t !== null && e.stateNode != null)
              qo(t, e, u, s);
            else {
              if (!s) {
                if (e.stateNode === null)
                  throw Error(o(166));
                return Ut(e), null;
              }
              if (m = fe.current, be(e))
                on(e, m), p0(
                  e.stateNode,
                  u,
                  s,
                  m
                ) && (e.flags |= 64);
              else {
                var w = og(
                  u,
                  s,
                  Wn.current,
                  m,
                  e
                );
                Lr(e), Uo(w, e, !1, !1), e.stateNode = w, Wd(
                  w,
                  u,
                  s,
                  m
                ) && Ie(e);
              }
            }
            return Ut(e), Lo(
              e,
              e.type,
              t === null ? null : t.memoizedProps,
              e.pendingProps,
              l
            ), null;
          case 6:
            if (t && e.stateNode != null)
              l = t.memoizedProps, ye ? l !== s && Ie(e) : mn && (l !== s ? (t = Wn.current, l = fe.current, Lr(e), e.stateNode = $d(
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
                if (t = e.stateNode, l = e.memoizedProps, s = null, u = me, u !== null)
                  switch (u.tag) {
                    case 27:
                    case 5:
                      s = u.memoizedProps;
                  }
                r0(
                  t,
                  l,
                  e,
                  s
                ) || gt(e, !0);
              } else
                Lr(e), e.stateNode = $d(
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
                  i0(t, e);
                } else
                  Me(), (e.flags & 128) === 0 && (e.memoizedState = null), e.flags |= 4;
                Ut(e), t = !1;
              } else
                l = cn(), t !== null && t.memoizedState !== null && (t.memoizedState.hydrationErrors = l), t = !0;
              if (!t)
                return e.flags & 256 ? (je(e), e) : (je(e), null);
              if ((e.flags & 128) !== 0)
                throw Error(o(558));
            }
            return Ut(e), null;
          case 13:
            if (s = e.memoizedState, t === null || t.memoizedState !== null && t.memoizedState.dehydrated !== null) {
              if (u = be(e), s !== null && s.dehydrated !== null) {
                if (t === null) {
                  if (!u) throw Error(o(318));
                  if (!xe) throw Error(o(344));
                  if (u = e.memoizedState, u = u !== null ? u.dehydrated : null, !u) throw Error(o(317));
                  o0(u, e);
                } else
                  Me(), (e.flags & 128) === 0 && (e.memoizedState = null), e.flags |= 4;
                Ut(e), u = !1;
              } else
                u = cn(), t !== null && t.memoizedState !== null && (t.memoizedState.hydrationErrors = u), u = !0;
              if (!u)
                return e.flags & 256 ? (je(e), e) : (je(e), null);
            }
            return je(e), (e.flags & 128) !== 0 ? (e.lanes = l, e) : (l = s !== null, t = t !== null && t.memoizedState !== null, l && (s = e.child, u = null, s.alternate !== null && s.alternate.memoizedState !== null && s.alternate.memoizedState.cachePool !== null && (u = s.alternate.memoizedState.cachePool.pool), m = null, s.memoizedState !== null && s.memoizedState.cachePool !== null && (m = s.memoizedState.cachePool.pool), m !== u && (s.flags |= 2048)), l !== t && l && (e.child.flags |= 8192), Gr(e, e.updateQueue), Ut(e), null);
          case 4:
            return ft(), Iu(t, e), t === null && dg(e.stateNode.containerInfo), Ut(e), null;
          case 10:
            return $e(e.type), Ut(e), null;
          case 19:
            if (S(It), s = e.memoizedState, s === null) return Ut(e), null;
            if (u = (e.flags & 128) !== 0, m = s.rendering, m === null)
              if (u) jl(s, !1);
              else {
                if (Wt !== 0 || t !== null && (t.flags & 128) !== 0)
                  for (t = e.child; t !== null; ) {
                    if (m = Cr(t), m !== null) {
                      for (e.flags |= 128, jl(s, !1), t = m.updateQueue, e.updateQueue = t, Gr(e, t), e.subtreeFlags = 0, t = l, l = e.child; l !== null; )
                        Ud(l, t), l = l.sibling;
                      return M(
                        It,
                        It.current & 1 | 2
                      ), Ct && V(e, s.treeForkCount), e.child;
                    }
                    t = t.sibling;
                  }
                s.tail !== null && Ne() > $l && (e.flags |= 128, u = !0, jl(s, !1), e.lanes = 4194304);
              }
            else {
              if (!u)
                if (t = Cr(m), t !== null) {
                  if (e.flags |= 128, u = !0, t = t.updateQueue, e.updateQueue = t, Gr(e, t), jl(s, !0), s.tail === null && s.tailMode === "hidden" && !m.alternate && !Ct)
                    return Ut(e), null;
                } else
                  2 * Ne() - s.renderingStartTime > $l && l !== 536870912 && (e.flags |= 128, u = !0, jl(s, !1), e.lanes = 4194304);
              s.isBackwards ? (m.sibling = e.child, e.child = m) : (t = s.last, t !== null ? t.sibling = m : e.child = m, s.last = m);
            }
            return s.tail !== null ? (t = s.tail, s.rendering = t, s.tail = t.sibling, s.renderingStartTime = Ne(), t.sibling = null, l = It.current, M(
              It,
              u ? l & 1 | 2 : l & 1
            ), Ct && V(e, s.treeForkCount), t) : (Ut(e), null);
          case 22:
          case 23:
            return je(e), fo(), s = e.memoizedState !== null, t !== null ? t.memoizedState !== null !== s && (e.flags |= 8192) : s && (e.flags |= 8192), s ? (l & 536870912) !== 0 && (e.flags & 128) === 0 && (Ut(e), e.subtreeFlags & 6 && (e.flags |= 8192)) : Ut(e), l = e.updateQueue, l !== null && Gr(e, l.retryQueue), l = null, t !== null && t.memoizedState !== null && t.memoizedState.cachePool !== null && (l = t.memoizedState.cachePool.pool), s = null, e.memoizedState !== null && e.memoizedState.cachePool !== null && (s = e.memoizedState.cachePool.pool), s !== l && (e.flags |= 2048), t !== null && S(za), null;
          case 24:
            return l = null, t !== null && (l = t.memoizedState.cache), e.memoizedState.cache !== l && (e.flags |= 2048), $e(Yt), Ut(e), null;
          case 25:
            return null;
          case 30:
            return null;
        }
        throw Error(o(156, e.tag));
      }
      function Uh(t, e) {
        switch (at(e), e.tag) {
          case 1:
            return t = e.flags, t & 65536 ? (e.flags = t & -65537 | 128, e) : null;
          case 3:
            return $e(Yt), ft(), t = e.flags, (t & 65536) !== 0 && (t & 128) === 0 ? (e.flags = t & -65537 | 128, e) : null;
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
            return $e(e.type), null;
          case 22:
          case 23:
            return je(e), fo(), t !== null && S(za), t = e.flags, t & 65536 ? (e.flags = t & -65537 | 128, e) : null;
          case 24:
            return $e(Yt), null;
          case 25:
            return null;
          default:
            return null;
        }
      }
      function td(t, e) {
        switch (at(e), e.tag) {
          case 3:
            $e(Yt), ft();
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
            $e(e.type);
            break;
          case 22:
          case 23:
            je(e), fo(), t !== null && S(za);
            break;
          case 24:
            $e(Yt);
        }
      }
      function Ol(t, e) {
        try {
          var l = e.updateQueue, s = l !== null ? l.lastEffect : null;
          if (s !== null) {
            var u = s.next;
            l = u;
            do {
              if ((l.tag & t) === t) {
                s = void 0;
                var m = l.create, w = l.inst;
                s = m(), w.destroy = s;
              }
              l = l.next;
            } while (l !== u);
          }
        } catch (O) {
          Mt(e, e.return, O);
        }
      }
      function Qn(t, e, l) {
        try {
          var s = e.updateQueue, u = s !== null ? s.lastEffect : null;
          if (u !== null) {
            var m = u.next;
            s = m;
            do {
              if ((s.tag & t) === t) {
                var w = s.inst, O = w.destroy;
                if (O !== void 0) {
                  w.destroy = void 0, u = e;
                  var K = l, I = O;
                  try {
                    I();
                  } catch (nt) {
                    Mt(
                      u,
                      K,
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
        } catch (u) {
          Mt(t, e, u);
        }
      }
      function fn(t, e) {
        var l = t.ref, s = t.refCleanup;
        if (l !== null)
          if (typeof s == "function")
            try {
              s();
            } catch (u) {
              Mt(t, e, u);
            } finally {
              t.refCleanup = null, t = t.alternate, t != null && (t.refCleanup = null);
            }
          else if (typeof l == "function")
            try {
              l(null);
            } catch (u) {
              Mt(t, e, u);
            }
          else l.current = null;
      }
      function ad(t) {
        var e = t.type, l = t.memoizedProps, s = t.stateNode;
        try {
          Ag(s, e, l, t);
        } catch (u) {
          Mt(t, t.return, u);
        }
      }
      function Go(t, e, l) {
        try {
          jg(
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
        return t.tag === 5 || t.tag === 3 || (en ? t.tag === 26 : !1) || (re ? t.tag === 27 && Ka(t.type) : !1) || t.tag === 4;
      }
      function Yo(t) {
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
      function Vo(t, e, l) {
        var s = t.tag;
        if (s === 5 || s === 6)
          t = t.stateNode, e ? Rg(l, t, e) : Cg(l, t);
        else if (s !== 4 && (re && s === 27 && Ka(t.type) && (l = t.stateNode, e = null), t = t.child, t !== null))
          for (Vo(t, e, l), t = t.sibling; t !== null; )
            Vo(t, e, l), t = t.sibling;
      }
      function Yr(t, e, l) {
        var s = t.tag;
        if (s === 5 || s === 6)
          t = t.stateNode, e ? Og(l, t, e) : Tg(l, t);
        else if (s !== 4 && (re && s === 27 && Ka(t.type) && (l = t.stateNode), t = t.child, t !== null))
          for (Yr(t, e, l), t = t.sibling; t !== null; )
            Yr(t, e, l), t = t.sibling;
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
          N0(
            t.type,
            l,
            e,
            t
          );
        } catch (s) {
          Mt(t, t.return, s);
        }
      }
      function qh(t, e) {
        for (rg(t.containerInfo), ce = e; ce !== null; )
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
                      var u = e[s];
                      u.ref.impl = u.nextImpl;
                    }
                  break;
                case 11:
                case 15:
                  break;
                case 1:
                  if ((e & 1024) !== 0 && l !== null) {
                    e = void 0, s = t, u = l.memoizedProps, l = l.memoizedState;
                    var m = s.stateNode;
                    try {
                      var w = va(
                        s.type,
                        u
                      );
                      e = m.getSnapshotBeforeUpdate(
                        w,
                        l
                      ), m.__reactInternalSnapshotBeforeUpdate = e;
                    } catch (O) {
                      Mt(s, s.return, O);
                    }
                  }
                  break;
                case 3:
                  (e & 1024) !== 0 && ye && Gg(t.stateNode.containerInfo);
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
                } catch (w) {
                  Mt(l, l.return, w);
                }
              else {
                var u = va(
                  l.type,
                  e.memoizedProps
                );
                e = e.memoizedState;
                try {
                  t.componentDidUpdate(
                    u,
                    e,
                    t.__reactInternalSnapshotBeforeUpdate
                  );
                } catch (w) {
                  Mt(
                    l,
                    l.return,
                    w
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
              } catch (w) {
                Mt(l, l.return, w);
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
                t = l.type, e = l.memoizedProps, u = l.stateNode;
                try {
                  u0(
                    u,
                    t,
                    e,
                    l
                  );
                } catch (w) {
                  Mt(l, l.return, w);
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
            _n(t, l), s & 4 && ud(t, l), s & 64 && (s = l.memoizedState, s !== null && (s = s.dehydrated, s !== null && (l = Xh.bind(
              null,
              l
            ), Kg(s, l))));
            break;
          case 22:
            if (s = l.memoizedState !== null || Cn, !s) {
              e = e !== null && e.memoizedState !== null || ne, u = Cn;
              var m = ne;
              Cn = s, (ne = e) && !m ? kn(
                t,
                l,
                (l.subtreeFlags & 8772) !== 0
              ) : _n(t, l), Cn = u, ne = m;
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
        e !== null && (t.alternate = null, sd(e)), t.child = null, t.deletions = null, t.sibling = null, t.tag === 5 && (e = t.stateNode, e !== null && pg(e)), t.stateNode = null, t.return = null, t.dependencies = null, t.memoizedProps = null, t.memoizedState = null, t.pendingProps = null, t.stateNode = null, t.updateQueue = null;
      }
      function Pe(t, e, l) {
        for (l = l.child; l !== null; )
          Qo(
            t,
            e,
            l
          ), l = l.sibling;
      }
      function Qo(t, e, l) {
        if (He && typeof He.onCommitFiberUnmount == "function")
          try {
            He.onCommitFiberUnmount(Gl, l);
          } catch {
          }
        switch (l.tag) {
          case 26:
            if (en) {
              ne || fn(l, e), Pe(
                t,
                e,
                l
              ), l.memoizedState ? df(l.memoizedState) : l.stateNode && mf(l.stateNode);
              break;
            }
          case 27:
            if (re) {
              ne || fn(l, e);
              var s = ae, u = Te;
              Ka(l.type) && (ae = l.stateNode, Te = !1), Pe(
                t,
                e,
                l
              ), gf(l.stateNode), ae = s, Te = u;
              break;
            }
          case 5:
            ne || fn(l, e);
          case 6:
            if (ye) {
              if (s = ae, u = Te, ae = null, Pe(
                t,
                e,
                l
              ), ae = s, Te = u, ae !== null)
                if (Te)
                  try {
                    Hg(ae, l.stateNode);
                  } catch (m) {
                    Mt(
                      l,
                      e,
                      m
                    );
                  }
                else
                  try {
                    Dg(ae, l.stateNode);
                  } catch (m) {
                    Mt(
                      l,
                      e,
                      m
                    );
                  }
            } else
              Pe(
                t,
                e,
                l
              );
            break;
          case 18:
            ye && ae !== null && (Te ? b0(
              ae,
              l.stateNode
            ) : g0(ae, l.stateNode));
            break;
          case 4:
            ye ? (s = ae, u = Te, ae = l.stateNode.containerInfo, Te = !0, Pe(
              t,
              e,
              l
            ), ae = s, Te = u) : (mn && rd(
              l.stateNode,
              l,
              tf()
            ), Pe(
              t,
              e,
              l
            ));
            break;
          case 0:
          case 11:
          case 14:
          case 15:
            Qn(2, l, e), ne || Qn(4, l, e), Pe(
              t,
              e,
              l
            );
            break;
          case 1:
            ne || (fn(l, e), s = l.stateNode, typeof s.componentWillUnmount == "function" && nd(
              l,
              e,
              s
            )), Pe(
              t,
              e,
              l
            );
            break;
          case 21:
            Pe(
              t,
              e,
              l
            );
            break;
          case 22:
            ne = (s = ne) || l.memoizedState !== null, Pe(
              t,
              e,
              l
            ), ne = s;
            break;
          default:
            Pe(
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
            f0(t);
          } catch (l) {
            Mt(e, e.return, l);
          }
        }
      }
      function ud(t, e) {
        if (xe && e.memoizedState === null && (t = e.alternate, t !== null && (t = t.memoizedState, t !== null && (t = t.dehydrated, t !== null))))
          try {
            m0(t);
          } catch (l) {
            Mt(e, e.return, l);
          }
      }
      function Lh(t) {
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
      function Vr(t, e) {
        var l = Lh(t);
        e.forEach(function(s) {
          if (!l.has(s)) {
            l.add(s);
            var u = Zh.bind(null, t, s);
            s.then(u, u);
          }
        });
      }
      function ve(t, e) {
        var l = e.deletions;
        if (l !== null)
          for (var s = 0; s < l.length; s++) {
            var u = l[s], m = t, w = e;
            if (ye) {
              var O = w;
              t: for (; O !== null; ) {
                switch (O.tag) {
                  case 27:
                    if (re) {
                      if (Ka(O.type)) {
                        ae = O.stateNode, Te = !1;
                        break t;
                      }
                      break;
                    }
                  case 5:
                    ae = O.stateNode, Te = !1;
                    break t;
                  case 3:
                  case 4:
                    ae = O.stateNode.containerInfo, Te = !0;
                    break t;
                }
                O = O.return;
              }
              if (ae === null) throw Error(o(160));
              Qo(m, w, u), ae = null, Te = !1;
            } else Qo(m, w, u);
            m = u.alternate, m !== null && (m.return = null), u.return = null;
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
            ve(e, t), ke(t), s & 512 && (ne || l === null || fn(l, l.return)), s & 64 && Cn && (t = t.updateQueue, t !== null && (s = t.callbacks, s !== null && (l = t.shared.hiddenCallbacks, t.shared.hiddenCallbacks = l === null ? s : l.concat(s))));
            break;
          case 26:
            if (en) {
              var u = nn;
              if (ve(e, t), ke(t), s & 512 && (ne || l === null || fn(l, l.return)), s & 4) {
                s = l !== null ? l.memoizedState : null;
                var m = t.memoizedState;
                l === null ? m === null ? t.stateNode === null ? t.stateNode = _0(
                  u,
                  t.type,
                  t.memoizedProps,
                  t
                ) : ff(
                  u,
                  t.type,
                  t.stateNode
                ) : t.stateNode = uf(
                  u,
                  m,
                  t.memoizedProps
                ) : s !== m ? (s === null ? l.stateNode !== null && mf(l.stateNode) : df(s), m === null ? ff(
                  u,
                  t.type,
                  t.stateNode
                ) : uf(
                  u,
                  m,
                  t.memoizedProps
                )) : m === null && t.stateNode !== null && Go(
                  t,
                  t.memoizedProps,
                  l.memoizedProps
                );
              }
              break;
            }
          case 27:
            if (re) {
              ve(e, t), ke(t), s & 512 && (ne || l === null || fn(l, l.return)), l !== null && s & 4 && Go(
                t,
                t.memoizedProps,
                l.memoizedProps
              );
              break;
            }
          case 5:
            if (ve(e, t), ke(t), s & 512 && (ne || l === null || fn(l, l.return)), ye) {
              if (t.flags & 32) {
                u = t.stateNode;
                try {
                  Pd(u);
                } catch (tt) {
                  Mt(t, t.return, tt);
                }
              }
              s & 4 && t.stateNode != null && (u = t.memoizedProps, Go(
                t,
                u,
                l !== null ? l.memoizedProps : u
              )), s & 1024 && (js = !0);
            } else
              mn && t.alternate !== null && (t.alternate.stateNode = t.stateNode);
            break;
          case 6:
            if (ve(e, t), ke(t), s & 4 && ye) {
              if (t.stateNode === null)
                throw Error(o(162));
              s = t.memoizedProps, l = l !== null ? l.memoizedProps : s, u = t.stateNode;
              try {
                Mg(u, l, s);
              } catch (tt) {
                Mt(t, t.return, tt);
              }
            }
            break;
          case 3:
            if (en ? (S0(), u = nn, nn = hs(e.containerInfo), ve(e, t), nn = u) : ve(e, t), ke(t), s & 4) {
              if (ye && xe && l !== null && l.memoizedState.isDehydrated)
                try {
                  d0(e.containerInfo);
                } catch (tt) {
                  Mt(t, t.return, tt);
                }
              if (mn) {
                s = e.containerInfo, l = e.pendingChildren;
                try {
                  nf(s, l);
                } catch (tt) {
                  Mt(t, t.return, tt);
                }
              }
            }
            js && (js = !1, fd(t));
            break;
          case 4:
            en ? (l = nn, nn = hs(
              t.stateNode.containerInfo
            ), ve(e, t), ke(t), nn = l) : (ve(e, t), ke(t)), s & 4 && mn && rd(
              t.stateNode,
              t,
              t.stateNode.pendingChildren
            );
            break;
          case 12:
            ve(e, t), ke(t);
            break;
          case 31:
            ve(e, t), ke(t), s & 4 && (s = t.updateQueue, s !== null && (t.updateQueue = null, Vr(t, s)));
            break;
          case 13:
            ve(e, t), ke(t), t.child.flags & 8192 && t.memoizedState !== null != (l !== null && l.memoizedState !== null) && (gi = Ne()), s & 4 && (s = t.updateQueue, s !== null && (t.updateQueue = null, Vr(t, s)));
            break;
          case 22:
            u = t.memoizedState !== null;
            var w = l !== null && l.memoizedState !== null, O = Cn, K = ne;
            if (Cn = O || u, ne = K || w, ve(e, t), ne = K, Cn = O, ke(t), s & 8192 && (e = t.stateNode, e._visibility = u ? e._visibility & -2 : e._visibility | 1, u && (l === null || w || Cn || ne || ya(t)), ye)) {
              t: if (l = null, ye)
                for (e = t; ; ) {
                  if (e.tag === 5 || en && e.tag === 26) {
                    if (l === null) {
                      w = l = e;
                      try {
                        m = w.stateNode, u ? Bg(m) : qg(
                          w.stateNode,
                          w.memoizedProps
                        );
                      } catch (tt) {
                        Mt(w, w.return, tt);
                      }
                    }
                  } else if (e.tag === 6) {
                    if (l === null) {
                      w = e;
                      try {
                        var I = w.stateNode;
                        u ? Ug(I) : Lg(I, w.memoizedProps);
                      } catch (tt) {
                        Mt(w, w.return, tt);
                      }
                    }
                  } else if (e.tag === 18) {
                    if (l === null) {
                      w = e;
                      try {
                        var nt = w.stateNode;
                        u ? v0(nt) : y0(w.stateNode);
                      } catch (tt) {
                        Mt(w, w.return, tt);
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
            s & 4 && (s = t.updateQueue, s !== null && (l = s.retryQueue, l !== null && (s.retryQueue = null, Vr(t, l))));
            break;
          case 19:
            ve(e, t), ke(t), s & 4 && (s = t.updateQueue, s !== null && (t.updateQueue = null, Vr(t, s)));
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
                    var u = l.stateNode, m = Yo(t);
                    Yr(t, m, u);
                    break;
                  }
                case 5:
                  var w = l.stateNode;
                  l.flags & 32 && (Pd(w), l.flags &= -33);
                  var O = Yo(t);
                  Yr(t, O, w);
                  break;
                case 3:
                case 4:
                  var K = l.stateNode.containerInfo, I = Yo(t);
                  Vo(
                    t,
                    I,
                    K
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
            fd(e), e.tag === 5 && e.flags & 1024 && yg(e.stateNode), t = t.sibling;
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
              fn(e, e.return);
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
              fn(e, e.return), ya(e);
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
          var s = e.alternate, u = t, m = e, w = m.flags;
          switch (m.tag) {
            case 0:
            case 11:
            case 15:
              kn(
                u,
                m,
                l
              ), Ol(4, m);
              break;
            case 1:
              if (kn(
                u,
                m,
                l
              ), s = m, u = s.stateNode, typeof u.componentDidMount == "function")
                try {
                  u.componentDidMount();
                } catch (I) {
                  Mt(s, s.return, I);
                }
              if (s = m, u = s.updateQueue, u !== null) {
                var O = s.stateNode;
                try {
                  var K = u.shared.hiddenCallbacks;
                  if (K !== null)
                    for (u.shared.hiddenCallbacks = null, u = 0; u < K.length; u++)
                      Zc(K[u], O);
                } catch (I) {
                  Mt(s, s.return, I);
                }
              }
              l && w & 64 && ed(m), Rl(m, m.return);
              break;
            case 27:
              re && id(m);
            case 26:
            case 5:
              kn(
                u,
                m,
                l
              ), l && s === null && w & 4 && ad(m), Rl(m, m.return);
              break;
            case 12:
              kn(
                u,
                m,
                l
              );
              break;
            case 31:
              kn(
                u,
                m,
                l
              ), l && w & 4 && cd(u, m);
              break;
            case 13:
              kn(
                u,
                m,
                l
              ), l && w & 4 && ud(u, m);
              break;
            case 22:
              m.memoizedState === null && kn(
                u,
                m,
                l
              ), Rl(m, m.return);
              break;
            case 30:
              break;
            default:
              kn(
                u,
                m,
                l
              );
          }
          e = e.sibling;
        }
      }
      function Ko(t, e) {
        var l = null;
        t !== null && t.memoizedState !== null && t.memoizedState.cachePool !== null && (l = t.memoizedState.cachePool.pool), t = null, e.memoizedState !== null && e.memoizedState.cachePool !== null && (t = e.memoizedState.cachePool.pool), t !== l && (t != null && t.refCount++, l != null && Un(l));
      }
      function Xo(t, e) {
        t = null, e.alternate !== null && (t = e.alternate.memoizedState.cache), e = e.memoizedState.cache, e !== t && (e.refCount++, t != null && Un(t));
      }
      function tn(t, e, l, s) {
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
        var u = e.flags;
        switch (e.tag) {
          case 0:
          case 11:
          case 15:
            tn(
              t,
              e,
              l,
              s
            ), u & 2048 && Ol(9, e);
            break;
          case 1:
            tn(
              t,
              e,
              l,
              s
            );
            break;
          case 3:
            tn(
              t,
              e,
              l,
              s
            ), u & 2048 && (t = null, e.alternate !== null && (t = e.alternate.memoizedState.cache), e = e.memoizedState.cache, e !== t && (e.refCount++, t != null && Un(t)));
            break;
          case 12:
            if (u & 2048) {
              tn(
                t,
                e,
                l,
                s
              ), t = e.stateNode;
              try {
                var m = e.memoizedProps, w = m.id, O = m.onPostCommit;
                typeof O == "function" && O(
                  w,
                  e.alternate === null ? "mount" : "update",
                  t.passiveEffectDuration,
                  -0
                );
              } catch (K) {
                Mt(e, e.return, K);
              }
            } else
              tn(
                t,
                e,
                l,
                s
              );
            break;
          case 31:
            tn(
              t,
              e,
              l,
              s
            );
            break;
          case 13:
            tn(
              t,
              e,
              l,
              s
            );
            break;
          case 23:
            break;
          case 22:
            m = e.stateNode, w = e.alternate, e.memoizedState !== null ? m._visibility & 2 ? tn(
              t,
              e,
              l,
              s
            ) : Dl(
              t,
              e
            ) : m._visibility & 2 ? tn(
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
            )), u & 2048 && Ko(w, e);
            break;
          case 24:
            tn(
              t,
              e,
              l,
              s
            ), u & 2048 && Xo(e.alternate, e);
            break;
          default:
            tn(
              t,
              e,
              l,
              s
            );
        }
      }
      function qa(t, e, l, s, u) {
        for (u = u && ((e.subtreeFlags & 10256) !== 0 || !1), e = e.child; e !== null; ) {
          var m = t, w = e, O = l, K = s, I = w.flags;
          switch (w.tag) {
            case 0:
            case 11:
            case 15:
              qa(
                m,
                w,
                O,
                K,
                u
              ), Ol(8, w);
              break;
            case 23:
              break;
            case 22:
              var nt = w.stateNode;
              w.memoizedState !== null ? nt._visibility & 2 ? qa(
                m,
                w,
                O,
                K,
                u
              ) : Dl(
                m,
                w
              ) : (nt._visibility |= 2, qa(
                m,
                w,
                O,
                K,
                u
              )), u && I & 2048 && Ko(
                w.alternate,
                w
              );
              break;
            case 24:
              qa(
                m,
                w,
                O,
                K,
                u
              ), u && I & 2048 && Xo(w.alternate, w);
              break;
            default:
              qa(
                m,
                w,
                O,
                K,
                u
              );
          }
          e = e.sibling;
        }
      }
      function Dl(t, e) {
        if (e.subtreeFlags & 10256)
          for (e = e.child; e !== null; ) {
            var l = t, s = e, u = s.flags;
            switch (s.tag) {
              case 22:
                Dl(l, s), u & 2048 && Ko(
                  s.alternate,
                  s
                );
                break;
              case 24:
                Dl(l, s), u & 2048 && Xo(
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
                z0(
                  l,
                  nn,
                  t.memoizedState,
                  t.memoizedProps
                );
              else {
                var s = t.stateNode, u = t.type;
                t = t.memoizedProps, ((e & 335544128) === e || fs(u, t)) && Id(l, s, u, t);
              }
            break;
          case 5:
            xa(
              t,
              e,
              l
            ), t.flags & rl && (s = t.stateNode, u = t.type, t = t.memoizedProps, ((e & 335544128) === e || fs(u, t)) && Id(l, s, u, t));
            break;
          case 3:
          case 4:
            en ? (s = nn, nn = hs(
              t.stateNode.containerInfo
            ), xa(
              t,
              e,
              l
            ), nn = s) : xa(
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
            t.memoizedState !== null && e._visibility & 2 && (t.return === null || t.return.tag !== 13) ? (e._visibility &= -3, Qr(t)) : Hl(t);
            break;
          default:
            Hl(t);
        }
      }
      function Qr(t) {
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
              Qn(8, e, e.return), Qr(e);
              break;
            case 22:
              l = e.stateNode, l._visibility & 2 && (l._visibility &= -3, Qr(e));
              break;
            default:
              Qr(e);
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
              var u = s.sibling, m = s.return;
              if (sd(s), s === l) {
                ce = null;
                break t;
              }
              if (u !== null) {
                u.return = m, ce = u;
                break t;
              }
              ce = m;
            }
        }
      }
      function Zo(t) {
        var e = ug(t);
        if (e != null) {
          if (typeof e.memoizedProps["data-testname"] != "string")
            throw Error(o(364));
          return e;
        }
        if (t = _g(t), t === null) throw Error(o(362));
        return t.stateNode.current;
      }
      function Jo(t, e) {
        var l = t.tag;
        switch (e.$$typeof) {
          case di:
            if (t.type === e.value) return !0;
            break;
          case fi:
            t: {
              for (e = e.value, t = [t, 0], l = 0; l < t.length; ) {
                var s = t[l++], u = s.tag, m = t[l++], w = e[m];
                if (u !== 5 && u !== 26 && u !== 27 || !Ll(s)) {
                  for (; w != null && Jo(s, w); )
                    m++, w = e[m];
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
          case mi:
            if ((l === 5 || l === 26 || l === 27) && Eg(t.stateNode, e.value))
              return !0;
            break;
          case hi:
            if ((l === 5 || l === 6 || l === 26 || l === 27) && (t = Sg(t), t !== null && 0 <= t.indexOf(e.value)))
              return !0;
            break;
          case pi:
            if ((l === 5 || l === 26 || l === 27) && (t = t.memoizedProps["data-testname"], typeof t == "string" && t.toLowerCase() === e.value.toLowerCase()))
              return !0;
            break;
          default:
            throw Error(o(365));
        }
        return !1;
      }
      function Wo(t) {
        switch (t.$$typeof) {
          case di:
            return "<" + (v(t.value) || "Unknown") + ">";
          case fi:
            return ":has(" + (Wo(t) || "") + ")";
          case mi:
            return '[role="' + t.value + '"]';
          case hi:
            return '"' + t.value + '"';
          case pi:
            return '[data-testname="' + t.value + '"]';
          default:
            throw Error(o(365));
        }
      }
      function vd(t, e) {
        var l = [];
        t = [t, 0];
        for (var s = 0; s < t.length; ) {
          var u = t[s++], m = u.tag, w = t[s++], O = e[w];
          if (m !== 5 && m !== 26 && m !== 27 || !Ll(u)) {
            for (; O != null && Jo(u, O); )
              w++, O = e[w];
            if (w === e.length) l.push(u);
            else
              for (u = u.child; u !== null; )
                t.push(u, w), u = u.sibling;
          }
        }
        return l;
      }
      function $o(t, e) {
        if (!ql) throw Error(o(363));
        t = Zo(t), t = vd(t, e), e = [], t = Array.from(t);
        for (var l = 0; l < t.length; ) {
          var s = t[l++], u = s.tag;
          if (u === 5 || u === 26 || u === 27)
            Ll(s) || e.push(s.stateNode);
          else
            for (s = s.child; s !== null; )
              t.push(s), s = s.sibling;
        }
        return e;
      }
      function Oe() {
        return (zt & 2) !== 0 && Tt !== 0 ? Tt & -Tt : mt.T !== null ? kl() : fg();
      }
      function yd() {
        if (Le === 0)
          if ((Tt & 536870912) === 0 || Ct) {
            var t = Ir;
            Ir <<= 1, (Ir & 3932160) === 0 && (Ir = 262144), Le = t;
          } else Le = 536870912;
        return t = Ue.current, t !== null && (t.flags |= 32), Le;
      }
      function ze(t, e, l) {
        (t === Bt && (Rt === 2 || Rt === 9) || t.cancelPendingCommit !== null) && (La(t, 0), Kn(
          t,
          Tt,
          Le,
          !1
        )), F(t, l), ((zt & 2) === 0 || t !== Bt) && (t === Bt && ((zt & 2) === 0 && (Ma |= l), Wt === 4 && Kn(
          t,
          Tt,
          Le,
          !1
        )), Ye(t));
      }
      function xd(t, e, l) {
        if ((zt & 6) !== 0) throw Error(o(327));
        var s = !l && (e & 127) === 0 && (e & t.expiredLanes) === 0 || E(t, e), u = s ? Vh(t, e) : Io(t, e, !0), m = s;
        do {
          if (u === 0) {
            il && !s && Kn(t, e, 0, !1);
            break;
          } else {
            if (l = t.current.alternate, m && !Gh(l)) {
              u = Io(t, e, !1), m = !1;
              continue;
            }
            if (u === 2) {
              if (m = e, t.errorRecoveryDisabledLanes & m)
                var w = 0;
              else
                w = t.pendingLanes & -536870913, w = w !== 0 ? w : w & 536870912 ? 536870912 : 0;
              if (w !== 0) {
                e = w;
                t: {
                  var O = t;
                  u = Wl;
                  var K = xe && O.current.memoizedState.isDehydrated;
                  if (K && (La(O, w).flags |= 256), w = Io(
                    O,
                    w,
                    !1
                  ), w !== 2) {
                    if (Os && !K) {
                      O.errorRecoveryDisabledLanes |= m, Ma |= m, u = 4;
                      break t;
                    }
                    m = Ce, Ce = u, m !== null && (Ce === null ? Ce = m : Ce.push.apply(
                      Ce,
                      m
                    ));
                  }
                  u = w;
                }
                if (m = !1, u !== 2) continue;
              }
            }
            if (u === 1) {
              La(t, 0), Kn(t, e, 0, !0);
              break;
            }
            t: {
              switch (s = t, m = u, m) {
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
              if ((e & 62914560) === e && (u = gi + 300 - Ne(), 10 < u)) {
                if (Kn(
                  s,
                  e,
                  Le,
                  !In
                ), G(s, 0, !0) !== 0) break t;
                An = e, s.timeoutHandle = sg(
                  wd.bind(
                    null,
                    s,
                    l,
                    Ce,
                    bi,
                    Ds,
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
                  u
                );
                break t;
              }
              wd(
                s,
                l,
                Ce,
                bi,
                Ds,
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
      function wd(t, e, l, s, u, m, w, O, K, I, nt, tt, it, xt) {
        if (t.timeoutHandle = _a, tt = e.subtreeFlags, tt & 8192 || (tt & 16785408) === 16785408) {
          tt = bg(), pd(
            e,
            m,
            tt
          );
          var pe = (m & 62914560) === m ? gi - Ne() : (m & 4194048) === m ? Nf - Ne() : 0;
          if (pe = vg(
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
                u,
                w,
                O,
                K,
                nt,
                tt,
                null,
                it,
                xt
              )
            ), Kn(t, m, w, !I);
            return;
          }
        }
        Md(
          t,
          e,
          m,
          l,
          s,
          u,
          w,
          O,
          K
        );
      }
      function Gh(t) {
        for (var e = t; ; ) {
          var l = e.tag;
          if ((l === 0 || l === 11 || l === 15) && e.flags & 16384 && (l = e.updateQueue, l !== null && (l = l.stores, l !== null)))
            for (var s = 0; s < l.length; s++) {
              var u = l[s], m = u.getSnapshot;
              u = u.value;
              try {
                if (!Be(m(), u)) return !1;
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
        e &= ~Rs, e &= ~Ma, t.suspendedLanes |= e, t.pingedLanes &= ~e, s && (t.warmLanes |= e), s = t.expirationTimes;
        for (var u = e; 0 < u; ) {
          var m = 31 - De(u), w = 1 << m;
          s[m] = -1, u &= ~w;
        }
        l !== 0 && b(t, l, e);
      }
      function _d() {
        return (zt & 6) === 0 ? (Ae(0), !1) : !0;
      }
      function Fo() {
        if (Nt !== null) {
          if (Rt === 0)
            var t = Nt.return;
          else
            t = Nt, Nn = Sa = null, vo(t), tl = null, Kl = 0, t = Nt;
          for (; t !== null; )
            td(t.alternate, t), t = t.return;
          Nt = null;
        }
      }
      function La(t, e) {
        var l = t.timeoutHandle;
        l !== _a && (t.timeoutHandle = _a, cg(l)), l = t.cancelPendingCommit, l !== null && (t.cancelPendingCommit = null, l()), An = 0, Fo(), Bt = t, Nt = l = Sn(t.current, null), Tt = e, Rt = 0, qe = null, In = !1, il = E(t, e), Os = !1, ol = Le = Rs = Ma = Pn = Wt = 0, Ce = Wl = null, Ds = !1, (e & 8) !== 0 && (e |= e & 32);
        var s = t.entangledLanes;
        if (s !== 0)
          for (t = t.entanglements, s &= e; 0 < s; ) {
            var u = 31 - De(s), m = 1 << u;
            e |= t[u], s &= ~m;
          }
        return Mn = e, zr(), l;
      }
      function kd(t, e) {
        wt = null, mt.H = Zl, e === Pa || e === ii ? (e = Pt(), Rt = 3) : e === Es ? (e = Pt(), Rt = 4) : Rt = e === Ms ? 8 : e !== null && typeof e == "object" && typeof e.then == "function" ? 6 : 1, qe = e, Nt === null && (Wt = 1, Hr(
          t,
          L(e, t.current)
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
        return mt.A = G0, t;
      }
      function Kr() {
        Wt = 4, In || (Tt & 4194048) !== Tt && Ue.current !== null || (il = !0), (Pn & 134217727) === 0 && (Ma & 134217727) === 0 || Bt === null || Kn(
          Bt,
          Tt,
          Le,
          !1
        );
      }
      function Io(t, e, l) {
        var s = zt;
        zt |= 2;
        var u = Ed(), m = zd();
        (Bt !== t || Tt !== e) && (bi = null, La(t, e)), e = !1;
        var w = Wt;
        t: do
          try {
            if (Rt !== 0 && Nt !== null) {
              var O = Nt, K = qe;
              switch (Rt) {
                case 8:
                  Fo(), w = 6;
                  break t;
                case 3:
                case 2:
                case 9:
                case 6:
                  Ue.current === null && (e = !0);
                  var I = Rt;
                  if (Rt = 0, qe = null, Ga(t, O, K, I), l && il) {
                    w = 0;
                    break t;
                  }
                  break;
                default:
                  I = Rt, Rt = 0, qe = null, Ga(t, O, K, I);
              }
            }
            Yh(), w = Wt;
            break;
          } catch (nt) {
            kd(t, nt);
          }
        while (!0);
        return e && t.shellSuspendCounter++, Nn = Sa = null, zt = s, mt.H = u, mt.A = m, Nt === null && (Bt = null, Tt = 0, zr()), w;
      }
      function Yh() {
        for (; Nt !== null; ) Nd(Nt);
      }
      function Vh(t, e) {
        var l = zt;
        zt |= 2;
        var s = Ed(), u = zd();
        Bt !== t || Tt !== e ? (bi = null, $l = Ne() + 500, La(t, e)) : il = E(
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
                  var w = null;
                  switch (Nt.tag) {
                    case 26:
                      w = Nt.memoizedState;
                    case 5:
                    case 27:
                      var O = Nt, K = O.type, I = O.pendingProps;
                      if (w ? pf(w) : Fd(O.stateNode, K, I)) {
                        Rt = 0, qe = null;
                        var nt = O.sibling;
                        if (nt !== null) Nt = nt;
                        else {
                          var tt = O.return;
                          tt !== null ? (Nt = tt, Xr(tt)) : Nt = null;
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
                  Fo(), Wt = 6;
                  break t;
                default:
                  throw Error(o(462));
              }
            }
            Qh();
            break;
          } catch (it) {
            kd(t, it);
          }
        while (!0);
        return Nn = Sa = null, mt.H = s, mt.A = u, zt = l, Nt !== null ? 0 : (Bt = null, Tt = 0, zr(), Wt);
      }
      function Qh() {
        for (; Nt !== null && !M0(); )
          Nd(Nt);
      }
      function Nd(t) {
        var e = Wu(
          t.alternate,
          t,
          Mn
        );
        t.memoizedProps = t.pendingProps, e === null ? Xr(t) : Nt = e;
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
            vo(e);
          default:
            td(l, e), e = Nt = Ud(e, Mn), e = Wu(l, e, Mn);
        }
        t.memoizedProps = t.pendingProps, e === null ? Xr(t) : Nt = e;
      }
      function Ga(t, e, l, s) {
        Nn = Sa = null, vo(e), tl = null, Kl = 0;
        var u = e.return;
        try {
          if (Rh(
            t,
            u,
            e,
            l,
            Tt
          )) {
            Wt = 1, Hr(
              t,
              L(l, t.current)
            ), Nt = null;
            return;
          }
        } catch (m) {
          if (u !== null) throw Nt = u, m;
          Wt = 1, Hr(
            t,
            L(l, t.current)
          ), Nt = null;
          return;
        }
        e.flags & 32768 ? (Ct || s === 1 ? t = !0 : il || (Tt & 536870912) !== 0 ? t = !1 : (In = t = !0, (s === 2 || s === 9 || s === 3 || s === 6) && (s = Ue.current, s !== null && s.tag === 13 && (s.flags |= 16384))), Cd(e, t)) : Xr(e);
      }
      function Xr(t) {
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
          var l = Bh(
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
          var l = Uh(t.alternate, t);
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
      function Md(t, e, l, s, u, m, w, O, K) {
        t.cancelPendingCommit = null;
        do
          Bl();
        while (ie !== 0);
        if ((zt & 6) !== 0) throw Error(o(327));
        if (e !== null) {
          if (e === t.current)
            throw Error(o(177));
          if (m = e.lanes | e.childLanes, m |= zs, _(
            t,
            l,
            m,
            w,
            O,
            K
          ), t === Bt && (Nt = Bt = null, Tt = 0), sl = e, ea = t, An = l, Hs = m, Bs = u, Tf = s, (e.subtreeFlags & 10256) !== 0 || (e.flags & 10256) !== 0 ? (t.callbackNode = null, t.callbackPriority = 0, Jh(vs, function() {
            return Dd(), null;
          })) : (t.callbackNode = null, t.callbackPriority = 0), s = (e.flags & 13878) !== 0, (e.subtreeFlags & 13878) !== 0 || s) {
            s = mt.T, mt.T = null, u = zn(), se(2), w = zt, zt |= 4;
            try {
              qh(t, e, l);
            } finally {
              zt = w, se(u), mt.T = s;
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
            var u = zt;
            zt |= 4;
            try {
              dd(e, t), ig(t.containerInfo);
            } finally {
              zt = u, se(s), mt.T = l;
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
            var u = zt;
            zt |= 4;
            try {
              od(t, e.alternate, e);
            } finally {
              zt = u, se(s), mt.T = l;
            }
          }
          ie = 3;
        }
      }
      function Od() {
        if (ie === 4 || ie === 3) {
          ie = 0, A0();
          var t = ea, e = sl, l = An, s = Tf;
          (e.subtreeFlags & 10256) !== 0 || (e.flags & 10256) !== 0 ? ie = 5 : (ie = 0, sl = ea = null, Rd(t, t.pendingLanes));
          var u = t.pendingLanes;
          if (u === 0 && (ta = null), T(l), e = e.stateNode, He && typeof He.onCommitFiberRoot == "function")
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
            e = mt.T, u = zn(), se(2), mt.T = null;
            try {
              for (var m = t.onRecoverableError, w = 0; w < s.length; w++) {
                var O = s[w];
                m(O.value, {
                  componentStack: O.stack
                });
              }
            } finally {
              mt.T = e, se(u);
            }
          }
          (An & 3) !== 0 && Bl(), Ye(t), u = t.pendingLanes, (l & 261930) !== 0 && (u & 42) !== 0 ? t === Us ? Fl++ : (Fl = 0, Us = t) : Fl = 0, xe && h0(), Ae(0);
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
        var t = ea, e = Hs;
        Hs = 0;
        var l = T(An), s = 32 > l ? 32 : l;
        l = mt.T;
        var u = zn();
        try {
          se(s), mt.T = null, s = Bs, Bs = null;
          var m = ea, w = An;
          if (ie = 0, sl = ea = null, An = 0, (zt & 6) !== 0)
            throw Error(o(331));
          var O = zt;
          if (zt |= 4, gd(m.current), md(
            m,
            m.current,
            w,
            s
          ), zt = O, Ae(0, !1), He && typeof He.onPostCommitFiberRoot == "function")
            try {
              He.onPostCommitFiberRoot(Gl, m);
            } catch {
            }
          return !0;
        } finally {
          se(u), mt.T = l, Rd(t, e);
        }
      }
      function Hd(t, e, l) {
        e = L(l, e), e = Mo(t.stateNode, e, 2), t = Gn(t, e, 2), t !== null && (F(t, 2), Ye(t));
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
                t = L(l, t), l = Du(2), s = Gn(e, l, 2), s !== null && (Hu(
                  l,
                  s,
                  e,
                  t
                ), F(s, 2), Ye(s));
                break;
              }
            }
            e = e.return;
          }
      }
      function Po(t, e, l) {
        var s = t.pingCache;
        if (s === null) {
          s = t.pingCache = new Y0();
          var u = /* @__PURE__ */ new Set();
          s.set(e, u);
        } else
          u = s.get(e), u === void 0 && (u = /* @__PURE__ */ new Set(), s.set(e, u));
        u.has(l) || (Os = !0, u.add(l), t = Kh.bind(null, t, e, l), e.then(t, t));
      }
      function Kh(t, e, l) {
        var s = t.pingCache;
        s !== null && s.delete(e), t.pingedLanes |= t.suspendedLanes & l, t.warmLanes &= ~l, Bt === t && (Tt & l) === l && (Wt === 4 || Wt === 3 && (Tt & 62914560) === Tt && 300 > Ne() - gi ? (zt & 2) === 0 && La(t, 0) : Rs |= l, ol === Tt && (ol = 0)), Ye(t);
      }
      function Bd(t, e) {
        e === 0 && (e = X()), t = ba(t, e), t !== null && (F(t, e), Ye(t));
      }
      function Xh(t) {
        var e = t.memoizedState, l = 0;
        e !== null && (l = e.retryLane), Bd(t, l);
      }
      function Zh(t, e) {
        var l = 0;
        switch (t.tag) {
          case 31:
          case 13:
            var s = t.stateNode, u = t.memoizedState;
            u !== null && (l = u.retryLane);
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
      function Jh(t, e) {
        return ti(t, e);
      }
      function Wh(t, e, l, s) {
        this.tag = t, this.key = l, this.sibling = this.child = this.return = this.stateNode = this.type = this.elementType = null, this.index = 0, this.refCleanup = this.ref = null, this.pendingProps = e, this.dependencies = this.memoizedState = this.updateQueue = this.memoizedProps = null, this.mode = s, this.subtreeFlags = this.flags = 0, this.deletions = null, this.childLanes = this.lanes = 0, this.alternate = null;
      }
      function ts(t) {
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
      function Zr(t, e, l, s, u, m) {
        var w = 0;
        if (s = t, typeof t == "function") ts(t) && (w = 1);
        else if (typeof t == "string")
          w = en && re ? sf(t, l, fe.current) ? 26 : bf(t) ? 27 : 5 : en ? sf(
            t,
            l,
            fe.current
          ) ? 26 : 5 : re && bf(t) ? 27 : 5;
        else
          t: switch (t) {
            case us:
              return t = r(31, l, e, u), t.elementType = us, t.lanes = m, t;
            case Va:
              return wa(
                l.children,
                u,
                m,
                e
              );
            case Kd:
              w = 8, u |= 24;
              break;
            case rs:
              return t = r(12, l, e, u | 2), t.elementType = rs, t.lanes = m, t;
            case os:
              return t = r(13, l, e, u), t.elementType = os, t.lanes = m, t;
            case ss:
              return t = r(19, l, e, u), t.elementType = ss, t.lanes = m, t;
            default:
              if (typeof t == "object" && t !== null)
                switch (t.$$typeof) {
                  case Xn:
                    w = 10;
                    break t;
                  case Xd:
                    w = 9;
                    break t;
                  case is:
                    w = 11;
                    break t;
                  case cs:
                    w = 14;
                    break t;
                  case Zn:
                    w = 16, s = null;
                    break t;
                }
              w = 29, l = Error(
                o(
                  130,
                  t === null ? "null" : typeof t,
                  ""
                )
              ), s = null;
          }
        return e = r(w, l, e, u), e.elementType = t, e.type = s, e.lanes = m, e;
      }
      function wa(t, e, l, s) {
        return t = r(7, t, s, e), t.lanes = l, t;
      }
      function es(t, e, l) {
        return t = r(6, t, null, e), t.lanes = l, t;
      }
      function qd(t) {
        var e = r(18, null, null, 0);
        return e.stateNode = t, e;
      }
      function ns(t, e, l) {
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
      function $h(t, e, l, s, u, m, w, O, K) {
        this.tag = 1, this.containerInfo = t, this.pingCache = this.current = this.pendingChildren = null, this.timeoutHandle = _a, this.callbackNode = this.next = this.pendingContext = this.context = this.cancelPendingCommit = null, this.callbackPriority = 0, this.expirationTimes = Z(-1), this.entangledLanes = this.shellSuspendCounter = this.errorRecoveryDisabledLanes = this.expiredLanes = this.warmLanes = this.pingedLanes = this.suspendedLanes = this.pendingLanes = 0, this.entanglements = Z(0), this.hiddenUpdates = Z(null), this.identifierPrefix = s, this.onUncaughtError = u, this.onCaughtError = m, this.onRecoverableError = w, this.pooledCache = null, this.pooledCacheLanes = 0, this.formState = K, this.incompleteTransitions = /* @__PURE__ */ new Map();
      }
      function Ld(t, e, l, s, u, m, w, O, K, I, nt, tt) {
        return t = new $h(
          t,
          e,
          l,
          w,
          K,
          I,
          nt,
          tt,
          O
        ), e = 1, m === !0 && (e |= 24), m = r(3, null, null, e), t.current = m, m.stateNode = t, e = Bn(), e.refCount++, t.pooledCache = e, e.refCount++, m.memoizedState = {
          element: s,
          isDehydrated: l,
          cache: e
        }, oo(m), t;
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
      function Vd(t, e, l, s, u, m) {
        u = Gd(u), s.context === null ? s.context = u : s.pendingContext = u, s = Ln(e), s.payload = { element: l }, m = m === void 0 ? null : m, m !== null && (s.callback = m), l = Gn(t, s, e), l !== null && (ze(l, t, e), zl(l, t, e));
      }
      function Qd(t, e) {
        if (t = t.memoizedState, t !== null && t.dehydrated !== null) {
          var l = t.retryLane;
          t.retryLane = l !== 0 && l < e ? l : e;
        }
      }
      function as(t, e) {
        Qd(t, e), (t = t.alternate) && Qd(t, e);
      }
      var Et = {}, Fh = vb, Re = np(), ls = Object.assign, Ih = Symbol.for("react.element"), Jr = Symbol.for("react.transitional.element"), Ya = Symbol.for("react.portal"), Va = Symbol.for("react.fragment"), Kd = Symbol.for("react.strict_mode"), rs = Symbol.for("react.profiler"), Xd = Symbol.for("react.consumer"), Xn = Symbol.for("react.context"), is = Symbol.for("react.forward_ref"), os = Symbol.for("react.suspense"), ss = Symbol.for("react.suspense_list"), cs = Symbol.for("react.memo"), Zn = Symbol.for("react.lazy"), us = Symbol.for("react.activity"), Ph = Symbol.for("react.memo_cache_sentinel"), Zd = Symbol.iterator, tg = Symbol.for("react.client.reference"), Wr = Array.isArray, mt = Fh.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE, eg = a.rendererVersion, ng = a.rendererPackageName, Jd = a.extraDevToolsConfig, Ul = a.getPublicInstance, ag = a.getRootHostContext, lg = a.getChildHostContext, rg = a.prepareForCommit, ig = a.resetAfterCommit, og = a.createInstance;
      a.cloneMutableInstance;
      var ds = a.appendInitialChild, Wd = a.finalizeInitialChildren, $r = a.shouldSetTextContent, $d = a.createTextInstance;
      a.cloneMutableTextInstance;
      var sg = a.scheduleTimeout, cg = a.cancelTimeout, _a = a.noTimeout, En = a.isPrimaryRenderer;
      a.warnsIfNotActing;
      var ye = a.supportsMutation, mn = a.supportsPersistence, xe = a.supportsHydration, ug = a.getInstanceFromNode;
      a.beforeActiveInstanceBlur;
      var dg = a.preparePortalMount;
      a.prepareScopeUpdate, a.getInstanceFromScope;
      var se = a.setCurrentUpdatePriority, zn = a.getCurrentUpdatePriority, fg = a.resolveUpdatePriority;
      a.trackSchedulerEvent, a.resolveEventType, a.resolveEventTimeStamp;
      var mg = a.shouldAttemptEagerTransition, pg = a.detachDeletedInstance;
      a.requestPostPaintCallback;
      var hg = a.maySuspendCommit, gg = a.maySuspendCommitOnUpdate, fs = a.maySuspendCommitInSyncRender, Fd = a.preloadInstance, bg = a.startSuspendingCommit, Id = a.suspendInstance;
      a.suspendOnActiveViewTransition;
      var vg = a.waitForCommitToBeReady;
      a.getSuspendedCommitReason;
      var Qa = a.NotPendingTransition, ka = a.HostTransitionContext, yg = a.resetFormInstance;
      a.bindToConsole;
      var xg = a.supportsMicrotasks, wg = a.scheduleMicrotask, ql = a.supportsTestSelectors, _g = a.findFiberRoot, kg = a.getBoundingRect, Sg = a.getTextContent, Ll = a.isHiddenSubtree, Eg = a.matchAccessibilityRole, zg = a.setFocusIfFocusable, Ng = a.setupIntersectionObserver, Tg = a.appendChild, Cg = a.appendChildToContainer, Mg = a.commitTextUpdate, Ag = a.commitMount, jg = a.commitUpdate, Og = a.insertBefore, Rg = a.insertInContainerBefore, Dg = a.removeChild, Hg = a.removeChildFromContainer, Pd = a.resetTextContent, Bg = a.hideInstance, Ug = a.hideTextInstance, qg = a.unhideInstance, Lg = a.unhideTextInstance;
      a.cancelViewTransitionName, a.cancelRootViewTransitionName, a.restoreRootViewTransitionName, a.cloneRootViewTransitionContainer, a.removeRootViewTransitionClone, a.measureClonedInstance, a.hasInstanceChanged, a.hasInstanceAffectedParent, a.startViewTransition, a.startGestureTransition, a.stopViewTransition, a.getCurrentGestureOffset, a.createViewTransitionInstance;
      var Gg = a.clearContainer;
      a.createFragmentInstance, a.updateFragmentInstanceFiber, a.commitNewChildToFragmentInstance, a.deleteChildFromFragmentInstance;
      var Yg = a.cloneInstance, tf = a.createContainerChildSet, ef = a.appendChildToContainerChildSet, Vg = a.finalizeContainerChildren, nf = a.replaceContainerChildren, af = a.cloneHiddenInstance, lf = a.cloneHiddenTextInstance, ms = a.isSuspenseInstancePending, ps = a.isSuspenseInstanceFallback, Qg = a.getSuspenseInstanceFallbackErrorDetails, Kg = a.registerSuspenseInstanceRetry, Xg = a.canHydrateFormStateMarker, Zg = a.isFormStateMarkerMatching, rf = a.getNextHydratableSibling, Jg = a.getNextHydratableSiblingAfterSingleton, Wg = a.getFirstHydratableChild, $g = a.getFirstHydratableChildWithinContainer, Fg = a.getFirstHydratableChildWithinActivityInstance, Ig = a.getFirstHydratableChildWithinSuspenseInstance, Pg = a.getFirstHydratableChildWithinSingleton, t0 = a.canHydrateInstance, e0 = a.canHydrateTextInstance, n0 = a.canHydrateActivityInstance, a0 = a.canHydrateSuspenseInstance, l0 = a.hydrateInstance, r0 = a.hydrateTextInstance, i0 = a.hydrateActivityInstance, o0 = a.hydrateSuspenseInstance, s0 = a.getNextHydratableInstanceAfterActivityInstance, c0 = a.getNextHydratableInstanceAfterSuspenseInstance, u0 = a.commitHydratedInstance, d0 = a.commitHydratedContainer, f0 = a.commitHydratedActivityInstance, m0 = a.commitHydratedSuspenseInstance, p0 = a.finalizeHydratedChildren, h0 = a.flushHydrationEvents;
      a.clearActivityBoundary;
      var g0 = a.clearSuspenseBoundary;
      a.clearActivityBoundaryFromContainer;
      var b0 = a.clearSuspenseBoundaryFromContainer, v0 = a.hideDehydratedBoundary, y0 = a.unhideDehydratedBoundary, of = a.shouldDeleteUnhydratedTailInstances;
      a.diffHydratedPropsForDevWarnings, a.diffHydratedTextForDevWarnings, a.describeHydratableInstanceForDevWarnings;
      var x0 = a.validateHydratableInstance, w0 = a.validateHydratableTextInstance, en = a.supportsResources, sf = a.isHostHoistableType, hs = a.getHoistableRoot, cf = a.getResource, uf = a.acquireResource, df = a.releaseResource, _0 = a.hydrateHoistable, ff = a.mountHoistable, mf = a.unmountHoistable, k0 = a.createHoistableInstance, S0 = a.prepareToCommitHoistables, E0 = a.mayResourceSuspendCommit, pf = a.preloadResource, z0 = a.suspendResource, re = a.supportsSingletons, hf = a.resolveSingletonInstance, N0 = a.acquireSingletonInstance, gf = a.releaseSingletonInstance, bf = a.isHostSingletonType, Ka = a.isSingletonScope, gs = [], Xa = -1, Za = {}, De = Math.clz32 ? Math.clz32 : N, T0 = Math.log, C0 = Math.LN2, Fr = 256, Ir = 262144, Pr = 4194304, ti = Re.unstable_scheduleCallback, bs = Re.unstable_cancelCallback, M0 = Re.unstable_shouldYield, A0 = Re.unstable_requestPaint, Ne = Re.unstable_now, vf = Re.unstable_ImmediatePriority, j0 = Re.unstable_UserBlockingPriority, vs = Re.unstable_NormalPriority, O0 = Re.unstable_IdlePriority, R0 = Re.log, D0 = Re.unstable_setDisableYieldValue, Gl = null, He = null, Be = typeof Object.is == "function" ? Object.is : $, yf = typeof reportError == "function" ? reportError : function(t) {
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
      }, H0 = Object.prototype.hasOwnProperty, ys, xf, xs = !1, wf = /* @__PURE__ */ new WeakMap(), Ja = [], Wa = 0, ei = null, Yl = 0, Ve = [], Qe = 0, Jn = null, pn = 1, hn = "", fe = h(null), Vl = h(null), Wn = h(null), ni = h(null), me = null, Gt = null, Ct = !1, $n = null, Ke = !1, ws = Error(o(519)), ai = h(null), Sa = null, Nn = null, B0 = typeof AbortController < "u" ? AbortController : function() {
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
      }, U0 = Re.unstable_scheduleCallback, q0 = Re.unstable_NormalPriority, Yt = {
        $$typeof: Xn,
        Consumer: null,
        Provider: null,
        _currentValue: null,
        _currentValue2: null,
        _threadCount: 0
      }, li = null, $a = null, _s = !1, ri = !1, ks = !1, Ea = 0, Ql = null, Ss = 0, Fa = 0, Ia = null, _f = mt.S;
      mt.S = function(t, e) {
        Nf = Ne(), typeof e == "object" && e !== null && typeof e.then == "function" && lo(t, e), _f !== null && _f(t, e);
      };
      var za = h(null), Pa = Error(o(460)), Es = Error(o(474)), ii = Error(o(542)), oi = { then: function() {
      } }, Na = null, tl = null, Kl = 0, Ta = Kc(!0), kf = Kc(!1), Xe = [], el = 0, zs = 0, Fn = !1, Ns = !1, nl = h(null), si = h(0), Ue = h(null), Ze = null, It = h(0), Tn = 0, wt = null, Dt = null, te = null, ci = !1, al = !1, Ca = !1, ui = 0, Xl = 0, ll = null, L0 = 0, Zl = {
        readContext: Zt,
        use: Ar,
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
        use: Ar,
        useCallback: function(t, e) {
          return _e().memoizedState = [
            t,
            e === void 0 ? null : e
          ], t;
        },
        useContext: Zt,
        useEffect: gu,
        useImperativeHandle: function(t, e, l) {
          l = l != null ? l.concat([t]) : null, Or(
            4194308,
            4,
            xu.bind(null, e, t),
            l
          );
        },
        useLayoutEffect: function(t, e) {
          return Or(4194308, 4, t, e);
        },
        useInsertionEffect: function(t, e) {
          Or(4, 2, t, e);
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
            var u = l(e);
            if (Ca) {
              q(!0);
              try {
                l(e);
              } finally {
                q(!1);
              }
            }
          } else u = e;
          return s.memoizedState = s.baseState = u, t = {
            pending: null,
            lanes: 0,
            dispatch: null,
            lastRenderedReducer: t,
            lastRenderedState: u
          }, s.queue = t, t = t.dispatch = Oh.bind(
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
          t = _o(t);
          var e = t.queue, l = Cu.bind(
            null,
            wt,
            e
          );
          return e.dispatch = l, [t.memoizedState, l];
        },
        useDebugValue: Eo,
        useDeferredValue: function(t, e) {
          var l = _e();
          return zo(l, t, e);
        },
        useTransition: function() {
          var t = _o(!1);
          return t = Eu.bind(
            null,
            wt,
            t.queue,
            !0,
            !1
          ), _e().memoizedState = t, [!1, t];
        },
        useSyncExternalStore: function(t, e, l) {
          var s = wt, u = _e();
          if (Ct) {
            if (l === void 0)
              throw Error(o(407));
            l = l();
          } else {
            if (l = e(), Bt === null)
              throw Error(o(349));
            (Tt & 127) !== 0 || tu(s, e, l);
          }
          u.memoizedState = l;
          var m = { value: l, getSnapshot: e };
          return u.queue = m, gu(nu.bind(null, s, m, t), [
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
            var l = hn, s = pn;
            l = (s & ~(1 << 32 - De(s) - 1)).toString(32) + l, e = "_" + e + "R_" + l, l = ui++, 0 < l && (e += "H" + l.toString(32)), e += "_";
          } else
            l = L0++, e = "_" + e + "r_" + l.toString(32) + "_";
          return t.memoizedState = e;
        },
        useHostTransitionStatus: No,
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
          return e.queue = l, e = To.bind(
            null,
            wt,
            !0,
            l
          ), l.dispatch = e, [t, e];
        },
        useMemoCache: yo,
        useCacheRefresh: function() {
          return _e().memoizedState = jh.bind(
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
      }, Ts = {
        readContext: Zt,
        use: Ar,
        useCallback: _u,
        useContext: Zt,
        useEffect: So,
        useImperativeHandle: wu,
        useInsertionEffect: vu,
        useLayoutEffect: yu,
        useMemo: ku,
        useReducer: jr,
        useRef: hu,
        useState: function() {
          return jr(xn);
        },
        useDebugValue: Eo,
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
          var t = jr(xn)[0], e = Ft().memoizedState;
          return [
            typeof t == "boolean" ? t : Cl(t),
            e
          ];
        },
        useSyncExternalStore: Pc,
        useId: Nu,
        useHostTransitionStatus: No,
        useFormState: fu,
        useActionState: fu,
        useOptimistic: function(t, e) {
          var l = Ft();
          return ru(l, Dt, t, e);
        },
        useMemoCache: yo,
        useCacheRefresh: Tu
      };
      Ts.useEffectEvent = bu;
      var Ef = {
        readContext: Zt,
        use: Ar,
        useCallback: _u,
        useContext: Zt,
        useEffect: So,
        useImperativeHandle: wu,
        useInsertionEffect: vu,
        useLayoutEffect: yu,
        useMemo: ku,
        useReducer: wo,
        useRef: hu,
        useState: function() {
          return wo(xn);
        },
        useDebugValue: Eo,
        useDeferredValue: function(t, e) {
          var l = Ft();
          return Dt === null ? zo(l, t, e) : Su(
            l,
            Dt.memoizedState,
            t,
            e
          );
        },
        useTransition: function() {
          var t = wo(xn)[0], e = Ft().memoizedState;
          return [
            typeof t == "boolean" ? t : Cl(t),
            e
          ];
        },
        useSyncExternalStore: Pc,
        useId: Nu,
        useHostTransitionStatus: No,
        useFormState: pu,
        useActionState: pu,
        useOptimistic: function(t, e) {
          var l = Ft();
          return Dt !== null ? ru(l, Dt, t, e) : (l.baseState = t, [t, l.queue.dispatch]);
        },
        useMemoCache: yo,
        useCacheRefresh: Tu
      };
      Ef.useEffectEvent = bu;
      var Cs = {
        enqueueSetState: function(t, e, l) {
          t = t._reactInternals;
          var s = Oe(), u = Ln(s);
          u.payload = e, l != null && (u.callback = l), e = Gn(t, u, s), e !== null && (ze(e, t, s), zl(e, t, s));
        },
        enqueueReplaceState: function(t, e, l) {
          t = t._reactInternals;
          var s = Oe(), u = Ln(s);
          u.tag = 1, u.payload = e, l != null && (u.callback = l), e = Gn(t, u, s), e !== null && (ze(e, t, s), zl(e, t, s));
        },
        enqueueForceUpdate: function(t, e) {
          t = t._reactInternals;
          var l = Oe(), s = Ln(l);
          s.tag = 2, e != null && (s.callback = e), e = Gn(t, s, l), e !== null && (ze(e, t, l), zl(e, t, l));
        }
      }, Ms = Error(o(461)), ee = !1, As = {
        dehydrated: null,
        treeContext: null,
        retryLane: 0,
        hydrationErrors: null
      }, Cn = !1, ne = !1, js = !1, zf = typeof WeakSet == "function" ? WeakSet : Set, ce = null, ae = null, Te = !1, nn = null, rl = 8192, G0 = {
        getCacheForType: function(t) {
          var e = Zt(Yt), l = e.data.get(t);
          return l === void 0 && (l = t(), e.data.set(t, l)), l;
        },
        cacheSignal: function() {
          return Zt(Yt).controller.signal;
        }
      }, di = 0, fi = 1, mi = 2, pi = 3, hi = 4;
      if (typeof Symbol == "function" && Symbol.for) {
        var Jl = Symbol.for;
        di = Jl("selector.component"), fi = Jl("selector.has_pseudo_class"), mi = Jl("selector.role"), pi = Jl("selector.test_id"), hi = Jl("selector.text");
      }
      var Y0 = typeof WeakMap == "function" ? WeakMap : Map, zt = 0, Bt = null, Nt = null, Tt = 0, Rt = 0, qe = null, In = !1, il = !1, Os = !1, Mn = 0, Wt = 0, Pn = 0, Ma = 0, Rs = 0, Le = 0, ol = 0, Wl = null, Ce = null, Ds = !1, gi = 0, Nf = 0, $l = 1 / 0, bi = null, ta = null, ie = 0, ea = null, sl = null, An = 0, Hs = 0, Bs = null, Tf = null, Fl = 0, Us = null;
      return Et.attemptContinuousHydration = function(t) {
        if (t.tag === 13 || t.tag === 31) {
          var e = ba(t, 67108864);
          e !== null && ze(e, t, 67108864), as(t, 67108864);
        }
      }, Et.attemptHydrationAtCurrentPriority = function(t) {
        if (t.tag === 13 || t.tag === 31) {
          var e = Oe();
          e = k(e);
          var l = ba(t, e);
          l !== null && ze(l, t, e), as(t, e);
        }
      }, Et.attemptSynchronousHydration = function(t) {
        switch (t.tag) {
          case 3:
            if (t = t.stateNode, t.current.memoizedState.isDehydrated) {
              var e = C(t.pendingLanes);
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
            e = ba(t, 2), e !== null && ze(e, t, 2), _d(), as(t, 2);
        }
      }, Et.batchedUpdates = function(t, e) {
        return t(e);
      }, Et.createComponentSelector = function(t) {
        return { $$typeof: di, value: t };
      }, Et.createContainer = function(t, e, l, s, u, m, w, O, K, I) {
        return Ld(
          t,
          e,
          !1,
          null,
          l,
          s,
          m,
          null,
          w,
          O,
          K,
          I
        );
      }, Et.createHasPseudoClassSelector = function(t) {
        return { $$typeof: fi, value: t };
      }, Et.createHydrationContainer = function(t, e, l, s, u, m, w, O, K, I, nt, tt, it, xt) {
        return t = Ld(
          l,
          s,
          !0,
          t,
          u,
          m,
          O,
          xt,
          K,
          I,
          nt,
          tt
        ), t.context = Gd(null), l = t.current, s = Oe(), s = k(s), u = Ln(s), u.callback = e ?? null, Gn(l, u, s), e = s, t.current.lanes = e, F(t, e), Ye(t), t;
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
        return { $$typeof: mi, value: t };
      }, Et.createTestNameSelector = function(t) {
        return { $$typeof: pi, value: t };
      }, Et.createTextSelector = function(t) {
        return { $$typeof: hi, value: t };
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
      }, Et.discreteUpdates = function(t, e, l, s, u) {
        var m = mt.T, w = zn();
        try {
          return se(2), mt.T = null, t(e, l, s, u);
        } finally {
          se(w), mt.T = m, zt === 0 && ($l = Ne() + 500);
        }
      }, Et.findAllNodes = $o, Et.findBoundingRects = function(t, e) {
        if (!ql) throw Error(o(363));
        e = $o(t, e), t = [];
        for (var l = 0; l < e.length; l++)
          t.push(kg(e[l]));
        for (e = t.length - 1; 0 < e; e--) {
          l = t[e];
          for (var s = l.x, u = s + l.width, m = l.y, w = m + l.height, O = e - 1; 0 <= O; O--)
            if (e !== O) {
              var K = t[O], I = K.x, nt = I + K.width, tt = K.y, it = tt + K.height;
              if (s >= I && m >= tt && u <= nt && w <= it) {
                t.splice(e, 1);
                break;
              } else if (s !== I || l.width !== K.width || it < m || tt > w) {
                if (!(m !== tt || l.height !== K.height || nt < s || I > u)) {
                  I > s && (K.width += I - s, K.x = s), nt < u && (K.width = u - I), t.splice(e, 1);
                  break;
                }
              } else {
                tt > m && (K.height += tt - m, K.y = m), it < w && (K.height = w - tt), t.splice(e, 1);
                break;
              }
            }
        }
        return t;
      }, Et.findHostInstance = Yd, Et.findHostInstanceWithNoPortals = function(t) {
        return t = d(t), t = t !== null ? g(t) : null, t === null ? null : Ul(t.stateNode);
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
        for (t = Zo(t), e = vd(t, e), e = Array.from(e), t = 0; t < e.length; ) {
          var l = e[t++], s = l.tag;
          if (!Ll(l)) {
            if ((s === 5 || s === 26 || s === 27) && zg(l.stateNode))
              return !0;
            for (l = l.child; l !== null; )
              e.push(l), l = l.sibling;
          }
        }
        return !1;
      }, Et.getFindAllNodesFailureDescription = function(t, e) {
        if (!ql) throw Error(o(363));
        var l = 0, s = [];
        t = [Zo(t), 0];
        for (var u = 0; u < t.length; ) {
          var m = t[u++], w = m.tag, O = t[u++], K = e[O];
          if ((w !== 5 && w !== 26 && w !== 27 || !Ll(m)) && (Jo(m, K) && (s.push(Wo(K)), O++, O > l && (l = O)), O < e.length))
            for (m = m.child; m !== null; )
              t.push(m, O), m = m.sibling;
        }
        if (l < e.length) {
          for (t = []; l < e.length; l++)
            t.push(Wo(e[l]));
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
          version: eg,
          rendererPackageName: ng,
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
        t = $o(t, e);
        var u = Ng(
          t,
          l,
          s
        ).disconnect;
        return {
          disconnect: function() {
            u();
          }
        };
      }, Et.shouldError = function() {
        return null;
      }, Et.shouldSuspend = function() {
        return !1;
      }, Et.startHostTransition = function(t, e, l, s) {
        if (t.tag !== 5) throw Error(o(476));
        var u = zu(t).queue;
        Eu(
          t,
          u,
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
        var u = e.current, m = Oe();
        return Vd(
          u,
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
  })(Ys)), Ys.exports;
}
var Gf;
function wb() {
  return Gf || (Gf = 1, Gs.exports = xb()), Gs.exports;
}
var _b = wb();
const ap = /* @__PURE__ */ Oc(_b);
var kb = np(), Ks = { exports: {} }, jn = {};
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
function Sb() {
  return Yf || (Yf = 1, jn.ConcurrentRoot = 1, jn.ContinuousEventPriority = 8, jn.DefaultEventPriority = 32, jn.DiscreteEventPriority = 2, jn.IdleEventPriority = 268435456, jn.LegacyRoot = 0, jn.NoEventPriority = 0), jn;
}
var Vf;
function Eb() {
  return Vf || (Vf = 1, Ks.exports = Sb()), Ks.exports;
}
var pl = Eb();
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
const lp = ["accent", "panel-bg", "surface-0", "surface-1", "surface-dim", "overlay-0", "overlay-1", "text", "subtext-0", "mauve", "green", "yellow", "red", "blue", "teal", "peach", "backdrop", "card-bg"], oc = 16, Pi = /* @__PURE__ */ new Set(["hover", "focus", "focus-visible", "focus-within", "active"]), zb = [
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
}, Nb = /* @__PURE__ */ new Set([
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
]), rp = {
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
}, ip = {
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
}, sc = ["font-size", "color", ...new Set([...Object.keys(rp), ...Object.keys(ip)].filter((n) => n !== "font-size" && n !== "color"))], Tb = new Set(sc);
function ge(n, a = " ") {
  const r = [];
  let i = 0, o = "";
  for (let c = 0; c < n.length; c++) {
    const f = n[c];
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
    const c = n.indexOf("var(", o);
    if (c < 0)
      return i += n.slice(o), i;
    i += n.slice(o, c);
    let f = 1, d = c + 4;
    for (; d < n.length && f; d++)
      n[d] === "(" ? f++ : n[d] === ")" && f--;
    const p = n.slice(c + 4, d - 1), g = ge(p, ","), y = g[0].trim(), v = g.length > 1 ? p.slice(p.indexOf(",") + 1).trim() : null;
    let h = a(y);
    if ((h == null || h === "initial") && (h = v), h == null) return null;
    const S = cc(h, a, r + 1);
    if (S === null) return null;
    i += S, o = d;
  }
}
function Cb(n) {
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
  const r = Cb(n.trim().replace(/env\(\s*safe-area-inset-(?:top|right|bottom|left)\s*(?:,[^()]*)?\)/gi, "0px"));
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
  }, c = (h, S, M) => h && S ? { px: h.px + M * S.px, pct: h.pct + M * S.pct, num: h.num + M * S.num, unitless: h.unitless && S.unitless } : null, f = (h, S) => h ? { px: h.px * S, pct: h.pct * S, num: h.num * S, unitless: h.unitless } : null, d = (h) => h && h.unitless;
  function p() {
    const h = r[i++];
    if (!h) return null;
    if (h.num !== void 0) return o(h);
    if (h.op === "(") {
      const S = y();
      return r[i]?.op !== ")" ? null : (i++, S);
    }
    if (h.op === "-" || h.op === "+") {
      const S = p();
      return h.op === "-" ? f(S, -1) : S;
    }
    if (h.fn) {
      const S = [];
      for (; ; ) {
        S.push(y());
        const C = r[i++];
        if (!C) return null;
        if (C.op === ")") break;
        if (C.op !== ",") return null;
      }
      if (S.some((C) => !C)) return null;
      if (h.fn === "calc") return S[0];
      if (!(S.every((C) => !C.pct) || S.every((C) => !C.px && !C.num))) return null;
      const N = (C) => C.px + C.pct + C.num;
      return h.fn === "min" ? S.reduce((C, G) => N(G) < N(C) ? G : C) : h.fn === "max" ? S.reduce((C, G) => N(G) > N(C) ? G : C) : h.fn === "clamp" && S.length === 3 ? N(S[1]) < N(S[0]) ? S[0] : N(S[1]) > N(S[2]) ? S[2] : S[1] : null;
    }
    return null;
  }
  function g() {
    let h = p();
    for (; r[i] && (r[i].op === "*" || r[i].op === "/"); ) {
      const S = r[i++].op, M = p();
      if (!h || !M) return null;
      S === "*" ? h = d(M) ? f(h, M.num) : d(h) ? f(M, h.num) : null : h = d(M) && M.num !== 0 ? f(h, 1 / M.num) : null;
    }
    return h;
  }
  function y() {
    let h = g();
    for (; r[i] && (r[i].op === "+" || r[i].op === "-"); ) {
      const S = r[i++].op;
      h = c(h, g(), S === "-" ? -1 : 1);
    }
    return h;
  }
  const v = y();
  return i !== r.length || !v ? null : v;
}
function uc(n, a) {
  const r = n.trim().toLowerCase();
  if (/^(auto|none|normal|fit-content|max-content|min-content|medium|thin|thick)$/.test(r))
    return r === "thin" ? { px: 1 } : r === "medium" ? { px: 3 } : r === "thick" ? { px: 5 } : r;
  const i = ua(r, a);
  return i ? i.unitless ? i.num === 0 ? { px: 0 } : { expr: n.trim() } : i.pct && (i.px || i.num) ? { expr: n.trim() } : i.pct ? { pct: i.pct } : { px: Mb(i.px) } : { expr: n.trim() };
}
const Mb = (n) => Number.isFinite(n) ? n : n > 0 ? 34e37 : -34e37, yi = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0"), Ab = ([n, a, r, i]) => `#${yi(n)}${yi(a)}${yi(r)}${yi(i * 255)}`;
function Kf(n) {
  const a = n.slice(1), r = a.length <= 4 ? a.split("").map((o) => o + o).join("") : a;
  if (!/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(r)) return null;
  const i = (o) => parseInt(r.slice(o, o + 2), 16);
  return [i(0), i(2), i(4), r.length === 8 ? i(6) / 255 : 1];
}
function qi(n, a) {
  const r = n.trim().toLowerCase();
  if (r === "currentcolor") return "currentcolor";
  const i = /^perchtoken\(([a-z0-9-]+)\)$/.exec(r);
  if (i) {
    const g = a(i[1]), y = g && Kf(g);
    return y ? { rgba: y, token: i[1] } : null;
  }
  if (r.startsWith("#")) {
    const g = Kf(r);
    return g ? { rgba: g, token: null } : null;
  }
  if (Qf[r]) return { rgba: [...Qf[r]], token: null };
  const o = /^(rgba?|color-mix)\((.*)\)$/s.exec(r);
  if (!o) return null;
  if (o[1] === "color-mix") {
    const g = ge(o[2], ",");
    if (g.length !== 3 || !/^in\s+(srgb|srgb-linear|oklab|lab|oklch|lch|hsl|xyz)/.test(g[0])) return null;
    const y = (q) => {
      const $ = ge(q), R = $.findIndex((J) => /%$/.test(J)), A = R >= 0 ? parseFloat($[R]) / 100 : null;
      return { color: qi($.filter((J, L) => L !== R).join(" "), a), pct: A };
    }, v = y(g[1]), h = y(g[2]);
    if (!v.color || !h.color || v.color === "currentcolor" || h.color === "currentcolor") return null;
    let S = v.pct, M = h.pct;
    S === null && M === null ? (S = 0.5, M = 0.5) : S === null ? S = 1 - M : M === null && (M = 1 - S);
    const N = S + M, C = N < 1 ? N : 1;
    S /= N, M /= N;
    const [G, E, D, X] = v.color.rgba, [Z, F, _, b] = h.color.rgba, x = X * S + b * M, z = (q, $) => x === 0 ? 0 : (q * X * S + $ * b * M) / x, k = [z(G, Z), z(E, F), z(D, _), x * C], T = b === 0 ? v.color.token : X === 0 ? h.color.token : null;
    return { rgba: k, token: T };
  }
  const c = o[2].includes(",") ? ge(o[2], ",") : ge(o[2].replace("/", " / ")).filter((g) => g !== "/");
  if (c.length < 3) return null;
  const f = (g) => g.endsWith("%") ? parseFloat(g) / 100 * 255 : parseFloat(g), d = c[3] === void 0 ? 1 : c[3].endsWith("%") ? parseFloat(c[3]) / 100 : parseFloat(c[3]), p = [f(c[0]), f(c[1]), f(c[2]), d];
  return p.some((g) => Number.isNaN(g)) ? null : { rgba: p, token: null };
}
const ar = ["top", "right", "bottom", "left"], jb = ["top-left", "top-right", "bottom-right", "bottom-left"], xi = (n) => [n[0], n[1] ?? n[0], n[2] ?? n[0], n[3] ?? n[1] ?? n[0]], Xf = /* @__PURE__ */ new Set(["none", "hidden", "solid", "dashed", "dotted", "double", "groove", "ridge", "inset", "outset"]);
function dc(n, a) {
  const r = a.trim(), i = () => ge(r);
  switch (n) {
    case "padding":
    case "margin": {
      const o = xi(i());
      return ar.map((c, f) => [`${n}-${c}`, o[f]]);
    }
    case "padding-inline":
    case "margin-inline": {
      const o = i(), c = n.split("-")[0];
      return [[`${c}-left`, o[0]], [`${c}-right`, o[1] ?? o[0]]];
    }
    case "padding-block":
    case "margin-block": {
      const o = i(), c = n.split("-")[0];
      return [[`${c}-top`, o[0]], [`${c}-bottom`, o[1] ?? o[0]]];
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
      const o = xi(i());
      return ar.map((c, f) => [c, o[f]]);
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
      const o = n.split("-")[1], c = xi(i());
      return ar.map((f, d) => [`border-${f}-${o}`, c[d]]);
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
      let c = "medium", f = "none", d = "currentcolor";
      if (r !== "none" && r !== "0")
        for (const p of i())
          Xf.has(p) ? f = p : /^(thin|medium|thick|-?[\d.]|calc\()/.test(p) ? c = p : d = p;
      else r === "0" && (c = "0");
      return o.flatMap((p) => [[`border-${p}-width`, c], [`border-${p}-style`, f], [`border-${p}-color`, d]]);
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
      const o = xi(ge(r.split("/")[0]));
      return jb.map((c, f) => [`border-${c}-radius`, o[f]]);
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
      return r === "none" ? [["background-color", "transparent"], ["background-image", "none"]] : qi(r, () => "#000000") ? [["background-color", r], ["background-image", "none"]] : [["background-color", "transparent"], ["background-image", r]];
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
      const o = i(), c = o.filter((d) => /^[\d.]+$/.test(d)), f = o.find((d) => !/^[\d.]+$/.test(d));
      return [["flex-grow", c[0] ?? "1"], ["flex-shrink", c[1] ?? "1"], ["flex-basis", f ?? (c.length ? "0%" : "auto")]];
    }
    case "flex-flow": {
      const o = [];
      for (const c of i()) o.push(/wrap/.test(c) ? ["flex-wrap", c] : ["flex-direction", c]);
      return o;
    }
    case "outline": {
      if (r === "none" || r === "0") return [["outline-style", "none"], ["outline-width", "medium"], ["outline-color", "currentcolor"]];
      let o = "medium", c = "none", f = "currentcolor";
      for (const d of i())
        Xf.has(d) || d === "auto" ? c = d : /^(thin|medium|thick|-?[\d.]|calc\()/.test(d) ? o = d : f = d;
      return [["outline-width", o], ["outline-style", c], ["outline-color", f]];
    }
    case "transition": {
      if (r === "none") return [["transition-property", "none"], ["transition-duration", "0s"]];
      const o = ge(r, ","), c = o.map((d) => ge(d).find((p) => !/^[\d.]+m?s$/.test(p) && !/^(ease|linear|step|cubic)/.test(p)) ?? "all"), f = o.map((d) => ge(d).find((p) => /^[\d.]+m?s$/.test(p)) ?? "0s");
      return [["transition-property", c.join(", ")], ["transition-duration", f.join(", ")]];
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
function Ob(n, a) {
  return n ? ge(n, ",").some((r) => {
    let i = r.trim().toLowerCase(), o = !1;
    i.startsWith("not ") && (o = !0, i = i.slice(4)), i.startsWith("only ") && (i = i.slice(5));
    const c = i.split(/\s+and\s+/).every((f) => {
      if (f = f.trim(), f === "all" || f === "screen") return !0;
      if (f === "print") return !1;
      const d = /^\((.+)\)$/.exec(f);
      if (!d) return !1;
      const p = d[1].trim(), g = /^([a-z-]+)\s*:\s*(.+)$/.exec(p);
      if (g) {
        const [, v, h] = g, S = (M) => {
          const N = uc(M, { viewport: a });
          return typeof N == "object" && "px" in N ? N.px : NaN;
        };
        switch (v) {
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
      const y = /^(width|height)\s*(>=|<=|>|<|=)\s*(.+)$/.exec(p);
      if (y) {
        const v = y[1] === "width" ? a.width : a.height, h = uc(y[3], { viewport: a }), S = typeof h == "object" && "px" in h ? h.px : NaN;
        switch (y[2]) {
          case ">=":
            return v >= S;
          case "<=":
            return v <= S;
          case ">":
            return v > S;
          case "<":
            return v < S;
          default:
            return v === S;
        }
      }
      return !1;
    });
    return o ? !c : c;
  }) : !0;
}
function Rb(n, a) {
  const r = a[a.length - 1].compound;
  return Rc(r)[0] ?? n;
}
function Db(n) {
  const a = (r) => r.some((i) => Pi.has(i.name) || (i.list ?? []).some((o) => o.some(({ compound: c }) => a(c.pseudos))));
  return a(n[n.length - 1].compound.pseudos);
}
function Hb(n) {
  const a = /* @__PURE__ */ new Set(), r = /* @__PURE__ */ new Set(), i = (o, c) => {
    o.forEach(({ compound: f }, d) => {
      const p = c && d === o.length - 1;
      for (const g of f.pseudos)
        if (Pi.has(g.name) && (p ? a : r).add(g.name), g.list && g.name !== "not") for (const y of g.list) i(y, p);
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
function Bb(n, a) {
  const r = (i, o) => {
    i.forEach(({ compound: c }, f) => {
      const d = o && f === i.length - 1, p = c.pseudos.filter((g) => Pi.has(g.name)).map((g) => g.name);
      if (!d) for (const g of p) for (const y of Rc(c)) a.add(`${g}:${y}`);
      for (const g of c.pseudos) if (g.list && g.name !== "not") for (const y of g.list) r(y, d);
    });
  };
  r(n, !0);
}
class Ub {
  constructor(a) {
    this.properties = a.properties ?? {}, this.rules = [], this.skipped = 0, this.index = /* @__PURE__ */ new Map(), this.trackedStates = /* @__PURE__ */ new Set(), this.dependsCache = /* @__PURE__ */ new Map(), this.candidateCache = /* @__PURE__ */ new Map(), this.selectorAttrs = /* @__PURE__ */ new Set(), this.subjectAttrs = /* @__PURE__ */ new Set();
    const r = (c, f) => {
      const d = f[f.length - 1].compound;
      for (const g of d.attrs) this.subjectAttrs.add(g.name);
      const p = d.classes.length ? `.${d.classes[0]}` : d.tag && d.tag !== "*" ? d.tag : "*";
      this.index.has(p) || this.index.set(p, []), this.index.get(p).push(c);
    };
    let i = 0;
    const o = (c, f) => {
      for (const [d, p, g, y] of c)
        for (const v of Mc(d)) {
          let h;
          try {
            h = Ac(v);
          } catch (C) {
            if (C instanceof he) {
              this.skipped++;
              continue;
            }
            throw C;
          }
          const S = Hb(h);
          cp(h, this.selectorAttrs), Bb(h, this.trackedStates);
          const M = h[h.length - 1].compound.pseudoElement, N = { steps: h, media: p, layer: g, origin: f, order: i++, specificity: Xm(h), decls: y, states: S, pseudo: M, own: Yb(h), assumed: Db(h), above: Lb(h), source: f === 0 ? `ua:${h[h.length - 1].compound.tag ?? "*"}` : Rb(v, h) };
          this.rules.push(N), r(N, h);
        }
    };
    o(zb.map(([c, f]) => [c, null, 0, Object.entries(f)]), 0), o(a.rules, 1);
  }
  /** Rules that may match `element` (by its classes, its tag, and the universal ones), or its `pseudo` box
   * (`before`, `after`). */
  candidates(a, r = null, i = null) {
    const o = `${a.tagName} ${a.className}|${r ?? ""}|${i ?? ""}`, c = this.candidateCache.get(o);
    if (c) return c;
    if (i !== null) {
      const y = this.candidates(a, r).filter((v) => {
        const h = v.reads ??= fc(v.steps);
        return (h.has || h.focusWithin) === i;
      });
      return this.candidateCache.set(o, y), y;
    }
    const f = [], d = /* @__PURE__ */ new Set(), p = new Set(a.classList), g = (y) => {
      if (y) for (const v of y) !d.has(v) && v.pseudo === r && (d.add(v), op(v.steps[v.steps.length - 1].compound, a.tagName, p) && f.push(v));
    };
    for (const y of a.classList) g(this.index.get(`.${y}`));
    return g(this.index.get(a.tagName)), g(this.index.get("*")), this.candidateCache.set(o, f), f;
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
    const c = /* @__PURE__ */ new Set(), f = (d) => {
      for (const p of d ?? []) {
        if (c.has(p) || !p.steps[p.steps.length - 1].compound.attrs.every((y) => r(y.name))) continue;
        c.add(p);
        const g = p.reads ??= fc(p.steps);
        o.anc ||= g.anc, o.pos ||= g.pos, o.nth ||= g.nth, o.ancPos ||= g.ancPos, o.has ||= g.has, o.focusWithin ||= g.focusWithin;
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
function op(n, a, r) {
  if (n.tag && n.tag !== "*" && n.tag !== a) return !1;
  for (const i of n.classes) if (!r.has(i)) return !1;
  for (const i of n.pseudos) {
    if (i.name === "has") return !0;
    if (i.name === "root" && a !== "html" || (i.name === "where" || i.name === "is") && i.list.every((o) => o.length === 1 && !op(o[0].compound, a, r))) return !1;
  }
  return !0;
}
const qb = /* @__PURE__ */ new Set(["first-child", "last-child", "only-child", "nth-child"]);
function Lb(n) {
  const a = [];
  for (let r = n.length - 1; r > 0 && !(n[r].combinator !== " " && n[r].combinator !== ">"); r--)
    a.push(...n[r - 1].compound.classes);
  return a;
}
function sp(n) {
  const a = n.parentElement;
  if (!a) return Gb;
  const r = sp(a), i = n.aboveCache;
  if (i && i.parent === a && i.name === a.className && i.base === r) return i.set;
  const o = a.classSet, c = o.size === 0 ? r : /* @__PURE__ */ new Set([...r, ...o]);
  return n.aboveCache = { parent: a, name: a.className, base: r, set: c }, c;
}
const Gb = /* @__PURE__ */ new Set();
function Yb(n) {
  if (n.length !== 1) return !1;
  const { compound: a } = n[0];
  return !a.id && !a.attrs.length && a.pseudos.every((r) => Pi.has(r.name) && r.name !== "focus-within");
}
function cp(n, a) {
  for (const { compound: r } of n) {
    for (const i of r.attrs) a.add(i.name);
    for (const i of r.pseudos) for (const o of i.list ?? []) cp(o, a);
  }
}
function fc(n, a = !0, r = { anc: !1, pos: !1, nth: !1, ancPos: !1, has: !1, focusWithin: !1 }) {
  return n.forEach((i, o) => {
    const c = a && o === n.length - 1;
    c || (r.anc = !0);
    for (const f of i.compound.pseudos)
      if (qb.has(f.name) && (c ? r.pos = !0 : r.ancPos = !0, f.name === "nth-child" && c && (r.nth = !0)), f.name === "has" && (r.has = !0), f.name === "focus-within" && (r.focusWithin = !0), f.list && f.name !== "has") for (const d of f.list) fc(d, c, r);
  }), r;
}
const Vb = /* @__PURE__ */ new Set(["opacity", "z-index", "flex-grow", "flex-shrink", "font-weight", "line-height", "flex", "order", "-webkit-line-clamp", "zoom"]);
function Zf(n) {
  if (!n || typeof n != "object") return [];
  const a = [];
  for (const [r, i] of Object.entries(n)) {
    if (i == null || i === "" || typeof i == "boolean") continue;
    const o = r.startsWith("--") ? r : r.replace(/[A-Z]/g, (f) => `-${f.toLowerCase()}`).replace(/^(webkit|moz|ms)-/, "-$1-"), c = typeof i == "number" && i !== 0 && !Vb.has(o) && !o.startsWith("--") ? `${i}px` : String(i);
    a.push([o, c]);
  }
  return a;
}
const Qb = { className: "class", htmlFor: "for", tabIndex: "tabindex" };
function Jf(n) {
  if (n.tagName !== "svg") return [];
  const a = [];
  for (const r of ["width", "height"]) {
    const i = n.getAttribute(r);
    i !== null && a.push([r, /^[\d.]+$/.test(i) ? `${i}px` : i]);
  }
  return a;
}
const Kb = (n, a) => n.important - a.important || n.origin - a.origin || n.layer - a.layer || n.specificity[0] - a.specificity[0] || n.specificity[1] - a.specificity[1] || n.specificity[2] - a.specificity[2] || n.order - a.order;
class Xb {
  constructor(a, { theme: r, viewport: i }) {
    this.sheet = a, this.theme = r, this.viewport = i, this.parsed = /* @__PURE__ */ new Map(), this.computed = /* @__PURE__ */ new WeakMap(), this.rootComputed = /* @__PURE__ */ new Map(), this.media = /* @__PURE__ */ new Map(), this.ownMatches = /* @__PURE__ */ new Map(), this.pass = null, this.matched = /* @__PURE__ */ new Map(), this.signatures = /* @__PURE__ */ new Map(), this.nextSignature = 0;
  }
  mediaHolds(a) {
    if (!a.media) return !0;
    for (const r of a.media) {
      let i = this.media.get(r);
      if (i === void 0 && this.media.set(r, i = Ob(r, this.viewport)), !i) return !1;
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
    const c = `${this.signature(a)}|${i ?? ""}|${r === "*" ? "*" : [...r].sort().join(",")}`;
    let f = this.matched.get(c);
    f || (this.matched.size > 2e4 && (this.matched.clear(), this.signatures.clear()), this.matched.set(c, f = this.match(a, r, i, o, !1)));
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
    const i = a.parentElement, o = this.sheet.depends(a), c = (h) => {
      let S = h.parentElement.kidsIn;
      return (!S || S.pass !== this.pass) && (h.parentElement.kidsIn = S = { pass: this.pass, list: h.parentElement.children }), `${S.list.indexOf(h)}/${S.list.length}.`;
    };
    let f = o.pos && i ? c(a) : "";
    if (o.ancPos) for (let h = i; h?.parentElement; h = h.parentElement) f += c(h);
    let d = "";
    for (const h in a.props ?? {}) {
      const S = Qb[h] ?? h;
      if (!this.sheet.selectorAttrs.has(S)) continue;
      const M = a.getAttribute(S);
      M !== null && (d += `${S}=${M}`);
    }
    const p = a.state, g = a.props ?? {}, y = `${this.signature(i)}\0${a.tagName} ${a.className}#${a.getAttribute?.("id") ?? ""}[${d}]${+!!p?.hover}${+!!p?.focus}${+!!p?.active}${+!!p?.pointerFocus}${+!!g.disabled}${+!!g.checked}${+!!a.isDocumentRoot}@${f}`;
    let v = this.signatures.get(y);
    return v === void 0 && this.signatures.set(y, v = this.nextSignature++), a.signatureIn = { pass: this.pass, id: v }, v;
  }
  /** Everything of `element` its own style is computed from, its parent's style aside (`signature`, presentational
   * attributes, inline style, `hidden`): elements with equal keys under one parent style compute alike. */
  partKey(a) {
    const r = Jf(a), i = Zf(a.inlineStyle ?? a.props?.style);
    return `${this.signature(a)}|${r.length ? JSON.stringify(r) : ""}|${i.length ? JSON.stringify(i) : ""}|${+!!a.hidden}`;
  }
  /** `matching` without the memo; with `live` true only the rules that read descendants or focus, false the others. */
  match(a, r, i = null, o = null, c = null) {
    const d = { state: (N, C, G) => {
      if (C === "disabled") return !!N.props?.disabled && ["button", "input", "select", "textarea", "fieldset"].includes(N.tagName);
      if (C === "enabled") return !N.props?.disabled && ["button", "input", "select", "textarea"].includes(N.tagName);
      if (C === "checked") return !!N.props?.checked;
      if (r === "*") return !0;
      if (C === "focus-within") {
        const E = N.ownerDocument?.activeElement;
        return !!E && E !== N.ownerDocument.body && typeof N.contains == "function" && N.contains(E);
      }
      return G ? r.has(C) : C === "focus-visible" ? !!N.state?.focus && !N.state?.pointerFocus : !!N.state?.[C];
    }, pseudo: i }, p = c === null ? this.sheet.candidates(a, i) : this.sheet.candidates(a, i, c), g = `${a.tagName} ${a.className}|${i ?? ""}|${c ?? ""}|${r === "*" ? "*" : [...r].sort().join(",")}`;
    let y = this.ownMatches.get(g);
    y || (y = new Set(p.filter((N) => N.own && this.mediaHolds(N) && nc(a, N.steps, d))), this.ownMatches.set(g, y));
    let v = null;
    const h = (N) => N.above.length ? (v ??= sp(a), N.above.every((C) => v.has(C))) : !0, S = o && r !== "*" ? o[i ?? ""] ??= /* @__PURE__ */ new Map() : null, M = (N) => this.mediaHolds(N) && h(N) && nc(a, N.steps, d);
    return p.filter((N) => {
      if (N.own) return y.has(N);
      if (!S || N.assumed) return M(N);
      let C = S.get(N);
      return C === void 0 && S.set(N, C = M(N)), C;
    });
  }
  /** `element`'s computed style, or with `pseudo` (`before`, `after`) that of its pseudo-element's box, whose parent
   * is the element (pass the element's own computed style as `parent`). */
  compute(a, r, i = /* @__PURE__ */ new Set(), o = null, c = null) {
    const f = this.matching(a, i, o, c), d = o ? [] : Jf(a), p = o ? [] : Zf(a.inlineStyle ?? a.props?.style);
    let g = this.rootComputed;
    r && (g = this.computed.get(r.values), g || this.computed.set(r.values, g = /* @__PURE__ */ new Map()));
    const y = `${f.map((h) => h.order).join(",")}|${d.length ? JSON.stringify(d) : ""}|${p.length ? JSON.stringify(p) : ""}`;
    let v = g.get(y);
    return v || g.set(y, v = this.cascade(f, d, p, r)), { ...v, rules: f, element: a, shared: v };
  }
  /** The computed style from the matched `rules`, presentational `attrs`, `inline` declarations and the parent's. */
  cascade(a, r, i, o) {
    const c = [];
    for (const _ of a)
      for (const [b, x, z] of _.decls) c.push({ prop: b, value: x, important: z ? 1 : 0, origin: _.origin === 0 ? 0 : 2, layer: _.layer, specificity: _.specificity, order: _.order, source: _.source });
    for (const [_, b] of r) c.push({ prop: _, value: b, important: 0, origin: 1, layer: 0, specificity: [0, 0, 0], order: 0, source: `attr:${_}` });
    for (const [_, b] of i) c.push({ prop: _, value: b, important: 0, origin: 3, layer: 0, specificity: [1, 0, 0], order: 0, source: "style" });
    c.sort(Kb);
    const f = this.sheet.properties, d = Object.create(o?.customs ?? null), p = /* @__PURE__ */ new Map(), g = /* @__PURE__ */ new Map();
    for (const _ of c) _.prop.startsWith("--") && g.set(_.prop, _.value);
    if (!o && this.theme) for (const _ of lp) this.theme[_] && g.set(`--${_}`, `perchtoken(${_})`);
    const y = (_) => {
      if (p.has(_)) return p.get(_);
      const b = f[_];
      return b && !b.inherits ? b.initial ?? null : _ in d ? d[_] : b?.initial ?? null;
    }, v = /* @__PURE__ */ new Set(), h = (_) => {
      if (!g.has(_)) return y(_);
      if (v.has(_)) return null;
      v.add(_);
      const b = cc(g.get(_), h);
      return v.delete(_), g.delete(_), p.set(_, b), (!f[_] || f[_].inherits) && (d[_] = b), b;
    };
    for (const _ of [...g.keys()]) h(_);
    const S = /* @__PURE__ */ new Map();
    for (const _ of c) {
      if (_.prop.startsWith("--")) continue;
      const b = cc(_.value, y);
      if (b === null) {
        for (const [x] of dc(_.prop, "unset")) S.set(x, { value: "unset", source: _.source, origin: _.origin });
        continue;
      }
      for (const [x, z] of dc(_.prop, b)) S.set(x, { value: z, source: _.source, origin: _.origin });
    }
    const M = {}, N = {}, C = /* @__PURE__ */ new Set(), G = /* @__PURE__ */ new Set(), E = o?.values, D = { fontSize: E?.["font-size"] ?? oc, viewport: this.viewport }, X = (_, b) => {
      if (/currentcolor/i.test(b)) return this.parseValue(_, b, D, M, E);
      const x = `${_}\0${b}\0${D.fontSize}`;
      let z = this.parsed.get(x);
      return z === void 0 && this.parsed.set(x, z = this.parseValue(_, b, D, M, E)), z;
    }, Z = S.size ? [...sc, ...[...S.keys()].filter((_) => !Tb.has(_))] : sc;
    for (const _ of Z) {
      const b = S.get(_);
      let x = b?.value;
      const z = Nb.has(_);
      if ((x === void 0 || x === "unset" || x === "revert" || x === "revert-layer") && (x = z ? "inherit" : "initial"), b && (N[_] = b.source, b.origin !== 0 && C.add(_)), x === "inherit" && E && _ in E) {
        M[_] = E[_], G.add(_);
        continue;
      }
      (x === "inherit" || x === "initial") && (x = z ? ip[_] : rp[_]), M[_] = X(_, x), _ === "font-size" && (D.fontSize = M["font-size"]);
    }
    for (const _ of ar) {
      const b = M[`border-${_}-style`];
      (b === "none" || b === "hidden") && (M[`border-${_}-width`] = { px: 0 });
    }
    M["outline-style"] === "none" && (M["outline-width"] = { px: 0 });
    const F = E?.display;
    return (F === "flex" || F === "inline-flex" || F === "grid" || F === "inline-grid") && M.position !== "absolute" && M.position !== "fixed" && (M.display = Wf(M.display)), (M.position === "absolute" || M.position === "fixed") && (M.display = Wf(M.display)), { values: M, sources: N, own: C, inherited: G, customs: d };
  }
  parseValue(a, r, i, o, c) {
    const f = String(r).trim();
    switch (a) {
      case "font-size": {
        const d = f.toLowerCase(), p = { "xx-small": 9, "x-small": 10, small: 13, medium: 16, large: 18, "x-large": 24, "xx-large": 32 };
        if (p[d]) return p[d];
        if (d === "smaller") return i.fontSize / 1.2;
        if (d === "larger") return i.fontSize * 1.2;
        const g = ua(d, { fontSize: i.fontSize, viewport: i.viewport });
        return !g || g.num ? i.fontSize : g.px + g.pct / 100 * i.fontSize;
      }
      case "font-weight": {
        const d = f.toLowerCase();
        if (d === "normal") return 400;
        if (d === "bold") return 700;
        if (d === "bolder") return (c?.["font-weight"] ?? 400) >= 600 ? 900 : 700;
        if (d === "lighter") return (c?.["font-weight"] ?? 400) >= 600 ? 400 : 100;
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
        const d = qi(f, (p) => this.themeHex(p));
        return d === "currentcolor" || !d ? c?.color ?? { rgba: [0, 0, 0, 1], token: null } : d;
      }
      case "background-color":
      case "border-top-color":
      case "border-right-color":
      case "border-bottom-color":
      case "border-left-color":
      case "outline-color": {
        const d = qi(f, (p) => this.themeHex(p));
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
const Li = (n) => n && n.rgba ? { value: Ab(n.rgba), token: n.token ?? null } : null, Zb = { 9.28: 11, 9.92: 12, 10.4: 12, 10.88: 13, 11: 13, 11.2: 13, 11.52: 13, 12: 15, 12.5: 15, 13: 16, 14: 17, 16: 19 };
function Jb(n, a) {
  const r = a?.(n);
  if (Number.isFinite(r)) return r;
  const i = Math.round(n * 100) / 100;
  return Zb[i] ?? Math.round(n * 1.2);
}
function rr(n, a) {
  const r = n["line-height"], i = n["font-size"];
  return r.normal ? Jb(i, a) : r.factor !== void 0 ? r.factor * i : r.px;
}
const Wb = (n) => ge(n, ",").map((a) => a.trim().replace(/^["']|["']$/g, "")).join(", ");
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
const $b = "perch-native-description/1", Je = Symbol("display"), Gi = {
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
}, Fb = ["w", "h", "min_w", "min_h", "max_w", "max_h", "top", "right", "bottom", "left", "pt", "pr", "pb", "pl", "mt", "mr", "mb", "ml", "gap_x", "gap_y", "border_t", "border_r", "border_b", "border_l", "rounded_tl", "rounded_tr", "rounded_br", "rounded_bl"];
for (const n of Fb) Gi[n] = /^(w|h|min_|max_|top|right|bottom|left)/.test(n) ? "auto" : 0;
Gi.rounded = 0;
const Ib = /* @__PURE__ */ new Set([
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
]), Pb = /(-apple-system|blinkmacsystemfont|system-ui|segoe ui|sans-serif|times)/i, tv = /(ui-monospace|sfmono|sf mono|menlo|monospace)/i, ev = /^\s*["']?(ui-monospace|sfmono-regular|sf mono)["']?\s*(,|$)/i, nv = (n) => ev.test(n ?? "") ? ".AppleSystemUIFontMonospaced" : tv.test(n) ? "Menlo" : /^\s*system-ui\s*$/i.test(n ?? "") ? ".AppleSystemUIFont" : Pb.test(n) ? ".SystemUIFont" : Wb(n).split(",")[0].trim(), up = {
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
}, $f = Object.keys(up), Ff = Object.fromEntries(Object.entries(up).flatMap(([n, a], r) => a.map((i) => [i, 1 << r]))), If = { pointerdown: "mouse_down", mousedown: "mouse_down", click: "click", keydown: "key_down", pointerup: "mouse_up", mouseup: "mouse_up" }, pr = (n) => {
  const a = n.props["data-testid"];
  if (a) return `${n.tagName}[data-testid="${a}"]`;
  if (n.props.id) return `${n.tagName}#${n.props.id}`;
  const r = n.classList.find((o) => !o.includes(":") && !o.includes("[")) ?? n.classList[0];
  if (r) return `${n.tagName}.${r}`;
  const i = n.parentElement;
  return i && i.tagName !== "body" ? `${pr(i)} > ${n.tagName}` : n.tagName;
};
class av {
  constructor() {
    this.map = /* @__PURE__ */ new Map();
  }
  add(a, r, i, o, c, f = "") {
    const d = `${a}|${r}|${i}|${o}`, p = this.map.get(d);
    if (p) {
      !p.elements.includes(c) && p.elements.length < 4 && p.elements.push(c), p.count++;
      return;
    }
    this.map.set(d, { kind: a, property: r, value: String(i), class: o ?? null, elements: [c], count: 1, ...f ? { note: f } : {} });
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
}, Xs = /^(text|search|url|email|tel|password|number)$/, lv = 162.13 / 12.8;
function rv(n, a) {
  const r = typeof n == "object" && /^min\((.*)\)$/.exec(String(n?.expr ?? "").trim());
  if (!r) return;
  const i = ge(r[1], ",").map((o) => ua(o.trim(), { fontSize: a })).filter((o) => o && !o.pct && !o.num).map((o) => o.px);
  return i.length ? Math.min(...i) : void 0;
}
function iv(n, a) {
  if (typeof n != "object" || !n?.expr) return !1;
  const r = ua(n.expr, { fontSize: a["font-size"] }), i = (a["margin-left"]?.px ?? NaN) + (a["margin-right"]?.px ?? NaN);
  return !!r && !r.num && r.pct === 100 && Math.abs(r.px + i) < 0.01;
}
function dp(n) {
  const a = n.transform;
  if (a && a !== "none") {
    const i = /^\s*translate(X|Y)?\(([^]*)\)\s*$/.exec(a), o = i && ge(i[2], ",").map((c) => c.trim());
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
  const o = n.values, c = dp(o);
  if (c?.length === 0) return;
  const f = o.transform && o.transform !== "none" ? "transform" : "translate", d = { fontSize: o["font-size"] }, p = (v, h) => {
    const S = ua(v, d);
    if (!(!S || S.unitless && S.num))
      return S.pct ? typeof h == "number" ? S.px + S.pct / 100 * h : void 0 : S.px;
  }, g = c ? p(c[0], a.w) : void 0, y = c ? p(c[1], a.h) : void 0;
  if (g === void 0 || y === void 0) {
    const v = !i && c ? c.map((h) => ua(h, d)) : null;
    if (v?.every((h) => h && !(h.unitless && h.num))) {
      a[fp] = v.map((h) => [h.px, h.pct ?? 0]);
      return;
    }
    r("unsupported", f, o[f], n.sources[f]);
    return;
  }
  if (i) {
    g && (a.left = g), y && (a.top = y);
    return;
  }
  g && (a.ml = (a.ml ?? 0) + g), y && (a.mt = (a.mt ?? 0) + y);
}
const fp = Symbol("perch.shift");
function ov(n, a, r) {
  const i = n.ownerDocument, o = i?.measure?.(n) ?? null;
  if (o) {
    const [[f, d], [p, g]] = r, y = f + d / 100 * o.width, v = p + g / 100 * o.height;
    y && (a.ml = (typeof a.ml == "number" ? a.ml : 0) + y), v && (a.mt = (typeof a.mt == "number" ? a.mt : 0) + v);
  }
  const c = o ? `${o.width}x${o.height}` : "";
  c === n.shiftSeen ? n.shiftTries = 0 : (n.shiftTries ?? 0) < Fm && i?.retries && (n.shiftSeen = c, n.shiftTries = (n.shiftTries ?? 0) + 1, i.retries.push(() => i.afterCommit?.()));
}
function Yi(n, a, r = null) {
  const i = n.values, o = {}, c = (D) => n.sources[D], f = (D) => n.sources[D] !== void 0, d = i.display;
  d === "none" ? o.display = "hidden" : d === "flex" || d === "inline-flex" ? o.display = "flex" : (d === "grid" || d === "inline-grid") && (o.display = "flex", o.flex_direction = "col", a("approximated", "display", d, c("display"), "one-column flex column"), i["grid-template-columns"] && i["grid-template-columns"] !== "none" && a("unsupported", "grid-template-columns", i["grid-template-columns"], c("grid-template-columns"))), n.element.hidden && (o.display = "hidden");
  const p = o.display === "flex";
  if (p && o.flex_direction !== "col") {
    const D = { row: "row", column: "col", "row-reverse": "row_reverse", "column-reverse": "col_reverse" }[i["flex-direction"]] ?? "row";
    o.flex_direction = D;
  }
  if (p) {
    (i["flex-wrap"] === "wrap" || i["flex-wrap"] === "wrap-reverse") && (o.flex_wrap = "wrap");
    const D = d === "grid" || d === "inline-grid", X = { "flex-start": "start", start: "start", "self-start": "start", "flex-end": "end", end: "end", "self-end": "end", center: "center", baseline: "baseline", "first baseline": "baseline" }[i["align-items"]];
    X && (o.items = X);
    let Z = { "flex-start": "start", start: "start", "flex-end": "end", end: "end", center: "center", "space-between": "between", "space-around": "around", "space-evenly": "evenly" }[i["justify-content"]];
    if (D) {
      const b = { center: "center", end: "end", "flex-end": "end", start: "start", "flex-start": "start" }[i["justify-items"]];
      b && (o.items = b), i["align-items"] === "center" && (Z = "center");
    }
    Z && (o.justify = Z);
    const F = Rn(i["row-gap"]), _ = Rn(i["column-gap"]);
    typeof F == "number" && F && (o.gap_y = F), typeof _ == "number" && _ && !D && (o.gap_x = _);
  }
  i["flex-grow"] && (o.flex_grow = i["flex-grow"]), i["flex-shrink"] !== 1 && (o.flex_shrink = i["flex-shrink"]);
  const g = Rn(i["flex-basis"]);
  g !== void 0 && g !== "auto" && (o.flex_basis = g);
  const y = { "flex-start": "start", start: "start", "flex-end": "end", end: "end", center: "center", baseline: "baseline", stretch: "stretch" }[i["align-self"]];
  y && (o.self = y);
  for (const [D, X] of [["w", "width"], ["h", "height"], ["min_w", "min-width"], ["min_h", "min-height"], ["max_w", "max-width"], ["max_h", "max-height"]]) {
    const Z = i[X], F = Rn(Z);
    if (F === void 0 && X === "width" && iv(Z, i)) {
      o.self = "stretch", a("approximated", X, Z.expr, c(X), "stretched across its parent, inside its margins");
      continue;
    }
    const _ = F === void 0 && /^max-/.test(X) ? rv(Z, i["font-size"]) : void 0;
    if (_ !== void 0) {
      o[D] = _, a("approximated", X, Z.expr, c(X), "the fixed bound of min()");
      continue;
    }
    if (F === void 0) {
      typeof Z == "object" && Z.expr ? a("unsupported", X, Z.expr, c(X), "no calc() in the engine") : typeof Z == "string" && !["auto", "none"].includes(Z) && a("unsupported", X, Z, c(X));
      continue;
    }
    F !== "auto" && (o[D] = F);
  }
  const v = ["top", "right", "bottom", "left"];
  for (const D of v) {
    const X = D[0];
    for (const [Z, F] of [["p", "padding"], ["m", "margin"]]) {
      const _ = i[`${F}-${D}`], b = Rn(_);
      if (b === void 0) {
        _?.expr && a("unsupported", `${F}-${D}`, _.expr, c(`${F}-${D}`), "no calc() in the engine");
        continue;
      }
      b !== 0 && (o[`${Z}${X}`] = b);
    }
  }
  const h = i.position;
  if (h === "absolute" || h === "fixed") {
    o.position = "absolute", h === "fixed" && a("approximated", "position", "fixed", c("position"), "absolute in the overlay layer");
    for (const D of v) {
      const X = Rn(i[D]);
      X !== void 0 && X !== "auto" && (o[D] = X);
    }
    if (h === "fixed" && r && o.w === void 0 && o.right === void 0 && typeof o.left == "number") {
      const D = r.width - o.left - (typeof o.ml == "number" ? o.ml : 0) - (typeof o.mr == "number" ? o.mr : 0);
      o.max_w = typeof o.max_w == "number" ? Math.min(o.max_w, D) : D;
    }
    Pf(n, o, a);
  } else h === "sticky" ? a("unsupported", "position", "sticky", c("position")) : dp(i)?.length !== 0 && (o.position = "relative", Pf(n, o, a, !0));
  i["z-index"] !== "auto" && f("z-index") && a("unsupported", "z-index", i["z-index"], c("z-index"), "paint order is tree order");
  for (const [D, X] of [["overflow_x", "overflow-x"], ["overflow_y", "overflow-y"]]) {
    const Z = i[X];
    Z === "hidden" || Z === "clip" ? o[D] = "hidden" : (Z === "auto" || Z === "scroll") && (o[D] = "scroll");
  }
  (i.visibility === "hidden" || i.visibility === "collapse") && (o.visibility = "invisible");
  const S = i["background-color"];
  S?.unreadable ? a("unsupported", "background-color", S.unreadable, c("background-color")) : S?.rgba && S.rgba[3] > 0 && (o.bg = Li(S)), i["background-image"] && i["background-image"] !== "none" && a("unsupported", "background-image", i["background-image"], c("background-image"));
  const M = v.map((D) => Rn(i[`border-${D}-width`]) || 0), N = [];
  v.forEach((D, X) => {
    if (!M[X]) return;
    o[`border_${D[0]}`] = M[X];
    const Z = i[`border-${D}-style`];
    Z !== "solid" && a("approximated", `border-${D}-style`, Z, c(`border-${D}-style`), "drawn solid");
    const F = Li(i[`border-${D}-color`]);
    F && N.push(F);
  }), N.length && (o.border_color = N[0], N.some((D) => D.value !== N[0].value) && a("approximated", "border-color", N.map((D) => D.value).join(" "), c("border-top-color"), "one border colour"));
  const C = (D) => {
    const X = Rn(i[`border-${D}-radius`]) || 0;
    if (typeof X != "string") return X;
    const Z = parseFloat(X) / 100, F = [o.w, o.h].filter((_) => typeof _ == "number");
    return X === "auto" || !(Z > 0) ? 0 : F.length ? Math.round(Math.min(Z, 0.5) * Math.min(...F) * 100) / 100 : 9999;
  }, G = ["top-left", "top-right", "bottom-right", "bottom-left"].map(C);
  G.every((D) => D === G[0]) ? G[0] && (o.rounded = G[0]) : ["tl", "tr", "br", "bl"].forEach((D, X) => {
    G[X] && (o[`rounded_${D}`] = G[X]);
  }), i.opacity !== 1 && (o.opacity = Math.round(i.opacity * 1e3) / 1e3);
  const E = i["box-shadow"];
  if (E && E !== "none" && ge(E, ",").some((D) => !/^0(px)?\s+0(px)?\s+(0(px)?\s+)?(0(px)?\s+)?(#0000|transparent|rgba?\(0,\s*0,\s*0,\s*0\))/.test(D.trim())) && (o.shadow = "lg", a("approximated", "box-shadow", E, c("box-shadow"), "the engine's large shadow preset")), i.cursor && i.cursor !== "auto" && !n.inherited.has("cursor")) {
    const D = { pointer: "pointer", default: "default", text: "text", move: "move", "not-allowed": "not_allowed", grab: "move", grabbing: "move" }[i.cursor];
    D ? o.cursor = D : a("unsupported", "cursor", i.cursor, c("cursor"));
  }
  return i["text-overflow"] === "ellipsis" && (o.text_ellipsis = !0), i["text-decoration-line"] === "underline" ? o.underline = !0 : i["text-decoration-line"] && i["text-decoration-line"] !== "none" && a("unsupported", "text-decoration-line", i["text-decoration-line"], c("text-decoration-line")), o;
}
const sv = { "tabular-nums": "tnum", "proportional-nums": "pnum", "lining-nums": "lnum", "oldstyle-nums": "onum", "slashed-zero": "zero", "diagonal-fractions": "frac", "stacked-fractions": "afrc", ordinal: "ordn" };
function mp(n) {
  if (!n || n === "normal") return "";
  const a = String(n).trim().split(/\s+/).map((r) => sv[r]);
  return a.every(Boolean) ? a.join(",") : null;
}
function Vi(n, a) {
  const r = n.values, i = r["line-height"];
  return {
    text_color: Li(r.color),
    text_size: Math.round(r["font-size"] * 1e3) / 1e3,
    font_features: mp(r["font-variant-numeric"]) ?? "",
    font_weight: r["font-weight"],
    line_height: i.factor !== void 0 ? { factor: i.factor } : { px: Math.round(rr(r, a) * 1e3) / 1e3 },
    font_family: nv(r["font-family"]),
    italic: r["font-style"] === "italic" || r["font-style"] === "oblique",
    whitespace: r["white-space"] === "nowrap" || r["white-space"] === "pre" ? "nowrap" : "normal",
    text_align: { center: "center", right: "right", end: "right" }[r["text-align"]] ?? "left"
  };
}
const tm = (n, a) => n.factor !== void 0 ? n.factor * a : n.px, Dc = (n, a) => JSON.stringify(n) === JSON.stringify(a);
function Qi(n, a, r) {
  const i = {}, o = (d, p) => p.some((g) => !n.inherited.has(g));
  for (const [d, p] of [["text_color", ["color"]], ["text_size", ["font-size"]], ["font_weight", ["font-weight"]], ["font_family", ["font-family"]], ["italic", ["font-style"]], ["whitespace", ["white-space"]], ["text_align", ["text-align"]], ["font_features", ["font-variant-numeric"]]])
    (o(d, p) || !Dc(a[d], r[d])) && (i[d] = a[d]);
  const c = tm(a.line_height, a.text_size), f = r.line_height ? tm(r.line_height, a.text_size) : NaN;
  return (o("line_height", ["line-height"]) || !(Math.abs(c - f) <= 1e-3)) && (i.line_height = a.line_height), i;
}
const cv = (n, a) => ({ ...n, ...a });
function Ki(n, a) {
  const r = {};
  for (const [i, o] of Object.entries(n))
    o && typeof o == "object" && "value" in o ? (r[i] = o.value, o.token && (a[i] = o.token)) : i === "line_height" ? r[i] = o.factor !== void 0 ? Math.round(o.factor * 1e3) / 1e3 : `${o.px}px` : i === "italic" ? o && (r.italic = !0) : r[i] = o;
  return r.italic === !1 && delete r.italic, r;
}
function pp(n, a) {
  const r = {};
  for (const i of /* @__PURE__ */ new Set([...Object.keys(n), ...Object.keys(a)])) {
    const o = n[i], c = a[i];
    Dc(o, c) || (r[i] = c === void 0 ? i in Gi ? Gi[i] : null : c);
  }
  return r;
}
function em(n, a) {
  const r = n.values;
  for (const [i, o] of Object.entries(n.sources)) {
    if (i.startsWith("--") || Ib.has(i) || o.startsWith("ua:")) continue;
    const c = r[i];
    switch (i) {
      case "letter-spacing":
        c !== "normal" && c?.px !== 0 && a("approximated", i, c?.px !== void 0 ? `${Math.round(c.px * 1e3) / 1e3}px` : c, o, c?.px < 0 ? "the run's box is as wide as with the spacing (the glyphs reach past it; where the element clips, the run is drawn smaller to fit)" : "the run is as wide as with the spacing (room after it), the letters are not spread");
        break;
      case "font-variant-numeric":
        c !== "normal" && mp(c) === null && a("unsupported", i, c, o);
        break;
      case "text-transform":
        c !== "none" && a("approximated", i, c, o, "applied to the text in JS");
        break;
      case "transition-property":
      case "transition-duration": {
        const f = r["transition-duration"];
        i === "transition-property" && f && ge(f, ",").some((d) => parseFloat(d) > 0) && r["transition-property"] !== "none" && a("unsupported", "transition", `${r["transition-property"]} ${f}`, o, "changes are instant (the engine animates only opacity and size)");
        break;
      }
      case "-webkit-line-clamp":
        c !== "none" && a("unsupported", i, c, o, "no line clamp in the engine");
        break;
      case "-webkit-box-orient":
      case "overflow-wrap":
        i === "overflow-wrap" && c !== "normal" && a("approximated", i, c, o, "lines broken by the translator where the box's width is known (`break_anywhere`)");
        break;
      case "outline-style":
      case "outline-width":
      case "outline-color":
        r["outline-style"] !== "none" && i === "outline-style" && a("unsupported", "outline", `${Rn(r["outline-width"])}px ${r["outline-style"]} ${Li(r["outline-color"])?.value ?? ""}`.trim(), o, "no outline in the engine (no focus ring)");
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
        c && c !== "none" && c !== "auto" && c !== "normal" && c !== "initial" && a("unsupported", i, c, o);
        break;
    }
  }
}
function uv(n, a, r, i) {
  const o = i.cascade.sheet.depends(n), c = n.ownerDocument?.activeElement, f = !!c && c !== n.ownerDocument.body;
  if (o.has || o.focusWithin && f || !i.cascade.pass) {
    const h = am(n, a, r, i), S = nm(n);
    return h.meta = S.meta, S.events.length && (h.extra.events = S.events), h;
  }
  const d = i.cascade.parts ??= /* @__PURE__ */ new Map(), p = `${i.cascade.partKey(n)}|${a ? ir(a.values) : ""}|${r ? ir(r) : ""}`;
  let g = d.get(p);
  g || (d.size > 2e4 && d.clear(), g = am(n, a, r, i), g.computed = { ...g.computed, element: { hidden: !!n.hidden } }, d.set(p, g));
  const y = { ...g.extra };
  y.group && (y.group = Xi(n)), y.group_hover && (y.group_hover = y.group_hover.map((h, S) => {
    let M = n;
    for (let N = 0; N < g.groupsUp[S]; N++) M = M.parentNode;
    return { ...h, group: Xi(M) };
  }));
  const v = nm(n);
  return v.events.length && (y.events = v.events), {
    ...g,
    extra: y,
    meta: v.meta,
    reports: g.reports.length ? g.reports.map(([h, S, M, N, , C]) => [h, S, M, N, pr(n), C]) : g.reports
  };
}
function nm(n) {
  const a = n.props, r = {};
  let i = 0;
  for (const c in a) {
    const f = a[c];
    if (typeof f == "function") {
      i |= Ff[c] ?? 0;
      continue;
    }
    if (bp.has(c) || f === void 0 || f === null || typeof f == "object") continue;
    const d = c.startsWith("aria-") || c.startsWith("data-");
    if (f === !1 && !d) continue;
    const p = c === "htmlFor" ? "for" : c === "tabIndex" ? "tabindex" : c;
    r[p] = typeof f == "boolean" ? d ? String(f) : "" : String(f);
  }
  const o = [];
  if (i) for (let c = 0; c < $f.length; c++) i & 1 << c && o.push($f[c]);
  return !(i & Ff.onClick) && (ic(n) || n.tagName === "summary" && n.parentElement?.tagName === "details") && o.push("click"), { meta: { tag: n.tagName, get classes() {
    return n.classList;
  }, attrs: r }, events: o };
}
function am(n, a, r, i) {
  const o = pr(n), c = {}, f = i.cascade.compute(n, a, /* @__PURE__ */ new Set(), null, c), d = i.cascade.matching(n, "*").filter((E) => E.states.subject.size), p = [];
  for (const [E, D] of dv)
    d.some((X) => D.some((Z) => X.states.subject.has(Z))) && p.push([E, i.cascade.compute(n, a, new Set(D), null, c)]);
  const g = `${ir(f.shared)}|${ir(r)}|${+!!f.element.hidden}|${p.map(([E, D]) => `${E}${ir(D.shared)}`).join(",")}`;
  let y = (i.cascade.styled ??= /* @__PURE__ */ new Map()).get(g);
  y || i.cascade.styled.set(g, y = mv(f, p, r, i));
  const { style: v, tokens: h, shift: S, childText: M } = y, N = y.reports.map(([E, D, X, Z, F]) => [E, D, X, Z, o, F]), C = { ...y.extra }, G = [];
  if (i.cascade.sheet.tracks(n, "hover") && (C.group = Xi(n), C.track_hover = !0), i.cascade.sheet.readsAncestor(n, "hover"))
    for (let E = n.parentNode, D = 1; E?.state; E = E.parentNode, D++) {
      if (!i.cascade.sheet.tracks(E, "hover")) continue;
      const X = E.state.hover;
      E.state.hover = !0;
      let Z;
      const F = i.cascade.pass;
      i.cascade.pass = null;
      try {
        Z = i.cascade.compute(n, a);
      } finally {
        E.state.hover = X, i.cascade.pass = F;
      }
      const _ = {}, b = Ki({ ...Yi(Z, () => {
      }), ...Qi(Z, Vi(Z, i.measure), r) }, _), x = pp(v, b);
      if (!Object.keys(x).length) continue;
      const z = Object.fromEntries(Object.entries(_).filter(([k]) => k in x));
      (C.group_hover ??= []).push({ group: Xi(E), style: x, ...Object.keys(z).length ? { tokens: z } : {} }), G.push(D);
    }
  if (/tabular/.test(String(f.values["font-variant-numeric"] ?? "")) && (C.tabular = !0), /^(anywhere|break-word)$/.test(String(f.values["overflow-wrap"] ?? "")) && (C.break_anywhere = !0), y.scrolls) {
    const E = Number.parseFloat(f.customs?.["--scrollbar-size"] ?? "");
    E > 0 && (C.scrollbar = E);
  }
  return f.values["pointer-events"] !== "none" && a?.values["pointer-events"] === "none" && (C.blocks_pointer = !0), f.values["pointer-events"] === "none" && (C.pointer_none = !0), { computed: f, style: v, tokens: h, extra: C, reports: N, childText: M, shift: S, groupsUp: G };
}
const dv = [["hover", ["hover"]], ["focus", ["focus", "focus-visible"]], ["active", ["active", "hover"]]], lm = /* @__PURE__ */ new WeakMap();
let fv = 0;
function ir(n) {
  let a = lm.get(n);
  return a === void 0 && lm.set(n, a = ++fv), a;
}
function mv(n, a, r, i) {
  const o = [], c = (h, S, M, N, C) => o.push([h, S, M, N ?? "(user agent)", C]), f = {}, d = Yi(n, c, i.viewport);
  em(n, c);
  const p = Vi(n, i.measure), g = Qi(n, p, r), y = Ki({ ...d, ...g }, f), v = {};
  for (const [h, S] of a) {
    const M = {}, N = Ki({ ...Yi(S, () => {
    }), ...Qi(S, Vi(S, i.measure), r) }, M);
    h === "focus" && em(S, c);
    const C = pp(y, N);
    if (Object.keys(C).length) {
      v[h] = C;
      const G = Object.fromEntries(Object.entries(M).filter(([E]) => E in C));
      Object.keys(G).length && (v[`${h}_tokens`] = G);
    }
  }
  return { style: y, tokens: f, shift: d[fp], childText: cv(r, g), extra: v, scrolls: d.overflow_y === "scroll", reports: o };
}
function pv(n, a, r, i) {
  const o = { before: null, after: null };
  for (const c of ["before", "after"]) {
    if (!i.cascade.matching(n, /* @__PURE__ */ new Set(), c).length) continue;
    const f = i.cascade.compute(n, a, /* @__PURE__ */ new Set(), c), d = String(f.values.content ?? "none").trim();
    if (d === "none" || d === "normal") continue;
    const p = /^(["'])(.*)\1$/.exec(d)?.[2] ?? "", g = (M, N, C, G, E) => i.add(M, N, C, G ?? "(user agent)", `${pr(n)}::${c}`, E), y = {}, v = Yi(f, g, i.viewport), S = { kind: "div", style: Ki({ ...v, ...Qi(f, Vi(f, i.measure), r) }, y), tokens: y, children: p ? [{ kind: "text", text: p }] : [] };
    Object.defineProperty(S, Je, { value: f.values.display }), o[c] = S;
  }
  return o;
}
const Xi = (n) => `~g${n.id}`, hv = ["pt", "pr", "pb", "pl", "mt", "mr", "mb", "ml", "border_t", "border_r", "border_b", "border_l", "bg"];
function gv(n) {
  return n.kind === "div" && n[Je] === "inline" && !n.events?.length && !n.meta?.attrs?.["data-testid"] && !hv.some((a) => n.style?.[a]) && n.children?.every((a) => a.kind === "text");
}
function wi(n, a) {
  const r = n[a], i = { ...r, style: { ...r.style } };
  return Object.defineProperty(i, Je, { value: r[Je] }), n[a] = i, i;
}
function bv(n) {
  const a = [];
  for (let r = n.parentElement; r?.parentElement; r = r.parentElement) {
    const i = r.parentElement.children;
    a.push(`${+(i[0] === r)}${+(i[i.length - 1] === r)}`);
  }
  return a.join("");
}
function hp(n, a, r, i, o = 0, c = !0, f = !0, d = 0) {
  const p = i.cascade.sheet.depends(n), g = p.pos ? `${+c}${+f}${p.nth ? `:${d}` : ""}` : "", y = p.ancPos ? bv(n) : "";
  let v = i.cache.get(n);
  const h = v && v.version === n.version && v.parentValues === a?.values && v.inheritedText === r && v.pos === g && v.ancPos === y && (!p.anc || o <= v.at);
  if (h && v.node && v.stamp === n.stamp && !v.volatile && (!v.subAnc || o <= v.subAt)) {
    for (const C of v.log) i.add(...C);
    return v.node;
  }
  if (!h) {
    const C = uv(n, a, r, i);
    v && Dc(v.part.childText, C.childText) && (C.childText = v.part.childText), v = { version: n.version, parentValues: a?.values, inheritedText: r, pos: g, ancPos: y, at: i.now, part: C }, i.cache.set(n, v);
  }
  const S = i.log.length, M = { volatile: !!v.part.shift || p.ancPos, subAnc: p.anc }, N = vv(n, v, i, Math.max(o, n.attrStamp), M);
  return Object.assign(v, { node: N, stamp: n.stamp, subAt: i.now, log: i.log.slice(S), volatile: M.volatile, subAnc: M.subAnc }), N;
}
function vv(n, a, r, i, o) {
  const { computed: c, tokens: f, extra: d, reports: p, childText: g } = a.part;
  for (const k of p) r.add(...k);
  const y = (k, T, q, $, R) => r.add(k, T, q, $, pr(n), R), v = { ...a.part.style };
  a.part.shift && ov(n, v, a.part.shift);
  const h = { kind: "div", id: n.id, style: v, tokens: f, meta: a.part.meta, ...d };
  Object.defineProperty(h, Je, { value: c.values.display }), n.measured && n.ownerDocument?.measureKey && (h.measure = n.ownerDocument.measureKey(n));
  const S = n.tagName;
  if (n.props["data-perch-engine"] != null)
    return h.kind = "engine", h.engine = String(n.props["data-perch-engine"]), h.key = String(n.props["data-perch-key"] ?? ""), h;
  if (S === "svg")
    return h.kind = n.props["data-perch-image"] ? "image" : "svg", h.markup = _v(n), h;
  if (S === "input" || S === "textarea" || S === "select") {
    h.kind = "input", h.input_type = S === "input" ? String(n.props.type ?? "text") : S;
    for (const q of ["placeholder", "checked", "disabled"]) n.props[q] !== void 0 && (h[q] = n.props[q]);
    if (/^(checkbox|radio)$/.test(h.input_type) && (h.checked = n.checked), S !== "select" && (h.value = n.value), v.cursor === void 0 && !n.props.disabled && (S === "textarea" || Xs.test(h.input_type)) && (v.cursor = "text"), n.state.focus && (S === "textarea" || Xs.test(h.input_type)) && !n.props.disabled && !n.props.readOnly && (h.caret = !0), S === "input" && Xs.test(h.input_type) && (h.field_w = lv * c.values["font-size"]), S === "textarea" && v.h === void 0) {
      const q = c.values, $ = (B) => B && typeof B == "object" && "px" in B ? B.px : 0, R = (B) => q[`border-${B}-style`] === "none" ? 0 : $(q[`border-${B}-width`]), A = Number(n.props.rows) > 0 ? Math.floor(Number(n.props.rows)) : 2;
      v.h = A * rr(q, r.measure) + $(q["padding-top"]) + $(q["padding-bottom"]) + R("top") + R("bottom");
    }
    const { before: k, after: T } = pv(n, c, g, r);
    return k || T ? h.children = [k, T].filter(Boolean) : h.checked && /^(checkbox|radio)$/.test(h.input_type) && (h.children = [{ kind: "div", style: { w: 12, text_size: 10, font_weight: 700, text_align: "center", line_height: "12px" }, tokens: {}, children: [{ kind: "text", text: "✓" }] }]), h;
  }
  if (S === "img") {
    h.kind = "image", h.src = n.props.src ?? null;
    for (const [k, T] of [["width", "w"], ["height", "h"]]) {
      const q = Number(n.props[k]);
      v[T] === void 0 && n.props[k] != null && Number.isFinite(q) && (v[T] = q);
    }
    return h;
  }
  const M = c.values["text-transform"], N = [];
  let C = !1, G = !1;
  const E = n.childNodes.reduce((k, T) => k + (T instanceof le ? 1 : 0), 0);
  let D = 0;
  const X = S === "details" && !n.open ? n.children.find((k) => k.tagName === "summary") ?? null : void 0;
  for (const k of n.childNodes) {
    if (X !== void 0 && k !== X) continue;
    if (k instanceof Ii) {
      if (k.hidden || k.data === "") continue;
      C = !0;
      const R = N[N.length - 1];
      if (R?.kind === "text")
        R.source = (R.source ?? R.text) + k.data, R.text = im(R.source, M), R.text === R.source && delete R.source;
      else {
        const A = im(k.data, M);
        N.push(A === k.data ? { kind: "text", text: A } : { kind: "text", text: A, source: k.data });
      }
      continue;
    }
    if (!(k instanceof le)) continue;
    const T = hp(k, c, g, r, i, D === 0, D === E - 1, D);
    D++;
    const q = r.cache.get(k);
    o.volatile ||= q.volatile, o.subAnc ||= q.subAnc;
    const $ = T[Je];
    $ === "inline" || $ === "inline-block" || $ === "inline-flex" ? C = !0 : $ !== "none" && (G = !0), N.push(T);
  }
  if (S === "summary" && c.values.display === "list-item" && !/\bnone\b/.test(String(c.values["list-style-type"] ?? c.values["list-style"] ?? ""))) {
    const k = c.values["font-size"], T = { kind: "div", style: { w: Math.round((dr * k * 2 / 3 + 1) / 2 * 100) / 100 + 9, flex_shrink: 0, text_size: k * 0.6 }, tokens: {}, children: [{ kind: "text", text: n.parentElement?.open ? "▼" : "▶" }] };
    Object.defineProperty(T, Je, { value: "inline-block" }), N.unshift(T), C = !0;
  }
  if (/(^|\s)inline-flex(\s|$)/.test(String(n.props?.className ?? "")) && v.w === void 0) {
    for (let k = 0; k < N.length; k++)
      if (N[k].style?.flex_grow && N[k].style.min_w === 0 && N[k].style.overflow_x === "hidden") {
        const T = wi(N, k);
        delete T.style.min_w, delete T.style.flex_grow, delete T.style.flex_basis, delete T.style.overflow_x, delete T.style.overflow_y;
      }
  }
  const Z = v.whitespace === "nowrap" || v.flex_shrink === 0, F = (k) => gv(k) && !(Z && k.style?.text_color !== void 0);
  if (!v.display && C && N.some((k) => k.kind !== "text") && N.every((k) => k.kind === "text" || F(k))) {
    const k = N.map((T) => T.kind === "text" ? T.text : T.children.map((q) => q.text).join("")).join("");
    y("approximated", "display", "inline text elements in a line of text", "(inline formatting)", "their text joined to the line, in its font"), N.splice(0, N.length, { kind: "text", text: k });
  }
  const _ = N.some((k) => k.kind !== "text");
  let b = N.length === 1 && N[0].kind !== "text" && /^inline-(block|flex)$/.test(N[0][Je]) ? N[0] : null;
  if (!v.display && b) {
    b = wi(N, 0);
    const k = r.cache.get(n.childNodes.find((q) => q.id === b.id))?.part.computed, T = k ? or(c.values, r.measure) - rm(k.values, r.measure, b) : 0;
    v.display = "flex", v.flex_direction = "col", v.items = "start", T > 0 && (b.style.mt = Math.round(((b.style.mt ?? 0) + T) * 100) / 100), y("approximated", "display", `${c.values.display} holding one ${b[Je]} box`, "(inline formatting)", "a column, the box lowered to the line's baseline");
  } else if (!v.display && N.length === 1 && (N[0].kind === "svg" || N[0].kind === "image") && N[0][Je] === "inline" && typeof N[0].style.h == "number") {
    const k = wi(N, 0), T = or(c.values, r.measure), q = rr(c.values, r.measure) - T, $ = (R) => Math.round(R * 100) / 100;
    v.display = "flex", v.flex_direction = "col", v.items = "start", T > k.style.h && (k.style.mt = $((k.style.mt ?? 0) + T - k.style.h)), q > 0 && (k.style.mb = $((k.style.mb ?? 0) + q)), y("approximated", "display", `${c.values.display} holding one inline image`, "(inline formatting)", "a column, the image on the line's baseline");
  } else if (!v.display && C && _) {
    if (v.display = "flex", v.flex_direction = G ? "col" : "row", !G) v.items = "baseline";
    else {
      const k = (T) => N[T] && (N[T].kind === "text" || !/^(block|flex|grid|table|list-item)$/.test(N[T][Je] ?? "block"));
      for (let T = 0; T < N.length; T++) {
        if (N[T].kind === "text" || !/^inline-(block|flex)$/.test(N[T][Je])) continue;
        const q = wi(N, T);
        if (q.style.self ??= "start", k(T - 1) || k(T + 1)) continue;
        const $ = r.cache.get(n.childNodes.find((A) => A.id === q.id))?.part.computed, R = $ ? or(c.values, r.measure) - rm($.values, r.measure, q) : 0;
        R > 0 && (q.style.mt = Math.round(((q.style.mt ?? 0) + R) * 100) / 100);
      }
    }
    y("approximated", "display", `${c.values.display} with inline content`, "(inline formatting)", G ? "a column of its children" : "a row on the text baseline");
  }
  const x = c.values["letter-spacing"]?.px, z = c.values["overflow-x"] !== "visible";
  if (x)
    for (let k = 0; k < N.length; k++) {
      const T = N[k];
      if (T.kind !== "text") continue;
      const q = Math.round(x * [...T.text].length * 1e3) / 1e3;
      if (x > 0 || !z) {
        N[k] = { kind: "div", style: { pr: q }, tokens: {}, children: [T] };
        continue;
      }
      const $ = c.values["font-size"], R = Math.max(0.8, 1 + x / (0.55 * $)), A = Math.round(rr(c.values, r.measure) * 1e3) / 1e3;
      N[k] = { kind: "div", style: { text_size: Math.round($ * R * 1e3) / 1e3, line_height: `${A}px` }, tokens: {}, children: [T] };
    }
  return h.children = N, h;
}
function yv(n, a) {
  if (!a) return null;
  let i = (a.self ? n : a.closest ? Wm(n, a.closest) : a.find ? ur(n, a.find)[0] : null)?.getAttribute(a.attr) ?? null;
  return i && a.strip && i.startsWith(a.strip) && (i = i.slice(a.strip.length)), i;
}
function xv(n, a, r) {
  const i = a.map((f) => [f, Fi(f.selector)]), o = /* @__PURE__ */ new Map(), c = (f) => {
    for (const d of f.children) {
      const p = r.get(d.id);
      if (p)
        for (const [g, y] of i) {
          const v = g.textRange ? "range_name" : "name";
          if (g.textRange && p[v] != null || !y.some((N) => nc(d, N))) continue;
          const h = yv(d, g.key), S = h == null ? o.get(g.name) ?? 0 : 0;
          h == null && o.set(g.name, S + 1);
          const M = h != null ? `${g.name}:${h}` : S ? `${g.name}@${S}` : g.name;
          p[v] == null ? p[v] = M : (p.also ??= []).push(M);
        }
      c(d);
    }
  };
  c(n.documentElement);
}
const dr = 0.9521, gp = 0.2256, or = (n, a) => (rr(n, a) - (dr + gp) * n["font-size"]) / 2 + dr * n["font-size"];
function rm(n, a, r) {
  const i = (p) => p && typeof p == "object" && "px" in p ? p.px : 0, o = n["border-top-style"] === "none" ? 0 : i(n["border-top-width"]), c = r?.children ?? [], f = c.length === 1 && (c[0].kind === "svg" || c[0].kind === "image") && typeof c[0].style.h == "number" ? c[0] : null, d = f ? Math.max(or(n, a), (f.style.mt ?? 0) + f.style.h) : or(n, a);
  return i(n["padding-top"]) + o + d;
}
const im = (n, a) => a === "uppercase" ? n.toUpperCase() : a === "lowercase" ? n.toLowerCase() : a === "capitalize" ? n.replace(/\b\p{L}/gu, (r) => r.toUpperCase()) : n, bp = /* @__PURE__ */ new Set(["children", "style", "className", "key", "ref", "dangerouslySetInnerHTML"]), wv = (n) => n === "className" ? "class" : /^(viewBox|preserveAspectRatio|gradientUnits|gradientTransform|patternUnits|xmlns)$/.test(n) ? n : n.replace(/[A-Z]/g, (a) => `-${a.toLowerCase()}`), om = (n) => String(n).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
function _v(n) {
  if (n.props["data-perch-markup"]) return String(n.props["data-perch-markup"]);
  const a = (r) => {
    const i = [];
    for (const [c, f] of Object.entries(r.props))
      bp.has(c) || typeof f == "function" || f === void 0 || f === null || f === !1 || typeof f == "object" || c.startsWith("data-") || c.startsWith("aria-") || c === "focusable" || c === "role" || c === "title" || i.push(`${wv(c)}="${om(f === !0 ? "" : f)}"`);
    r.tagName === "svg" && !r.props.xmlns && i.unshift('xmlns="http://www.w3.org/2000/svg"');
    const o = r.childNodes.map((c) => c instanceof Ii ? om(c.data) : a(c)).join("");
    return `<${r.tagName}${i.length ? ` ${i.join(" ")}` : ""}>${o}</${r.tagName}>`;
  };
  return a(n);
}
function kv(n) {
  const a = n.theme?.() ?? {}, r = {};
  for (const i of lp) a[i] && (r[i] = a[i]);
  return r;
}
const Sv = { font_features: "" }, sm = /* @__PURE__ */ new WeakMap();
function Ev(n, a, r, i) {
  const o = sm.get(n);
  if (o?.look === a) return o.cascade;
  const c = new Xb(n, { theme: r, viewport: i });
  return sm.set(n, { look: a, cascade: c }), c;
}
function zv(n, a, r, i = {}, o = null) {
  const c = kv(a), f = a.viewport?.() ?? { width: 1e3, height: 800 }, d = JSON.stringify([c, f]);
  (i.look !== d || i.sheet !== r) && Object.assign(i, { look: d, sheet: r, cache: /* @__PURE__ */ new WeakMap(), cascade: Ev(r, d, c, f), top: null });
  const { cascade: p, cache: g } = i, y = new av(), v = [], S = { cascade: p, cache: g, viewport: f, findings: y, log: v, add: (...C) => {
    v.push(C), y.add(...C);
  }, now: lc(), measure: a.lineHeight ? (C) => a.lineHeight(C) : null };
  i.top ??= p.compute(n.body, p.compute(n.documentElement, null));
  const M = n.body.children;
  p.pass = {};
  let N;
  try {
    N = M.map((C, G) => hp(C, i.top, Sv, S, 0, G === 0, G === M.length - 1, G));
  } finally {
    p.pass = null;
  }
  if (o?.length) {
    const C = /* @__PURE__ */ new Map(), G = (E) => {
      E.id && (C.set(E.id, E), delete E.name, delete E.range_name, delete E.also);
      for (const D of E.children ?? []) G(D);
    };
    N.forEach(G), xv(n, o, C);
  }
  return { schema: $b, root: N[0] ?? null, overlays: N.slice(1), document_events: vp(n), unsupported: S.findings.list() };
}
function vp(n) {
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
function Nv() {
  return er || (er = cl.digest && ul.get(cl.digest) || new Ub(cl), cl.digest && !ul.has(cl.digest) && (ul.size >= 4 && ul.delete(ul.keys().next().value), ul.set(cl.digest, er)), er);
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
function Tv(n, a) {
  const r = /* @__PURE__ */ new Set([...Object.keys(n), ...Object.keys(a)]);
  for (const i of r) {
    if (i === "children") continue;
    const o = n[i], c = a[i];
    if (!(o === c || typeof o == "function" && typeof c == "function") && !(i === "style" && o && c && typeof o == "object" && typeof c == "object" && [.../* @__PURE__ */ new Set([...Object.keys(o), ...Object.keys(c)])].every((d) => o[d] === c[d])))
      return !0;
  }
  return !1;
}
const Cv = (n) => !n.props.disabled && (/^(button|input|select|textarea)$/.test(n.tagName) || n.tagName === "a" && n.props.href != null || n.props.tabIndex != null);
function cm(n, a) {
  for (const r of eb(a.dangerouslySetInnerHTML?.__html, n.ownerDocument) ?? []) n.appendChild(r);
  return n;
}
const yp = {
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
  createTextInstance: (n, a) => new Ii(n),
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
    r.open !== i.open && delete n.opened, Tv(r, i) && n.touch();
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
let Se = ap(yp), mc = 0;
function um() {
  Se.isAlreadyRendering() && (kb.unstable_recoverFromCut?.(), Se = ap(yp), mc += 1, ca = pl.NoEventPriority);
}
const hr = (n, a, r = null) => Se.createPortal(n, a, null, r), Mv = {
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
}, Av = /* @__PURE__ */ new Set(["click", "dblclick", "mousedown", "mouseup"]), jv = /* @__PURE__ */ new Set(["button", "input", "select", "textarea", "fieldset"]), Ov = (n) => {
  for (let a = n; a instanceof le; a = a.parentNode) if (a.props.disabled && jv.has(a.tagName)) return !0;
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
  for (const { type: i, listener: o, capture: c } of [...n.listeners ?? []])
    i === a.type && c === r && o.call(n, a);
  if (n instanceof le) {
    const i = Mv[a.type], o = i && n.props[r ? `${i}Capture` : i];
    typeof o == "function" && o(a);
  }
}
function C2(n, a, r = {}) {
  const { document: i, window: o, globals: c } = ib(n), f = new le("div", { id: "root", style: r.container ?? {} }, i);
  i.body.appendChild(f);
  const d = [];
  let p = null;
  const g = () => [i, o].map((b) => b.listeners.map((x) => `${x.type}:${x.capture}`).sort().join(",")).join("|");
  let y = "";
  const v = {}, h = `m${Math.random().toString(36).slice(2, 10)}:`;
  let S = 0, M = -1;
  i.measureKey = (b) => h + b.id, i.stale = () => M !== S, i.computed = (b) => {
    if (!v.cascade || !v.top) return null;
    const x = [];
    for (let k = b; k instanceof le && k !== i.body; k = k.parentNode) x.unshift(k);
    let z = v.top;
    for (const k of x) z = v.cascade.compute(k, z);
    return z.values;
  };
  const N = () => (S += 1, p = zv(i, n, Nv(), v, r.names), y = g(), n.render?.(p), p);
  um();
  const C = mc, G = () => (um(), C === mc), E = () => {
    G() && (Se.flushPassiveEffects(), Se.flushSyncWork(), g() !== y && (y = g(), p.document_events = vp(i)));
  };
  i.afterCommit = N;
  const D = (b) => {
    d.push(b), n.error?.(b);
  }, X = Se.createContainer(f, pl.ConcurrentRoot, null, !1, null, "", D, D, D, null);
  Se.updateContainerSync(H.createElement(a, r.props ?? {}), X, null, null), Se.flushSyncWork(), E();
  const Z = (b) => {
    const x = (z) => {
      if (z.id === b) return z;
      for (const k of z.children) {
        const T = x(k);
        if (T) return T;
      }
      return null;
    };
    return x(i.documentElement);
  }, F = (b) => {
    if (!G()) return;
    const x = ca;
    ca = pl.DiscreteEventPriority;
    try {
      return b();
    } finally {
      ca = x, Se.flushSyncWork(), E();
    }
  }, _ = {
    document: i,
    window: o,
    /** What `window`, `document` and `localStorage` read while this screen runs (`dom.mjs`'s `GLOBALS`). */
    globals: c,
    container: f,
    errors: d,
    /** The latest description (after the last commit or state change). */
    get description() {
      return p;
    },
    describe: N,
    /** Runs a DOM event of `type` at node `id`; false when the node is gone. */
    dispatch(b, x, z = {}) {
      const k = typeof b == "string" ? Z(b) : b;
      if (!k || Av.has(x) && Ov(k)) return !1;
      const T = new dm(x, z, k), q = [];
      for (let A = k; A; A = x === "scroll" ? null : A.parentNode) q.push(A);
      const $ = [...q, i, o];
      F(() => {
        for (let A = $.length - 1; A > 0 && !T.propagationStopped; A--) aa($[A], T, !0);
        T.propagationStopped || (aa(k, T, !0), T.propagationStopped || aa(k, T, !1));
        for (let A = 1; A < $.length && !T.propagationStopped; A++) aa($[A], T, !1);
      });
      const R = x === "click" && !T.defaultPrevented ? ic(k) : null;
      if (R && _.dispatch(R, "submit", {}), x === "click" && !T.defaultPrevented) {
        const A = k.closest?.("summary"), B = A?.parentElement;
        B?.tagName === "details" && B.children.find((J) => J.tagName === "summary") === A && (B.opened = !B.open, B.touch(), N());
      }
      if (x === "click" && !T.defaultPrevented)
        for (let A = k; A; A = A.parentNode) {
          if (A.tagName !== "a") continue;
          const B = A.props?.href;
          typeof B == "string" && /^https:\/\/\S+$/.test(B) && n.openLink?.(B);
          break;
        }
      return !T.defaultPrevented;
    },
    /** A press outside an overlay, as the page's document and window hear it: `id` (else the body) is the event's
     * target, but only listeners on `document` and `window` run. The element's own handlers wait for its own press,
     * which follows (GPUI calls an outside listener first), so they run once. */
    dispatchOutside(b, x, z = {}) {
      const k = new dm(x, z, (typeof b == "string" ? Z(b) : b) ?? i.body);
      F(() => {
        aa(o, k, !0), k.propagationStopped || aa(i, k, !0), k.propagationStopped || aa(i, k, !1), k.propagationStopped || aa(o, k, !1);
      });
    },
    /** Whether the source listens for `type` on `window` or `document` (a page recording a key press does). */
    listensFor: (b) => [i, o].some((x) => x.listeners.some((z) => z.type === b)),
    /** A key pressed while the screen has the keyboard (`init`: the DOM's `key`, modifiers, `repeat`), at the
     * focused element. When nothing prevented it and that element is a text field, the key edits the field as a
     * browser would: a character is typed at the end (or replaces the text when all of it is selected), Backspace
     * deletes the last one, and the field gets `input` and `change` events with its new `value`. Returns whether the
     * source took the key (prevented it, or a field changed). */
    key(b) {
      const x = i.activeElement && i.activeElement !== i.body ? i.activeElement : i.body;
      if (!_.dispatch(x, "keydown", b)) return !0;
      const k = b.key === "Enter" && !b.isComposing ? ic(x, !0) : null;
      if (k)
        return _.dispatch(k, "submit", {}), !0;
      if (!tp(x) || x.props.disabled || x.props.readOnly) return !1;
      if ((b.ctrlKey || b.metaKey) && !b.altKey && !b.shiftKey && b.key.toLowerCase() === "a")
        return x.selectedAll = !0, !0;
      if (b.ctrlKey || b.metaKey) return !1;
      const T = x.selectedAll;
      x.selectedAll = !1;
      const q = x.value, R = b.key === "Backspace" || T && b.key === "Delete" ? T ? "" : q.slice(0, -1) : [...b.key].length === 1 ? (T ? "" : q) + b.key : q;
      return R === q ? !1 : (x.value = R, _.dispatch(x, "input", { data: b.key }), _.dispatch(x, "change", {}), x.props.value !== void 0 && delete x.edit, x.touch(), N(), !0);
    },
    /** The id of the innermost element whose last known box (measured, or recorded at a press) holds the window
     * point (`x`, `y`), or null. A press outside an overlay reaches the document before the element beneath it is
     * pressed (GPUI calls an outside listener first), so this is how the document's press names its target. */
    targetAt(b, x) {
      let z = null, k = 1 / 0;
      const T = i.perch?.bounds, q = (R) => (R.measured && typeof T == "function" && i.measureKey ? T(i.measureKey(R)) : null) ?? R.bounds, $ = (R) => {
        const A = q(R);
        A && A.width > 0 && A.height > 0 && b >= A.x && b < A.x + A.width && x >= A.y && x < A.y + A.height && A.width * A.height <= k && (z = R, k = A.width * A.height);
        for (const B of R.children ?? []) $(B);
      };
      return $(i.documentElement), z?.id ?? null;
    },
    /** The engine's box for node `id` (window coordinates, logical px), for `getBoundingClientRect`. */
    setBounds(b, x) {
      const z = Z(b);
      z && (z.bounds = { x: x.x, y: x.y, width: x.width, height: x.height });
    },
    /** A click on a check box or radio button (`id`): the `click` event, then, unless the source prevented it, the
     * box ticked as a browser ticks it (a radio button only on), with `input` and `change` events. */
    toggle(b) {
      const x = Z(b);
      if (!x || x.props.disabled || !_.dispatch(b, "click", { button: 0, detail: 1 })) return;
      const z = x.props.type === "radio";
      z && x.checked || (x.checked = z ? !0 : !x.checked, _.dispatch(b, "input", {}), _.dispatch(b, "change", {}), x.props.checked !== void 0 && delete x.ticked, x.touch(), N());
    },
    /** A left click as the engine reports one: press then release on the same node. */
    click(b, x = {}) {
      const z = { button: 0, buttons: 1, pointerType: "mouse", ...x };
      for (const k of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) _.dispatch(b, k, z);
    },
    /** The pointer entered (`on`) or left node `id` (one the description marks `track_hover`): its `:hover` state,
     * which a descendant's group variant reads. The element's own `hover:` styles are the engine's hover style. */
    /** Whether the pointer is over node `id`, as `hover` last said. */
    hovered: (b) => !!Z(b)?.state.hover,
    hover(b, x) {
      const z = Z(b);
      !z || z.state.hover === x || (z.state.hover = x, z.touch(), N());
    },
    focus(b) {
      const x = Z(b);
      x && (F(() => {
        const z = i.activeElement;
        z && z !== x && z !== i.body && _.dispatch(z, "blur"), i.focus(x), _.dispatch(x, "focus");
      }), N());
    },
    /** The keyboard left the screen (a press on a terminal): its focused element loses the focus and gets `blur`, as
     * a page's field does when the focus moves out of it, so a field that ends on blur (a rename) ends. */
    blur() {
      const b = i.activeElement;
      !b || b === i.body || (F(() => {
        _.dispatch(b, "blur"), i.blur(b);
      }), N());
    },
    /** A press at node `id` that nothing prevented: the browser's default focuses the element pressed. Only an element
     * that listens for keys (`onKeyDown`) is focused, so a press elsewhere leaves the keyboard where it was; the focus
     * is not `:focus-visible`, as after a pointer press in a browser. */
    // ponytail: a browser focuses every focusable element pressed; here only one with its own key handler, so a
    // screen's ordinary buttons do not take the keyboard from a terminal.
    pressFocus(b) {
      let z = typeof b == "string" ? Z(b) : b;
      for (; z && !(z instanceof le && typeof z.props.onKeyDown == "function" && Cv(z)); ) z = z.parentNode;
      !z || z === i.activeElement || (_.focus(z.id), z.state.pointerFocus = !0, z.touch(), N());
    },
    /** The engine is drawing the latest description: the boxes measured in this frame's layout are the tree's.
     * Returns whether effects wait for that layout (`measured`); run them with `retry` once the frame is drawn. */
    drawing() {
      return M = S, i.retries.length > 0;
    },
    /** Runs the effects that waited for a fresh layout. */
    retry() {
      const b = i.retries.splice(0);
      for (const x of b) x();
    },
    /** Runs effects React has scheduled (the engine calls it after a frame). */
    flush: E,
    /** React was replaced since this tree was mounted (`fresh`): the tree is to be mounted again. */
    dead: () => !G(),
    update(b) {
      G() && (Se.updateContainerSync(H.createElement(a, b ?? {}), X, null, null), Se.flushSyncWork(), E());
    },
    unmount() {
      G() && (Se.updateContainerSync(null, X, null, null), Se.flushSyncWork(), Se.flushPassiveEffects()), i.afterCommit = null, i.retries.length = 0, n.forgetBounds?.(h);
    }
  };
  return _;
}
//! `react-dom` for a screen on the native renderer: `createPortal` (into `document.body`, the overlay layer) and
//! `flushSync`. Nothing of the browser renderer.
const to = (n) => Se.flushSyncFromReconciler(n), Rv = { createPortal: hr, flushSync: to }, M2 = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.defineProperty({
  __proto__: null,
  createPortal: hr,
  default: Rv,
  flushSync: to
}, Symbol.toStringTag, { value: "Module" }));
function xp(n) {
  var a, r, i = "";
  if (typeof n == "string" || typeof n == "number") i += n;
  else if (typeof n == "object") if (Array.isArray(n)) {
    var o = n.length;
    for (a = 0; a < o; a++) n[a] && (r = xp(n[a])) && (i && (i += " "), i += r);
  } else for (r in n) n[r] && (i && (i += " "), i += r);
  return i;
}
function wp() {
  for (var n, a, r = 0, i = "", o = arguments.length; r < o; r++) (n = arguments[r]) && (a = xp(n)) && (i && (i += " "), i += a);
  return i;
}
const Dv = (n, a) => {
  const r = new Array(n.length + a.length);
  for (let i = 0; i < n.length; i++)
    r[i] = n[i];
  for (let i = 0; i < a.length; i++)
    r[n.length + i] = a[i];
  return r;
}, Hv = (n, a) => ({
  classGroupId: n,
  validator: a
}), _p = (n = /* @__PURE__ */ new Map(), a = null, r) => ({
  nextPart: n,
  validators: a,
  classGroupId: r
}), Zi = "-", fm = [], Bv = "arbitrary..", Uv = (n) => {
  const a = Lv(n), {
    conflictingClassGroups: r,
    conflictingClassGroupModifiers: i
  } = n;
  return {
    getClassGroupId: (f) => {
      if (f.startsWith("[") && f.endsWith("]"))
        return qv(f);
      const d = f.split(Zi), p = d[0] === "" && d.length > 1 ? 1 : 0;
      return kp(d, p, a);
    },
    getConflictingClassGroupIds: (f, d) => {
      if (d) {
        const p = i[f], g = r[f];
        return p ? g ? Dv(g, p) : p : g || fm;
      }
      return r[f] || fm;
    }
  };
}, kp = (n, a, r) => {
  if (n.length - a === 0)
    return r.classGroupId;
  const o = n[a], c = r.nextPart.get(o);
  if (c) {
    const g = kp(n, a + 1, c);
    if (g) return g;
  }
  const f = r.validators;
  if (f === null)
    return;
  const d = a === 0 ? n.join(Zi) : n.slice(a).join(Zi), p = f.length;
  for (let g = 0; g < p; g++) {
    const y = f[g];
    if (y.validator(d))
      return y.classGroupId;
  }
}, qv = (n) => n.slice(1, -1).indexOf(":") === -1 ? void 0 : (() => {
  const a = n.slice(1, -1), r = a.indexOf(":"), i = a.slice(0, r);
  return i ? Bv + i : void 0;
})(), Lv = (n) => {
  const {
    theme: a,
    classGroups: r
  } = n;
  return Gv(r, a);
}, Gv = (n, a) => {
  const r = _p();
  for (const i in n) {
    const o = n[i];
    Hc(o, r, i, a);
  }
  return r;
}, Hc = (n, a, r, i) => {
  const o = n.length;
  for (let c = 0; c < o; c++) {
    const f = n[c];
    Yv(f, a, r, i);
  }
}, Yv = (n, a, r, i) => {
  if (typeof n == "string") {
    Vv(n, a, r);
    return;
  }
  if (typeof n == "function") {
    Qv(n, a, r, i);
    return;
  }
  Kv(n, a, r, i);
}, Vv = (n, a, r) => {
  const i = n === "" ? a : Sp(a, n);
  i.classGroupId = r;
}, Qv = (n, a, r, i) => {
  if (Xv(n)) {
    Hc(n(i), a, r, i);
    return;
  }
  a.validators === null && (a.validators = []), a.validators.push(Hv(r, n));
}, Kv = (n, a, r, i) => {
  const o = Object.entries(n), c = o.length;
  for (let f = 0; f < c; f++) {
    const [d, p] = o[f];
    Hc(p, Sp(a, d), r, i);
  }
}, Sp = (n, a) => {
  let r = n;
  const i = a.split(Zi), o = i.length;
  for (let c = 0; c < o; c++) {
    const f = i[c];
    let d = r.nextPart.get(f);
    d || (d = _p(), r.nextPart.set(f, d)), r = d;
  }
  return r;
}, Xv = (n) => "isThemeGetter" in n && n.isThemeGetter === !0, Zv = (n) => {
  if (n < 1)
    return {
      get: () => {
      },
      set: () => {
      }
    };
  let a = 0, r = /* @__PURE__ */ Object.create(null), i = /* @__PURE__ */ Object.create(null);
  const o = (c, f) => {
    r[c] = f, a++, a > n && (a = 0, i = r, r = /* @__PURE__ */ Object.create(null));
  };
  return {
    get(c) {
      let f = r[c];
      if (f !== void 0)
        return f;
      if ((f = i[c]) !== void 0)
        return o(c, f), f;
    },
    set(c, f) {
      c in r ? r[c] = f : o(c, f);
    }
  };
}, pc = "!", mm = ":", Jv = [], pm = (n, a, r, i, o) => ({
  modifiers: n,
  hasImportantModifier: a,
  baseClassName: r,
  maybePostfixModifierPosition: i,
  isExternal: o
}), Wv = (n) => {
  const {
    prefix: a,
    experimentalParseClassName: r
  } = n;
  let i = (o) => {
    const c = [];
    let f = 0, d = 0, p = 0, g;
    const y = o.length;
    for (let N = 0; N < y; N++) {
      const C = o[N];
      if (f === 0 && d === 0) {
        if (C === mm) {
          c.push(o.slice(p, N)), p = N + 1;
          continue;
        }
        if (C === "/") {
          g = N;
          continue;
        }
      }
      C === "[" ? f++ : C === "]" ? f-- : C === "(" ? d++ : C === ")" && d--;
    }
    const v = c.length === 0 ? o : o.slice(p);
    let h = v, S = !1;
    v.endsWith(pc) ? (h = v.slice(0, -1), S = !0) : (
      /**
       * In Tailwind CSS v3 the important modifier was at the start of the base class name. This is still supported for legacy reasons.
       * @see https://github.com/dcastil/tailwind-merge/issues/513#issuecomment-2614029864
       */
      v.startsWith(pc) && (h = v.slice(1), S = !0)
    );
    const M = g && g > p ? g - p : void 0;
    return pm(c, S, h, M);
  };
  if (a) {
    const o = a + mm, c = i;
    i = (f) => f.startsWith(o) ? c(f.slice(o.length)) : pm(Jv, !1, f, void 0, !0);
  }
  if (r) {
    const o = i;
    i = (c) => r({
      className: c,
      parseClassName: o
    });
  }
  return i;
}, $v = (n) => {
  const a = /* @__PURE__ */ new Map();
  return n.orderSensitiveModifiers.forEach((r, i) => {
    a.set(r, 1e6 + i);
  }), (r) => {
    const i = [];
    let o = [];
    for (let c = 0; c < r.length; c++) {
      const f = r[c], d = f[0] === "[", p = a.has(f);
      d || p ? (o.length > 0 && (o.sort(), i.push(...o), o = []), i.push(f)) : o.push(f);
    }
    return o.length > 0 && (o.sort(), i.push(...o)), i;
  };
}, Fv = (n) => ({
  cache: Zv(n.cacheSize),
  parseClassName: Wv(n),
  sortModifiers: $v(n),
  postfixLookupClassGroupIds: Iv(n),
  ...Uv(n)
}), Iv = (n) => {
  const a = /* @__PURE__ */ Object.create(null), r = n.postfixLookupClassGroups;
  if (r)
    for (let i = 0; i < r.length; i++)
      a[r[i]] = !0;
  return a;
}, Pv = /\s+/, t1 = (n, a) => {
  const {
    parseClassName: r,
    getClassGroupId: i,
    getConflictingClassGroupIds: o,
    sortModifiers: c,
    postfixLookupClassGroupIds: f
  } = a, d = [], p = n.trim().split(Pv);
  let g = "";
  for (let y = p.length - 1; y >= 0; y -= 1) {
    const v = p[y], {
      isExternal: h,
      modifiers: S,
      hasImportantModifier: M,
      baseClassName: N,
      maybePostfixModifierPosition: C
    } = r(v);
    if (h) {
      g = v + (g.length > 0 ? " " + g : g);
      continue;
    }
    let G = !!C, E;
    if (G) {
      const _ = N.substring(0, C);
      E = i(_);
      const b = E && f[E] ? i(N) : void 0;
      b && b !== E && (E = b, G = !1);
    } else
      E = i(N);
    if (!E) {
      if (!G) {
        g = v + (g.length > 0 ? " " + g : g);
        continue;
      }
      if (E = i(N), !E) {
        g = v + (g.length > 0 ? " " + g : g);
        continue;
      }
      G = !1;
    }
    const D = S.length === 0 ? "" : S.length === 1 ? S[0] : c(S).join(":"), X = M ? D + pc : D, Z = X + E;
    if (d.indexOf(Z) > -1)
      continue;
    d.push(Z);
    const F = o(E, G);
    for (let _ = 0; _ < F.length; ++_) {
      const b = F[_];
      d.push(X + b);
    }
    g = v + (g.length > 0 ? " " + g : g);
  }
  return g;
}, e1 = (...n) => {
  let a = 0, r, i, o = "";
  for (; a < n.length; )
    (r = n[a++]) && (i = Ep(r)) && (o && (o += " "), o += i);
  return o;
}, Ep = (n) => {
  if (typeof n == "string")
    return n;
  let a, r = "";
  for (let i = 0; i < n.length; i++)
    n[i] && (a = Ep(n[i])) && (r && (r += " "), r += a);
  return r;
}, n1 = (n, ...a) => {
  let r, i, o, c;
  const f = (p) => {
    const g = a.reduce((y, v) => v(y), n());
    return r = Fv(g), i = r.cache.get, o = r.cache.set, c = d, d(p);
  }, d = (p) => {
    const g = i(p);
    if (g)
      return g;
    const y = t1(p, r);
    return o(p, y), y;
  };
  return c = f, (...p) => c(e1(...p));
}, a1 = [], oe = (n) => {
  const a = (r) => r[n] || a1;
  return a.isThemeGetter = !0, a.themeKey = n, a;
}, zp = /^\[(?:(\w[\w-]*):)?(.+)\]$/i, Np = /^\((?:(\w[\w-]*):)?(.+)\)$/i, l1 = /^\d+(?:\.\d+)?\/\d+(?:\.\d+)?$/, r1 = /^(\d+(\.\d+)?)?(xs|sm|md|lg|xl)$/, i1 = /\d+(%|px|r?em|[sdl]?v([hwib]|min|max)|pt|pc|in|cm|mm|cap|ch|ex|r?lh|cq(w|h|i|b|min|max))|\b(calc|min|max|clamp)\(.+\)|^0$/, o1 = /^(rgba?|hsla?|hwb|(ok)?(lab|lch)|color-mix|color|light-dark)\(.+\)$/, s1 = /^(inset_)?-?((\d+)?\.?(\d+)[a-z]+|0)_-?((\d+)?\.?(\d+)[a-z]+|0)/, c1 = /^(url|image|image-set|cross-fade|element|(repeating-)?(linear|radial|conic)-gradient)\(.+\)$/, la = (n) => l1.test(n), kt = (n) => !!n && !Number.isNaN(Number(n)), gn = (n) => !!n && Number.isInteger(Number(n)), Zs = (n) => n.endsWith("%") && kt(n.slice(0, -1)), On = (n) => r1.test(n), Tp = () => !0, u1 = (n) => (
  // `colorFunctionRegex` check is necessary because color functions can have percentages in them which which would be incorrectly classified as lengths.
  // For example, `hsl(0 0% 0%)` would be classified as a length without this check.
  // I could also use lookbehind assertion in `lengthUnitRegex` but that isn't supported widely enough.
  i1.test(n) && !o1.test(n)
), Bc = () => !1, d1 = (n) => s1.test(n), f1 = (n) => c1.test(n), m1 = (n) => !ot(n) && !st(n), p1 = (n) => n.startsWith("@container") && (n[10] === "/" && n[11] !== void 0 || n[11] === "s" && n[16] !== void 0 && n.startsWith("-size/", 10) || n[11] === "n" && n[18] !== void 0 && n.startsWith("-normal/", 10)), h1 = (n) => da(n, Ap, Bc), ot = (n) => zp.test(n), ja = (n) => da(n, jp, u1), hm = (n) => da(n, k1, kt), g1 = (n) => da(n, Rp, Tp), b1 = (n) => da(n, Op, Bc), gm = (n) => da(n, Cp, Bc), v1 = (n) => da(n, Mp, f1), _i = (n) => da(n, Dp, d1), st = (n) => Np.test(n), nr = (n) => Ha(n, jp), y1 = (n) => Ha(n, Op), bm = (n) => Ha(n, Cp), x1 = (n) => Ha(n, Ap), w1 = (n) => Ha(n, Mp), ki = (n) => Ha(n, Dp, !0), _1 = (n) => Ha(n, Rp, !0), da = (n, a, r) => {
  const i = zp.exec(n);
  return i ? i[1] ? a(i[1]) : r(i[2]) : !1;
}, Ha = (n, a, r = !1) => {
  const i = Np.exec(n);
  return i ? i[1] ? a(i[1]) : r : !1;
}, Cp = (n) => n === "position" || n === "percentage", Mp = (n) => n === "image" || n === "url", Ap = (n) => n === "length" || n === "size" || n === "bg-size", jp = (n) => n === "length", k1 = (n) => n === "number", Op = (n) => n === "family-name", Rp = (n) => n === "number" || n === "weight", Dp = (n) => n === "shadow", S1 = () => {
  const n = oe("color"), a = oe("font"), r = oe("text"), i = oe("font-weight"), o = oe("tracking"), c = oe("leading"), f = oe("breakpoint"), d = oe("container"), p = oe("spacing"), g = oe("radius"), y = oe("shadow"), v = oe("inset-shadow"), h = oe("text-shadow"), S = oe("drop-shadow"), M = oe("blur"), N = oe("perspective"), C = oe("aspect"), G = oe("ease"), E = oe("animate"), D = () => ["auto", "avoid", "all", "avoid-page", "page", "left", "right", "column"], X = () => [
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
  ], Z = () => [...X(), st, ot], F = () => ["auto", "hidden", "clip", "visible", "scroll"], _ = () => ["auto", "contain", "none"], b = () => [st, ot, p], x = () => [la, "full", "auto", ...b()], z = () => [gn, "none", "subgrid", st, ot], k = () => ["auto", {
    span: ["full", gn, st, ot]
  }, gn, st, ot], T = () => [gn, "auto", st, ot], q = () => ["auto", "min", "max", "fr", st, ot], $ = () => ["start", "end", "center", "between", "around", "evenly", "stretch", "baseline", "center-safe", "end-safe"], R = () => ["start", "end", "center", "stretch", "center-safe", "end-safe"], A = () => ["auto", ...b()], B = () => [la, "auto", "full", "dvw", "dvh", "lvw", "lvh", "svw", "svh", "min", "max", "fit", ...b()], J = () => [d, la, "screen", "full", "dvw", "lvw", "svw", "min", "max", "fit", ...b()], L = () => [la, "screen", "full", "lh", "dvh", "lvh", "svh", "min", "max", "fit", ...b()], V = () => [n, st, ot], j = () => [...X(), bm, gm, {
    position: [st, ot]
  }], W = () => ["no-repeat", {
    repeat: ["", "x", "y", "space", "round"]
  }], at = () => ["auto", "cover", "contain", x1, h1, {
    size: [st, ot]
  }], lt = () => [Zs, nr, ja], ut = () => [
    // Deprecated since Tailwind CSS v4.0.0
    "",
    "none",
    "full",
    g,
    st,
    ot
  ], ft = () => ["", kt, nr, ja], St = () => ["solid", "dashed", "dotted", "double"], $t = () => ["normal", "multiply", "screen", "overlay", "darken", "lighten", "color-dodge", "color-burn", "hard-light", "soft-light", "difference", "exclusion", "hue", "saturation", "color", "luminosity"], gt = () => [kt, Zs, bm, gm], on = () => [
    // Deprecated since Tailwind CSS v4.0.0
    "",
    "none",
    M,
    st,
    ot
  ], sn = () => ["none", kt, st, ot], be = () => ["none", kt, st, ot], Me = () => [kt, st, ot], cn = () => [la, "full", ...b()];
  return {
    cacheSize: 500,
    theme: {
      animate: ["spin", "ping", "pulse", "bounce"],
      aspect: ["video"],
      blur: [On],
      breakpoint: [On],
      color: [Tp],
      container: [On],
      "drop-shadow": [On],
      ease: ["in", "out", "in-out"],
      font: [m1],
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
        aspect: ["auto", "square", la, ot, st, C]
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
      "container-named": [p1],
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
        object: Z()
      }],
      /**
       * Overflow
       * @see https://tailwindcss.com/docs/overflow
       */
      overflow: [{
        overflow: F()
      }],
      /**
       * Overflow X
       * @see https://tailwindcss.com/docs/overflow
       */
      "overflow-x": [{
        "overflow-x": F()
      }],
      /**
       * Overflow Y
       * @see https://tailwindcss.com/docs/overflow
       */
      "overflow-y": [{
        "overflow-y": F()
      }],
      /**
       * Overscroll Behavior
       * @see https://tailwindcss.com/docs/overscroll-behavior
       */
      overscroll: [{
        overscroll: _()
      }],
      /**
       * Overscroll Behavior X
       * @see https://tailwindcss.com/docs/overscroll-behavior
       */
      "overscroll-x": [{
        "overscroll-x": _()
      }],
      /**
       * Overscroll Behavior Y
       * @see https://tailwindcss.com/docs/overscroll-behavior
       */
      "overscroll-y": [{
        "overscroll-y": _()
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
        basis: [la, "full", "auto", d, ...b()]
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
        "grid-cols": z()
      }],
      /**
       * Grid Column Start / End
       * @see https://tailwindcss.com/docs/grid-column
       */
      "col-start-end": [{
        col: k()
      }],
      /**
       * Grid Column Start
       * @see https://tailwindcss.com/docs/grid-column
       */
      "col-start": [{
        "col-start": T()
      }],
      /**
       * Grid Column End
       * @see https://tailwindcss.com/docs/grid-column
       */
      "col-end": [{
        "col-end": T()
      }],
      /**
       * Grid Template Rows
       * @see https://tailwindcss.com/docs/grid-template-rows
       */
      "grid-rows": [{
        "grid-rows": z()
      }],
      /**
       * Grid Row Start / End
       * @see https://tailwindcss.com/docs/grid-row
       */
      "row-start-end": [{
        row: k()
      }],
      /**
       * Grid Row Start
       * @see https://tailwindcss.com/docs/grid-row
       */
      "row-start": [{
        "row-start": T()
      }],
      /**
       * Grid Row End
       * @see https://tailwindcss.com/docs/grid-row
       */
      "row-end": [{
        "row-end": T()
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
        gap: b()
      }],
      /**
       * Gap X
       * @see https://tailwindcss.com/docs/gap
       */
      "gap-x": [{
        "gap-x": b()
      }],
      /**
       * Gap Y
       * @see https://tailwindcss.com/docs/gap
       */
      "gap-y": [{
        "gap-y": b()
      }],
      /**
       * Justify Content
       * @see https://tailwindcss.com/docs/justify-content
       */
      "justify-content": [{
        justify: [...$(), "normal"]
      }],
      /**
       * Justify Items
       * @see https://tailwindcss.com/docs/justify-items
       */
      "justify-items": [{
        "justify-items": [...R(), "normal"]
      }],
      /**
       * Justify Self
       * @see https://tailwindcss.com/docs/justify-self
       */
      "justify-self": [{
        "justify-self": ["auto", ...R()]
      }],
      /**
       * Align Content
       * @see https://tailwindcss.com/docs/align-content
       */
      "align-content": [{
        content: ["normal", ...$()]
      }],
      /**
       * Align Items
       * @see https://tailwindcss.com/docs/align-items
       */
      "align-items": [{
        items: [...R(), {
          baseline: ["", "last"]
        }]
      }],
      /**
       * Align Self
       * @see https://tailwindcss.com/docs/align-self
       */
      "align-self": [{
        self: ["auto", ...R(), {
          baseline: ["", "last"]
        }]
      }],
      /**
       * Place Content
       * @see https://tailwindcss.com/docs/place-content
       */
      "place-content": [{
        "place-content": $()
      }],
      /**
       * Place Items
       * @see https://tailwindcss.com/docs/place-items
       */
      "place-items": [{
        "place-items": [...R(), "baseline"]
      }],
      /**
       * Place Self
       * @see https://tailwindcss.com/docs/place-self
       */
      "place-self": [{
        "place-self": ["auto", ...R()]
      }],
      // Spacing
      /**
       * Padding
       * @see https://tailwindcss.com/docs/padding
       */
      p: [{
        p: b()
      }],
      /**
       * Padding Inline
       * @see https://tailwindcss.com/docs/padding
       */
      px: [{
        px: b()
      }],
      /**
       * Padding Block
       * @see https://tailwindcss.com/docs/padding
       */
      py: [{
        py: b()
      }],
      /**
       * Padding Inline Start
       * @see https://tailwindcss.com/docs/padding
       */
      ps: [{
        ps: b()
      }],
      /**
       * Padding Inline End
       * @see https://tailwindcss.com/docs/padding
       */
      pe: [{
        pe: b()
      }],
      /**
       * Padding Block Start
       * @see https://tailwindcss.com/docs/padding
       */
      pbs: [{
        pbs: b()
      }],
      /**
       * Padding Block End
       * @see https://tailwindcss.com/docs/padding
       */
      pbe: [{
        pbe: b()
      }],
      /**
       * Padding Top
       * @see https://tailwindcss.com/docs/padding
       */
      pt: [{
        pt: b()
      }],
      /**
       * Padding Right
       * @see https://tailwindcss.com/docs/padding
       */
      pr: [{
        pr: b()
      }],
      /**
       * Padding Bottom
       * @see https://tailwindcss.com/docs/padding
       */
      pb: [{
        pb: b()
      }],
      /**
       * Padding Left
       * @see https://tailwindcss.com/docs/padding
       */
      pl: [{
        pl: b()
      }],
      /**
       * Margin
       * @see https://tailwindcss.com/docs/margin
       */
      m: [{
        m: A()
      }],
      /**
       * Margin Inline
       * @see https://tailwindcss.com/docs/margin
       */
      mx: [{
        mx: A()
      }],
      /**
       * Margin Block
       * @see https://tailwindcss.com/docs/margin
       */
      my: [{
        my: A()
      }],
      /**
       * Margin Inline Start
       * @see https://tailwindcss.com/docs/margin
       */
      ms: [{
        ms: A()
      }],
      /**
       * Margin Inline End
       * @see https://tailwindcss.com/docs/margin
       */
      me: [{
        me: A()
      }],
      /**
       * Margin Block Start
       * @see https://tailwindcss.com/docs/margin
       */
      mbs: [{
        mbs: A()
      }],
      /**
       * Margin Block End
       * @see https://tailwindcss.com/docs/margin
       */
      mbe: [{
        mbe: A()
      }],
      /**
       * Margin Top
       * @see https://tailwindcss.com/docs/margin
       */
      mt: [{
        mt: A()
      }],
      /**
       * Margin Right
       * @see https://tailwindcss.com/docs/margin
       */
      mr: [{
        mr: A()
      }],
      /**
       * Margin Bottom
       * @see https://tailwindcss.com/docs/margin
       */
      mb: [{
        mb: A()
      }],
      /**
       * Margin Left
       * @see https://tailwindcss.com/docs/margin
       */
      ml: [{
        ml: A()
      }],
      /**
       * Space Between X
       * @see https://tailwindcss.com/docs/margin#adding-space-between-children
       */
      "space-x": [{
        "space-x": b()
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
        "space-y": b()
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
        size: B()
      }],
      /**
       * Inline Size
       * @see https://tailwindcss.com/docs/inline-size
       */
      "inline-size": [{
        inline: ["auto", ...J()]
      }],
      /**
       * Min-Inline Size
       * @see https://tailwindcss.com/docs/min-inline-size
       */
      "min-inline-size": [{
        "min-inline": ["auto", ...J()]
      }],
      /**
       * Max-Inline Size
       * @see https://tailwindcss.com/docs/max-inline-size
       */
      "max-inline-size": [{
        "max-inline": ["none", ...J()]
      }],
      /**
       * Block Size
       * @see https://tailwindcss.com/docs/block-size
       */
      "block-size": [{
        block: ["auto", ...L()]
      }],
      /**
       * Min-Block Size
       * @see https://tailwindcss.com/docs/min-block-size
       */
      "min-block-size": [{
        "min-block": ["auto", ...L()]
      }],
      /**
       * Max-Block Size
       * @see https://tailwindcss.com/docs/max-block-size
       */
      "max-block-size": [{
        "max-block": ["none", ...L()]
      }],
      /**
       * Width
       * @see https://tailwindcss.com/docs/width
       */
      w: [{
        w: [d, "screen", ...B()]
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
          ...B()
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
          ...B()
        ]
      }],
      /**
       * Height
       * @see https://tailwindcss.com/docs/height
       */
      h: [{
        h: ["screen", "lh", ...B()]
      }],
      /**
       * Min-Height
       * @see https://tailwindcss.com/docs/min-height
       */
      "min-h": [{
        "min-h": ["screen", "lh", "none", ...B()]
      }],
      /**
       * Max-Height
       * @see https://tailwindcss.com/docs/max-height
       */
      "max-h": [{
        "max-h": ["screen", "lh", "none", ...B()]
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
        font: [i, _1, g1]
      }],
      /**
       * Font Stretch
       * @see https://tailwindcss.com/docs/font-stretch
       */
      "font-stretch": [{
        "font-stretch": ["ultra-condensed", "extra-condensed", "condensed", "semi-condensed", "normal", "semi-expanded", "expanded", "extra-expanded", "ultra-expanded", Zs, ot]
      }],
      /**
       * Font Family
       * @see https://tailwindcss.com/docs/font-family
       */
      "font-family": [{
        font: [y1, b1, a]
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
          c,
          ...b()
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
        placeholder: V()
      }],
      /**
       * Text Color
       * @see https://tailwindcss.com/docs/text-color
       */
      "text-color": [{
        text: V()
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
        decoration: V()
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
        indent: b()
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
        bg: j()
      }],
      /**
       * Background Repeat
       * @see https://tailwindcss.com/docs/background-repeat
       */
      "bg-repeat": [{
        bg: W()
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
        }, w1, v1]
      }],
      /**
       * Background Color
       * @see https://tailwindcss.com/docs/background-color
       */
      "bg-color": [{
        bg: V()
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
        from: V()
      }],
      /**
       * Gradient Color Stops Via
       * @see https://tailwindcss.com/docs/gradient-color-stops
       */
      "gradient-via": [{
        via: V()
      }],
      /**
       * Gradient Color Stops To
       * @see https://tailwindcss.com/docs/gradient-color-stops
       */
      "gradient-to": [{
        to: V()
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
        border: V()
      }],
      /**
       * Border Color Inline
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-x": [{
        "border-x": V()
      }],
      /**
       * Border Color Block
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-y": [{
        "border-y": V()
      }],
      /**
       * Border Color Inline Start
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-s": [{
        "border-s": V()
      }],
      /**
       * Border Color Inline End
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-e": [{
        "border-e": V()
      }],
      /**
       * Border Color Block Start
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-bs": [{
        "border-bs": V()
      }],
      /**
       * Border Color Block End
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-be": [{
        "border-be": V()
      }],
      /**
       * Border Color Top
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-t": [{
        "border-t": V()
      }],
      /**
       * Border Color Right
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-r": [{
        "border-r": V()
      }],
      /**
       * Border Color Bottom
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-b": [{
        "border-b": V()
      }],
      /**
       * Border Color Left
       * @see https://tailwindcss.com/docs/border-color
       */
      "border-color-l": [{
        "border-l": V()
      }],
      /**
       * Divide Color
       * @see https://tailwindcss.com/docs/divide-color
       */
      "divide-color": [{
        divide: V()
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
        outline: V()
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
          y,
          ki,
          _i
        ]
      }],
      /**
       * Box Shadow Color
       * @see https://tailwindcss.com/docs/box-shadow#setting-the-shadow-color
       */
      "shadow-color": [{
        shadow: V()
      }],
      /**
       * Inset Box Shadow
       * @see https://tailwindcss.com/docs/box-shadow#adding-an-inset-shadow
       */
      "inset-shadow": [{
        "inset-shadow": ["none", v, ki, _i]
      }],
      /**
       * Inset Box Shadow Color
       * @see https://tailwindcss.com/docs/box-shadow#setting-the-inset-shadow-color
       */
      "inset-shadow-color": [{
        "inset-shadow": V()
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
        ring: V()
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
        "ring-offset": V()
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
        "inset-ring": V()
      }],
      /**
       * Text Shadow
       * @see https://tailwindcss.com/docs/text-shadow
       */
      "text-shadow": [{
        "text-shadow": ["none", h, ki, _i]
      }],
      /**
       * Text Shadow Color
       * @see https://tailwindcss.com/docs/text-shadow#setting-the-shadow-color
       */
      "text-shadow-color": [{
        "text-shadow": V()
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
        "mask-linear-from": V()
      }],
      "mask-image-linear-to-color": [{
        "mask-linear-to": V()
      }],
      "mask-image-t-from-pos": [{
        "mask-t-from": gt()
      }],
      "mask-image-t-to-pos": [{
        "mask-t-to": gt()
      }],
      "mask-image-t-from-color": [{
        "mask-t-from": V()
      }],
      "mask-image-t-to-color": [{
        "mask-t-to": V()
      }],
      "mask-image-r-from-pos": [{
        "mask-r-from": gt()
      }],
      "mask-image-r-to-pos": [{
        "mask-r-to": gt()
      }],
      "mask-image-r-from-color": [{
        "mask-r-from": V()
      }],
      "mask-image-r-to-color": [{
        "mask-r-to": V()
      }],
      "mask-image-b-from-pos": [{
        "mask-b-from": gt()
      }],
      "mask-image-b-to-pos": [{
        "mask-b-to": gt()
      }],
      "mask-image-b-from-color": [{
        "mask-b-from": V()
      }],
      "mask-image-b-to-color": [{
        "mask-b-to": V()
      }],
      "mask-image-l-from-pos": [{
        "mask-l-from": gt()
      }],
      "mask-image-l-to-pos": [{
        "mask-l-to": gt()
      }],
      "mask-image-l-from-color": [{
        "mask-l-from": V()
      }],
      "mask-image-l-to-color": [{
        "mask-l-to": V()
      }],
      "mask-image-x-from-pos": [{
        "mask-x-from": gt()
      }],
      "mask-image-x-to-pos": [{
        "mask-x-to": gt()
      }],
      "mask-image-x-from-color": [{
        "mask-x-from": V()
      }],
      "mask-image-x-to-color": [{
        "mask-x-to": V()
      }],
      "mask-image-y-from-pos": [{
        "mask-y-from": gt()
      }],
      "mask-image-y-to-pos": [{
        "mask-y-to": gt()
      }],
      "mask-image-y-from-color": [{
        "mask-y-from": V()
      }],
      "mask-image-y-to-color": [{
        "mask-y-to": V()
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
        "mask-radial-from": V()
      }],
      "mask-image-radial-to-color": [{
        "mask-radial-to": V()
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
        "mask-radial-at": X()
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
        "mask-conic-from": V()
      }],
      "mask-image-conic-to-color": [{
        "mask-conic-to": V()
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
        mask: j()
      }],
      /**
       * Mask Repeat
       * @see https://tailwindcss.com/docs/mask-repeat
       */
      "mask-repeat": [{
        mask: W()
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
        blur: on()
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
          ki,
          _i
        ]
      }],
      /**
       * Drop Shadow Color
       * @see https://tailwindcss.com/docs/filter-drop-shadow#setting-the-shadow-color
       */
      "drop-shadow-color": [{
        "drop-shadow": V()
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
        "backdrop-blur": on()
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
        "border-spacing": b()
      }],
      /**
       * Border Spacing X
       * @see https://tailwindcss.com/docs/border-spacing
       */
      "border-spacing-x": [{
        "border-spacing-x": b()
      }],
      /**
       * Border Spacing Y
       * @see https://tailwindcss.com/docs/border-spacing
       */
      "border-spacing-y": [{
        "border-spacing-y": b()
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
        ease: ["linear", "initial", G, st, ot]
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
        animate: ["none", E, st, ot]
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
        perspective: [N, st, ot]
      }],
      /**
       * Perspective Origin
       * @see https://tailwindcss.com/docs/perspective-origin
       */
      "perspective-origin": [{
        "perspective-origin": Z()
      }],
      /**
       * Rotate
       * @see https://tailwindcss.com/docs/rotate
       */
      rotate: [{
        rotate: sn()
      }],
      /**
       * Rotate X
       * @see https://tailwindcss.com/docs/rotate
       */
      "rotate-x": [{
        "rotate-x": sn()
      }],
      /**
       * Rotate Y
       * @see https://tailwindcss.com/docs/rotate
       */
      "rotate-y": [{
        "rotate-y": sn()
      }],
      /**
       * Rotate Z
       * @see https://tailwindcss.com/docs/rotate
       */
      "rotate-z": [{
        "rotate-z": sn()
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
        origin: Z()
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
        translate: cn()
      }],
      /**
       * Translate X
       * @see https://tailwindcss.com/docs/translate
       */
      "translate-x": [{
        "translate-x": cn()
      }],
      /**
       * Translate Y
       * @see https://tailwindcss.com/docs/translate
       */
      "translate-y": [{
        "translate-y": cn()
      }],
      /**
       * Translate Z
       * @see https://tailwindcss.com/docs/translate
       */
      "translate-z": [{
        "translate-z": cn()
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
        accent: V()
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
        caret: V()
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
        "scrollbar-thumb": V()
      }],
      /**
       * Scrollbar Track Color
       * @see https://tailwindcss.com/docs/scrollbar-color
       */
      "scrollbar-track-color": [{
        "scrollbar-track": V()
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
        "scroll-m": b()
      }],
      /**
       * Scroll Margin Inline
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-mx": [{
        "scroll-mx": b()
      }],
      /**
       * Scroll Margin Block
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-my": [{
        "scroll-my": b()
      }],
      /**
       * Scroll Margin Inline Start
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-ms": [{
        "scroll-ms": b()
      }],
      /**
       * Scroll Margin Inline End
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-me": [{
        "scroll-me": b()
      }],
      /**
       * Scroll Margin Block Start
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-mbs": [{
        "scroll-mbs": b()
      }],
      /**
       * Scroll Margin Block End
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-mbe": [{
        "scroll-mbe": b()
      }],
      /**
       * Scroll Margin Top
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-mt": [{
        "scroll-mt": b()
      }],
      /**
       * Scroll Margin Right
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-mr": [{
        "scroll-mr": b()
      }],
      /**
       * Scroll Margin Bottom
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-mb": [{
        "scroll-mb": b()
      }],
      /**
       * Scroll Margin Left
       * @see https://tailwindcss.com/docs/scroll-margin
       */
      "scroll-ml": [{
        "scroll-ml": b()
      }],
      /**
       * Scroll Padding
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-p": [{
        "scroll-p": b()
      }],
      /**
       * Scroll Padding Inline
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-px": [{
        "scroll-px": b()
      }],
      /**
       * Scroll Padding Block
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-py": [{
        "scroll-py": b()
      }],
      /**
       * Scroll Padding Inline Start
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-ps": [{
        "scroll-ps": b()
      }],
      /**
       * Scroll Padding Inline End
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-pe": [{
        "scroll-pe": b()
      }],
      /**
       * Scroll Padding Block Start
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-pbs": [{
        "scroll-pbs": b()
      }],
      /**
       * Scroll Padding Block End
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-pbe": [{
        "scroll-pbe": b()
      }],
      /**
       * Scroll Padding Top
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-pt": [{
        "scroll-pt": b()
      }],
      /**
       * Scroll Padding Right
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-pr": [{
        "scroll-pr": b()
      }],
      /**
       * Scroll Padding Bottom
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-pb": [{
        "scroll-pb": b()
      }],
      /**
       * Scroll Padding Left
       * @see https://tailwindcss.com/docs/scroll-padding
       */
      "scroll-pl": [{
        "scroll-pl": b()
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
        fill: ["none", ...V()]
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
        stroke: ["none", ...V()]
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
}, E1 = /* @__PURE__ */ n1(S1);
function Ht(...n) {
  return E1(wp(n));
}
function z1(n, a, r) {
  return n.filter((i, o) => o !== a && (i.start + i.end) / 2 < r).length;
}
function N1(n, a, r, i) {
  const o = n.map(() => 0), c = n[a];
  if (!c) return o;
  const f = n[a + 1], d = n[a - 1], p = c.end - c.start + (f ? f.start - c.end : d ? c.start - d.end : 0);
  return n.forEach((g, y) => {
    a < r && y > a && y <= r ? o[y] = -p : r < a && y >= r && y < a && (o[y] = p);
  }), o[a] = Math.min(Math.max(i, n[0].start - c.start), n[n.length - 1].end - c.end), o;
}
const vm = ["transform", "transition", "zIndex", "filter", "pointerEvents", "position"];
function T1(n, a) {
  for (let r = n.parentElement; r; r = r.parentElement) {
    const i = getComputedStyle(r)[a === "x" ? "overflowX" : "overflowY"];
    if ((i === "auto" || i === "scroll") && (a === "x" ? r.scrollWidth > r.clientWidth : r.scrollHeight > r.clientHeight)) return r;
  }
  return null;
}
function C1(n, a, r, i) {
  const o = n[a] ? T1(n[a], r) : null, c = () => o ? r === "x" ? o.scrollLeft : o.scrollTop : 0, f = (C) => (r === "x" ? C.clientX : C.clientY) + c(), d = f(i), p = c(), g = n.map((C) => {
    const G = C.getBoundingClientRect();
    return r === "x" ? { start: G.left + p, end: G.right + p } : { start: G.top + p, end: G.bottom + p };
  }), y = n.map((C) => vm.map((G) => C.style[G])), v = typeof matchMedia == "function" && matchMedia("(prefers-reduced-motion: reduce)").matches, h = r === "x" ? "translateX" : "translateY";
  let S = !1;
  const M = { to: a };
  n.forEach((C, G) => {
    if (C.style.pointerEvents = "none", G !== a) {
      v || (C.style.transition = "transform 160ms cubic-bezier(0.2, 0.8, 0.2, 1)");
      return;
    }
    getComputedStyle(C).position === "static" && (C.style.position = "relative"), C.style.zIndex = "30", C.style.filter = "drop-shadow(0 6px 10px rgba(0, 0, 0, 0.45))";
  });
  const N = (C, G) => {
    M.to = C, N1(g, a, C, G).forEach((E, D) => {
      n[D].style.transform = E ? `${h}(${E}px)` : "";
    });
  };
  return {
    from: a,
    get to() {
      return M.to;
    },
    slot: (C) => z1(g, a, f(C)),
    apply: (C, G) => {
      S || N(C, f(G) - d);
    },
    rest: () => {
      S || N(a, 0);
    },
    end: () => {
      S || (S = !0, n.forEach((C, G) => vm.forEach((E, D) => {
        C.style[E] = y[G][D];
      })));
    }
  };
}
const M1 = 5;
let Js = !1;
function A1(n, a) {
  if (n.button !== 0 || Js) return;
  const r = { clientX: n.clientX, clientY: n.clientY }, i = n.currentTarget, o = n.pointerId;
  let c = null, f, d = !1;
  const p = { cursor: document.body.style.cursor, userSelect: document.body.style.userSelect }, g = (M) => {
    if (d) return;
    d = !0, window.removeEventListener("pointermove", y), window.removeEventListener("pointerup", v), window.removeEventListener("pointercancel", h), window.removeEventListener("keydown", S, !0), window.removeEventListener("blur", h), i.removeEventListener("lostpointercapture", h);
    try {
      i.releasePointerCapture(o);
    } catch {
    }
    if (!c) return;
    Js = !1, document.body.style.cursor = p.cursor, document.body.style.userSelect = p.userSelect, c.end();
    const N = (C) => C.stopPropagation();
    window.addEventListener("click", N, { capture: !0, once: !0 }), setTimeout(() => window.removeEventListener("click", N, !0), 0), f?.(), a.onEnd(M, c);
  }, y = (M) => {
    if (!c) {
      if (Math.hypot(M.clientX - r.clientX, M.clientY - r.clientY) < M1) return;
      const N = a.items();
      c = C1(N, a.from(N), a.axis, r), Js = !0, document.body.style.cursor = "grabbing", document.body.style.userSelect = "none";
      try {
        i.setPointerCapture(o);
      } catch {
      }
      i.addEventListener("lostpointercapture", h);
      const C = a.onStart?.();
      f = typeof C == "function" ? C : void 0;
    }
    a.onMove(M, c);
  }, v = () => g(!0), h = () => g(!1), S = (M) => {
    M.key === "Escape" && (M.stopPropagation(), g(!1));
  };
  window.addEventListener("pointermove", y), window.addEventListener("pointerup", v), window.addEventListener("pointercancel", h), window.addEventListener("keydown", S, !0), window.addEventListener("blur", h);
}
const Hp = typeof navigator < "u" && /Mac/i.test(navigator.platform), Ji = {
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
for (let n = 1; n <= 12; n++) Ji[`f${n}`] = `F${n}`;
const j1 = Object.fromEntries(Object.entries(Ji).map(([n, a]) => [a, n])), O1 = {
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
function R1(n) {
  const a = /^Key([A-Z])$/.exec(n) ?? /^Digit(\d)$/.exec(n);
  return a ? a[1].toLowerCase() : j1[n];
}
const ym = /* @__PURE__ */ new Map();
function Bp(n, a = Hp) {
  const r = `${a}|${n}`, i = ym.get(r);
  if (i) return i;
  const o = { cmd: !1, ctrl: !1, shift: !1, alt: !1, code: "" };
  for (const c of n.split("+"))
    if (c === "mod")
      a ? o.cmd = !0 : (o.ctrl = !0, o.shift = !0);
    else if (c === "cmd" || c === "ctrl" || c === "shift" || c === "alt") o[c] = !0;
    else if (/^[a-z]$/.test(c))
      o.code = `Key${c.toUpperCase()}`, o.letter = c;
    else if (/^[0-9]$/.test(c)) o.code = `Digit${c}`;
    else if (Ji[c]) o.code = Ji[c];
    else throw new Error(`unknown key "${c}" in "${n}"`);
  if (!o.code) throw new Error(`no key in "${n}"`);
  return ym.set(r, o), o;
}
new Set(["cmd+q", "cmd+h", "cmd+alt+h", "cmd+m", "cmd+ctrl+f", "cmd+z", "cmd+shift+z", "cmd+x", "cmd+c", "cmd+v", "cmd+a"].map((n) => {
  const a = Bp(n, !0);
  return [a.cmd && "cmd", a.ctrl && "ctrl", a.alt && "alt", a.shift && "shift", a.code].filter(Boolean).join("+");
}));
function D1(n, a = Hp) {
  const r = Bp(n, a), i = H1(R1(r.code) ?? "");
  return a ? `${r.ctrl ? "⌃" : ""}${r.alt ? "⌥" : ""}${r.shift ? "⇧" : ""}${r.cmd ? "⌘" : ""}${i}` : [r.ctrl && "Ctrl", r.alt && "Alt", r.shift && "Shift", i].filter(Boolean).join("+");
}
const H1 = (n) => O1[n] ?? n.toUpperCase(), xm = (n) => typeof n == "boolean" ? `${n}` : n === 0 ? "0" : n, wm = wp, eo = (n, a) => (r) => {
  var i;
  if (a?.variants == null) return wm(n, r?.class, r?.className);
  const { variants: o, defaultVariants: c } = a, f = Object.keys(o).map((g) => {
    const y = r?.[g], v = c?.[g];
    if (y === null) return null;
    const h = xm(y) || xm(v);
    return o[g][h];
  }), d = r && Object.entries(r).reduce((g, y) => {
    let [v, h] = y;
    return h === void 0 || (g[v] = h), g;
  }, {}), p = a == null || (i = a.compoundVariants) === null || i === void 0 ? void 0 : i.reduce((g, y) => {
    let { class: v, className: h, ...S } = y;
    return Object.entries(S).every((M) => {
      let [N, C] = M;
      return Array.isArray(C) ? C.includes({
        ...c,
        ...d
      }[N]) : {
        ...c,
        ...d
      }[N] === C;
    }) ? [
      ...g,
      v,
      h
    ] : g;
  }, []);
  return wm(n, f, p, r?.class, r?.className);
}, B1 = eo(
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
), U1 = eo(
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
function q1({ className: n, ...a } = {}) {
  return Ht(U1(a), n);
}
const Up = "shrink-0 cursor-pointer rounded-ui bg-transparent px-[0.2rem] py-[0.1rem] text-[0.8rem] leading-none text-subtext-0 [font-family:inherit] [border:none] [transition:color_0.1s_ease,background_0.1s_ease] hover:bg-surface-1 hover:text-accent", gr = "cursor-pointer rounded-ui bg-transparent text-subtext-0 [border:0] [font-family:inherit] [transition:color_0.1s_ease,background_0.1s_ease] hover:bg-surface-1 hover:text-fg focus-visible:bg-surface-1 focus-visible:text-fg disabled:cursor-not-allowed disabled:opacity-40", L1 = eo(`${gr} shrink-0 focus-visible:[outline:2px_solid_var(--accent)] focus-visible:[outline-offset:-2px]`, {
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
function G1({ className: n, ...a } = {}) {
  return Ht(L1(a), n);
}
const br = "overflow-hidden rounded-ui bg-surface-1 py-[0.3rem] shadow-[0_8px_24px_rgba(0,0,0,0.45)]", hc = eo(
  "pane-context-menu__item block w-full cursor-pointer bg-transparent px-[0.9rem] py-[0.45rem] text-left text-[0.82rem] [border:none] [font-family:inherit] [transition:background_0.1s_ease] hover:bg-surface-0 disabled:cursor-not-allowed disabled:bg-transparent disabled:opacity-40",
  { variants: { danger: { true: "text-red", false: "text-fg" } }, defaultVariants: { danger: !1 } }
), Y1 = "my-1 h-px bg-overlay-0";
function V1({ size: n = 14, className: a }) {
  return /* @__PURE__ */ P.jsxs("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "currentColor", "aria-hidden": "true", children: [
    /* @__PURE__ */ P.jsx("circle", { cx: "3.5", cy: "8", r: "1.1" }),
    /* @__PURE__ */ P.jsx("circle", { cx: "8", cy: "8", r: "1.1" }),
    /* @__PURE__ */ P.jsx("circle", { cx: "12.5", cy: "8", r: "1.1" })
  ] });
}
function Q1({ size: n = 16, className: a }) {
  return /* @__PURE__ */ P.jsxs("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinejoin: "round", "aria-hidden": "true", children: [
    /* @__PURE__ */ P.jsx("path", { d: "M6.6 1.8h2.8l.4 1.6 1.1.6 1.5-.6 1.4 2.4-1.2 1.1v1.3l1.2 1.1-1.4 2.4-1.5-.6-1.1.6-.4 1.6H6.6l-.4-1.6-1.1-.6-1.5.6-1.4-2.4 1.2-1.1V7.3L2.2 6.2l1.4-2.4 1.5.6 1.1-.6z" }),
    /* @__PURE__ */ P.jsx("circle", { cx: "8", cy: "8", r: "2" })
  ] });
}
function K1({ size: n = 14, className: a }) {
  return /* @__PURE__ */ P.jsx("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", "aria-hidden": "true", children: /* @__PURE__ */ P.jsx("path", { d: "M3.5 3.5l9 9M12.5 3.5l-9 9" }) });
}
function qp({ size: n = 14, className: a }) {
  return /* @__PURE__ */ P.jsx("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", "aria-hidden": "true", children: /* @__PURE__ */ P.jsx("path", { d: "M8 2.5v11M2.5 8h11" }) });
}
function X1({ size: n = 14, className: a }) {
  return /* @__PURE__ */ P.jsxs("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinejoin: "round", "aria-hidden": "true", children: [
    /* @__PURE__ */ P.jsx("rect", { x: "5.5", y: "5.5", width: "8", height: "8", rx: "1.5" }),
    /* @__PURE__ */ P.jsx("path", { d: "M10.5 3.5V3A1.5 1.5 0 0 0 9 1.5H4A1.5 1.5 0 0 0 2.5 3v5A1.5 1.5 0 0 0 4 9.5h.5" })
  ] });
}
function Z1({ size: n = 14, className: a }) {
  return /* @__PURE__ */ P.jsx("svg", { className: a, width: n, height: n, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: /* @__PURE__ */ P.jsx("path", { d: "M3 8.5l3.2 3.2L13 4.5" }) });
}
const _m = {
  connected: "host-state--connected bg-accent",
  connecting: "host-state--connecting animate-host-pulse bg-yellow",
  error: "host-state--error bg-red",
  disabled: "host-state--disabled bg-subtext-0"
};
function J1({ state: n, error: a }) {
  return /* @__PURE__ */ P.jsx(
    "span",
    {
      className: Ht("host-state inline-block h-2 w-2 shrink-0 rounded-[50%]", _m[n] ?? _m.disabled),
      title: n === "error" && a ? a : n
    }
  );
}
function W1({ title: n, onClose: a, children: r, testId: i }) {
  return hr(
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
const Oi = 2e5;
function $1(n) {
  if (n.length <= Oi) return { source: n, truncated: !1 };
  const a = n.lastIndexOf(`
`, Oi);
  return { source: n.slice(0, a > 0 ? a : Oi), truncated: !0 };
}
function F1(n) {
  const a = String(n ?? "").trim().split(/\n\s*\n/), r = (i, o) => {
    if (/^\s*(```|~~~)/.test(i)) return 0;
    const c = (o === "top" ? i.split(`
`)[0] : i.split(`
`).pop()) ?? "", f = i.split(`
`)[0], d = /^\s*(#{1,6})\s/.exec(o === "top" ? f : c);
    return d ? Math.round((o === "top" ? 0.6 : 0.3) * [1.25, 1.12, 1, 1, 1, 1][d[1].length - 1] * 1e4) / 1e4 : /^\s*([-*+]|\d+[.)])\s/.test(f) ? o === "top" ? 0.3 : 0.5 : /^\s*\|/.test(f) ? 0.46 : /^\s*>/.test(f) ? 0.4 : /^\s*([-*_])(\s*\1){2,}\s*$/.test(c) ? 0.75 : 0;
  };
  return { top: r(a[0] ?? "", "top"), bottom: r(a[a.length - 1] ?? "", "bottom") };
}
//! The host this copy of the runtime serves (`bindHost`, from the screen's `screen.js`). Each screen's folder has its
//! own runtime, and each copy of the screen (each pane's header, each time a floating screen opens) its own host, but
//! the mods share one script context: `globalThis.perch` is not this folder's. `@perch/sdk` and the web modules the
//! native chat runs on (`chat/`) read it here.
let Ri = null;
const I1 = (n) => {
  Ri = n;
};
function dt() {
  const n = (typeof Ri == "function" ? Ri() : Ri) ?? globalThis.perch;
  if (!n) throw new Error("@perch/sdk: no perch host (globalThis.perch) is set");
  return n;
}
const Si = 4, ra = 8, P1 = "flex w-full cursor-pointer items-center justify-between gap-3 px-[0.9rem] py-[0.4rem] text-left text-[0.82rem] text-fg max-[700px]:min-h-11 aria-disabled:cursor-not-allowed aria-disabled:opacity-40", km = (n) => n.text ?? (typeof n.label == "string" ? n.label : n.value);
function ty({ value: n, onChange: a, options: r, className: i, ariaLabel: o, testId: c, id: f, title: d, disabled: p, placeholder: g, freeText: y, onKeyDown: v }) {
  const h = H.useId(), [S, M] = H.useState(!1), [N, C] = H.useState(-1), [G, E] = H.useState(!1), D = H.useRef(null), X = H.useRef(null), [Z, F] = H.useState({}), _ = H.useRef({ text: "", at: 0 }), b = y && G && n ? r.filter((L) => km(L).toLowerCase().includes(n.toLowerCase()) || L.value.toLowerCase().includes(n.toLowerCase())) : r, x = r.find((L) => L.value === n), z = (L) => `${h}-${L}`;
  function k(L) {
    p || (C(L), M(!0));
  }
  function T() {
    M(!1), E(!1), C(-1);
  }
  function q(L) {
    !L || L.disabled || (a(L.value), T());
  }
  function $(L, V) {
    for (let j = 1; j <= b.length; j++) {
      const W = (L + V * j + b.length * j) % b.length;
      if (!b[W].disabled) return W;
    }
    return L;
  }
  const R = () => b.findIndex((L) => !L.disabled), A = () => b.length - 1 - [...b].reverse().findIndex((L) => !L.disabled);
  Da(() => {
    if (!S || !D.current) {
      F((at) => at.left === void 0 ? at : {});
      return;
    }
    const L = D.current.getBoundingClientRect(), V = window.innerHeight - L.bottom - Si - ra, j = L.top - Si - ra, W = V < 160 && j > V;
    F({
      position: "fixed",
      left: Math.min(Math.max(ra, L.left), Math.max(ra, window.innerWidth - L.width - ra)),
      // As wide as its longest label (a session title, a path), never wider than the window.
      width: "max-content",
      minWidth: L.width,
      maxWidth: window.innerWidth - 2 * ra,
      maxHeight: Math.min(W ? j : V, 320),
      ...W ? { bottom: window.innerHeight - L.top + Si } : { top: L.bottom + Si },
      overflowY: "auto"
    });
  }, [S, b.length]), Da(() => {
    const L = X.current;
    if (!S || !L || Z.left === void 0) return;
    const V = L.getBoundingClientRect().right, j = window.innerWidth - ra;
    V > j && F((W) => ({ ...W, left: Math.max(ra, Number(W.left) - (V - j)) }));
  }, [S, Z]), bt(() => {
    if (!S) return;
    const L = (V) => {
      const j = V.target;
      (j === document || j instanceof Node && D.current && j.contains(D.current)) && T();
    };
    return window.addEventListener("resize", T), window.addEventListener("scroll", L, !0), () => {
      window.removeEventListener("resize", T), window.removeEventListener("scroll", L, !0);
    };
  }, [S]), bt(() => {
    const L = S && N >= 0 ? document.getElementById(z(N)) : null, V = X.current;
    !L || !V || (L.offsetTop < V.scrollTop ? V.scrollTop = L.offsetTop : L.offsetTop + L.offsetHeight > V.scrollTop + V.clientHeight && (V.scrollTop = L.offsetTop + L.offsetHeight - V.clientHeight));
  }, [S, N]), Yp(S, (L) => {
    L || T();
  }, D, X);
  function B(L) {
    if (L.nativeEvent.isComposing) return;
    const V = () => {
      L.preventDefault(), L.stopPropagation();
    }, { key: j } = L;
    if (S) {
      if (j === "Escape") {
        V(), T();
        return;
      } else if (j === "Tab")
        T();
      else if (j === "ArrowDown" || j === "ArrowUp") {
        V(), b.length && C(N < 0 ? j === "ArrowDown" ? R() : A() : $(N, j === "ArrowDown" ? 1 : -1));
        return;
      } else if (j === "Home" && !y) {
        V(), C(R());
        return;
      } else if (j === "End" && !y) {
        V(), C(A());
        return;
      } else if (j === "Enter" || j === " " && !y) {
        if (N >= 0 && b[N]) {
          V(), q(b[N]);
          return;
        }
        if (!y) {
          V(), T();
          return;
        }
      } else if (!y && j.length === 1 && !L.metaKey && !L.ctrlKey && !L.altKey) {
        const W = Date.now();
        _.current = { text: (W - _.current.at > 600 ? "" : _.current.text) + j.toLowerCase(), at: W };
        const at = Math.max(N, 0), lt = [...b.slice(at + (_.current.text.length === 1 ? 1 : 0)), ...b.slice(0, at + 1)].find((ut) => !ut.disabled && km(ut).toLowerCase().startsWith(_.current.text));
        lt && (V(), C(b.indexOf(lt)));
        return;
      }
    } else if (j === "ArrowDown" || j === "ArrowUp" || !y && (j === "Enter" || j === " ")) {
      V(), k(Math.max(0, b.findIndex((W) => W.value === n)));
      return;
    }
    v?.(L);
  }
  const J = {
    ref: (L) => {
      D.current = L;
    },
    id: f,
    title: d,
    disabled: p,
    "aria-label": o,
    "aria-expanded": S,
    "aria-controls": S ? h : void 0,
    "aria-activedescendant": S && N >= 0 ? z(N) : void 0,
    "data-testid": c,
    onKeyDown: B
  };
  return /* @__PURE__ */ P.jsxs(P.Fragment, { children: [
    y ? /* @__PURE__ */ P.jsx(
      "input",
      {
        ...J,
        type: "text",
        role: "combobox",
        "aria-autocomplete": "list",
        autoComplete: "off",
        placeholder: g,
        className: i,
        value: n,
        onChange: (L) => {
          a(L.target.value), E(!0), S ? C(-1) : (C(-1), M(!0));
        },
        onBlur: () => T()
      }
    ) : /* @__PURE__ */ P.jsxs(
      "button",
      {
        ...J,
        type: "button",
        role: "combobox",
        "aria-haspopup": "listbox",
        "data-value": n,
        className: Ht("inline-flex items-center justify-between gap-2 text-left [font-family:inherit] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50", i),
        onClick: () => S ? T() : k(Math.max(0, b.findIndex((L) => L.value === n))),
        children: [
          /* @__PURE__ */ P.jsx("span", { className: "min-w-0 flex-1 truncate", children: x ? x.label : g ?? "" }),
          /* @__PURE__ */ P.jsx(Lc, { open: !0, className: "shrink-0 text-subtext-0" })
        ]
      }
    ),
    S && b.length > 0 && hr(
      /* @__PURE__ */ P.jsx(
        "div",
        {
          ref: X,
          id: h,
          role: "listbox",
          "aria-label": o,
          className: Ht("z-[9999]", br),
          style: Z,
          onMouseDown: (L) => {
            L.preventDefault(), L.stopPropagation();
          },
          onClick: (L) => L.stopPropagation(),
          children: b.map((L, V) => /* @__PURE__ */ P.jsxs(
            "div",
            {
              id: z(V),
              role: "option",
              "aria-selected": L.value === n,
              "aria-disabled": L.disabled || void 0,
              "data-value": L.value,
              className: Ht(P1, V === N && !L.disabled && "bg-surface-0"),
              onMouseEnter: () => {
                L.disabled || C(V);
              },
              onClick: () => q(L),
              children: [
                /* @__PURE__ */ P.jsx("span", { className: "min-w-0 truncate", children: L.label }),
                L.value === n && /* @__PURE__ */ P.jsx("span", { "aria-hidden": "true", className: "shrink-0 text-accent", children: "✓" })
              ]
            },
            L.value
          ))
        }
      ),
      document.body
    )
  ] });
}
const Sm = 230, ey = 370;
function ny({ x: n, y: a, readOnly: r, canUndo: i, canRedo: o, hasSelection: c, onClose: f, actions: d }) {
  const p = H.useRef(null);
  bt(() => {
    const h = (M) => {
      p.current?.contains(M.target) || f();
    }, S = (M) => {
      M.key === "Escape" && (M.preventDefault(), f());
    };
    return document.addEventListener("mousedown", h), document.addEventListener("keydown", S), window.addEventListener("blur", f), window.addEventListener("resize", f), () => {
      document.removeEventListener("mousedown", h), document.removeEventListener("keydown", S), window.removeEventListener("blur", f), window.removeEventListener("resize", f);
    };
  }, [f]);
  const g = (h, S) => Sc(sh ? h : S), y = (h, S, M, N, C = !1) => /* @__PURE__ */ P.jsxs("button", { type: "button", className: Ht(ch(), "flex items-center justify-between gap-6"), "data-testid": M, disabled: C, onClick: S, children: [
    /* @__PURE__ */ P.jsx("span", { children: h }),
    /* @__PURE__ */ P.jsx("span", { className: "text-[0.72rem] text-subtext-0", children: N })
  ] }), v = d.askAgent;
  return hr(
    /* @__PURE__ */ P.jsxs(
      "div",
      {
        ref: p,
        className: br,
        "data-testid": "editor-context-menu",
        style: {
          position: "fixed",
          top: Math.max(8, Math.min(a, window.innerHeight - ey - 8)),
          left: Math.max(8, Math.min(n, window.innerWidth - Sm - 8)),
          zIndex: 9999,
          minWidth: Sm
        },
        onContextMenu: (h) => h.preventDefault(),
        children: [
          v && /* @__PURE__ */ P.jsxs(P.Fragment, { children: [
            y(c ? "Ask agent about selection…" : "Ask agent about file…", v, "editor-menu-ask-agent", ""),
            /* @__PURE__ */ P.jsx("div", { className: Bi })
          ] }),
          y("Undo", d.undo, "editor-menu-undo", g("cmd+z", "ctrl+z"), r || !i),
          y("Redo", d.redo, "editor-menu-redo", g("cmd+shift+z", "ctrl+y"), r || !o),
          /* @__PURE__ */ P.jsx("div", { className: Bi }),
          y("Cut", d.cut, "editor-menu-cut", g("cmd+x", "ctrl+x"), r || !c),
          y("Copy", d.copy, "editor-menu-copy", g("cmd+c", "ctrl+c"), !c),
          y("Paste", d.paste, "editor-menu-paste", g("cmd+v", "ctrl+v"), r),
          y("Select All", d.selectAll, "editor-menu-select-all", g("cmd+a", "ctrl+a")),
          /* @__PURE__ */ P.jsx("div", { className: Bi }),
          y("Find…", d.find, "editor-menu-find", g("cmd+f", "ctrl+f")),
          !r && y("Replace…", d.replace, "editor-menu-replace", g("cmd+alt+f", "ctrl+h")),
          y("Go to Line…", d.gotoLine, "editor-menu-goto", Sc("ctrl+g"))
        ]
      }
    ),
    document.body
  );
}
const ay = "box-border min-h-[44px] cursor-pointer rounded-ui bg-transparent px-[0.7rem] py-[0.45rem] text-subtext-0 no-underline [border:0] [font-family:inherit] [font-weight:inherit] [line-height:inherit] text-[0.85rem] hover:bg-surface-1 hover:text-fg focus-visible:[outline:2px_solid_var(--accent)] focus-visible:[outline-offset:2px] disabled:cursor-default disabled:opacity-[0.55]", ly = "m-0 mt-[0.4rem] text-[0.78rem] text-subtext-0", ry = "m-0 mb-2 text-[0.82rem] text-subtext-0", Lp = "rounded-ui bg-surface-1 text-fg [font-family:inherit]", Uc = `${Lp} px-2 py-[0.3rem] text-[0.8rem] max-[700px]:min-h-11 focus:[outline:1px_solid_var(--accent)]`, iy = `${Uc} min-w-[5.5rem] shrink-0`, qc = `${Lp} min-w-0 px-[0.55rem] py-[0.35rem] text-[0.82rem] max-[700px]:min-h-11 focus:[outline:1px_solid_var(--accent)]`, oy = `${qc} flex-1 max-[700px]:flex-[1_1_100%]`, sy = `${qc} w-20 flex-[0_0_5rem] max-[700px]:w-24 max-[700px]:flex-[1_1_6rem]`, cy = `${qc} flex-[1_1_100%]`, uy = "flex flex-wrap items-center gap-[0.4rem]", dy = "m-0 mb-2 flex list-none flex-col gap-[0.3rem] p-0", fy = "flex items-center gap-2 max-[700px]:flex-wrap rounded-ui bg-surface-1 px-2 py-[0.35rem] text-[0.82rem]", my = `settings-modal__host-row ${fy}`, py = "min-w-0 overflow-hidden font-semibold text-ellipsis whitespace-nowrap text-fg", hy = "min-w-0 flex-1 max-[700px]:basis-full overflow-hidden text-[0.78rem] text-ellipsis whitespace-nowrap text-subtext-0", Gp = "shrink-0 cursor-pointer rounded-ui px-[0.7rem] py-[0.35rem] max-[700px]:min-h-11 text-[0.82rem] font-semibold text-panel-bg [border:none] [font-family:inherit] [transition:opacity_0.12s_ease] hover:opacity-[0.85]", gy = `${Gp} bg-accent`, by = `${Gp} ml-auto bg-red`;
function Lc({ open: n, size: a = 12, className: r }) {
  return /* @__PURE__ */ P.jsx("svg", { className: r, width: a, height: a, viewBox: "0 0 12 12", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: /* @__PURE__ */ P.jsx("path", { d: n ? "M2.5 4.5 6 8l3.5-3.5" : "M4.5 2.5 8 6l-3.5 3.5" }) });
}
function vy({ label: n, items: a, testId: r, side: i = "right", up: o = !1, maxHeight: c = 320 }) {
  const [f, d] = H.useState(!1), [p, g] = H.useState(!1), y = H.useRef(null), v = H.useRef(null), h = () => [...v.current?.querySelectorAll('[role="menuitem"]') ?? []];
  bt(() => {
    f && p && (h()[0]?.focus(), g(!1));
  }, [f, p]);
  const S = () => {
    d(!0), g(!0);
  }, M = (C) => {
    (C.key === "ArrowRight" || C.key === "Enter" || C.key === " ") && (C.preventDefault(), S());
  }, N = (C) => {
    const G = h(), E = G.findIndex((D) => D === document.activeElement);
    C.key === "ArrowDown" || C.key === "ArrowUp" ? (C.preventDefault(), G[(E + (C.key === "ArrowDown" ? 1 : G.length - 1)) % G.length]?.focus()) : (C.key === "ArrowLeft" || C.key === "Escape") && (C.preventDefault(), C.stopPropagation(), d(!1), y.current?.focus());
  };
  return /* @__PURE__ */ P.jsxs("div", { className: "group/submenu relative", children: [
    /* @__PURE__ */ P.jsxs(
      "button",
      {
        ref: y,
        type: "button",
        role: "menuitem",
        "aria-haspopup": "menu",
        "aria-expanded": f,
        className: Ht(hc(), "flex items-center justify-between gap-2"),
        "data-testid": r,
        onClick: () => f ? d(!1) : S(),
        onKeyDown: M,
        children: [
          /* @__PURE__ */ P.jsx("span", { className: "truncate", children: n }),
          /* @__PURE__ */ P.jsx(Lc, { open: !1, size: 10 })
        ]
      }
    ),
    /* @__PURE__ */ P.jsx(
      "div",
      {
        ref: v,
        role: "menu",
        "aria-label": n,
        className: Ht(
          br,
          "absolute z-10 w-60 overflow-y-auto",
          i === "right" ? "left-full" : "right-full",
          o ? "bottom-0" : "top-0",
          f ? "block" : "hidden group-hover/submenu:block"
        ),
        style: { maxHeight: c },
        onKeyDown: N,
        children: a.map((C) => /* @__PURE__ */ P.jsx("button", { type: "button", role: "menuitem", className: hc(), "data-testid": C.testId, onClick: C.onSelect, children: /* @__PURE__ */ P.jsx("span", { className: "block truncate", children: C.label }) }, C.key))
      }
    )
  ] });
}
function yy(n) {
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
function xy(n) {
  const a = /* @__PURE__ */ new Map();
  for (const r of n)
    bc(r, n) && a.set(r.parentSessionId, [...a.get(r.parentSessionId) ?? [], r]);
  return a.size ? n.filter((r) => !bc(r, n)).flatMap((r) => [r, ...a.get(r.id) ?? []]) : n;
}
const Ei = 6, Em = 8;
function wy(n, a = {}) {
  const { minWidth: r = 220, align: i = "right", minSpaceAbove: o = 100 } = a, c = n.getBoundingClientRect(), f = window.innerWidth, d = window.innerHeight, p = i === "right" ? { right: Math.max(0, f - c.right) } : { left: Math.max(0, c.left) }, g = c.top - Ei - Em, y = d - c.bottom - Ei - Em;
  return g >= o ? {
    position: "fixed",
    bottom: d - c.top + Ei,
    ...p,
    minWidth: r,
    maxHeight: Math.min(g, d * 0.75),
    overflowY: "auto"
  } : {
    position: "fixed",
    top: c.bottom + Ei,
    ...p,
    minWidth: r,
    maxHeight: Math.min(y, d * 0.75),
    overflowY: "auto"
  };
}
function Yp(n, a, r, i) {
  bt(() => {
    if (!n) return;
    function o(f) {
      const d = f.target, p = r.current?.contains(d) ?? !1, g = i.current?.contains(d) ?? !1;
      !p && !g && a(!1);
    }
    function c(f) {
      f.key === "Escape" && a(!1);
    }
    return document.addEventListener("mousedown", o), document.addEventListener("keydown", c), () => {
      document.removeEventListener("mousedown", o), document.removeEventListener("keydown", c);
    };
  }, [n]);
}
function _y({ icon: n, fallback: a }) {
  const [r, i] = H.useState(!1);
  return bt(() => i(!1), [n]), !n || r ? /* @__PURE__ */ P.jsx(P.Fragment, { children: a }) : /* @__PURE__ */ P.jsx("img", { src: n, alt: "", width: 14, height: 14, className: "size-[14px] rounded-[2px] object-contain", referrerPolicy: "no-referrer", onError: () => i(!0) });
}
const ky = ["application/zip", "application/x-tar", "application/gzip"];
function Vp(n) {
  const a = n ?? "";
  if (a.startsWith("image/")) return "image";
  if (a.startsWith("video/")) return "video";
  if (a.startsWith("audio/")) return "audio";
  if (a === "application/pdf") return "pdf";
  if (ky.includes(a)) return "archive";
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
const Sy = 50 * 1024 * 1024, zm = 1.25, Ey = 0.05, zy = 16384, Ny = "inline-flex items-center justify-center", zi = Ht(gr, Ny, "min-h-8 min-w-8 px-2 text-[0.75rem] max-[700px]:min-h-11 max-[700px]:min-w-11"), Ws = Ht(gr, "inline-flex min-h-8 items-center px-2"), Ty = { pdf: "PDF document", audio: "Audio", video: "Video" };
let Cy = 0;
function My(n) {
  return n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
function Ay(n, a, r) {
  const i = a ? Math.min(8, zy / Math.max(a.width, a.height)) : 1, o = r === "in" ? n * zm : r === "out" ? n / zm : 1;
  return Math.min(i, Math.max(Math.min(Ey, i), o));
}
function jy(n, a) {
  return typeof n != "string" || !n.startsWith("/") ? null : `${n.replace(/\/+$/, "")}/${a.replace(/^\/+/, "")}`;
}
function Oy({ media: n, workspaceId: a, metadata: r, onFail: i }) {
  const o = H.useMemo(() => `media-${++Cy}`, []), [c, f] = H.useState(null), [d, p] = H.useState("fit");
  bt(() => {
    let M = !0;
    return n.open(o, { workspaceId: a, path: r.path, mediaType: r.mediaType ?? "", size: r.size }).then((N) => {
      M && f(N ?? { width: 0, height: 0 });
    }, (N) => {
      M && i(String(N?.message ?? N));
    }), () => {
      M = !1, n.release(o);
    };
  }, [o]), bt(() => {
    n.setZoom(o, d === "fit" ? null : d);
  }, [o, d]);
  const g = c !== null && c.width > 0 && c.height > 0, y = () => d !== "fit" ? d : n.fitScale(o) ?? 1, v = (M) => p(Ay(y(), c, M)), h = (M) => {
    if (!(M.metaKey || M.ctrlKey || M.altKey || !g)) {
      if (M.key === "+" || M.key === "=") v("in");
      else if (M.key === "-") v("out");
      else if (M.key === "0") v("actual");
      else return;
      M.preventDefault();
    }
  }, S = d === "fit" ? "Fit" : `${Math.round(d * 100)}%`;
  return H.createElement(
    "div",
    { className: "flex min-h-0 min-w-0 flex-1 flex-col", "data-testid": "workspace-image-viewer" },
    H.createElement(
      "div",
      { className: "flex shrink-0 flex-wrap items-center gap-1 px-3 py-1 text-[0.72rem] text-subtext-0", role: "toolbar", "aria-label": "Image view" },
      H.createElement("button", { type: "button", className: zi, "aria-label": "Zoom out", title: "Zoom out (-)", disabled: !g, onClick: () => v("out") }, "−"),
      H.createElement("button", { type: "button", className: zi, "aria-label": "Zoom in", title: "Zoom in (+)", disabled: !g, onClick: () => v("in") }, "+"),
      H.createElement("button", { type: "button", className: Ht(zi, d === "fit" && "text-fg"), "aria-pressed": d === "fit", onClick: () => p("fit") }, "Fit"),
      H.createElement("button", { type: "button", className: Ht(zi, d === 1 && "text-fg"), "aria-pressed": d === 1, title: "Actual size (0)", disabled: !g, onClick: () => v("actual") }, "100%"),
      H.createElement("span", { role: "status", className: "px-1", "data-testid": "workspace-image-info" }, g ? `${c.width} × ${c.height} · ${S}` : "")
    ),
    H.createElement("div", {
      className: "flex min-h-0 min-w-0 flex-1",
      tabIndex: 0,
      "aria-label": `${r.name} image. Plus and minus zoom, 0 shows actual size, arrow keys pan.`,
      onKeyDown: h
    }, c === null ? H.createElement("span", { className: "m-auto text-[0.8rem] text-subtext-0", role: "status" }, "Loading…") : H.createElement("div", { className: "relative min-h-0 min-w-0 flex-1", "data-perch-engine": "image", "data-perch-key": o, "data-testid": "workspace-file-image" }))
  );
}
function Ry({ workspaceId: n, metadata: a, perch: r }) {
  const [i, o] = H.useState(!1), c = r.mediaFile?.(n, a.path) ?? { root: null, extraction: null }, f = c.extraction, d = Vp(a.mediaType), p = jy(c.root, a.path), g = p === null, y = d === "archive", v = d === "image" && a.size > Sy, h = d !== void 0 && !y && !g && !v;
  let S = "Open this file in Quick Look or its default app.";
  g ? S = "Use your SSH tools to download this file. Perch will not open a remote path on this machine." : y && (S = "Extract into a new folder beside this archive. Existing files are never overwritten.");
  let M = "No preview for this file type";
  g ? M = "Remote media is not available yet" : y ? M = "Compressed archive" : v ? (M = "Image too large to preview", S = `This image is ${Math.round(a.size / 1048576)} MB. Open it in Quick Look or its default app.`) : i && (M = "Preview unavailable", d === "image" && (S = "The image may be corrupt or in a format Perch cannot decode. Open it in Quick Look or its default app."));
  const N = (G) => {
    try {
      r.media[G](p);
    } catch (E) {
      console.error(`perch-media ${G}: ${E?.message ?? E}`);
    }
  }, C = d === "pdf" || d === "audio" || d === "video";
  return H.createElement(
    "section",
    { className: "flex min-h-0 min-w-0 flex-1 flex-col", "aria-label": `Previewing ${a.path}`, "data-testid": "workspace-file-asset" },
    H.createElement(
      "header",
      { className: "flex shrink-0 flex-wrap items-center gap-2 px-3 py-2 text-[0.75rem]" },
      H.createElement("strong", { className: "min-w-0 flex-1 truncate", title: a.path }, a.path),
      y && H.createElement(
        "button",
        { type: "button", className: Ws, disabled: f?.state === "loading", onClick: () => r.command("files.extract", { workspaceId: n, path: a.path }) },
        f?.state === "loading" ? "Extracting…" : "Extract"
      ),
      !g && H.createElement("button", { type: "button", className: Ws, onClick: () => N("quickLook") }, "Quick Look"),
      !g && H.createElement("button", { type: "button", className: Ws, onClick: () => N("openDefault") }, "Open with Default App")
    ),
    f?.state === "ready" && H.createElement("p", { role: "status", className: "m-0 px-3 py-2 text-[0.75rem] text-subtext-0" }, `Extracted to ${f.destination}. Find it in the file tree.`),
    f?.state === "error" && H.createElement("p", { role: "alert", className: "m-0 px-3 py-2 text-[0.75rem] text-red" }, f.error),
    !h || i ? H.createElement(
      "div",
      { className: "grid flex-1 content-center justify-items-center gap-2 p-5 text-center text-[0.8rem] text-subtext-0" },
      H.createElement("strong", { className: "text-fg" }, M),
      H.createElement("span", null, S)
    ) : d === "image" ? H.createElement(Oy, { media: r.media, workspaceId: n, metadata: a, onFail: () => o(!0) }) : C && H.createElement(
      "div",
      { className: "grid flex-1 content-center justify-items-center gap-2 p-5 text-center text-[0.8rem] text-subtext-0", "data-testid": "workspace-file-card" },
      H.createElement("strong", { className: "text-fg" }, a.name),
      H.createElement("span", null, `${Ty[d]} · ${My(a.size)}`),
      H.createElement("span", null, "Perch does not play or render this file. Open it in Quick Look or its default app.")
    )
  );
}
function Dy(n, a = !1) {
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
  }, c = n.includes(".") && Object.hasOwn(o, i) ? o[i] : void 0;
  return c ? { kind: "language", tone: c[1], text: c[0] } : /\.(html?|vue|svelte)$/.test(r) ? { kind: "code", tone: "text-peach" } : { kind: "file", tone: "text-subtext-0" };
}
const Hy = {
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
function By({ name: n, directory: a = !1, open: r = !1 }) {
  const { kind: i, tone: o, text: c } = Dy(n, a);
  return /* @__PURE__ */ P.jsxs("svg", { className: Ht("size-[calc(14px*var(--zoom,1))] shrink-0", o), "data-file-icon": i, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.25", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: [
    i === "react" ? /* @__PURE__ */ P.jsxs(P.Fragment, { children: [
      /* @__PURE__ */ P.jsx("ellipse", { cx: "8", cy: "8", rx: "7", ry: "2.5" }),
      /* @__PURE__ */ P.jsx("ellipse", { cx: "8", cy: "8", rx: "7", ry: "2.5", transform: "rotate(60 8 8)" }),
      /* @__PURE__ */ P.jsx("ellipse", { cx: "8", cy: "8", rx: "7", ry: "2.5", transform: "rotate(120 8 8)" }),
      /* @__PURE__ */ P.jsx("circle", { cx: "8", cy: "8", r: "1" })
    ] }) : c ? /* @__PURE__ */ P.jsx("text", { x: "8", y: "11", textAnchor: "middle", fill: "currentColor", stroke: "none", fontSize: "8", fontWeight: "600", fontFamily: "var(--font-mono)", children: c }) : /* @__PURE__ */ P.jsx("path", { d: i === "folder" && r ? "M2 5V3h4l2 2h5v2M2 7h13l-2 6H2z" : Hy[i] }),
    i === "branch" && /* @__PURE__ */ P.jsxs(P.Fragment, { children: [
      /* @__PURE__ */ P.jsx("circle", { cx: "4", cy: "3", r: "1.5" }),
      /* @__PURE__ */ P.jsx("circle", { cx: "4", cy: "13", r: "1.5" }),
      /* @__PURE__ */ P.jsx("circle", { cx: "12", cy: "3", r: "1.5" })
    ] }),
    i === "image" && /* @__PURE__ */ P.jsx("circle", { cx: "10.5", cy: "5", r: "1" })
  ] });
}
const Uy = { unmodified: "", modified: "M", added: "A", deleted: "D", renamed: "R", copied: "C", typeChanged: "T", untracked: "U", ignored: "I", conflicted: "!" }, Nm = (n) => typeof n == "string" ? Uy[n] ?? "?" : "?", Tm = (n) => typeof n == "string" ? n === "unmodified" ? "unmodified" : n === "typeChanged" ? "type changed" : n : `unknown (${n.unknown})`;
function Qp(n) {
  const a = Nm(n.index), r = Nm(n.worktree), i = a === "!" || r === "!", o = i ? "!" : n.staged && n.unstaged ? `${a || "?"}/${r || "?"}` : n.staged ? a : r || a, c = `Git · Index: ${Tm(n.index)}; working tree: ${Tm(n.worktree)}${n.originalPath ? `; from ${n.originalPath}` : ""}`, f = i || o.includes("D") ? "text-red" : o === "U" || o === "A" || o === "C" ? "text-green" : o.includes("?") || o === "I" ? "text-subtext-0" : "text-yellow";
  return { label: o, title: c, tone: f };
}
function qy(n) {
  const a = /* @__PURE__ */ new Map();
  for (const r of n) {
    const i = r.path.replace(/\/+$/, "");
    if (a.set(i, { ...a.get(i), entry: r }), !Qp(r).label || r.index === "ignored" || r.worktree === "ignored") continue;
    const o = [i];
    r.originalPath && (r.index === "renamed" || r.worktree === "renamed") && o.push(r.originalPath);
    for (const c of o) {
      let f = c.lastIndexOf("/");
      for (; f > 0; ) {
        const d = c.slice(0, f), p = a.get(d);
        a.set(d, { ...p, containsChanges: !0, conflicted: p?.conflicted || r.index === "conflicted" || r.worktree === "conflicted" }), f = d.lastIndexOf("/");
      }
    }
  }
  return a;
}
function Ly({ decoration: n, directory: a = !1 }) {
  if (!n) return null;
  if (a && n.containsChanges) return /* @__PURE__ */ P.jsx("span", { className: Ht("ml-1 size-1 shrink-0 rounded-full", n.conflicted ? "bg-red" : "bg-yellow"), role: "img", "aria-label": n.conflicted ? "Contains Git conflicts" : "Contains Git changes", title: n.conflicted ? "Contains Git conflicts" : "Contains Git changes", "data-testid": "file-git-summary" });
  if (!n.entry) return null;
  const { label: r, title: i, tone: o } = Qp(n.entry);
  return r ? /* @__PURE__ */ P.jsx("span", { className: Ht("ml-1 shrink-0 text-[10px] tabular-nums [font-family:var(--font-mono)]", o), "aria-label": i, title: i, "data-testid": "file-git-marker", children: r }) : null;
}
const Gy = "mode-switch group ml-auto flex items-center gap-[0.4rem] bg-transparent p-[0.2rem] [border:none] [font-family:inherit]", Kp = "text-[0.72rem] font-semibold tracking-[0.03em] text-overlay-1 uppercase [transition:color_0.15s_ease]", Yy = `${Kp} group-aria-[checked=false]:text-accent`, Vy = `${Kp} group-aria-checked:text-accent`, Qy = "relative h-[1.3rem] w-[2.4rem] shrink-0 rounded-[999px] border border-overlay-0 bg-surface-1 [transition:background_0.15s_ease] group-aria-checked:border-accent group-aria-checked:bg-panel-bg", Ky = "absolute top-px left-px h-[1.1rem] w-[1.1rem] rounded-[50%] bg-fg [box-shadow:0_1px_2px_rgba(0,0,0,0.3)] [transition:transform_0.15s_ease,background_0.15s_ease] group-aria-checked:bg-accent group-aria-checked:[transform:translateX(1.1rem)]";
function Xy({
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
      className: Gy,
      "data-testid": r,
      role: "switch",
      "aria-checked": o,
      "aria-label": "Toggle UI / CLI mode",
      disabled: i,
      onClick: () => a(o ? "ui" : "cli"),
      children: [
        /* @__PURE__ */ P.jsx("span", { className: Ht("mode-switch__label mode-switch__label--ui", Yy), children: "UI" }),
        /* @__PURE__ */ P.jsx("span", { className: Ht("mode-switch__track", Qy), children: /* @__PURE__ */ P.jsx("span", { className: Ht("mode-switch__thumb", Ky) }) }),
        /* @__PURE__ */ P.jsx("span", { className: Ht("mode-switch__label mode-switch__label--cli", Vy), children: "CLI" })
      ]
    }
  );
}
const wl = function(n, a) {
  let o = n;
  const c = lr[a];
  let f = null, d = 0, p = null;
  const g = [], y = {}, v = function(_, b) {
    d = o * 4 + 17, f = (function(x) {
      const z = new Array(x);
      for (let k = 0; k < x; k += 1) {
        z[k] = new Array(x);
        for (let T = 0; T < x; T += 1)
          z[k][T] = null;
      }
      return z;
    })(d), h(0, 0), h(d - 7, 0), h(0, d - 7), N(), M(), G(_, b), o >= 7 && C(_), p == null && (p = X(o, c, g)), E(p, b);
  }, h = function(_, b) {
    for (let x = -1; x <= 7; x += 1)
      if (!(_ + x <= -1 || d <= _ + x))
        for (let z = -1; z <= 7; z += 1)
          b + z <= -1 || d <= b + z || (0 <= x && x <= 6 && (z == 0 || z == 6) || 0 <= z && z <= 6 && (x == 0 || x == 6) || 2 <= x && x <= 4 && 2 <= z && z <= 4 ? f[_ + x][b + z] = !0 : f[_ + x][b + z] = !1);
  }, S = function() {
    let _ = 0, b = 0;
    for (let x = 0; x < 8; x += 1) {
      v(!0, x);
      const z = oa.getLostPoint(y);
      (x == 0 || _ > z) && (_ = z, b = x);
    }
    return b;
  }, M = function() {
    for (let _ = 8; _ < d - 8; _ += 1)
      f[_][6] == null && (f[_][6] = _ % 2 == 0);
    for (let _ = 8; _ < d - 8; _ += 1)
      f[6][_] == null && (f[6][_] = _ % 2 == 0);
  }, N = function() {
    const _ = oa.getPatternPosition(o);
    for (let b = 0; b < _.length; b += 1)
      for (let x = 0; x < _.length; x += 1) {
        const z = _[b], k = _[x];
        if (f[z][k] == null)
          for (let T = -2; T <= 2; T += 1)
            for (let q = -2; q <= 2; q += 1)
              T == -2 || T == 2 || q == -2 || q == 2 || T == 0 && q == 0 ? f[z + T][k + q] = !0 : f[z + T][k + q] = !1;
      }
  }, C = function(_) {
    const b = oa.getBCHTypeNumber(o);
    for (let x = 0; x < 18; x += 1) {
      const z = !_ && (b >> x & 1) == 1;
      f[Math.floor(x / 3)][x % 3 + d - 8 - 3] = z;
    }
    for (let x = 0; x < 18; x += 1) {
      const z = !_ && (b >> x & 1) == 1;
      f[x % 3 + d - 8 - 3][Math.floor(x / 3)] = z;
    }
  }, G = function(_, b) {
    const x = c << 3 | b, z = oa.getBCHTypeInfo(x);
    for (let k = 0; k < 15; k += 1) {
      const T = !_ && (z >> k & 1) == 1;
      k < 6 ? f[k][8] = T : k < 8 ? f[k + 1][8] = T : f[d - 15 + k][8] = T;
    }
    for (let k = 0; k < 15; k += 1) {
      const T = !_ && (z >> k & 1) == 1;
      k < 8 ? f[8][d - k - 1] = T : k < 9 ? f[8][15 - k - 1 + 1] = T : f[8][15 - k - 1] = T;
    }
    f[d - 8][8] = !_;
  }, E = function(_, b) {
    let x = -1, z = d - 1, k = 7, T = 0;
    const q = oa.getMaskFunction(b);
    for (let $ = d - 1; $ > 0; $ -= 2)
      for ($ == 6 && ($ -= 1); ; ) {
        for (let R = 0; R < 2; R += 1)
          if (f[z][$ - R] == null) {
            let A = !1;
            T < _.length && (A = (_[T] >>> k & 1) == 1), q(z, $ - R) && (A = !A), f[z][$ - R] = A, k -= 1, k == -1 && (T += 1, k = 7);
          }
        if (z += x, z < 0 || d <= z) {
          z -= x, x = -x;
          break;
        }
      }
  }, D = function(_, b) {
    let x = 0, z = 0, k = 0;
    const T = new Array(b.length), q = new Array(b.length);
    for (let B = 0; B < b.length; B += 1) {
      const J = b[B].dataCount, L = b[B].totalCount - J;
      z = Math.max(z, J), k = Math.max(k, L), T[B] = new Array(J);
      for (let at = 0; at < T[B].length; at += 1)
        T[B][at] = 255 & _.getBuffer()[at + x];
      x += J;
      const V = oa.getErrorCorrectPolynomial(L), W = fr(T[B], V.getLength() - 1).mod(V);
      q[B] = new Array(V.getLength() - 1);
      for (let at = 0; at < q[B].length; at += 1) {
        const lt = at + W.getLength() - q[B].length;
        q[B][at] = lt >= 0 ? W.getAt(lt) : 0;
      }
    }
    let $ = 0;
    for (let B = 0; B < b.length; B += 1)
      $ += b[B].totalCount;
    const R = new Array($);
    let A = 0;
    for (let B = 0; B < z; B += 1)
      for (let J = 0; J < b.length; J += 1)
        B < T[J].length && (R[A] = T[J][B], A += 1);
    for (let B = 0; B < k; B += 1)
      for (let J = 0; J < b.length; J += 1)
        B < q[J].length && (R[A] = q[J][B], A += 1);
    return R;
  }, X = function(_, b, x) {
    const z = Cm.getRSBlocks(_, b), k = Mm();
    for (let q = 0; q < x.length; q += 1) {
      const $ = x[q];
      k.put($.getMode(), 4), k.put($.getLength(), oa.getLengthInBits($.getMode(), _)), $.write(k);
    }
    let T = 0;
    for (let q = 0; q < z.length; q += 1)
      T += z[q].dataCount;
    if (k.getLengthInBits() > T * 8)
      throw "code length overflow. (" + k.getLengthInBits() + ">" + T * 8 + ")";
    for (k.getLengthInBits() + 4 <= T * 8 && k.put(0, 4); k.getLengthInBits() % 8 != 0; )
      k.putBit(!1);
    for (; !(k.getLengthInBits() >= T * 8 || (k.put(236, 8), k.getLengthInBits() >= T * 8)); )
      k.put(17, 8);
    return D(k, z);
  };
  y.addData = function(_, b) {
    b = b || "Byte";
    let x = null;
    switch (b) {
      case "Numeric":
        x = Zy(_);
        break;
      case "Alphanumeric":
        x = Jy(_);
        break;
      case "Byte":
        x = Wy(_);
        break;
      case "Kanji":
        x = $y(_);
        break;
      default:
        throw "mode:" + b;
    }
    g.push(x), p = null;
  }, y.isDark = function(_, b) {
    if (_ < 0 || d <= _ || b < 0 || d <= b)
      throw _ + "," + b;
    return f[_][b];
  }, y.getModuleCount = function() {
    return d;
  }, y.make = function() {
    if (o < 1) {
      let _ = 1;
      for (; _ < 40; _++) {
        const b = Cm.getRSBlocks(_, c), x = Mm();
        for (let k = 0; k < g.length; k++) {
          const T = g[k];
          x.put(T.getMode(), 4), x.put(T.getLength(), oa.getLengthInBits(T.getMode(), _)), T.write(x);
        }
        let z = 0;
        for (let k = 0; k < b.length; k++)
          z += b[k].dataCount;
        if (x.getLengthInBits() <= z * 8)
          break;
      }
      o = _;
    }
    v(!1, S());
  }, y.createTableTag = function(_, b) {
    _ = _ || 2, b = typeof b > "u" ? _ * 4 : b;
    let x = "";
    x += '<table style="', x += " border-width: 0px; border-style: none;", x += " border-collapse: collapse;", x += " padding: 0px; margin: " + b + "px;", x += '">', x += "<tbody>";
    for (let z = 0; z < y.getModuleCount(); z += 1) {
      x += "<tr>";
      for (let k = 0; k < y.getModuleCount(); k += 1)
        x += '<td style="', x += " border-width: 0px; border-style: none;", x += " border-collapse: collapse;", x += " padding: 0px; margin: 0px;", x += " width: " + _ + "px;", x += " height: " + _ + "px;", x += " background-color: ", x += y.isDark(z, k) ? "#000000" : "#ffffff", x += ";", x += '"/>';
      x += "</tr>";
    }
    return x += "</tbody>", x += "</table>", x;
  }, y.createSvgTag = function(_, b, x, z) {
    let k = {};
    typeof arguments[0] == "object" && (k = arguments[0], _ = k.cellSize, b = k.margin, x = k.alt, z = k.title), _ = _ || 2, b = typeof b > "u" ? _ * 4 : b, x = typeof x == "string" ? { text: x } : x || {}, x.text = x.text || null, x.id = x.text ? x.id || "qrcode-description" : null, z = typeof z == "string" ? { text: z } : z || {}, z.text = z.text || null, z.id = z.text ? z.id || "qrcode-title" : null;
    const T = y.getModuleCount() * _ + b * 2;
    let q, $, R, A, B = "", J;
    for (J = "l" + _ + ",0 0," + _ + " -" + _ + ",0 0,-" + _ + "z ", B += '<svg version="1.1" xmlns="http://www.w3.org/2000/svg"', B += k.scalable ? "" : ' width="' + T + 'px" height="' + T + 'px"', B += ' viewBox="0 0 ' + T + " " + T + '" ', B += ' preserveAspectRatio="xMinYMin meet"', B += z.text || x.text ? ' role="img" aria-labelledby="' + Z([z.id, x.id].join(" ").trim()) + '"' : "", B += ">", B += z.text ? '<title id="' + Z(z.id) + '">' + Z(z.text) + "</title>" : "", B += x.text ? '<description id="' + Z(x.id) + '">' + Z(x.text) + "</description>" : "", B += '<rect width="100%" height="100%" fill="white" cx="0" cy="0"/>', B += '<path d="', R = 0; R < y.getModuleCount(); R += 1)
      for (A = R * _ + b, q = 0; q < y.getModuleCount(); q += 1)
        y.isDark(R, q) && ($ = q * _ + b, B += "M" + $ + "," + A + J);
    return B += '" stroke="transparent" fill="black"/>', B += "</svg>", B;
  }, y.createDataURL = function(_, b) {
    _ = _ || 2, b = typeof b > "u" ? _ * 4 : b;
    const x = y.getModuleCount() * _ + b * 2, z = b, k = x - b;
    return tx(x, x, function(T, q) {
      if (z <= T && T < k && z <= q && q < k) {
        const $ = Math.floor((T - z) / _), R = Math.floor((q - z) / _);
        return y.isDark(R, $) ? 0 : 1;
      } else
        return 1;
    });
  }, y.createImgTag = function(_, b, x) {
    _ = _ || 2, b = typeof b > "u" ? _ * 4 : b;
    const z = y.getModuleCount() * _ + b * 2;
    let k = "";
    return k += "<img", k += ' src="', k += y.createDataURL(_, b), k += '"', k += ' width="', k += z, k += '"', k += ' height="', k += z, k += '"', x && (k += ' alt="', k += Z(x), k += '"'), k += "/>", k;
  };
  const Z = function(_) {
    let b = "";
    for (let x = 0; x < _.length; x += 1) {
      const z = _.charAt(x);
      switch (z) {
        case "<":
          b += "&lt;";
          break;
        case ">":
          b += "&gt;";
          break;
        case "&":
          b += "&amp;";
          break;
        case '"':
          b += "&quot;";
          break;
        default:
          b += z;
          break;
      }
    }
    return b;
  }, F = function(_) {
    _ = typeof _ > "u" ? 2 : _;
    const x = y.getModuleCount() * 1 + _ * 2, z = _, k = x - _;
    let T, q, $, R, A;
    const B = {
      "██": "█",
      "█ ": "▀",
      " █": "▄",
      "  ": " "
    }, J = {
      "██": "▀",
      "█ ": "▀",
      " █": " ",
      "  ": " "
    };
    let L = "";
    for (T = 0; T < x; T += 2) {
      for ($ = Math.floor((T - z) / 1), R = Math.floor((T + 1 - z) / 1), q = 0; q < x; q += 1)
        A = "█", z <= q && q < k && z <= T && T < k && y.isDark($, Math.floor((q - z) / 1)) && (A = " "), z <= q && q < k && z <= T + 1 && T + 1 < k && y.isDark(R, Math.floor((q - z) / 1)) ? A += " " : A += "█", L += _ < 1 && T + 1 >= k ? J[A] : B[A];
      L += `
`;
    }
    return x % 2 && _ > 0 ? L.substring(0, L.length - x - 1) + Array(x + 1).join("▀") : L.substring(0, L.length - 1);
  };
  return y.createASCII = function(_, b) {
    if (_ = _ || 1, _ < 2)
      return F(b);
    _ -= 1, b = typeof b > "u" ? _ * 2 : b;
    const x = y.getModuleCount() * _ + b * 2, z = b, k = x - b;
    let T, q, $, R;
    const A = Array(_ + 1).join("██"), B = Array(_ + 1).join("  ");
    let J = "", L = "";
    for (T = 0; T < x; T += 1) {
      for ($ = Math.floor((T - z) / _), L = "", q = 0; q < x; q += 1)
        R = 1, z <= q && q < k && z <= T && T < k && y.isDark($, Math.floor((q - z) / _)) && (R = 0), L += R ? A : B;
      for ($ = 0; $ < _; $ += 1)
        J += L + `
`;
    }
    return J.substring(0, J.length - 1);
  }, y.renderTo2dContext = function(_, b) {
    b = b || 2;
    const x = y.getModuleCount();
    for (let z = 0; z < x; z++)
      for (let k = 0; k < x; k++)
        _.fillStyle = y.isDark(z, k) ? "black" : "white", _.fillRect(k * b, z * b, b, b);
  }, y;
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
    const o = Iy(n), c = function() {
      const p = o.read();
      if (p == -1) throw "eof";
      return p;
    };
    let f = 0;
    const d = {};
    for (; ; ) {
      const p = o.read();
      if (p == -1) break;
      const g = c(), y = c(), v = c(), h = String.fromCharCode(p << 8 | g), S = y << 8 | v;
      d[h] = S, f += 1;
    }
    if (f != a)
      throw f + " != " + a;
    return d;
  })(), i = 63;
  return function(o) {
    const c = [];
    for (let f = 0; f < o.length; f += 1) {
      const d = o.charCodeAt(f);
      if (d < 128)
        c.push(d);
      else {
        const p = r[o.charAt(f)];
        typeof p == "number" ? (p & 255) == p ? c.push(p) : (c.push(p >>> 8), c.push(p & 255)) : c.push(i);
      }
    }
    return c;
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
  ], a = 1335, r = 7973, i = 21522, o = {}, c = function(f) {
    let d = 0;
    for (; f != 0; )
      d += 1, f >>>= 1;
    return d;
  };
  return o.getBCHTypeInfo = function(f) {
    let d = f << 10;
    for (; c(d) - c(a) >= 0; )
      d ^= a << c(d) - c(a);
    return (f << 10 | d) ^ i;
  }, o.getBCHTypeNumber = function(f) {
    let d = f << 12;
    for (; c(d) - c(r) >= 0; )
      d ^= r << c(d) - c(r);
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
    let d = fr([1], 0);
    for (let p = 0; p < f; p += 1)
      d = d.multiply(fr([1, sa.gexp(p)], 0));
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
    for (let v = 0; v < d; v += 1)
      for (let h = 0; h < d; h += 1) {
        let S = 0;
        const M = f.isDark(v, h);
        for (let N = -1; N <= 1; N += 1)
          if (!(v + N < 0 || d <= v + N))
            for (let C = -1; C <= 1; C += 1)
              h + C < 0 || d <= h + C || N == 0 && C == 0 || M == f.isDark(v + N, h + C) && (S += 1);
        S > 5 && (p += 3 + S - 5);
      }
    for (let v = 0; v < d - 1; v += 1)
      for (let h = 0; h < d - 1; h += 1) {
        let S = 0;
        f.isDark(v, h) && (S += 1), f.isDark(v + 1, h) && (S += 1), f.isDark(v, h + 1) && (S += 1), f.isDark(v + 1, h + 1) && (S += 1), (S == 0 || S == 4) && (p += 3);
      }
    for (let v = 0; v < d; v += 1)
      for (let h = 0; h < d - 6; h += 1)
        f.isDark(v, h) && !f.isDark(v, h + 1) && f.isDark(v, h + 2) && f.isDark(v, h + 3) && f.isDark(v, h + 4) && !f.isDark(v, h + 5) && f.isDark(v, h + 6) && (p += 40);
    for (let v = 0; v < d; v += 1)
      for (let h = 0; h < d - 6; h += 1)
        f.isDark(h, v) && !f.isDark(h + 1, v) && f.isDark(h + 2, v) && f.isDark(h + 3, v) && f.isDark(h + 4, v) && !f.isDark(h + 5, v) && f.isDark(h + 6, v) && (p += 40);
    let g = 0;
    for (let v = 0; v < d; v += 1)
      for (let h = 0; h < d; h += 1)
        f.isDark(h, v) && (g += 1);
    const y = Math.abs(100 * g / d / d - 50) / 5;
    return p += y * 10, p;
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
})(), fr = function(n, a) {
  if (typeof n.length > "u")
    throw n.length + "/" + a;
  const r = (function() {
    let o = 0;
    for (; o < n.length && n[o] == 0; )
      o += 1;
    const c = new Array(n.length - o + a);
    for (let f = 0; f < n.length - o; f += 1)
      c[f] = n[f + o];
    return c;
  })(), i = {};
  return i.getAt = function(o) {
    return r[o];
  }, i.getLength = function() {
    return r.length;
  }, i.multiply = function(o) {
    const c = new Array(i.getLength() + o.getLength() - 1);
    for (let f = 0; f < i.getLength(); f += 1)
      for (let d = 0; d < o.getLength(); d += 1)
        c[f + d] ^= sa.gexp(sa.glog(i.getAt(f)) + sa.glog(o.getAt(d)));
    return fr(c, 0);
  }, i.mod = function(o) {
    if (i.getLength() - o.getLength() < 0)
      return i;
    const c = sa.glog(i.getAt(0)) - sa.glog(o.getAt(0)), f = new Array(i.getLength());
    for (let d = 0; d < i.getLength(); d += 1)
      f[d] = i.getAt(d);
    for (let d = 0; d < o.getLength(); d += 1)
      f[d] ^= sa.gexp(sa.glog(o.getAt(d)) + c);
    return fr(f, 0).mod(o);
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
  ], a = function(o, c) {
    const f = {};
    return f.totalCount = o, f.dataCount = c, f;
  }, r = {}, i = function(o, c) {
    switch (c) {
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
  return r.getRSBlocks = function(o, c) {
    const f = i(o, c);
    if (typeof f > "u")
      throw "bad rs block @ typeNumber:" + o + "/errorCorrectionLevel:" + c;
    const d = f.length / 3, p = [];
    for (let g = 0; g < d; g += 1) {
      const y = f[g * 3 + 0], v = f[g * 3 + 1], h = f[g * 3 + 2];
      for (let S = 0; S < y; S += 1)
        p.push(a(v, h));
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
    for (let c = 0; c < o; c += 1)
      r.putBit((i >>> o - c - 1 & 1) == 1);
  }, r.getLengthInBits = function() {
    return a;
  }, r.putBit = function(i) {
    const o = Math.floor(a / 8);
    n.length <= o && n.push(0), i && (n[o] |= 128 >>> a % 8), a += 1;
  }, r;
}, Zy = function(n) {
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
      d = d * 10 + c(f.charAt(p));
    return d;
  }, c = function(f) {
    if ("0" <= f && f <= "9")
      return f.charCodeAt(0) - 48;
    throw "illegal char :" + f;
  };
  return i;
}, Jy = function(n) {
  const a = we.MODE_ALPHA_NUM, r = n, i = {};
  i.getMode = function() {
    return a;
  }, i.getLength = function(c) {
    return r.length;
  }, i.write = function(c) {
    const f = r;
    let d = 0;
    for (; d + 1 < f.length; )
      c.put(
        o(f.charAt(d)) * 45 + o(f.charAt(d + 1)),
        11
      ), d += 2;
    d < f.length && c.put(o(f.charAt(d)), 6);
  };
  const o = function(c) {
    if ("0" <= c && c <= "9")
      return c.charCodeAt(0) - 48;
    if ("A" <= c && c <= "Z")
      return c.charCodeAt(0) - 65 + 10;
    switch (c) {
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
        throw "illegal char :" + c;
    }
  };
  return i;
}, Wy = function(n) {
  const a = we.MODE_8BIT_BYTE, r = wl.stringToBytes(n), i = {};
  return i.getMode = function() {
    return a;
  }, i.getLength = function(o) {
    return r.length;
  }, i.write = function(o) {
    for (let c = 0; c < r.length; c += 1)
      o.put(r[c], 8);
  }, i;
}, $y = function(n) {
  const a = we.MODE_KANJI, r = wl.stringToBytes;
  (function(c, f) {
    const d = r(c);
    if (d.length != 2 || (d[0] << 8 | d[1]) != f)
      throw "sjis not supported.";
  })("友", 38726);
  const i = r(n), o = {};
  return o.getMode = function() {
    return a;
  }, o.getLength = function(c) {
    return ~~(i.length / 2);
  }, o.write = function(c) {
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
      p = (p >>> 8 & 255) * 192 + (p & 255), c.put(p, 13), d += 2;
    }
    if (d < f.length)
      throw "illegal char at " + (d + 1);
  }, o;
}, Xp = function() {
  const n = [], a = {};
  return a.writeByte = function(r) {
    n.push(r & 255);
  }, a.writeShort = function(r) {
    a.writeByte(r), a.writeByte(r >>> 8);
  }, a.writeBytes = function(r, i, o) {
    i = i || 0, o = o || r.length;
    for (let c = 0; c < o; c += 1)
      a.writeByte(r[c + i]);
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
}, Fy = function() {
  let n = 0, a = 0, r = 0, i = "";
  const o = {}, c = function(d) {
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
      c(n >>> a - 6), a -= 6;
  }, o.flush = function() {
    if (a > 0 && (c(n << 6 - a), n = 0, a = 0), r % 3 != 0) {
      const d = 3 - r % 3;
      for (let p = 0; p < d; p += 1)
        i += "=";
    }
  }, o.toString = function() {
    return i;
  }, o;
}, Iy = function(n) {
  const a = n;
  let r = 0, i = 0, o = 0;
  const c = {};
  c.read = function() {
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
  return c;
}, Py = function(n, a) {
  const r = n, i = a, o = new Array(n * a), c = {};
  c.setPixel = function(g, y, v) {
    o[y * r + g] = v;
  }, c.write = function(g) {
    g.writeString("GIF87a"), g.writeShort(r), g.writeShort(i), g.writeByte(128), g.writeByte(0), g.writeByte(0), g.writeByte(0), g.writeByte(0), g.writeByte(0), g.writeByte(255), g.writeByte(255), g.writeByte(255), g.writeString(","), g.writeShort(0), g.writeShort(0), g.writeShort(r), g.writeShort(i), g.writeByte(0);
    const y = 2, v = d(y);
    g.writeByte(y);
    let h = 0;
    for (; v.length - h > 255; )
      g.writeByte(255), g.writeBytes(v, h, 255), h += 255;
    g.writeByte(v.length - h), g.writeBytes(v, h, v.length - h), g.writeByte(0), g.writeString(";");
  };
  const f = function(g) {
    const y = g;
    let v = 0, h = 0;
    const S = {};
    return S.write = function(M, N) {
      if (M >>> N)
        throw "length over";
      for (; v + N >= 8; )
        y.writeByte(255 & (M << v | h)), N -= 8 - v, M >>>= 8 - v, h = 0, v = 0;
      h = M << v | h, v = v + N;
    }, S.flush = function() {
      v > 0 && y.writeByte(h);
    }, S;
  }, d = function(g) {
    const y = 1 << g, v = (1 << g) + 1;
    let h = g + 1;
    const S = p();
    for (let E = 0; E < y; E += 1)
      S.add(String.fromCharCode(E));
    S.add(String.fromCharCode(y)), S.add(String.fromCharCode(v));
    const M = Xp(), N = f(M);
    N.write(y, h);
    let C = 0, G = String.fromCharCode(o[C]);
    for (C += 1; C < o.length; ) {
      const E = String.fromCharCode(o[C]);
      C += 1, S.contains(G + E) ? G = G + E : (N.write(S.indexOf(G), h), S.size() < 4095 && (S.size() == 1 << h && (h += 1), S.add(G + E)), G = E);
    }
    return N.write(S.indexOf(G), h), N.write(v, h), N.flush(), M.toByteArray();
  }, p = function() {
    const g = {};
    let y = 0;
    const v = {};
    return v.add = function(h) {
      if (v.contains(h))
        throw "dup key:" + h;
      g[h] = y, y += 1;
    }, v.size = function() {
      return y;
    }, v.indexOf = function(h) {
      return g[h];
    }, v.contains = function(h) {
      return typeof g[h] < "u";
    }, v;
  };
  return c;
}, tx = function(n, a, r) {
  const i = Py(n, a);
  for (let d = 0; d < a; d += 1)
    for (let p = 0; p < n; p += 1)
      i.setPixel(p, d, r(p, d));
  const o = Xp();
  i.write(o);
  const c = Fy(), f = o.toByteArray();
  for (let d = 0; d < f.length; d += 1)
    c.writeByte(f[d]);
  return c.flush(), "data:image/gif;base64," + c;
};
wl.stringToBytes;
function ex({ text: n }) {
  const { size: a, path: r } = H.useMemo(() => {
    const i = wl(0, "M");
    i.addData(n), i.make();
    const o = i.getModuleCount();
    let c = "";
    for (let f = 0; f < o; f++)
      for (let d = 0; d < o; d++) i.isDark(f, d) && (c += `M${d} ${f}h1v1h-1z`);
    return { size: o, path: c };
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
const mr = H.createContext(""), vc = (n, a) => typeof n == "string" && n.toLowerCase().includes(a);
function nx({ title: n, children: a, testId: r, ariaLabel: i }) {
  const o = H.useContext(mr), c = o !== "" && vc(n, o);
  return (
    // While searching, a group with no matching row (and no matching title) hides itself.
    /* @__PURE__ */ P.jsxs("section", { className: o && !c ? "mb-8 not-has-[[data-setting-row]]:hidden" : "mb-8", "data-testid": r, "aria-label": i, children: [
      n && /* @__PURE__ */ P.jsx("h3", { className: "m-0 mb-3 text-[0.9rem] font-medium text-fg", children: n }),
      /* @__PURE__ */ P.jsx("div", { className: "rounded-ui bg-surface-0 px-4", children: /* @__PURE__ */ P.jsx(mr.Provider, { value: c ? "" : o, children: a }) })
    ] })
  );
}
function ax({ title: n, description: a, children: r, testId: i }) {
  const o = H.useContext(mr);
  return o && !vc(n, o) && !vc(a, o) ? null : /* @__PURE__ */ P.jsxs("div", { "data-setting-row": !0, "data-testid": i, className: "flex items-center justify-between gap-6 py-[0.8rem] max-[700px]:flex-wrap max-[700px]:gap-y-2", children: [
    /* @__PURE__ */ P.jsxs("div", { className: "min-w-0 max-[700px]:flex-1 max-[700px]:basis-56", children: [
      /* @__PURE__ */ P.jsx("div", { className: "text-[0.85rem] text-fg", children: n }),
      a && /* @__PURE__ */ P.jsx("div", { className: "mt-[0.15rem] text-[0.75rem] text-subtext-0", children: a })
    ] }),
    r && /* @__PURE__ */ P.jsx("div", { className: "flex shrink-0 items-center gap-2", children: r })
  ] });
}
function lx({ checked: n, onChange: a, testId: r, label: i }) {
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
const rx = () => H.useContext(mr), ix = {
  select: Uc,
  selectHost: iy,
  input: oy,
  inputPort: sy,
  inputWide: cy,
  addRow: uy,
  list: dy,
  hostRow: my,
  name: py,
  addr: hy,
  muted: ly,
  empty: ry,
  primary: gy,
  danger: by,
  catalogToggle: ay
};
//! State the host keeps for a resource rather than for one view of it (`useResourceState`, `@perch/sdk` 1.4): a
//! review's unsent commit message and comment, its pending batch and its operation id, keyed by the screen's
//! own name for the resource (`review:<workspace>:commit`). Every view and copy that names the same key shares the
//! value, and it outlives a reload or swap of the screen's code, a released hidden copy and the phone/desktop
//! layouts trading places. In memory: a page reload starts empty (durable drafts live in their own services).
const ox = 512, vn = globalThis.__perchResources ??= /* @__PURE__ */ new Map(), sr = /* @__PURE__ */ new Map();
function Zp(n, a) {
  vn.delete(n), vn.set(n, a);
  for (const r of vn.keys()) {
    if (vn.size <= ox) break;
    sr.get(r)?.size || vn.delete(r);
  }
}
function sx(n, a) {
  return vn.has(n) ? vn.get(n) : a;
}
function cx(n, a, r) {
  const i = sx(n, r), o = typeof a == "function" ? a(i) : a;
  if (!(vn.has(n) && Object.is(o, i))) {
    Zp(n, o);
    for (const c of [...sr.get(n) ?? []]) c();
  }
}
function ux(n, a) {
  if (typeof n != "string" || !n) throw new Error("useResourceState needs a non-empty key.");
  vn.has(n) || Zp(n, a);
  const r = H.useCallback((c) => {
    const f = sr.get(n) ?? /* @__PURE__ */ new Set();
    return sr.set(n, f), f.add(c), () => {
      f.delete(c), f.size || sr.delete(n);
    };
  }, [n]), i = H.useSyncExternalStore(r, () => vn.get(n)), o = H.useCallback((c) => cx(n, c, a), [n]);
  return [i, o];
}
const dx = "[--radius:var(--radius-pane)] rounded-soft bg-surface-1/70 shadow-[0_6px_20px_rgba(0,0,0,0.3)] backdrop-blur-xl backdrop-saturate-150", fx = "hover:bg-transparent hover:text-subtext-0 active:bg-surface-1 active:text-fg";
function mx(n, a = 48, r) {
  const i = r?.replace(/\/+$/, ""), o = i && n === i ? "~" : i && n.startsWith(`${i}/`) ? `~${n.slice(i.length)}` : n;
  if (o.length <= a) return o;
  const [c = "", ...f] = o.split("/"), d = [f.pop() ?? ""];
  for (; f.length && `${c}/…/${f[f.length - 1]}/${d.join("/")}`.length <= a; ) d.unshift(f.pop());
  const p = d.join("/"), g = a - c.length - 3;
  if (p.length <= g) return `${c}/…/${p}`;
  const y = Math.max(1, Math.floor((g - 1) / 2));
  return `${c}/…/${p.slice(0, Math.max(1, g - 1 - y))}…${p.slice(-y)}`;
}
//! The native `ws.ts` for the web's chat modules (`chatSession.ts` and what it imports): no socket of its own. A message
//! goes to the core through the window (`perch.chatExchange`): the agent's `agent.ui.*` and any that carries an input
//! lease (`generation`) on the agent tab's own terminal connection, which holds that lease, and the rest on the
//! window's. The core's reply comes back to the modules' `onMessage` listeners under the request id they sent.
const yc = /* @__PURE__ */ new Set(), Am = /* @__PURE__ */ new Set(), px = (n) => n.type.startsWith("agent.ui.") || Object.hasOwn(n, "generation");
function xc(n) {
  for (const a of [...yc])
    try {
      a(n);
    } catch (r) {
      console.error(`chat: ${r?.message ?? r}`);
    }
}
async function Gc(n) {
  const a = await dt().chatExchange(n.sessionId ?? "", n, px(n));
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
const $s = /* @__PURE__ */ new Set(), wc = /* @__PURE__ */ new Set(), hx = () => {
  for (const n of [...wc]) n();
};
function gx(n) {
  !n || $s.has(n) || ($s.add(n), Gc({ type: "commands.list", sessionId: n }).then((a) => {
    a?.type === "commands.list" && (cr = { ...cr, [n]: { claude: a.claude ?? [], codex: a.codex ?? [], pi: a.pi ?? [], omp: a.omp ?? [] } }, hx());
  }, () => $s.delete(n)));
}
const bx = (n) => {
  dt().command("session.open", { id: n });
};
let Ni = null;
function Jp() {
  const n = dt().chatStore();
  if (Ni?.window === n && Ni.commands === cr) return Ni.state;
  const a = {
    connected: n.connected,
    sessions: n.sessions,
    activeHostId: "local",
    workspaceProjects: n.workspaceProjects,
    serverInfo: { capabilities: n.capabilities },
    workspaceCapabilitiesByHost: n.hostCapabilities,
    sessionCommands: cr,
    fetchCommands: gx,
    switchSession: bx
  };
  return Ni = { window: n, commands: cr, state: a }, a;
}
function vx(n) {
  wc.add(n);
  const a = dt().subscribe(n);
  return () => {
    wc.delete(n), a();
  };
}
function qt(n) {
  return H.useSyncExternalStore(vx, () => n(Jp()));
}
qt.getState = Jp;
//! The native `agentTerminals.ts`: the chat does not open a terminal of its own. It rides on the one its tab already
//! attached (`perch.chatView`: attached, who holds the input), so switching between the tab's Chat and Terminal opens,
//! releases and resizes nothing, and typing in either is one input lease (the window fills a frame's `generation`).
function yx(n) {
  return dt().chatView(n)?.controlling ? null : void 0;
}
function xx(n, a, r, i, o, c, f) {
  let d = !1, p = !1, g = null, y = !1, v;
  const h = new Promise((N) => {
    v = N;
  }), S = () => {
    if (d) return;
    const N = dt().chatView(n);
    N !== g && (g = N, to(() => {
      !p && N.live && (p = !0, o(n, N.lifecycle ?? {}, ""), v()), p && f(N.lifecycle, N.controlling, !1);
    }), N.exited && !y && xc({ type: "terminal.exit", terminalId: n }), y = N.exited);
  }, M = dt().subscribe(S);
  return S(), {
    ready: h,
    release: () => {
      d = !0, M();
    },
    takeControl: async (N = !1) => {
      const C = dt().chatView(n);
      d || C.controlling || N && C.inputElsewhere || dt().chatTakeControl(n);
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
class Di extends Error {
  constructor(a, r = !1) {
    super(a), this.uncertain = r;
  }
}
function jm(n, a, r, i, o) {
  const c = i.filter(([f, d]) => o.get(f)?.[0] !== d).map(([f]) => f);
  if (c.length) for (const [f, d, p] of dt().chatParts(n, a, r, c)) o.set(f, [d, p]);
  if (o.size > i.length) {
    const f = new Set(i.map(([d]) => d));
    for (const d of o.keys()) f.has(d) || o.delete(d);
  }
  return i.map(([f]) => o.get(f)?.[1]).filter((f) => f !== void 0);
}
function wx(n, a, r) {
  const i = /* @__PURE__ */ new Map(), o = /* @__PURE__ */ new Map();
  let c = null, f = !1;
  const d = () => {
    if (f) return;
    const g = dt().chatFeed(n, a);
    if (!g || g.revision === c) return;
    c = g.revision;
    const y = { ...g.head, messages: jm(n, a, "messages", g.messages, i) };
    g.head.transcript && (y.transcript = { ...g.head.transcript, blocks: jm(n, a, "blocks", g.blocks, o) }), to(() => r(y));
  }, p = dt().subscribe(d);
  return d(), () => {
    f = !0, p();
  };
}
const _x = 15e3;
let Fs = 0;
function Dn(n) {
  return Fs >= 32 ? Promise.reject(new Error("Too many pending actions. Wait for the CLI to respond.")) : (Fs++, new Promise((a, r) => {
    const i = setTimeout(() => r(new Di("The CLI has not confirmed this action. Reconnect to inspect the conversation before sending again.", !0)), _x);
    Gc(n).then((o) => {
      o?.type === "error" ? r(new Di(o.message, o.code === "native_ui_delivery_unconfirmed")) : o?.sessionId !== n.sessionId || o.type === "agent.ui.snapshot" && o.providerId !== n.providerId ? r(new Error("Unexpected native CLI response")) : a(o);
    }, (o) => {
      const c = String(o?.message ?? o);
      r(new Di(c, !c.includes("Nothing was sent")));
    }).finally(() => {
      clearTimeout(i), Fs--;
    });
  }));
}
const kx = "perch.sendWhileWorking", Sx = () => {
  try {
    return localStorage.getItem(kx) === "queue" ? "queue" : "steer";
  } catch {
    return "steer";
  }
};
let Ex = Sx();
const Om = /* @__PURE__ */ new Set(), zx = () => H.useSyncExternalStore((n) => (Om.add(n), () => {
  Om.delete(n);
}), () => Ex), Nx = (n, a) => a ? n === "steer" ? "queue" : "steer" : n;
function Qt() {
  if (typeof crypto < "u" && typeof crypto.randomUUID == "function")
    return crypto.randomUUID();
  const n = new Uint8Array(16);
  crypto.getRandomValues(n), n[6] = n[6] & 15 | 64, n[8] = n[8] & 63 | 128;
  const a = Array.from(n, (r) => r.toString(16).padStart(2, "0")).join("");
  return `${a.slice(0, 8)}-${a.slice(8, 12)}-${a.slice(12, 16)}-${a.slice(16, 20)}-${a.slice(20)}`;
}
const Tx = "perch.viewerId";
let Cx;
function Mx() {
  try {
    return sessionStorage.getItem(Tx) ?? void 0;
  } catch {
    return;
  }
}
const Ax = () => Cx ??= Mx() ?? Qt(), Wp = (n) => `${n}@${Ax()}`;
function jx(n, a) {
  return `
${n}
`.includes(`
${a}
`) ? n : n ? `${n}
${a}` : a;
}
const $p = "perch.nativeDrafts", Ox = 50, Rx = 168 * 36e5;
function Fp(n) {
  try {
    const a = JSON.parse(localStorage.getItem(Wp($p)) ?? "{}");
    return !a || typeof a != "object" ? {} : Object.fromEntries(Object.entries(a).filter(([, r]) => typeof r?.text == "string" && n - r.at < Rx));
  } catch {
    return {};
  }
}
function Dx(n, a = Date.now()) {
  const r = Fp(a)[n];
  return { text: r?.text ?? "", ...typeof r?.operationId == "string" && r.operationId ? { operationId: r.operationId } : {} };
}
function Ip(n, a, r = Date.now(), i) {
  const o = Fp(r);
  a.trim() ? o[n] = { text: a, at: r, ...i ? { operationId: i } : {} } : delete o[n];
  const c = Object.entries(o).sort((f, d) => d[1].at - f[1].at).slice(0, Ox);
  try {
    localStorage.setItem(Wp($p), JSON.stringify(Object.fromEntries(c)));
  } catch {
  }
}
function Rm(n, a, r) {
  const i = n.slice(0, Math.max(0, Math.min(a, n.length))), o = i.lastIndexOf(r);
  if (o === -1) return null;
  const c = i.slice(o + r.length);
  return /\s/.test(c) || o > 0 && !/\s/.test(i[o - 1]) ? null : { start: o, query: c };
}
const Hx = 200;
function Bx(n, a) {
  const r = a.toLowerCase(), i = [], o = [];
  for (const f of n) {
    const d = f.name.toLowerCase();
    r === "" || d.startsWith(r) ? i.push(f) : d.includes(r) && o.push(f);
  }
  const c = (f, d) => f.name.localeCompare(d.name);
  return i.sort(c), o.sort(c), [...i, ...o].slice(0, Hx);
}
function Ux(n, a, r, i) {
  const o = n.slice(0, a.start), c = n.slice(a.start + r.length + a.query.length), f = `${r}${i} `;
  return { text: `${o}${f}${c}`, caret: o.length + f.length };
}
const qx = { claude: ["/"], codex: ["/", "$"], pi: ["/"], omp: ["/"] };
function Lx(n, a, r) {
  return n !== "codex" ? !0 : a === "$" ? r === "skill" : r !== "skill";
}
function Pp(n, a, r) {
  const i = Rm(n, a, "@");
  let o = null;
  for (const c of qx[r] ?? []) {
    const f = Rm(n, a, c);
    f && (c !== "/" || f.start === 0) && (!o || f.start > o.token.start) && (o = { kind: "command", sigil: c, token: f });
  }
  return i && (!o || i.start > o.token.start) ? { kind: "file", sigil: "@", token: i } : o;
}
function Gx(n) {
  return /\s/.test(n) ? `"${n}"` : n;
}
function Yx(n, a, r) {
  return Ux(n, a.token, a.sigil, a.kind === "file" ? Gx(r) : r);
}
function Vx(n, a) {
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
const Qx = 128, Kx = 64 * 1024, dl = /* @__PURE__ */ new Map(), Hi = /* @__PURE__ */ new Map(), Xx = (n, a) => JSON.stringify([n, a]), Dm = (n, a) => n?.messages.filter((r) => r.role === "user" && r.text.trim() === a.trim()).length ?? 0;
function yn(n) {
  let a = dl.get(n);
  if (!a) {
    const r = Dx(n);
    for (a = { draft: { text: r.text, operationId: r.operationId ?? Qt(), images: [] }, outbox: null, receipts: [], error: null }, dl.set(n, a); dl.size > Qx; ) {
      const i = [...dl].find(([, o]) => !o.outbox || o.outbox.phase !== "sending")?.[0];
      if (!i || i === n) break;
      dl.delete(i);
    }
  }
  return a;
}
function rn(n, a) {
  dl.set(n, { ...yn(n), ...a });
  for (const r of [...Hi.get(n) ?? []]) r();
}
function Zx(n) {
  const a = H.useCallback((r) => {
    const i = Hi.get(n) ?? /* @__PURE__ */ new Set();
    return Hi.set(n, i), i.add(r), () => {
      i.delete(r), i.size || Hi.delete(n);
    };
  }, [n]);
  return H.useSyncExternalStore(a, () => yn(n));
}
function th(n, a, r = yn(n).draft.images) {
  if (new TextEncoder().encode(a).length > Kx) return !1;
  const i = Qt();
  return rn(n, { draft: { text: a, operationId: i, images: r }, error: null }), Ip(n, a, void 0, i), !0;
}
function Hm(n, a) {
  yn(n).draft.operationId === a && (rn(n, { draft: { text: "", operationId: Qt(), images: [] } }), Ip(n, ""));
}
async function Jx(n, a) {
  const { draft: r, outbox: i } = yn(n);
  if (i?.phase === "sending" || !r.text.trim() && !r.images.length) return { kind: "busy" };
  const o = Vx(r.text, r.images.map((d) => d.path)), c = { operationId: r.operationId, text: o, draft: { text: r.text, images: r.images }, phase: "sending", baseline: a.baseline(o) };
  rn(n, { outbox: c, error: null });
  const f = () => yn(n).outbox?.operationId === c.operationId;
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
    return Hm(n, r.operationId), d.command ? (f() && rn(n, { outbox: null }), { kind: "command", command: r.text.trim() }) : (f() && rn(n, { outbox: { ...c, phase: "delivered" } }), { kind: "sent" });
  } catch (d) {
    const p = d.message;
    return d instanceof Di && d.uncertain ? (Hm(n, r.operationId), f() && rn(n, { outbox: { ...c, phase: "unconfirmed" }, error: p }), { kind: "unconfirmed", error: p }) : (rn(n, { ...f() ? { outbox: null } : {}, error: p }), { kind: "failed", error: p });
  }
}
function Is(n, a) {
  const { outbox: r } = yn(n);
  r && (!a || r.operationId === a) && rn(n, { outbox: null });
}
function Wx(n) {
  const { outbox: a } = yn(n);
  return !a || a.phase !== "unconfirmed" ? !1 : (th(n, a.draft.text, a.draft.images), rn(n, { outbox: null, error: null }), !0);
}
const $x = (n) => {
  yn(n).error !== null && rn(n, { error: null });
};
function Fx(n, a) {
  rn(n, { receipts: [...yn(n).receipts, a].slice(-20) });
}
function Ix(n, a, r) {
  const [i, o] = H.useState([]);
  return bt(() => {
    if (!r || !n || a === null) {
      o([]);
      return;
    }
    const c = Qt();
    let f = !1;
    const d = Kt.onMessage((g) => {
      f || !("requestId" in g) || g.requestId !== c || (f = !0, o(g.type === "fs.search.result" ? g.entries.filter((y) => y.kind === "file") : []));
    }), p = setTimeout(() => Kt.send({ type: "fs.search", requestId: c, workspaceId: n, query: a }), 120);
    return () => {
      f = !0, clearTimeout(p), d();
    };
  }, [n, a, r]), i;
}
const Px = 20;
function tw({ text: n, caret: a, sessionId: r, providerId: i, enabled: o }) {
  const c = o ? Pp(n, a, i) : null, [f, d] = H.useState(null), [p, g] = H.useState(0);
  bt(() => {
    c || d(null);
  }, [c]);
  const y = c && f !== c.token.start ? c : null, v = qt((X) => X.sessions.find((Z) => Z.id === r)), h = qt((X) => X.sessionCommands[r]), S = qt((X) => X.fetchCommands), M = v?.hostId ?? "local", N = qt((X) => M === "local" ? X.serverInfo?.capabilities : X.workspaceCapabilitiesByHost[M]);
  bt(() => {
    y?.kind === "command" && S(r);
  }, [y?.kind, r, S]);
  const C = y?.token.query ?? "", G = Ix(v?.workspaceId, y?.kind === "file" && C !== "" ? C : null, N?.includes("fs.search") === !0), E = H.useMemo(() => {
    if (!y) return [];
    if (y.kind === "file") return G.slice(0, Px).map((Z) => ({ key: Z.path, label: Z.path }));
    const X = (h?.[i] ?? []).filter((Z) => Lx(i, y.sigil, Z.kind));
    return Bx(X, C).map((Z) => {
      const F = [Z.argumentHint, Z.description].filter(Boolean).join("  ");
      return { key: Z.name, label: `${y.sigil}${Z.name}`, ...F ? { detail: F } : {} };
    });
  }, [y, G, h, i, C]);
  return bt(() => {
    g(0);
  }, [y?.kind, C, E.length]), {
    open: y !== null && E.length > 0,
    items: E,
    active: p,
    setActive: g,
    label: y?.kind === "file" ? "Files" : "Commands",
    dismiss: () => {
      c && d(c.token.start);
    },
    move: (X) => g((Z) => (Z + X + E.length) % E.length),
    /** The text after picking item `index`, or null when no menu is open. */
    pick: (X) => y && E[X] ? Yx(n, y, E[X].key) : null
  };
}
//! The native `gitReviewStore.ts` for the chat: only whether a workspace's Git can be asked (`useLastTurnChanges`).
function ew(n, a = qt.getState()) {
  const r = a.sessions.find((o) => o.workspaceId === n)?.hostId ?? "local", i = r === "local" ? a.serverInfo?.capabilities : a.workspaceCapabilitiesByHost[r];
  return a.connected && i?.includes("git.status") === !0;
}
function nw(n, a, r, i) {
  const [o, c] = H.useState(null);
  return bt(() => {
    if (i || c(null), !n || !i || !ew(n)) return;
    const f = Qt();
    let d = !1;
    const p = Kt.onMessage((y) => {
      if (d || !("requestId" in y) || y.requestId !== f) return;
      if (d = !0, y.type !== "git.status.result") {
        c(null);
        return;
      }
      const v = y.lastAgentTurn ?? null;
      c(v && v.sessionId === a && (v.state ?? "complete") === "complete" && v.afterRef && v.changedPaths.length ? v : null);
    }), g = setTimeout(() => Kt.send(eh({ type: "git.status", requestId: f, workspaceId: n, sessionId: a }, r)), 600);
    return () => {
      d = !0, clearTimeout(g), p();
    };
  }, [n, a, r, i]), o;
}
function eh(n, a) {
  return a !== "local" ? { ...n, hostId: a } : n;
}
const aw = 600;
function lw({ sessionId: n, providerId: a, available: r, list: i, revision: o }) {
  const [c, f] = H.useState(null), [d, p] = H.useState(!1), [g, y] = H.useState(!1), v = H.useRef(!1), h = H.useRef(null), S = H.useRef(void 0), M = `${n}:${a}`;
  bt(() => {
    y(!1);
  }, [M]), bt(() => () => window.clearTimeout(S.current), []);
  const N = H.useCallback(() => {
    if (v.current) return;
    v.current = !0, p(!0);
    const D = i.current;
    h.current = D ? { height: D.scrollHeight, top: D.scrollTop } : null, Dn({ type: "agent.ui.older", requestId: Qt(), sessionId: n, providerId: a }).then((X) => {
      X.type === "agent.ui.older.result" && ((X.outcome === "failed" || X.outcome === "unchanged") && y(!0), window.clearTimeout(S.current), S.current = window.setTimeout(() => {
        h.current = null;
      }, 3e3));
    }).catch(() => {
      y(!0), h.current = null;
    }).finally(() => {
      v.current = !1, p(!1);
    });
  }, [i, n, a]);
  Da(() => {
    const D = h.current, X = i.current;
    !D || !X || X.scrollHeight === D.height || (X.scrollTop = D.top + X.scrollHeight - D.height, h.current = null);
  }, [o, i]);
  const G = typeof IntersectionObserver < "u" && !g, E = G && r && !d;
  return bt(() => {
    const D = i.current;
    if (!E || !c || !D) return;
    const X = new IntersectionObserver((Z) => {
      Z.at(-1)?.isIntersecting && N();
    }, { root: D, rootMargin: `${aw}px 0px 0px 0px` });
    return X.observe(c), () => X.disconnect();
  }, [E, c, i, N, o]), { sentinelRef: f, loading: d, auto: G, loadNow: () => {
    y(!1), N();
  } };
}
function rw(n, a, r, i, o) {
  const [c, f] = H.useState([]);
  return bt(() => {
    if (!o || !r?.trim()) {
      f([]);
      return;
    }
    let d = !0;
    const p = setTimeout(() => {
      Dn({ type: "agent.ui.find", requestId: Qt(), sessionId: n, providerId: a, query: r }).then((g) => {
        d && g.type === "agent.ui.found" && f(g.blocks);
      }).catch(() => {
        d && f([]);
      });
    }, 150);
    return () => {
      d = !1, clearTimeout(p);
    };
  }, [n, a, r, i, o]), c;
}
const iw = "inbound.v1", ow = 5e3, sw = 3e4, Bm = { mode: "accept", held: [] }, hl = /* @__PURE__ */ new Map(), _c = /* @__PURE__ */ new Set(), gl = /* @__PURE__ */ new Map(), nh = { outcome: "refused", reason: "Perch did not hear back, so it cannot say what happened. Look again before trying twice." };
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
      gl.delete(a), r(nh);
  }
});
function cw(n) {
  const a = Qt();
  return new Promise((r) => {
    hl.set(a, r), setTimeout(() => {
      hl.delete(a) && r(null);
    }, ow), Kt.send({ type: "inbound.get", requestId: a, sessionId: n });
  });
}
function uw(n) {
  const a = Qt();
  return new Promise((r) => {
    gl.set(a, r), setTimeout(() => {
      gl.delete(a) && r(nh);
    }, sw), Kt.send({ type: "inbound.act", requestId: a, ...n });
  });
}
function dw() {
  return qt((n) => n.serverInfo?.capabilities?.includes(iw) === !0);
}
function fw(n) {
  const a = qt((g) => g.connected), r = qt((g) => (g.sessions.find((y) => y.id === n)?.hostId ?? "local") === "local"), i = dw(), [o, c] = H.useState({ sessionId: n, state: Bm }), f = a && r && i, d = H.useRef(!0);
  bt(() => (d.current = !0, () => {
    d.current = !1;
  }), []);
  const p = H.useCallback(() => {
    f && cw(n).then((g) => {
      d.current && g && c({ sessionId: n, state: g });
    });
  }, [f, n]);
  return bt(() => {
    p();
  }, [p]), bt(() => {
    if (!f) return;
    const g = (y) => {
      y === n && p();
    };
    return _c.add(g), () => {
      _c.delete(g);
    };
  }, [f, n, p]), { state: f && o.sessionId === n ? o.state : Bm, refresh: p };
}
const mw = "crew.v1", pw = 250, hw = 5e3, gw = 5e3, bl = /* @__PURE__ */ new Map();
Kt.onMessage((n) => {
  n.type === "crew.state" && (bl.get(n.requestId)?.(n.error ? null : n.rows), bl.delete(n.requestId));
});
Kt.onConnectionChange((n) => {
  if (!n) for (const [a, r] of bl)
    r(null), bl.delete(a);
});
function Ps(n) {
  const a = Qt();
  return new Promise((r) => {
    bl.set(a, r), setTimeout(() => {
      bl.delete(a) && r(null);
    }, hw), Kt.send({ type: "crew.get", requestId: a, sessionId: n });
  });
}
const bw = 45e3, vl = /* @__PURE__ */ new Map(), ah = { outcome: "not_confirmed", reason: "Perch did not hear back, so it cannot say what happened" };
Kt.onMessage((n) => {
  if (n.type !== "crew.act.result") return;
  const a = n, r = vl.get(a.requestId);
  if (!r) return;
  const i = { outcome: a.outcome, ...a.reason ? { reason: a.reason } : {} };
  a.done ? (vl.delete(a.requestId), r.settle(i)) : r.progress(i);
});
Kt.onConnectionChange((n) => {
  if (!n) for (const [a, r] of vl)
    vl.delete(a), r.settle(ah);
});
function vw(n, a = () => {
}) {
  const r = Qt();
  return new Promise((i) => {
    vl.set(r, { progress: a, settle: i }), setTimeout(() => {
      vl.delete(r) && i(ah);
    }, bw), Kt.send({ type: "crew.act", requestId: r, ...n });
  });
}
function yw(n, a) {
  const i = n.find((o) => o.id === a)?.parentSessionId ?? a;
  return JSON.stringify(n.filter((o) => o.id === i || o.parentSessionId === i).map((o) => [o.id, o.status, o.blocked ?? !1, o.unseen ?? !1, o.title]));
}
function xw(n) {
  const a = qt((v) => v.connected), r = qt((v) => (v.sessions.find((h) => h.id === n)?.hostId ?? "local") === "local"), i = qt((v) => v.serverInfo?.capabilities?.includes(mw) === !0), o = qt((v) => v.sessions), c = H.useMemo(() => yw(o, n), [o, n]), [f, d] = H.useState({ sessionId: n, rows: [] }), p = a && r && i, g = H.useRef(!0);
  bt(() => (g.current = !0, () => {
    g.current = !1;
  }), []);
  const y = H.useCallback(() => {
    p && Ps(n).then((v) => {
      g.current && v && d({ sessionId: n, rows: v });
    });
  }, [p, n]);
  return bt(() => {
    if (!p) return;
    let v = !0, h;
    const S = setTimeout(() => {
      Ps(n).then((M) => {
        !v || !M || (d({ sessionId: n, rows: M }), M.some((N) => N.branch && !N.pr) && (h = setTimeout(() => void Ps(n).then((N) => {
          v && N && d({ sessionId: n, rows: N });
        }), gw)));
      });
    }, pw);
    return () => {
      v = !1, clearTimeout(S), clearTimeout(h);
    };
  }, [p, n, c]), { rows: p && f.sessionId === n ? f.rows : [], refresh: y };
}
const ww = "suggestions.v1", _w = 150, kw = 5e3, Sw = 12e4, yl = /* @__PURE__ */ new Map(), kc = /* @__PURE__ */ new Set();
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
    }, kw), Kt.send({ type: "suggestions.get", requestId: a, sessionId: n });
  });
}
const xl = /* @__PURE__ */ new Map(), lh = { outcome: "refused", reason: "Perch did not hear back, so it cannot say what happened. Look at the card before trying again." };
Kt.onMessage((n) => {
  n.type === "suggestion.act.result" && (xl.get(n.requestId)?.({ outcome: n.outcome, reason: n.reason, results: n.results }), xl.delete(n.requestId));
});
Kt.onConnectionChange((n) => {
  if (!n) for (const [a, r] of xl)
    xl.delete(a), r(lh);
});
function Ew(n) {
  const a = Qt();
  return new Promise((r) => {
    xl.set(a, r), setTimeout(() => {
      xl.delete(a) && r(lh);
    }, Sw), Kt.send({ type: "suggestion.act", requestId: a, ...n });
  });
}
function zw(n) {
  const a = qt((y) => y.connected), r = qt((y) => (y.sessions.find((v) => v.id === n)?.hostId ?? "local") === "local"), i = qt((y) => y.serverInfo?.capabilities?.includes(ww) === !0), o = qt((y) => JSON.stringify(y.sessions.filter((v) => v.parentSessionId === n).map((v) => [v.id, v.status, v.blocked ?? !1]))), [c, f] = H.useState({ sessionId: n, cards: [] }), d = a && r && i, p = H.useRef(!0);
  bt(() => (p.current = !0, () => {
    p.current = !1;
  }), []);
  const g = H.useCallback(() => {
    d && Um(n).then((y) => {
      p.current && y && f({ sessionId: n, cards: y });
    });
  }, [d, n]);
  return bt(() => {
    if (!d) return;
    let y = !0;
    const v = setTimeout(() => {
      Um(n).then((h) => {
        y && h && f({ sessionId: n, cards: h });
      });
    }, _w);
    return () => {
      y = !1, clearTimeout(v);
    };
  }, [d, n, o]), bt(() => {
    if (!d) return;
    const y = (v) => {
      v === n && g();
    };
    return kc.add(y), () => {
      kc.delete(y);
    };
  }, [d, n, g]), { cards: d && c.sessionId === n ? c.cards : [], refresh: g };
}
//! The native `attachments.ts`: staging a file is an upload to the core's HTTP endpoint, which the window's script
//! cannot make.
async function Nw(n, a) {
  throw new Error(`${a?.name ?? "This file"} cannot be attached in this window yet. Attach it from the CLI view.`);
}
function Tw(n) {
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
function Cw({ sessionId: n, providerId: a, terminalProviderId: r = a, caret: i = 0, listRef: o, find: c = null }) {
  const f = qt((rt) => rt.connected), d = zx(), p = Xx(n, a), g = Zx(p), { text: y, images: v } = g.draft, h = g.outbox, [S, M] = H.useState(0), N = H.useRef(y);
  N.current = y;
  const C = H.useRef(v);
  C.current = v;
  const G = H.useRef(null), E = H.useRef(null), D = qt((rt) => rt.sessions.find((yt) => yt.id === n)), X = qt((rt) => rt.activeHostId), Z = D?.hostId ?? X, F = D?.workspaceId, _ = D?.cwd, b = qt((rt) => D?.cwd ? rt.workspaceProjects.some((_t) => _t.id === D.projectId && Tw(_t)) ? "Quickchat" : D.cwd.replace(/\/+$/, "").split("/").pop() || D.cwd : ""), x = qt((rt) => Z === "local" ? rt.serverInfo?.capabilities : rt.workspaceCapabilitiesByHost[Z]), z = x?.includes("fs.links") === !0, k = x?.includes("agent.ui.options") === !0, { rows: T, refresh: q } = xw(n), $ = qt((rt) => rt.serverInfo?.capabilities?.includes("crew.actions.v1") === !0), { cards: R } = zw(n), { state: A } = fw(n), B = H.useMemo(() => z && F ? { workspaceId: F, hostId: Z } : void 0, [z, F, Z]), [J, L] = H.useState(null), [V, j] = H.useState(null), [W, at] = H.useState(!1), [lt, ut] = H.useState(!1), [ft, St] = H.useState(!1), [$t, gt] = H.useState(!1), [on, sn] = H.useState(!1), be = H.useRef(null);
  be.current = J;
  const [Me, cn] = H.useState(null), ma = Me ?? g.error, Ot = H.useCallback((rt) => {
    cn(rt), rt === null && $x(p);
  }, [p]), [$e, pa] = H.useState(null), [_l, Hn] = H.useState(0), [ha, un] = H.useState(!1), Zt = H.useRef(null), dn = H.useRef(null), Fe = () => dn.current ? yx(dn.current) : void 0;
  bt(() => {
    if (!f) {
      at(!1);
      return;
    }
    let rt = !1, yt = !1;
    L(null), Ot(null), at(!1), ut(!1), St(!1), un(!1);
    const _t = wx(n, a, (Pt) => {
      rt || L(Pt);
    }), Lt = xx(
      n,
      r,
      80,
      24,
      (Pt, qn) => {
        dn.current = Pt, yt = !qn.inputOwner;
      },
      () => {
      },
      (Pt, qn) => {
        rt || (j(Pt), at(qn));
      }
    );
    Zt.current = Lt;
    const Ee = Kt.onMessage((Pt) => {
      Pt.type === "terminal.exit" && Pt.terminalId === dn.current && !rt && (un(!0), at(!1), L(null), Ot("The CLI exited. Switch to CLI view to restart it."));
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
      rt = !0, _t(), Ee(), Lt.release(), Zt.current = null, dn.current = null;
    };
  }, [f, n, a, r, _l, Ot]), bt(() => {
    h && h.phase !== "sending" && Dm(J, h.text) > h.baseline && Is(p, h.operationId);
  }, [J, h, p]), bt(() => {
    if (h?.phase !== "delivered") return;
    const rt = setTimeout(() => Is(p, h.operationId), 8e3);
    return () => clearTimeout(rt);
  }, [h, p]);
  const Bn = H.useCallback((rt, yt = C.current) => {
    th(p, rt, yt) && (N.current = rt, C.current = yt);
  }, [p]), Un = W && !!J && !J.running && !J.blocked;
  bt(() => {
    !Un || E.current === p || (E.current = p, G.current = null, Dn({ type: "agent.ui.draft", requestId: Qt(), sessionId: n, providerId: a }).then((rt) => {
      if (rt.type !== "agent.ui.drafted" || !rt.text) return;
      G.current = rt.text;
      const yt = jx(N.current, rt.text);
      yt !== N.current && Bn(yt);
    }).catch(() => {
    }));
  }, [Un, p, n, a, Bn]);
  const Ba = tw({ text: y, caret: i, sessionId: n, providerId: a, enabled: f && W && !!J }), Ye = !!J && !J.running && J.messages.length > 0, Ae = nw(F, n, Z, Ye), vr = H.useCallback((rt) => new Promise((yt, _t) => {
    if (!Ae || !F) {
      _t(new Error("No turn to compare."));
      return;
    }
    const Lt = Qt(), Ee = Kt.onMessage((Pt) => {
      !("requestId" in Pt) || Pt.requestId !== Lt || (Ee(), Pt.type === "git.diff.result" ? yt(Pt.files) : _t(new Error("This change could not be loaded.")));
    });
    Kt.send(eh({ type: "git.diff", requestId: Lt, workspaceId: F, target: { kind: "compare", base: Ae.beforeRef, ...Ae.afterRef ? { head: Ae.afterRef } : {} }, path: rt }, Z));
  }), [Ae, F, Z]), yr = H.useRef(null), xr = lw({ sessionId: n, providerId: a, available: !!J?.canLoadOlder, list: o ?? yr, revision: J?.revision }), wr = rw(n, a, c, J?.revision, !!J?.transcript);
  async function _r(rt) {
    if (rt.length) {
      if (Z !== "local") {
        Ot("Attachments work for sessions on this computer only.");
        return;
      }
      Ot(null), M((yt) => yt + rt.length);
      for (const yt of rt)
        try {
          const _t = await Nw(n, yt);
          Bn(N.current, [...C.current, { ..._t, file: yt }]);
        } catch (_t) {
          Ot(_t.message);
        } finally {
          M((_t) => _t - 1);
        }
    }
  }
  async function ao() {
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
    const yt = Fe();
    if (yt === void 0 || lt || h?.phase === "sending" || !f || S || !N.current.trim() && !C.current.length) return;
    Ot(null), pa(null);
    const _t = await Jx(p, {
      sessionId: n,
      providerId: a,
      generation: yt,
      baseline: (Lt) => Dm(be.current, Lt),
      ...be.current?.running ? { delivery: Nx(d, rt) } : {},
      ...G.current ? { replaces: G.current } : {}
    });
    (_t.kind === "sent" || _t.kind === "command" || _t.kind === "unconfirmed") && (G.current = null), _t.kind === "command" && pa(_t.command);
  }
  async function lo(rt) {
    const yt = Fe();
    if (yt === void 0 || !f) return { ok: !1, reason: "Take control of this chat first" };
    try {
      const _t = await Dn({ type: "agent.ui.prompt", requestId: Qt(), sessionId: n, providerId: a, generation: yt, operationId: Qt(), text: rt });
      return _t.type === "agent.ui.result" && _t.accepted ? { ok: !0 } : { ok: !1, reason: "The CLI did not accept the message" };
    } catch (_t) {
      return { ok: !1, reason: _t.message };
    }
  }
  async function kr(rt) {
    const yt = be.current?.request, _t = Fe();
    if (!(!yt || _t === void 0 || $t || !f)) {
      gt(!0), Ot(null);
      try {
        await qm(Dn({ type: "agent.ui.answer", requestId: Qt(), sessionId: n, providerId: a, generation: _t, promptId: yt.id, key: rt }), "The CLI did not accept this answer."), Fx(p, { id: `${yt.id}:${Date.now()}`, title: yt.title, label: yt.options.find((Lt) => Lt.key === rt)?.label ?? rt });
      } catch (Lt) {
        Ot(Lt.message);
      } finally {
        gt(!1);
      }
    }
  }
  async function ro(rt, yt) {
    const _t = Fe();
    if (!(_t === void 0 || on || !f)) {
      sn(!0), Ot(null);
      try {
        const Lt = await Dn({ type: "agent.ui.option", requestId: Qt(), sessionId: n, providerId: a, generation: _t, option: rt, value: yt });
        if (Lt.type !== "agent.ui.option.result") throw new Error("The CLI did not answer.");
        Lt.outcome === "unconfirmed" && Ot("Sent, but the CLI did not show the change. Check it in CLI view.");
      } catch (Lt) {
        Ot(Lt.message);
      } finally {
        sn(!1);
      }
    }
  }
  async function Sl() {
    const rt = Fe();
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
    controlling: W,
    exited: ha,
    snapshot: J,
    error: ma,
    setError: Ot,
    inputElsewhere: !!V?.inputOwner && !W,
    canTakeControl: !!V && f && !lt && !ha,
    takingControl: lt,
    reconnect: () => Hn((rt) => rt + 1),
    hostId: Z,
    workspaceId: F,
    folder: _ ? { path: _, name: b } : null,
    fileLinks: B,
    whileWorking: d,
    draft: { text: y, images: v },
    outbox: h,
    receipts: g.receipts,
    uploading: S > 0,
    edit: Bn,
    send: kl,
    attach: _r,
    restoreUnconfirmed: () => Wx(p) ? (Ot(null), !0) : !1,
    dismissOutbox: (rt) => Is(p, rt),
    ranCommand: $e,
    dismissRanCommand: () => pa(null),
    takeControl: ao,
    answer: kr,
    answering: $t,
    stop: Sl,
    stopping: ft,
    options: k ? { changing: on, change: ro } : void 0,
    menu: { ...Ba, slashCommands: Pp("/", 1, a) !== null },
    family: {
      rows: T,
      refresh: q,
      act: $ ? (rt, yt, _t, Lt) => {
        const Ee = Fe();
        return Ee === void 0 ? Promise.resolve(ga) : vw({ sessionId: n, childSessionId: rt, action: yt, generation: Ee, ..._t ? { text: _t } : {} }, Lt);
      } : void 0
    },
    suggestions: {
      cards: R,
      sendHere: lo,
      act: (rt, yt) => {
        const _t = Fe();
        return _t === void 0 ? Promise.resolve(ga) : Ew({ sessionId: n, cardId: rt, generation: _t, ...yt });
      }
    },
    // Deliver and discard go under this chat's input lease, like typing in it; the mode needs none.
    inbound: { state: A, act: (rt) => uw({ sessionId: n, ...rt, generation: Fe() }) },
    lastTurn: Ae,
    loadTurnDiff: vr,
    older: xr,
    findHits: wr,
    openSession: (rt) => qt.getState().switchSession(rt)
  };
}
const Mw = 1500;
function Aw({ text: n, className: a, label: r = "Copy message", testId: i = "copy-message" }) {
  const [o, c] = H.useState(!1), f = H.useRef(void 0);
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
          c(!0), window.clearTimeout(f.current), f.current = window.setTimeout(() => c(!1), Mw);
        }, () => {
        });
      },
      className: Ht("flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-ui bg-transparent text-subtext-0 [border:0] hover:bg-surface-1 hover:text-fg focus-visible:bg-surface-1 focus-visible:text-fg", o && "text-green", a),
      children: o ? /* @__PURE__ */ P.jsx(Z1, {}) : /* @__PURE__ */ P.jsx(X1, {})
    }
  );
}
const rh = "flex w-full cursor-pointer flex-col items-start gap-[0.1rem] px-[0.75rem] py-[0.35rem] text-left [border:none] [transition:background_0.1s_ease] hover:bg-surface-0", jw = `${rh} bg-surface-0`, Ow = `${rh} bg-transparent`, ih = "text-[0.82rem] [font-family:var(--font-mono)]", Rw = `${ih} text-accent`, Dw = `${ih} text-fg`, Hw = "text-[0.72rem] text-subtext-0";
function Bw({ items: n, active: a, label: r, optionId: i, onPick: o, onHover: c }) {
  const f = H.useRef(null);
  return bt(() => {
    f.current?.scrollIntoView({ block: "nearest" });
  }, [a]), /* @__PURE__ */ P.jsx("div", { role: "listbox", "aria-label": r, "data-testid": "native-cli-menu", className: Ht("absolute inset-x-2 bottom-full z-10 mb-1 max-h-56 overflow-y-auto", br), children: n.map((d, p) => /* @__PURE__ */ P.jsxs(
    "button",
    {
      id: i(p),
      ref: p === a ? f : void 0,
      type: "button",
      role: "option",
      "aria-selected": p === a,
      className: p === a ? jw : Ow,
      onMouseDown: (g) => {
        g.preventDefault(), o(p);
      },
      onMouseEnter: () => c(p),
      children: [
        /* @__PURE__ */ P.jsx("span", { className: p === a ? Rw : Dw, children: d.label }),
        d.detail && /* @__PURE__ */ P.jsx("span", { className: Hw, children: d.detail })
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
const Uw = "1.3.0", oh = (n) => dt().subscribe?.(n) ?? (() => {
}), qw = wy;
function Lw() {
  return typeof globalThis.crypto?.randomUUID == "function" ? globalThis.crypto.randomUUID() : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (n) => {
    const a = Math.floor(Math.random() * 16);
    return (n === "x" ? a : a & 3 | 8).toString(16);
  });
}
const sh = globalThis.perch?.isMac !== !1, Sc = (n) => D1(n, dt().isMac !== !1), Gw = (n) => B1(n), Yw = ({ className: n, ...a } = {}) => Ht(q1(a), n), Vw = G1, ch = (n) => hc(n), Bi = Y1, Qw = gr, Kw = Up, Xw = (n) => gc[n].color, Zw = (n, a) => dt().shortcutFor?.(n, a) ?? null, uh = (n) => dt().shortcutLabel?.(n) ?? null, Jw = (n, a) => {
  const r = uh(a);
  return r ? `${n} (${r})` : n;
};
function Ww(n) {
  const a = Yc(), r = a?.quickchat?.path;
  return r?.startsWith("/") && (n === void 0 || n === a.hostId) ? r : void 0;
}
const no = (n, a) => dt().command(n, a ?? {}) !== !1, $w = (n, a, r) => dt().startSession?.(n, a, r), Fw = globalThis.perch?.pickFolder ? (n) => dt().pickFolder(n) : null;
function Xt(n) {
  const a = H.useRef(n);
  return a.current = n, H.useSyncExternalStore(oh, () => a.current(dt()));
}
const Yc = (n = {}) => Xt((a) => a.navigation({ showTerminals: !!n.showTerminals, sortByAttention: !!n.sortByAttention })), Iw = () => Xt((n) => n.hosts()), Pw = () => Xt((n) => n.sessionFolders());
function t4() {
  const n = Xt((a) => a.addProject?.() ?? e4);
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
const e4 = Object.freeze({ status: "idle" }), dh = "perch.lastAgentChoice", n4 = Object.freeze({ connected: !1, discovery: !1, state: "ready", choices: [] }), a4 = () => {
  const n = dt().storage?.getItem(dh);
  return n === "claude" || n === "codex" ? n : "claude";
}, l4 = Object.freeze({ items: [] });
function r4() {
  const n = Xt((a) => a.notifications?.() ?? l4);
  return H.useMemo(() => ({
    items: n.items ?? [],
    open: (a) => dt().command("notification.open", { id: a }),
    dismiss: (a) => dt().command("notification.dismiss", { id: a })
  }), [n]);
}
function i4(n) {
  const a = Xt((o) => o.agentChoices?.(n) ?? n4), [r, i] = H.useState(a4);
  return H.useMemo(() => ({
    connected: !!a.connected,
    discovery: !!a.discovery,
    choices: a.choices ?? [],
    lastChoice: r,
    state: a.state ?? "ready",
    error: a.state === "error" ? a.error : void 0,
    rememberChoice: (o) => {
      o !== "claude" && o !== "codex" || (dt().storage?.setItem(dh, o), i(o));
    },
    manage: () => dt().command("agents.manage", {})
  }), [a, r]);
}
function o4(n) {
  bt(() => dt().onRequest?.("add-project", n) ?? void 0, [n]);
}
function s4(n) {
  const a = n.map((r) => ({ id: r.id, parentSessionId: r.parentId, session: r }));
  return xy(a).map((r) => ({ session: r.session, nested: bc(r, a) }));
}
function c4({ id: n, plain: a, className: r }) {
  const i = Xt((g) => g.session(n));
  if (!i) return null;
  const o = i.state ?? yy(i), c = gc[o]?.color ?? gc.unknown.color, f = i.provider, d = f === "claude" || f === "claude-agent-teams" || f === "omp", p = a ? Ht("agent-mark", "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full leading-none", r) : Ht("agent-status-dot", `agent-status-dot--${o}`, "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-[1.5px] bg-panel-bg leading-none", r);
  return H.createElement(
    "span",
    { className: p, style: a ? void 0 : { borderColor: c }, "data-provider": f ?? "unknown", title: a ? f ?? "Agent" : `${f ?? "Agent"} · ${o}`, "aria-hidden": "true" },
    H.createElement("span", { className: Ht("inline-flex text-fg", d && "rounded-full bg-[#161616]") }, H.createElement(fh, { provider: f, size: 14 }))
  );
}
function fh({ provider: n, size: a = 14 }) {
  const r = dt().agentIcon?.(n, a) ?? null, i = r?.markup ?? '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="5" fill="currentColor"/></svg>';
  return H.createElement("svg", { width: a, height: a, "aria-hidden": "true", "data-agent-icon": n ?? "unknown", "data-perch-markup": i, ...r && r.tint === !1 ? { "data-perch-image": "true" } : {} });
}
const u4 = ({ children: n }) => H.createElement(H.Fragment, null, n);
function d4(n, a) {
  const r = H.useRef(a);
  return r.current = a, bt(() => {
    const i = dt();
    if (!i.openOverlay) throw new Error(`@perch/sdk: the host draws no overlays (perch.openOverlay), so ${n} cannot open`);
    const o = {};
    for (const [f, d] of Object.entries(r.current))
      o[f] = typeof d == "function" ? (...p) => r.current[f]?.(...p) : d;
    const c = i.openOverlay(n, o);
    return () => i.closeOverlay?.(c);
  }, [n]), null;
}
const fa = (n) => function(r) {
  return d4(n, r);
}, f4 = fa("session-menu"), m4 = fa("new-session-menu"), p4 = fa("confirm");
let mh = null;
const h4 = (n) => {
  mh = n;
};
function g4(n) {
  return H.createElement(mh ?? p4, n);
}
function b4({ className: n = Uc, ...a }) {
  return H.createElement(ty, { ...a, className: n });
}
let Ec = null;
const v4 = (n) => {
  Ec = n;
}, y4 = fa("folder-browser");
function x4(n) {
  return Ec ? H.createElement(Ec, { ...n, browse: (a) => dt().browse(n.hostId, a) }) : H.createElement(y4, n);
}
const w4 = fa("instructions"), _4 = fa("memory"), k4 = W1;
let Vc = null;
const S4 = (n) => {
  Vc = n;
};
function E4(n) {
  if (Vc) return H.createElement(N4, n);
  const { hostId: a, path: r, className: i } = n, o = H.useRef(null);
  return H.createElement(
    "button",
    {
      type: "button",
      ref: o,
      className: Ht("worktree-menu__btn", Up, i),
      "data-testid": `worktree-menu-${a}-${r}`,
      title: "New workspace (a git worktree)",
      "aria-label": "New workspace",
      "aria-expanded": !1,
      onClick: () => dt().openOverlay?.("worktree", { hostId: a, cwd: r, anchor: o.current?.getBoundingClientRect() })
    },
    H.createElement(qp, null)
  );
}
const ph = "Perch did not answer.";
function Ti(n) {
  return n ? n.type === "worktree.error" ? { error: n.message, dirty: !!n.dirty } : n.error ? { error: String(n.error) } : {} : { error: ph };
}
function z4(n, a, r = dt()) {
  const i = (o) => {
    for (const c of o ?? []) {
      if (c.path === a) return c;
      const f = i(c.children);
      if (f) return f;
    }
    return null;
  };
  for (const o of r.navigation({})?.projects ?? []) {
    if (o.hostId !== n) continue;
    const c = i(o.workspaces) ?? i(o.hidden);
    if (c) return c;
  }
  return null;
}
const Lm = 5 * 6e4;
function hh(n, a, r, i = dt()) {
  const o = Date.now() + Lm;
  let c = !1, f = () => {
  };
  const d = () => {
    c = !0, f(), clearTimeout(g);
  }, p = () => {
    if (!c) {
      if (Date.now() >= o) return d();
      z4(n, a, i) && (d(), i.startSession?.(n, a, r));
    }
  }, g = setTimeout(d, Lm);
  f = i.subscribe?.(p) ?? (() => {
  }), p();
}
function N4({ hostId: n, path: a, className: r, worktrees: i, request: o, parentChoices: c, emptyAgent: f, ...d }) {
  const [p, g] = H.useState(i), y = (z) => !!dt().coreCan?.(z, n), v = Yc(), h = `${n}:${a}`, S = H.useMemo(() => {
    if (Array.isArray(c)) return c;
    if (!y("workspace.nest")) return [];
    const z = v?.projects?.find((q) => q.hostId === n && q.repoPath === a), k = [], T = (q, $) => {
      for (const R of q ?? [])
        $ && k.push({ id: R.id, name: R.name, path: R.path }), T(R.children, !0);
    };
    return T(z?.workspaces, !1), k;
  }, [c, v, n, a]), M = n === "local" && y("worktree.job"), N = d.deleteSupported ?? y("worktree.delete"), C = d.startFromSupported ?? y("worktree.startFrom"), G = Xt((z) => z.emptyWorkspaceAgent?.() ?? void 0), E = f ?? G ?? void 0, D = Xt((z) => z.worktreeMenuRequest?.() ?? null), X = D?.projectKey === h ? D.nonce : null, Z = H.useMemo(() => o ?? (X == null ? null : D), [o, X]), [F, _] = H.useState(Z);
  bt(() => {
    Z && _(Z);
  }, [Z]);
  const b = H.useRef({});
  b.current = { background: M, deleteSupported: N };
  const x = H.useMemo(() => {
    const z = (k, T) => dt().ask(k, { hostId: n, repoPath: a, ...T });
    return {
      list: async () => {
        const k = await z("worktree.list", {});
        return k?.type === "worktree.list.result" && g({ worktrees: k.worktrees ?? [], defaultRoot: k.defaultRoot ?? "", baseRef: k.baseRef, refs: k.refs ?? [] }), Ti(k);
      },
      create: async ({ branch: k, newBranch: T, path: q, extra: $, agent: R }) => {
        const A = { branch: k, newBranch: !!T, path: q ?? null, name: $?.name ?? null, startFrom: $?.startFrom ?? null, parentWorkspaceId: $?.parentWorkspaceId ?? null }, { background: B } = b.current, J = await z(B ? "worktree.job.start" : "worktree.create", A), L = B ? "worktree.job.started" : "worktree.done";
        if (J?.type !== L) return { error: Ti(J).error ?? ph };
        const V = B ? J.job?.path : J.path;
        return R && V && hh(n, V, R), { background: B };
      },
      remove: async (k, T) => {
        const q = await z("worktree.remove", { path: k, force: !!T, deleteBranch: b.current.deleteSupported });
        return { ...Ti(q), preservedBranch: q?.type === "worktree.done" ? q.preservedBranch ?? void 0 : void 0 };
      },
      deleteBranch: async (k, T) => Ti(await z("worktree.branch.delete", { branch: k, expectedHead: T })),
      open: (k) => dt().startSession?.(n, k, "terminal"),
      // The window forgets the request; the screen keeps it until a newer one, as clearing it would re-run (and so
      // cancel) the screen's effect that a measurement put off until the next frame (`measured`).
      takeRequest: () => dt().takeWorktreeRequest?.()
    };
  }, [n, a]);
  return H.createElement(Vc, {
    hostId: n,
    cwd: a,
    projectKey: h,
    className: r,
    worktrees: p,
    background: M,
    startFromSupported: C,
    deleteSupported: N,
    parentChoices: S,
    emptyAgent: E,
    request: F,
    actions: x
  });
}
const T4 = (n, a) => {
  if (!dt().followPointer?.(n)) return;
  const r = a.items();
  for (const i of r) i.getBoundingClientRect();
  r[0]?.parentElement?.getBoundingClientRect(), A1(n, a);
}, C4 = () => Xt((n) => n.workspaceTabs());
let M4 = 0;
function A4({ text: n }) {
  const a = dt().markdown, r = H.useMemo(() => `chat-markdown-${++M4}`, []);
  Da(() => {
    a?.show(r, n ?? "");
  }, [r, n]), bt(() => () => a?.release(r), [r]);
  const { top: i, bottom: o } = F1(n);
  return H.createElement("div", { className: "message__markdown min-w-0", "data-testid": "chat-markdown", "data-perch-engine": "chat-markdown", "data-perch-key": r, style: i || o ? { marginTop: `${i}em`, marginBottom: `${o}em` } : void 0 });
}
let j4 = 0;
function O4({ path: n, content: a }) {
  const { source: r, truncated: i } = $1(a ?? ""), o = dt().markdown, c = H.useMemo(() => `markdown-${++j4}`, []);
  return Da(() => {
    o?.show(c, r);
  }, [c, r]), bt(() => () => o?.release(c), [c]), H.createElement(
    "div",
    { className: "min-h-0 min-w-0 flex-1 overflow-auto px-4 py-3 text-[0.8rem]", style: { display: "flex", flexDirection: "column" }, tabIndex: 0, role: "region", "aria-label": `Rendered preview of ${n}`, "data-testid": "workspace-markdown-preview" },
    i && H.createElement(
      "p",
      { role: "status", className: "mt-0 text-[0.7rem] text-yellow", "data-testid": "workspace-markdown-truncated" },
      `This document is large: only the first ${Oi.toLocaleString()} characters are rendered. Switch to Source to see all of it.`
    ),
    H.createElement(
      "div",
      { className: "message__markdown file-markdown", style: { display: "flex", flexDirection: "column", flex: "1 1 0%", minHeight: 0 } },
      H.createElement("div", { "data-perch-engine": "markdown", "data-perch-key": c, className: "min-h-0 min-w-0 flex-1" })
    )
  );
}
const R4 = fa("file-menu"), D4 = /* @__PURE__ */ new Map(), H4 = ["requestTree", "searchFiles", "openFile", "reloadFile", "requestPreview", "updateDraft", "saveFile", "overwriteFile", "setWrap"];
function B4(n, a = {}) {
  const r = Xt((h) => h.workspaceFiles(n)), i = !!a.git, o = r.git?.entries, c = H.useMemo(() => i && o?.length ? qy(o) : D4, [o, i]), f = r.trees?.[""]?.state === "ready", { isGit: d, ready: p } = r.git ?? {};
  bt(() => {
    i && d && p && f && dt().gitReview?.(n)?.statusState !== "loading" && dt().gitDo("refreshStatus", n).catch(() => {
    });
  }, [i, d, p, f, n]);
  const g = H.useMemo(() => Object.fromEntries(H4.map((h) => [h, (...S) => (dt().filesDo(h, n, ...S), null)])), [n]), y = Xt((h) => !!h.contextBridgeAvailable?.(n)), v = H.useMemo(() => y ? (h) => {
    if (h.kind !== "editor") return dt().askAgent(n, h);
    const S = dt().workspaceFiles(n)?.documents?.[h.path];
    return dt().askAgent(n, { ...h, dirty: S?.content !== S?.savedContent });
  } : void 0, [y, n]);
  return H.useMemo(() => ({
    workspace: r.workspace,
    connected: r.connected,
    trees: r.trees,
    documents: r.documents,
    previews: r.previews,
    search: r.search ?? void 0,
    wrap: r.wrap,
    git: { ...r.git, decorations: c },
    actions: g,
    askAgent: v
  }), [r, c, g, v]);
}
const U4 = () => Xt((n) => n.statusLine()), q4 = () => Xt((n) => n.zoom()), L4 = () => Xt((n) => n.paneLook()), G4 = () => Xt((n) => n.keybindings?.() ?? []), Y4 = Object.freeze({ usage: Object.freeze([]), updatedAt: 0, spend: null, redeemResult: null });
function V4(n) {
  const a = !!n?.keepFresh, r = Xt((o) => o.statusLine?.().connected ?? !1), i = Xt((o) => o.planUsage?.() ?? Y4);
  return bt(() => {
    if (!a || !r) return;
    let o;
    const c = () => {
      dt().command("usage.get"), o = setTimeout(c, 18e4);
    };
    return c(), () => clearTimeout(o);
  }, [a, r]), i;
}
const Q4 = () => dt().command("usage.get", { force: !0 }), K4 = (n) => dt().command("usage.redeemReset", { accountId: n }), X4 = () => no("app.zoom_reset"), Z4 = {
  focused: "bg-[color-mix(in_srgb,var(--text)_10%,var(--panel-bg))] hover:bg-[color-mix(in_srgb,var(--text)_10%,var(--panel-bg))] text-fg font-semibold",
  visible: "bg-transparent text-subtext-0 hover:bg-surface-0 hover:text-fg",
  hidden: "bg-transparent text-subtext-0 hover:bg-surface-0 hover:text-fg"
}, J4 = (n, a, r) => dt().beginTabDrag?.(n, a, r);
function W4(n) {
  bt(() => dt().onRequest?.("new-tab", n) ?? void 0, [n]);
}
const $4 = (n) => no("browser.open", { workspaceId: n }), F4 = (n, a) => no("file.open", { workspaceId: n, path: a }), I4 = () => null, P4 = () => null, t2 = fa("new-file"), e2 = [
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
], n2 = /* @__PURE__ */ new Set(["discardPreview", "commitPreview", "previewBatch", "sendBatch"]);
function a2(n) {
  const a = {};
  for (const r of e2)
    a[r] = (...i) => {
      const o = dt().gitDo(r, n, ...i);
      return n2.has(r) ? o.then((c) => c ?? null, () => null) : (o.catch?.((c) => console.error(`perch: ${r}: ${c?.message ?? c}`)), null);
    };
  return a;
}
function l2(n) {
  const a = Xt((i) => i.gitReview(n)), r = H.useMemo(() => a2(n), [n]);
  return H.useMemo(() => ({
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
function gh(n) {
  const { workspaceId: a } = n, r = `diff:${a}:${H.useId()}`, i = dt(), o = H.useRef(null);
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
  const c = Xt((p) => p.gitReview(a)).comments ?? [], f = H.useSyncExternalStore(oh, () => i.diff.seq(r)), d = H.useRef(n);
  return d.current = n, bt(() => {
    const p = d.current, g = (y) => c.find((v) => v.id === y);
    for (const y of i.diff.events(r))
      switch (y.type) {
        case "selectLine":
          p.onSelectLine?.(y.path, y.side, y.line, y.extend);
          break;
        case "addComment":
          p.onAddComment?.(y.path, y.side, y.line);
          break;
        case "askAgent":
          p.onAskAgent?.(y.path);
          break;
        case "toggleCollapsed":
          p.onToggleCollapsed?.(y.path);
          break;
        case "toggleViewed":
          p.onToggleViewed?.(y.path);
          break;
        case "editComment": {
          const v = g(y.commentId);
          v && p.onEditComment?.(v);
          break;
        }
        case "editBody":
          p.onEditBody?.(y.text);
          break;
        case "saveEdit": {
          const v = g(y.commentId);
          v && p.onSaveEdit?.(v);
          break;
        }
        case "cancelEdit":
          p.onCancelEdit?.();
          break;
        case "commentBody":
          p.onCommentBody?.(y.text);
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
          const v = g(y.commentId);
          v && p.onResolve?.(v);
          break;
        }
        case "delete": {
          const v = g(y.commentId);
          v && p.onDelete?.(v);
          break;
        }
      }
  }, [f, r]), H.createElement("div", { "data-perch-engine": "diff", "data-perch-key": r, "data-testid": "git-diff", className: n.className ?? "min-h-0 flex-1" });
}
gh.splitLayout = !0;
function r2(n) {
  return H.createElement(Ry, { ...n, perch: dt() });
}
function i2(n, a) {
  const r = n.selection(a);
  if (r) return r;
  const i = n.value(a), o = i.split(`
`).length - (i.endsWith(`
`) && i.length ? 1 : 0);
  return { text: i, startLine: 1, endLine: Math.max(1, o) };
}
function o2({ onGo: n, onClose: a }) {
  const [r, i] = H.useState(""), o = (c) => {
    c?.preventDefault?.();
    const [f, d] = r.split(":").map((p) => Number.parseInt(p, 10));
    Number.isFinite(f) ? n(f, Number.isFinite(d) ? d : 1) : a();
  };
  return H.createElement(
    "div",
    { className: "flex shrink-0 items-center gap-2 border-b border-border px-3 py-1 text-[0.75rem] text-subtext-0", "data-testid": "editor-goto" },
    H.createElement("label", { htmlFor: "perch-editor-goto" }, "Go to line"),
    H.createElement("input", {
      id: "perch-editor-goto",
      "data-testid": "editor-goto-line",
      autoFocus: !0,
      value: r,
      className: "min-w-0 flex-1 rounded border border-border bg-transparent px-1 text-text",
      onChange: (c) => i(c.target.value),
      onKeyDown: (c) => {
        c.key === "Escape" ? (c.preventDefault(), a()) : c.key === "Enter" && o(c);
      }
    }),
    H.createElement("button", { type: "button", className: gr, onClick: o }, "OK")
  );
}
function s2({ value: n, onChange: a, onSave: r, onCaret: i, readOnly: o, wrap: c, label: f, path: d, docKey: p, onAskAgent: g, ref: y }) {
  const v = dt().editor, h = H.useRef(null);
  h.current = { onChange: a, onSave: r, onCaret: i, onAskAgent: g };
  const [S, , M] = String(p).split("\0"), N = !!v && M !== void 0 && /^\d+$/.test(M), C = Xt((x) => N ? x.workspaceFiles(S)?.carets?.[p] ?? null : null);
  bt(() => {
    C && h.current.onCaret?.({ line: C.line, col: C.col });
  }, [C?.line, C?.col]);
  const G = H.useRef(n), [E, D] = H.useState(null), [X, Z] = H.useState(!1), F = () => {
    if (!v || !h.current.onAskAgent) return;
    const { text: x, startLine: z, endLine: k } = i2(v, p);
    h.current.onAskAgent(x, z, k);
  };
  if (H.useImperativeHandle(y, () => ({
    openGoto: () => Z(!0),
    focus: () => v?.focus(p),
    askAgent: F
  }), [p]), Da(() => {
    if (!v) return;
    v.open(p, { path: d, value: n, readonly: !!o, wrap: !!c, label: f }), G.current = n;
    const x = v.watch(p, (z) => {
      for (const k of z)
        if (k.type === "change") {
          const T = v.value(p);
          G.current = T, h.current.onChange?.(T);
        } else k.type === "caret" ? h.current.onCaret?.({ line: k.line, col: k.col }) : k.type === "save" ? h.current.onSave?.() : k.type === "goto" ? Z(!0) : k.type === "contextmenu" && D({ x: k.x, y: k.y });
    });
    return () => {
      x(), v.park(p);
    };
  }, [p]), bt(() => {
    !v || N || n === G.current || (G.current = n, v.setValue(p, n, { external: !0 }));
  }, [p, n]), bt(() => {
    v?.setReadonly(p, !!o);
  }, [p, o]), bt(() => {
    v?.setWrap(p, !!c);
  }, [p, c]), !v)
    return H.createElement("textarea", { className: "h-full min-h-0 w-full flex-1 bg-transparent font-mono text-text", "aria-label": f, value: n, readOnly: o, onChange: (x) => a?.(x.target.value) });
  const _ = (x) => () => {
    D(null), x(), v.focus(p);
  }, b = E ? !!v.selection(p) : !1;
  return H.createElement(
    "div",
    { className: "relative flex h-full min-h-0 min-w-0 flex-1 flex-col", "aria-label": f },
    X && H.createElement(o2, {
      onGo: (x, z) => {
        Z(!1), v.goTo(p, x, z), v.focus(p);
      },
      onClose: () => {
        Z(!1), v.focus(p);
      }
    }),
    H.createElement("div", { "data-perch-engine": "editor", "data-perch-key": p, className: "min-h-0 min-w-0 flex-1" }),
    E && H.createElement(ny, {
      x: E.x,
      y: E.y,
      readOnly: !!o,
      canUndo: v.canUndo(p),
      canRedo: v.canRedo(p),
      hasSelection: b,
      onClose: () => D(null),
      actions: {
        undo: _(() => v.undo(p)),
        redo: _(() => v.redo(p)),
        cut: _(() => v.cut(p)),
        copy: _(() => v.copy(p)),
        paste: _(() => v.paste(p)),
        selectAll: _(() => v.selectAll(p)),
        find: _(() => v.openSearch(p, !1)),
        replace: _(() => v.openSearch(p, !0)),
        gotoLine: () => {
          D(null), Z(!0);
        },
        ...g ? { askAgent: () => {
          D(null), F();
        } } : {}
      }
    })
  );
}
const c2 = Object.freeze({ pages: [], shownId: null, tabCount: 0 });
function u2(n) {
  const a = Xt((r) => r.browserPages?.(n) ?? c2);
  return H.useMemo(() => {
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
function d2({ pageId: n, active: a }) {
  const r = `drawer
${n}`;
  return bt(() => {
    a && dt().command("browser.focus", { key: r });
  }, [a, r]), H.createElement("div", {
    "data-perch-engine": "browser",
    "data-perch-key": r,
    "data-testid": "browser-page",
    style: { display: "flex", flex: "1 1 0%", minHeight: 0, minWidth: 0 }
  });
}
const A2 = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.defineProperty({
  __proto__: null,
  AgentIcon: fh,
  BrowserPage: d2,
  Chevron: Lc,
  CloseIcon: K1,
  CodeEditor: s2,
  ConfirmDialog: g4,
  CopyButton: Aw,
  Dialog: k4,
  DiffView: gh,
  EllipsisIcon: V1,
  FileAsset: r2,
  FileEntryMenu: R4,
  FileIcon: By,
  FolderBrowser: x4,
  GearIcon: Q1,
  GitMarker: Ly,
  HostStateDot: J1,
  InstructionsDialog: w4,
  Markdown: A4,
  MarkdownPreview: O4,
  MemoryDialog: _4,
  ModeSwitch: Xy,
  NewFilePrompt: t2,
  NewSessionMenu: m4,
  PageIcon: _y,
  PlusIcon: qp,
  QrCode: ex,
  Select: b4,
  SessionDot: c4,
  SessionMenu: f4,
  SettingRow: ax,
  SettingsGroup: nx,
  SettingsQuery: mr,
  SlashPopover: Bw,
  Slot: u4,
  Submenu: vy,
  Switch: lx,
  TabDragLayer: P4,
  TabMenu: I4,
  WorktreeMenu: E4,
  agentStateColor: Xw,
  anchoredPopoverStyle: qw,
  assetKind: Vp,
  beginReorderDrag: T4,
  beginTabDrag: J4,
  bindHost: I1,
  buttonClass: Vw,
  cn: Ht,
  drawConfirmationsInPlace: h4,
  drawFolderBrowserInPlace: v4,
  drawWorktreeInPlace: S4,
  formatPath: mx,
  ghostButton: Qw,
  glassClass: dx,
  iconButton: Kw,
  isMac: sh,
  keyLabel: Sc,
  menuDividerClass: Bi,
  menuItemClass: ch,
  menuPanel: br,
  nestSessions: s4,
  newId: Lw,
  openBrowserTab: $4,
  openFileTab: F4,
  pickFolder: Fw,
  redeemUsageReset: K4,
  refreshUsage: Q4,
  resetZoom: X4,
  rowActionClass: Yw,
  runCommand: no,
  segmentClass: Gw,
  settingsClass: ix,
  shortcutFor: Zw,
  shortcutLabel: uh,
  startPaneWhenReady: hh,
  startSession: $w,
  tabStateClass: Z4,
  tapButtonClass: fx,
  tip: Jw,
  useAddProject: t4,
  useAddProjectRequest: o4,
  useAgentChoices: i4,
  useBrowserPages: u2,
  useDismissOnOutsideClick: Yp,
  useGitReview: l2,
  useHome: Ww,
  useHostSnapshot: Xt,
  useHosts: Iw,
  useKeybindings: G4,
  useNativeChat: Cw,
  useNavigation: Yc,
  useNewTabRequest: W4,
  useNotifications: r4,
  usePaneLook: L4,
  usePlanUsage: V4,
  useResourceState: ux,
  useSessionFolders: Pw,
  useSettingsQuery: rx,
  useStatusLine: U4,
  useWorkspaceFiles: B4,
  useWorkspaceTabs: C4,
  useZoom: q4,
  version: Uw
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
const j2 = Object.keys(Qc);
function tc(n, a) {
  for (const [r, i] of Object.entries(a)) {
    const o = Qc[r];
    if (!o) throw new Error(`the description key ${r} has no GPUI builder`);
    i != null && (n = o(n, i));
  }
  return n;
}
const Oa = (n) => ({ clientX: n?.position?.x ?? 0, clientY: n?.position?.y ?? 0 }), zc = /* @__PURE__ */ new WeakSet(), Ui = /* @__PURE__ */ new WeakSet();
function Gm(n, a, r) {
  const i = n.pressed, o = Oa(r);
  return i && i.x === o.clientX && i.y === o.clientY ? i.id : a;
}
function f2(n, a, r, i) {
  if (n.name) return n.name;
  if (!(a.size || n.hover || n.focus || n.active || n.track_hover && Wi.has(n.group) || r || i)) return null;
  const o = n.meta?.attrs["data-testid"];
  return o ? `~${n.id}:${o}` : `~${n.id}`;
}
const bh = (n) => (n.children ?? []).some((a) => a.kind === "text" ? String(a.text ?? "").trim() !== "" : bh(a));
function m2(n) {
  const a = n.meta?.attrs;
  return a && (a.title || (n.meta.tag === "button" && a["aria-label"] && !bh(n) ? a["aria-label"] : "") || a["data-overflow-title"]) || "";
}
const vh = (n, a = !1) => (n.children ?? []).some((r) => r.kind === "text" ? !a || /\s/.test(String(r.text ?? "").trim()) : r.kind === "div" && r.style?.flex_direction !== "row" && r.style?.whitespace !== "nowrap" && vh(r, !0)), Ge = (n) => n.style?.display !== "hidden";
let Wi = /* @__PURE__ */ new Set(), fl = null, Ym = null, Vm = "nearest";
const O2 = 8;
let p2 = 0;
function h2(n, a, r) {
  const i = n.scrolls ?? (n.scroll ? [n.scroll] : []);
  if (!i.length) return null;
  const o = a.areas ??= /* @__PURE__ */ new Map();
  let c = o.get(r);
  if (!c) {
    const d = new Set([...o.values()].map((g) => g.scroll));
    let p = i.find((g) => !d.has(g));
    if (!p) {
      const [g, y] = [...o].reduce((v, h) => h[1].seen < v[1].seen ? h : v);
      o.delete(g), p = y.scroll, p.set_scroll_top?.(0);
    }
    c = { scroll: p, ids: [], seen: 0 }, o.set(r, c);
  }
  c.seen = ++p2;
  const f = a.document;
  return f.scrollArea || (f.itemBounds = (d) => {
    for (const p of o.values()) {
      const g = p.ids.indexOf(d);
      if (g >= 0) return p.scroll.item_bounds?.(g) ?? null;
    }
    return null;
  }, f.scrollArea = (d) => {
    const p = o.get(d)?.scroll.scroll_top?.();
    return p?.height ? p : null;
  }), c;
}
function yh(n, a) {
  for (const r of n.children ?? []) {
    if (r.kind === "text") continue;
    if (r.id === a) return [r];
    const i = yh(r, a);
    if (i.length) return [r, ...i];
  }
  return [];
}
let Nc = null;
const Qm = /* @__PURE__ */ new WeakMap();
function xh(n, a = /* @__PURE__ */ new Set()) {
  let r = Qm.get(n);
  if (!r) {
    r = /* @__PURE__ */ new Set();
    for (const { group: i, style: o } of n.group_hover ?? []) "display" in o && r.add(i);
    for (const i of n.children ?? []) if (i.kind !== "text") for (const o of xh(i)) r.add(o);
    Qm.set(n, r);
  }
  for (const i of r) a.add(i);
  return a;
}
let bn = null;
const g2 = (n, a, r, i, o, c, f) => `${+a}|${r}|${i.text_size}|${i.line_height}|${i.whitespace}|${i.text_ellipsis}|${+o}|${c ? `${c.group}|${c.color}` : ""}|${+zc.has(n)}|${+Ui.has(n)}|${f.get(n)?.flex_basis ?? ""}`, Km = /* @__PURE__ */ new WeakMap();
function wh(n) {
  let a = Km.get(n);
  return a === void 0 && (a = n.style.overflow_x === "scroll" || n.style.overflow_y === "scroll" || (n.children ?? []).some((r) => r.kind !== "text" && wh(r)), Km.set(n, a)), a;
}
function _h(n, a, r, i) {
  let o = b2(a.get(n), r.get(n));
  if (n.kind === "text") return o;
  for (const c of n.children ?? []) _h(c, a, r, i) || (o = !1);
  return o && i.add(n), o;
}
function b2(n, a) {
  if (n === a) return !0;
  if (!n || !a) return !1;
  const r = Object.keys(n);
  if (r.length !== Object.keys(a).length) return !1;
  for (const i of r) if (n[i] !== a[i]) return !1;
  return !0;
}
function Tc(n, a, r, i, o = !1, c = !1, f = null, d = {}, p = !1, g = /* @__PURE__ */ new Map(), y = null) {
  if (n.kind === "text") return g.get(n)?.text ?? n.text;
  const v = bn && !o && !wh(n) && !fl?.has(n.id) ? g2(n, c, f, d, p, y, g) : null;
  if (v !== null && bn.clean.has(n)) {
    const S = bn.from.get(n), M = S?.key === v ? a.reuse(S.id, bn.generation) : null;
    if (M)
      return bn.next.set(n, { id: M.__id, key: v }), M;
  }
  const h = v2(n, a, r, i, o, c, f, d, p, g, y);
  return v !== null && bn.next.set(n, { id: h.__id, key: v }), h;
}
function v2(n, a, r, i, o, c, f, d, p, g, y) {
  const v = zc.has(n);
  c ||= n.style.opacity === 0 || n.style.visibility === "invisible" || n.style.display === "hidden";
  const h = c && !!n.name;
  c && (n.name || n.range_name) && (n = { ...n, range_name: void 0, also: void 0 }), n.style.text_color !== void 0 && (y = null), f = n.style.text_color ?? f;
  const S = !!n.hover?.text_color && zh(n), M = n.group ?? (S ? `~g${n.id}` : null);
  S && (y = { group: M, color: n.hover.text_color }), d = { ...d };
  for (const R of ["text_size", "line_height", "whitespace", "text_ellipsis"]) n.style[R] !== void 0 && (d[R] = n.style[R]);
  const N = new Set(n.events ?? []), C = o ? { count: 0, hits: /* @__PURE__ */ new Set(), at: null } : !c && !n.pointer_none && n.style.position === "absolute" ? Nc : null, G = C ? C.count++ : -1;
  o && (Nc = C);
  let E;
  if (n.kind === "image" && !n.markup ? E = a.image(n.src) : E = a.div(), n.kind === "engine" && (E = E.child(i.engine ? i.engine(n.engine, n.key) : a.div())), n.markup && n.kind === "svg" && y && y.color !== f) {
    const { group: R, color: A } = y, B = () => a.div().absolute().top(0).left(0).size_full();
    E = E.child(B().group_hover(R, (J) => J.invisible()).child(i.icon(`~icon-${n.id}`, n.markup, f))).child(B().invisible().group_hover(R, (J) => J.visible()).child(i.icon(`~icon-${n.id}-hover`, n.markup, A)));
  } else n.markup && (E = E.child(i.icon(`~icon-${n.id}`, n.markup, n.kind === "svg" ? f : "")));
  const D = c ? "" : m2(n), X = f2(n, N, !!C, !!D);
  if (X && (E = E.id(X)), h && E.unprobed && (E = E.unprobed()), D && (E = E.tooltip(D, !n.meta.attrs.title && D === n.meta.attrs["data-overflow-title"])), n.measure && (E = E.measure(n.measure)), fl?.has(n.id) && !(n.children ?? []).some((R) => fl.has(R.id)) && (fl = null, E = E.reveal_in(Ym, Vm)), n.name && E.also_named) for (const R of n.also ?? []) E = E.also_named(R);
  E = tc(E, { ...n.style, ...g.get(n) });
  const Z = d.whitespace !== "nowrap" && !d.text_ellipsis;
  p && Z && n.style.flex_shrink !== 0 && n.style.min_w === void 0 && vh(n) && (E = E.min_w(0));
  for (const R of ["hover", "focus", "active"]) n[R] && (E = E[R]((A) => tc(A, n[R])));
  M && (E = E.group(M));
  for (const { group: R, style: A } of n.group_hover ?? []) {
    const { display: B, ...J } = A;
    Object.keys(J).length && (E = E.group_hover(R, (L) => tc(L, J)));
  }
  const F = (n.style.overflow_x === "scroll" || n.style.overflow_y === "scroll") && r.document ? h2(a, r, n.id) : null;
  if (F) {
    const { scroll: R } = F, A = r.document.scrollTarget;
    (A ? (n.children ?? []).filter(Ge).findIndex((L) => Eh(L, A.id)) : -1) >= 0 && (r.document.scrollTarget = null, fl = new Set(yh(n, A.id).map((L) => L.id)), Ym = R, Vm = r.document.scrollBlock), E = E.track_scroll(R), F.ids = (n.children ?? []).filter(Ge).map((L) => L.id);
    const J = r.document.scrollTo;
    J?.id === n.id && R.set_scroll_top && (r.document.scrollTo = null, R.set_scroll_top(J.top));
  }
  const _ = n.style.overflow_x === "scroll" || n.style.overflow_y === "scroll";
  n.style.overflow_x === "scroll" && n.meta.attrs["data-edge-fades"] !== void 0 && (E = E.edge_fades());
  const b = o && !n.pointer_none || n.blocks_pointer;
  if ((_ && Ui.has(n) || b) && (E = E.on_scroll_wheel((R, A) => A.stop_propagation?.())), _ && N.has("scroll") && (E = E.on_scroll_wheel((R, A) => {
    r.dispatch(n.id, "scroll", {}), A.notify();
  })), _ || Ui.has(n)) for (const R of n.children ?? []) R.kind !== "text" && Ui.add(R);
  n.kind === "input" && !n.disabled && (E = E.on_mouse_down("left", (R, A) => {
    R.bounds && r.setBounds(n.id, R.bounds), r.focus(n.id), A.notify();
  }));
  const x = n.kind === "input" ? n : n.meta?.tag === "label" ? Sh(n) : null;
  x && !x.disabled && /^(checkbox|radio)$/.test(x.input_type) && (E = E.on_click((R, A) => {
    A.stop_propagation?.(), r.toggle(x.id), A.notify();
  }));
  const z = ["click", "double_click", "context_menu", "mouse_down", "mouse_up"].some((R) => N.has(R));
  if (z || v) for (const R of n.children ?? []) R.kind !== "text" && zc.add(R);
  if (z && (E = E.on_mouse_down("left", (R, A) => {
    A.stop_propagation?.(), R.bounds && r.setBounds(n.id, R.bounds);
    const B = { ...Oa(R), button: 0, buttons: 1, detail: R.click_count }, J = Gm(r, n.id, R);
    r.pressed = null, r.dispatch(J, "pointerdown", { ...B, pointerType: "mouse" }), r.dispatch(J, "mousedown", B) && r.pressFocus?.(J), A.notify();
  }), E = E.on_mouse_down("right", (R, A) => {
    A.stop_propagation?.(), R.bounds && r.setBounds(n.id, R.bounds);
    const B = Gm(r, n.id, R);
    r.pressed = null, r.dispatch(B, "contextmenu", { ...Oa(R), button: 2 }), A.notify();
  }), E = E.on_mouse_up("left", (R, A) => {
    A.stop_propagation?.();
    const B = { ...Oa(R), button: 0 };
    r.dispatch(n.id, "pointerup", { ...B, pointerType: "mouse" }), r.dispatch(n.id, "mouseup", B), A.notify();
  }), E = E.on_click((R, A) => {
    r.dispatch(n.id, R.click_count === 2 && N.has("double_click") ? "dblclick" : "click", { detail: R.click_count, button: 0 }), A.notify();
  })), n.blocks_pointer && !z)
    for (const R of ["left", "right"]) E = E.on_mouse_down(R, (A, B) => B.stop_propagation?.());
  else if (v && !z)
    for (const R of ["left", "right"])
      E = E.on_mouse_down(R, (A) => {
        const B = Oa(A);
        (r.pressed?.x !== B.clientX || r.pressed?.y !== B.clientY) && (r.pressed = { id: n.id, x: B.clientX, y: B.clientY });
      });
  if (N.has("mouse_move") && (E = E.on_mouse_move((R) => {
    r.dispatch(n.id, "pointermove", { ...Oa(R), pointerType: "mouse" });
  })), n.track_hover && Wi.has(n.group) && (E = E.on_hover((R, A) => {
    r.hover(n.id, R), A.notify();
  })), C && (E = E.on_mouse_down_out((R, A) => {
    const B = Oa(R), J = `${B.clientX},${B.clientY}`;
    if (C.at !== J && (C.at = J, C.hits = /* @__PURE__ */ new Set()), C.hits.add(G), C.hits.size < C.count) return;
    C.at = null;
    const L = r.targetAt?.(B.clientX, B.clientY), V = L ? r.dispatchOutside : r.dispatch;
    V(L ?? r.document.body.id, "pointerdown", { ...B, pointerType: "mouse" }), V(L ?? r.document.body.id, "mousedown", B), A.notify();
  })), n.kind === "input" && !/^(checkbox|radio|range|color|file|select)$/.test(n.input_type)) {
    const R = n.value ? String(n.value) : String(n.placeholder ?? "");
    let A = a.div().whitespace_nowrap().overflow_x_hidden();
    const B = Ra(d);
    B && (A = A.h(B)), !n.value && f && (A = A.text_color(x2(f)));
    const J = n.input_type === "password" && n.value ? "•".repeat([...R].length) : R;
    if (n.caret) {
      const L = a.div().w(1).flex_none().bg(f ?? "#ffffff").loop("opacity", { from: 1, to: 0, period: 800, easing: "linear" });
      A = A.flex().flex_row(), A = n.value ? A.child(J).child(L) : R ? A.child(L.mr(-1)).child(R) : A.child(L.h(B ?? Math.round((d.text_size ?? 13) * 1.2))), E = E.child(A);
    } else R && (E = E.child(A.child(J)));
    n.field_w && (E = E.child(a.div().w(n.field_w).h(0))), n.input_type !== "textarea" && (E = E.flex().flex_col().justify_center());
  }
  const k = d.whitespace === "nowrap" ? Ra(d) : null, T = n.style.display === "flex" && !String(n.style.flex_direction ?? "row").startsWith("col");
  let q = !n.range_name;
  const $ = n.style.display === "flex" && String(n.style.flex_direction ?? "row").startsWith("col") && (n.style.h === void 0 || n.style.h === "auto") && typeof n.style.max_h == "number";
  for (const R of (n.children ?? []).filter(Ge)) {
    const A = R.style?.flex_basis;
    $ && R.style.flex_grow > 0 && (A === 0 || typeof A == "string" && A.endsWith("%")) && g.set(R, { ...g.get(R), flex_basis: "auto" });
    let B = Tc(R, a, r, i, !1, c, f, d, T && R.style?.position !== "absolute", g, y);
    const J = !q && (R.kind === "text" || !R.meta), L = R.kind === "text" ? g.get(R)?.h ?? k : null, V = R.kind === "text" ? g.get(R)?.w : void 0;
    if (J || L || V !== void 0) {
      let j = a.div();
      J && (j = j.id(n.range_name)), J && !T && n.style.display === "flex" && (j = j[`self_${y2[d.text_align] ?? "start"}`]().max_w("100%")), L && (j = j.h(L)), V !== void 0 && (j = j.w(V).flex_none().whitespace_nowrap()), B = j.child(B), q ||= J;
    }
    E = E.child(B);
  }
  return E;
}
const y2 = { center: "center", right: "end", end: "end" };
function x2(n) {
  const a = String(n);
  if (!/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(a)) return n;
  const r = a.length === 9 ? Number.parseInt(a.slice(7), 16) : 255;
  return `${a.slice(0, 7)}${Math.round(r / 2).toString(16).padStart(2, "0")}`;
}
const kh = /^(?:[!-,.-~]+|\S)$/u, Sh = (n) => {
  for (const a of n.children ?? []) {
    if (a.kind === "input" && /^(checkbox|radio)$/.test(a.input_type)) return a;
    const r = a.kind === "text" ? null : Sh(a);
    if (r) return r;
  }
  return null;
}, Eh = (n, a) => n.id === a || (n.children ?? []).some((r) => r.kind !== "text" && Eh(r, a)), zh = (n) => !!n.markup || (n.children ?? []).some((a) => a.kind !== "text" && zh(a));
function Ra(n) {
  const a = n.line_height;
  return typeof a == "string" && a.endsWith("px") ? Number.parseFloat(a) : typeof a == "number" && typeof n.text_size == "number" ? a * n.text_size : null;
}
function R2(n, a, r, i, o = 0, c = !1) {
  const f = [n.root, ...n.overlays];
  Wi = /* @__PURE__ */ new Set(), Nc = null;
  for (const S of f) xh(S, Wi);
  const d = /* @__PURE__ */ new Map();
  i.measure && k2(f, i.measure, d);
  const p = o > 0 ? N2(f, o, d) : /* @__PURE__ */ new Map();
  o > 0 && i.measure && w2(f, o, i.measure, p), E2(f, p), S2(f, p);
  for (const [S, M] of d) p.set(S, { ...p.get(S), ...M });
  const g = a.reuse && a.renderGeneration ? r.retained ??= { built: /* @__PURE__ */ new Map(), overrides: /* @__PURE__ */ new Map(), generation: -1 } : null, y = new Map(p);
  g && n.root && (bn = { from: g.built, generation: g.generation, clean: /* @__PURE__ */ new Set(), next: /* @__PURE__ */ new Map() }, _h(n.root, p, g.overrides, bn.clean));
  let v;
  try {
    v = a.div().relative().size_full().child(Tc(n.root, a, r, i, !1, !1, null, {}, !1, p)), g && Object.assign(g, { built: bn?.next ?? /* @__PURE__ */ new Map(), overrides: y, generation: a.renderGeneration() ?? -1 });
  } finally {
    bn = null, fl = null;
  }
  let h = c && n.overlays.length ? a.div().relative().size_full().window_layer() : v;
  for (const S of n.overlays) h = h.child(Tc(S, a, r, i, !0, !1, null, {}, !1, p));
  return h === v ? v : v.child(h);
}
function w2(n, a, r, i) {
  (Ci.scale !== a || Ci.measure !== r) && (Ci = { scale: a, measure: r, widths: /* @__PURE__ */ new WeakMap(), fonts: /* @__PURE__ */ new WeakMap(), keys: /* @__PURE__ */ new WeakMap(), visits: /* @__PURE__ */ new WeakMap() });
  const { widths: o, fonts: c, keys: f, visits: d } = Ci, p = [], g = (E, D) => i.set(E, { ...i.get(E), ...D }), y = (E, D) => {
    p.push(E, D), g(E, D);
  }, v = ["text_size", "font_weight", "font_family", "italic", "whitespace", "text_ellipsis"];
  function h(E, D, X) {
    if (E.kind === "text") {
      if (!(D.whitespace === "nowrap" || kh.test(E.text)) || D.text_ellipsis || X || typeof D.text_size != "number") return NaN;
      const T = r(E.text, { size: D.text_size, weight: D.font_weight ?? 400, family: D.font_family ?? ".SystemUIFont", italic: !!D.italic });
      return Number.isFinite(T) ? T : NaN;
    }
    if (!Ge(E) || E.kind === "input" || E.kind === "engine" || E.markup) return S(E);
    const Z = `${D.text_size}|${D.font_weight}|${D.font_family}|${D.italic}|${D.whitespace}|${D.text_ellipsis}|${+X}`;
    if (f.get(E) === Z && o.has(E)) return o.get(E);
    f.set(E, Z);
    const F = { ...D };
    for (const k of v) E.style[k] !== void 0 && (F[k] = E.style[k]);
    F.text_ellipsis = !!E.style.text_ellipsis, c.set(E, F);
    const _ = E.style, b = (E.children ?? []).filter(ln), x = b.map((k) => h(k, F, X || !!E.tabular));
    let z = S(E);
    if (!Number.isFinite(z) && _.w === void 0) {
      const k = b.map((q, $) => x[$] + (q.kind === "text" ? 0 : ct(q.style.ml) + ct(q.style.mr)));
      let T;
      b.length ? We(E) ? T = b.some((q) => q.kind !== "text" && q.style.flex_grow > 0) || _.flex_wrap === "wrap" ? NaN : k.reduce((q, $) => q + $, 0) + ct(_.gap_x) * (b.length - 1) : T = Math.max(...k) : T = 0, z = T + ct(_.pl) + ct(_.pr) + ct(_.border_l) + ct(_.border_r), typeof _.min_w == "number" && (z = Math.max(z, _.min_w)), typeof _.max_w == "number" && (z = Math.min(z, _.max_w));
    }
    return o.set(E, z), z;
  }
  const S = (E) => typeof E.style?.w == "number" ? E.style.w : NaN, M = () => ({ exact: 0, laid: 0 }), N = (E, D) => {
    if (!Number.isFinite(D))
      return Object.assign(E, M()), NaN;
    E.exact += D;
    const X = Math.round(E.exact * a + 1e-9) / a, Z = X - E.laid;
    return E.laid = X, Z;
  }, C = (E) => We(E) && E.style.flex_wrap !== "wrap" && (E.style.justify ?? "start") === "start";
  function G(E) {
    if (!E || E.kind === "text" || !Ge(E)) return;
    const D = f.get(E), X = d.get(E);
    if (X && D !== void 0 && X.key === D) {
      for (let _ = 0; _ < X.log.length; _ += 2)
        p.push(X.log[_], X.log[_ + 1]), g(X.log[_], X.log[_ + 1]);
      return;
    }
    const Z = p.length, F = (E.children ?? []).filter(ln);
    if (C(E) && F.length > 1) {
      const _ = ct(E.style.gap_x), b = M(), x = !(_ && F.some((z) => z.kind === "text" || !Number.isFinite(ct(z.style.ml))));
      y(E, { border_l: N(b, ct(E.style.border_l)), pl: N(b, ct(E.style.pl)) }), x && _ && y(E, { gap_x: 0 }), F.forEach((z, k) => {
        const T = (k && x ? _ : 0) + (z.kind === "text" ? 0 : ct(z.style.ml));
        if (z.kind === "text")
          T && Object.assign(b, M());
        else {
          const A = N(b, T);
          Number.isFinite(A) && y(z, { ml: A });
        }
        const q = z.kind === "text" ? c.get(E) ?? {} : null, $ = z.kind === "text" ? h(z, q, !!E.tabular) : o.get(z);
        if ((z.kind === "text" || !(z.style.flex_grow > 0)) && Number.isFinite($)) {
          const A = { w: N(b, $) };
          z.kind !== "text" && typeof z.style.w != "number" && z.style.min_w === void 0 && (A.whitespace = "nowrap", A.flex_shrink = 0), y(z, A);
        } else Object.assign(b, M());
        if (z.kind !== "text") {
          const A = N(b, ct(z.style.mr));
          Number.isFinite(A) && y(z, { mr: A });
        }
      });
    }
    for (const _ of E.children ?? []) _.kind !== "text" && G(_);
    D !== void 0 && d.set(E, { key: D, log: p.slice(Z) });
  }
  for (const E of n)
    E && (h(E, {}, !1), G(E));
}
let Ci = { scale: 0, measure: null };
const _2 = /(?<= +)(?=[^ ])|(?<=[\p{L}\p{N}]-)(?=[\p{L}\p{N}])/u;
function k2(n, a, r) {
  const i = ["text_size", "font_weight", "font_family", "italic", "line_height"], o = (y) => typeof y == "number" ? y : 0, c = (y, v) => v && $i(v) && !We(v) && y.style.position !== "absolute" && !["start", "center", "end"].includes(y.style.self) && !["start", "center", "end"].includes(v.style.items);
  Mi.measure !== a && (Mi = { measure: a, walks: /* @__PURE__ */ new WeakMap() });
  const f = [], d = (y, v) => {
    f.push(y, v), r.set(y, { ...r.get(y), ...v });
  }, p = (y, v, h, S) => {
    if (!y || y.kind === "text" || !Ge(y)) return;
    const M = `${h}|${+c(y, v)}|${S.text_size}|${S.font_weight}|${S.font_family}|${S.italic}|${S.line_height}`, N = Mi.walks.get(y);
    if (N?.key === M) {
      for (let G = 0; G < N.log.length; G += 2) d(N.log[G], N.log[G + 1]);
      return;
    }
    const C = f.length;
    g(y, v, h, S), Mi.walks.set(y, { key: M, log: f.slice(C) });
  }, g = (y, v, h, S) => {
    const M = y.style;
    let N = typeof M.w == "number" ? M.w : M.w === "100%" ? h : c(y, v) ? h - o(M.ml) - o(M.mr) : NaN;
    typeof M.max_w == "number" && (N = Math.min(N, M.max_w));
    const C = N - o(M.pl) - o(M.pr) - o(M.border_l) - o(M.border_r), G = { ...S };
    for (const D of i) M[D] !== void 0 && (G[D] = M[D]);
    const E = y.children ?? [];
    if (y.break_anywhere && Number.isFinite(C) && C > 0 && typeof G.text_size == "number" && E.length && E.every((D) => D.kind === "text")) {
      const D = { size: G.text_size, weight: G.font_weight ?? 400, family: G.font_family ?? ".SystemUIFont", italic: !!G.italic }, X = (_) => a(_.trimEnd(), D) <= C + 0.01;
      let Z = 0;
      for (const _ of E) {
        const b = [];
        for (const z of _.text.split(`
`)) {
          let k = "";
          for (const T of z.split(_2)) {
            if (X(k + T)) {
              k += T;
              continue;
            }
            k && b.push(k.trimEnd()), k = "";
            for (const q of T)
              k && !X(k + q) && (b.push(k), k = ""), k += q;
          }
          b.push(k.trimEnd());
        }
        const x = b.join(`
`);
        b.every((z) => !z || X(z)) ? x !== _.text && d(_, { text: x }) : Z = NaN, Z += b.length;
      }
      const F = Ra(G);
      Number.isFinite(Z) && F && M.h === void 0 && E.length === 1 && d(y, { h: Z * F + o(M.pt) + o(M.pb) + o(M.border_t) + o(M.border_b) });
    }
    for (const D of E) p(D, y, We(y) ? NaN : C, G);
  };
  for (const y of n) p(y, null, NaN, {});
}
let Mi = { measure: null };
function S2(n, a) {
  const r = (i, o) => {
    if (!i || i.kind === "text" || !Ge(i)) return;
    const c = i.style, f = c.position === "absolute" ? c.w === void 0 && (c.left === void 0 || c.right === void 0) : o && typeof c.w != "number";
    if (f && We(i))
      for (const d of i.children ?? []) {
        const p = d.kind === "text" ? void 0 : d.style.flex_basis;
        d.kind !== "text" && d.style.flex_grow > 0 && (p === 0 || typeof p == "string" && p.endsWith("%")) && a.set(d, { ...a.get(d), flex_basis: "auto" });
      }
    for (const d of i.children ?? []) r(d, f);
  };
  for (const i of n) r(i, !1);
}
function E2(n, a) {
  const r = a.heights ?? /* @__PURE__ */ new Map(), i = (p) => r.get(p), o = (p) => {
    const g = i(p);
    if (Number.isFinite(g)) return g;
    if (p.kind === "text" || !Ge(p)) return 0;
    const y = p.style, v = typeof y.min_h == "number" ? y.min_h : 0, h = (p.children ?? []).filter(ln), S = h.map((C) => o(C) + (C.kind === "text" ? 0 : Math.max(0, ct(C.style.mt) || 0) + Math.max(0, ct(C.style.mb) || 0))), M = h.length ? We(p) ? Math.max(...S) : S.reduce((C, G) => C + G, 0) + (y.display === "flex" ? (ct(y.gap_y) || 0) * (h.length - 1) : 0) : 0, N = [y.pt, y.pb, y.border_t, y.border_b].reduce((C, G) => C + (ct(G) || 0), 0);
    return Math.max(v, M + N);
  }, c = (p) => !(p.children ?? []).filter(ln).length || We(p) ? NaN : o({ ...p, style: { ...p.style, h: void 0, max_h: void 0, min_h: void 0 } }), f = (p, g) => {
    const y = p.style;
    if (typeof y.h == "number") return y.h;
    if (typeof y.max_h == "number") return y.max_h;
    if (!g || !$i(g) || We(g)) return NaN;
    const v = g.style, h = typeof v.h == "number" ? v.h : typeof v.max_h == "number" ? v.max_h : NaN, S = (g.children ?? []).filter(ln);
    let M = 0;
    for (const C of S) {
      if (C === p) continue;
      const G = i(C);
      if (!Number.isFinite(G)) return NaN;
      M += G + (C.kind === "text" ? 0 : ct(C.style.mt) + ct(C.style.mb));
    }
    const N = v.display === "flex" ? ct(v.gap_y) * Math.max(0, S.length - 1) : 0;
    return h - ct(v.pt) - ct(v.pb) - ct(v.border_t) - ct(v.border_b) - M - N - ct(y.mt) - ct(y.mb);
  }, d = (p, g) => {
    if (!(!p || p.kind === "text" || !Ge(p))) {
      if (p.scrollbar > 0 && p.style.overflow_y === "scroll") {
        const y = c(p), v = f(p, g);
        Number.isFinite(y) && Number.isFinite(v) && y > v + 0.01 && a.set(p, { ...a.get(p), pr: ct(p.style.pr) + p.scrollbar });
      }
      for (const y of p.children ?? []) d(y, p);
    }
  };
  for (const p of n) d(p, null);
}
const z2 = ["text_size", "line_height", "whitespace", "text_ellipsis"], ct = (n) => n == null ? 0 : typeof n == "number" ? n : NaN, $i = (n) => n.style.display === "flex" ? n.style.flex_direction === "col" : !0, We = (n) => n.style.display === "flex" && (n.style.flex_direction ?? "row") === "row", ln = (n) => n.kind === "text" || Ge(n) && n.style.position !== "absolute";
function N2(n, a, r = /* @__PURE__ */ new Map()) {
  const i = [...r.values()].map((b) => b.h ?? "").join(",");
  (Ai.scale !== a || Ai.brokenKey !== i) && (Ai = { ...Nh(a), brokenKey: i });
  const { heights: o, texts: c, textKeys: f, visits: d, places: p } = Ai, g = /* @__PURE__ */ new Map(), y = [], v = (b, x) => {
    const z = g.get(b);
    g.set(b, z ? { ...z, ...x } : x);
  }, h = (b, x) => {
    let z = null;
    for (const k in x)
      Number.isFinite(x[k]) && ((z ??= {})[k] = x[k]);
    z && (y.push(b, z), v(b, z));
  }, S = (b) => {
    for (let x = 0; x < b.length; x += 2)
      y.push(b[x], b[x + 1]), v(b[x], b[x + 1]);
  };
  function M(b, x) {
    if (b.kind === "text") return x.whitespace === "nowrap" || kh.test(b.text) ? Ra(x) ?? NaN : NaN;
    const z = `${x.text_size}|${x.line_height}|${x.whitespace}|${x.text_ellipsis}`;
    if (f.get(b) === z && o.has(b)) return o.get(b);
    let k = x;
    for (const A of z2) b.style[A] !== void 0 && b.style[A] !== k[A] && (k === x && (k = { ...x }), k[A] = b.style[A]);
    f.set(b, z), c.set(b, k);
    const T = b.style, q = (b.children ?? []).filter(ln), $ = q.map((A) => M(A, k));
    let R;
    if (r.get(b)?.h !== void 0) R = r.get(b).h;
    else if (T.h !== void 0 && T.h !== "auto") R = ct(T.h);
    else if (b.kind === "engine") R = NaN;
    else if (b.kind === "input")
      R = (b.input_type === "textarea" || b.input_type === "select" ? NaN : Ra(k) ?? NaN) + ct(T.pt) + ct(T.pb) + ct(T.border_t) + ct(T.border_b), T.min_h !== void 0 && (R = Math.max(R, ct(T.min_h)));
    else {
      const A = q.map((J, L) => (J.kind === "text" ? 0 : ct(J.style.mt) + ct(J.style.mb)) + $[L]);
      let B;
      if (We(b)) B = T.flex_wrap === "wrap" ? NaN : T.items === "baseline" ? C(q, $, k) : Math.max(0, ...A);
      else if ($i(b)) {
        const J = q.some((V) => V.kind !== "text" && (V.style.flex_grow > 0 || V.style.flex_basis !== void 0)), L = T.display !== "flex" && q.some((V) => V.kind !== "text" && (ct(V.style.mt) || ct(V.style.mb)));
        B = J || L ? NaN : A.reduce((V, j) => V + j, 0) + (T.display === "flex" ? ct(T.gap_y) * Math.max(0, q.length - 1) : 0);
      } else B = NaN;
      R = B + ct(T.pt) + ct(T.pb) + ct(T.border_t) + ct(T.border_b), T.min_h !== void 0 && (R = Math.max(R, ct(T.min_h))), T.max_h !== void 0 && (R = Math.min(R, ct(T.max_h)));
    }
    return o.set(b, R), R;
  }
  const N = (b) => (Ra(b) - (dr + gp) * b.text_size) / 2 + dr * b.text_size;
  function C(b, x, z) {
    let k = 0, T = 0;
    for (const [q, $] of b.entries()) {
      const R = $.kind === "text" ? z : c.get($);
      if (!($.kind === "text" || ($.children ?? []).filter(ln).every((L) => L.kind === "text")) || !Number.isFinite(x[q]) || typeof R.text_size != "number") return NaN;
      const B = $.kind === "text" ? {} : $.style, J = ct(B.mt) + ct(B.border_t) + ct(B.pt) + N(R);
      k = Math.max(k, J), T = Math.max(T, ct(B.mt) + x[q] + ct(B.mb) - J);
    }
    return k + T;
  }
  const G = () => ({ exact: 0, laid: 0 }), E = (b, x) => {
    if (!Number.isFinite(x))
      return Object.assign(b, G()), NaN;
    b.exact += x;
    const z = Math.round(b.exact * a + 1e-9) / a, k = z - b.laid;
    return b.laid = z, k;
  };
  function D(b) {
    if (b.kind === "text" || !Ge(b)) return;
    const x = f.get(b), z = d.get(b);
    if (z && x !== void 0 && z.key === x) return S(z.log);
    const k = y.length;
    for (const T of (b.children ?? []).filter((q) => q.kind !== "text" && Ge(q) && q.style.position === "absolute")) D(T);
    if ($i(b) && !We(b)) {
      const T = G();
      h(b, { border_t: E(T, ct(b.style.border_t)), pt: E(T, ct(b.style.pt)) }), X(b, T);
    } else for (const T of (b.children ?? []).filter(ln)) T.kind !== "text" && D(T);
    x !== void 0 && d.set(b, { key: x, log: y.slice(k) });
  }
  function X(b, x) {
    const z = (b.children ?? []).filter(ln), k = b.style.display === "flex" ? ct(b.style.gap_y) : 0;
    if (k && z.some((T) => T.kind === "text")) {
      for (const T of z) T.kind !== "text" && D(T);
      return !1;
    }
    return k && h(b, { gap_y: 0 }), z.forEach((T, q) => {
      if (T.kind === "text") {
        const $ = M(T, c.get(b) ?? {});
        Number.isFinite($) ? h(T, { h: E(x, $) }) : Object.assign(x, G());
        return;
      }
      if (h(T, { mt: E(x, (q ? k : 0) + ct(T.style.mt)) }), Number.isFinite(o.get(T))) F(T, x);
      else if (Z(T)) {
        const $ = T.style;
        h(T, { border_t: E(x, ct($.border_t)), pt: E(x, ct($.pt)) }), h(T, { pb: E(x, ct($.pb)), border_b: E(x, ct($.border_b)) });
      } else
        D(T), Object.assign(x, G());
      h(T, { mb: E(x, ct(T.style.mb)) });
    }), !0;
  }
  function Z(b) {
    const x = b.style, z = (b.children ?? []).filter(ln), k = Ra(c.get(b) ?? {});
    return b.kind === "div" && !We(b) && z.length > 0 && z.every((T) => T.kind === "text") && Number.isInteger(k) && [x.h, x.min_h, x.max_h].every((T) => T === void 0 || T === "auto");
  }
  function F(b, x) {
    const z = `${f.get(b)}|${Math.round((x.exact - x.laid) * 1e6)}`, k = p.get(b);
    if (k && k.key === z) {
      S(k.log), x.exact += k.exact, x.laid += k.laid;
      return;
    }
    const T = y.length, [q, $] = [x.exact, x.laid];
    _(b, x), p.set(b, { key: z, log: y.slice(T), exact: x.exact - q, laid: x.laid - $ });
  }
  function _(b, x) {
    const z = b.style;
    for (const R of (b.children ?? []).filter((A) => A.kind !== "text" && Ge(A) && A.style.position === "absolute")) D(R);
    const k = x.laid, T = x.exact;
    h(b, { border_t: E(x, ct(z.border_t)), pt: E(x, ct(z.pt)) });
    const q = z.h !== void 0 && z.h !== "auto" || r.get(b)?.h !== void 0, $ = o.get(b) - ct(z.pt) - ct(z.pb) - ct(z.border_t) - ct(z.border_b);
    if (b.kind === "input")
      q || E(x, $);
    else if (We(b) || q && (z.justify ?? "start") !== "start") {
      for (const R of (b.children ?? []).filter(ln)) R.kind !== "text" && D(R);
      q || E(x, $);
    } else !X(b, x) && !q && E(x, $);
    if (q) {
      x.exact = T + o.get(b), x.laid = Math.round(x.exact * a + 1e-9) / a, h(b, { h: x.laid - k });
      return;
    }
    h(b, { pb: E(x, ct(z.pb)), border_b: E(x, ct(z.border_b)) }), h(b, { h: x.laid - k });
  }
  for (const b of n)
    M(b, {}), D(b);
  return Object.defineProperty(g, "heights", { value: o }), g;
}
const Nh = (n) => ({ scale: n, heights: /* @__PURE__ */ new WeakMap(), texts: /* @__PURE__ */ new WeakMap(), textKeys: /* @__PURE__ */ new WeakMap(), visits: /* @__PURE__ */ new WeakMap(), places: /* @__PURE__ */ new WeakMap() });
let Ai = Nh(0);
const D2 = { sidebar: [{ name: "sidebar-root", selector: "aside.sidebar" }, { name: "sidebar-content", selector: "aside.sidebar > div:first-child" }, { name: "host-switcher", selector: '[data-testid="host-switcher"]' }, { name: "host-chip", selector: '[data-testid="host-switcher"] > div' }, { name: "host-badge", selector: ".sidebar__env-badge" }, { name: "host-name", selector: ".sidebar__env-host" }, { name: "host-meta", selector: '[data-testid="host-switcher"] > div > div:first-child > span:nth-child(3)' }, { name: "host-line", selector: ".sidebar__env-cwd" }, { name: "host-caret", selector: '[data-testid="host-switcher"] > span[aria-hidden="true"]' }, { name: "new-session-button", selector: 'button[data-testid^="new-session-"]', key: { self: !0, attr: "data-testid", strip: "new-session-" } }, { name: "new-session-icon", selector: 'button[data-testid^="new-session-"] > svg' }, { name: "new-session-label", selector: 'button[data-testid^="new-session-"]', textRange: !0 }, { name: "new-session-shortcut", selector: 'button[data-testid^="new-session-"] > span' }, { name: "overview", selector: '[data-testid="workspace-overview"]' }, { name: "overview-header", selector: '[data-testid="workspace-overview"] > div:first-child' }, { name: "overview-title", selector: '[data-testid="workspace-overview"] > div:first-child > div:first-child > span:first-child' }, { name: "needs-you-button", selector: '[data-testid="workspace-needs-you"]' }, { name: "organize-button", selector: '[data-testid="workspace-organize"]' }, { name: "organize-icon", selector: '[data-testid="workspace-organize"] > svg' }, { name: "add-project-button", selector: '[data-testid="workspace-add-project"]' }, { name: "add-project-icon", selector: '[data-testid="workspace-add-project"] > svg' }, { name: "add-project-label", selector: '[data-testid="workspace-add-project"]', textRange: !0 }, { name: "project-list", selector: '[data-testid="project-list"]' }, { name: "project", selector: ".workspace-project", key: { self: !0, attr: "data-testid", strip: "workspace-project-" } }, { name: "project-header", selector: ".workspace-project > div:first-child", key: { closest: ".workspace-project", attr: "data-testid", strip: "workspace-project-" } }, { name: "project-toggle", selector: '[data-testid^="project-toggle-"]', key: { self: !0, attr: "data-testid", strip: "project-toggle-" } }, { name: "project-chevron", selector: '[data-testid^="project-toggle-"] > svg:not([data-testid])', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-folder-icon", selector: '[data-testid="project-folder-icon"]', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-name", selector: '[data-testid^="project-toggle-"] strong', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-branch", selector: '[data-testid^="project-toggle-"] > span.whitespace-nowrap', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-dirty-mark", selector: '[data-testid^="project-toggle-"] > span[title="Uncommitted changes"]', key: { closest: '[data-testid^="project-toggle-"]', attr: "data-testid", strip: "project-toggle-" } }, { name: "project-rollup", selector: '[data-testid^="project-rollup-"]', key: { self: !0, attr: "data-testid", strip: "project-rollup-" } }, { name: "project-rollup-badge", selector: '[data-testid^="project-rollup-"] > span', key: { closest: '[data-testid^="project-rollup-"]', attr: "data-testid", strip: "project-rollup-" } }, { name: "project-menu-button", selector: '[data-testid^="workspace-project-menu-"]', key: { self: !0, attr: "data-testid", strip: "workspace-project-menu-" } }, { name: "project-add-button", selector: ".workspace-project > div:first-child .worktree-menu__btn", key: { closest: ".workspace-project", attr: "data-testid", strip: "workspace-project-" } }, { name: "project-workspaces", selector: ".workspace-project__workspaces", key: { closest: ".workspace-project", attr: "data-testid", strip: "workspace-project-" } }, { name: "workspace", selector: '[data-testid="workspace-tree-root"] [data-testid^="workspace-entry-"]', key: { self: !0, attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-button", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-icon", selector: '[data-testid="workspace-tree-root"] [data-testid="workspace-checkout-icon"]', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-name", selector: '[data-testid="workspace-tree-root"] strong[title="Double-click to rename"]', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-branch", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button > span.items-baseline > span', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-dirty-mark", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button > span[title="Uncommitted changes"]', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "workspace-pinned-label", selector: '[data-testid="workspace-tree-root"] button.workspace-entry__button > span.shrink-0:not([title])', key: { closest: '[data-testid^="workspace-entry-"]', attr: "data-testid", strip: "workspace-entry-" } }, { name: "hidden-worktrees-button", selector: '[data-testid^="workspace-hidden-"]', key: { self: !0, attr: "data-testid", strip: "workspace-hidden-" } }, { name: "session-row", selector: 'div[class~="group/row"]', key: { find: 'button[data-testid^="workspace-session-"]:not([data-testid^="workspace-session-close-"])', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-button", selector: 'button[data-testid^="workspace-session-"]:not([data-testid^="workspace-session-close-"])', key: { self: !0, attr: "data-testid", strip: "workspace-session-" } }, { name: "session-mark", selector: ".agent-mark", key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-mark-icon", selector: ".agent-mark > span > *", key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-title", selector: 'button[data-testid^="workspace-session-"] > span.whitespace-nowrap', key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "status-row-title", selector: "button[data-session] span.truncate:not([data-testid])", key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "status-row-detail", selector: '[data-testid="status-row-detail"]', key: { closest: 'button[data-testid^="workspace-session-"]', attr: "data-testid", strip: "workspace-session-" } }, { name: "session-state-badge", selector: '[data-testid^="session-state-"]', key: { self: !0, attr: "data-testid", strip: "session-state-" } }, { name: "session-menu-button", selector: '[data-testid^="session-menu-button-"]', key: { self: !0, attr: "data-testid", strip: "session-menu-button-" } }, { name: "session-fold-button", selector: '[data-testid^="session-fold-"]', key: { self: !0, attr: "data-testid", strip: "session-fold-" } }, { name: "session-elbow", selector: '[data-testid^="session-elbow-"]', key: { self: !0, attr: "data-testid", strip: "session-elbow-" } }, { name: "session-rollup", selector: '[data-testid^="session-rollup-"]', key: { self: !0, attr: "data-testid", strip: "session-rollup-" } }, { name: "chats", selector: '[data-testid="workspace-chats"]' }, { name: "chats-header", selector: '[data-testid="workspace-chats"] > div:first-child' }, { name: "chats-toggle", selector: '[data-testid="workspace-chats-collapse"]' }, { name: "chats-label", selector: '[data-testid="workspace-chats-collapse"]', textRange: !0 }, { name: "chats-chevron", selector: '[data-testid="workspace-chats-collapse"] > svg' }, { name: "chats-menu-button", selector: '[data-testid="workspace-chats-menu"]' }, { name: "chats-new-button", selector: '[data-testid="workspace-chats-new"]' }, { name: "chats-new-icon", selector: '[data-testid="workspace-chats-new"] > svg' }, { name: "status-view", selector: '[data-testid="workspace-status-view"]' }, { name: "status-section", selector: '[data-testid^="status-section-"]:not([data-testid^="status-section-title-"])', key: { self: !0, attr: "data-testid", strip: "status-section-" } }, { name: "status-heading", selector: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', key: { self: !0, attr: "data-testid" } }, { name: "status-heading-dot", selector: '[data-testid^="status-section-title-"] > span:first-child, [data-testid="status-no-sessions-title"] > span:first-child', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-heading-label", selector: '[data-testid^="status-section-title-"] > span:nth-child(2), [data-testid="status-no-sessions-title"] > span:nth-child(2)', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-heading-count", selector: '[data-testid^="status-section-title-"] > span[aria-label], [data-testid="status-no-sessions-title"] > span[aria-label]', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-heading-note", selector: '[data-testid^="status-section-title-"] > span.truncate, [data-testid="status-no-sessions-title"] > span.truncate', key: { closest: '[data-testid^="status-section-title-"], [data-testid="status-no-sessions-title"]', attr: "data-testid" } }, { name: "status-project", selector: 'div[data-testid^="status-project-"]', key: { self: !0, attr: "data-testid", strip: "status-project-" } }, { name: "status-project-header", selector: 'div[data-testid^="status-project-"] > div:first-child', key: { closest: 'div[data-testid^="status-project-"]', attr: "data-testid", strip: "status-project-" } }, { name: "status-project-icon", selector: 'div[data-testid^="status-project-"] > div:first-child > svg', key: { closest: 'div[data-testid^="status-project-"]', attr: "data-testid", strip: "status-project-" } }, { name: "status-project-title", selector: '[data-testid="status-project-title"]', key: { closest: 'div[data-testid^="status-project-"]', attr: "data-testid", strip: "status-project-" } }, { name: "status-empty-project", selector: '[data-testid^="status-empty-project-"]', key: { self: !0, attr: "data-testid", strip: "status-empty-project-" } }, { name: "status-empty-project-icon", selector: '[data-testid^="status-empty-project-"] > button:first-child > svg', key: { closest: '[data-testid^="status-empty-project-"]', attr: "data-testid", strip: "status-empty-project-" } }, { name: "status-empty-project-title", selector: '[data-testid^="status-empty-project-"] > button > span.whitespace-nowrap', key: { closest: '[data-testid^="status-empty-project-"]', attr: "data-testid", strip: "status-empty-project-" } }, { name: "settings-bar", selector: "aside.sidebar > div:last-child" }, { name: "settings-gear", selector: '[data-testid="settings-gear"]' }, { name: "settings-gear-icon", selector: '[data-testid="settings-gear"] > svg' }], tabs: [{ name: "tab-strip", selector: '[data-testid="tab-bar"]' }, { name: "tab-slot", selector: "[data-tab-entry]", key: { self: !0, attr: "data-tab-entry" } }, { name: "tab-separator", selector: '[data-testid="tab-separator"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab", selector: "button.tab-bar__tab", key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-icon", selector: 'button.tab-bar__tab > span[aria-hidden="true"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-icon-glyph", selector: 'button.tab-bar__tab > span[aria-hidden="true"] > *', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-label", selector: "button.tab-bar__tab span.truncate", key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-dirty", selector: 'button.tab-bar__tab span[aria-label="unsaved changes"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-stack-count", selector: '[data-testid^="tab-stack-count-"]', key: { self: !0, attr: "data-testid", strip: "tab-stack-count-" } }, { name: "tab-close", selector: '[data-tab-entry] > button[aria-label^="Close"]', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-close-glyph", selector: '[data-tab-entry] > button[aria-label^="Close"] > svg', key: { closest: "[data-tab-entry]", attr: "data-tab-entry" } }, { name: "tab-new", selector: '[data-testid="tab-new"]' }, { name: "tab-new-glyph", selector: '[data-testid="tab-new"] > svg' }], status: [{ name: "status-bar", selector: "footer.status-bar" }, { name: "status-location", selector: ".status-bar__location" }, { name: "status-dot", selector: ".status-bar__location > span:first-child" }, { name: "status-host", selector: '[data-testid="status-host"]' }, { name: "status-cwd", selector: ".status-item--cwd" }, { name: "status-branch", selector: ".status-bar__branch" }, { name: "status-branch-icon", selector: ".status-bar__branch > svg" }, { name: "status-branch-name", selector: ".status-bar__branch > span" }, { name: "status-details", selector: ".status-bar__details" }, { name: "zoom-indicator", selector: '[data-testid="zoom-indicator"]' }, { name: "status-detail", selector: ".status-bar__details > span" }, { name: "status-usage", selector: ".status-bar__usage" }, { name: "usage-summary", selector: '[data-testid="usage-summary"]' }, { name: "usage-unavailable", selector: '[data-testid="usage-summary"] > span:only-child' }, { name: "usage-account", selector: '[data-testid="usage-summary"] > span.flex' }, { name: "usage-account-name", selector: '[data-testid="usage-summary"] > span.flex > span:first-child' }, { name: "usage-window", selector: '[data-testid="usage-summary"] > span.flex > span:not(:first-child)' }, { name: "status-connection", selector: '[data-testid="status-connection"]' }, { name: "status-connection-glyph", selector: '[data-testid="status-connection"] > svg' }], navigator: [{ name: "navigator-scrim", selector: "body > div.fixed.inset-0" }, { name: "navigator-panel", selector: '[data-testid="navigator"]' }, { name: "navigator-input", selector: '[data-testid="navigator-input"]' }, { name: "navigator-chips", selector: '[data-testid="navigator"] > div:nth-child(2)' }, { name: "navigator-chip", selector: '[data-testid^="navigator-filter-"]', key: { self: !0, attr: "data-testid", strip: "navigator-filter-" } }, { name: "navigator-list", selector: '[data-testid="navigator"] > div:nth-child(3)' }, { name: "navigator-notice", selector: '[data-testid="navigator"] > div:nth-child(3) > p[role]' }, { name: "navigator-empty", selector: '[data-testid="navigator"] div.text-center' }, { name: "navigator-command", selector: '[data-testid^="navigator-command-"]', key: { self: !0, attr: "data-testid", strip: "navigator-command-" } }, { name: "navigator-command-title", selector: '[data-testid^="navigator-command-"] > span:first-child', key: { closest: '[data-testid^="navigator-command-"]', attr: "data-testid", strip: "navigator-command-" } }, { name: "navigator-command-detail", selector: '[data-testid^="navigator-command-"] > span:last-child', key: { closest: '[data-testid^="navigator-command-"]', attr: "data-testid", strip: "navigator-command-" } }, { name: "navigator-row", selector: '[data-testid^="navigator-row-"]', key: { self: !0, attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-row-dot", selector: '[data-testid^="navigator-row-"] > :first-child', key: { closest: '[data-testid^="navigator-row-"]', attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-row-title", selector: '[data-testid^="navigator-row-"] > span:nth-child(2)', key: { closest: '[data-testid^="navigator-row-"]', attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-row-detail", selector: '[data-testid^="navigator-row-"] > span:last-child', key: { closest: '[data-testid^="navigator-row-"]', attr: "data-testid", strip: "navigator-row-" } }, { name: "navigator-note", selector: '[data-testid="navigator"] > p:last-child' }], "pane-menu": [{ name: "pane-menu", selector: '[data-testid="pane-context-menu"]' }, { name: "pane-menu-item", selector: '[data-testid="pane-context-menu"] > button', key: { self: !0, attr: "data-testid", strip: "pane-menu-" } }, { name: "pane-menu-divider", selector: '[data-testid="pane-context-menu"] > div.h-px' }, { name: "pane-menu-rename-row", selector: '[data-testid="pane-context-menu"] > div.flex' }, { name: "pane-menu-rename-input", selector: '[data-testid="pane-menu-rename-input"]' }, { name: "pane-menu-rename-confirm", selector: '[data-testid="pane-menu-rename-confirm"]' }], confirm: [{ name: "confirm-scrim", selector: "body > div.fixed.inset-0" }, { name: "confirm-panel", selector: '[data-testid="confirm-dialog"]' }, { name: "confirm-message", selector: ".confirm-dialog__message" }, { name: "confirm-extra", selector: '[data-testid="confirm-dialog"] > :not(.confirm-dialog__message):not(div.flex)' }, { name: "confirm-buttons", selector: '[data-testid="confirm-dialog"] > div.flex' }, { name: "close-guard-stop-sub-sessions", selector: '[data-testid="close-guard-stop-sub-sessions"]' }, { name: "confirm-cancel", selector: '[data-testid="confirm-cancel"]' }, { name: "confirm-accept", selector: '[data-testid="confirm-accept"]' }], dialog: [{ name: "dialog-scrim", selector: "body > div.fixed.inset-0" }, { name: "dialog-panel", selector: '[data-testid="file-name-dialog"]' }, { name: "dialog-title", selector: '[data-testid="file-name-dialog"] > h2' }, { name: "dialog-input", selector: '[data-testid="file-name-input"]' }, { name: "dialog-hint", selector: '[data-testid="file-name-dialog"] > p:not([role])' }, { name: "dialog-error", selector: '[data-testid="file-name-dialog"] > p[role="alert"]' }, { name: "dialog-buttons", selector: '[data-testid="file-name-dialog"] > div.flex' }, { name: "dialog-cancel", selector: '[data-testid="file-name-dialog"] > div.flex > button:first-child' }, { name: "dialog-confirm", selector: '[data-testid="file-name-confirm"]' }], toast: [{ name: "toast-stack", selector: '[data-testid="toast"]' }, { name: "toast-card", selector: '[data-testid="toast"] .animate-toast-in' }, { name: "toast-open", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"])' }, { name: "toast-mark", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"]) > :first-child' }, { name: "toast-heading", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"]) > span.min-w-0 > span:first-child' }, { name: "toast-detail", selector: '[data-testid^="toast-"]:not([data-testid^="toast-dismiss-"]) > span.min-w-0 > span:nth-child(2)' }, { name: "toast-dismiss", selector: '[data-testid^="toast-dismiss-"]' }, { name: "toast-dismiss-glyph", selector: '[data-testid^="toast-dismiss-"] > svg' }], "pane-header": [{ name: "pane-header", selector: '[data-testid^="pane-header-"]', key: { self: !0, attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-icon", selector: '[data-testid^="pane-header-"] > span.shrink-0:not([data-testid])', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-icon-glyph", selector: '[data-testid^="pane-header-"] > span.shrink-0:not([data-testid]) > *', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-name", selector: '[data-testid^="pane-header-"] > span.truncate', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-state", selector: '[data-testid^="pane-header-"] > span.flex[title]', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-state-dot", selector: '[data-testid^="pane-header-"] > span.flex[title] > span.rounded-full', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-header-state-word", selector: '[data-testid^="pane-header-"] > span.flex[title] > span.truncate', key: { closest: '[data-testid^="pane-header-"]', attr: "data-testid", strip: "pane-header-" } }, { name: "pane-controls", selector: '[data-testid^="tile-controls-"]', key: { self: !0, attr: "data-testid", strip: "tile-controls-" } }, { name: "pane-expand", selector: '[data-testid^="tile-expand-"]', key: { self: !0, attr: "data-testid", strip: "tile-expand-" } }, { name: "pane-expand-glyph", selector: '[data-testid^="tile-expand-"] > svg', key: { closest: '[data-testid^="tile-expand-"]', attr: "data-testid", strip: "tile-expand-" } }, { name: "pane-close", selector: '[data-testid^="tile-close-"]', key: { self: !0, attr: "data-testid", strip: "tile-close-" } }, { name: "pane-close-glyph", selector: '[data-testid^="tile-close-"] > svg', key: { closest: '[data-testid^="tile-close-"]', attr: "data-testid", strip: "tile-close-" } }, { name: "pane-corner", selector: "div.pointer-events-auto.absolute" }], "new-session": [{ name: "launcher", selector: ".new-session-popover" }, { name: "launcher-filter", selector: '[data-testid="new-tab-filter"]' }, { name: "launcher-list", selector: "#new-tab-launcher-list" }, { name: "launcher-option", selector: '[role="option"]', key: { self: !0, attr: "data-testid" } }, { name: "launcher-option-icon", selector: '[role="option"] > :first-child:not(span.flex-1):not(kbd)', key: { closest: '[role="option"]', attr: "data-testid" } }, { name: "launcher-option-label", selector: '[role="option"] > span.flex-1', key: { closest: '[role="option"]', attr: "data-testid" } }, { name: "launcher-option-key", selector: '[role="option"] > kbd', key: { closest: '[role="option"]', attr: "data-testid" } }, { name: "launcher-note", selector: ".new-session-popover p[role]" }, { name: "agent-select", selector: '[data-testid="new-session-popover-agent"]' }, { name: "agent-manage", selector: ".new-session-popover > div:first-child > button:not([data-testid])" }, { name: "project-option", selector: '[data-testid^="project-option-"]', key: { self: !0, attr: "data-testid", strip: "project-option-" } }, { name: "project-option-name", selector: '[data-testid^="project-option-"]', key: { closest: '[data-testid^="project-option-"]', attr: "data-testid", strip: "project-option-" }, textRange: !0 }, { name: "project-option-path", selector: '[data-testid^="project-option-"] > span', key: { closest: '[data-testid^="project-option-"]', attr: "data-testid", strip: "project-option-" } }], "tab-menu": [{ name: "tab-menu", selector: '[data-testid="tab-split-menu"]' }, { name: "tab-menu-item", selector: '[data-testid="tab-split-menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-show-beside", selector: '[data-testid="tab-menu-show-beside"]' }, { name: "tab-menu-beside-list", selector: '[data-testid="tab-split-menu"] [role="menu"]' }, { name: "tab-menu-beside-item", selector: '[data-testid="tab-split-menu"] [role="menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-item-label", selector: '[data-testid="tab-split-menu"] [role="menu"] > button > span.block', key: { closest: '[data-testid="tab-split-menu"] [role="menu"] > button', attr: "data-testid" } }, { name: "tab-menu-empty", selector: '[data-testid="tab-menu-empty"]' }, { name: "tab-menu-divider", selector: '[data-testid="tab-split-menu"] > div.h-px' }, { name: "tab-menu-rename-form", selector: '[data-testid="tab-split-menu"] > form' }, { name: "tab-menu-rename-input", selector: '[data-testid="tab-menu-rename-input"]' }, { name: "tab-menu-rename-save", selector: '[data-testid="tab-split-menu"] > form > button' }], select: [{ name: "select-field", selector: '[data-testid="select-demo"]' }, { name: "select-field-label", selector: '[data-testid="select-demo"] > span.truncate' }, { name: "select-chevron", selector: '[data-testid="select-demo"] > svg' }, { name: "select-list", selector: '[role="listbox"]' }, { name: "select-option", selector: '[role="listbox"] > [role="option"]', key: { self: !0, attr: "data-value" } }, { name: "select-option-label", selector: '[role="listbox"] > [role="option"] > span.truncate', key: { closest: '[role="option"]', attr: "data-value" } }, { name: "select-option-check", selector: '[role="listbox"] > [role="option"] > span[aria-hidden]', key: { closest: '[role="option"]', attr: "data-value" } }], "keybind-help": [{ name: "keybind-help-scrim", selector: "body > div.fixed.inset-0" }, { name: "keybind-help-panel", selector: '[data-testid="keybind-help"]' }, { name: "keybind-help-header", selector: '[data-testid="keybind-help"] > div:first-child' }, { name: "keybind-help-title", selector: '[data-testid="keybind-help"] h2' }, { name: "keybind-help-close", selector: '[aria-label="Close keybind help"]' }, { name: "keybind-help-close-glyph", selector: '[aria-label="Close keybind help"] > svg' }, { name: "keybind-help-search", selector: '[data-testid="keybind-help-search"]' }, { name: "keybind-help-list", selector: '[data-testid="keybind-help"] > div:last-child' }, { name: "keybind-help-empty", selector: '[data-testid="keybind-help"] div.text-center' }, { name: "keybind-help-group", selector: '[data-testid="keybind-help"] section' }, { name: "keybind-help-group-title", selector: '[data-testid="keybind-help"] section > h3' }, { name: "keybind-help-row", selector: '[data-testid="keybind-help"] li' }, { name: "keybind-help-keys", selector: '[data-testid="keybind-help"] li > kbd' }, { name: "keybind-help-description", selector: '[data-testid="keybind-help"] li > span' }], launcher: [{ name: "launcher-scrim", selector: "body > div.fixed.inset-0" }, { name: "launcher-panel", selector: '[data-testid="new-session-dialog"]' }, { name: "launcher-title", selector: '[data-testid="new-session-dialog"] > p' }, { name: "launcher-filter", selector: '[data-testid="new-session-filter"]' }, { name: "launcher-list", selector: "#new-session-list" }, { name: "launcher-row", selector: '[data-testid^="new-session-row-"]', key: { self: !0, attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-icon", selector: '[data-testid^="new-session-row-"] > :first-child:not(span):not(kbd)', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-label", selector: '[data-testid^="new-session-row-"] > span.shrink-0', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-detail", selector: '[data-testid^="new-session-row-"] > span.ml-auto', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-row-key", selector: '[data-testid^="new-session-row-"] > kbd', key: { closest: '[data-testid^="new-session-row-"]', attr: "data-testid", strip: "new-session-row-" } }, { name: "launcher-note", selector: "#new-session-list > p" }], "session-menu": [{ name: "tab-menu", selector: '[data-testid="tab-split-menu"]' }, { name: "tab-menu-item", selector: '[data-testid="tab-split-menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-show-beside", selector: '[data-testid="tab-menu-show-beside"]' }, { name: "tab-menu-beside-list", selector: '[data-testid="tab-split-menu"] [role="menu"]' }, { name: "tab-menu-beside-item", selector: '[data-testid="tab-split-menu"] [role="menu"] > button', key: { self: !0, attr: "data-testid" } }, { name: "tab-menu-item-label", selector: '[data-testid="tab-split-menu"] [role="menu"] > button > span.block', key: { closest: '[data-testid="tab-split-menu"] [role="menu"] > button', attr: "data-testid" } }, { name: "tab-menu-empty", selector: '[data-testid="tab-menu-empty"]' }, { name: "tab-menu-divider", selector: '[data-testid="tab-split-menu"] > div.h-px' }], "tab-drag": [{ name: "tab-drag-layer", selector: '[data-testid="tab-drag-layer"]' }, { name: "tab-drag-pane", selector: '[data-testid="tab-drag-layer"] > div.bg-surface-1\\/30' }, { name: "tab-drop-zone", selector: '[data-testid="tab-drop-zone"]', key: { self: !0, attr: "data-zone" } }, { name: "tab-drop-label", selector: '[data-testid="tab-drop-zone"] > span' }, { name: "tab-drag-ghost", selector: '[data-testid="tab-drag-ghost"]' }], start: [{ name: "start-panel", selector: '[data-testid="no-session-panel"], [data-testid="cli-start-panel"]' }, { name: "start-column", selector: '[data-testid$="-panel"] > div' }, { name: "start-logo", selector: '[data-testid="no-session-panel"] img' }, { name: "start-name", selector: '[data-testid$="-panel"] h1, [data-testid="no-session-panel"] h1, [data-testid="no-session-panel"] h2' }, { name: "start-hint", selector: '[data-testid$="-panel"] p' }, { name: "start-target", selector: '[data-testid="workspace-start-target"], [data-testid="cli-start-target"]' }, { name: "start-action", selector: '[data-testid="home-add-project"], [data-testid="no-session-create"], [data-testid^="workspace-start-"]:not([data-testid="workspace-start-target"]), [data-testid^="cli-start-agent-"]', key: { self: !0, attr: "data-testid" } }, { name: "start-status", selector: '[role="status"], [role="alert"]' }, { name: "start-status-action", selector: '[role="status"] > button, [role="alert"] > button' }, { name: "start-link", selector: '[data-testid$="-panel"] button.text-subtext-0' }, { name: "start-shortcut-row", selector: '[data-testid="no-session-panel"] dl > div' }, { name: "start-shortcut-label", selector: '[data-testid="no-session-panel"] dl dt' }, { name: "start-shortcut-key", selector: '[data-testid="no-session-panel"] dl kbd' }], "folder-browser": [{ name: "folder-browser", selector: '[data-testid="dir-browser"]' }, { name: "folder-browser-mode-toggle", selector: '[data-testid="dir-browser-mode-toggle"]' }, { name: "folder-browser-up", selector: '[data-testid="dir-browser-up"]' }, { name: "folder-browser-crumbs", selector: '[data-testid="dir-browser"] span.min-w-0.flex-1' }, { name: "folder-browser-crumb", selector: '[data-testid="dir-browser"] span.min-w-0.flex-1 button' }, { name: "folder-browser-filter", selector: '[data-testid="dir-browser-filter"]' }, { name: "folder-browser-list", selector: '[data-testid="dir-browser"] div.overflow-y-auto' }, { name: "folder-browser-entry", selector: '[data-testid^="dir-browser-entry-"]', key: { self: !0, attr: "data-testid", strip: "dir-browser-entry-" } }, { name: "folder-browser-entry-name", selector: '[data-testid^="dir-browser-entry-"] > span:first-child', key: { closest: '[data-testid^="dir-browser-entry-"]', attr: "data-testid", strip: "dir-browser-entry-" } }, { name: "folder-browser-git", selector: '[data-testid^="dir-browser-entry-"] > span:last-child:not(:first-child)', key: { closest: '[data-testid^="dir-browser-entry-"]', attr: "data-testid", strip: "dir-browser-entry-" } }, { name: "folder-browser-note", selector: '[data-testid="dir-browser"] div.overflow-y-auto > div' }, { name: "folder-browser-use", selector: '[data-testid="dir-browser-use"]' }, { name: "folder-browser-path-input", selector: '[data-testid="project-path-input"]' }], instructions: [{ name: "instructions-scrim", selector: "body > div.fixed.inset-0" }, { name: "instructions-panel", selector: '[data-testid="instructions-dialog"]' }, { name: "instructions-title", selector: '[data-testid="instructions-dialog"] > h2' }, { name: "instructions-intro", selector: '[data-testid="instructions-dialog"] > p' }, { name: "instructions-label", selector: '[data-testid="instructions-dialog"] > label > span:first-child' }, { name: "instructions-count", selector: '[data-testid="instructions-count"]' }, { name: "instructions-text", selector: '[data-testid="instructions-text"]' }, { name: "instructions-folders", selector: '[data-testid="instructions-folders"]' }, { name: "instructions-error", selector: '[data-testid="instructions-error"]' }, { name: "instructions-cancel", selector: '[data-testid="instructions-dialog"] > div.flex.justify-end > button:first-child' }, { name: "instructions-save", selector: '[data-testid="instructions-save"]' }], memory: [{ name: "memory-scrim", selector: "body > div.fixed.inset-0", key: { self: !0, attr: "data-testid" } }, { name: "memory-panel", selector: '[data-testid="memory-dialog"]' }, { name: "memory-title", selector: '[data-testid="memory-dialog"] > h2' }, { name: "memory-intro", selector: '[data-testid="memory-dialog"] > p' }, { name: "memory-caps", selector: '[data-testid="memory-caps"]' }, { name: "memory-new", selector: '[data-testid="memory-new"]' }, { name: "memory-enabled", selector: '[data-testid="memory-enabled"]' }, { name: "memory-enabled-label", selector: '[data-testid="memory-dialog"] > label.flex > span' }, { name: "memory-note", selector: '[data-testid="memory-dialog"] > span.text-subtext-0' }, { name: "memory-row", selector: '[data-testid^="memory-row-"]', key: { self: !0, attr: "data-testid", strip: "memory-row-" } }, { name: "memory-open", selector: '[data-testid^="memory-open-"]', key: { self: !0, attr: "data-testid", strip: "memory-open-" } }, { name: "memory-file-title", selector: '[data-testid^="memory-row-"] button > span:first-child', key: { closest: '[data-testid^="memory-row-"]', attr: "data-testid", strip: "memory-row-" } }, { name: "memory-file-summary", selector: '[data-testid^="memory-row-"] button > span.truncate', key: { closest: '[data-testid^="memory-row-"]', attr: "data-testid", strip: "memory-row-" } }, { name: "memory-file-meta", selector: '[data-testid^="memory-row-"] button > span:last-child', key: { closest: '[data-testid^="memory-row-"]', attr: "data-testid", strip: "memory-row-" } }, { name: "memory-delete", selector: '[data-testid^="memory-delete-"]', key: { self: !0, attr: "data-testid", strip: "memory-delete-" } }, { name: "memory-error", selector: '[data-testid="memory-error"]' }, { name: "memory-close", selector: '[data-testid="memory-dialog"] > div.flex.justify-end > button' }, { name: "memory-file-name", selector: '[data-testid="memory-file-name"]' }, { name: "memory-name", selector: '[data-testid="memory-name"]' }, { name: "memory-count", selector: '[data-testid="memory-count"]' }, { name: "memory-text", selector: '[data-testid="memory-text"]' }, { name: "memory-conflict", selector: '[data-testid="memory-conflict"]' }, { name: "memory-reload", selector: '[data-testid="memory-reload"]' }, { name: "memory-back", selector: '[data-testid="memory-back"]' }, { name: "memory-save", selector: '[data-testid="memory-save"]' }, { name: "memory-confirm", selector: '[data-testid="confirm-dialog"]' }, { name: "memory-confirm-message", selector: ".confirm-dialog__message" }], worktree: [{ name: "worktree-plus", selector: '[data-testid^="worktree-menu-"]' }, { name: "worktree-popover", selector: '[role="dialog"][aria-label="Git worktrees"]' }, { name: "worktree-heading", selector: '[role="dialog"][aria-label="Git worktrees"] > div:first-child > span:first-child' }, { name: "worktree-project", selector: '[role="dialog"][aria-label="Git worktrees"] > div:first-child > span:last-child' }, { name: "worktree-list", selector: '[role="dialog"][aria-label="Git worktrees"] > div.overflow-y-auto' }, { name: "worktree-note", selector: '[role="dialog"][aria-label="Git worktrees"] > div.overflow-y-auto > div:not(.worktree-menu__entry)' }, { name: "worktree-entry", selector: '[data-testid^="worktree-entry-"]', key: { self: !0, attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-entry-branch", selector: ".worktree-menu__entry-branch", key: { closest: '[data-testid^="worktree-entry-"]', attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-badge", selector: '[data-testid^="worktree-entry-"] .worktree-menu__entry-branch > span', key: { closest: '[data-testid^="worktree-entry-"]', attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-entry-path", selector: ".worktree-menu__entry-path", key: { closest: '[data-testid^="worktree-entry-"]', attr: "data-testid", strip: "worktree-entry-" } }, { name: "worktree-open", selector: '[data-testid^="worktree-open-"]', key: { self: !0, attr: "data-testid", strip: "worktree-open-" } }, { name: "worktree-remove", selector: '[data-testid^="worktree-remove-"]', key: { self: !0, attr: "data-testid", strip: "worktree-remove-" } }, { name: "worktree-error", selector: '[data-testid="worktree-error"]' }, { name: "worktree-new", selector: '[data-testid="worktree-new"]' }, { name: "worktree-name-input", selector: '[data-testid="worktree-name-input"]' }, { name: "worktree-start-input", selector: '[data-testid="worktree-start-input"]' }, { name: "worktree-branch-input", selector: '[data-testid="worktree-branch-input"]' }, { name: "worktree-parent-select", selector: '[data-testid="worktree-parent-select"]' }, { name: "worktree-new-branch", selector: '[data-testid="worktree-new-branch"]' }, { name: "worktree-path-input", selector: '[data-testid="worktree-path-input"]' }, { name: "worktree-agent-select", selector: '[data-testid="worktree-agent-select"]' }, { name: "worktree-create-cancel", selector: '[data-testid="worktree-create-cancel"]' }, { name: "worktree-create-submit", selector: '[data-testid="worktree-create-submit"]' }, { name: "worktree-confirm", selector: '[data-testid="confirm-dialog"]' }, { name: "worktree-confirm-message", selector: ".confirm-dialog__message" }, { name: "worktree-confirm-accept", selector: '[data-testid="confirm-accept"]' }, { name: "worktree-confirm-cancel", selector: '[data-testid="confirm-cancel"]' }], "terminal-search": [{ name: "terminal-frame", selector: '[data-testid="persistent-agent-terminal"]' }, { name: "term-search", selector: '[data-testid="term-search"]' }, { name: "term-search-input", selector: '[data-testid="term-search-input"]' }, { name: "term-search-button", selector: '[data-testid="term-search"] > button', key: { self: !0, attr: "title" } }], "agent-control": [{ name: "terminal-frame", selector: '[data-testid="persistent-agent-terminal"]' }, { name: "agent-control-chip", selector: '[data-testid="agent-control-chip"]' }, { name: "agent-control-label", selector: '[data-testid="agent-control-chip"] > span' }, { name: "agent-control-button", selector: '[data-testid="agent-control-chip"] > button' }, { name: "agent-control-error", selector: ".terminal__cli-error" }, { name: "agent-control-ended", selector: ".terminal__exited", key: { self: !0, attr: "data-testid" } }, { name: "agent-control-ended-text", selector: ".terminal__exited-text" }, { name: "agent-control-ended-button", selector: ".terminal__exited-actions > button", key: { self: !0, attr: "data-testid" } }], "phone-size": [{ name: "terminal-frame", selector: '[data-testid="persistent-agent-terminal"]' }, { name: "phone-size-notice", selector: '[data-testid="phone-size-notice"]' }, { name: "phone-size-chip", selector: '[data-testid="phone-size-chip"]' }, { name: "phone-size-heading", selector: '[data-testid="phone-size-notice"] span.font-semibold' }, { name: "phone-size-text", selector: '[data-testid="phone-size-notice"] span:not(.font-semibold)' }, { name: "phone-size-fold", selector: '[aria-label="Keep phone size and hide this"]' }, { name: "phone-size-button", selector: '[data-testid="phone-size-notice"] div.flex.flex-wrap > button, [data-testid="phone-size-chip"] > button' }], window: [{ name: "sidebar-card", selector: '[data-testid="sidebar-card"]' }, { name: "main-card", selector: '[data-testid="main-card"]' }, { name: "tools-card", selector: '[data-testid="tools-card"]' }, { name: "sidebar-toggle", selector: '[data-testid="sidebar-collapse-toggle"]' }, { name: "drawer-toggle", selector: '[data-testid="workspace-tools-toggle"]' }, { name: "resize-sidebar", selector: '[data-testid="resize-sidebar"]' }, { name: "resize-tools", selector: '[data-testid="resize-tools"]' }, { name: "tools-tab", selector: 'nav[aria-label="Files, Git and Browser"] > button' }, { name: "status-bar", selector: "footer.status-bar" }], settings: [{ name: "settings-modal", selector: '[data-testid="settings-modal"]' }, { name: "settings-nav-card", selector: '[data-testid="settings-modal"] > nav' }, { name: "settings-close", selector: '[data-testid="settings-close"]' }, { name: "settings-nav", selector: 'nav [data-testid^="settings-nav-"]', key: { self: !0, attr: "data-testid", strip: "settings-nav-" } }, { name: "settings-main-card", selector: '[data-testid="settings-modal"] > main' }, { name: "settings-search", selector: '[data-testid="settings-search"]' }, { name: "settings-title", selector: '[data-testid="settings-modal"] > main h1' }, { name: "settings-body", selector: '[data-testid="settings-modal"] .settings-modal__body' }, { name: "settings-group-title", selector: '[data-testid="settings-modal"] > main h3' }, { name: "settings-group-card", selector: '[data-testid="settings-modal"] > main section > div.rounded-ui' }, { name: "settings-row", selector: '[data-testid="settings-modal"] [data-setting-row]' }, { name: "settings-row-title", selector: '[data-testid="settings-modal"] [data-setting-row] > div:first-child > div:first-child' }, { name: "settings-row-description", selector: '[data-testid="settings-modal"] [data-setting-row] > div:first-child > div:nth-child(2)' }, { name: "settings-result-title", selector: '[data-testid^="settings-result-"] > h2' }], files: [{ name: "files-explorer", selector: '[data-testid="workspace-files-view"]' }, { name: "files-tree", selector: '[data-testid="workspace-file-tree-scroll"]' }, { name: "files-refresh", selector: '[aria-label="Refresh file tree"]' }, { name: "files-entry", selector: '[data-testid^="workspace-file-entry-"]', key: { self: !0, attr: "data-testid", strip: "workspace-file-entry-" } }, { name: "files-entry-icon", selector: '[data-testid^="workspace-file-entry-"] > svg[data-file-icon]', key: { closest: '[data-testid^="workspace-file-entry-"]', attr: "data-testid", strip: "workspace-file-entry-" } }, { name: "files-entry-name", selector: '[data-testid^="workspace-file-entry-"] > span.flex-1', key: { closest: '[data-testid^="workspace-file-entry-"]', attr: "data-testid", strip: "workspace-file-entry-" } }, { name: "files-pane", selector: '[data-testid="workspace-file-pane"]' }, { name: "files-file-title", selector: ".workspace-files__file-title > span:first-child" }, { name: "files-dirty", selector: '.workspace-files__file-title > span[title="Unsaved changes"]' }, { name: "files-save", selector: ".workspace-files__save" }, { name: "files-markdown-view", selector: '[aria-label="Markdown view"]' }, { name: "files-markdown-preview-button", selector: '[aria-label="Markdown view"] > button:last-child' }, { name: "files-markdown-preview", selector: '[data-testid="workspace-markdown-preview"]' }, { name: "files-conflict", selector: '[data-testid="workspace-file-conflict"]' }, { name: "files-conflict-title", selector: '[data-testid="workspace-file-conflict"] > strong' }, { name: "files-conflict-action", selector: '[data-testid="workspace-file-conflict"] button' }, { name: "files-editor", selector: '[data-testid="workspace-file-editor-area"]' }, { name: "editor-text", selector: '[data-testid="workspace-file-editor-area"] .cm-scroller' }, { name: "files-asset", selector: '[data-testid="workspace-file-asset"]' }, { name: "files-asset-header", selector: '[data-testid="workspace-file-asset"] > header' }, { name: "files-asset-title", selector: '[data-testid="workspace-file-asset"] > header > strong' }, { name: "files-image-viewer", selector: '[data-testid="workspace-image-viewer"]' }, { name: "files-image-toolbar", selector: '[data-testid="workspace-image-viewer"] > [role="toolbar"]' }, { name: "files-image-status", selector: '[data-testid="workspace-image-info"]' }], review: [{ name: "review-root", selector: '[data-testid="workspace-git-review"]' }, { name: "git-refresh", selector: '[data-testid="git-refresh"]' }, { name: "git-status", selector: '[data-testid="git-status"]' }, { name: "git-change", selector: '[data-testid^="git-change-"]', key: { self: !0, attr: "data-testid", strip: "git-change-" } }, { name: "git-dir", selector: '[data-testid^="git-dir-"]', key: { self: !0, attr: "data-testid", strip: "git-dir-" } }, { name: "git-rail-toggle", selector: '[data-testid="git-rail-toggle"]' }, { name: "git-changes", selector: '[role="tree"][aria-label="Changed paths"]' }, { name: "git-diff", selector: '[data-testid="git-diff"]' }, { name: "git-diff-empty", selector: '[data-testid="git-diff-empty"]' }, { name: "git-file-header", selector: '[data-testid="git-diff"] article > header' }, { name: "git-hunk-header", selector: '[data-testid="git-diff"] section > div:first-child' }, { name: "git-diff-line", selector: '[data-testid="git-diff-line"]' }, { name: "git-line-comments", selector: '[data-testid="git-line-comments"]' }, { name: "git-comment-composer", selector: '[data-testid="git-comment-composer"]' }], chat: [{ name: "chat-root", selector: '[data-testid="native-cli-chat"]' }, { name: "chat-toolbar", selector: ".native-cli-chat > .terminal__toolbar" }, { name: "chat-status", selector: '.native-cli-chat > .terminal__toolbar > [role="status"]' }, { name: "chat-list", selector: ".chat__list" }, { name: "chat-empty", selector: ".chat__list > div > p" }, { name: "chat-user", selector: ".message--user" }, { name: "chat-assistant", selector: ".message--assistant" }, { name: "chat-markdown", selector: '[data-testid="chat-markdown"]' }, { name: "chat-run", selector: '[data-testid="native-cli-run"]' }, { name: "chat-run-summary", selector: '[data-testid="native-cli-run"] > summary' }, { name: "chat-run-step", selector: '[data-testid="native-cli-run"] [data-native-step]' }, { name: "chat-diff-card", selector: '[data-testid="native-cli-diff-card"]' }, { name: "chat-diff-toggle", selector: '[data-testid="native-cli-diff-card"] button[aria-expanded]' }, { name: "chat-diff-rows", selector: '[data-testid="native-cli-diff-rows"]' }, { name: "chat-diff-row", selector: '[data-testid="native-cli-diff-rows"] > div' }, { name: "chat-turn-rollup", selector: '[data-testid="native-cli-turn-rollup"]' }, { name: "chat-changed-files", selector: '[data-testid="native-cli-changed-files"]' }, { name: "chat-changed-file", selector: '[data-testid="native-cli-changed-files"] summary' }, { name: "chat-working", selector: '[data-testid="native-cli-working"]' }, { name: "chat-request", selector: '[data-testid="native-cli-request"]' }, { name: "chat-request-detail", selector: '[data-testid="native-cli-request-detail"]' }, { name: "chat-request-option", selector: '[data-testid^="native-cli-request-option-"]', key: { self: !0, attr: "data-testid", strip: "native-cli-request-option-" } }, { name: "chat-outbox", selector: "[data-native-outbox]" }, { name: "chat-sender-card", selector: '[data-testid="native-cli-sender-card"]' }, { name: "chat-sender-title", selector: '[data-testid="native-cli-sender-title"]' }, { name: "chat-sender-body", selector: '[data-testid="native-cli-sender-body"]' }, { name: "chat-rail", selector: '[data-testid="native-cli-rail"]' }, { name: "chat-rail-tick", selector: '[data-testid="native-cli-rail"] > button' }, { name: "chat-find", selector: '[data-testid="native-cli-find"]' }, { name: "chat-find-field", selector: '[aria-label="Find in chat"]' }, { name: "chat-find-count", selector: '[data-testid="native-cli-find-count"]' }, { name: "chat-tasks", selector: '[data-testid="native-cli-tasks"]' }, { name: "chat-inbound", selector: '[data-testid="native-cli-inbound"]' }, { name: "chat-held", selector: '[data-testid="native-cli-held"]', key: { self: !0, attr: "data-held" } }, { name: "chat-suggestions", selector: '[data-testid="native-cli-suggestion-card"]' }, { name: "chat-suggestion", selector: '[data-testid="native-cli-suggestion"]', key: { self: !0, attr: "data-suggestion" } }, { name: "chat-family", selector: '[data-testid="native-cli-family"]' }, { name: "chat-family-headline", selector: '[data-testid="native-cli-family-headline"]' }, { name: "chat-family-row", selector: '[data-testid="native-cli-family-row"]', key: { self: !0, attr: "data-session" } }, { name: "chat-family-state", selector: '[data-testid="native-cli-family-state"]' }, { name: "chat-composer-box", selector: ".chat__input" }, { name: "chat-composer", selector: '[data-testid="native-cli-composer"]' }, { name: "chat-add", selector: '[data-testid="native-cli-add"]' }, { name: "chat-folder", selector: '[data-testid="native-cli-folder"]' }, { name: "chat-mode", selector: '[data-testid="native-cli-permission-mode"]' }, { name: "chat-model", selector: ".native-cli-chat__model" }, { name: "chat-context", selector: '[data-testid="native-cli-context"]' }, { name: "chat-send", selector: '.chat__input button[type="submit"]' }, { name: "chat-menu", selector: '[data-testid="native-cli-menu"]' }, { name: "chat-menu-option", selector: '[data-testid="native-cli-menu"] > [role="option"]' }] };
export {
  D2 as NAMED_ELEMENTS,
  pb as React,
  $b as SCHEMA,
  O2 as SCROLL_AREAS,
  j2 as STYLE_KEYS,
  R2 as describeToGpui,
  T2 as jsxRuntime,
  C2 as mount,
  M2 as reactDom,
  A2 as sdk
};
